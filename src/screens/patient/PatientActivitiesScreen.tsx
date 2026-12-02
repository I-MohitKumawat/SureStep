import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { ACTIVITY_CATALOGUE, getActivityById } from '../../activities/activityData';
import { ActivityText, ActivityPanel, ActivityButton, ActivitySymbol, activityCopy, useActivityPalette } from '../../components/activities/ActivityUI';

export const PatientActivitiesView: React.FC<{navigation:any}> = ({navigation}) => {
 const p=useActivityPalette(); const breathing=getActivityById('breathing-exercise');
 const open=(id:string)=>navigation.navigate('ActivityDetailScreen',{activityId:id});
 return <View className="flex-1" style={{backgroundColor:p.bg}}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{padding:16,paddingBottom:28,gap:20}}>
 <View className="flex-row items-start gap-3"><View className="flex-1 gap-1"><ActivityText kind="title">Activities</ActivityText><ActivityText>Choose something you enjoy.</ActivityText></View><Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={()=>navigation.navigate('PatientSettingsScreen')} className="w-12 h-12 rounded-[14px] items-center justify-center" style={{backgroundColor:p.soft}}><Ionicons name="settings-outline" size={23} color={p.accent}/></Pressable></View>
 {breathing&&<ActivityPanel style={{backgroundColor:p.soft,borderColor:p.border}}><View className="flex-row items-center gap-3"><ActivitySymbol activity={breathing} large/><View className="flex-1 gap-1"><ActivityText kind="heading">A quiet moment</ActivityText><ActivityText>Relax at your own pace.</ActivityText></View></View><ActivityButton label="Breathe and relax" icon="leaf-outline" onPress={()=>open(breathing.id)}/></ActivityPanel>}
 {ACTIVITY_CATALOGUE.map(category=><View key={category.id} className="gap-3"><ActivityText kind="heading">{category.id==='games'?'Games':category.id==='workout'?'Gentle movement':'Relaxation'}</ActivityText>{category.activities.map(a=><Pressable key={a.id} onPress={()=>open(a.id)} accessibilityRole="button" accessibilityLabel={activityCopy(a).title} className="rounded-[18px] border p-3 flex-row items-center gap-3 min-h-[84px]" style={({pressed})=>({backgroundColor:p.surface,borderColor:p.border,opacity:pressed?0.78:1})}><ActivitySymbol activity={a}/><View className="flex-1 gap-1"><ActivityText kind="heading">{activityCopy(a).title}</ActivityText><ActivityText kind="small">{activityCopy(a).description}</ActivityText></View><Ionicons name="chevron-forward" size={20} color={p.muted}/></Pressable>)}</View>)}
 <ActivityButton label="Activity history" icon="time-outline" secondary onPress={()=>navigation.navigate('ActivityReportsScreen')}/>
 </ScrollView></View>;
};
export const PatientActivitiesScreen: React.FC<any> = ({navigation}) => {const p=useActivityPalette();return <ScreenContainer edges={['top','left','right']} style={{backgroundColor:p.bg,paddingHorizontal:0,paddingVertical:0}}><PatientActivitiesView navigation={navigation}/></ScreenContainer>;};
