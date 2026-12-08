import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,Switch,View} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {FamilyStackParams} from '../../types/navigation.types';
import {useAuth} from '../../context/AuthContext';
import {useFamilyContext} from '../../context/FamilyContext';
import {
  getCareCircleDetails,
  updateCircleSafeZone,
  attachPatientToSafeZone,
  detachPatientFromSafeZone,
  type SafeZoneItem,
} from '../../services/careCircleService';
import {fetchPatientTelemetry} from '../../services/safetyService';
import {getSocket} from '../../services/socketClient';
import {SureStepMapView} from '../../components/shared/SureStepMapView';
import {MapErrorBoundary} from '../../components/shared/MapErrorBoundary';
import {FamilyPage,FamilyCard,FamilyButton,FamilyNotice,FamilyLoading,FamilyRow,FamilySection,FT,useFamilyPalette,useFamilyRead} from '../../components/family/FamilyUI';
import {readZones,locationCoords,validCoords,dateLabel} from '../../components/safety/SafetyUI';
import {useAppTranslation} from '../../i18n';
type Props=NativeStackScreenProps<any>;
export const PatientSafeZonesScreen:React.FC<Props>=({navigation,route})=>{
  const {t}=useAppTranslation(['safety','common']);
  const {circleId,patientId,patientName=t('common:roles.PATIENT')}=(route.params??{}) as FamilyStackParams['PatientSafeZonesScreen'];
  const {user}=useAuth();
  const {activeCircle,isOwner}=useFamilyContext();
  const p=useFamilyPalette();
  const [busy,setBusy]=useState<string|null>(null);
  const lock=useRef(false);
  const read=useCallback(async()=>{const [zones,telemetry,circle]=await Promise.allSettled([readZones(circleId),fetchPatientTelemetry(patientId),getCareCircleDetails(circleId)]);if(zones.status==='rejected')throw zones.reason;return {zones:zones.value,telemetry:telemetry.status==='fulfilled'?telemetry.value:null,circle:circle.status==='fulfilled'?circle.value:null};},[circleId,patientId]);
  const result=useFamilyRead(user?.id?`${user.id}:${circleId}:${patientId}`:null,read);
  const owner=(isOwner&&activeCircle?.id===circleId)||(!!user?.id&&result.data?.circle?.owner_id===user.id);
  const {retry}=result;
  const debounceRef=useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>{
    const s=getSocket();
    if(!s||!user?.id||!circleId)return;
    const scheduleRetry=()=>{
      if(debounceRef.current)return;
      debounceRef.current=setTimeout(()=>{debounceRef.current=null;retry();},150);
    };
    const onEvt=(payload:any)=>{
      const targetPid=payload?.patientId??payload?.patient_id;
      if(targetPid&&targetPid!==patientId)return;
      if(payload?.locationSharingEnabled===false||payload?.location_sharing_enabled===false){
        if(debounceRef.current){clearTimeout(debounceRef.current);debounceRef.current=null;}
        retry();
        return;
      }
      scheduleRetry();
    };
    const evts=['patient:capabilities_updated','state:change','geofences:change','circle:terminated','circle:member_removed'];
    evts.forEach(e=>s.on(e,onEvt));
    return()=>{
      if(debounceRef.current){clearTimeout(debounceRef.current);debounceRef.current=null;}
      evts.forEach(e=>s.off(e,onEvt));
    };
  },[user?.id,circleId,patientId,retry]);
  const d=result.data;
  const zones=d?.zones??[];
  const assigned=zones.filter(z=>z.monitored_patients?.some(m=>m.patient_id===patientId));
  const coords=locationCoords(d?.telemetry);
  const mapZones=assigned.filter(z=>z.is_active&&validCoords(z.center_lat,z.center_lng)&&Number.isFinite(z.radius_meters)&&z.radius_meters>0);
  const center=coords??(mapZones[0]?{latitude:mapZones[0].center_lat,longitude:mapZones[0].center_lng}:null);
  const edit=(z?:SafeZoneItem)=>navigation.navigate('PatientSafeZoneEditorScreen',{circleId,patientId,patientName,existingZone:z?{id:z.id,label:z.name,center:{latitude:z.center_lat,longitude:z.center_lng},radiusM:z.radius_meters,boundaryType:z.boundary_type}:null});
  const toggle=async(z:SafeZoneItem)=>{if(!owner||lock.current)return;lock.current=true;setBusy(z.id);try{await updateCircleSafeZone(circleId,z.id,{isActive:!z.is_active});result.retry();}catch{Alert.alert(t('safety:safeZones.updateZoneErrorTitle'),t('safety:safeZones.tryAgainMsg'));}finally{lock.current=false;setBusy(null);}};
  const toggleMonitor=async(z:SafeZoneItem,attach:boolean)=>{if(!owner||lock.current)return;lock.current=true;setBusy(z.id);try{if(attach)await attachPatientToSafeZone(circleId,z.id,patientId);else await detachPatientFromSafeZone(circleId,z.id,patientId);result.retry();}catch{Alert.alert(t('safety:safeZones.updateMonitorErrorTitle'),t('safety:safeZones.tryAgainMsg'));}finally{lock.current=false;setBusy(null);}};
  return <FamilyPage title={t('safety:safeZones.title')} subtitle={patientName} back={()=>navigation.goBack()} standalone onRefresh={result.retry} refreshing={result.loading}>
    {result.loading&&!d?<FamilyLoading/>:result.error||!d?<FamilyNotice error title={t('safety:safeZones.unavailable')} retry={result.retry}/>:<>
      {!owner?<FamilyNotice title={t('safety:safeZones.viewOnlyTitle')} message={t('safety:safeZones.viewOnlyOwnerHint')}/>:null}
      <FamilyCard>
        <FT kind="heading" size={20}>{t('safety:safeZones.activeForCount',{count:assigned.filter(z=>z.is_active).length,name:patientName})}</FT>
        <FT color={p.muted} size={13}>{coords?t('safety:safeZones.reportedAt',{time:dateLabel(d.telemetry?.last_ping_at)}):t('safety:safeZones.noPatientLoc')}</FT>
        {center?<View style={{height:300,borderRadius:16,overflow:'hidden'}}><MapErrorBoundary><SureStepMapView center={center} zones={mapZones.map(z=>({id:z.id,name:z.name,center:{latitude:z.center_lat,longitude:z.center_lng},radius:z.radius_meters,color:p.accent}))} members={coords?[{id:patientId,name:patientName,role:'PATIENT',coords,status:t('safety:safeZones.reportedLocationLabel'),subLabel:t('safety:safeZones.reportedLocationLabel')}]:[]} style={{flex:1}}/></MapErrorBoundary></View>:<FT color={p.muted}>{t('safety:safeZones.noMapLoc')}</FT>}
        {owner?<FamilyButton label={t('safety:safeZones.createBtn')} icon="add-outline" onPress={()=>edit()}/>:null}
      </FamilyCard>
      <FamilySection title={t('safety:safeZones.circleSection')}/>
      {zones.length===0?<FamilyNotice title={t('safety:safeZones.noneConfigured')}/>:zones.map(z=>{
        const monitored=Array.isArray(z.monitored_patients)&&z.monitored_patients.some(m=>m.patient_id===patientId);
        return <FamilyCard key={z.id}>
          <FamilyRow icon="location-outline" title={z.name} subtitle={t('safety:safeZones.radiusStatus',{meters:z.radius_meters,status:z.is_active?t('safety:safeZones.active'):t('safety:safeZones.paused')})} trailing={owner?<Switch accessibilityLabel={t('safety:safeZones.enableA11y',{name:z.name})} disabled={busy!==null} value={z.is_active} onValueChange={()=>{Alert.alert(z.is_active?t('safety:safeZones.pauseTitle'):t('safety:safeZones.enableTitle'),t('safety:safeZones.toggleBody',{name:z.name}),[{text:t('common:actions.cancel'),style:'cancel'},{text:t('common:actions.confirm'),onPress:()=>void toggle(z)}]);}} trackColor={{true:p.primary,false:p.border}}/>:undefined}/>
          <FT size={13} color={p.muted}>{Array.isArray(z.monitored_patients)?z.monitored_patients.length?t('safety:safeZones.monitorsPrefix',{names:z.monitored_patients.map(m=>m.patient_name??t('common:roles.PATIENT')).join(', ')}):t('safety:safeZones.noAssignedPatients'):t('safety:safeZones.assignmentsUnavailable')}</FT>
          {owner?<View style={{gap:8}}><FamilyButton label={monitored?t('safety:safeZones.stopMonitoringPatient',{name:patientName}):t('safety:safeZones.monitorPatient',{name:patientName})} secondary disabled={busy!==null} busy={busy===z.id} onPress={()=>{if(monitored){Alert.alert(t('safety:safeZones.stopMonitoringTitle'),t('safety:safeZones.stopMonitoringBody',{patient:patientName,zone:z.name}),[{text:t('common:actions.cancel'),style:'cancel'},{text:t('common:actions.confirm'),onPress:()=>void toggleMonitor(z,false)}]);}else{void toggleMonitor(z,true);}}}/><FamilyButton label={t('safety:safeZones.editZoneBtn')} secondary onPress={()=>edit(z)} disabled={busy!==null}/></View>:null}
        </FamilyCard>;
      })}
    </>}
  </FamilyPage>;
};
