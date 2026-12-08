import React from 'react';
import {Pressable,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {TABS} from '../../../constants/caregiverDashboard';
import type {CaregiverTab} from '../../../types/caregiverDashboard.types';
import {useRolePalette} from '../../../theme/rolePalette';
import {RText} from '../../ui/RoleUI';
import {useAppTranslation} from '../../../i18n';
export interface DashboardBottomBarProps{activeTab:CaregiverTab;notificationCount:number;onSelectTab:(tab:CaregiverTab)=>void;}
const TAB_KEY:Record<CaregiverTab,string>={Home:'tabs.home',Work:'tabs.patients',Alerts:'tabs.alerts',Settings:'tabs.profile'};
export const DashboardBottomBar:React.FC<DashboardBottomBarProps>=({activeTab,onSelectTab})=>{const p=useRolePalette('CAREGIVER');const {t}=useAppTranslation('common');return <View className="flex-row border-t px-2 py-2" style={{backgroundColor:p.surface,borderColor:p.border}}>{TABS.map(tab=>{const selected=activeTab===tab.id;return <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{selected}} onPress={()=>onSelectTab(tab.id)} className="flex-1 min-h-[58px] items-center justify-center gap-1"><View className="h-[32px] w-[48px] rounded-full items-center justify-center" style={{backgroundColor:selected?p.soft:'transparent'}}><Ionicons name={selected?tab.activeIcon:tab.icon} size={23} color={selected?p.accent:p.muted}/></View><RText p={p} size={12} bold={selected} color={selected?p.accent:p.muted}>{t(TAB_KEY[tab.id])}</RText><View style={{height:3,width:18,borderRadius:2,backgroundColor:selected?p.accent:'transparent'}}/></Pressable>;})}</View>;};
