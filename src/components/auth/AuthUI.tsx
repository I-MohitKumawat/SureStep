import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
export function useAuthPalette() {
 const dark=useTheme().mode==='dark';
 return {dark, bg:dark?'#101B20':'#F3F8FA', surface:dark?'#1C2B31':'#FFFFFF', border:dark?'#35484F':'#DCE7E9', ink:dark?'#F1F7F7':'#172B30', muted:dark?'#BACBD0':'#52686D', accent:dark?'#9CE2D0':'#0E7A67', soft:dark?'#24413E':'#E0F3EF', error:dark?'#FCA5A5':'#B91C1C', errorBg:dark?'#402526':'#FEF2F2', primary:'#0E7161'};
}
export function AuthMark({icon='heart-outline'}:{icon?:keyof typeof Ionicons.glyphMap}) {
 const p=useAuthPalette(); return <View className="w-[64px] h-[64px] rounded-[20px] items-center justify-center" style={{backgroundColor:p.soft}}><Ionicons name={icon} size={32} color={p.accent}/></View>;
}
export function AuthButton({label,onPress,disabled=false,busy=false,secondary=false}:{label:string;onPress:()=>void;disabled?:boolean;busy?:boolean;secondary?:boolean}) {
 const p=useAuthPalette(); return <Pressable accessibilityRole="button" accessibilityState={{disabled:disabled||busy,busy}} disabled={disabled||busy} onPress={onPress} className="min-h-[54px] rounded-[15px] px-[16px] py-[13px] items-center justify-center flex-row gap-[8px]" style={({pressed})=>({backgroundColor:secondary?p.soft:p.primary,opacity:disabled?0.5:pressed?0.82:1})}>{busy&&<ActivityIndicator color={secondary?p.accent:'#FFFFFF'}/>}<Text className="font-inter-semibold text-[16px] text-center" style={{color:secondary?p.accent:'#FFFFFF'}}>{label}</Text></Pressable>;
}
export function AuthError({message}:{message:string}) {const p=useAuthPalette();return <View accessibilityLiveRegion="polite" className="rounded-[12px] p-[12px] flex-row items-start gap-[8px]" style={{backgroundColor:p.errorBg}}><Ionicons name="alert-circle-outline" size={20} color={p.error}/><Text className="flex-1 font-inter-medium text-[14px] leading-[21px]" style={{color:p.error}}>{message}</Text></View>;}
