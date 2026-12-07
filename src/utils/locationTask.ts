/**
 * SureStep — Authoritative Patient Location Tracking Lifecycle
 *
 * Consolidates foreground watcher, background TaskManager tracking,
 * immediate consent-change pings, permission/service diagnostics, and
 * single-launch availability warning state into one module.
 *
 * Implements the Adaptive Power & Frequency Algorithm from TDD §1.1:
 *   Stationary (<0.5 m/s): 5 min | Walking (0.5–3 m/s): 30 s
 *   Jogging (3–7 m/s): 15 s      | Vehicle (>=7 m/s): 10 s
 * Emergency overrides: 10 s moving / 30 s stationary.
 *
 * IMPORTANT: Background tasks require a native/dev-client build (not Expo Go).
 */

import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import {
  checkBreach,
  fetchPatientGeofences,
  getPersistedLocationSharingConsent,
  writeLocationPing,
  type Coords,
  type GeofenceZone,
} from './geofenceUtils';
import {
  getOfflineCacheSessionState,
  OFFLINE_CACHE_TTLS,
  readEncryptedUserCache,
  removeEncryptedUserCache,
  writeEncryptedUserCache,
} from './offlineCache';
import { getBatteryPercentage, getNetworkStatus } from './deviceTelemetry';

// ─── Constants ────────────────────────────────────────────────────────────────

export const LOCATION_TASK_NAME = 'surestep-bg-location';
export const LEGACY_BACKGROUND_LOCATION_TASK = 'SURESTEP_BACKGROUND_LOCATION';

const PATIENT_ID_KEY      = 'surestep_bg_patient_id';
const ZONES_CACHE_KEY     = 'surestep_bg_zones_cache';
const BREACH_STATE_KEY    = 'surestep_bg_breach_active';
const LAST_PING_KEY       = 'surestep_bg_last_ping_ts';
const EMERGENCY_STATE_KEY = 'surestep_bg_emergency_active';
const BG_ZONES_SCOPE      = 'bg_zones_cache';

const bgStateKey = (base: string, patientId: string) => `${base}:${patientId}`;

const ZONES_CACHE_TTL_MS  = 5 * 60 * 1000;

export type MissingLocationRequirement =
  | 'SERVICES_OFF'
  | 'FOREGROUND_DENIED'
  | 'BACKGROUND_DENIED';

export interface LocationAvailabilityStatus {
  sharingConsentEnabled: boolean | null;
  servicesEnabled: boolean;
  foregroundGranted: boolean;
  backgroundGranted: boolean | null;
  canAskForegroundAgain: boolean;
  canAskBackgroundAgain: boolean | null;
  readyForForeground: boolean;
  readyForBackground: boolean;
  missingRequirements: MissingLocationRequirement[];
}

export interface ImmediatePingResult {
  sent: boolean;
  reason?: 'CONSENT_DISABLED' | 'SERVICES_OFF' | 'PERMISSION_DENIED' | 'UNAVAILABLE';
}

export interface ReconcileTrackingOptions {
  patientId: string | null | undefined;
  sharingEnabled: boolean | null | undefined;
  requestPermissions?: boolean;
  sendImmediate?: boolean;
}

export interface ReconcileTrackingResult {
  trackingActive: boolean;
  foregroundWatching: boolean;
  backgroundTracking: boolean;
  immediatePingSent: boolean;
  availability: LocationAvailabilityStatus;
}

// ─── Singleton Runtime State ──────────────────────────────────────────────────

let foregroundSub: Location.LocationSubscription | null = null;
let foregroundPatientId: string | null = null;
let trackingEpoch = 0;
let lifecycleQueue: Promise<unknown> = Promise.resolve();
let launchAvailabilityWarningConsumed = false;

function enqueueLifecycle<T>(work: () => Promise<T>): Promise<T> {
  const next = lifecycleQueue.then(work, work);
  lifecycleQueue = next.catch(() => undefined);
  return next;
}

