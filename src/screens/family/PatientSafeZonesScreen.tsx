import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,Switch,View} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {FamilyStackParams} from '../../types/navigation.types';
import {useAuth} from '../../context/AuthContext';
import {useFamilyContext} from '../../context/FamilyContext';
import {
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
type Props=NativeStackScreenProps<FamilyStackParams,'PatientSafeZonesScreen'>;
export const PatientSafeZonesScreen:React.FC<Props>=({navigation,route})=>{
  const {circleId,patientId,patientName='Patient'}=route.params;
  const {user}=useAuth();
  const {activeCircle,isOwner}=useFamilyContext();
  const owner=isOwner&&activeCircle?.id===circleId;
  const p=useFamilyPalette();
  const [busy,setBusy]=useState<string|null>(null);
  const lock=useRef(false);
  const read=useCallback(async()=>{const [zones,telemetry]=await Promise.allSettled([readZones(circleId),fetchPatientTelemetry(patientId)]);if(zones.status==='rejected')throw zones.reason;return {zones:zones.value,telemetry:telemetry.status==='fulfilled'?telemetry.value:null};},[circleId,patientId]);
  const result=useFamilyRead(user?.id?`${user.id}:${circleId}:${patientId}`:null,read);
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
  const toggle=async(z:SafeZoneItem)=>{if(!owner||lock.current)return;lock.current=true;setBusy(z.id);try{await updateCircleSafeZone(circleId,z.id,{isActive:!z.is_active});result.retry();}catch{Alert.alert('Could not update zone','Please try again.');}finally{lock.current=false;setBusy(null);}};
  const toggleMonitor=async(z:SafeZoneItem,attach:boolean)=>{if(!owner||lock.current)return;lock.current=true;setBusy(z.id);try{if(attach)await attachPatientToSafeZone(circleId,z.id,patientId);else await detachPatientFromSafeZone(circleId,z.id,patientId);result.retry();}catch{Alert.alert('Could not update monitoring','Please try again.');}finally{lock.current=false;setBusy(null);}};
  return <FamilyPage title="Safe Zones" subtitle={patientName} back={()=>navigation.goBack()} standalone onRefresh={result.retry} refreshing={result.loading}>
    {result.loading&&!d?<FamilyLoading/>:result.error||!d?<FamilyNotice error title="Safe Zones unavailable" retry={result.retry}/>:<>
      {!owner?<FamilyNotice title="View only" message="Only the Care Circle owner can change zones."/>:null}
      <FamilyCard>
        <FT kind="heading" size={20}>{assigned.filter(z=>z.is_active).length} active for {patientName}</FT>
        <FT color={p.muted} size={13}>{coords?`Reported location · ${dateLabel(d.telemetry?.last_ping_at)}`:'Patient location unavailable. No patient marker shown.'}</FT>
        {center?<View style={{height:300,borderRadius:16,overflow:'hidden'}}><MapErrorBoundary><SureStepMapView center={center} zones={mapZones.map(z=>({id:z.id,name:z.name,center:{latitude:z.center_lat,longitude:z.center_lng},radius:z.radius_meters,color:p.accent}))} members={coords?[{id:patientId,name:patientName,role:'PATIENT',coords,status:'Reported location',subLabel:'Reported location'}]:[]} style={{flex:1}}/></MapErrorBoundary></View>:<FT color={p.muted}>No map location available.</FT>}
        {owner?<FamilyButton label="Create Safe Zone" icon="add-outline" onPress={()=>edit()}/>:null}
      </FamilyCard>
      <FamilySection title="Circle Safe Zones"/>
      {zones.length===0?<FamilyNotice title="No Safe Zones configured"/>:zones.map(z=>{
        const monitored=Array.isArray(z.monitored_patients)&&z.monitored_patients.some(m=>m.patient_id===patientId);
        return <FamilyCard key={z.id}>
          <FamilyRow icon="location-outline" title={z.name} subtitle={`${z.radius_meters} m radius · ${z.is_active?'Active':'Paused'}`} trailing={owner?<Switch accessibilityLabel={`Enable ${z.name}`} disabled={busy!==null} value={z.is_active} onValueChange={()=>{Alert.alert(z.is_active?'Pause zone?':'Enable zone?',`This changes monitoring for every patient assigned to ${z.name}.`,[{text:'Cancel',style:'cancel'},{text:'Confirm',onPress:()=>void toggle(z)}]);}} trackColor={{true:p.primary,false:p.border}}/>:undefined}/>
          <FT size={13} color={p.muted}>{Array.isArray(z.monitored_patients)?z.monitored_patients.length?`Monitors: ${z.monitored_patients.map(m=>m.patient_name??'Patient').join(', ')}`:'No assigned patients':'Patient assignments unavailable'}</FT>
          {owner?<View style={{gap:8}}><FamilyButton label={monitored?`Stop monitoring ${patientName}`:`Monitor ${patientName}`} secondary disabled={busy!==null} busy={busy===z.id} onPress={()=>{if(monitored){Alert.alert('Stop monitoring?',`Remove ${patientName} from ${z.name}?`,[{text:'Cancel',style:'cancel'},{text:'Confirm',onPress:()=>void toggleMonitor(z,false)}]);}else{void toggleMonitor(z,true);}}}/><FamilyButton label="Edit zone" secondary onPress={()=>edit(z)} disabled={busy!==null}/></View>:null}
        </FamilyCard>;
      })}
    </>}
  </FamilyPage>;
};
