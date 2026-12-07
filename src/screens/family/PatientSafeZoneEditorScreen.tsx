import React,{useRef,useState} from 'react';
import {Alert,Pressable,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {FamilyStackParams} from '../../types/navigation.types';
import {useFamilyContext} from '../../context/FamilyContext';
import {createCircleSafeZone,updateCircleSafeZone,deleteCircleSafeZone} from '../../services/careCircleService';
import {fetchPatientTelemetry} from '../../services/safetyService';
import {FamilyPage,FamilyCard,FamilyButton,FamilyNotice,FT,useFamilyPalette} from '../../components/family/FamilyUI';
import {SureStepMapView} from '../../components/shared/SureStepMapView';
import {MapErrorBoundary} from '../../components/shared/MapErrorBoundary';
import {locationCoords,validCoords,dateLabel,type Coords} from '../../components/safety/SafetyUI';
import {F} from '../../theme/fonts';
type Props=NativeStackScreenProps<FamilyStackParams,'PatientSafeZoneEditorScreen'>;
const steps=[50,100,150,200,300,500,750,1000,1500,2000];
const presets=['Home','Clinic','Park','Pharmacy','Market'];
export const PatientSafeZoneEditorScreen:React.FC<Props>=({navigation,route})=>{
  const {circleId,patientId,patientName='Patient',existingZone}=route.params;
  const {activeCircle,isOwner}=useFamilyContext();
  const owner=isOwner&&activeCircle?.id===circleId;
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
  const loadLocation=async()=>{if(locating||busy)return;setLocating(true);setError('');try{const t=await fetchPatientTelemetry(patientId);const c=locationCoords(t);if(!c){setError('No usable patient location. Enter the intended zone coordinates instead.');return;}Alert.alert('Use reported location?',`Reported ${dateLabel(t?.last_ping_at)}. Check that this is the intended zone center before saving.`,[{text:'Cancel',style:'cancel'},{text:'Use location',onPress:()=>setPoint(c,true)}]);}catch{setError('Could not retrieve patient location.');}finally{setLocating(false);}};
  const enterPoint=()=>{if(!lat.trim()||!lng.trim()||!validCoords(Number(lat),Number(lng))){setError('Enter valid latitude and longitude.');return;}setError('');setPoint({latitude:Number(lat),longitude:Number(lng)},true);};
  const radiusOptions=existingZone&&Number.isFinite(existingZone.radiusM)&&!steps.includes(existingZone.radiusM)?[...steps,existingZone.radiusM].sort((a,b)=>a-b):steps;
  const radiusAllowed=radius!==null&&Number.isFinite(radius)&&((radius>=50&&radius<=2000)||(existingZone!=null&&radius===existingZone.radiusM));
  const allowed=owner&&!!name.trim()&&radiusAllowed&&!!center&&confirmed&&!locating;
  const mutate=async(remove=false)=>{if(lock.current||!owner||(!remove&&!allowed))return;lock.current=true;setBusy(true);setError('');try{if(remove&&existingZone){await deleteCircleSafeZone(circleId,existingZone.id);}else if(center&&radius!==null){const dto={name:name.trim(),centerLat:center.latitude,centerLng:center.longitude,radiusMeters:radius};if(existingZone)await updateCircleSafeZone(circleId,existingZone.id,dto);else await createCircleSafeZone(circleId,{...dto,monitoredPatientIds:[patientId]});}navigation.goBack();}catch{setError(remove?'Could not delete zone. Try again.':'Could not save zone. Try again.');}finally{lock.current=false;setBusy(false);}};
  const save=()=>{if(existingZone){Alert.alert('Save changes?', 'Changes apply to every patient assigned to this Circle zone.',[{text:'Cancel',style:'cancel'},{text:'Save',onPress:()=>void mutate()}]);}else void mutate();};
  const inputStyle={minHeight:50,borderWidth:1,borderColor:p.border,borderRadius:12,padding:12,fontFamily:F.regular,fontSize:15,color:p.ink,backgroundColor:p.surface};
  return <FamilyPage title={existingZone?'Edit Safe Zone':'New Safe Zone'} subtitle={patientName} back={()=>navigation.goBack()} standalone>
    {!owner?<FamilyNotice title="View only" message="Only the Circle owner can edit Safe Zones."/>:<>
      <FamilyCard>
        <FT kind="heading" size={17}>1. Name the zone</FT>
        <View className="flex-row flex-wrap" style={{gap:8}}>{presets.map(s=><Pressable key={s} disabled={busy} accessibilityRole="radio" accessibilityState={{selected:name===s}} onPress={()=>setName(s)} style={{minHeight:44,justifyContent:'center',paddingHorizontal:14,borderRadius:12,borderWidth:1,borderColor:name===s?p.accent:p.border,backgroundColor:name===s?p.soft:p.surface}}><FT color={name===s?p.accent:p.ink}>{s}</FT></Pressable>)}</View>
        <TextInput accessibilityLabel="Safe Zone name" editable={!busy} value={name} onChangeText={setName} placeholder="Enter a place name" placeholderTextColor={p.muted} style={inputStyle}/>
      </FamilyCard>
      <FamilyCard>
        <FT kind="heading" size={17}>2. Choose the center</FT>
        <FamilyButton label="Use reported patient location" secondary icon="locate-outline" busy={locating} disabled={busy} onPress={()=>void loadLocation()}/>
        <FamilyButton label="Choose on map" secondary icon="map-outline" disabled={busy} onPress={()=>setBrowseMap(true)}/>
        <FT color={p.muted} size={13}>Tap the map to select a center, or enter its coordinates. The initial map position is only a preview.</FT>
        <TextInput accessibilityLabel="Latitude" editable={!busy} value={lat} onChangeText={v=>{setLat(v);setConfirmed(false);setCenter(null);}} placeholder="Latitude" placeholderTextColor={p.muted} keyboardType="numbers-and-punctuation" style={inputStyle}/>
        <TextInput accessibilityLabel="Longitude" editable={!busy} value={lng} onChangeText={v=>{setLng(v);setConfirmed(false);setCenter(null);}} placeholder="Longitude" placeholderTextColor={p.muted} keyboardType="numbers-and-punctuation" style={inputStyle}/>
        <FamilyButton label="Preview coordinates" secondary disabled={busy} onPress={enterPoint}/>
        {center||browseMap?<>
          <View style={{height:300,borderRadius:14,overflow:'hidden'}}>
            <MapErrorBoundary>
              <SureStepMapView
                center={center??{latitude:20.5937,longitude:78.9629}}
                zoom={center?15:5}
                cameraResetKey={cameraResetKey}
                hasSelectedCenter={Boolean(center)}
                zones={radius&&center?[{id:'draft',name:name||'Draft zone',center,radius,color:p.accent}]:[]}
                draggablePin={!busy}
                onLocationChange={(c)=>setPoint(c,false)}
              />
            </MapErrorBoundary>
          </View>
          <FT size={13} color={p.muted}>{center?'Tap or drag the pin to adjust the selected center.':'Tap or drag to select a center. No location has been selected yet.'}</FT>
        </>:null}
      </FamilyCard>
      <FamilyCard>
        <FT kind="heading" size={17}>3. Set monitoring radius</FT>
        <View className="flex-row flex-wrap" style={{gap:8}}>{radiusOptions.map(r=><Pressable key={r} accessibilityRole="radio" accessibilityState={{selected:radius===r}} disabled={busy} onPress={()=>{setRadius(r);setConfirmed(false);}} style={{minHeight:44,justifyContent:'center',paddingHorizontal:14,borderRadius:12,borderWidth:1,borderColor:radius===r?p.accent:p.border,backgroundColor:radius===r?p.soft:p.surface}}><FT color={radius===r?p.accent:p.ink}>{r} m</FT></Pressable>)}</View>
        <FT color={p.muted} size={13}>Alerts depend on reliable location observations and server monitoring rules.</FT>
      </FamilyCard>
      <FamilyCard>
        <FT kind="heading" size={17}>4. Review</FT>
        <FT>{existingZone?'Existing monitored patient assignments are retained.':`Monitor: ${patientName}`}</FT>
        <FT color={p.muted} size={13}>{center?`Center: ${center.latitude.toFixed(6)}, ${center.longitude.toFixed(6)}`:'No center selected'} · {radius===null?'No radius selected':`${radius} m`}</FT>
        <Pressable disabled={!center||radius===null||busy} accessibilityRole="checkbox" accessibilityState={{checked:confirmed}} onPress={()=>setConfirmed(v=>!v)} style={{minHeight:48,flexDirection:'row',alignItems:'center',gap:12}}><Ionicons name={confirmed?'checkbox':'square-outline'} color={p.accent} size={24}/><View className="flex-1"><FT>I have checked the intended center and radius.</FT></View></Pressable>
      </FamilyCard>
      {error?<FamilyNotice error title={error}/>:null}
      <FamilyButton label={existingZone?'Save changes':'Create Safe Zone'} disabled={!allowed} busy={busy} onPress={save}/>
      {existingZone?<FamilyButton danger label="Delete Safe Zone" disabled={busy} onPress={()=>Alert.alert('Delete Safe Zone?', 'Monitoring for all patients assigned to this zone will stop. Existing incident history should be retained.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void mutate(true)}])}/>:null}
    </>}
  </FamilyPage>;
};