// ─── Adaptive interval (TDD §1.1) ────────────────────────────────────────────

function adaptiveIntervalMs(speedMs: number, inEmergency: boolean): number {
  if (inEmergency) {
    return speedMs >= 0.5 ? 10_000 : 30_000;
  }
  if (speedMs < 0.5)  return 5 * 60_000;
  if (speedMs < 3.0)  return 30_000;
  if (speedMs < 7.0)  return 15_000;
  return 10_000;
}

function normalizeFixSpeedKmh(speedMs: number | null | undefined): number | undefined {
  if (typeof speedMs !== 'number' || !Number.isFinite(speedMs) || speedMs < 0) {
    return undefined;
  }
  return speedMs * 3.6;
}

function normalizeFixHeading(heading: number | null | undefined): number | undefined {
  if (typeof heading !== 'number' || !Number.isFinite(heading) || heading < 0) {
    return undefined;
  }
  return heading;
}

// ─── Task Registration ────────────────────────────────────────────────────────

TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  if (error) {
    console.warn('[BG Location] task error:', error.message);
    return;
  }

  const { locations } = (data ?? {}) as { locations?: Location.LocationObject[] };
  if (!locations?.length) return;

  const loc = locations[locations.length - 1]!;
  const coords: Coords = {
    latitude:  loc.coords.latitude,
    longitude: loc.coords.longitude,
  };
  const accuracyM  = loc.coords.accuracy ?? undefined;
  const speedMs    = loc.coords.speed ?? 0;
  const speedKmh   = normalizeFixSpeedKmh(loc.coords.speed);
  const heading    = normalizeFixHeading(loc.coords.heading);

  try {
    const patientId = await AsyncStorage.getItem(PATIENT_ID_KEY);
    if (!patientId) return;
    const session = getOfflineCacheSessionState();
    if (session.fenced && session.activeUserId !== patientId) {
      await stopBackgroundTaskOnly();
      return;
    }
    if (!(await getPersistedLocationSharingConsent(patientId))) {
      await stopBackgroundTaskOnly();
      return;
    }

    const inEmergency =
      (await AsyncStorage.getItem(bgStateKey(EMERGENCY_STATE_KEY, patientId))) === 'true';
    const minIntervalMs = adaptiveIntervalMs(speedMs >= 0 ? speedMs : 0, inEmergency);

    const lastPingStr = await AsyncStorage.getItem(bgStateKey(LAST_PING_KEY, patientId));
    const lastPingTs  = lastPingStr ? parseInt(lastPingStr, 10) : 0;
    const now         = Date.now();
    if (now - lastPingTs < minIntervalMs) return;
    await AsyncStorage.setItem(bgStateKey(LAST_PING_KEY, patientId), String(now));

    const [batteryPct, networkStatus] = await Promise.all([
      getBatteryPercentage(),
      getNetworkStatus(),
    ]);

    await writeLocationPing({
      patientId,
      coords,
      accuracyM,
      speedKmh,
      heading,
      batteryPct,
      networkStatus,
      recordedAt: loc.timestamp,
      source: 'background',
    });

    // Load encrypted per-patient zones cache (refresh every 5 min)
    let zones: GeofenceZone[] = [];
    const encryptedCache = await readEncryptedUserCache<{ ts: number; zones: GeofenceZone[] }>(
      patientId,
      BG_ZONES_SCOPE,
      { now },
    );
    if (encryptedCache?.value && now - encryptedCache.value.ts < ZONES_CACHE_TTL_MS) {
      zones = encryptedCache.value.zones;
    }
    if (zones.length === 0) {
      zones = await fetchPatientGeofences(patientId);
      await writeEncryptedUserCache(
        patientId,
        BG_ZONES_SCOPE,
        { ts: now, zones },
        OFFLINE_CACHE_TTLS.ROUTINES_MS,
        now,
      ).catch(() => undefined);
    }

    // Low Confidence (>= 50m) pings are recorded but do NOT trigger breach mode flips
    const isLowConfidence = accuracyM !== undefined && accuracyM >= 50;
    if (!isLowConfidence) {
      const breachStatus = checkBreach(coords, zones);
      const wasInBreach =
        (await AsyncStorage.getItem(bgStateKey(BREACH_STATE_KEY, patientId))) === 'true';

      if (breachStatus.status === 'breach' && !wasInBreach) {
        await AsyncStorage.setItem(bgStateKey(BREACH_STATE_KEY, patientId), 'true');
        void updateBackgroundTrackingMode(patientId, true);
      } else if (breachStatus.status === 'safe' && wasInBreach) {
        await AsyncStorage.setItem(bgStateKey(BREACH_STATE_KEY, patientId), 'false');
        void updateBackgroundTrackingMode(patientId, false);
      }
    }
  } catch (err) {
    console.warn('[BG Location] processing error:', err);
  }
});

