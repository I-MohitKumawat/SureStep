import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, Text, View, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../theme/ThemeContext';
import { F } from '../../theme/fonts';
import { AuthorizedAvatarImage } from '../shared/AuthorizedAvatarImage';
import { KeyboardAwareScreenContainer, useKeyboardScrollIntoView } from '../shared/KeyboardAwareContainer';
import type { CirclePatient } from '../../services/careCircleService';
import i18n, { useAppTranslation } from '../../i18n';
import { getIndicSafeTextStyle } from '../../i18n/typography';

export type FamilyIcon = React.ComponentProps<typeof Ionicons>['name'];
export function useFamilyPalette() {
  const dark = useTheme().mode === 'dark';
  const caregiver = useAuth().user?.role === 'CAREGIVER';
  if (caregiver) {
    return dark
      ? { dark, bg:'#19171F', surface:'#23202A', soft:'#26373B', border:'#3D4F54', ink:'#F4F8F9', muted:'#A3B8BC', accent:'#9AE1E8', primary:'#256C78', danger:'#FCA5A5', dangerBg:'#42282F', success:'#A7F3D0', successBg:'#203B34', warning:'#FCD34D' }
      : { dark, bg:'#F2F8F8', surface:'#FFFFFF', soft:'#E1F0F2', border:'#BED9DC', ink:'#1C2B2E', muted:'#546C70', accent:'#256C78', primary:'#256C78', danger:'#B91C1C', dangerBg:'#FEF2F2', success:'#166534', successBg:'#EAF6ED', warning:'#92400E' };
  }
  return dark ? { dark, bg:'#18151E', surface:'#24202D', soft:'#30283F', border:'#64566F', ink:'#F5F1FA', muted:'#C2B6CF', accent:'#D4C2F8', primary:'#59436F', danger:'#FCA5A5', dangerBg:'#42282F', success:'#A7F3D0', successBg:'#203B34', warning:'#FCD34D' } : { dark, bg:'#F7F4FA', surface:'#FFFFFF', soft:'#ECE3F8', border:'#D4C9E0', ink:'#292337', muted:'#655B73', accent:'#59436F', primary:'#59436F', danger:'#B91C1C', dangerBg:'#FEF2F2', success:'#166534', successBg:'#EAF6ED', warning:'#92400E' };
}
export function FT({children, size=14, kind='body', color, style}: {children:React.ReactNode;size?:number;kind?:'body'|'medium'|'heading';color?:string;style?:TextStyle}) {
  const p=useFamilyPalette();
  return <Text style={[{fontFamily:kind==='heading'?F.semiBold:kind==='medium'?F.medium:F.regular,fontSize:size,color:color??p.ink},getIndicSafeTextStyle(size,{latinRatio:1.45}),style]}>{children}</Text>;
}
export function FamilyPage({children, title, subtitle, back, right, onRefresh, refreshing=false, standalone=false}: {children:React.ReactNode;title:string;subtitle?:string;back?:()=>void;right?:React.ReactNode;onRefresh?:()=>void;refreshing?:boolean;standalone?:boolean}) {
  const p=useFamilyPalette();
  const { t } = useAppTranslation('common');
  const insets=useSafeAreaInsets();
  const scrollProps=useKeyboardScrollIntoView();
  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:p.bg}}>
    <KeyboardAwareScreenContainer applyBottomSafeArea={standalone}>
    <View className="flex-row items-center" style={{paddingHorizontal:20,paddingVertical:14,gap:12}}>
      {back?<FamilyIconButton icon="chevron-back" label={t('actions.goBack')} onPress={back}/>:null}
      <View className="flex-1" style={{minWidth:0}}><FT size={24} kind="heading">{title}</FT>{subtitle?<FT size={13} color={p.muted}>{subtitle}</FT>:null}</View>{right}
    </View>
    <ScrollView ref={scrollProps.scrollRef} onScroll={scrollProps.onScroll} scrollEventThrottle={scrollProps.scrollEventThrottle} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:20,paddingTop:4,paddingBottom:standalone?28:96+insets.bottom,gap:16,width:'100%',maxWidth:760,alignSelf:'center'}} refreshControl={onRefresh?<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={p.accent} colors={[p.primary]}/>:undefined}>{children}</ScrollView>
    </KeyboardAwareScreenContainer>
  </SafeAreaView>;
}
export function FamilyCard({children,style}: {children:React.ReactNode;style?:ViewStyle}) {const p=useFamilyPalette();return <View style={[{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:20,padding:16,gap:12},style]}>{children}</View>;}
export function FamilySection({title,action,onAction}: {title:string;action?:string;onAction?:()=>void}) {const p=useFamilyPalette();return <View className="flex-row items-center justify-between" style={{gap:12}}><View className="flex-1"><FT size={18} kind="heading">{title}</FT></View>{action&&onAction?<Pressable accessibilityRole="button" onPress={onAction} style={{minHeight:44,justifyContent:'center'}}><FT kind="medium" color={p.accent}>{action}</FT></Pressable>:null}</View>;}
export function FamilyIconButton({icon,label,onPress}: {icon:FamilyIcon;label:string;onPress:()=>void}){const p=useFamilyPalette();return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{width:46,height:46,borderRadius:14,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,alignItems:'center',justifyContent:'center',opacity:1}}><Ionicons name={icon} size={23} color={p.accent}/></Pressable>;}
export function FamilyButton({label,onPress,icon,secondary=false,danger=false,disabled=false,busy=false}: {label:string;onPress:()=>void;icon?:FamilyIcon;secondary?:boolean;danger?:boolean;disabled?:boolean;busy?:boolean}){const p=useFamilyPalette();const fg=danger?p.danger:secondary?p.accent:'#FFFFFF';return <Pressable accessibilityRole="button" accessibilityState={{disabled:disabled||busy,busy}} disabled={disabled||busy} onPress={onPress} style={{minHeight:50,padding:12,borderRadius:13,backgroundColor:danger?p.dangerBg:secondary?p.soft:p.primary,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,opacity:disabled||busy?0.55:1}}>{busy?<ActivityIndicator color={fg}/>:icon?<Ionicons name={icon} size={19} color={fg}/>:null}<FT kind="heading" color={fg} size={15} style={{flexShrink:1,textAlign:'center'}}>{label}</FT></Pressable>;}
export function FamilyAvatar({name,uri,size=48}: {name:string;uri?:string|null;size?:number}){const p=useFamilyPalette();return <View style={{width:size,height:size,borderRadius:size/2,backgroundColor:p.soft,alignItems:'center',justifyContent:'center',overflow:'hidden'}}><AuthorizedAvatarImage uri={uri} accessibilityLabel={String(i18n.t('common:account.profilePhoto',{name}))} style={{width:size,height:size}} fallback={<FT size={Math.round(size*0.38)} kind="heading" color={p.accent}>{name.trim()[0]?.toUpperCase()||'?'}</FT>}/></View>;}
export function FamilyRow({icon,title,subtitle,onPress,leading,trailing,danger=false}: {icon?:FamilyIcon;title:string;subtitle?:string;onPress?:()=>void;leading?:React.ReactNode;trailing?:React.ReactNode;danger?:boolean}){const p=useFamilyPalette();const inner=<>{leading??(icon?<View style={{width:44,height:44,borderRadius:13,backgroundColor:danger?p.dangerBg:p.soft,alignItems:'center',justifyContent:'center'}}><Ionicons name={icon} size={22} color={danger?p.danger:p.accent}/></View>:null)}<View className="flex-1" style={{minWidth:0,gap:2}}><FT kind="medium" size={15} color={danger?p.danger:undefined}>{title}</FT>{subtitle?<FT size={13} color={p.muted}>{subtitle}</FT>:null}</View>{trailing??(onPress?<Ionicons name="chevron-forward" size={18} color={p.muted}/>:null)}</>;const style:ViewStyle={minHeight:56,flexDirection:'row',alignItems:'center',gap:12,paddingVertical:6};return onPress?<Pressable accessibilityRole="button" onPress={onPress} style={style}>{inner}</Pressable>:<View style={style}>{inner}</View>;}
export function FamilyNotice({title,message,retry,error=false}: {title:string;message?:string;retry?:()=>void;error?:boolean}) {const p=useFamilyPalette();const {t}=useAppTranslation('common');return <FamilyCard style={{backgroundColor:error?p.dangerBg:p.surface}}><FT kind="heading" color={error?p.danger:undefined}>{title}</FT>{message?<FT color={p.muted}>{message}</FT>:null}{retry?<FamilyButton label={t('actions.tryAgain')} secondary onPress={retry}/>:null}</FamilyCard>;}
export function FamilyLoading(){const p=useFamilyPalette();const {t}=useAppTranslation('common');return <FamilyCard><ActivityIndicator color={p.accent}/><FT color={p.muted} style={{textAlign:'center'}}>{t('loading')}</FT></FamilyCard>;}
export function PatientChoice({patients,selected,onSelect}: {patients:CirclePatient[];selected?:string;onSelect:(id:string)=>void}) {const p=useFamilyPalette();const {t}=useAppTranslation('family');return <FamilyCard><FT size={13} color={p.muted}>{t('home.managingCareFor')}</FT>{patients.map(pt=><Pressable key={pt.id} accessibilityRole="radio" accessibilityState={{selected:pt.id===selected}} onPress={()=>onSelect(pt.id)} style={{flexDirection:'row',alignItems:'center',gap:10,padding:10,minHeight:58,borderRadius:14,borderWidth:1,borderColor:pt.id===selected?p.accent:p.border,backgroundColor:pt.id===selected?p.soft:p.surface}}><FamilyAvatar name={pt.name} uri={pt.photo_url} size={40}/><View className="flex-1"><FT kind="heading">{pt.name}</FT>{pt.relationship_label?<FT color={p.muted} size={12}>{pt.relationship_label}</FT>:null}</View><Ionicons name={pt.id===selected?'radio-button-on':'radio-button-off'} size={22} color={p.accent}/></Pressable>)}</FamilyCard>;}
// Scope every result to the account/circle/patient key. Preserve same-key data while refreshing to avoid UI flicker, and discard late responses after blur or scope changes.
export function useFamilyRead<T>(key:string|null, read:()=>Promise<T>){
  const [result,setResult]=useState<{key:string;value?:T;error?:boolean}|null>(null);
  const [fetching,setFetching]=useState(false);
  const [revision,setRevision]=useState(0);
  const retry=useCallback(()=>setRevision(v=>v+1),[]);
  useFocusEffect(useCallback(()=>{
    if(!key)return;
    let current=true;
    setResult(prev=>(prev&&prev.key===key?prev:null));
    setFetching(true);
    void read().then(value=>{
      if(current){setResult({key,value});setFetching(false);}
    }).catch(()=>{
      if(current){setResult(prev=>(prev&&prev.key===key&&prev.value!==undefined?{key,value:prev.value,error:true}:{key,error:true}));setFetching(false);}
    });
    return()=>{current=false;};
  },[key,read,revision]));
  const scoped=result?.key===key?result:null;
  return {data:scoped?.value,error:!!scoped?.error,loading:!!key&&(!scoped||fetching),retry};
}
export function useFamilyFocusRefresh(refresh:()=>Promise<void>){useFocusEffect(useCallback(()=>{void refresh().catch(()=>{});},[refresh]));}
