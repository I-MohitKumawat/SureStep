import React, {useCallback} from 'react';
import {View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {useAuth} from '../../context/AuthContext';
import {useFamilyContext} from '../../context/FamilyContext';
import {listCircleSafetyAlerts} from '../../services/safetyService';
import {fetchTodayOccurrences} from '../../services/routineService';
import type {FamilyStackParams} from '../../types/navigation.types';
import {FamilyPage,FamilyCard,FT,FamilyButton,FamilyIconButton,FamilySection,FamilyRow,FamilyLoading,FamilyNotice,PatientChoice,useFamilyPalette,useFamilyRead,useFamilyFocusRefresh} from '../../components/family/FamilyUI';

export const FamilyHomeScreen:React.FC=()=>{
  const nav=useNavigation<NativeStackNavigationProp<FamilyStackParams>>();
  const {user}=useAuth();const {activeCircle,patients,activePatient,isLoading,contextError,refresh,setActivePatientId,isOwner,hasPermission}=useFamilyContext();const p=useFamilyPalette();
  const circleId=activeCircle?.id;const selected=patients.find(pt=>pt.id===activePatient?.id);const patientId=selected?.id;const patientName=selected?.name;
  useFamilyFocusRefresh(refresh);
  const readAlerts=useCallback(()=>listCircleSafetyAlerts(circleId!),[circleId]);
  const readRoutines=useCallback(()=>fetchTodayOccurrences(patientId!),[patientId]);
  const alerts=useFamilyRead(user?.id&&circleId?`${user.id}:${circleId}`:null,readAlerts);
  const routines=useFamilyRead(user?.id&&circleId&&patientId?`${user.id}:${circleId}:${patientId}`:null,readRoutines);
  const openAlerts=alerts.data?.filter(a=>a.status!=='RESOLVED');
  const today=routines.data?.filter(r=>r.status!=='CANCELLED');const done=today?.filter(r=>r.status==='COMPLETED').length??0;
  const overdue=today?.filter(r=>r.status==='OVERDUE').length??0;
  const greeting=new Date().getHours()<12?'Good morning':new Date().getHours()<17?'Good afternoon':'Good evening';
  const reload=()=>{void refresh().catch(()=>{});alerts.retry();routines.retry();};
  return <FamilyPage title="SureStep" subtitle={`${greeting}, ${user?.name?.split(' ')[0]||'there'}`} right={<View className="flex-row" style={{gap:8}}><FamilyIconButton icon="notifications-outline" label="Notification history" onPress={()=>nav.navigate('NotificationHistoryScreen')}/><FamilyIconButton icon="settings-outline" label="Settings" onPress={()=>nav.navigate('FamilySettingsScreen')}/></View>} onRefresh={reload} refreshing={alerts.loading||routines.loading}>
    {isLoading?<FamilyLoading/>:contextError&&!activeCircle?<FamilyNotice title="Care Circle unavailable" message={contextError} error retry={reload}/>:!activeCircle?<><FamilyCard style={{backgroundColor:p.soft}}><FT size={22} kind="heading">Care, together</FT><FT color={p.muted}>Create a Care Circle or join one to connect with your loved ones.</FT><FamilyButton label="Create a Care Circle" icon="people-outline" onPress={()=>nav.navigate('CreateCareCircleScreen')}/><FamilyButton label="Join with a code" secondary onPress={()=>nav.navigate('JoinCareCircleScreen')}/></FamilyCard><FamilyNotice title="No Circle currently listed" message="If you already joined a Circle, refresh to check your connection." retry={reload}/></>:<>
      <FamilyCard style={{backgroundColor:p.soft}}><FT size={12} color={p.accent} kind="medium">CARE CIRCLE</FT><FT size={21} kind="heading">{activeCircle.name}</FT><FamilyRow icon="people-outline" title="Circle members" subtitle={`${patients.length} connected ${patients.length===1?'patient':'patients'}`} onPress={()=>nav.navigate('CareCircleManageScreen',{circleId:activeCircle.id})}/></FamilyCard>
      <FamilySection title="Safety alerts" action="View alerts" onAction={()=>nav.navigate('FamilyAlertsScreen')}/>
      {alerts.loading?<FamilyLoading/>:alerts.error?<FamilyNotice title="Alert status unavailable" message="Unable to verify current incidents." error retry={alerts.retry}/>:openAlerts?.length?<>{openAlerts.slice(0,3).map(a=><FamilyCard key={a.id} style={{backgroundColor:p.dangerBg}}><FamilyRow danger icon="alert-circle-outline" title={a.alert_type==='SOS_MANUAL'?'SOS alert':'Safe Zone breach'} subtitle={`${a.patient_name||patients.find(pt=>pt.id===a.patient_id)?.name||'Patient'} · ${a.status==='VIEWED'?'Viewed':'Open'}`} onPress={()=>nav.navigate('AlertDetailScreen',{alertId:a.id,circleId,patientId:a.patient_id})}/></FamilyCard>)}{openAlerts.length>3?<FT color={p.muted}>{openAlerts.length-3} more open alerts</FT>:null}</>:<FamilyNotice title="No open alerts reported" message="This does not confirm the patient's current safety or location."/>}
      {patients.length===0?<FamilyCard><FT size={18} kind="heading">Connect a patient</FT><FT color={p.muted}>Invite your loved one to join this Circle.</FT>{isOwner||hasPermission('Manage Member Permissions')?<FamilyButton label="Invite people" onPress={()=>nav.navigate('CareCircleInviteScreen',{circleId:activeCircle.id})}/>:<FT color={p.muted}>Ask the Circle owner to invite a patient.</FT>}</FamilyCard>:<PatientChoice patients={patients} selected={patientId} onSelect={setActivePatientId}/>}
      {patientId&&activePatient?<>
      <FamilySection title="Today's routines" action="View all" onAction={()=>nav.navigate('PatientRoutinesScreen',{patientId,patientName})}/>
      {routines.loading?<FamilyLoading/>:routines.error?<FamilyNotice title="Routine status unavailable" error retry={routines.retry}/>:<FamilyCard><FT size={26} kind="heading">{done} of {today?.length??0} done</FT><View style={{height:7,borderRadius:6,backgroundColor:p.border,overflow:'hidden'}}><View style={{height:7,width:`${today?.length?done/today.length*100:0}%`,backgroundColor:p.primary,borderRadius:6}}/></View><FT color={overdue?p.warning:p.muted}>{overdue?`${overdue} overdue`:today?.length?'Daily routine progress':'No routines scheduled today'}</FT></FamilyCard>}
      <FamilyCard style={{backgroundColor:p.soft}}><FT size={20} kind="heading">A little moment, together</FT><FT color={p.muted}>Photos and messages for {patientName}.</FT><FamilyButton icon="images-outline" label={isOwner||hasPermission('Manage Patient Memories')?'Share a memory':'View memories'} onPress={()=>nav.navigate('PatientMemoriesScreen',{patientId,patientName})}/></FamilyCard>
      <FamilySection title="Manage care"/><FamilyCard><FamilyRow icon="person-outline" title="Patient overview" subtitle={patientName} onPress={()=>nav.navigate('PatientOverviewScreen',{patientId,patientName})}/><FamilyRow icon="calendar-outline" title="Routines" onPress={()=>nav.navigate('PatientRoutinesScreen',{patientId,patientName})}/><FamilyRow icon="location-outline" title="Location & safety" onPress={()=>nav.navigate('PatientSafetyScreen',{patientId,patientName})}/><FamilyRow icon="shield-checkmark-outline" title="Safe Zones" onPress={()=>nav.navigate('PatientSafeZonesScreen',{circleId:activeCircle.id,patientId,patientName})}/>{isOwner||hasPermission('Search/Request Caregivers')?<FamilyRow icon="search-outline" title="Find a caregiver" onPress={()=>nav.navigate('CareDiscoveryScreen',{targetPatientId:patientId,targetPatientName:patientName})}/>:null}</FamilyCard>
      </>:null}
    </>}
  </FamilyPage>;
};