// ─── Permission & Availability Inspection ─────────────────────────────────────

export async function getLocationAvailabilityStatus(
  sharingConsentEnabled: boolean | null,
): Promise<LocationAvailabilityStatus> {
  const [servicesEnabled, fg, bg] = await Promise.all([
    Location.hasServicesEnabledAsync().catch(() => false),
    Location.getForegroundPermissionsAsync().catch(() => ({ granted: false, canAskAgain: true })),
    Platform.OS === 'web'
      ? Promise.resolve(null)
      : Location.getBackgroundPermissionsAsync().catch(() => null),
  ]);

  const foregroundGranted = Boolean(fg?.granted);
  const backgroundGranted = Platform.OS === 'web' ? null : bg ? Boolean(bg.granted) : false;

  const missingRequirements: MissingLocationRequirement[] = [];
  if (!servicesEnabled) {
    missingRequirements.push('SERVICES_OFF');
  }
  if (!foregroundGranted) {
    missingRequirements.push('FOREGROUND_DENIED');
  }
  if (Platform.OS !== 'web' && backgroundGranted === false) {
    missingRequirements.push('BACKGROUND_DENIED');
  }

  return {
    sharingConsentEnabled,
    servicesEnabled,
    foregroundGranted,
    backgroundGranted,
    canAskForegroundAgain: Boolean(fg?.canAskAgain),
    canAskBackgroundAgain: bg && typeof bg.canAskAgain === 'boolean' ? bg.canAskAgain : null,
    readyForForeground: Boolean(sharingConsentEnabled === true && servicesEnabled && foregroundGranted),
    readyForBackground: Boolean(
      sharingConsentEnabled === true &&
        servicesEnabled &&
        foregroundGranted &&
        (Platform.OS === 'web' || backgroundGranted === true),
    ),
    missingRequirements,
  };
}

export async function requestAuthoritativeLocationPermissions(): Promise<{
  foregroundGranted: boolean;
  backgroundGranted: boolean;
}> {
  const { status: fgStatus } = await Location.requestForegroundPermissionsAsync();
  if (fgStatus !== 'granted') {
    return { foregroundGranted: false, backgroundGranted: false };
  }
  if (Platform.OS === 'web') {
    return { foregroundGranted: true, backgroundGranted: false };
  }
  const { status: bgStatus } = await Location.requestBackgroundPermissionsAsync().catch(() => ({
    status: 'denied' as const,
  }));
  return {
    foregroundGranted: true,
    backgroundGranted: bgStatus === 'granted',
  };
}

// ─── Cold-Launch Warning Session Guard ────────────────────────────────────────

export function isLaunchLocationWarningConsumed(): boolean {
  return launchAvailabilityWarningConsumed;
}

export function markLaunchLocationWarningConsumed(): void {
  launchAvailabilityWarningConsumed = true;
}

/**
 * Checks whether the one-time-per-cold-launch location availability warning
 * should be shown. Once triggered for a cold app launch (or explicitly
 * dismissed), returns null on all subsequent checks during that launch.
 */
