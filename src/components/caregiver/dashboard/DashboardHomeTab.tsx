import React from 'react';
import { Animated, Alert, View } from 'react-native';
import { useRolePalette } from '../../../theme/rolePalette';
import { RAvatar,RButton,RCard,RIcon,RProgress,RRow,RText } from '../../ui/RoleUI';
import type { Task,TaskCategory } from '../../../context/TaskContext';
import type { ApiPatientState } from '../../../services/geofenceService';
import type { Coords,GeofenceZone } from '../../../utils/geofenceUtils';
import { openPhoneDialer } from '../../../utils/emergencyUtils';
import { useAppTranslation } from '../../../i18n';
import { formatLocalizedDate, formatLocalizedDateTime } from '../../../i18n/formatting';
type Props = {
  patientName: string;
  patientPhone: string;
  batteryLevel: number | null;
  batteryColor: string;
  patientCoords: Coords | null;
  coordsTs: number;
  zones: GeofenceZone[];
  unackedAlerts: number;
  hasRealLocation: boolean;
  hasRealZones: boolean;
  patientTasks: Task[];
  routinesAvailable: boolean;
  activeRoutineIndex: number;
  routineItems: Array<{ key: string; category: TaskCategory; iconName?: string; emoji?: string; title: string; meta: string; done: boolean; status: string }>;
  routineCallouts: Array<{ id: string; emoji: string; title: string; message: string; severity: string }>;
  dismissedCallouts: Set<string>;
  capsuleScrollY: Animated.Value;
  showRoutineSummary: boolean;
  onShowPatientProfile: () => void;
  onShowRoutineSummary: () => void;
  onDismissCallout: (id: string) => void;
  onNavigateManage: () => void;
  onNavigateGeofenceMap: () => void;
  patientAge?: number | null;
  patientPhoto?: string | null;
  patientState?: ApiPatientState | null;
  onRefreshLocation?: () => Promise<void>;
  relationshipStatus?: string | null;
  onNavigateCareCircle?: () => void;
  familyCount?: number;
  assignedCaregiver?: string;
  noticeExpiresAt?: string | null;
  onRequestEndCare?: () => void;
};

