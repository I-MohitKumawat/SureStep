import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { ScreenContainer } from '../shared/ScreenContainer';
import { SureStepMapView, type MapCoordinate, type MapMember, type MapZone } from '../shared/SureStepMapView';
import { AuthorizedAvatarImage } from '../shared/AuthorizedAvatarImage';
import { validMapCoordinate, openExternalMap } from '../../utils/externalMapNavigation';
import { openPhoneDialer } from '../../utils/emergencyUtils';
import {
  computeMovementDirection,
  computeSafeZoneDistance,
  filterReliableLocationSamples,
  findNearestEligibleResponder,
  MAX_MEMBER_LOCATION_AGE_MS,
  MAX_RELIABLE_ACCURACY_M,
  type EligibleMemberInput,
  type ReliableLocationSample,
} from '../../utils/geofenceUtils';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import type { SafetyAlert } from '../../services/safetyService';
import i18n, { useAppTranslation } from '../../i18n';
import { formatLocalizedDateTime, formatLocalizedDistance } from '../../i18n/formatting';
import { getIndicSafeTextStyle, isActiveLocaleIndic } from '../../i18n/typography';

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
  careCircleMembers?: EligibleMemberInput[];
  trailSamples?: ReliableLocationSample[];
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
  if (r?.sharing === false || r?.freshness === 'DISABLED') return { label: String(i18n.t('safety:locationConsent.disabledLabel')), tone: 'muted' as const };
  if (!usableLocation(r, now)) return { label: String(i18n.t('safety:liveMap.noReliableLocation')), tone: 'muted' as const };
  if (!finite(r.accuracy) || r.accuracy < 0 || r.accuracy > 50 || r.lowConfidence !== false) return { label: String(i18n.t('safety:liveMap.noReliableLocation')), tone: 'warning' as const };
  if (r.freshness !== 'CURRENT' || now - r.recordedAt > 300_000) return { label: String(i18n.t('safety:liveMap.trackingPaused')), tone: 'muted' as const };
  if (!incidentsKnown || open) return { label: String(i18n.t('caregiver:dashboard.alertsSafetyNote')), tone: 'warning' as const };
  if (zones?.length === 0) return { label: String(i18n.t('safety:safeZones.emptyTitle')), tone: 'muted' as const };
  if (r.safetyVerified === true && r.safetyState === 'SAFE' && r.observation === 'CONFIRMED_IN_ZONE' && zones?.length) return { label: r.zoneName ? String(i18n.t('safety:liveMap.insideSafeZone', { zoneName: r.zoneName })) : String(i18n.t('safety:liveMap.trackingActive')), tone: 'safe' as const };
  if (r.observation === 'APPROACHING_BOUNDARY') return { label: String(i18n.t('safety:alerts.types.ZONE_APPROACH')), tone: 'warning' as const };
  if (r.observation === 'OUTSIDE_ZONE') return { label: String(i18n.t('safety:liveMap.outsideSafeZone')), tone: 'warning' as const };
  return { label: String(i18n.t('safety:liveMap.trackingActive')), tone: 'muted' as const };
}
export function elapsedLabel(iso: string, now: number): string | null {
  const start = Date.parse(iso);
  if (!validTime(start, now)) return null;
  const seconds = Math.floor(Math.max(0, now - start) / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(v => String(v).padStart(2, '0')).join(':');
}
function ageLabel(ts: number | null, now: number) {
  if (!validTime(ts, now)) return String(i18n.t('common:account.timeUnavailable'));
  const min = Math.floor(Math.max(0, now - ts) / 60_000);
  return min < 1
    ? String(i18n.t('common:time.justNow'))
    : min < 60
      ? String(i18n.t('common:time.minutesAgo', { count: min }))
      : min < 1440
        ? String(i18n.t('common:time.hoursAgo', { count: Math.floor(min / 60) }))
        : String(i18n.t('common:time.daysAgo', { count: Math.floor(min / 1440) }));
}
function distanceLabel(m: number) {
  return formatLocalizedDistance(m, (k, p) => String(i18n.t(k as any, p as any)), i18n.language);
}
function incidentName(a: SafetyAlert) {
  return a.alert_type === 'SOS_MANUAL'
    ? String(i18n.t('safety:alerts.types.SOS'))
    : a.alert_type === 'ZONE_BREACH'
      ? String(i18n.t('safety:alerts.types.ZONE_BREACH'))
      : String(i18n.t('safety:alerts.title'));
}
function initial(name: string) { return name.trim().split(/\s+/).slice(0, 2).map(s => s.charAt(0).toUpperCase()).join('') || '?'; }

export const LiveSafetyMapLayout: React.FC<LiveSafetyMapProps> = ({ role, userId, profile, report, zones, alerts, members = [], careCircleMembers = [], trailSamples = [], owner, refreshing, busy, error, onBack, onRefresh, onZones, onCircle, onAlertDetail, onRespond, onResolve }) => {
  const C = useScreenColors(role);
  const { t } = useAppTranslation(['safety', 'common', 'careCircle', 'caregiver']);
  const { height } = useWindowDimensions();
  const indic = isActiveLocaleIndic();
  const styles = useMemo(
    () => createStyles(C, indic),
    [C.bg, C.surface, C.surfaceAlt, C.border, C.borderMid, C.textPrimary, C.textSecondary, C.accent, C.error, C.primary, C.primaryLight, C.dangerBg, C.safeText, indic],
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
  const filteredTrail = useMemo(
    () => (allowed ? filterReliableLocationSamples(trailSamples, { nowMs: now }) : []),
    [allowed, trailSamples, now],
  );
  const trailCoords = useMemo(
    () => filteredTrail.map((s) => ({ latitude: s.latitude, longitude: s.longitude })),
    [filteredTrail],
  );
  const movementDirection = useMemo(
    () => (allowed && coords ? computeMovementDirection(filteredTrail, { nowMs: now }) : null),
    [allowed, coords, filteredTrail, now],
  );
  const movementLabel = movementDirection
    ? `${movementDirection.cardinal} (${movementDirection.bearingDeg}°)`
    : 'Unavailable';
  const zoneDistance = useMemo(
    () => (coords ? computeSafeZoneDistance(coords, safeZones, incident?.zone_id) : null),
    [coords, safeZones, incident?.zone_id],
  );
  const distanceTitle = incident?.zone_id ? 'Incident zone edge' : 'Safe zone distance';
  const distance = zoneDistance
    ? `${distanceLabel(zoneDistance.distanceToBoundaryM)} ${zoneDistance.insideBoundary ? 'inside' : 'outside'}`
    : 'Unavailable';
  const zoneDistanceExplanation = zoneDistance
    ? `${zoneDistance.zoneName}: ${distanceLabel(zoneDistance.distanceToBoundaryM)} ${zoneDistance.insideBoundary ? 'inside perimeter' : 'outside perimeter'} (${distanceLabel(zoneDistance.distanceToCenterM)} from ${Math.round(zoneDistance.zoneRadiusM)} m center). Straight-line GPS distance, not route distance.`
    : safeZones.length
      ? 'Only configured safe zones are displayed. No verified patient GPS position is available.'
      : 'No patient coordinates are available.';
  const verifiedCircleMembers = useMemo(
    () =>
      careCircleMembers.filter((m) => {
        if (!m || m.id === profile.id || m.sharingEnabled !== true || !validMapCoordinate(m.coords)) {
          return false;
        }
        const acc = m.accuracyM != null ? Number(m.accuracyM) : NaN;
        if (!Number.isFinite(acc) || acc < 0 || acc > MAX_RELIABLE_ACCURACY_M) return false;
        const ts = typeof m.recordedAt === 'number' ? m.recordedAt : Date.parse(String(m.recordedAt ?? ''));
        return validTime(ts, now) && now - ts <= MAX_MEMBER_LOCATION_AGE_MS;
      }),
    [careCircleMembers, profile.id, now],
  );
  const nearestResponder = useMemo(
    () => (allowed && coords ? findNearestEligibleResponder(coords, verifiedCircleMembers, now) : null),
    [allowed, coords, verifiedCircleMembers, now],
  );
  const circleMapMembers: MapMember[] = verifiedCircleMembers.map((m) => {
    const ts = typeof m.recordedAt === 'number' ? m.recordedAt : Date.parse(String(m.recordedAt ?? ''));
    const memberAge = ageLabel(ts, now);
    return {
      id: m.id,
      name: m.name,
      role: m.role,
      coords: m.coords!,
      photoUrl: m.photoUrl ?? null,
      status: m.role === 'CAREGIVER' ? t('common:roles.CAREGIVER') : t('common:roles.FAMILY'),
      subLabel: memberAge,
    };
  });
  const timer = incident ? elapsedLabel(incident.created_at, now) : null;
  const responded = !!incident?.responders?.some(r => r.responder_id === userId);
  const visibleMembers: MapMember[] = [
    ...(coords
      ? [
          {
            id: profile.id,
            name: profile.name,
            role: 'PATIENT' as const,
            coords,
            photoUrl: profile.photoUrl,
            status: status.label,
            subLabel: age,
          },
          ...members.filter((m) => m.id !== profile.id && validMapCoordinate(m.coords)),
        ]
      : []),
    ...circleMapMembers.filter(
      (cm) => !members.some((m) => m.id === cm.id),
    ),
  ];
  // Keep configured zone semantics (hard/soft), but highlight the actual incident zone only.
  const renderedZones = safeZones.map(z => ({ ...z, color: incident?.alert_type === 'ZONE_BREACH' && incident.zone_id === z.id ? '#DC2626' : z.color }));
  const metric = (label: string, value: string, icon: IconName) => <View style={styles.metric} key={label}><Feather name={icon} color={C.accent} size={17}/><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
  const action = (label: string, icon: IconName, fn: () => void, variant: 'primary' | 'secondary' | 'danger' = 'secondary', disabled = false) => <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={fn} style={[styles.action, variant === 'primary' && { backgroundColor: C.primary, borderColor: C.primary }, variant === 'danger' && { backgroundColor: C.dangerBg, borderColor: C.error }, disabled && { opacity: 0.48 }]}><Feather name={icon} size={19} color={variant === 'primary' ? '#FFFFFF' : variant === 'danger' ? C.error : C.accent}/><Text style={[styles.actionLabel, { color: variant === 'primary' ? '#FFFFFF' : variant === 'danger' ? C.error : C.textPrimary }]}>{label}</Text></Pressable>;
  const circleButton = (label: string, icon: IconName, fn: () => void, disabled = false, spinning = false) => <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, busy: spinning }} disabled={disabled} onPress={fn} style={[styles.circleButton, disabled && !spinning && { opacity: 0.5 }]}>{spinning ? <ActivityIndicator color={C.accent}/> : <Feather name={icon} size={21} color={C.textPrimary}/>}</Pressable>;
  const call = async () => { const result = await openPhoneDialer(profile.phone); if (!result.ok) Alert.alert(t('common:account.phoneUnavailable'), t('common:account.noPhoneMsg')); };
  const directions = () => { if (coords) openExternalMap(coords, 'directions'); };
  const nearestResponderLine = nearestResponder
    ? t('safety:liveMap.nearestResponder', {
        name: `${nearestResponder.member.name} (${nearestResponder.member.role === 'CAREGIVER' ? t('common:roles.CAREGIVER') : t('common:roles.FAMILY')})`,
        distance: `${distanceLabel(nearestResponder.distanceM)} · ${ageLabel(nearestResponder.member.recordedAtMs, now)}`,
      })
    : t('safety:liveMap.noEligibleResponder');
  const details = () => <>
    {error ? <View style={styles.notice}><Text style={styles.muted}>{error}</Text></View> : null}
    {!emergency ? <View style={styles.row}>{metric(t('safety:safeZones.title'), distance, 'shield')}{metric(t('safety:liveMap.trailLabel'), movementLabel, 'compass')}{metric('🔋', battery, 'battery')}</View> : null}
    <Text style={styles.muted}>{zoneDistanceExplanation}</Text>
    <Text style={styles.muted}>{nearestResponderLine}</Text>
    {action(t('safety:safeZones.title'), 'shield', onZones)}
    {!emergency ? action(t('careCircle:manage.title'), 'users', onCircle) : null}
    {alerts === null ? <Text style={styles.muted}>{t('caregiver:dashboard.incidentsUnavailable')}</Text> : <>
      <Text style={styles.sectionTitle}>{t('safety:alerts.title')}</Text>
      {!alerts.length ? <Text style={styles.muted}>{t('safety:alerts.emptySubtitle')}</Text> : alerts.map(a => <Pressable key={a.id} accessibilityRole="button" onPress={() => { if (a.status !== 'RESOLVED') setSelectedAlertId(a.id); else if (onAlertDetail) onAlertDetail(a); else Alert.alert(incidentName(a), a.resolved_at ? formatLocalizedDateTime(a.resolved_at, i18n.language) : t('safety:alerts.resolvedAlerts')); }} style={styles.historyRow}><View style={{flex:1}}><Text style={styles.body}>{incidentName(a)}</Text><Text style={styles.muted}>{Number.isFinite(Date.parse(a.created_at)) ? formatLocalizedDateTime(a.created_at, i18n.language) : t('common:account.timeUnavailable')}</Text></View><Text style={[styles.body, {color:a.status === 'RESOLVED' ? C.safeText : C.error}]}>{a.status === 'RESOLVED' ? t('safety:alerts.resolvedAlerts') : t('safety:alerts.openAlerts')}</Text>{onAlertDetail || a.status !== 'RESOLVED' ? <Feather name="chevron-right" size={17} color={C.accent}/> : null}</Pressable>)}
    </>}
  </>;
  return <ScreenContainer edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, paddingHorizontal: 0, paddingVertical: 0, backgroundColor: C.bg }}>
    {incident ? <View style={styles.emergencyHeader}>
          <View style={styles.emergencyTag}><View style={styles.redDot}/><Text style={styles.emergencyTagText}>{t('safety:alerts.severity.CRITICAL')}</Text></View>
          <Text style={styles.emergencyTitle}>{incidentName(incident)}</Text>
          <Text style={styles.emergencyBody}>{profile.name}{incident.alert_type === 'ZONE_BREACH' && incident.zone_name ? ` · ${incident.zone_name}` : ''}</Text>
          <View style={styles.timerBox}><View style={{flex:1,minWidth:0}}><Text style={styles.timerLabel}>{t('safety:alerts.triggeredAt', { time: formatLocalizedDateTime(incident.created_at, i18n.language) })}</Text></View><Text style={styles.timerValue}>{timer ?? t('common:account.timeUnavailable')}</Text></View>
        </View> : null}
    {/* Map always stays in the same tree. Camera changes only on explicit recenter or a new patient scope. */}
    <View style={[styles.mapArea, emergency ? { flex: 0, height: Math.max(130, Math.min(310, height * 0.30)) } : { flex: 1, minHeight: 100 }]}>
      {center ? <SureStepMapView center={center} cameraResetKey={cameraRevision} zoom={15} zones={renderedZones} members={visibleMembers} trail={trailCoords} isBreach={incident?.alert_type === 'ZONE_BREACH'} fallbackPatientName={profile.name} style={StyleSheet.absoluteFillObject}/> : <View style={styles.emptyMap}><Feather name="map" color={C.accent} size={36}/><Text style={styles.sectionTitle}>{t('safety:liveMap.noReliableLocation')}</Text><Text style={[styles.muted,{textAlign:'center'}]}>{report?.sharing === false ? t('safety:locationConsent.disabledLabel') : t('safety:liveMap.noReliableLocation')}</Text></View>}
      <View pointerEvents="box-none" style={styles.mapHeader}>
        {circleButton(t('common:actions.goBack'), 'arrow-left', onBack)}
        <View style={styles.titlePill}><Text style={styles.mapTitle} numberOfLines={2}>{emergency ? t('safety:alerts.detailTitle') : t('safety:liveMap.title')}</Text><Text style={styles.mapSubtitle} numberOfLines={2}>{coords ? (current ? t('safety:liveMap.trackingActive') : age) : safeZones.length ? t('safety:safeZones.title') : t('safety:liveMap.noReliableLocation')}</Text></View>
        {circleButton(t('common:actions.refresh'), 'refresh-cw', onRefresh, refreshing, refreshing)}
      </View>
      <View pointerEvents="box-none" style={[styles.mapActions,(emergency||expanded||height<620)&&{flexDirection:'row',gap:7}]}>
        {circleButton(t('safety:alerts.callPatient', { name: profile.name }), 'phone', () => void call(), !profile.phone)}
        {circleButton(t('safety:liveMap.centerOnPatient'), 'crosshair', () => setCameraRevision(v => v + 1), !coords)}
      </View>
      {/* Lower map edge is deliberately left free for provider attribution and native controls. */}
    </View>
    <View style={[styles.sheet, emergency ? { flex: 1, minHeight: 0 } : { maxHeight: height * (expanded ? 0.66 : 0.47) }]}>
      {!emergency ? <Pressable accessibilityRole="button" accessibilityLabel={t('safety:liveMap.title')} accessibilityState={{ expanded }} onPress={() => setExpanded(v => !v)} style={styles.grab}><View style={styles.handle}/><View style={styles.grabCaption}><Text style={styles.muted}>{expanded ? t('common:actions.close') : t('common:actions.view')}</Text><Feather name={expanded ? 'chevron-down' : 'chevron-up'} color={C.accent} size={15}/></View></Pressable> : null}
      <ScrollView bounces={false} nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetContent}>
        {!incident ? <View style={styles.identity}>
          <View style={styles.avatar}><AuthorizedAvatarImage uri={profile.photoUrl} accessibilityLabel={t('common:account.profilePhoto', { name: profile.name })} style={{width:'100%',height:'100%'}} fallback={<Text style={styles.initials}>{initial(profile.name)}</Text>}/></View>
          <View style={{flex:1,minWidth:0,gap:3}}><Text style={styles.patientName} numberOfLines={2}>{profile.name}</Text><Text style={[styles.status,{color:statusColor}]}>{status.label}</Text></View>
        </View> : null}
        <View style={styles.row}>{metric('GPS', accuracy, 'target')}{metric('km/h', speed, 'activity')}{metric(t('safety:liveMap.lastUpdatedAt', { time: '' }).trim(), age, 'clock')}</View>
        {incident ? <>
          <Text style={styles.muted}>{coords ? t('safety:liveMap.lastUpdatedAt', { time: age }) : t('safety:liveMap.noReliableLocation')}{open.length>1?` · ${open.length}`:''}</Text>
          <View style={styles.row}>{metric(t('safety:safeZones.title'), distance, 'shield')}{metric(t('safety:liveMap.trailLabel'), movementLabel, 'compass')}{metric('🔋', battery, 'battery')}</View>
          <View style={styles.row}>{action(t('safety:alerts.navigateToLocation'), 'navigation', directions, 'primary', !coords)}{action(t('safety:alerts.callPatient', { name: profile.name }), 'phone', () => void call(), 'secondary', !profile.phone)}</View>
          <View style={styles.responders}><View style={styles.row}><Feather name="users" size={19} color={C.accent}/><Text style={styles.sectionTitle}>{t('careCircle:manage.title')}</Text></View>
            {incident.responders?.length ? incident.responders.map(r => <View style={styles.responseRow} key={r.id || r.responder_id}><Feather name="check-circle" color={C.safeText} size={17}/><View style={{flex:1}}><Text style={styles.body}>{r.responder_name || t('careCircle:roles.MEMBER')}</Text><Text style={styles.muted}>{ageLabel(Date.parse(r.responded_at),now)}</Text></View></View>) : <Text style={styles.muted}>{t('safety:liveMap.noEligibleResponder')}</Text>}
            {action(t('careCircle:manage.title'), 'users', onCircle)}
          </View>
          {action(responded ? t('common:actions.done') : t('common:actions.confirm'), responded ? 'check' : 'heart', () => onRespond(incident), 'primary', responded || busy)}
          {owner && onResolve ? action(t('safety:alerts.resolveAction'), 'check-circle', () => onResolve(incident), 'danger', busy) : <Text style={styles.muted}>{t('errors:OWNER_ONLY')}</Text>}
          {onAlertDetail ? action(t('family:alerts.viewDetail'), 'file-text', () => onAlertDetail(incident)) : null}
          {details()}
        </> : <>
          {action(t('safety:alerts.navigateToLocation'), 'navigation', directions, 'primary', !coords)}
          {expanded ? details() : null}
          {alerts === null && !expanded ? <Text style={styles.muted}>{t('caregiver:dashboard.incidentsUnavailable')}</Text> : null}
        </>}
      </ScrollView>
    </View>
  </ScreenContainer>;
};

