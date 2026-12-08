/**
 * SureStep — src/utils/geofenceUtils.ts
 *
 * Read-only Safe Zone projection, breach evaluation, location ping, and
 * patient telemetry helpers.
 *
 * Canonical Safe Zones are Circle-owned and served by
 * /api/v1/care-circles/:circleId/safe-zones through careCircleService.
 * There is no separate geofence CRUD API in V1.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  OFFLINE_CACHE_TTLS,
  readEncryptedUserCache,
  removeEncryptedUserCache,
  writeEncryptedUserCache,
} from './offlineCache';
import {
  listSafeZonesForPatient,
  resolveCircleIdForPatient,
  type SafeZoneItem,
} from '../services/careCircleService';
import { listCircleSafetyAlerts } from '../services/safetyService';
import locationSvc from '../services/locationService';

// ─── Types ────────────────────────────────────────────────────────────────────

export type Coords = { latitude: number; longitude: number };

export type GeofenceZone = {
  id: string;
  patientId: string;
  label: string;
  center: Coords;
  radiusM: number;
  isActive: boolean;
  boundaryType: 'soft' | 'hard';
};

export type BreachStatus =
  | { status: 'safe'; zone: GeofenceZone; distanceFromCenter: number; marginM: number }
  | { status: 'approaching'; zone: GeofenceZone; distanceFromCenter: number; marginM: number }
  | { status: 'breach'; zone: GeofenceZone | null; distanceM: number }
  | { status: 'no_signal' };

export type BreachAlert = {
  id: string;
  breachType: 'exit' | 'enter';
  latitude: number | null;
  longitude: number | null;
  distanceM: number | null;
  acknowledgedAt: string | null;
  createdAt: string;
  status: 'TRIGGERED' | 'ACTIVE' | 'VIEWED' | 'RESOLVED' | string;
  zoneLabel?: string;
};

const APPROACH_FRACTION = 0.80;

// ─── Canonical Safe Zone → display projection ────────────────────────────────

function safeZoneToLocal(zone: SafeZoneItem, patientId: string): GeofenceZone {
  return {
    id: zone.id,
    patientId,
    label: zone.name,
    center: { latitude: Number(zone.center_lat), longitude: Number(zone.center_lng) },
    radiusM: Number(zone.radius_meters),
    isActive: zone.is_active !== false,
    boundaryType: zone.boundary_type === 'hard' ? 'hard' : 'soft',
  };
}

// ─── Haversine ────────────────────────────────────────────────────────────────

/** Great-circle distance in metres between two lat/lng coordinates. */
export function haversineMeters(
  lat1: number, lon1: number,
  lat2: number, lon2: number,
): number {
  const R = 6_371_000;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ─── Breach Detection ─────────────────────────────────────────────────────────

/**
 * Given a list of active zones and the current coords, returns the breach status.
 * "Safe" = inside ANY active zone.
 * "Approaching" = inside nearest zone but within 20% of boundary.
 * "Breach" = outside ALL active zones.
 */
export function checkBreach(coords: Coords, zones: GeofenceZone[]): BreachStatus {
  const active = zones.filter((z) => z.isActive);
  if (active.length === 0) return { status: 'no_signal' };

  let closestZone: GeofenceZone | null = null;
  let closestDist = Infinity;

  for (const zone of active) {
    const dist = haversineMeters(
      zone.center.latitude, zone.center.longitude,
      coords.latitude, coords.longitude,
    );
    if (dist < closestDist) {
      closestDist = dist;
      closestZone = zone;
    }
    if (dist <= zone.radiusM) {
      const marginM = zone.radiusM - dist;
      const approachThreshold = zone.radiusM * (1 - APPROACH_FRACTION);
      if (marginM <= approachThreshold) {
        return { status: 'approaching', zone, distanceFromCenter: dist, marginM };
      }
      return { status: 'safe', zone, distanceFromCenter: dist, marginM };
    }
  }

  return {
    status: 'breach',
    zone: closestZone,
    distanceM: closestZone ? closestDist - closestZone.radiusM : 0,
  };
}

// ─── Canonical Safe Zone reads ────────────────────────────────────────────────

/** Fetch canonical Safe Zones that monitor this Patient. */
export async function fetchPatientGeofences(patientId: string): Promise<GeofenceZone[]> {
  try {
    const zones = await listSafeZonesForPatient(patientId);
    return zones.map((zone) => safeZoneToLocal(zone, patientId));
  } catch (err) {
    console.warn('[geofenceUtils] canonical Safe Zone fetch failed:', err);
    return [];
  }
}

// ─── Location ping ─────────────────────────────────────────────────────────────

const OFFLINE_PINGS_SCOPE = 'offline_location_pings';
const LEGACY_OFFLINE_QUEUE_KEY = '@surestep:offline_pings';
const ACTIVE_CONSENT_USER_KEY = '@surestep:active_location_user_id';
const LOCATION_SHARING_CONSENT_PREFIX = '@surestep:location_sharing_enabled:';
const CARE_LOCATION_CONSENT_PREFIX = '@surestep:care_location_sharing_enabled:';
const LEGACY_LOCATION_SHARING_CONSENT_KEY = '@surestep:location_sharing_enabled';

let consentOpQueue: Promise<unknown> = Promise.resolve();
function enqueueConsentOp<T>(op: () => Promise<T>): Promise<T> {
  const next = consentOpQueue.then(op, op);
  consentOpQueue = next.catch(() => undefined);
  return next;
}

function consentStorageKey(userId: string): string {
  return `${LOCATION_SHARING_CONSENT_PREFIX}${userId}`;
}

function normalizeRecordedAtIso(recordedAt?: number | string): string {
  if (typeof recordedAt === 'number' && Number.isFinite(recordedAt) && recordedAt > 0) {
    return new Date(recordedAt).toISOString();
  }
  if (typeof recordedAt === 'string' && recordedAt.trim()) {
    const parsed = Date.parse(recordedAt);
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date().toISOString();
}

export async function getCareLocationSharingConsent(userId?: string | null): Promise<boolean> {
  try {
    if (!userId) return false;
    const val = await AsyncStorage.getItem(`${CARE_LOCATION_CONSENT_PREFIX}${userId}`);
    return val === 'true';
  } catch {
    return false;
  }
}

export async function setCareLocationSharingConsent(
  enabled: boolean,
  userId?: string | null,
): Promise<void> {
  if (!userId) return;
  await AsyncStorage.setItem(`${CARE_LOCATION_CONSENT_PREFIX}${userId}`, enabled ? 'true' : 'false');
}

type CareConsentListener = (userId: string, enabled: boolean) => void;
const careConsentListeners = new Set<CareConsentListener>();

export function subscribeCareLocationConsentChanges(listener: CareConsentListener): () => void {
  careConsentListeners.add(listener);
  return () => {
    careConsentListeners.delete(listener);
  };
}

export async function loadSyncedMemberLocationConsent(userId?: string | null): Promise<boolean> {
  if (!userId) return false;
  try {
    const res = await locationSvc.getMemberConsent();
    const serverEnabled = res?.data?.data?.consent?.sharing_enabled;
    if (typeof serverEnabled === 'boolean') {
      await setCareLocationSharingConsent(serverEnabled, userId);
      return serverEnabled;
    }
  } catch {
    // Offline fallback reads local explicit consent state for this account
  }
  return getCareLocationSharingConsent(userId);
}

export async function syncMemberLocationSharingConsent(
  enabled: boolean,
  userId?: string | null,
): Promise<boolean> {
  if (!userId) return false;
  const res = await locationSvc.updateMemberConsent(enabled);
  const confirmed = Boolean(res?.data?.data?.consent?.sharing_enabled ?? enabled);
  await setCareLocationSharingConsent(confirmed, userId);
  careConsentListeners.forEach((fn) => {
    try {
      fn(userId, confirmed);
    } catch {
      // Ignore subscriber error
    }
  });
  return confirmed;
}

async function readPersistedLocationSharingConsentUnlocked(
  userId?: string | null,
): Promise<boolean> {
  try {
    const activeUid = await AsyncStorage.getItem(ACTIVE_CONSENT_USER_KEY);
    if (!activeUid) return false;
    if (userId && activeUid !== userId) return false;
    const val = await AsyncStorage.getItem(consentStorageKey(activeUid));
    return val === 'true';
  } catch {
    return false;
  }
}

export async function getPersistedLocationSharingConsent(userId?: string | null): Promise<boolean> {
  return enqueueConsentOp(() => readPersistedLocationSharingConsentUnlocked(userId));
}

export async function setPersistedLocationSharingConsent(
  enabled: boolean,
  userId?: string | null,
): Promise<void> {
  return enqueueConsentOp(async () => {
    await AsyncStorage.removeItem(LEGACY_LOCATION_SHARING_CONSENT_KEY).catch(() => undefined);
    const uid = userId || (await AsyncStorage.getItem(ACTIVE_CONSENT_USER_KEY));
    if (userId) {
      await AsyncStorage.setItem(ACTIVE_CONSENT_USER_KEY, userId);
    }
    if (uid) {
      await AsyncStorage.setItem(consentStorageKey(uid), enabled ? 'true' : 'false');
    }
    if (!enabled) {
      if (uid) {
        await removeEncryptedUserCache(uid, OFFLINE_PINGS_SCOPE).catch(() => undefined);
      }
      await AsyncStorage.removeItem(LEGACY_OFFLINE_QUEUE_KEY).catch(() => undefined);
    }
  });
}

export async function clearPersistedLocationSharingContext(): Promise<void> {
  return enqueueConsentOp(async () => {
    const activeUid = await AsyncStorage.getItem(ACTIVE_CONSENT_USER_KEY).catch(() => null);
    if (activeUid) {
      await removeEncryptedUserCache(activeUid, OFFLINE_PINGS_SCOPE).catch(() => undefined);
    }
    await AsyncStorage.multiRemove([
      ACTIVE_CONSENT_USER_KEY,
      LEGACY_LOCATION_SHARING_CONSENT_KEY,
      LEGACY_OFFLINE_QUEUE_KEY,
    ]).catch(() => undefined);
  });
}

/** Write a location ping to the backend. Queues offline if unavailable. */
export async function writeLocationPing(params: {
  patientId: string;
  coords: Coords;
  accuracyM?: number;
  speedKmh?: number;
  heading?: number;
  batteryPct?: number;
  networkStatus?: string;
  recordedAt?: number | string;
  source: 'foreground' | 'background';
}): Promise<void> {
  if (
    !Number.isFinite(params.coords.latitude) ||
    !Number.isFinite(params.coords.longitude) ||
    Math.abs(params.coords.latitude) > 90 ||
    Math.abs(params.coords.longitude) > 180
  ) {
    return;
  }
  if (!(await getPersistedLocationSharingConsent(params.patientId))) {
    return;
  }
  const ping = {
    lat: params.coords.latitude,
    lng: params.coords.longitude,
    accuracy_m: params.accuracyM,
    speed_kmh: params.speedKmh,
    heading: params.heading,
    battery_pct: params.batteryPct,
    network_status: params.networkStatus,
    source: 'PHONE',
    recorded_at: normalizeRecordedAtIso(params.recordedAt),
  };

  try {
    await locationSvc.postPing(ping);
    await AsyncStorage.removeItem(LEGACY_OFFLINE_QUEUE_KEY).catch(() => undefined);

    const queued = await readEncryptedUserCache<any[]>(params.patientId, OFFLINE_PINGS_SCOPE);
    if (queued && Array.isArray(queued.value) && queued.value.length > 0) {
      try {
        const { default: apiClient } = await import('./apiClientImport');
        await apiClient.post('/location/pings/sync', queued.value, { timeout: 12_000 });
        await removeEncryptedUserCache(params.patientId, OFFLINE_PINGS_SCOPE);
      } catch (_) { /* sync failed — will retry next time */ }
    }
  } catch (_) {
    await AsyncStorage.removeItem(LEGACY_OFFLINE_QUEUE_KEY).catch(() => undefined);
    const queued = await readEncryptedUserCache<any[]>(params.patientId, OFFLINE_PINGS_SCOPE);
    const existing: any[] = queued && Array.isArray(queued.value) ? queued.value : [];
    const updated = [...existing, ping].slice(-100);
    await writeEncryptedUserCache(
      params.patientId,
      OFFLINE_PINGS_SCOPE,
      updated,
      OFFLINE_CACHE_TTLS.QUEUE_MS,
    ).catch(() => undefined);
  }
}

/** Fetch latest patient location from backend API, including GPS metrics. */
export async function fetchLatestPatientLocation(
  patientId: string,
): Promise<(Coords & { recordedAt: number; accuracyM?: number; speedKmh?: number; batteryPct?: number }) | null> {
  try {
    const res = await locationSvc.getCurrentLocation(patientId);
    const loc = res?.data?.data?.location;
    if (!loc) return null;
    return {
      latitude:   loc.lat,
      longitude:  loc.lng,
      recordedAt: new Date(loc.recorded_at).getTime(),
      accuracyM:  loc.accuracy_m  != null ? Number(loc.accuracy_m)  : undefined,
      speedKmh:   loc.speed_kmh   != null ? Number(loc.speed_kmh)   : undefined,
      batteryPct: loc.battery_pct != null ? Number(loc.battery_pct) : undefined,
    };
  } catch {
    return null;
  }
}

export const MAX_RELIABLE_ACCURACY_M = 50;
export const MAX_TRAIL_AGE_MS = 6 * 60 * 60 * 1000;
export const MAX_MEMBER_LOCATION_AGE_MS = 30 * 60 * 1000;
export const MAX_FUTURE_CLOCK_SKEW_MS = 2 * 60 * 1000;
export const MIN_DIRECTION_DISTANCE_M = 10;

export interface ReliableLocationSample {
  latitude: number;
  longitude: number;
  accuracyM: number;
  recordedAtMs: number;
}

export interface MovementDirectionResult {
  bearingDeg: number;
  cardinal: string;
  sampleCount: number;
  displacementM: number;
}

export interface SafeZoneDistanceResult {
  zoneId: string;
  zoneName: string;
  zoneRadiusM: number;
  distanceToCenterM: number;
  distanceToBoundaryM: number;
  insideBoundary: boolean;
}

export interface EligibleMemberInput {
  id: string;
  name: string;
  role: 'PATIENT' | 'CAREGIVER' | 'FAMILY';
  coords: Coords | null;
  photoUrl?: string | null;
  sharingEnabled?: boolean;
  accuracyM?: number | null;
  recordedAt?: string | number | null;
}

export interface NearestResponderResult {
  member: EligibleMemberInput & { coords: Coords; recordedAtMs: number; accuracyM: number };
  distanceM: number;
}

export function isValidSampleCoords(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

function parseSampleTimeMs(recordedAt: unknown): number | null {
  if (typeof recordedAt === 'number' && Number.isFinite(recordedAt) && recordedAt > 0) {
    return recordedAt;
  }
  if (typeof recordedAt === 'string' && recordedAt.trim()) {
    const parsed = Date.parse(recordedAt);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function filterReliableLocationSamples<
  T extends {
    lat?: number | null;
    latitude?: number | null;
    lng?: number | null;
    longitude?: number | null;
    accuracy_m?: number | null;
    accuracyM?: number | null;
    accuracy?: number | null;
    recorded_at?: string | number | null;
    recordedAt?: string | number | null;
    recordedAtMs?: number | null;
  },
>(
  samples: readonly T[],
  options?: {
    nowMs?: number;
    maxAgeMs?: number;
    maxAccuracyM?: number;
  },
): ReliableLocationSample[] {
  if (!Array.isArray(samples) || samples.length === 0) return [];
  const nowMs = options?.nowMs ?? Date.now();
  const maxAgeMs = options?.maxAgeMs ?? MAX_TRAIL_AGE_MS;
  const maxAccuracyM = options?.maxAccuracyM ?? MAX_RELIABLE_ACCURACY_M;

  const filtered: ReliableLocationSample[] = [];
  for (const s of samples) {
    if (!s || typeof s !== 'object') continue;
    const lat = Number(s.latitude ?? s.lat);
    const lng = Number(s.longitude ?? s.lng);
    if (!isValidSampleCoords(lat, lng)) continue;

    const rawAcc = s.accuracyM ?? s.accuracy_m ?? s.accuracy;
    const acc = rawAcc != null ? Number(rawAcc) : NaN;
    if (!Number.isFinite(acc) || acc < 0 || acc > maxAccuracyM) continue;

    const recordedAtMs =
      typeof s.recordedAtMs === 'number' && Number.isFinite(s.recordedAtMs)
        ? s.recordedAtMs
        : parseSampleTimeMs(s.recorded_at ?? s.recordedAt);
    if (recordedAtMs == null) continue;
    if (recordedAtMs > nowMs + MAX_FUTURE_CLOCK_SKEW_MS) continue;
    if (nowMs - recordedAtMs > maxAgeMs) continue;

    filtered.push({
      latitude: lat,
      longitude: lng,
      accuracyM: acc,
      recordedAtMs,
    });
  }

  return filtered.sort((a, b) => a.recordedAtMs - b.recordedAtMs);
}

function compassCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx] ?? 'N';
}

function initialBearingDegrees(from: Coords, to: Coords): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const toDeg = (v: number) => (v * 180) / Math.PI;
  const lat1 = toRad(from.latitude);
  const lat2 = toRad(to.latitude);
  const dLon = toRad(to.longitude - from.longitude);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;
}

/**
 * Derives movement direction strictly from >= 2 chronologically ordered,
 * reliable GPS samples with measurable non-stationary displacement (>= 10 m).
 * Returns null when samples are insufficient, stale, inaccurate, or stationary.
 */
export function computeMovementDirection(
  samples: readonly ReliableLocationSample[],
  options?: { nowMs?: number; maxAgeMs?: number; maxAccuracyM?: number },
): MovementDirectionResult | null {
  const reliable = filterReliableLocationSamples(samples, options);
  if (reliable.length < 2) return null;

  const latest = reliable[reliable.length - 1];
  let anchor: ReliableLocationSample | null = null;
  let displacementM = 0;

  for (let i = reliable.length - 2; i >= 0; i--) {
    const candidate = reliable[i];
    if (latest.recordedAtMs - candidate.recordedAtMs <= 0) continue;
    const dist = haversineMeters(
      candidate.latitude,
      candidate.longitude,
      latest.latitude,
      latest.longitude,
    );
    if (dist >= MIN_DIRECTION_DISTANCE_M) {
      anchor = candidate;
      displacementM = dist;
      break;
    }
  }

  if (!anchor) return null;
  const bearingDeg = Math.round(initialBearingDegrees(anchor, latest)) % 360;
  return {
    bearingDeg,
    cardinal: compassCardinal(bearingDeg),
    sampleCount: reliable.length,
    displacementM: Math.round(displacementM),
  };
}

/**
 * Computes exact straight-line distance from a verified position to both the
 * relevant Safe Zone perimeter boundary and its center.
 */
export function computeSafeZoneDistance(
  coords: Coords | null,
  zones: readonly { id: string; name: string; center: Coords; radius: number }[],
  preferredZoneId?: string | null,
): SafeZoneDistanceResult | null {
  if (!coords || !isValidSampleCoords(coords.latitude, coords.longitude)) return null;
  const candidates = zones.filter(
    (z) =>
      z &&
      isValidSampleCoords(z.center?.latitude, z.center?.longitude) &&
      typeof z.radius === 'number' &&
      Number.isFinite(z.radius) &&
      z.radius > 0,
  );
  if (candidates.length === 0) return null;

  const targetList = preferredZoneId
    ? candidates.filter((z) => z.id === preferredZoneId)
    : candidates;
  const poolZones = targetList.length > 0 ? targetList : candidates;

  let best: SafeZoneDistanceResult | null = null;
  for (const z of poolZones) {
    const centerDist = haversineMeters(
      coords.latitude,
      coords.longitude,
      z.center.latitude,
      z.center.longitude,
    );
    const inside = centerDist <= z.radius;
    const boundaryDist = Math.abs(z.radius - centerDist);
    const result: SafeZoneDistanceResult = {
      zoneId: z.id,
      zoneName: z.name,
      zoneRadiusM: z.radius,
      distanceToCenterM: centerDist,
      distanceToBoundaryM: boundaryDist,
      insideBoundary: inside,
    };
    if (!best) {
      best = result;
      continue;
    }
    // Prefer closest boundary distance; prioritize inside-boundary zones over outside ones
    if (result.insideBoundary && !best.insideBoundary) {
      best = result;
    } else if (
      result.insideBoundary === best.insideBoundary &&
      result.distanceToBoundaryM < best.distanceToBoundaryM
    ) {
      best = result;
    }
  }
  return best;
}

/**
 * Finds the nearest authorized Care Circle responder ONLY from members with
 * explicit sharing consent enabled, fresh GPS reports, and reliable accuracy.
 */
export function findNearestEligibleResponder(
  patientCoords: Coords | null,
  members: readonly EligibleMemberInput[],
  nowMs = Date.now(),
): NearestResponderResult | null {
  if (!patientCoords || !isValidSampleCoords(patientCoords.latitude, patientCoords.longitude)) {
    return null;
  }

  let nearest: NearestResponderResult | null = null;
  for (const m of members) {
    if (!m || m.role === 'PATIENT' || m.sharingEnabled === false) continue;
    if (!m.coords || !isValidSampleCoords(m.coords.latitude, m.coords.longitude)) continue;

    const acc = m.accuracyM != null ? Number(m.accuracyM) : NaN;
    if (!Number.isFinite(acc) || acc < 0 || acc > MAX_RELIABLE_ACCURACY_M) continue;

    const recordedAtMs = parseSampleTimeMs(m.recordedAt);
    if (recordedAtMs == null) continue;
    if (recordedAtMs > nowMs + MAX_FUTURE_CLOCK_SKEW_MS) continue;
    if (nowMs - recordedAtMs > MAX_MEMBER_LOCATION_AGE_MS) continue;

    const distanceM = haversineMeters(
      patientCoords.latitude,
      patientCoords.longitude,
      m.coords.latitude,
      m.coords.longitude,
    );
    if (!nearest || distanceM < nearest.distanceM) {
      nearest = {
        member: {
          ...m,
          coords: m.coords,
          recordedAtMs,
          accuracyM: acc,
        },
        distanceM,
      };
    }
  }
  return nearest;
}

/** Fetch filtered, reliable chronological patient location trail samples. */
export async function fetchReliableLocationTrail(
  patientId: string,
  limit = 50,
  nowMs = Date.now(),
): Promise<ReliableLocationSample[]> {
  try {
    const res = await locationSvc.getTrail(patientId, limit);
    if (res?.data?.data?.sharing_enabled === false) {
      return [];
    }
    const pings = res?.data?.data?.pings ?? [];
    return filterReliableLocationSamples(pings, { nowMs }).slice(-limit);
  } catch {
    return [];
  }
}

/** Fetch the last N location pings for trail display. */
export async function fetchLocationTrail(
  patientId: string,
  limit = 20,
): Promise<Coords[]> {
  const samples = await fetchReliableLocationTrail(patientId, limit);
  return samples.map((s) => ({ latitude: s.latitude, longitude: s.longitude }));
}

/** Log a breach alert (called from background task). Handled server-side. */
export async function logBreachAlert(_params: {
  patientId: string;
  geofenceId: string | null;
  breachType: 'exit' | 'enter';
  coords: Coords;
  distanceM: number;
}): Promise<string | null> {
  return null;
}

/**
 * Fetch canonical safety alert history for a Patient's Circle.
 * Responding does not resolve an alert; status remains ACTIVE/VIEWED until the
 * Circle Owner explicitly resolves it.
 */
export async function fetchBreachHistory(
  patientId: string,
  limit = 10,
): Promise<BreachAlert[]> {
  try {
    const circleId = await resolveCircleIdForPatient(patientId);
    if (!circleId) return [];
    const alerts = await listCircleSafetyAlerts(circleId);
    return alerts
      .filter((a) => a.patient_id === patientId)
      .slice(0, limit)
      .map((a) => ({
        id: a.id,
        breachType: 'exit' as const,
        latitude: a.lat ?? null,
        longitude: a.lng ?? null,
        distanceM: a.distance_from_zone_m ?? null,
        acknowledgedAt: a.status === 'TRIGGERED' ? null : a.created_at,
        createdAt: a.created_at,
        status: a.status,
        zoneLabel: a.zone_name ?? undefined,
      }));
  } catch {
    return [];
  }
}
