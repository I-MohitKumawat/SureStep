import React from 'react';
import { Animated, Alert, View } from 'react-native';
import { useRolePalette } from '../../../theme/rolePalette';
import { RAvatar,RButton,RCard,RIcon,RProgress,RRow,RText } from '../../ui/RoleUI';
import type { Task,TaskCategory } from '../../../context/TaskContext';
import type { ApiPatientState } from '../../../services/geofenceService';
import type { Coords,GeofenceZone } from '../../../utils/geofenceUtils';
import { openPhoneDialer } from '../../../utils/emergencyUtils';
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
 const [refreshingLocation,setRefreshingLocation]=React.useState(false);
 const required=v.patientTasks.filter(t=>!t.isOptional && t.status!=='cancelled');
 const done=required.filter(t=>t.status==='done').length;
 const overdue=required.filter(t=>t.status==='overdue').length;
 const locationAllowed=v.patientState?.location_sharing_enabled===true && v.patientState?.location_access_allowed!==false && v.patientState?.freshness_tier!=='UNAVAILABLE';
 const hasLocation=locationAllowed && v.hasRealLocation && !!v.patientCoords && Number.isFinite(v.coordsTs) && v.coordsTs>0;
 const ageMs=Date.now()-v.coordsTs;
 const isFresh=hasLocation && ageMs>=-60000 && ageMs<=300000 && v.patientState?.location_state!=='NO_SIGNAL' && v.patientState?.freshness_tier==='CURRENT';
 const locationLabel=v.patientState?.location_sharing_enabled===false || (v.patientState as any)?.location_freshness==='DISABLED'?'Location sharing is off':!hasLocation?'Location unavailable':v.patientState?.is_low_confidence?'Location confidence low':!isFresh?'Last known location':'Recent reported location';
 const safetyLabel=v.patientState?.sos_active?'SOS active':!isFresh||v.patientState?.is_low_confidence||v.patientState?.safety_verified!==true?'Safety not verified':v.patientState?.safety_state==='BREACH'?'Outside safe zone':v.patientState?.safety_state==='APPROACHING'?'Approaching boundary':v.patientState?.safety_state==='SAFE'?'Inside a monitored safe zone':'Safety not verified';
 const refresh=async()=>{if(refreshingLocation||!v.onRefreshLocation)return;setRefreshingLocation(true);try{await v.onRefreshLocation();}catch{Alert.alert('Location refresh unavailable','Try again later.');}finally{setRefreshingLocation(false);}};
 const call=async()=>{const result=await openPhoneDialer(v.patientPhone);if(!result.ok) Alert.alert('Phone unavailable','Could not open the phone dialer for this contact.');};
 return <View style={{gap:14,paddingBottom:12}}>
  <RCard p={p} tint><View className="flex-row items-center gap-3"><RAvatar p={p} name={v.patientName} uri={v.patientPhoto} size={64}/><View className="flex-1 gap-1"><RText p={p} bold size={23}>{v.patientName}</RText><RText p={p} muted size={13}>{v.relationshipStatus==='NOTICE_PERIOD'?'Notice period':'Assigned care'}</RText></View></View><RButton p={p} secondary label="Care profile" icon="person-outline" onPress={v.onShowPatientProfile}/></RCard>
  {v.unackedAlerts>0?<RCard p={p} style={{backgroundColor:p.dangerBg}}><RText p={p} bold color={p.danger}>{v.unackedAlerts} unacknowledged alerts</RText><RText p={p} muted size={13}>Open Alerts below to review and respond.</RText></RCard>:null}
  <RCard p={p}><View className="flex-row items-center gap-3"><RIcon p={p} icon="calendar-outline"/><View className="flex-1"><RText p={p} bold size={19}>Today's routines</RText><RText p={p} muted size={13}>{!v.routinesAvailable?'Routine information unavailable':required.length===0?'No required routines today':`${done} of ${required.length} required complete`}</RText></View></View>{v.routinesAvailable && required.length>0?<><RProgress p={p} done={done} total={required.length}/>{overdue>0?<RText p={p} size={13} color={p.danger}>{overdue} overdue</RText>:null}</>:null}{v.routinesAvailable?v.routineItems.filter(t=>!t.done && t.status!=='cancelled').slice(0,3).map(t=><View key={t.key} style={{borderTopWidth:1,borderColor:p.border,paddingTop:9,gap:3}}><RText p={p} bold>{t.title}</RText><RText p={p} muted size={13}>{t.meta}</RText></View>):null}<RButton p={p} label="All routines" icon="calendar-outline" onPress={v.onNavigateManage}/>{v.routinesAvailable?<RButton p={p} secondary label="Daily summary" onPress={v.onShowRoutineSummary}/>:null}</RCard>
  <RCard p={p}><View className="flex-row items-center gap-3"><RIcon p={p} icon="location-outline"/><View className="flex-1"><RText p={p} bold size={19}>Location & safety</RText><RText p={p} muted size={13}>{locationLabel}</RText></View></View>{hasLocation?<RText p={p} muted size={12}>Last report: {new Date(v.coordsTs).toLocaleString()}</RText>:null}<RText p={p} bold size={14} color={v.patientState?.sos_active?p.danger:p.ink}>{safetyLabel}</RText>{hasLocation && typeof v.batteryLevel==='number' && Number.isFinite(v.batteryLevel) && v.batteryLevel>=0 && v.batteryLevel<=100?<RText p={p} muted size={12}>Reported battery: {v.batteryLevel}%</RText>:null}<RText p={p} muted size={12}>A location report does not confirm patient safety.</RText><RButton p={p} secondary label="Open location map" icon="map-outline" onPress={v.onNavigateGeofenceMap}/>{v.onRefreshLocation && v.patientState?.location_sharing_enabled!==false && v.patientState?.location_access_allowed!==false?<RButton p={p} secondary label="Refresh reported location" busy={refreshingLocation} onPress={()=>void refresh()}/>:null}</RCard>
  <RCard p={p}><RRow p={p} title="Call patient" icon="call-outline" onPress={()=>void call()}/>{v.onNavigateCareCircle?<RRow p={p} title="Care Circle" icon="people-outline" onPress={v.onNavigateCareCircle}/>:null}<RRow p={p} title="Emergency guidance" icon="alert-circle-outline" onPress={()=>Alert.alert('Emergency assistance','For an immediate emergency, contact local emergency services and coordinate with the care team.')}/></RCard>
  {v.relationshipStatus==='NOTICE_PERIOD'||v.relationshipStatus==='ACTIVE'?<RCard p={p}><RText p={p} bold size={18}>Care arrangement</RText><RText p={p} muted>{v.relationshipStatus==='NOTICE_PERIOD'?`Notice period active${v.noticeExpiresAt?' until '+new Date(v.noticeExpiresAt).toLocaleDateString():''}.`:'Your care relationship is active.'}</RText>{v.relationshipStatus==='ACTIVE'&&v.onRequestEndCare?<RButton p={p} danger label="Request to end care" onPress={v.onRequestEndCare}/>:null}</RCard>:null}
 </View>;
};