const createStyles = (C: ScreenColors, indic = false) => StyleSheet.create({
  mapArea: { position: 'relative', backgroundColor: C.surfaceAlt, overflow: 'hidden' },
  emptyMap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, paddingTop: 88, gap: 10 },
  mapHeader: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  circleButton: { width: 46, height: 46, borderRadius: 23, justifyContent: 'center', alignItems: 'center', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, elevation: 3, shadowColor: '#000', shadowOpacity: .10, shadowRadius: 5, shadowOffset: {width:0,height:2} },
  titlePill: { flex: 1, minWidth: 0, minHeight: 50, paddingVertical: 7, paddingHorizontal: 9, borderRadius: 26, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  mapTitle: { color: C.textPrimary, fontFamily: F.bold, fontSize: 16, textAlign: 'center', ...getIndicSafeTextStyle(16, { latinRatio: 1.35 }) },
  mapSubtitle: { color: C.textSecondary, fontFamily: F.regular, fontSize: 11, textAlign: 'center', ...getIndicSafeTextStyle(11, { latinRatio: 1.45 }) },
  mapActions: { position:'absolute', right: 10, top: 72, gap: 8 },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderColor: C.border, borderTopWidth: 1, overflow: 'hidden' },
  grab: { alignItems:'center', paddingTop: 9, paddingBottom: 2, gap: 3, minHeight: 40 },
  handle: { width: 36, height: 4, borderRadius: 4, backgroundColor: C.borderMid },
  grabCaption: {flexDirection:'row', alignItems:'center', gap:4},
  sheetContent: { padding: 16, paddingTop: 8, paddingBottom: 18, gap: 12 },
  identity: { flexDirection: 'row', alignItems:'center', gap:12 },
  avatar: { width: 52, height: 52, borderRadius:26, backgroundColor:C.primaryLight, justifyContent:'center', alignItems:'center', overflow:'hidden', borderWidth:1,borderColor:C.border },
  initials: { fontFamily:F.bold,fontSize:18,color:C.accent },
  patientName: {fontFamily:F.bold,fontSize:21,color:C.textPrimary,...getIndicSafeTextStyle(21,{latinRatio:1.32})},
  status: {fontFamily:F.medium,fontSize:13,...getIndicSafeTextStyle(13,{latinRatio:1.45})},
  row: { flexDirection:'row',alignItems:'center',gap:8 },
  metric: { flex:1,minWidth:0,alignSelf:'stretch',backgroundColor:C.surfaceAlt,borderRadius:14,paddingVertical:10,paddingHorizontal:7,gap:4,alignItems:'center',justifyContent:'center' },
  metricValue: { fontFamily:F.bold,fontSize:14,color:C.textPrimary,textAlign:'center',...getIndicSafeTextStyle(14,{latinRatio:1.38}) },
  metricLabel: { fontFamily:F.regular,fontSize:11,color:C.textSecondary,textAlign:'center',...getIndicSafeTextStyle(11,{latinRatio:1.42}) },
  sectionTitle: {fontFamily:F.semiBold,fontSize:17,color:C.textPrimary,...getIndicSafeTextStyle(17,{latinRatio:1.38})},
  body: {fontFamily:F.medium,fontSize:14,color:C.textPrimary,...getIndicSafeTextStyle(14,{latinRatio:1.45})},
  muted: {fontFamily:F.regular,fontSize:12,color:C.textSecondary,...getIndicSafeTextStyle(12,{latinRatio:1.5})},
  action: { flexGrow:1,flexShrink:1,minHeight:48,borderRadius:14,borderWidth:1,borderColor:C.border,backgroundColor:C.surfaceAlt,paddingHorizontal:10,paddingVertical:10,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8 },
  actionLabel: {fontFamily:F.semiBold,fontSize:14,flexShrink:1,textAlign:'center',...getIndicSafeTextStyle(14,{latinRatio:1.42})},
  emergencyHeader: {backgroundColor:'#0C192B',paddingHorizontal:16,paddingVertical:12,gap:6},
  emergencyTag: { flexDirection:'row',alignSelf:'flex-start',alignItems:'center',gap:7,borderRadius:18,backgroundColor:'#391F2D',paddingVertical:7,paddingHorizontal:11,borderWidth:1,borderColor:'#7F3441'},
  redDot: {width:8,height:8,borderRadius:4,backgroundColor:'#FF7777'},
  emergencyTagText: {fontFamily:F.semiBold,fontSize:11,letterSpacing:indic?0:.7,color:'#FFB4B4',...getIndicSafeTextStyle(11,{latinRatio:1.45})},
  emergencyTitle: {fontFamily:F.bold,fontSize:23,color:'#FFFFFF',...getIndicSafeTextStyle(23,{latinRatio:1.32})},
  emergencyBody: {fontFamily:F.regular,fontSize:13,color:'#C1CDDC',...getIndicSafeTextStyle(13,{latinRatio:1.46})},
  timerBox: {borderRadius:12,backgroundColor:'#101F33',borderWidth:1,borderColor:'#2B3C52',paddingHorizontal:11,paddingVertical:7,gap:8,flexDirection:'row',alignItems:'center'},
  timerLabel: {fontFamily:F.semiBold,fontSize:11,letterSpacing:indic?0:.6,color:'#C1CDDC',...getIndicSafeTextStyle(11,{latinRatio:1.45})},
  timerValue: {fontFamily:F.bold,fontSize:26,lineHeight:34,color:'#FF8A8A',fontVariant:['tabular-nums']},
  responders: {borderRadius:16,padding:12,backgroundColor:C.surfaceAlt,gap:10},
  responseRow: {flexDirection:'row',alignItems:'center',gap:8},
  historyRow: {flexDirection:'row',alignItems:'center',gap:8,paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:C.border},
  notice:{backgroundColor:C.surfaceAlt,borderRadius:12,padding:10},
});
