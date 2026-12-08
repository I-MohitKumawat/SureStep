import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { PatientTrackingContext } from '../../context/PatientTrackingContext';
import { ScreenContainer } from '../shared/ScreenContainer';
import { useScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import { listMyCareCircles, type CareCircle, type CirclePatient } from '../../services/careCircleService';
import { fetchPatientTelemetry, listCircleSafetyAlerts, respondToAlert, resolveAlert, type PatientTelemetry, type SafetyAlert } from '../../services/safetyService';
import { requestLocationRefresh } from '../../services/geofenceService';
import locationService from '../../services/locationService';
import { getSocket } from '../../services/socketClient';
import {
  fetchReliableLocationTrail,
  isValidSampleCoords,
  MAX_RELIABLE_ACCURACY_M,
  type EligibleMemberInput,
  type GeofenceZone,
  type ReliableLocationSample,
} from '../../utils/geofenceUtils';
import { readZones, validCoords } from './SafetyUI';
import { LiveSafetyMapLayout, type LiveMapRole, type LocationReport, type SafetyMapProfile } from './LiveSafetyMapLayout';
import type { MapZone } from '../shared/SureStepMapView';
import i18n, { useAppTranslation } from '../../i18n';

type Snapshot = {
  circleId: string;
  owner: boolean;
  profile: SafetyMapProfile;
  report: LocationReport | null;
  zones: MapZone[] | null;
  alerts: SafetyAlert[] | null;
  trailSamples: ReliableLocationSample[];
  careCircleMembers: EligibleMemberInput[];
};
type CircleWithPatients = CareCircle & { patients?: CirclePatient[] };
type TelemetryWithSafety = PatientTelemetry & { speed_kmh?: number | null; safety_verified?: boolean; safety_observation_status?: string };
type Work = 'telemetry' | 'alerts' | 'updates' | 'full';
type Session = { current: () => boolean; refresh: () => void; reload: (kind: Work) => void; invalidate: () => void; getSnapshot: () => Snapshot | null };
type Props = {
  patientId: string;
  role: LiveMapRole;
  circleId?: string;
  onBack: () => void;
  onZones: (circleId: string, name: string) => void;
  onCircle: (circleId: string, name: string) => void;
  onAlertDetail?: (alert: SafetyAlert, circleId: string) => void;
};
const denied = (e: unknown) => [401,403,404].includes((e as any)?.response?.status);
const num = (x: unknown): number | null => typeof x === 'number' && Number.isFinite(x) ? x : null;
function mapAuthorizedCircleMembers(payload: any): EligibleMemberInput[] {
  if (!payload || typeof payload !== 'object') return [];
  const rawCaregivers: any[] = Array.isArray(payload.caregivers)
    ? payload.caregivers
    : payload.caregiver
      ? [payload.caregiver]
      : [];
  const rawFamily: any[] = Array.isArray(payload.familyMembers) ? payload.familyMembers : [];
  const byId = new Map<string, EligibleMemberInput>();

  for (const row of [...rawCaregivers, ...rawFamily]) {
    if (!row || !row.id || (row.role !== 'CAREGIVER' && row.role !== 'FAMILY')) continue;
    const sharingEnabled = row.sharing_enabled === true;
    const lat = row.lat != null ? Number(row.lat) : NaN;
    const lng = row.lng != null ? Number(row.lng) : NaN;
    const hasCoords = sharingEnabled && row.location_available !== false && isValidSampleCoords(lat, lng);
    byId.set(String(row.id), {
      id: String(row.id),
      name: row.name || (row.role === 'CAREGIVER' ? 'Caregiver' : 'Family member'),
      role: row.role,
      photoUrl: row.photo_url ?? null,
      sharingEnabled,
      coords: hasCoords ? { latitude: lat, longitude: lng } : null,
      accuracyM: hasCoords && row.accuracy_m != null ? Number(row.accuracy_m) : null,
      recordedAt: hasCoords ? (row.recorded_at ?? null) : null,
    });
  }
  return Array.from(byId.values());
}

function toReport(t: PatientTelemetry | null, patientId: string): LocationReport | null {
  if (!t || t.patient_id !== patientId) return null;
  const raw = t as TelemetryWithSafety;
  return {
    coords: validCoords(t.latitude,t.longitude) ? {latitude:t.latitude!,longitude:t.longitude!} : null,
    recordedAt: t.last_ping_at ? num(Date.parse(t.last_ping_at)) : null,
    sharing: t.sharing_enabled,
    access: t.location_access_allowed,
    freshness: t.freshness_tier ?? t.location_freshness,
    lowConfidence: t.is_low_confidence,
    safetyVerified: raw.safety_verified,
    safetyState: t.safety_state,
    observation: raw.safety_observation_status,
    zoneName: t.current_zone_name,
    accuracy: num(t.accuracy_meters ?? t.accuracy_m),
    speed: num(raw.speed_kmh),
    battery: num(t.battery_pct),
  };
}

/** A scoped map reader. It never uses route names/coordinates as data or falls back to another Circle. */
function useSafetySnapshot(userId: string, patientId: string, role: LiveMapRole, requestedCircleId?: string) {
  const [snapshot,setSnapshot] = useState<Snapshot|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState<string|null>(null);
  const session = useRef<Session|null>(null);
  const trackingCtx = useContext(PatientTrackingContext);
  const trackingRef = useRef(trackingCtx);
  trackingRef.current = trackingCtx;

  useFocusEffect(useCallback(() => {
    let active = true;
    let epoch = 0;
    let inFlight = false;
    let pending: Work | null = null;
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    let followUp: ReturnType<typeof setTimeout> | undefined;
    let lastStarted = 0;
    let currentSnapshot: Snapshot | null = null;
    let refreshingRequest = false;
    // Align PatientTrackingContext to this patient while suppressing duplicate REST fetches/listeners.
    trackingRef.current?.setLiveSafetyConsumer(patientId);
    trackingRef.current?.setActivePatientId(patientId, { skipFetch: true });

    const commit = (s: Snapshot | null) => { if (!active) return; currentSnapshot=s; setSnapshot(s); };
    const reset = () => {
      epoch++;
      commit(null);
      trackingRef.current?.syncFromSafetySnapshot(patientId, { clearLocation: true });
    };
    setLoading(true); setError(null); commit(null);
    const mergeWork = (a: Work|null, b: Work): Work => !a || a === b ? b : a === 'full' || b === 'full' ? 'full' : 'updates';
    function schedule(kind: Work, immediate = false) {
      if (!active) return;
      pending = mergeWork(pending, kind);
      if (inFlight || scheduled) return;
      // Event-driven, not continuous polling. Coalesce bursts and cap reads.
      const wait = immediate ? 0 : Math.max(300, 1500 - (Date.now() - lastStarted));
      scheduled = setTimeout(() => { scheduled = undefined; void drain(); },wait);
    }
    async function drain() {
      if (!active || inFlight || !pending) return;
      const work = currentSnapshot ? pending : 'full';
      pending = null; inFlight = true; lastStarted = Date.now();
      const requestEpoch=epoch;
      const current = () => active && requestEpoch === epoch;
      try {
        if (work === 'full') {
          const circles = await listMyCareCircles({throwOnError:true}) as CircleWithPatients[];
          if (!current()) return;
          const circle = circles.find(c => (!requestedCircleId || c.id === requestedCircleId) && c.patients?.some(p => p.id === patientId));
          const patient = circle?.patients?.find(p => p.id === patientId);
          if (!circle || !patient) {
            commit(null);
            trackingRef.current?.setActivePatientId(null);
            setError('This patient is not available in your active Care Circle or care assignment.');
            return;
          }
          const [telemetry, alertRows, zoneRows, trailRes, circleMapRes] = await Promise.allSettled([
            fetchPatientTelemetry(patientId),
            listCircleSafetyAlerts(circle.id),
            readZones(circle.id),
            fetchReliableLocationTrail(patientId, 50),
            locationService.getCareCircleMap(patientId),
          ]);
          if (!current()) return;
          if ([telemetry,alertRows,zoneRows,circleMapRes].some(r=>r.status==='rejected'&&denied(r.reason))) { reset(); setError('Access to this patient is no longer available.'); return; }
          const rawTelemetry = telemetry.status==='fulfilled' ? telemetry.value : null;
          const report = rawTelemetry ? toReport(rawTelemetry,patientId) : null;
          const sharingAllowed = report?.sharing === true && report?.access === true;
          const trailSamples = sharingAllowed && trailRes.status === 'fulfilled' ? trailRes.value : [];
          const careCircleMembers =
            circleMapRes.status === 'fulfilled'
              ? mapAuthorizedCircleMembers(circleMapRes.value?.data?.data)
              : [];
          // Every access/consent event advances the epoch; pre-event reads cannot restore coordinates.
          const monitoredRawZones = zoneRows.status==='fulfilled' ? zoneRows.value.filter(z=>z.is_active && z.monitored_patients?.some(m=>m.patient_id===patientId) && validCoords(z.center_lat,z.center_lng) && typeof z.radius_meters==='number' && Number.isFinite(z.radius_meters) && z.radius_meters>0) : null;
          const zones = monitoredRawZones ? monitoredRawZones.map(z=>({id:z.id,name:z.name,center:{latitude:z.center_lat,longitude:z.center_lng},radius:z.radius_meters,boundaryType:z.boundary_type})) : null;
          const geofenceZones: GeofenceZone[] | undefined = monitoredRawZones ? monitoredRawZones.map(z=>({id:z.id,patientId,label:z.name,center:{latitude:z.center_lat,longitude:z.center_lng},radiusM:z.radius_meters,isActive:true,boundaryType:z.boundary_type==='hard'?'hard':'soft'})) : undefined;
          const alerts=alertRows.status==='fulfilled' ? alertRows.value.filter(a=>a.patient_id===patientId) : null;
          commit({circleId:circle.id, owner:role==='FAMILY'&&circle.owner_id===userId, profile:{id:patientId,name:patient.name||'Patient',photoUrl:patient.photo_url??null,phone:patient.phone??null}, report,zones,alerts,trailSamples,careCircleMembers});
          trackingRef.current?.syncFromSafetySnapshot(patientId, { telemetry: rawTelemetry, zones: geofenceZones, clearLocation: rawTelemetry === null });
          setError(telemetry.status==='rejected'||alertRows.status==='rejected'||zoneRows.status==='rejected'?'Some safety information could not be loaded. Refresh to retry.':null);
        } else {
          const circleId=currentSnapshot?.circleId;
          if(!circleId)return;
          const readTelemetry=work==='telemetry'||work==='updates';
          const readAlerts=work==='alerts'||work==='updates';
          const [telemetry,rows,trailRes,circleMapRes]=await Promise.allSettled([
            readTelemetry?fetchPatientTelemetry(patientId):Promise.resolve(null),
            readAlerts?listCircleSafetyAlerts(circleId):Promise.resolve(null),
            readTelemetry?fetchReliableLocationTrail(patientId, 50):Promise.resolve(currentSnapshot?.trailSamples ?? []),
            readTelemetry?locationService.getCareCircleMap(patientId):Promise.resolve(null),
          ]);
          if(!current()||!currentSnapshot||currentSnapshot.circleId!==circleId)return;
          if([telemetry,rows,circleMapRes].some(r=>r.status==='rejected'&&denied(r.reason))){reset();setError('Access to this patient is no longer available.');return;}
          const rawTelemetry = readTelemetry && telemetry.status==='fulfilled' ? telemetry.value : null;
          const report=readTelemetry?(telemetry.status==='fulfilled'?toReport(telemetry.value,patientId):null):currentSnapshot.report;
          const alerts=readAlerts?(rows.status==='fulfilled'&&rows.value?rows.value.filter(a=>a.patient_id===patientId):null):currentSnapshot.alerts;
          const sharingAllowed = report?.sharing === true && report?.access === true;
          const trailSamples = !readTelemetry
            ? currentSnapshot.trailSamples
            : sharingAllowed && trailRes.status === 'fulfilled'
              ? trailRes.value
              : [];
          const careCircleMembers =
            readTelemetry && circleMapRes.status === 'fulfilled' && circleMapRes.value
              ? mapAuthorizedCircleMembers(circleMapRes.value?.data?.data)
              : currentSnapshot.careCircleMembers;
          commit({...currentSnapshot,report,alerts,trailSamples,careCircleMembers});
          if (readTelemetry) {
            trackingRef.current?.syncFromSafetySnapshot(patientId, { telemetry: rawTelemetry, clearLocation: rawTelemetry === null });
          }
          setError(telemetry.status==='rejected'||rows.status==='rejected'?'Latest safety information unavailable. Refresh to retry.':null);
        }
      } catch(e) {
        if(!current())return;
        if(denied(e)||work==='full'){reset();setError(denied(e)?'Access to this patient is no longer available.':'Could not verify patient access. Refresh to retry.');}
        else if(currentSnapshot){commit({...currentSnapshot,...(work==='telemetry'?{report:null}:work==='alerts'?{alerts:null}:{report:null,alerts:null})});if(work==='telemetry'||work==='updates'){trackingRef.current?.syncFromSafetySnapshot(patientId,{clearLocation:true});}setError('Latest safety information unavailable. Refresh to retry.');}
      } finally {
        inFlight=false;
        if(active){setLoading(false);if(pending)schedule(pending);}
      }
    }
    function invalidate() { reset();setLoading(true);setError(null);schedule('full',true); }
    function refresh() {
      if(!active||refreshingRequest)return;
      setLoading(true);setError(null);
      const report=currentSnapshot?.report;
      const requestEpoch=epoch;
      // Revalidate first; request an actual device fix only for known allowed sharing.
      schedule('full',true);
      if(report?.sharing!==true||report.access!==true)return;
      refreshingRequest=true;
      void requestLocationRefresh(patientId).then(()=>{
        if(!active||epoch!==requestEpoch)return;
        // One bounded read if the socket update does not arrive. Never claim delivery.
        if(followUp)clearTimeout(followUp);
        followUp=setTimeout(()=>{followUp=undefined;if(active&&epoch===requestEpoch)schedule('telemetry',true);},3500);
      }).catch(()=>{if(active&&epoch===requestEpoch)setError('A device location refresh could not be requested. Displaying only verified reports.');}).finally(()=>{refreshingRequest=false;});
    }
    const s=getSocket();
    const applies=(data:any)=>{
      const pid=data?.patientId??data?.patient_id??data?.alert?.patient_id;
      const cid=data?.circleId??data?.circle_id??data?.alert?.circle_id;
      const ownCircle=currentSnapshot?.circleId??requestedCircleId;
      return (!pid||pid===patientId)&&(!cid||!ownCircle||cid===ownCircle);
    };
    const onState=(d:any)=>{
      if(!applies(d))return;
      if(d?.location_sharing_enabled===false||d?.location_access_allowed===false){
        epoch++;
        trackingRef.current?.syncFromSafetySnapshot(patientId, { clearLocation: true });
        if(currentSnapshot)commit({...currentSnapshot,trailSamples:[],report:{coords:null,recordedAt:null,sharing:d?.location_sharing_enabled===false?false:undefined,access:false,freshness:d?.location_sharing_enabled===false?'DISABLED':'UNAVAILABLE',lowConfidence:undefined,safetyVerified:undefined}});
      } else if ((d?.sos_active===true||d?.safety_state==='BREACH'||d?.safety_state==='CRITICAL')&&currentSnapshot?.report) {
        if(currentSnapshot.report.safetyVerified===true)epoch++;
        commit({...currentSnapshot,report:{...currentSnapshot.report,safetyVerified:false}});
      }
      schedule('telemetry');
    };
    const onConsent=(d:any)=>{
      if(!applies(d))return;
      const enabled=d?.locationSharingEnabled??d?.location_sharing_enabled;
      if(typeof enabled==='boolean'){
        epoch++;
        if (!enabled) trackingRef.current?.syncFromSafetySnapshot(patientId, { clearLocation: true });
        if(currentSnapshot)commit({...currentSnapshot,trailSamples:enabled?currentSnapshot.trailSamples:[],report:enabled?null:{coords:null,recordedAt:null,sharing:false,access:false,freshness:'DISABLED',lowConfidence:undefined,safetyVerified:undefined}});
        schedule('telemetry',true);
      }
    };
    const onMemberLocation=(d:any)=>{
      if(!applies(d)||!currentSnapshot||!d?.member?.id)return;
      const m=d.member;
      if(m.role!=='CAREGIVER'&&m.role!=='FAMILY')return;
      const existing=currentSnapshot.careCircleMembers.find(x=>x.id===m.id);
      if(!existing){schedule('telemetry');return;}
      const lat=Number(m.lat);
      const lng=Number(m.lng);
      const acc=m.accuracy_m!=null?Number(m.accuracy_m):NaN;
      if(!isValidSampleCoords(lat,lng)||!Number.isFinite(acc)||acc<0||acc>MAX_RELIABLE_ACCURACY_M||m.sharing_enabled===false)return;
      const updated=currentSnapshot.careCircleMembers.map(x=>x.id===m.id?{...x,sharingEnabled:true,coords:{latitude:lat,longitude:lng},accuracyM:acc,recordedAt:m.recorded_at??new Date().toISOString()}:x);
      commit({...currentSnapshot,careCircleMembers:updated});
    };
    const onMemberConsent=(d:any)=>{
      if(!applies(d)||!currentSnapshot||!d?.user_id)return;
      const enabled=d.sharing_enabled===true;
      const updated=currentSnapshot.careCircleMembers.map(x=>x.id===d.user_id?{...x,sharingEnabled:enabled,...(!enabled?{coords:null,accuracyM:null,recordedAt:null}:{})}:x);
      commit({...currentSnapshot,careCircleMembers:updated});
      if(enabled)schedule('telemetry');
    };
    const onAlert=(d:any)=>{if(!applies(d))return; epoch++; if(currentSnapshot?.report)commit({...currentSnapshot,report:{...currentSnapshot.report,safetyVerified:false}});schedule('updates');};
    const onAccess=(d:any)=>{if(applies(d))invalidate();};
    const onZones=(d:any)=>{if(applies(d))schedule('full');};
    const onDisconnect=()=>{reset();pending=null;if(scheduled)clearTimeout(scheduled);scheduled=undefined;setLoading(false);setError(String(i18n.t('errors:NETWORK_ERROR')));};
    const onConnect=()=>{s?.emit('join:patient',patientId);invalidate();};
    const events: [string,(d:any)=>void][]=[
      ['state:change',onState],['patient:capabilities_updated',onConsent],['geofences:change',onZones],
      ['care-circle:location-update',onMemberLocation],['care-circle:member-consent',onMemberConsent],
      ...['alert:new','alert:updated','alert:response','alert:resolved','sos:triggered'].map(e=>[e,onAlert] as [string,(d:any)=>void]),
      ...['relationship:change','circle:member_removed','circle:member_left','circle:terminated','circle:ownership_transferred','circle:permissions_changed','circle:membership_changed'].map(e=>[e,onAccess] as [string,(d:any)=>void]),
      ['disconnect',onDisconnect],['connect',onConnect],
    ];
    events.forEach(([e,fn])=>s?.on(e,fn));
    s?.emit('join:patient',patientId);
    const ownSession:Session={current:()=>active,refresh,reload:kind=>schedule(kind,true),invalidate,getSnapshot:()=>currentSnapshot};
    session.current=ownSession;
    schedule('full',true);
    return()=>{
      active=false;epoch++;pending=null;currentSnapshot=null;
      trackingRef.current?.setLiveSafetyConsumer(null);
      if(scheduled)clearTimeout(scheduled);if(followUp)clearTimeout(followUp);
      events.forEach(([e,fn])=>s?.off(e,fn));
      if(session.current===ownSession)session.current=null;
      // Keep no private data in an unfocused screen's next render.
      setSnapshot(null);
    };
  },[userId,patientId,role,requestedCircleId]));
  return {snapshot,loading,error,session};
}

const ScopedPatientLiveSafetyScreen:React.FC<Props&{userId:string}>=({userId,patientId,role,circleId,onBack,onZones,onCircle,onAlertDetail})=>{
  const C=useScreenColors(role);
  const {t}=useAppTranslation(['safety','common','errors']);
  const {snapshot,loading,error,session}=useSafetySnapshot(userId,patientId,role,circleId);
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const act=async(kind:'respond'|'resolve',alert:SafetyAlert)=>{
    const scoped=session.current;
    const current=scoped?.getSnapshot();
    const latest=current?.alerts?.find(a=>a.id===alert.id&&a.patient_id===patientId&&a.status!=='RESOLVED');
    if(lock.current||!scoped?.current()||!current||!latest||(kind==='resolve'&&!current.owner))return;
    lock.current=true;setBusy(true);
    try{
      if(kind==='respond')await respondToAlert(latest.id,'Responding from live location screen');
      else await resolveAlert(latest.id,'Patient safety confirmed by Circle owner.');
      if(scoped.current())scoped.reload('updates');
    }catch(e){
      if(scoped.current()){if(denied(e))scoped.invalidate();Alert.alert(t('errors:GENERIC'));}
    }finally{lock.current=false;if(mounted.current)setBusy(false);}
  };
  const resolve=(alert:SafetyAlert)=>Alert.alert(t('safety:alerts.resolveAction'),t('safety:alerts.resolveNotePlaceholder'),[{text:t('common:actions.cancel'),style:'cancel'},{text:t('safety:alerts.resolveAction'),style:'destructive',onPress:()=>void act('resolve',alert)}]);
  if(!snapshot)return <ScreenContainer edges={['top','bottom','left','right']} style={{backgroundColor:C.bg}}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('common:actions.goBack')} onPress={onBack} style={{width:48,height:48,alignItems:'center',justifyContent:'center',borderRadius:24,backgroundColor:C.surface}}><Feather name="arrow-left" size={23} color={C.textPrimary}/></Pressable>
    <View style={{flex:1,justifyContent:'center',alignItems:'center',gap:14,padding:20}}>{loading?<ActivityIndicator color={C.accent} size="large"/>:<Feather name="shield" color={C.accent} size={38}/>}<Text style={{fontFamily:F.bold,fontSize:22,color:C.textPrimary,textAlign:'center'}}>{loading?t('common:loading'):t('safety:liveMap.noReliableLocation')}</Text><Text style={{fontFamily:F.regular,fontSize:14,lineHeight:21,color:C.textSecondary,textAlign:'center'}}>{loading?t('common:pleaseWait'):error??t('errors:ACCESS_DENIED')}</Text>{!loading?<Pressable accessibilityRole="button" onPress={()=>session.current?.refresh()} style={{padding:14,backgroundColor:C.primary,borderRadius:12}}><Text style={{fontFamily:F.semiBold,color:'#FFFFFF'}}>{t('common:actions.tryAgain')}</Text></Pressable>:null}</View>
  </ScreenContainer>;
  return <LiveSafetyMapLayout role={role} userId={userId} profile={snapshot.profile} report={snapshot.report} zones={snapshot.zones} alerts={snapshot.alerts} trailSamples={snapshot.trailSamples} careCircleMembers={snapshot.careCircleMembers} owner={snapshot.owner} refreshing={loading} busy={busy} error={error} onBack={onBack} onRefresh={()=>session.current?.refresh()} onZones={()=>onZones(snapshot.circleId,snapshot.profile.name)} onCircle={()=>onCircle(snapshot.circleId,snapshot.profile.name)} onAlertDetail={onAlertDetail?a=>onAlertDetail(a,snapshot.circleId):undefined} onRespond={a=>void act('respond',a)} onResolve={snapshot.owner?resolve:undefined}/>;
};

/** Key the whole private presentation by authenticated account and patient, not just patient. */
export const PatientLiveSafetyScreen:React.FC<Props>=props=>{
  const {status,user}=useAuth();
  if(status!=='authenticated'||!user?.id||user.role!==props.role)return null;
  return <ScopedPatientLiveSafetyScreen key={`${user.id}:${props.role}:${props.circleId??''}:${props.patientId}`} {...props} userId={user.id}/>;
};
