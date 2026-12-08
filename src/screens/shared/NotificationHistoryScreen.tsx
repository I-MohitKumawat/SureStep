import React,{useCallback,useRef,useState} from 'react';
import {Alert,Pressable,RefreshControl,SectionList,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useFocusEffect,useNavigation} from '@react-navigation/native';
import {Ionicons} from '@expo/vector-icons';
import {useAuth} from '../../context/AuthContext';
import {useNotifications} from '../../context/NotificationContext';
import {getSocket} from '../../services/socketClient';
import {fetchNotificationHistoryPage,markAllNotificationsRead,markNotificationRead,resolveNotificationText,type NotificationLog} from '../../services/notificationService';
import {UHeader,UIconButton,UCard,UT,UChoices,UButton,UNotice,ULoading,UIcon,useUpdatesPalette,updateDate,type UpdatesIcon} from '../../components/notifications/UpdatesUI';
import {useAppTranslation} from '../../i18n';

type Filter='ALL'|'UNREAD';
function sectionsFor(rows:NotificationLog[], labels:{today:string;yesterday:string;earlier:string}){
  const now=new Date();const yesterday=new Date(now);yesterday.setDate(now.getDate()-1);
  const groups=[{title:labels.today,data:[] as NotificationLog[]},{title:labels.yesterday,data:[] as NotificationLog[]},{title:labels.earlier,data:[] as NotificationLog[]}];
  [...rows].sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime()).forEach(n=>{const d=new Date(n.created_at).toDateString();groups[d===now.toDateString()?0:d===yesterday.toDateString()?1:2].data.push(n);});return groups.filter(g=>g.data.length);
}
function typeInfo(type:string|null, t:(k:string)=>string):{icon:UpdatesIcon;label:string;urgent:boolean}{
  const up=(type??'').toUpperCase();
  if(up.includes('SOS')||up.includes('ZONE')||up.includes('BREACH')||up.includes('GEOFENCE'))return {icon:'alert-circle-outline',label:t('notifications:settings.categories.safety'),urgent:true};
  if(up.includes('MEMORY'))return {icon:'images-outline',label:t('notifications:settings.categories.memories'),urgent:false};
  if(up.includes('REQUEST')||up.includes('RELATIONSHIP')||up.includes('JOIN')||up.includes('CIRCLE'))return {icon:'people-outline',label:t('notifications:settings.categories.careCircle'),urgent:false};
  if(up.includes('ROUTINE')||up.includes('TASK'))return {icon:'calendar-outline',label:t('notifications:settings.categories.routines'),urgent:false};
  return {icon:'notifications-outline',label:t('notifications:history.title'),urgent:false};
}
// Do not treat a retained historical record as proof of current patient access.
function canShowContent(n:NotificationLog){return n.content_access_allowed===true;}
const isId=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
export const NotificationHistoryScreen:React.FC=()=>{
  const p=useUpdatesPalette();const nav=useNavigation<any>();const {user}=useAuth();const {refreshUnreadCount}=useNotifications();const account=user?.id??null;
  const {t}=useAppTranslation(['notifications','common','careCircle','errors']);
  const translateNotif=(k:string,params?:Record<string,any>)=>t(k as any,params as any);
  const [snapshot,setSnapshot]=useState<{account:string;rows:NotificationLog[];unreadCount:number;hasMore:boolean;nextCursor:string|null}|null>(null);
  const [failed,setFailed]=useState<string|null>(null);const [filter,setFilter]=useState<Filter>('ALL');const [rev,setRev]=useState(0);const [refreshing,setRefreshing]=useState(false);const [loadingMore,setLoadingMore]=useState(false);const [busy,setBusy]=useState(false);
  const refresh=useRef<(()=>Promise<void>)|null>(null);const mutation=useRef(false);const activeAccount=useRef(account);activeAccount.current=account;const focused=useRef(false);
  useFocusEffect(useCallback(()=>{
    focused.current=true;if(!account){setSnapshot(null);setFailed(null);setRefreshing(false);return()=>{focused.current=false;};}
    let active=true;let seq=0;let timer:ReturnType<typeof setTimeout>|undefined;
    const load=async()=>{const id=++seq;setFailed(null);try{const page=await fetchNotificationHistoryPage({limit:30});if(!Array.isArray(page.notifications)||page.notifications.some(n=>n.user_id!==account))throw Error('Invalid notification scope');if(active&&id===seq){setSnapshot({account,rows:page.notifications,unreadCount:page.unread_count,hasMore:page.has_more,nextCursor:page.next_cursor});void refreshUnreadCount();}}catch{if(active&&id===seq){setSnapshot(null);setFailed(account);}}finally{if(active&&id===seq)setRefreshing(false);}};
    const schedule=()=>{seq++;setSnapshot(null);if(timer)clearTimeout(timer);timer=setTimeout(()=>void load(),150);};
    const socket=getSocket();const events=['notification:new','notification:read','circle:member_removed','circle:terminated','relationship:change','permission:updated'];events.forEach(e=>socket?.on(e,schedule));
    refresh.current=load;setSnapshot(null);void load();return()=>{active=false;focused.current=false;refresh.current=null;if(timer)clearTimeout(timer);events.forEach(e=>socket?.off(e,schedule));};
  },[account,rev,refreshUnreadCount]));
  const loaded=!!account&&snapshot?.account===account;const rows=loaded?snapshot!.rows:[];const unread=loaded?snapshot!.unreadCount:0;const hasMore=loaded&&snapshot!.hasMore;
  const loadMore=async()=>{if(!loaded||!hasMore||loadingMore||!snapshot?.nextCursor||activeAccount.current!==account)return;setLoadingMore(true);try{const page=await fetchNotificationHistoryPage({cursor:snapshot.nextCursor,limit:30});if(activeAccount.current!==account||!focused.current)return;if(page.notifications.some(n=>n.user_id!==account))throw Error('Invalid scope');setSnapshot(prev=>{if(!prev||prev.account!==account)return prev;const seen=new Set(prev.rows.map(r=>r.id));return {account,rows:[...prev.rows,...page.notifications.filter(r=>!seen.has(r.id))],unreadCount:page.unread_count,hasMore:page.has_more,nextCursor:page.next_cursor};});}catch{Alert.alert(t('errors:GENERIC'));}finally{setLoadingMore(false);}};
  const mark=async(id?:string)=>{if(mutation.current||!account||activeAccount.current!==account||!focused.current)return false;mutation.current=true;setBusy(true);try{if(id)await markNotificationRead(id);else await markAllNotificationsRead();if(activeAccount.current===account&&focused.current){await refresh.current?.();void refreshUnreadCount();}return activeAccount.current===account&&focused.current;}catch{if(activeAccount.current===account&&focused.current)Alert.alert(t('errors:GENERIC'));return false;}finally{mutation.current=false;setBusy(false);}};
  const open=async(n:NotificationLog)=>{
    if(mutation.current)return;
    if(!canShowContent(n)){if(!n.is_read)await mark(n.id);Alert.alert(t('notifications:notifications.redactedTitle'),t('notifications:history.redactedNotice'));return;}
    if(!n.is_read&&!(await mark(n.id)))return;
    // Only a known, role-appropriate destination. Its own API must recheck authorization.
    const data=n.payload??{};const alertId=n.alert_id??data.alert_id??data.alertId;const circleId=data.circle_id??data.circleId;const patientId=data.patient_id??data.patientId;
    if(user?.role==='FAMILY'&&typeInfo(n.notification_type,translateNotif).urgent&&isId(alertId)&&isId(circleId)&&isId(patientId)){nav.navigate('AlertDetailScreen',{alertId,circleId,patientId});}
    else if(user?.role==='CAREGIVER'&&typeInfo(n.notification_type,translateNotif).urgent){nav.navigate('CaregiverAlertFeedScreen');}
  };
  const markAll=()=>Alert.alert(t('notifications:history.markAllRead'),t('notifications:history.emptySubtitle'),[{text:t('common:actions.cancel'),style:'cancel'},{text:t('notifications:history.markAllRead'),onPress:()=>void mark()}]);
  const sections=sectionsFor(rows.filter(n=>filter==='ALL'||!n.is_read),{today:t('common:time.today'),yesterday:t('common:time.yesterday'),earlier:t('careCircle:activity.title')});
  return <SafeAreaView edges={['top','bottom','left','right']} style={{flex:1,backgroundColor:p.bg}}><UHeader title={t('notifications:history.title')} back={()=>nav.goBack()} right={<View className="flex-row gap-2"><UIconButton icon="time-outline" label={t('careCircle:activity.title')} onPress={()=>nav.navigate('CareActivityScreen')}/><UIconButton icon="settings-outline" label={t('notifications:settings.title')} onPress={()=>nav.navigate('NotificationSettingsScreen')}/></View>}/>
    <SectionList sections={sections} keyExtractor={n=>n.id} stickySectionHeadersEnabled={false} contentContainerStyle={{paddingHorizontal:20,paddingBottom:28,gap:10,width:'100%',maxWidth:760,alignSelf:'center'}} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>{if(refresh.current){setRefreshing(true);void refresh.current();}}} tintColor={p.accent} colors={[p.primary]}/>} ListHeaderComponent={<View style={{gap:12,marginBottom:8}}><UButton label={t('careCircle:activity.title')} secondary onPress={()=>nav.navigate('CareActivityScreen')}/><UT color={p.muted}>{loaded?t('notifications:history.unreadCount',{count:unread}):t('notifications:history.title')}</UT><UChoices<Filter> value={filter} onChange={setFilter} options={[{value:'ALL',label:t('common:actions.viewAll')},{value:'UNREAD',label:t('notifications:history.unreadCount',{count:unread})}]}/>{unread>0?<UButton label={t('notifications:history.markAllRead')} onPress={markAll} secondary busy={busy}/>:null}</View>}
    ListEmptyComponent={!account?<UNotice title={t('errors:UNAUTHORIZED')}/>:failed===account?<UNotice title={t('errors:GENERIC')} retry={()=>setRev(v=>v+1)} error/>:!loaded?<ULoading/>:<UNotice title={t('notifications:history.emptyTitle')} message={t('notifications:history.emptySubtitle')} icon="notifications-off-outline"/>}
    renderSectionHeader={({section})=><UT kind="heading" size={15} style={{marginTop:8}}>{section.title}</UT>}
    renderItem={({item:n})=>{const allowed=canShowContent(n);const info=allowed?typeInfo(n.notification_type,translateNotif):{icon:'lock-closed-outline' as UpdatesIcon,label:t('notifications:history.title'),urgent:false};const localized=resolveNotificationText(n,translateNotif);return <Pressable accessibilityRole="button" disabled={busy} onPress={()=>void open(n)} android_ripple={{color:p.soft}}><UCard style={{backgroundColor:n.is_read?p.surface:p.soft,borderColor:n.is_read?p.border:p.accent}}><View className="flex-row items-start" style={{gap:12}}><UIcon icon={info.icon} color={info.urgent?p.danger:p.accent} bg={info.urgent?p.dangerBg:p.surface}/><View className="flex-1" style={{minWidth:0,gap:5}}><UT size={12} color={p.muted}>{info.label}{n.is_read?'':` · ${t('notifications:history.unreadCount',{count:1})}`}</UT><UT kind="heading" size={16}>{allowed?localized.title:t('notifications:notifications.redactedTitle')}</UT><UT color={p.muted}>{allowed?localized.body:t('notifications:notifications.redactedBody')}</UT><UT size={12} color={p.muted}>{updateDate(n.created_at)}</UT></View>{allowed&&!n.is_read?<Ionicons name="checkmark-circle-outline" size={20} color={p.accent}/>:null}</View></UCard></Pressable>;}}
    ListFooterComponent={<View style={{gap:10,marginTop:8}}>{hasMore?<UButton label={t('common:actions.viewAll')} secondary busy={loadingMore} onPress={()=>void loadMore()}/>:null}{__DEV__?<UButton label={t('notifications:settings.openDiagnostics')} secondary onPress={()=>nav.navigate('NotificationTestScreen')}/>:null}</View>}/>
  </SafeAreaView>;
};
