import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { ScreenContainer } from '../shared/ScreenContainer';
import { SureStepMapView, type MapCoordinate, type MapMember, type MapZone } from '../shared/SureStepMapView';
import { AuthorizedAvatarImage } from '../shared/AuthorizedAvatarImage';
import { validMapCoordinate, openExternalMap } from '../../utils/externalMapNavigation';
import { openPhoneDialer } from '../../utils/emergencyUtils';
import { haversineMeters } from '../../utils/geofenceUtils';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import type { SafetyAlert } from '../../services/safetyService';

export type LiveMapRole = 'FAMILY' | 'CAREGIVER';
export type LocationReport = {
  coords: MapCoordinate | null;
  recordedAt: number | null;
  sharing: boolean | undefined;
  access: boolean | undefined;
  freshness: string | undefined;
  lowConfidence: boolean | undefined;
  safetyVerified: boolean | undefined;
  safetyState?: string;
  observation?: string;
  zoneName?: string | null;
  accuracy?: number | null;
  speed?: number | null;
  battery?: number | null;
};
export type SafetyMapProfile = { id: string; name: string; photoUrl: string | null; phone: string | null };
export type LiveSafetyMapProps = {
  role: LiveMapRole;
  userId: string;
  profile: SafetyMapProfile;
  report: LocationReport | null;
  zones: MapZone[] | null;
  alerts: SafetyAlert[] | null;
  members?: MapMember[];
  owner: boolean;
  refreshing: boolean;
  busy: boolean;
  error?: string | null;
  onBack: () => void;
  onRefresh: () => void;
  onZones: () => void;
  onCircle: () => void;
  onAlertDetail?: (alert: SafetyAlert) => void;
  onRespond: (alert: SafetyAlert) => void;
  onResolve?: (alert: SafetyAlert) => void;
};
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const validTime = (x: unknown, now: number): x is number => finite(x) && x > 0 && x <= now + 60_000;
const iconType = (x: React.ComponentProps<typeof Feather>['name']) => x;
type IconName = ReturnType<typeof iconType>;

