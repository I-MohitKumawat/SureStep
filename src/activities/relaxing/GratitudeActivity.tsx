import React,{useState} from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ActivityPanel,ActivityButton,ActivityText,useActivityPalette } from '../../components/activities/ActivityUI';
import { useAppTranslation } from '../../i18n';
import type { GameProps } from '../../games/gameProps';
const promptKeys=['0','1','2','3','4'] as const;
export function GratitudeActivity({onDone,onScoreUpdate,paused}:GameProps){const {t}=useAppTranslation('patient');const p=useActivityPalette();const [index,setIndex]=useState(0);return <ActivityPanel style={{alignItems:'center',padding:24}}><View className="w-24 h-24 rounded-[26px] items-center justify-center" style={{backgroundColor:p.soft}}><Ionicons name="heart-outline" size={48} color={p.accent}/></View><ActivityText kind="small">{t('activitiesPlay.promptCounter',{current:index+1,total:promptKeys.length})}</ActivityText><ActivityText kind="title" center>{t(`activitiesPlay.gratitudePrompts.${promptKeys[index]}` as any)}</ActivityText><ActivityText center>{t('activitiesPlay.gratitudeHint')}</ActivityText><View className="w-full gap-3"><ActivityButton label={index===promptKeys.length-1?t('activitiesPlay.done'):t('activitiesPlay.next')} disabled={paused} onPress={()=>{onScoreUpdate(20);if(index===promptKeys.length-1)onDone(100);else setIndex(i=>i+1);}}/>{index>0&&<ActivityButton label={t('activitiesPlay.previous')} secondary disabled={paused} onPress={()=>setIndex(i=>Math.max(0,i-1))}/>}</View></ActivityPanel>;}
