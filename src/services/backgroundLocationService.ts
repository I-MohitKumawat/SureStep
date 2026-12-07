/**
 * SureStep — src/services/backgroundLocationService.ts
 *
 * Compatibility facade delegating to the single authoritative location tracking
 * lifecycle in `src/utils/locationTask.ts` (`surestep-bg-location`).
 * Legacy task `SURESTEP_BACKGROUND_LOCATION` is retired and stopped on use so
 * two background tasks never run concurrently.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getPersistedLocationSharingConsent } from '../utils/geofenceUtils';
import {
  LEGACY_BACKGROUND_LOCATION_TASK,
  reconcilePatientLocationTracking,
  requestAuthoritativeLocationPermissions,
  stopAllPatientLocationTracking,
} from '../utils/locationTask';

export const BACKGROUND_LOCATION_TASK = LEGACY_BACKGROUND_LOCATION_TASK;

export async function requestBackgroundLocationPermission(): Promise<boolean> {
  const result = await requestAuthoritativeLocationPermissions();
  return result.backgroundGranted;
}

export async function startBackgroundLocationUpdates(patientId?: string | null): Promise<void> {
  const resolvedPatientId =
    patientId || (await AsyncStorage.getItem('@surestep:active_location_user_id').catch(() => null));
  if (!resolvedPatientId || !(await getPersistedLocationSharingConsent(resolvedPatientId))) {
    await stopAllPatientLocationTracking();
    return;
  }
  await reconcilePatientLocationTracking({
    patientId: resolvedPatientId,
    sharingEnabled: true,
    requestPermissions: false,
    sendImmediate: false,
  });
}

export async function stopBackgroundLocationUpdates(): Promise<void> {
  await stopAllPatientLocationTracking();
}