export const DashboardHomeTab: React.FC<Props> = (v) => {
 const p=useRolePalette('CAREGIVER');
 const {t}=useAppTranslation(['caregiver','common']);
 const [refreshingLocation,setRefreshingLocation]=React.useState(false);
 const required=v.patientTasks.filter(t=>!t.isOptional && t.status!=='cancelled');
 const done=required.filter(t=>t.status==='done').length;
 const overdue=required.filter(t=>t.status==='overdue').length;
 const locationAllowed=v.patientState?.location_sharing_enabled===true && v.patientState?.location_access_allowed!==false && v.patientState?.freshness_tier!=='UNAVAILABLE';
 const hasLocation=locationAllowed && v.hasRealLocation && !!v.patientCoords && Number.isFinite(v.coordsTs) && v.coordsTs>0;
 const ageMs=Date.now()-v.coordsTs;
 const isFresh=hasLocation && ageMs>=-60000 && ageMs<=300000 && v.patientState?.location_state!=='NO_SIGNAL' && v.patientState?.freshness_tier==='CURRENT';
 const locationLabel=v.patientState?.location_sharing_enabled===false || (v.patientState as any)?.location_freshness==='DISABLED'?t('caregiver:homeTab.sharingOff'):!hasLocation?t('caregiver:homeTab.locationUnavailable'):v.patientState?.is_low_confidence?t('caregiver:homeTab.lowConfidence'):!isFresh?t('caregiver:homeTab.lastKnownLocation'):t('caregiver:homeTab.recentLocation');
 const safetyLabel=v.patientState?.sos_active?t('caregiver:homeTab.sosActive'):!isFresh||v.patientState?.is_low_confidence||v.patientState?.safety_verified!==true?t('caregiver:homeTab.safetyNotVerified'):v.patientState?.safety_state==='BREACH'?t('caregiver:homeTab.outsideSafeZone'):v.patientState?.safety_state==='APPROACHING'?t('caregiver:homeTab.approachingBoundary'):v.patientState?.safety_state==='SAFE'?t('caregiver:homeTab.insideSafeZone'):t('caregiver:homeTab.safetyNotVerified');
 const refresh=async()=>{if(refreshingLocation||!v.onRefreshLocation)return;setRefreshingLocation(true);try{await v.onRefreshLocation();}catch{Alert.alert(t('caregiver:homeTab.locationRefreshUnavailable'),t('caregiver:homeTab.tryAgainLater'));}finally{setRefreshingLocation(false);}};
 const call=async()=>{const result=await openPhoneDialer(v.patientPhone);if(!result.ok) Alert.alert(t('common:account.phoneUnavailable'),t('common:account.noPhoneMsg'));};
 return <View style={{gap:14,paddingBottom:12}}>
  <RCard p={p} tint><View className="flex-row items-center gap-3"><RAvatar p={p} name={v.patientName} uri={v.patientPhoto} size={64}/><View className="flex-1 gap-1"><RText p={p} bold size={23}>{v.patientName}</RText><RText p={p} muted size={13}>{v.relationshipStatus==='NOTICE_PERIOD'?t('caregiver:homeTab.noticePeriodStatus'):t('caregiver:homeTab.assignedCareStatus')}</RText></View></View><RButton p={p} secondary label={t('caregiver:homeTab.careProfileBtn')} icon="person-outline" onPress={v.onShowPatientProfile}/></RCard>
  {v.unackedAlerts>0?<RCard p={p} style={{backgroundColor:p.dangerBg}}><RText p={p} bold color={p.danger}>{t('caregiver:homeTab.unackedCount',{count:v.unackedAlerts})}</RText><RText p={p} muted size={13}>{t('caregiver:homeTab.openAlertsHint')}</RText></RCard>:null}
  <RCard p={p}><View className="flex-row items-center gap-3"><RIcon p={p} icon="calendar-outline"/><View className="flex-1"><RText p={p} bold size={19}>{t('caregiver:homeTab.todayRoutinesTitle')}</RText><RText p={p} muted size={13}>{!v.routinesAvailable?t('caregiver:homeTab.routinesUnavailable'):required.length===0?t('caregiver:homeTab.noRequiredToday'):t('caregiver:homeTab.requiredCompleteCount',{done,total:required.length})}</RText></View></View>{v.routinesAvailable && required.length>0?<><RProgress p={p} done={done} total={required.length}/>{overdue>0?<RText p={p} size={13} color={p.danger}>{t('caregiver:homeTab.overdueCount',{count:overdue})}</RText>:null}</>:null}{v.routinesAvailable?v.routineItems.filter(t=>!t.done && t.status!=='cancelled').slice(0,3).map(t=><View key={t.key} style={{borderTopWidth:1,borderColor:p.border,paddingTop:9,gap:3}}><RText p={p} bold>{t.title}</RText><RText p={p} muted size={13}>{t.meta}</RText></View>):null}<RButton p={p} label={t('caregiver:homeTab.allRoutinesBtn')} icon="calendar-outline" onPress={v.onNavigateManage}/>{v.routinesAvailable?<RButton p={p} secondary label={t('caregiver:homeTab.dailySummaryBtn')} onPress={v.onShowRoutineSummary}/>:null}</RCard>
  <RCard p={p}><View className="flex-row items-center gap-3"><RIcon p={p} icon="location-outline"/><View className="flex-1"><RText p={p} bold size={19}>{t('caregiver:homeTab.locationSafetyTitle')}</RText><RText p={p} muted size={13}>{locationLabel}</RText></View></View>{hasLocation?<RText p={p} muted size={12}>{t('caregiver:homeTab.lastReportAt',{time:formatLocalizedDateTime(v.coordsTs)})}</RText>:null}<RText p={p} bold size={14} color={v.patientState?.sos_active?p.danger:p.ink}>{safetyLabel}</RText>{hasLocation && typeof v.batteryLevel==='number' && Number.isFinite(v.batteryLevel) && v.batteryLevel>=0 && v.batteryLevel<=100?<RText p={p} muted size={12}>{t('caregiver:homeTab.reportedBattery',{pct:v.batteryLevel})}</RText>:null}<RText p={p} muted size={12}>{t('caregiver:homeTab.locationSafetyDisclaimer')}</RText><RButton p={p} secondary label={t('caregiver:homeTab.openLocationMap')} icon="map-outline" onPress={v.onNavigateGeofenceMap}/>{v.onRefreshLocation && v.patientState?.location_sharing_enabled!==false && v.patientState?.location_access_allowed!==false?<RButton p={p} secondary label={t('caregiver:homeTab.refreshReportedLocation')} busy={refreshingLocation} onPress={()=>void refresh()}/>:null}</RCard>
  <RCard p={p}><RRow p={p} title={t('caregiver:homeTab.callPatient')} icon="call-outline" onPress={()=>void call()}/>{v.onNavigateCareCircle?<RRow p={p} title={t('caregiver:homeTab.careCircle')} icon="people-outline" onPress={v.onNavigateCareCircle}/>:null}<RRow p={p} title={t('caregiver:homeTab.emergencyGuidance')} icon="alert-circle-outline" onPress={()=>Alert.alert(t('caregiver:homeTab.emergencyHelpTitle'),t('caregiver:homeTab.emergencyHelpBody'))}/></RCard>
  {v.relationshipStatus==='NOTICE_PERIOD'||v.relationshipStatus==='ACTIVE'?<RCard p={p}><RText p={p} bold size={18}>{t('caregiver:homeTab.careArrangementTitle')}</RText><RText p={p} muted>{v.relationshipStatus==='NOTICE_PERIOD'?(v.noticeExpiresAt?t('caregiver:homeTab.noticeActiveUntil',{date:formatLocalizedDate(v.noticeExpiresAt)}):t('caregiver:homeTab.noticeActive')):t('caregiver:homeTab.relationshipActive')}</RText>{v.relationshipStatus==='ACTIVE'&&v.onRequestEndCare?<RButton p={p} danger label={t('caregiver:homeTab.requestEndCare')} onPress={v.onRequestEndCare}/>:null}</RCard>:null}
 </View>;
};