export async function checkLaunchLocationAvailabilityWarning(
  sharingEnabled: boolean | null | undefined,
): Promise<LocationAvailabilityStatus | null> {
  if (sharingEnabled !== true || launchAvailabilityWarningConsumed) {
    return null;
  }
  const availability = await getLocationAvailabilityStatus(true);
  if (availability.missingRequirements.length === 0) {
    return null;
  }
  launchAvailabilityWarningConsumed = true;
  return availability;
}

// ─── Internal Helpers ─────────────────────────────────────────────────────────

async function stopLegacyBackgroundTask(): Promise<void> {
  try {
    const legacyStarted = await Location.hasStartedLocationUpdatesAsync(
      LEGACY_BACKGROUND_LOCATION_TASK,
    ).catch(() => false);
    if (legacyStarted) {
      await Location.stopLocationUpdatesAsync(LEGACY_BACKGROUND_LOCATION_TASK).catch(() => undefined);
    }
    const legacyRegistered = await TaskManager.isTaskRegisteredAsync(
      LEGACY_BACKGROUND_LOCATION_TASK,
    ).catch(() => false);
    if (legacyRegistered) {
      await TaskManager.unregisterTaskAsync(LEGACY_BACKGROUND_LOCATION_TASK).catch(() => undefined);
    }
  } catch {
    // Non-fatal cleanup
  }
}

async function stopBackgroundTaskOnly(): Promise<void> {
  try {
    const activePatientId = await AsyncStorage.getItem(PATIENT_ID_KEY).catch(() => null);
    const isRunning = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME)
      .catch(() => false);
    if (isRunning) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME).catch(() => undefined);
    }
    await stopLegacyBackgroundTask();
    const keysToRemove = [
      PATIENT_ID_KEY,
      ZONES_CACHE_KEY,
      BREACH_STATE_KEY,
      LAST_PING_KEY,
      EMERGENCY_STATE_KEY,
    ];
    if (activePatientId) {
      keysToRemove.push(
        bgStateKey(BREACH_STATE_KEY, activePatientId),
        bgStateKey(LAST_PING_KEY, activePatientId),
        bgStateKey(EMERGENCY_STATE_KEY, activePatientId),
      );
      await removeEncryptedUserCache(activePatientId, BG_ZONES_SCOPE).catch(() => undefined);
    }
    await AsyncStorage.multiRemove(keysToRemove);
  } catch (err) {
    console.warn('[BG Location] stopBackgroundTaskOnly error:', err);
  }
}

function stopForegroundWatcherOnly(): void {
  if (foregroundSub) {
    try {
      foregroundSub.remove();
    } catch {
      // Ignore already-removed subscription
    }
    foregroundSub = null;
  }
  foregroundPatientId = null;
}

async function ensureBackgroundTaskStarted(
  patientId: string,
  inEmergency: boolean,
  forceRestart = false,
): Promise<boolean> {
  await stopLegacyBackgroundTask();
  await AsyncStorage.setItem(PATIENT_ID_KEY, patientId);
  await AsyncStorage.setItem(
    bgStateKey(EMERGENCY_STATE_KEY, patientId),
    inEmergency ? 'true' : 'false',
  );

  const isRunning = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME).catch(() => false);
  if (isRunning && !forceRestart) {
    return true;
  }
  if (isRunning && forceRestart) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME).catch(() => undefined);
  }

  if (inEmergency) {
    await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
      accuracy:                         Location.Accuracy.BestForNavigation,
      timeInterval:                     10_000,
      distanceInterval:                 2,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'SureStep [Emergency Mode]',
        notificationBody:  'High frequency patient tracking active.',
        notificationColor: '#EF4444',
      },
      pausesUpdatesAutomatically: false,
    });
  } else {
    await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
      accuracy:                         Location.Accuracy.Balanced,
      timeInterval:                     30_000,
      distanceInterval:                 10,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'SureStep',
        notificationBody:  'Monitoring patient safety location',
        notificationColor: '#0E7A67',
      },
      pausesUpdatesAutomatically: false,
    });
  }
  return true;
}

