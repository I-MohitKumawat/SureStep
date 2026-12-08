import React,{useCallback,useRef,useState} from 'react';
import {FlatList,RefreshControl,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useFocusEffect,useNavigation} from '@react-navigation/native';
import {useAuth} from '../../context/AuthContext';
import {fetchActivityFeed,type ActivityFeedItem} from '../../services/notificationService';
import {getSocket} from '../../services/socketClient';
import {UHeader,UCard,UT,UIcon,UButton,UChoices,UNotice,ULoading,useUpdatesPalette,updateDate,type UpdatesIcon} from '../../components/notifications/UpdatesUI';
import {useAppTranslation} from '../../i18n';

type Filter='ALL'|ActivityFeedItem['category'];
const FILTER_VALUES: readonly Filter[]=['ALL','SAFETY','ROUTINE','CIRCLE','RELATIONSHIP'];
const icons:Record<ActivityFeedItem['category'],UpdatesIcon>={SAFETY:'shield-checkmark-outline',ROUTINE:'calendar-outline',CIRCLE:'people-outline',RELATIONSHIP:'heart-outline'};
type Snapshot={key:string;rows:ActivityFeedItem[];next:string|null;more:boolean};
function validatedRows(rows:ActivityFeedItem[]){if(rows.some(r=>!r||typeof r.id!=='string'||typeof r.occurred_at!=='string'||!Object.prototype.hasOwnProperty.call(icons,r.category)))throw Error('Invalid care activity response');return rows.filter(r=>r.content_access_allowed===true);}
export function CareActivityScreen(){
 const {t}=useAppTranslation(['family']);
 const p=useUpdatesPalette();const nav=useNavigation();const {user,status}=useAuth();const account=status==='authenticated'?user?.id:null;
 const filters=FILTER_VALUES.map(value=>({value,label:t(`family:careActivity.filters.${value}`)}));
 const [filter,setFilter]=useState<Filter>('ALL');const key=account?`${account}:${filter}`:null;
 const [snap,setSnap]=useState<Snapshot|null>(null);const [failed,setFailed]=useState<string|null>(null);const [rev,setRev]=useState(0);const [busy,setBusy]=useState(false);const [moreError,setMoreError]=useState(false);
 const seq=useRef(0);const focused=useRef(false);const keyRef=useRef(key);keyRef.current=key;const paging=useRef(false);
 const reload=useCallback(()=>{seq.current++;setSnap(null);setFailed(null);setMoreError(false);setRev(v=>v+1);},[]);
 useFocusEffect(useCallback(()=>{
  focused.current=true;setSnap(null);setFailed(null);setMoreError(false);setBusy(false);paging.current=false;if(!key)return()=>{focused.current=false;};
  const id=++seq.current;void fetchActivityFeed({category:filter==='ALL'?undefined:filter,limit:25}).then(page=>{const rows=validatedRows(page.activities);if(focused.current&&id===seq.current&&keyRef.current===key)setSnap({key,rows,next:page.next_cursor,more:page.has_more&&!!page.next_cursor});}).catch(()=>{if(focused.current&&id===seq.current&&keyRef.current===key)setFailed(key);});
  const socket=getSocket();const events=['alert:new','alert:resolved','alert:updated','sos:triggered','routine:completed','routine:occurrence_updated','circle:member_removed','circle:member_left','circle:terminated','circle:member_joined','circle:join_reviewed','relationship:change','permission:updated','notification:new'];
  events.forEach(e=>socket?.on(e,reload));return()=>{focused.current=false;seq.current++;events.forEach(e=>socket?.off(e,reload));};
 },[key,filter,rev,reload]));
 const current=snap?.key===key?snap:null;
 const loadMore=async()=>{if(!current?.more||!current.next||paging.current||!key)return;paging.current=true;setBusy(true);setMoreError(false);const id=seq.current;try{const page=await fetchActivityFeed({category:filter==='ALL'?undefined:filter,cursor:current.next,limit:25});const rows=validatedRows(page.activities);if(!focused.current||id!==seq.current||keyRef.current!==key)return;setSnap(prev=>{if(!prev||prev.key!==key)return prev;const seen=new Set(prev.rows.map(r=>r.id));return {key,rows:[...prev.rows,...rows.filter(r=>!seen.has(r.id))],next:page.next_cursor,more:page.has_more&&!!page.next_cursor&&page.next_cursor!==current.next};});}catch{if(id===seq.current&&keyRef.current===key)setMoreError(true);}finally{if(id===seq.current){paging.current=false;setBusy(false);}}};
 return <SafeAreaView edges={['top','bottom','left','right']} style={{flex:1,backgroundColor:p.bg}}><UHeader title={t('family:careActivity.title')} subtitle={t('family:careActivity.subtitle')} back={()=>nav.goBack()}/><FlatList data={current?.rows??[]} keyExtractor={r=>r.id} contentContainerStyle={{paddingHorizontal:20,paddingBottom:28,gap:12,width:'100%',maxWidth:760,alignSelf:'center'}} refreshControl={<RefreshControl refreshing={!!key&&!current&&failed!==key} onRefresh={reload} tintColor={p.accent} colors={[p.primary]}/>} ListHeaderComponent={<View style={{gap:12}}><UChoices<Filter> options={filters} value={filter} onChange={setFilter}/><UT size={12} color={p.muted}>{t('family:careActivity.disclaimer')}</UT></View>} ListEmptyComponent={!key?<UNotice title={t('family:careActivity.signInRequired')}/>:failed===key?<UNotice title={t('family:careActivity.unavailableTitle')} message={t('family:careActivity.unavailableMsg')} error retry={reload}/>:!current?<ULoading/>:<UNotice title={t('family:careActivity.emptyTitle')} icon="time-outline"/>} renderItem={({item})=><UCard><View className="flex-row items-start gap-3"><UIcon icon={icons[item.category]}/><View className="flex-1 gap-1"><UT kind="heading" size={16}>{item.title||t('family:careActivity.updateFallback')}</UT>{item.subtitle?<UT color={p.muted}>{item.subtitle}</UT>:item.patient_name?<UT color={p.muted}>{item.patient_name}</UT>:null}<UT size={12} color={p.muted}>{updateDate(item.occurred_at)}</UT></View></View></UCard>} ListFooterComponent={<View style={{gap:8}}>{moreError?<UT color={p.danger}>{t('family:careActivity.loadMoreError')}</UT>:null}{current?.more?<UButton label={t('family:careActivity.loadOlderBtn')} secondary busy={busy} onPress={()=>void loadMore()}/>:null}</View>}/></SafeAreaView>;
}
