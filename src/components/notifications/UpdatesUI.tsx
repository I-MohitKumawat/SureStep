import React from 'react';
import { ActivityIndicator, Pressable, Text, View, type TextStyle, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { F } from '../../theme/fonts';
import i18n from '../../i18n';
import { formatLocalizedDateTime } from '../../i18n/formatting';
import { getIndicSafeTextStyle } from '../../i18n/typography';

export type UpdatesIcon = React.ComponentProps<typeof Ionicons>['name'];
export function useUpdatesPalette() {
  const dark = useTheme().mode === 'dark';
  const { user } = useAuth();
  const family = user?.role === 'FAMILY';
  const caregiver = user?.role === 'CAREGIVER';
  const primary = family ? '#655481' : caregiver ? '#256C78' : '#0E7A67';
  return {
    dark, primary,
    bg: dark ? (family ? '#18151E' : '#121816') : (family ? '#F7F4FA' : caregiver ? '#F3F8F8' : '#FAF8F5'),
    surface: dark ? (family ? '#24202D' : '#1C2422') : '#FFFFFF',
    soft: dark ? (family ? '#30283F' : caregiver ? '#1D3541' : '#203E32') : (family ? '#ECE3F8' : caregiver ? '#E1F2F4' : '#E4F3EC'),
    border: dark ? (family ? '#42394F' : '#30453B') : (family ? '#E5DDED' : '#DFE9E4'),
    ink: dark ? '#F5F1FA' : (family ? '#292337' : '#161E1C'),
    muted: dark ? '#C2C8C4' : (family ? '#655B73' : '#52605D'),
    accent: dark ? (family ? '#D4C2F8' : caregiver ? '#91DBE7' : '#6EE7B7') : primary,
    danger: dark ? '#FCA5A5' : '#B91C1C', dangerBg: dark ? '#42282F' : '#FEF2F2',
    warning: dark ? '#FCD34D' : '#92400E', warningBg: dark ? '#382D1C' : '#FFF7E6',
    success: dark ? '#A7F3D0' : '#166534', successBg: dark ? '#203B34' : '#EAF6ED',
  };
}
export function UT({ children, size=14, kind='body', color, style }: {children:React.ReactNode;size?:number;kind?:'body'|'medium'|'heading';color?:string;style?:TextStyle}) {
  const p=useUpdatesPalette();
  return <Text style={[{fontFamily:kind==='heading'?F.semiBold:kind==='medium'?F.medium:F.regular,fontSize:size,color:color??p.ink},getIndicSafeTextStyle(size,{latinRatio:1.45}),style]}>{children}</Text>;
}
export function UCard({children,style}:{children:React.ReactNode;style?:ViewStyle}) {
  const p=useUpdatesPalette();return <View style={[{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:18,padding:16,gap:12},style]}>{children}</View>;
}
export function UIcon({icon,color,bg,size=44}:{icon:UpdatesIcon;color?:string;bg?:string;size?:number}){
  const p=useUpdatesPalette();return <View style={{width:size,height:size,borderRadius:14,backgroundColor:bg??p.soft,alignItems:'center',justifyContent:'center'}}><Ionicons name={icon} size={22} color={color??p.accent}/></View>;
}
export function UIconButton({icon,label,onPress}:{icon:UpdatesIcon;label:string;onPress:()=>void}){
  const p=useUpdatesPalette();return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} android_ripple={{color:p.soft}} style={{width:46,height:46,borderRadius:14,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,alignItems:'center',justifyContent:'center'}}><Ionicons name={icon} color={p.accent} size={23}/></Pressable>;
}
export function UButton({label,onPress,secondary=false,disabled=false,busy=false}:{label:string;onPress:()=>void;secondary?:boolean;disabled?:boolean;busy?:boolean}){
  const p=useUpdatesPalette();return <Pressable accessibilityRole="button" accessibilityState={{disabled:disabled||busy,busy}} disabled={disabled||busy} onPress={onPress} android_ripple={{color:secondary?p.soft:'rgba(255,255,255,0.22)'}} style={{minHeight:50,borderRadius:13,padding:12,alignItems:'center',justifyContent:'center',backgroundColor:secondary?p.soft:p.primary,borderWidth:secondary?1:0,borderColor:secondary?p.border:'transparent',opacity:disabled||busy?0.55:1}}>{busy?<ActivityIndicator color={secondary?p.accent:'#FFFFFF'}/>:<UT kind="heading" color={secondary?p.accent:'#FFFFFF'} style={{textAlign:'center'}}>{label}</UT>}</Pressable>;
}
export function UHeader({title,subtitle,back,right}:{title:string;subtitle?:string;back?:()=>void;right?:React.ReactNode}){
  const p=useUpdatesPalette();return <View className="flex-row items-center" style={{paddingHorizontal:20,paddingVertical:14,gap:12}}>{back?<UIconButton icon="chevron-back" label={String(i18n.t('common:actions.goBack'))} onPress={back}/>:null}<View className="flex-1" style={{minWidth:0}}><UT size={24} kind="heading">{title}</UT>{subtitle?<UT color={p.muted} size={13}>{subtitle}</UT>:null}</View>{right}</View>;
}
export function UNotice({title,message,icon='information-circle-outline',retry,error=false}:{title:string;message?:string;icon?:UpdatesIcon;retry?:()=>void;error?:boolean}){
  const p=useUpdatesPalette();return <UCard style={{backgroundColor:error?p.dangerBg:p.surface}}><UIcon icon={icon} color={error?p.danger:p.accent} bg={error?p.dangerBg:p.soft}/><UT size={16} kind="heading" color={error?p.danger:p.ink}>{title}</UT>{message?<UT color={p.muted}>{message}</UT>:null}{retry?<UButton label={String(i18n.t('common:actions.tryAgain'))} secondary onPress={retry}/>:null}</UCard>;
}
export function ULoading(){const p=useUpdatesPalette();return <UCard><ActivityIndicator color={p.accent}/><UT color={p.muted} style={{textAlign:'center'}}>{i18n.t('common:loading')}</UT></UCard>;}
export function UChoices<T extends string>({options,value,onChange,disabled=false}:{options:readonly {value:T;label:string}[];value:T|string;onChange:(v:T)=>void;disabled?:boolean}){
  const p=useUpdatesPalette();return <View className="flex-row flex-wrap" style={{gap:8}}>{options.map(o=>{const selected=o.value===value;return <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{selected,disabled}} disabled={disabled} onPress={()=>onChange(o.value)} style={{minHeight:46,flexGrow:1,borderWidth:1,borderColor:selected?p.accent:p.border,backgroundColor:selected?p.soft:p.surface,paddingHorizontal:12,paddingVertical:11,borderRadius:12,alignItems:'center',justifyContent:'center'}}><UT kind="medium" color={selected?p.accent:p.muted} style={{textAlign:'center'}}>{o.label}</UT></Pressable>;})}</View>;
}
export function updateDate(value:string){return formatLocalizedDateTime(value) || String(i18n.t('common:account.timeUnavailable'));}