async function ensureForegroundWatcherStarted(
  patientId: string,
  epoch: number,
): Promise<boolean> {
  if (foregroundSub && foregroundPatientId === patientId) {
    return true;
  }
  stopForegroundWatcherOnly();

  foregroundPatientId = patientId;
  const sub = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.Balanced, timeInterval: 30_000, distanceInterval: 10 },
    async (loc) => {
      if (epoch !== trackingEpoch || foregroundPatientId !== patientId) {
        return;
      }
      if (!(await getPersistedLocationSharingConsent(patientId))) {
        return;
      }
      try {
        const [batteryPct, networkStatus] = await Promise.all([
          getBatteryPercentage(),
          getNetworkStatus(),
        ]);
        if (epoch !== trackingEpoch || foregroundPatientId !== patientId) {
          return;
        }
        await writeLocationPing({
          patientId,
          coords: {
            latitude:  loc.coords.latitude,
            longitude: loc.coords.longitude,
          },
          accuracyM: loc.coords.accuracy ?? undefined,
          speedKmh: normalizeFixSpeedKmh(loc.coords.speed),
          heading: normalizeFixHeading(loc.coords.heading),
          batteryPct,
          networkStatus,
          recordedAt: loc.timestamp,
          source: 'foreground',
        });
      } catch {
        // Silent foreground telemetry error (writeLocationPing queues offline)
      }
    },
  );

  if (epoch !== trackingEpoch || foregroundPatientId !== patientId) {
    sub.remove();
    return false;
  }
  foregroundSub = sub;
  return true;
}

// ─── Public Authoritative Lifecycle API ───────────────────────────────────────

/**
 * Send an immediate single location update when sharing consent is enabled
 * and device services + foreground permissions allow. Never enables consent.
 */
export async function sendImmediateLocationPing(
  patientId: string,
  source: 'foreground' | 'background' = 'foreground',
): Promise<ImmediatePingResult> {
  if (!patientId || !(await getPersistedLocationSharingConsent(patientId))) {
    return { sent: false, reason: 'CONSENT_DISABLED' };
  }

  const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => false);
  if (!servicesEnabled) {
    return { sent: false, reason: 'SERVICES_OFF' };
  }

  const fg = await Location.getForegroundPermissionsAsync().catch(() => ({ granted: false }));
  if (!fg.granted) {
    return { sent: false, reason: 'PERMISSION_DENIED' };
  }

  let loc: Location.LocationObject | null = null;
  try {
    loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  } catch {
    loc = await Location.getLastKnownPositionAsync({ maxAge: 120_000 }).catch(() => null);
  }
  if (!loc) {
    return { sent: false, reason: 'UNAVAILABLE' };
  }

  if (!(await getPersistedLocationSharingConsent(patientId))) {
    return { sent: false, reason: 'CONSENT_DISABLED' };
  }

  const [batteryPct, networkStatus] = await Promise.all([
    getBatteryPercentage(),
    getNetworkStatus(),
  ]);

  await writeLocationPing({
    patientId,
    coords: {
      latitude:  loc.coords.latitude,
      longitude: loc.coords.longitude,
    },
    accuracyM: loc.coords.accuracy ?? undefined,
    speedKmh: normalizeFixSpeedKmh(loc.coords.speed),
    heading: normalizeFixHeading(loc.coords.heading),
    batteryPct,
    networkStatus,
    recordedAt: loc.timestamp,
    source,
  });

  return { sent: true };
}

/**
 * Reconcile foreground and background patient location tracking against
 * authoritative consent, device services, and OS permissions.
 */
