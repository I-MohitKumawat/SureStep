import React,{useState} from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { PatientStackParams } from '../../types/navigation.types';
import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { getActivityById } from '../../activities/activityData';
import { ActivityText, ActivityHeader, ActivityPanel, ActivitySymbol, ActivityButton, activityCopy, useActivityPalette } from '../../components/activities/ActivityUI';
import { useAppTranslation } from '../../i18n';
type Props=NativeStackScreenProps<PatientStackParams,'ActivityDetailScreen'>;
export const ActivityDetailScreen:React.FC<Props>=({navigation,route})=>{
 const {t}=useAppTranslation(['patient','common']);
 const checks=[t('patient:activitiesDetail.check1'),t('patient:activitiesDetail.check2')];
 const p=useActivityPalette();const a=getActivityById(route.params.activityId);const [checked,setChecked]=useState<boolean[]>([false,false]);const ready=checked.every(Boolean);
 return <ScreenContainer edges={['top','bottom','left','right']} style={{backgroundColor:p.bg,paddingHorizontal:16,paddingVertical:8}}><ActivityHeader title={t('patient:activitiesDetail.screenTitle')} onBack={()=>navigation.goBack()}/><ScrollView contentContainerStyle={{gap:18,paddingVertical:16}} showsVerticalScrollIndicator={false}>{!a?<ActivityPanel><ActivityText>{t('patient:activitiesDetail.unavailable')}</ActivityText><ActivityButton label={t('common:actions.goBack')} onPress={()=>navigation.goBack()}/></ActivityPanel>:<><ActivityPanel style={{alignItems:'center',backgroundColor:p.soft,padding:24}}><ActivitySymbol activity={a} large/><ActivityText kind="title" center>{activityCopy(a).title}</ActivityText><ActivityText center>{activityCopy(a).description}</ActivityText></ActivityPanel><ActivityPanel><ActivityText kind="heading">{t('patient:activitiesDetail.howToPlay')}</ActivityText><ActivityText>{activityCopy(a).instruction}</ActivityText><ActivityText kind="small">{t('patient:activitiesDetail.paceNote')}</ActivityText></ActivityPanel><ActivityPanel><ActivityText kind="heading">{t('patient:activitiesDetail.beforeStart')}</ActivityText>{checks.map((label,i)=><Pressable key={i} accessibilityRole="checkbox" accessibilityState={{checked:checked[i]}} accessibilityLabel={label} onPress={()=>setChecked(old=>old.map((v,j)=>j===i?!v:v))} className="flex-row items-center gap-3 rounded-[12px] border p-3 min-h-[54px]" style={{borderColor:checked[i]?p.accent:p.border,backgroundColor:checked[i]?p.soft:p.surface}}><Ionicons name={checked[i]?'checkbox':'square-outline'} size={25} color={p.accent}/><View className="flex-1"><ActivityText>{label}</ActivityText></View></Pressable>)}</ActivityPanel><ActivityButton label={t('patient:activitiesDetail.startActivity')} icon="play-outline" disabled={!ready} onPress={()=>navigation.navigate('ActivityPlayScreen',{activityId:a.id})}/></>}</ScrollView></ScreenContainer>;
};