export function usableLocation(r: LocationReport | null, now: number): r is LocationReport & { coords: MapCoordinate; recordedAt: number } {
  return !!r && r.sharing === true && r.access === true && ['CURRENT', 'RECENT', 'STALE'].includes(r.freshness ?? '') && validMapCoordinate(r.coords) && validTime(r.recordedAt, now);
}
export function getDisplayStatus(r: LocationReport | null, now: number, zones: MapZone[] | null, incidentsKnown: boolean, open: boolean) {
  if (r?.sharing === false || r?.freshness === 'DISABLED') return { label: 'Location sharing off', tone: 'muted' as const };
  if (!usableLocation(r, now)) return { label: 'Location unavailable', tone: 'muted' as const };
  if (!finite(r.accuracy) || r.accuracy < 0 || r.accuracy > 50 || r.lowConfidence !== false) return { label: 'GPS confidence low or unknown', tone: 'warning' as const };
  if (r.freshness !== 'CURRENT' || now - r.recordedAt > 300_000) return { label: 'Last known location', tone: 'muted' as const };
  if (!incidentsKnown || open) return { label: 'Current safety not confirmed', tone: 'warning' as const };
  if (zones?.length === 0) return { label: 'No active safe zones', tone: 'muted' as const };
  if (r.safetyVerified === true && r.safetyState === 'SAFE' && r.observation === 'CONFIRMED_IN_ZONE' && zones?.length) return { label: r.zoneName ? `Inside ${r.zoneName}` : 'Inside safe zone', tone: 'safe' as const };
  if (r.observation === 'APPROACHING_BOUNDARY') return { label: 'Approaching boundary', tone: 'warning' as const };
  if (r.observation === 'OUTSIDE_ZONE') return { label: 'Reported outside safe zone', tone: 'warning' as const };
  return { label: 'Current safety not confirmed', tone: 'muted' as const };
}
export function elapsedLabel(iso: string, now: number): string | null {
  const start = Date.parse(iso);
  if (!validTime(start, now)) return null;
  const seconds = Math.floor(Math.max(0, now - start) / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(v => String(v).padStart(2, '0')).join(':');
}
function ageLabel(ts: number | null, now: number) {
  if (!validTime(ts, now)) return 'Unavailable';
  const min = Math.floor(Math.max(0, now - ts) / 60_000);
  return min < 1 ? 'Just now' : min < 60 ? `${min} min ago` : min < 1440 ? `${Math.floor(min / 60)} hr ago` : `${Math.floor(min / 1440)} d ago`;
}
function distanceLabel(m: number) { return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`; }
function incidentName(a: SafetyAlert) { return a.alert_type === 'SOS_MANUAL' ? 'Emergency SOS' : a.alert_type === 'ZONE_BREACH' ? 'Safe zone exit reported' : 'Safety incident'; }
function initial(name: string) { return name.trim().split(/\s+/).slice(0, 2).map(s => s.charAt(0).toUpperCase()).join('') || '?'; }

export const LiveSafetyMapLayout: React.FC<LiveSafetyMapProps> = ({ role, userId, profile, report, zones, alerts, members = [], owner, refreshing, busy, error, onBack, onRefresh, onZones, onCircle, onAlertDetail, onRespond, onResolve }) => {
  const C = useScreenColors(role);
  const { height } = useWindowDimensions();
  const styles = useMemo(
    () => createStyles(C),
    [C.bg, C.surface, C.surfaceAlt, C.border, C.borderMid, C.textPrimary, C.textSecondary, C.accent, C.error, C.primary, C.primaryLight, C.dangerBg, C.safeText],
  );
  const [expanded, setExpanded] = useState(false);
  const [cameraRevision, setCameraRevision] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const open = useMemo(() => (alerts ?? []).filter(a => a.status !== 'RESOLVED' && a.patient_id === profile.id).sort((a, b) => (a.alert_type === 'SOS_MANUAL' ? 0 : 1) - (b.alert_type === 'SOS_MANUAL' ? 0 : 1) || Date.parse(a.created_at) - Date.parse(b.created_at)), [alerts, profile.id]);
  const incident = open.find(a => a.id === selectedAlertId) ?? open[0] ?? null;
  const emergency = !!incident;
  useEffect(() => { setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), emergency ? 1000 : 15_000); return () => clearInterval(timer); }, [emergency]);
  const allowed = usableLocation(report, now);
  const coords = allowed ? report.coords : null;
  const safeZones = useMemo(() => (zones ?? []).filter(z => validMapCoordinate(z.center) && finite(z.radius) && z.radius > 0), [zones]);
  const center = coords ?? safeZones[0]?.center ?? null;
  const status = getDisplayStatus(report, now, zones, alerts !== null, emergency);
  const statusColor = status.tone === 'safe' ? C.safeText : status.tone === 'warning' ? C.dark ? '#FCD34D' : '#92400E' : C.textSecondary;
  const current = allowed && report.freshness === 'CURRENT' && now - report.recordedAt <= 300_000 && report.lowConfidence === false && finite(report.accuracy) && report.accuracy >= 0 && report.accuracy <= 50;
  const accuracy = allowed && finite(report.accuracy) && report.accuracy >= 0 ? `${Math.round(report.accuracy)} m` : 'Unavailable';
  const speed = allowed && finite(report.speed) && report.speed >= 0 ? `${report.speed.toFixed(1)} km/h` : 'Unavailable';
  const battery = allowed && finite(report.battery) && report.battery >= 0 && report.battery <= 100 ? `${Math.round(report.battery)}%` : 'Unavailable';
  const age = allowed ? ageLabel(report.recordedAt, now) : 'Unavailable';
  const incidentZone = incident?.zone_id ? safeZones.find(z => z.id === incident.zone_id) : undefined;
  const distanceZones = incidentZone ? [incidentZone] : safeZones;
  const distanceTitle = incidentZone ? 'Incident zone center' : 'Nearest zone center';
  const nearestCenter = coords && distanceZones.length ? Math.min(...distanceZones.map(z => haversineMeters(coords.latitude, coords.longitude, z.center.latitude, z.center.longitude))) : null;
  const distance = finite(nearestCenter) ? distanceLabel(nearestCenter) : 'Unavailable';
  const timer = incident ? elapsedLabel(incident.created_at, now) : null;
  const responded = !!incident?.responders?.some(r => r.responder_id === userId);
  const visibleMembers: MapMember[] = coords ? [{ id: profile.id, name: profile.name, role: 'PATIENT', coords, photoUrl: profile.photoUrl, status: current ? status.label : 'Last reported location', subLabel: age }, ...members.filter(m => m.id !== profile.id && validMapCoordinate(m.coords))] : [];
  // Keep configured zone semantics (hard/soft), but highlight the actual incident zone only.
  const renderedZones = safeZones.map(z => ({ ...z, color: incident?.alert_type === 'ZONE_BREACH' && incident.zone_id === z.id ? '#DC2626' : z.color }));
  const metric = (label: string, value: string, icon: IconName) => <View style={styles.metric} key={label}><Feather name={icon} color={C.accent} size={17}/><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
  const action = (label: string, icon: IconName, fn: () => void, variant: 'primary' | 'secondary' | 'danger' = 'secondary', disabled = false) => <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={fn} style={[styles.action, variant === 'primary' && { backgroundColor: C.primary, borderColor: C.primary }, variant === 'danger' && { backgroundColor: C.dangerBg, borderColor: C.error }, disabled && { opacity: 0.48 }]}><Feather name={icon} size={19} color={variant === 'primary' ? '#FFFFFF' : variant === 'danger' ? C.error : C.accent}/><Text style={[styles.actionLabel, { color: variant === 'primary' ? '#FFFFFF' : variant === 'danger' ? C.error : C.textPrimary }]}>{label}</Text></Pressable>;
  const circleButton = (label: string, icon: IconName, fn: () => void, disabled = false, spinning = false) => <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, busy: spinning }} disabled={disabled} onPress={fn} style={[styles.circleButton, disabled && !spinning && { opacity: 0.5 }]}>{spinning ? <ActivityIndicator color={C.accent}/> : <Feather name={icon} size={21} color={C.textPrimary}/>}</Pressable>;
  const call = async () => { const result = await openPhoneDialer(profile.phone); if (!result.ok) Alert.alert('Phone unavailable', 'No usable phone number or dialer is available.'); };
  const directions = () => { if (coords) openExternalMap(coords, 'directions'); };
  const details = () => <>
    {error ? <View style={styles.notice}><Text style={styles.muted}>{error}</Text></View> : null}
    {!emergency ? <View style={styles.row}>{metric(distanceTitle, distance, 'shield')}{metric('Reported battery', battery, 'battery')}</View> : null}
    <Text style={styles.muted}>{coords ? 'Zone distance is straight-line distance from the last reported position, not a route or boundary distance.' : safeZones.length ? 'Only configured safe zones are displayed. No patient position is available.' : 'No patient coordinates are available.'}</Text>
    {action('View safe zones', 'shield', onZones)}
    {!emergency ? action('Care Circle', 'users', onCircle) : null}
    {alerts === null ? <Text style={styles.muted}>Incident history unavailable. Refresh to retry.</Text> : <>
      <Text style={styles.sectionTitle}>Incident history</Text>
      {!alerts.length ? <Text style={styles.muted}>No incidents reported. This does not confirm patient safety.</Text> : alerts.map(a => <Pressable key={a.id} accessibilityRole="button" onPress={() => { if (a.status !== 'RESOLVED') setSelectedAlertId(a.id); else if (onAlertDetail) onAlertDetail(a); else Alert.alert(incidentName(a), `Resolved ${a.resolved_at ? new Date(a.resolved_at).toLocaleString() : 'at an unavailable time'}.`); }} style={styles.historyRow}><View style={{flex:1}}><Text style={styles.body}>{incidentName(a)}</Text><Text style={styles.muted}>{Number.isFinite(Date.parse(a.created_at)) ? new Date(a.created_at).toLocaleString() : 'Time unavailable'}</Text></View><Text style={[styles.body, {color:a.status === 'RESOLVED' ? C.safeText : C.error}]}>{a.status === 'RESOLVED' ? 'Resolved' : 'Open'}</Text>{onAlertDetail || a.status !== 'RESOLVED' ? <Feather name="chevron-right" size={17} color={C.accent}/> : null}</Pressable>)}
    </>}
  </>;
  return <ScreenContainer edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, paddingHorizontal: 0, paddingVertical: 0, backgroundColor: C.bg }}>
    {incident ? <View style={styles.emergencyHeader}>
          <View style={styles.emergencyTag}><View style={styles.redDot}/><Text style={styles.emergencyTagText}>EMERGENCY ACTIVE</Text></View>
          <Text style={styles.emergencyTitle}>{incidentName(incident)}</Text>
          <Text style={styles.emergencyBody}>{profile.name}{incident.alert_type === 'ZONE_BREACH' && incident.zone_name ? ` · ${incident.zone_name}` : ''}</Text>
          <View style={styles.timerBox}><View style={{flex:1,minWidth:0}}><Text style={styles.timerLabel}>TIME SINCE {incident.alert_type === 'ZONE_BREACH' ? 'REPORTED BREACH' : 'ALERT'}</Text></View><Text style={styles.timerValue}>{timer ?? 'Unavailable'}</Text></View>
        </View> : null}
    {/* Map always stays in the same tree. Camera changes only on explicit recenter or a new patient scope. */}
    <View style={[styles.mapArea, emergency ? { flex: 0, height: Math.max(130, Math.min(310, height * 0.30)) } : { flex: 1, minHeight: 100 }]}>
      {center ? <SureStepMapView center={center} cameraResetKey={cameraRevision} zoom={15} zones={renderedZones} members={visibleMembers} isBreach={incident?.alert_type === 'ZONE_BREACH'} fallbackPatientName={profile.name} style={StyleSheet.absoluteFillObject}/> : <View style={styles.emptyMap}><Feather name="map" color={C.accent} size={36}/><Text style={styles.sectionTitle}>Location unavailable</Text><Text style={[styles.muted,{textAlign:'center'}]}>{report?.sharing === false ? 'The patient has paused location sharing.' : 'Waiting for an authorized location report.'}</Text></View>}
      <View pointerEvents="box-none" style={styles.mapHeader}>
        {circleButton('Go back', 'arrow-left', onBack)}
        <View style={styles.titlePill}><Text style={styles.mapTitle} numberOfLines={1}>{emergency ? 'Incident location' : 'Live location'}</Text><Text style={styles.mapSubtitle} numberOfLines={1}>{coords ? current ? 'Recent GPS report' : 'Last reported position' : safeZones.length ? 'Configured zones only' : 'No patient location'}</Text></View>
        {circleButton('Refresh location', 'refresh-cw', onRefresh, refreshing, refreshing)}
      </View>
      <View pointerEvents="box-none" style={[styles.mapActions,(emergency||expanded||height<620)&&{flexDirection:'row',gap:7}]}>
        {circleButton('Call patient', 'phone', () => void call(), !profile.phone)}
        {circleButton('Center on reported position', 'crosshair', () => setCameraRevision(v => v + 1), !coords)}
      </View>
      {/* Lower map edge is deliberately left free for provider attribution and native controls. */}
    </View>
    <View style={[styles.sheet, emergency ? { flex: 1, minHeight: 0 } : { maxHeight: height * (expanded ? 0.66 : 0.47) }]}>
      {!emergency ? <Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Collapse location details' : 'Expand location details'} accessibilityState={{ expanded }} onPress={() => setExpanded(v => !v)} style={styles.grab}><View style={styles.handle}/><View style={styles.grabCaption}><Text style={styles.muted}>{expanded ? 'Less detail' : 'More detail'}</Text><Feather name={expanded ? 'chevron-down' : 'chevron-up'} color={C.accent} size={15}/></View></Pressable> : null}
      <ScrollView bounces={false} nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetContent}>
        {!incident ? <View style={styles.identity}>
          <View style={styles.avatar}><AuthorizedAvatarImage uri={profile.photoUrl} accessibilityLabel={`${profile.name} profile photo`} style={{width:'100%',height:'100%'}} fallback={<Text style={styles.initials}>{initial(profile.name)}</Text>}/></View>
          <View style={{flex:1,minWidth:0,gap:3}}><Text style={styles.patientName} numberOfLines={2}>{profile.name}</Text><Text style={[styles.status,{color:statusColor}]}>{status.label}</Text></View>
        </View> : null}
        <View style={styles.row}>{metric('GPS accuracy', accuracy, 'target')}{metric('Reported speed', speed, 'activity')}{metric('Last update', age, 'clock')}</View>
        {incident ? <>
          <Text style={styles.muted}>{coords ? current ? 'Recent position reported. The incident remains open.' : 'Last known position — not live.' : 'Patient position unavailable. The incident remains open.'}{open.length>1?` · ${open.length} open incidents`:''}</Text>
          <View style={styles.row}>{metric(distanceTitle, distance, 'shield')}{metric('Reported battery', battery, 'battery')}</View>
          <View style={styles.row}>{action('Navigate', 'navigation', directions, 'primary', !coords)}{action('Call patient', 'phone', () => void call(), 'secondary', !profile.phone)}</View>
          <View style={styles.responders}><View style={styles.row}><Feather name="users" size={19} color={C.accent}/><Text style={styles.sectionTitle}>Care Circle response</Text></View>
            {incident.responders?.length ? incident.responders.map(r => <View style={styles.responseRow} key={r.id || r.responder_id}><Feather name="check-circle" color={C.safeText} size={17}/><View style={{flex:1}}><Text style={styles.body}>{r.responder_name || 'Responder'}</Text><Text style={styles.muted}>{ageLabel(Date.parse(r.responded_at),now)}</Text></View></View>) : <Text style={styles.muted}>No response recorded yet.</Text>}
            {action('Care Circle', 'users', onCircle)}
          </View>
          {action(responded ? 'Response recorded' : "I'm responding", responded ? 'check' : 'heart', () => onRespond(incident), 'primary', responded || busy)}
          {owner && onResolve ? action('Resolve incident', 'check-circle', () => onResolve(incident), 'danger', busy) : <Text style={styles.muted}>Only an authorized Circle owner can resolve this incident.</Text>}
          {onAlertDetail ? action('Full incident details', 'file-text', () => onAlertDetail(incident)) : null}
          {details()}
        </> : <>
          {action('Navigate to reported location', 'navigation', directions, 'primary', !coords)}
          {expanded ? details() : null}
          {alerts === null && !expanded ? <Text style={styles.muted}>Incident status unavailable.</Text> : null}
        </>}
      </ScrollView>
    </View>
  </ScreenContainer>;
};

const createStyles = (C: ScreenColors) => StyleSheet.create({
  mapArea: { position: 'relative', backgroundColor: C.surfaceAlt, overflow: 'hidden' },
  emptyMap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, paddingTop: 88, gap: 10 },
  mapHeader: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  circleButton: { width: 46, height: 46, borderRadius: 23, justifyContent: 'center', alignItems: 'center', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, elevation: 3, shadowColor: '#000', shadowOpacity: .10, shadowRadius: 5, shadowOffset: {width:0,height:2} },
  titlePill: { flex: 1, minWidth: 0, minHeight: 50, paddingVertical: 7, paddingHorizontal: 9, borderRadius: 26, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  mapTitle: { color: C.textPrimary, fontFamily: F.bold, fontSize: 16, lineHeight: 21 },
  mapSubtitle: { color: C.textSecondary, fontFamily: F.regular, fontSize: 11, lineHeight: 16 },
  mapActions: { position:'absolute', right: 10, top: 72, gap: 8 },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderColor: C.border, borderTopWidth: 1, overflow: 'hidden' },
  grab: { alignItems:'center', paddingTop: 9, paddingBottom: 2, gap: 3, minHeight: 40 },
  handle: { width: 36, height: 4, borderRadius: 4, backgroundColor: C.borderMid },
  grabCaption: {flexDirection:'row', alignItems:'center', gap:4},
  sheetContent: { padding: 16, paddingTop: 8, paddingBottom: 18, gap: 12 },
  identity: { flexDirection: 'row', alignItems:'center', gap:12 },
  avatar: { width: 52, height: 52, borderRadius:26, backgroundColor:C.primaryLight, justifyContent:'center', alignItems:'center', overflow:'hidden', borderWidth:1,borderColor:C.border },
  initials: { fontFamily:F.bold,fontSize:18,color:C.accent },
  patientName: {fontFamily:F.bold,fontSize:21,lineHeight:27,color:C.textPrimary},
  status: {fontFamily:F.medium,fontSize:13,lineHeight:19},
  row: { flexDirection:'row',alignItems:'center',gap:8 },
  metric: { flex:1,minWidth:0,alignSelf:'stretch',backgroundColor:C.surfaceAlt,borderRadius:14,paddingVertical:10,paddingHorizontal:7,gap:4,alignItems:'center',justifyContent:'center' },
  metricValue: { fontFamily:F.bold,fontSize:14,lineHeight:19,color:C.textPrimary,textAlign:'center' },
  metricLabel: { fontFamily:F.regular,fontSize:11,lineHeight:15,color:C.textSecondary,textAlign:'center' },
  sectionTitle: {fontFamily:F.semiBold,fontSize:17,lineHeight:23,color:C.textPrimary},
  body: {fontFamily:F.medium,fontSize:14,lineHeight:20,color:C.textPrimary},
  muted: {fontFamily:F.regular,fontSize:12,lineHeight:18,color:C.textSecondary},
  action: { flexGrow:1,flexShrink:1,minHeight:48,borderRadius:14,borderWidth:1,borderColor:C.border,backgroundColor:C.surfaceAlt,paddingHorizontal:10,paddingVertical:10,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8 },
  actionLabel: {fontFamily:F.semiBold,fontSize:14,lineHeight:20,flexShrink:1,textAlign:'center'},
  emergencyHeader: {backgroundColor:'#0C192B',paddingHorizontal:16,paddingVertical:12,gap:6},
  emergencyTag: { flexDirection:'row',alignSelf:'flex-start',alignItems:'center',gap:7,borderRadius:18,backgroundColor:'#391F2D',paddingVertical:7,paddingHorizontal:11,borderWidth:1,borderColor:'#7F3441'},
  redDot: {width:8,height:8,borderRadius:4,backgroundColor:'#FF7777'},
  emergencyTagText: {fontFamily:F.semiBold,fontSize:11,letterSpacing:.7,color:'#FFB4B4'},
  emergencyTitle: {fontFamily:F.bold,fontSize:23,lineHeight:30,color:'#FFFFFF'},
  emergencyBody: {fontFamily:F.regular,fontSize:13,lineHeight:19,color:'#C1CDDC'},
  timerBox: {borderRadius:12,backgroundColor:'#101F33',borderWidth:1,borderColor:'#2B3C52',paddingHorizontal:11,paddingVertical:7,gap:8,flexDirection:'row',alignItems:'center'},
  timerLabel: {fontFamily:F.semiBold,fontSize:11,letterSpacing:.6,color:'#C1CDDC'},
  timerValue: {fontFamily:F.bold,fontSize:26,lineHeight:32,color:'#FF8A8A',fontVariant:['tabular-nums']},
  responders: {borderRadius:16,padding:12,backgroundColor:C.surfaceAlt,gap:10},
  responseRow: {flexDirection:'row',alignItems:'center',gap:8},
  historyRow: {flexDirection:'row',alignItems:'center',gap:8,paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:C.border},
  notice:{backgroundColor:C.surfaceAlt,borderRadius:12,padding:10},
});
