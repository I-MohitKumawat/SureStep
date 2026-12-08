import React from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import type { Activity } from '../../activities/activityData';
import i18n from '../../i18n';
import { getIndicSafeTextStyle } from '../../i18n/typography';

type Icon = React.ComponentProps<typeof Ionicons>['name'];
export const useActivityPalette = () => {
  const {mode} = useTheme();
  return mode === 'dark' ? {bg:'#121816', surface:'#1C2422', text:'#F5F7F6', muted:'#A9B8B1', border:'#30453B', soft:'#203E32', accent:'#6EE7B7', dark:true} : {bg:'#FAF8F5', surface:'#FFFFFF', text:'#161E1C', muted:'#52605D', border:'#DFE9E4', soft:'#E4F3EC', accent:'#0E7A67', dark:false};
};
const COPY: Record<string,{title:string; description:string; instruction:string; icon:Icon}> = {
  'memory-match':{title:'Match the pairs', description:'Find two cards that match.', instruction:'Choose a set of cards. Turn over two cards and look for a match.', icon:'copy-outline'},
  'word-search':{title:'Make a word', description:'Choose letters to spell a familiar word.', instruction:'Tap the letters in the same order as the word shown.', icon:'text-outline'},
  'jigsaw-puzzle':{title:'Number puzzle', description:'Put four numbers in order.', instruction:'Tap two numbers to swap them. Arrange them from 1 to 4.', icon:'grid-outline'},
  'sit-and-step':{title:'Seated steps', description:'Gentle movement while sitting.', instruction:'Sit in a stable chair. Lift each knee only as comfortable, then tap the button.', icon:'walk-outline'},
  'spin-and-strengthen':{title:'Arm circles', description:'Move your arms gently.', instruction:'Make small comfortable circles, forward and then backward. Stop if uncomfortable.', icon:'sync-outline'},
  'neck-relief':{title:'Gentle neck movement', description:'Slow, comfortable movement.', instruction:'Move gently only within a comfortable range. Do not force a stretch.', icon:'body-outline'},
  'music-listen':{title:'Listen to music', description:'Enjoy a gentle melody.', instruction:'Choose a melody, then play it when you are ready.', icon:'musical-notes-outline'},
  'meditation':{title:'Quiet moments', description:'Think about familiar, comforting things.', instruction:'Open each card and read its prompt. Take as long as you like.', icon:'heart-outline'},
  'breathing-exercise':{title:'Breathe and relax', description:'A quiet breathing guide at your own pace.', instruction:'Breathe comfortably in and out. Tap Next when you are ready.', icon:'leaf-outline'},
};
const TITLE_KEY_BY_ID: Record<string, string> = {
  'memory-match': 'patient:activities.pairsTitle',
  'word-search': 'patient:activities.wordTitle',
  'jigsaw-puzzle': 'patient:activities.numberTitle',
  'sit-and-step': 'patient:activities.stepsTitle',
  'spin-and-strengthen': 'patient:activities.armTitle',
  'neck-relief': 'patient:activities.neckTitle',
  'music-listen': 'patient:activities.musicTitle',
  meditation: 'patient:activities.quietTitle',
  'breathing-exercise': 'patient:activities.breatheTitle',
};
export function activityCopy(a: Activity) {
  const base = COPY[a.id] ?? {title:a.title,description:a.subtitle,instruction:a.instructions[0] ?? '',icon:'sparkles-outline' as Icon};
  const key = TITLE_KEY_BY_ID[a.id];
  return key ? { ...base, title: String(i18n.t(key as any, { defaultValue: base.title })) } : base;
}
export function ActivityText({children, kind='body', center=false}:{children:React.ReactNode;kind?:'title'|'heading'|'body'|'small';center?:boolean}) {
  const p=useActivityPalette();
  const size = kind==='title'?26:kind==='heading'?19:kind==='body'?16:13;
  const cls = kind==='title'||kind==='heading'?'font-inter-semibold':kind==='body'?'font-inter-regular':'font-inter-medium';
  return <Text className={cls} style={[{fontSize:size,color:kind==='small'?p.muted:p.text,textAlign:center?'center':'left'},getIndicSafeTextStyle(size,{latinRatio:1.42})]}>{children}</Text>;
}
export function ActivityPanel({children,style}:{children:React.ReactNode;style?:ViewStyle}) {
  const p=useActivityPalette(); return <View className="rounded-[20px] border p-4 gap-3" style={[{backgroundColor:p.surface,borderColor:p.border},style]}>{children}</View>;
}
export function ActivityButton({label,onPress,icon,secondary=false,disabled=false}:{label:string;onPress:()=>void;icon?:Icon;secondary?:boolean;disabled?:boolean}) {
  const p=useActivityPalette(); const color=secondary?p.accent:'#FFFFFF';
  return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} android_ripple={{color:secondary?p.soft:'rgba(255,255,255,0.22)'}} className="min-h-[54px] rounded-[15px] px-4 py-3 flex-row items-center justify-center gap-2" style={{backgroundColor:secondary?p.soft:'#0E7A67',borderWidth:secondary?1:0,borderColor:secondary?p.border:'transparent',opacity:disabled?0.45:1}}>{icon&&<Ionicons name={icon} size={22} color={color}/>}<Text className="font-inter-semibold text-[16px] shrink text-center" style={[{color},getIndicSafeTextStyle(16,{latinRatio:1.4})]}>{label}</Text></Pressable>;
}
export function ActivityHeader({title,onBack}:{title:string;onBack:()=>void}) {
  const p=useActivityPalette(); return <View className="flex-row items-center gap-3 py-2"><Pressable accessibilityRole="button" accessibilityLabel={String(i18n.t('common:actions.back'))} onPress={onBack} android_ripple={{color:p.soft}} className="w-12 h-12 rounded-[14px] items-center justify-center" style={{backgroundColor:p.soft}}><Ionicons name="chevron-back" size={25} color={p.accent}/></Pressable><View className="flex-1"><ActivityText kind="heading">{title}</ActivityText></View></View>;
}
export function ActivitySymbol({activity,large=false}:{activity:Activity;large?:boolean}) {
 const p=useActivityPalette(); const c=activity.categoryId==='games'?(p.dark?['#C4B5FD','#302942']:['#655481','#ECE3F8']):activity.categoryId==='workout'?(p.dark?['#7DD3FC','#1D3541']:['#256C78','#D2F1F1']):[p.accent,p.soft];
 return <View className="items-center justify-center" style={{backgroundColor:c[1],width:large?100:56,height:large?100:56,borderRadius:large?28:16}}><Ionicons name={activityCopy(activity).icon} size={large?48:28} color={c[0]}/></View>;
}