export async function reconcilePatientLocationTracking(
  options: ReconcileTrackingOptions,
): Promise<ReconcileTrackingResult> {
  return enqueueLifecycle(async () => {
    const epoch = ++trackingEpoch;
    const { patientId, sharingEnabled, requestPermissions = false, sendImmediate = false } = options;

    if (!patientId || sharingEnabled !== true) {
      stopForegroundWatcherOnly();
      await stopBackgroundTaskOnly();
      const availability = await getLocationAvailabilityStatus(
        typeof sharingEnabled === 'boolean' ? sharingEnabled : false,
      );
      return {
        trackingActive: false,
        foregroundWatching: false,
        backgroundTracking: false,
        immediatePingSent: false,
        availability,
      };
    }

    if (!(await getPersistedLocationSharingConsent(patientId))) {
      stopForegroundWatcherOnly();
      await stopBackgroundTaskOnly();
      const availability = await getLocationAvailabilityStatus(true);
      return {
        trackingActive: false,
        foregroundWatching: false,
        backgroundTracking: false,
        immediatePingSent: false,
        availability,
      };
    }

    if (requestPermissions) {
      await requestAuthoritativeLocationPermissions().catch(() => undefined);
    }

    const availability = await getLocationAvailabilityStatus(true);
    if (!availability.servicesEnabled || !availability.foregroundGranted) {
      stopForegroundWatcherOnly();
      await stopBackgroundTaskOnly();
      return {
        trackingActive: false,
        foregroundWatching: false,
        backgroundTracking: false,
        immediatePingSent: false,
        availability,
      };
    }

    let immediatePingSent = false;
    if (sendImmediate) {
      const pingResult = await sendImmediateLocationPing(patientId, 'foreground').catch(() => ({
        sent: false as const,
      }));
      immediatePingSent = pingResult.sent;
    }

    if (epoch !== trackingEpoch) {
      return {
        trackingActive: false,
        foregroundWatching: false,
        backgroundTracking: false,
        immediatePingSent,
        availability,
      };
    }

    const foregroundWatching = await ensureForegroundWatcherStarted(patientId, epoch).catch(() => false);
    const inEmergency =
      (await AsyncStorage.getItem(bgStateKey(EMERGENCY_STATE_KEY, patientId))) === 'true';
    const backgroundTracking =
      Platform.OS === 'web'
        ? false
        : await ensureBackgroundTaskStarted(patientId, inEmergency, false).catch(() => false);

    return {
      trackingActive: foregroundWatching || backgroundTracking,
      foregroundWatching,
      backgroundTracking,
      immediatePingSent,
      availability,
    };
  });
}

export async function updateBackgroundTrackingMode(patientId: string, inEmergency: boolean): Promise<boolean> {
  return enqueueLifecycle(async () => {
    try {
      if (!patientId || !(await getPersistedLocationSharingConsent(patientId))) {
        stopForegroundWatcherOnly();
        await stopBackgroundTaskOnly();
        return false;
      }
      const availability = await getLocationAvailabilityStatus(true);
      if (!availability.servicesEnabled || !availability.foregroundGranted) {
        return false;
      }
      return await ensureBackgroundTaskStarted(patientId, inEmergency, true);
    } catch (err) {
      console.warn('[BG Location] Failed to update background tracking mode:', err);
      return false;
    }
  });
}

export async function startBackgroundTracking(patientId: string): Promise<boolean> {
  const result = await reconcilePatientLocationTracking({
    patientId,
    sharingEnabled: true,
    requestPermissions: false,
    sendImmediate: false,
  });
  return result.backgroundTracking || result.foregroundWatching;
}

export async function stopBackgroundTracking(): Promise<void> {
  await enqueueLifecycle(async () => {
    trackingEpoch += 1;
    stopForegroundWatcherOnly();
    await stopBackgroundTaskOnly();
  });
}

export async function stopAllPatientLocationTracking(): Promise<void> {
  await stopBackgroundTracking();
}

export async function primeZonesCache(patientId: string): Promise<void> {
  const zones = await fetchPatientGeofences(patientId);
  await writeEncryptedUserCache(
    patientId,
    BG_ZONES_SCOPE,
    { ts: Date.now(), zones },
    OFFLINE_CACHE_TTLS.ROUTINES_MS,
  ).catch(() => undefined);
}
