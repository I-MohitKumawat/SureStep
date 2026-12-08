/**
 * SureStep — src/services/fcmTokenService.ts
 *
 * Authoritative Firebase Cloud Messaging client service.
 * Handles:
 *  - Persistent physical device installation ID (SecureStore + AsyncStorage fallback)
 *  - Native notification permissions (Android 13+ POST_NOTIFICATIONS & iOS)
 *  - Ordering Android channel setup before token registration
 *  - Token registration & refresh synchronization with backend ownership guards
 *  - Current-device unregistration on logout / account switch
 */
import messaging from '@react-native-firebase/messaging';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PermissionsAndroid, Platform } from 'react-native';
import { registerDeviceToken, unregisterDeviceToken } from './geofenceService';
import { bootstrapLocalNotifications } from './localAlarmService';

const INSTALLATION_ID_KEY = 'surestep_push_installation_id';
let cachedInstallationId: string | null = null;

function generateFallbackUuid(): string {
  try {
    if (typeof Crypto.randomUUID === 'function') {
      return Crypto.randomUUID();
    }
  } catch {}
  return `inst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Returns a persistent installation ID for the current app install so the backend
 * can isolate accounts on one physical device without deleting other logged-in devices.
 */
export async function getOrCreateInstallationId(): Promise<string> {
  if (cachedInstallationId) return cachedInstallationId;

  try {
    const secureVal = await SecureStore.getItemAsync(INSTALLATION_ID_KEY);
    if (secureVal && secureVal.trim()) {
      cachedInstallationId = secureVal.trim();
      return cachedInstallationId;
    }
  } catch {
    // Fallback to AsyncStorage if SecureStore is unavailable
  }

  try {
    const asyncVal = await AsyncStorage.getItem(INSTALLATION_ID_KEY);
    if (asyncVal && asyncVal.trim()) {
      cachedInstallationId = asyncVal.trim();
      void SecureStore.setItemAsync(INSTALLATION_ID_KEY, cachedInstallationId).catch(() => {});
      return cachedInstallationId;
    }
  } catch {}

  const created = generateFallbackUuid();
  cachedInstallationId = created;
  await Promise.allSettled([
    SecureStore.setItemAsync(INSTALLATION_ID_KEY, created),
    AsyncStorage.setItem(INSTALLATION_ID_KEY, created),
  ]);
  return created;
}

export interface NativePermissionResult {
  granted: boolean;
  canAskAgain: boolean;
  status: Notifications.PermissionStatus;
}

/**
 * Requests native OS notification permissions properly across Android 13+ (API 33+)
 * POST_NOTIFICATIONS, older Android, and iOS.
 */
export async function requestNativePushPermission(): Promise<NativePermissionResult> {
  if (Platform.OS === 'web') {
    return { granted: false, canAskAgain: false, status: 'denied' as Notifications.PermissionStatus };
  }

  if (Platform.OS === 'android') {
    const androidApi = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version || 0);
    if (androidApi >= 33 && PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS) {
      const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      if (res === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        return { granted: false, canAskAgain: false, status: 'denied' as Notifications.PermissionStatus };
      }
      if (res !== PermissionsAndroid.RESULTS.GRANTED) {
        return { granted: false, canAskAgain: true, status: 'denied' as Notifications.PermissionStatus };
      }
    }
    const expoPerm = await Notifications.requestPermissionsAsync();
    return {
      granted: expoPerm.status === 'granted',
      canAskAgain: expoPerm.canAskAgain ?? true,
      status: expoPerm.status,
    };
  }

  // iOS
  try {
    await messaging().requestPermission();
  } catch {}
  const expoPerm = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowBadge: true,
      allowSound: true,
    },
  });
  return {
    granted: expoPerm.status === 'granted',
    canAskAgain: expoPerm.canAskAgain ?? true,
    status: expoPerm.status,
  };
}

export async function checkNativePushPermission(): Promise<NativePermissionResult> {
  if (Platform.OS === 'web') {
    return { granted: false, canAskAgain: false, status: 'denied' as Notifications.PermissionStatus };
  }

  if (Platform.OS === 'android') {
    const androidApi = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version || 0);
    if (androidApi >= 33 && PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS) {
      const hasAndroidPerm = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      const expoPerm = await Notifications.getPermissionsAsync();
      return {
        granted: hasAndroidPerm && expoPerm.status === 'granted',
        canAskAgain: expoPerm.canAskAgain ?? true,
        status: hasAndroidPerm ? expoPerm.status : ('denied' as Notifications.PermissionStatus),
      };
    }
  }

  const expoPerm = await Notifications.getPermissionsAsync();
  return {
    granted: expoPerm.status === 'granted',
    canAskAgain: expoPerm.canAskAgain ?? true,
    status: expoPerm.status,
  };
}

export interface BootstrapFcmOptions {
  requestPermission?: boolean;
  shouldAbort?: () => boolean;
}

/**
 * Ensures Android channels exist BEFORE requesting permissions/fetching FCM token
 * and registering it with installation_id ownership on the SureStep backend.
 */
export async function bootstrapFcmToken(
  options: BootstrapFcmOptions = {},
): Promise<{ registered: boolean; token?: string; installationId?: string }> {
  try {
    if (options.shouldAbort?.()) return { registered: false };

    await bootstrapLocalNotifications();
    if (options.shouldAbort?.()) return { registered: false };

    const perm = options.requestPermission === false
      ? await checkNativePushPermission()
      : await requestNativePushPermission();

    if (!perm.granted) {
      console.log('[FCM] Notification permission not granted — skipping remote token registration');
      return { registered: false };
    }
    if (options.shouldAbort?.()) return { registered: false };

    const token = await messaging().getToken();
    if (!token) {
      console.warn('[FCM] No FCM token available');
      return { registered: false };
    }
    if (options.shouldAbort?.()) return { registered: false };

    const installationId = await getOrCreateInstallationId();
    if (options.shouldAbort?.()) return { registered: false };

    const deviceType = Platform.OS === 'ios' ? 'PHONE_IOS' : 'PHONE_ANDROID';
    await registerDeviceToken(token, deviceType, undefined, undefined, {
      installationId,
      transport: 'FCM',
    });
    console.log('[FCM] Token registered successfully');
    return { registered: true, token, installationId };
  } catch (err) {
    console.warn('[FCM] Failed to register device token:', err);
    return { registered: false };
  }
}

/**
 * Syncs an FCM onTokenRefresh event with the backend while respecting active auth epoch.
 */
export async function syncRefreshedFcmToken(
  token: string,
  shouldAbort?: () => boolean,
): Promise<boolean> {
  try {
    if (!token || shouldAbort?.()) return false;
    await bootstrapLocalNotifications();
    if (shouldAbort?.()) return false;

    const installationId = await getOrCreateInstallationId();
    if (shouldAbort?.()) return false;

    const deviceType = Platform.OS === 'ios' ? 'PHONE_IOS' : 'PHONE_ANDROID';
    await registerDeviceToken(token, deviceType, undefined, undefined, {
      installationId,
      transport: 'FCM',
    });
    return true;
  } catch (err) {
    console.warn('[FCM] Failed to sync refreshed token:', err);
    return false;
  }
}

/**
 * Unregisters only the current device/installation on explicit logout.
 * Never assumes server revocation succeeded if offline.
 */
export async function unregisterCurrentPushDevice(): Promise<{
  attempted: boolean;
  revokedOnServer: boolean;
}> {
  try {
    const [installationId, token] = await Promise.all([
      getOrCreateInstallationId().catch(() => undefined),
      messaging().getToken().catch(() => undefined),
    ]);
    if (!installationId && !token) {
      return { attempted: false, revokedOnServer: false };
    }
    await unregisterDeviceToken({
      installationId,
      deviceToken: token ?? undefined,
    });
    return { attempted: true, revokedOnServer: true };
  } catch (err) {
    console.warn('[FCM] Offline or failed to unregister current device token:', err);
    return { attempted: true, revokedOnServer: false };
  }
}
