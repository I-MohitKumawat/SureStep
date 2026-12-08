import React,{useEffect,useRef,useState} from 'react';
import {Alert,Pressable,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {FamilyStackParams} from '../../types/navigation.types';
import {useAuth} from '../../context/AuthContext';
import {useFamilyContext} from '../../context/FamilyContext';
import {createCircleSafeZone,getCareCircleDetails,updateCircleSafeZone,deleteCircleSafeZone} from '../../services/careCircleService';
import {fetchPatientTelemetry} from '../../services/safetyService';
import {FamilyPage,FamilyCard,FamilyButton,FamilyNotice,FT,useFamilyPalette} from '../../components/family/FamilyUI';
import {SureStepMapView} from '../../components/shared/SureStepMapView';
import {MapErrorBoundary} from '../../components/shared/MapErrorBoundary';
import {locationCoords,validCoords,dateLabel,type Coords} from '../../components/safety/SafetyUI';
import {F} from '../../theme/fonts';
import {useAppTranslation} from '../../i18n';
type Props=NativeStackScreenProps<any>;
const steps=[50,100,150,200,300,500,750,1000,1500,2000];
const presets=['Home','Clinic','Park','Pharmacy','Market'] as const;
export const PatientSafeZoneEditorScreen:React.FC<Props>=({navigation,route})=>{
  const {t}=useAppTranslation(['safety','common']);
  const {circleId,patientId,patientName=t('common:roles.PATIENT'),existingZone}=(route.params??{}) as FamilyStackParams['PatientSafeZoneEditorScreen'];
  const {user}=useAuth();
  const {activeCircle,isOwner}=useFamilyContext();
  const [resolvedOwnerId,setResolvedOwnerId]=useState<string|null>(null);
  useEffect(()=>{
    let alive=true;
    if(isOwner&&activeCircle?.id===circleId){setResolvedOwnerId(user?.id??null);return;}
    void getCareCircleDetails(circleId).then(c=>{if(alive)setResolvedOwnerId(c?.owner_id??null);}).catch(()=>{if(alive)setResolvedOwnerId(null);});
    return()=>{alive=false;};
  },[circleId,isOwner,activeCircle?.id,user?.id]);
  const owner=(isOwner&&activeCircle?.id===circleId)||(!!user?.id&&resolvedOwnerId===user.id);
  const p=useFamilyPalette();
  const [name,setName]=useState(existingZone?.label??'');
  const [radius,setRadius]=useState<number|null>(existingZone?.radiusM??null);
  const [center,setCenter]=useState<Coords|null>(existingZone?.center??null);
  const [lat,setLat]=useState(existingZone?.center.latitude.toString()??'');
  const [lng,setLng]=useState(existingZone?.center.longitude.toString()??'');
  const [confirmed,setConfirmed]=useState(false);
  const [browseMap,setBrowseMap]=useState(false);
  const [cameraResetKey,setCameraResetKey]=useState(0);
  const [busy,setBusy]=useState(false);
  const [locating,setLocating]=useState(false);
  const [error,setError]=useState('');
  const lock=useRef(false);
  const setPoint=(c:Coords,moveCamera=false)=>{if(!validCoords(c.latitude,c.longitude))return;setCenter(c);setLat(String(c.latitude));setLng(String(c.longitude));setConfirmed(false);if(moveCamera)setCameraResetKey(k=>k+1);};
  const loadLocation=async()=>{if(locating||busy)return;setLocating(true);setError('');try{const tm=await fetchPatientTelemetry(patientId);const c=locationCoords(tm);if(!c){setError(t('safety:safeZones.noUsableLocError'));return;}Alert.alert(t('safety:safeZones.useReportedTitle'),t('safety:safeZones.useReportedBody',{time:dateLabel(tm?.last_ping_at)}),[{text:t('common:actions.cancel'),style:'cancel'},{text:t('safety:safeZones.useLocationAction'),onPress:()=>setPoint(c,true)}]);}catch{setError(t('safety:safeZones.fetchLocError'));}finally{setLocating(false);}};
  const enterPoint=()=>{if(!lat.trim()||!lng.trim()||!validCoords(Number(lat),Number(lng))){setError(t('safety:safeZones.invalidCoordsError'));return;}setError('');setPoint({latitude:Number(lat),longitude:Number(lng)},true);};
  const radiusOptions=existingZone&&Number.isFinite(existingZone.radiusM)&&!steps.includes(existingZone.radiusM)?[...steps,existingZone.radiusM].sort((a,b)=>a-b):steps;
  const radiusAllowed=radius!==null&&Number.isFinite(radius)&&((radius>=50&&radius<=2000)||(existingZone!=null&&radius===existingZone.radiusM));
  const allowed=owner&&!!name.trim()&&radiusAllowed&&!!center&&confirmed&&!locating;
  const mutate=async(remove=false)=>{if(lock.current||!owner||(!remove&&!allowed))return;lock.current=true;setBusy(true);setError('');try{if(remove&&existingZone){await deleteCircleSafeZone(circleId,existingZone.id);}else if(center&&radius!==null){const dto={name:name.trim(),centerLat:center.latitude,centerLng:center.longitude,radiusMeters:radius};if(existingZone)await updateCircleSafeZone(circleId,existingZone.id,dto);else await createCircleSafeZone(circleId,{...dto,monitoredPatientIds:[patientId]});}navigation.goBack();}catch{setError(remove?t('safety:safeZones.deleteZoneError'):t('safety:safeZones.saveZoneError'));}finally{lock.current=false;setBusy(false);}};
  const save=()=>{if(existingZone){Alert.alert(t('safety:safeZones.saveChangesTitle'),t('safety:safeZones.saveChangesBody'),[{text:t('common:actions.cancel'),style:'cancel'},{text:t('common:actions.save'),onPress:()=>void mutate()}]);}else void mutate();};
  const inputStyle={minHeight:50,borderWidth:1,borderColor:p.border,borderRadius:12,padding:12,fontFamily:F.regular,fontSize:15,color:p.ink,backgroundColor:p.surface};
  return <FamilyPage title={existingZone?t('safety:safeZones.editorEditTitle'):t('safety:safeZones.editorNewTitle')} subtitle={patientName} back={()=>navigation.goBack()} standalone>
    {!owner?<FamilyNotice title={t('safety:safeZones.viewOnlyTitle')} message={t('safety:safeZones.editorViewOnlyBody')}/>:<>
      <FamilyCard>
        <FT kind="heading" size={17}>{t('safety:safeZones.step1Name')}</FT>
        <View className="flex-row flex-wrap" style={{gap:8}}>{presets.map(s=>{const label=t(`safety:safeZones.presets.${s}` as any,{defaultValue:s});return <Pressable key={s} disabled={busy} accessibilityRole="radio" accessibilityState={{selected:name===label||name===s}} onPress={()=>setName(label)} style={{minHeight:44,justifyContent:'center',paddingHorizontal:14,borderRadius:12,borderWidth:1,borderColor:(name===label||name===s)?p.accent:p.border,backgroundColor:(name===label||name===s)?p.soft:p.surface}}><FT color={(name===label||name===s)?p.accent:p.ink}>{label}</FT></Pressable>;})}</View>
        <TextInput accessibilityLabel={t('safety:safeZones.zoneNameA11y')} editable={!busy} value={name} onChangeText={setName} placeholder={t('safety:safeZones.zoneNamePlaceholder')} placeholderTextColor={p.muted} style={inputStyle}/>
      </FamilyCard>
      <FamilyCard>
        <FT kind="heading" size={17}>{t('safety:safeZones.step2Center')}</FT>
        <FamilyButton label={t('safety:safeZones.useReportedLocBtn')} secondary icon="locate-outline" busy={locating} disabled={busy} onPress={()=>void loadLocation()}/>
        <FamilyButton label={t('safety:safeZones.chooseOnMapBtn')} secondary icon="map-outline" disabled={busy} onPress={()=>setBrowseMap(true)}/>
        <FT color={p.muted} size={13}>{t('safety:safeZones.mapHint')}</FT>
        <TextInput accessibilityLabel={t('safety:safeZones.latitudeLabel')} editable={!busy} value={lat} onChangeText={v=>{setLat(v);setConfirmed(false);setCenter(null);}} placeholder={t('safety:safeZones.latitudeLabel')} placeholderTextColor={p.muted} keyboardType="numbers-and-punctuation" style={inputStyle}/>
        <TextInput accessibilityLabel={t('safety:safeZones.longitudeLabel')} editable={!busy} value={lng} onChangeText={v=>{setLng(v);setConfirmed(false);setCenter(null);}} placeholder={t('safety:safeZones.longitudeLabel')} placeholderTextColor={p.muted} keyboardType="numbers-and-punctuation" style={inputStyle}/>
        <FamilyButton label={t('safety:safeZones.previewCoordsBtn')} secondary disabled={busy} onPress={enterPoint}/>
        {center||browseMap?<>
          <View style={{height:300,borderRadius:14,overflow:'hidden'}}>
            <MapErrorBoundary>
              <SureStepMapView
                center={center??{latitude:20.5937,longitude:78.9629}}
                zoom={center?15:5}
                cameraResetKey={cameraResetKey}
                hasSelectedCenter={Boolean(center)}
                zones={radius&&center?[{id:'draft',name:name||t('safety:safeZones.draftZoneFallback'),center,radius,color:p.accent}]:[]}
                draggablePin={!busy}
                onLocationChange={(c)=>setPoint(c,false)}
              />
            </MapErrorBoundary>
          </View>
          <FT size={13} color={p.muted}>{center?t('safety:safeZones.adjustCenterHint'):t('safety:safeZones.selectCenterHint')}</FT>
        </>:null}
      </FamilyCard>
      <FamilyCard>
        <FT kind="heading" size={17}>{t('safety:safeZones.step3Radius')}</FT>
        <View className="flex-row flex-wrap" style={{gap:8}}>{radiusOptions.map(r=><Pressable key={r} accessibilityRole="radio" accessibilityState={{selected:radius===r}} disabled={busy} onPress={()=>{setRadius(r);setConfirmed(false);}} style={{minHeight:44,justifyContent:'center',paddingHorizontal:14,borderRadius:12,borderWidth:1,borderColor:radius===r?p.accent:p.border,backgroundColor:radius===r?p.soft:p.surface}}><FT color={radius===r?p.accent:p.ink}>{t('common:units.metersShort',{value:r})}</FT></Pressable>)}</View>
        <FT color={p.muted} size={13}>{t('safety:safeZones.radiusDisclaimer')}</FT>
      </FamilyCard>
      <FamilyCard>
        <FT kind="heading" size={17}>{t('safety:safeZones.step4Review')}</FT>
        <FT>{existingZone?t('safety:safeZones.retainAssignmentsHint'):t('safety:safeZones.monitorLine',{name:patientName})}</FT>
        <FT color={p.muted} size={13}>{center?t('safety:safeZones.centerCoordsLine',{lat:center.latitude.toFixed(6),lng:center.longitude.toFixed(6)}):t('safety:safeZones.noCenterSelected')} · {radius===null?t('safety:safeZones.noRadiusSelected'):t('common:units.metersShort',{value:radius})}</FT>
        <Pressable disabled={!center||radius===null||busy} accessibilityRole="checkbox" accessibilityState={{checked:confirmed}} onPress={()=>setConfirmed(v=>!v)} style={{minHeight:48,flexDirection:'row',alignItems:'center',gap:12}}><Ionicons name={confirmed?'checkbox':'square-outline'} color={p.accent} size={24}/><View className="flex-1"><FT>{t('safety:safeZones.confirmCheckboxLabel')}</FT></View></Pressable>
      </FamilyCard>
      {error?<FamilyNotice error title={error}/>:null}
      <FamilyButton label={existingZone?t('common:actions.saveChanges'):t('safety:safeZones.createSafeZoneBtn')} disabled={!allowed} busy={busy} onPress={save}/>
      {existingZone?<FamilyButton danger label={t('safety:safeZones.deleteSafeZoneBtn')} disabled={busy} onPress={()=>Alert.alert(t('safety:safeZones.deleteSafeZoneTitle'),t('safety:safeZones.deleteSafeZoneBody'),[{text:t('common:actions.cancel'),style:'cancel'},{text:t('common:actions.delete'),style:'destructive',onPress:()=>void mutate(true)}])}/>:null}
    </>}
  </FamilyPage>;
};
