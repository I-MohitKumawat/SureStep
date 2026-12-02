import React from 'react';
import {View,Pressable,Text} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import type {BottomTabBarProps} from '@react-navigation/bottom-tabs';
import {useFamilyPalette} from '../family/FamilyUI';
import {F} from '../../theme/fonts';
export type FamilyTab='Home'|'People'|'Alerts'|'Care';
const tabs=[{name:'Home',icon:'home-outline',active:'home',route:'FamilyHomeTab'},{name:'People',icon:'people-outline',active:'people',route:'FamilyPeopleTab'},{name:'Alerts',icon:'notifications-outline',active:'notifications',route:'FamilyAlertsTab'},{name:'Care',icon:'heart-outline',active:'heart',route:'FamilyCareTab'}] as const;
export const FamilyBottomBar:React.FC<BottomTabBarProps>=({state,navigation})=>{
 const p=useFamilyPalette();const insets=useSafeAreaInsets();
 // Keep the existing absolute layout until Batch 07/08 updates the remaining tab screens.
 return <View style={{position:'absolute',bottom:0,left:0,right:0,backgroundColor:p.surface,borderTopWidth:1,borderTopColor:p.border,paddingTop:8,paddingBottom:Math.max(10,insets.bottom),paddingLeft:Math.max(8,insets.left),paddingRight:Math.max(8,insets.right)}}><View className="flex-row items-center" style={{gap:2}}>{tabs.map(t=>{const route=state.routes.find(r=>r.name===t.route);if(!route)return null;const selected=state.routes[state.index]?.key===route.key;return <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={t.name} accessibilityState={{selected}} onPress={()=>{const e=navigation.emit({type:'tabPress',target:route.key,canPreventDefault:true});if(!selected&&!e.defaultPrevented)navigation.navigate(route.name);}} onLongPress={()=>navigation.emit({type:'tabLongPress',target:route.key})} style={{flex:1,minHeight:56,alignItems:'center',justifyContent:'center',gap:3,paddingVertical:3}}><View style={{width:54,height:32,borderRadius:18,backgroundColor:selected?p.soft:'transparent',alignItems:'center',justifyContent:'center'}}><Ionicons name={selected?t.active:t.icon} size={23} color={selected?p.accent:p.muted}/></View><Text style={{fontFamily:selected?F.semiBold:F.medium,fontSize:11,color:selected?p.accent:p.muted,textAlign:'center'}}>{t.name}</Text></Pressable>;})}</View></View>;
};
