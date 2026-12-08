import React from 'react';
import {View,Pressable,Text} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import type {BottomTabBarProps} from '@react-navigation/bottom-tabs';
import {useFamilyPalette} from '../family/FamilyUI';
import {F} from '../../theme/fonts';
import {useAppTranslation} from '../../i18n';
import {getIndicSafeTextStyle} from '../../i18n/typography';
export type FamilyTab='Home'|'People'|'Alerts'|'Care';
const tabs=[{labelKey:'tabs.home',icon:'home-outline',active:'home',route:'FamilyHomeTab'},{labelKey:'tabs.people',icon:'people-outline',active:'people',route:'FamilyPeopleTab'},{labelKey:'tabs.alerts',icon:'notifications-outline',active:'notifications',route:'FamilyAlertsTab'},{labelKey:'tabs.care',icon:'heart-outline',active:'heart',route:'FamilyCareTab'}] as const;
export const FamilyBottomBar:React.FC<BottomTabBarProps>=({state,navigation})=>{
 const p=useFamilyPalette();const insets=useSafeAreaInsets();const {t}=useAppTranslation('common');
 return <View style={{position:'absolute',bottom:0,left:0,right:0,backgroundColor:p.surface,borderTopWidth:1,borderTopColor:p.border,paddingTop:8,paddingBottom:Math.max(10,insets.bottom),paddingLeft:Math.max(8,insets.left),paddingRight:Math.max(8,insets.right)}}><View className="flex-row items-center" style={{gap:2}}>{tabs.map(tab=>{const route=state.routes.find(r=>r.name===tab.route);if(!route)return null;const selected=state.routes[state.index]?.key===route.key;const label=t(tab.labelKey);return <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected}} onPress={()=>{const e=navigation.emit({type:'tabPress',target:route.key,canPreventDefault:true});if(!selected&&!e.defaultPrevented)navigation.navigate(route.name);}} onLongPress={()=>navigation.emit({type:'tabLongPress',target:route.key})} style={{flex:1,minHeight:56,alignItems:'center',justifyContent:'center',gap:3,paddingVertical:3}}><View style={{width:54,height:32,borderRadius:18,backgroundColor:selected?p.soft:'transparent',alignItems:'center',justifyContent:'center'}}><Ionicons name={selected?tab.active:tab.icon} size={23} color={selected?p.accent:p.muted}/></View><Text style={[{fontFamily:selected?F.semiBold:F.medium,fontSize:11,color:selected?p.accent:p.muted,textAlign:'center'},getIndicSafeTextStyle(11,{latinRatio:1.45})]}>{label}</Text></Pressable>;})}</View></View>;
};
