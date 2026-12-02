import React, { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { FamilyStackParams } from '../../types/navigation.types';
import { useFamilyContext } from '../../context/FamilyContext';
import { useAuth } from '../../context/AuthContext';
import { getSocket } from '../../services/socketClient';
import { listCircleSafetyAlerts, type SafetyAlert } from '../../services/safetyService';
import { UHeader, UT, UCard, UChoices, UIcon, UIconButton, ULoading, UNotice, useUpdatesPalette, updateDate } from '../../components/notifications/UpdatesUI';

type Filter='ALL'|'ACTIVE'|'RESOLVED';
export const FamilyAlertsScreen:React.FC=()=>{
  const p=useUpdatesPalette(); const insets=useSafeAreaInsets();
  const navigation=useNavigation<NativeStackNavigationProp<FamilyStackParams>>();
  const {user}=useAuth(); const {activeCircle,contextError}=useFamilyContext();
  const circleId=activeCircle?.id; const scope=user?.id&&circleId?`${user.id}:${circleId}`:null;
  const [snapshot,setSnapshot]=useState<{scope:string;rows:SafetyAlert[]}|null>(null);
  const [failure,setFailure]=useState<string|null>(null);
  const [filter,setFilter]=useState<Filter>('ACTIVE');
  const [refreshing,setRefreshing]=useState(false);
  const [revision,setRevision]=useState(0);
  const refreshRef=useRef<(()=>void)|null>(null);
  useFocusEffect(useCallback(()=>{
    if(!scope||!circleId){setSnapshot(null);setFailure(null);setRefreshing(false);return;}
    let active=true; let seq=0; let timer:ReturnType<typeof setTimeout>|undefined;
    const load=async()=>{const id=++seq;setFailure(null);try{const rows=await listCircleSafetyAlerts(circleId);if(!Array.isArray(rows))throw Error('Invalid alerts');if(active&&id===seq)setSnapshot({scope,rows});}catch{if(active&&id===seq){setSnapshot(null);setFailure(scope);}}finally{if(active&&id===seq)setRefreshing(false);}};
    const schedule=()=>{if(timer)clearTimeout(timer);timer=setTimeout(()=>void load(),150);};
    const invalidate=()=>{seq++;setSnapshot(null);schedule();};
    const socket=getSocket(); const events=['sos:triggered','alert:new','alert:updated','alert:response','alert:resolved'];const revoke=['circle:member_removed','circle:terminated','relationship:change','permission:updated'];
    events.forEach(e=>socket?.on(e,schedule));revoke.forEach(e=>socket?.on(e,invalidate));
    refreshRef.current=()=>{setRefreshing(true);void load();};
    setSnapshot(null);void load();
    return()=>{active=false;refreshRef.current=null;if(timer)clearTimeout(timer);events.forEach(e=>socket?.off(e,schedule));revoke.forEach(e=>socket?.off(e,invalidate));};
  },[scope,circleId,revision]));
  const loaded=snapshot?.scope===scope;const rows=loaded?snapshot!.rows:[];
  const error=!!scope&&failure===scope;
  const open=rows.filter(a=>a.status!=='RESOLVED').length;
  const filtered=rows.filter(a=>filter==='ALL'||(filter==='ACTIVE'?a.status!=='RESOLVED':a.status==='RESOLVED')).sort((a,b)=>Number(a.status==='RESOLVED')-Number(b.status==='RESOLVED')||new Date(b.created_at).getTime()-new Date(a.created_at).getTime());
  const retry=()=>setRevision(v=>v+1);
  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:p.bg}}>
    <UHeader title="Alerts" subtitle={activeCircle?.name} right={<UIconButton icon="notifications-outline" label="Notification history" onPress={()=>navigation.navigate('NotificationHistoryScreen')}/>}/>
    <FlatList data={filtered} keyExtractor={a=>a.id} contentContainerStyle={{paddingHorizontal:20,paddingBottom:96+insets.bottom,gap:12,width:'100%',maxWidth:760,alignSelf:'center'}} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>refreshRef.current?.()} tintColor={p.accent} colors={[p.primary]}/>} ListHeaderComponent={<View style={{gap:12,marginBottom:4}}><UCard><UT size={18} kind="heading" color={loaded&&open>0?p.danger:p.ink}>{loaded?`${open} open ${open===1?'incident':'incidents'}`:'Safety incidents'}</UT><UT color={p.muted}>Reading an alert does not resolve an incident.</UT></UCard><UChoices<Filter> value={filter} onChange={setFilter} options={[{value:'ACTIVE',label:'Open'},{value:'RESOLVED',label:'Resolved'},{value:'ALL',label:'All'}]}/></View>}
    ListEmptyComponent={!scope?(contextError?<UNotice title="Could not load alerts" message={contextError} retry={retry} error/>:<UNotice title="Care Circle unavailable" message="Open your Circle to check your current membership." icon="people-outline"/>):error?<UNotice title="Could not load alerts" message="Current incident status cannot be confirmed." retry={retry} error/>:!loaded?<ULoading/>:<UNotice title={filter==='ACTIVE'?'No open incidents reported':filter==='RESOLVED'?'No resolved incidents recorded':'No incidents recorded'} message={filter==='ACTIVE'?'This does not confirm current patient safety.':'Other incidents may appear under a different filter.'} icon="shield-checkmark-outline"/>}
    renderItem={({item:a})=>{const resolved=a.status==='RESOLVED';const sos=a.alert_type==='SOS_MANUAL';const color=resolved?p.success:sos?p.danger:p.warning;return <Pressable accessibilityRole="button" onPress={()=>{if(circleId)navigation.navigate('AlertDetailScreen',{alertId:a.id,circleId,patientId:a.patient_id});}} style={({pressed})=>({opacity:pressed?0.75:1})}><UCard><View className="flex-row items-start" style={{gap:12}}><UIcon icon={resolved?'checkmark-circle-outline':sos?'alert-circle-outline':'warning-outline'} color={color} bg={resolved?p.successBg:sos?p.dangerBg:p.warningBg}/><View className="flex-1" style={{minWidth:0,gap:4}}><UT kind="heading" size={16}>{sos?'Emergency SOS':'Safe Zone breach'}</UT><UT color={p.muted}>{a.patient_name||'Patient'}</UT><UT size={12} color={p.muted}>{updateDate(a.created_at)}</UT><UT color={color} kind="medium" size={13}>{resolved?'Resolved':'Open'}{a.responders?.length?` · ${a.responders.length} responding`:''}</UT></View><Ionicons name="chevron-forward" color={p.muted} size={19}/></View></UCard></Pressable>;}}/>
  </SafeAreaView>;
};
