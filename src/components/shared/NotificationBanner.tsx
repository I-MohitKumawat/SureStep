import React,{useEffect,useRef} from 'react';
import {Pressable,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import {useAuth} from '../../context/AuthContext';
import {UT,UIcon,useUpdatesPalette,type UpdatesIcon} from '../notifications/UpdatesUI';
import {useAppTranslation} from '../../i18n';

export type NotificationBannerType='SOS'|'GEOFENCE'|'ROUTINE'|'REMINDER'|'RELATIONSHIP'|'GENERAL';
interface NotificationBannerProps {
  visible:boolean;title:string;body:string;type?:NotificationBannerType;onPress?:()=>void;onDismiss?:()=>void;autoDismissMs?:number;
  /** Only set after server revalidation for the current authenticated account. */
  contentAccessAllowed?:boolean;
}
function iconFor(type:NotificationBannerType):UpdatesIcon {
  switch(type){case 'SOS':return 'alert-circle-outline';case 'GEOFENCE':return 'warning-outline';case 'ROUTINE':return 'calendar-outline';case 'REMINDER':return 'alarm-outline';case 'RELATIONSHIP':return 'people-outline';default:return 'notifications-outline';}
}
export const NotificationBanner:React.FC<NotificationBannerProps>=({visible,title,body,type='GENERAL',onPress,onDismiss,autoDismissMs=4000,contentAccessAllowed=false})=>{
  const {user}=useAuth();const p=useUpdatesPalette();const insets=useSafeAreaInsets();const dismissRef=useRef(onDismiss);dismissRef.current=onDismiss;
  const {t}=useAppTranslation(['notifications','common']);
  const account=user?.id;const previousAccount=useRef(account);
  useEffect(()=>{if(previousAccount.current!==account){previousAccount.current=account;dismissRef.current?.();}},[account]);
  const urgent=contentAccessAllowed&&(type==='SOS'||type==='GEOFENCE');
  useEffect(()=>{if(!visible||!account||urgent||autoDismissMs<=0)return;const timer=setTimeout(()=>dismissRef.current?.(),autoDismissMs);return()=>clearTimeout(timer);},[visible,account,title,body,type,autoDismissMs,urgent]);
  if(!visible||!account||previousAccount.current!==account)return null;
  const fg=urgent?p.danger:p.accent;
  const copy=<View className="flex-row items-start flex-1" style={{gap:10,minWidth:0}}><UIcon icon={contentAccessAllowed?iconFor(type):'notifications-outline'} color={fg} bg={urgent?p.dangerBg:p.soft} size={42}/><View className="flex-1" style={{gap:4,minWidth:0}}><UT kind="heading" size={15}>{contentAccessAllowed?title:t('notifications:push.defaultTitle')}</UT><UT color={p.muted} size={13}>{contentAccessAllowed?body:t('notifications:push.defaultBody')}</UT></View>{onPress&&contentAccessAllowed?<Ionicons name="chevron-forward" size={18} color={p.muted}/>:null}</View>;
  return <View pointerEvents="box-none" style={{position:'absolute',left:12,right:12,top:insets.top+8,zIndex:9999,elevation:12}}><View accessibilityLiveRegion="polite" style={{flexDirection:'row',alignItems:'flex-start',backgroundColor:p.surface,borderWidth:1,borderColor:urgent?p.danger:p.border,borderRadius:18,padding:12,gap:8,shadowColor:'#000000',shadowOffset:{width:0,height:3},shadowOpacity:0.12,shadowRadius:8,elevation:8}}>{onPress&&contentAccessAllowed?<Pressable accessibilityRole="button" onPress={()=>{onDismiss?.();onPress();}} style={{flex:1,minHeight:48}}>{copy}</Pressable>:copy}<Pressable accessibilityRole="button" accessibilityLabel={t('common:actions.dismiss')} onPress={onDismiss} style={{width:44,height:44,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:p.soft}}><Ionicons name="close" size={22} color={p.accent}/></Pressable></View></View>;
};
