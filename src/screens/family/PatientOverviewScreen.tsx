import React,{useCallback,useEffect,useRef} from 'react';
import {View} from 'react-native';
import {useNavigation,useRoute} from '@react-navigation/native';
import type {RouteProp} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {useAuth} from '../../context/AuthContext';
import {useFamilyContext} from '../../context/FamilyContext';
import {fetchTodayOccurrences} from '../../services/routineService';
import {fetchPatientTelemetry,listCircleSafetyAlerts} from '../../services/safetyService';
import {getSocket} from '../../services/socketClient';
import type {FamilyStackParams} from '../../types/navigation.types';
import {FamilyPage,FamilyCard,FT,FamilySection,FamilyRow,FamilyAvatar,FamilyLoading,FamilyNotice,FamilyButton,useFamilyPalette,useFamilyRead,useFamilyFocusRefresh} from '../../components/family/FamilyUI';

export const PatientOverviewScreen:React.FC=()=>{
 const nav=useNavigation<NativeStackNavigationProp<FamilyStackParams>>();const {params:{patientId}}=useRoute<RouteProp<FamilyStackParams,'PatientOverviewScreen'>>();const {user}=useAuth();const {patients,activeCircle,refresh,isLoading,isOwner,hasPermission}=useFamilyContext();const p=useFamilyPalette();useFamilyFocusRefresh(refresh);
 const pt=patients.find(x=>x.id===patientId);const patientName=pt?.name;const circleId=activeCircle?.id;const key=user?.id&&circleId&&pt?`${user.id}:${circleId}:${patientId}`:null;
 const readR=useCallback(()=>fetchTodayOccurrences(patientId),[patientId]);const readT=useCallback(()=>fetchPatientTelemetry(patientId),[patientId]);const readA=useCallback(async()=>{const rows=await listCircleSafetyAlerts(circleId!);return rows.filter(a=>a.patient_id===patientId&&a.status!=='RESOLVED');},[circleId,patientId]);
 const routines=useFamilyRead(key,readR);const telemetry=useFamilyRead(key,readT);const alerts=useFamilyRead(key,readA);const {retry:retryTelemetry}=telemetry;const {retry:retryAlerts}=alerts;const reload=()=>{void refresh().catch(()=>{});routines.retry();retryTelemetry();retryAlerts();};
 const debounceRef=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>{
  const s=getSocket();if(!s||!user?.id||!circleId)return;
  const scheduleRetry=()=>{if(debounceRef.current)return;debounceRef.current=setTimeout(()=>{debounceRef.current=null;retryTelemetry();retryAlerts();},150);};
  const onEvt=(payload:any)=>{const targetPid=payload?.patientId??payload?.patient_id??payload?.alert?.patient_id;if(targetPid&&targetPid!==patientId)return;if(payload?.locationSharingEnabled===false||payload?.location_sharing_enabled===false){if(debounceRef.current){clearTimeout(debounceRef.current);debounceRef.current=null;}retryTelemetry();retryAlerts();return;}scheduleRetry();};
  const evts=['patient:capabilities_updated','state:change','alert:new','alert:updated','alert:response','alert:resolved','sos:triggered','relationship:change','circle:terminated','circle:member_removed'];
  evts.forEach(e=>s.on(e,onEvt));
  return()=>{if(debounceRef.current){clearTimeout(debounceRef.current);debounceRef.current=null;}evts.forEach(e=>s.off(e,onEvt));};
 },[user?.id,circleId,patientId,retryTelemetry,retryAlerts]);
 const today=routines.data?.filter(r=>r.status!=='CANCELLED').slice().sort((a,b)=>a.scheduled_time.localeCompare(b.scheduled_time));const requiredToday=today?.filter(r=>!r.is_optional)??[];const done=requiredToday.filter(r=>r.status==='COMPLETED').length;
 const loc=telemetry.data;const freshness=loc?.freshness_tier??loc?.location_freshness;const sharingOff=(loc as (typeof loc & {sharing_enabled?:boolean}))?.sharing_enabled===false;
 const locationLabel=sharingOff?'Location sharing is off':!loc||freshness==='UNAVAILABLE'?'Location unavailable':freshness==='CURRENT'&&!loc.is_low_confidence?loc.current_zone_name?`Reported in ${loc.current_zone_name}`:loc.has_active_safe_zone===false?'No Safe Zone configured':'Location reported':freshness==='RECENT'||freshness==='STALE'?'Last known location':'Location not verified';
 const timeLabel=!sharingOff&&loc?.last_ping_at&&Number.isFinite(Date.parse(loc.last_ping_at))?`Last update ${new Date(loc.last_ping_at).toLocaleString()}`:undefined;
 return <FamilyPage title="Patient overview" subtitle={patientName} standalone back={()=>nav.goBack()} onRefresh={reload} refreshing={routines.loading||telemetry.loading||alerts.loading}>
 {isLoading?<FamilyLoading/>:!pt||!activeCircle?<FamilyNotice title="Patient not currently available" message="Refresh or return to People to check your access." retry={reload}/>:<>
 <FamilyCard style={{backgroundColor:p.soft}}><FamilyRow leading={<FamilyAvatar name={pt.name} uri={pt.photo_url} size={60}/>} title={pt.name} subtitle={[pt.relationship_label,pt.care_mode==='SELF'?'Self-managed':pt.care_mode==='ASSISTED'?'Assisted care':null].filter(Boolean).join(' · ')||undefined}/><FamilyButton label="View care profile" icon="person-outline" secondary onPress={()=>nav.navigate('PatientProfileScreen',{patientId})}/></FamilyCard>
 <FamilySection title="Safety & location" action="Open" onAction={()=>nav.navigate('PatientSafetyScreen',{patientId,patientName})}/>
 {alerts.loading&&!alerts.data?<FamilyLoading/>:alerts.error?<FamilyNotice title="Alert status unavailable" error retry={alerts.retry}/>:alerts.data?.length?<FamilyCard style={{backgroundColor:p.dangerBg}}>{alerts.data.map(a=><FamilyRow key={a.id} icon="alert-circle-outline" title={a.alert_type==='SOS_MANUAL'?'SOS alert':'Safe Zone breach'} subtitle="Open incident" danger onPress={()=>nav.navigate('AlertDetailScreen',{alertId:a.id,circleId:activeCircle.id,patientId})}/>)}</FamilyCard>:<FamilyNotice title="No open alerts reported" message="This does not confirm current safety."/>}
 {telemetry.loading&&!telemetry.data?<FamilyLoading/>:telemetry.error?<FamilyNotice title="Location unavailable" error retry={telemetry.retry}/>:<FamilyCard><FamilyRow icon="location-outline" title={locationLabel} subtitle={timeLabel} onPress={()=>nav.navigate('PatientSafetyScreen',{patientId,patientName})}/></FamilyCard>}
 <FamilySection title="Today" action="All routines" onAction={()=>nav.navigate('PatientRoutinesScreen',{patientId,patientName})}/>
 {routines.loading&&!routines.data?<FamilyLoading/>:routines.error?<FamilyNotice title="Could not load routines" error retry={routines.retry}/>:!today?.length?<FamilyNotice title="No routines scheduled today"/>:<FamilyCard><FT size={19} kind="heading">{requiredToday.length>0?`${done} of ${requiredToday.length} done`:`${today.length} optional routine(s)`}</FT>{requiredToday.length>0&&<View style={{height:7,borderRadius:6,backgroundColor:p.border,overflow:'hidden'}}><View style={{height:7,backgroundColor:p.primary,width:`${done/requiredToday.length*100}%`}}/></View>}{today.slice(0,4).map(r=><FamilyRow key={r.id} icon={r.status==='COMPLETED'?'checkmark-circle-outline':r.status==='OVERDUE'?'alert-circle-outline':'time-outline'} title={r.title} subtitle={`${r.scheduled_time.slice(0,5)} · ${r.status==='COMPLETED'?'Done':r.status==='OVERDUE'?'Overdue':r.status==='ONGOING'?'In progress':'Scheduled'}${r.is_optional?' · Optional':''}`} />)}{today.length>4?<FamilyButton label={`View all ${today.length} routines`} secondary onPress={()=>nav.navigate('PatientRoutinesScreen',{patientId,patientName})}/>:null}</FamilyCard>}
 <FamilySection title="Memories"/><FamilyCard style={{backgroundColor:p.soft}}><FT size={18} kind="heading">Stay connected with {pt.name}</FT><FT color={p.muted}>Photos, videos and familiar moments.</FT><FamilyButton label={isOwner||hasPermission('Manage Patient Memories')?'Share a memory':'View memories'} icon="images-outline" onPress={()=>nav.navigate('PatientMemoriesScreen',{patientId,patientName})}/></FamilyCard>
 <FamilySection title="Care management"/><FamilyCard><FamilyRow icon="calendar-outline" title="Routines" subtitle="View daily care" onPress={()=>nav.navigate('PatientRoutinesScreen',{patientId,patientName})}/><FamilyRow icon="shield-checkmark-outline" title="Safe Zones" subtitle={isOwner?'Manage monitored areas':'View monitored areas'} onPress={()=>nav.navigate('PatientSafeZonesScreen',{circleId:activeCircle.id,patientId,patientName})}/><FamilyRow icon="people-outline" title="Care Circle" subtitle="Members and permissions" onPress={()=>nav.navigate('CareCircleManageScreen',{circleId:activeCircle.id})}/>{isOwner||hasPermission('Search/Request Caregivers')?<FamilyRow icon="search-outline" title="Find a caregiver" onPress={()=>nav.navigate('CareDiscoveryScreen',{targetPatientId:patientId,targetPatientName:patientName})}/>:null}</FamilyCard>
 </>}
 </FamilyPage>;
};
