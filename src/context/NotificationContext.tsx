/**
 * SureStep — src/context/NotificationContext.tsx
 *
 * Account-scoped notification provider mounted at AppShell level.
 * Uses direct Firebase Cloud Messaging for remote delivery, `expo-notifications`
 * + Android PermissionsAndroid for OS permissions, channel setup, foreground native
 * presentation, and unified tap handling across foreground, background, and cold start.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Alert, Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import messaging, {
  type FirebaseMessagingTypes,
} from '@react-native-firebase/messaging';
import { useAuth } from './AuthContext';
import type { NotificationBannerType } from '../components/shared/NotificationBanner';
import { getSocket } from '../services/socketClient';
import i18n from '../i18n';
import {
  bootstrapLocalNotifications,
  presentForegroundLocalNotification,
  type SureStepChannelId,
} from '../services/localAlarmService';
import {
  bootstrapFcmToken,
  checkNativePushPermission,
  getOrCreateInstallationId,
  requestNativePushPermission,
  syncRefreshedFcmToken,
} from '../services/fcmTokenService';
import {
  acknowledgeNotificationReceipt,
  fetchNotificationById,
  fetchUnreadNotificationCount,
  resolveNotificationText,
} from '../services/notificationService';

const VALID_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BannerState {
  visible: boolean;
  notificationId?: string;
  title: string;
  body: string;
  type: NotificationBannerType;
  contentAccessAllowed: boolean;
  onPress?: () => void;
}

type NotificationContextValue = {
  fcmToken: string | null;
  unreadCount: number;
  banner: BannerState;
  dismissBanner: () => void;
  refreshUnreadCount: () => Promise<void>;
  incrementUnread: () => void;
  resetUnread: () => void;
  navigationRef: React.RefObject<any>;
  checkNotificationPermissions: () => Promise<Notifications.PermissionStatus>;
  requestNotificationPermissions: () => Promise<boolean>;
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

function inferBannerType(notificationType?: string | null): NotificationBannerType {
  if (!notificationType) return 'GENERAL';
  const t = notificationType.toUpperCase();
  if (t.includes('SOS')) return 'SOS';
  if (t.includes('GEOFENCE') || t.includes('ZONE') || t.includes('BREACH') || t.includes('NO_SIGNAL') || t.includes('BATTERY')) {
    return 'GEOFENCE';
  }
  if (t.includes('ROUTINE') || t.includes('MEDICATION') || t.includes('TASK')) return 'ROUTINE';
  if (t.includes('REMINDER')) return 'REMINDER';
  if (
    t.includes('RELATIONSHIP') ||
    t.includes('REQUEST') ||
    t.includes('JOIN') ||
    t.includes('CIRCLE') ||
    t.includes('PERMISSION') ||
    t.includes('ASSIGNMENT') ||
    t.includes('CAPABILITY') ||
    t.includes('MEMORY')
  ) {
    return 'RELATIONSHIP';
  }
  return 'GENERAL';
}

function inferChannelId(notificationType?: string | null, rawChannel?: unknown): SureStepChannelId {
  if (rawChannel === 'alerts' || rawChannel === 'routines' || rawChannel === 'care_circle' || rawChannel === 'default') {
    return rawChannel;
  }
  const t = String(notificationType || '').toUpperCase();
  if (t.includes('SOS') || t.includes('GEOFENCE') || t.includes('ZONE') || t.includes('BREACH') || t.includes('NO_SIGNAL') || t.includes('BATTERY')) {
    return 'alerts';
  }
  if (t.includes('ROUTINE') || t.includes('MEDICATION') || t.includes('TASK')) {
    return 'routines';
  }
  if (
    t.includes('CARE_CIRCLE') ||
    t.includes('CARE_REQUEST') ||
    t.includes('INVITATION') ||
    t.includes('PERMISSION') ||
    t.includes('RELATIONSHIP') ||
    t.includes('ASSIGNMENT') ||
    t.includes('CAPABILITY') ||
    t.includes('MEMORY')
  ) {
    return 'care_circle';
  }
  return 'default';
}

function isUuid(v: unknown): v is string {
  return typeof v === 'string' && VALID_UUID_RE.test(v);
}

const EMPTY_BANNER: BannerState = {
  visible: false,
  title: '',
  body: '',
  type: 'GENERAL',
  contentAccessAllowed: false,
};

export const NotificationProvider = ({ children }: { children: ReactNode }) => {
  const { user, status } = useAuth();
  const userId = status === 'authenticated' ? user?.id ?? null : null;
  const role = user?.role ?? null;

  const [fcmToken, setFcmToken] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [banner, setBanner] = useState<BannerState>(EMPTY_BANNER);

  const navigationRef = useRef<any>(null);
  const activeAccountRef = useRef<string | null>(userId);
  const activeRoleRef = useRef<string | null>(role);
  const sessionEpochRef = useRef(0);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const osNotifiedIdsRef = useRef<Set<string>>(new Set());
  const ackedReceivedIdsRef = useRef<Set<string>>(new Set());
  const handledTapIdsRef = useRef<Set<string>>(new Set());
  const pendingNavTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  activeAccountRef.current = userId;
  activeRoleRef.current = role;

  const clearPendingNavTimers = useCallback(() => {
    for (const timer of pendingNavTimersRef.current) {
      clearTimeout(timer);
    }
    pendingNavTimersRef.current.clear();
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    const uid = activeAccountRef.current;
    if (!uid) {
      setUnreadCount(0);
      return;
    }
    try {
      const count = await fetchUnreadNotificationCount();
      if (activeAccountRef.current === uid) {
        setUnreadCount(count);
      }
    } catch {
      // Keep previous authoritative count on transient network error
    }
  }, []);

  // Reset per-account state cleanly on account switch or logout
  useEffect(() => {
    sessionEpochRef.current += 1;
    clearPendingNavTimers();
    seenNotificationIdsRef.current.clear();
    osNotifiedIdsRef.current.clear();
    ackedReceivedIdsRef.current.clear();
    handledTapIdsRef.current.clear();
    setBanner(EMPTY_BANNER);
    setUnreadCount(0);
    if (userId) {
      void refreshUnreadCount();
    }
    return () => {
      clearPendingNavTimers();
    };
  }, [userId, clearPendingNavTimers, refreshUnreadCount]);

  const dismissBanner = useCallback(() => {
    setBanner((prev) => ({ ...prev, visible: false }));
  }, []);

  const addBounded = (set: Set<string>, id: string): boolean => {
    if (set.has(id)) return true;
    if (set.size >= 150) {
      const oldest = set.values().next().value;
      if (oldest) set.delete(oldest);
    }
    set.add(id);
    return false;
  };

  const navigateSafely = useCallback((opts: {
    notificationType?: string | null;
    contentAccessAllowed: boolean;
    routeHint?: string | null;
    alertId?: unknown;
    circleId?: unknown;
    patientId?: unknown;
    memoryId?: unknown;
    requestId?: unknown;
  }) => {
    const uid = activeAccountRef.current;
    const currentRole = activeRoleRef.current;
    const epoch = sessionEpochRef.current;
    if (!uid || !currentRole) return;

    const attempt = (retriesLeft: number) => {
      if (sessionEpochRef.current !== epoch || activeAccountRef.current !== uid) return;
      const ref = navigationRef.current;
      if (!ref?.isReady?.()) {
        if (retriesLeft <= 0) return;
        const timer = setTimeout(() => {
          pendingNavTimersRef.current.delete(timer);
          attempt(retriesLeft - 1);
        }, 250);
        pendingNavTimersRef.current.add(timer);
        return;
      }

      if (!opts.contentAccessAllowed) {
        ref.navigate('NotificationHistoryScreen');
        return;
      }

      const t = (opts.notificationType ?? '').toUpperCase();
      const hint = String(opts.routeHint || '').toLowerCase();
      const isUrgent =
        hint === 'alert_detail' ||
        hint === 'alerts_feed' ||
        t.includes('SOS') ||
        t.includes('GEOFENCE') ||
        t.includes('ZONE') ||
        t.includes('BREACH') ||
        t.includes('NO_SIGNAL') ||
        t.includes('BATTERY');
      const isRoutine = hint === 'routine' || t.includes('ROUTINE') || t.includes('MEDICATION') || t.includes('TASK');
      const isMemory = hint === 'memory' || t.includes('MEMORY');
      const isCareRequest = hint === 'care_requests' || t.includes('CARE_REQUEST');
      const isCareCircle =
        hint === 'care_circle' ||
        t.includes('CARE_CIRCLE') ||
        t.includes('INVITATION') ||
        t.includes('PERMISSION') ||
        t.includes('RELATIONSHIP') ||
        t.includes('ASSIGNMENT') ||
        t.includes('CAPABILITY') ||
        t.includes('AGREEMENT');

      try {
        if (isCareRequest) {
          if (isUuid(opts.requestId)) {
            ref.navigate('CareRequestDetailScreen', { requestId: opts.requestId });
          } else {
            ref.navigate('CareRequestsListScreen');
          }
          return;
        }

        if (currentRole === 'PATIENT') {
          if (isUrgent) {
            ref.navigate('PatientHomeScreen');
            return;
          }
          if (isRoutine) {
            ref.navigate('PatientRoutinesScreen', isUuid(opts.patientId) ? { patientId: opts.patientId } : undefined);
            return;
          }
          if (isMemory) {
            if (isUuid(opts.memoryId) && isUuid(opts.patientId)) {
              ref.navigate('PatientMemoryViewerScreen', { memoryId: opts.memoryId, patientId: opts.patientId });
            } else {
              ref.navigate('PatientMemoriesScreen');
            }
            return;
          }
          if (isCareCircle) {
            if (t.includes('AGREEMENT') || t.includes('CAPABILITY')) {
              ref.navigate('PatientConnectFamilyScreen');
            } else {
              ref.navigate('PatientCareScreen');
            }
            return;
          }
          ref.navigate('NotificationHistoryScreen');
          return;
        }

        if (currentRole === 'FAMILY') {
          if (isUrgent) {
            if (isUuid(opts.alertId) && isUuid(opts.circleId) && isUuid(opts.patientId)) {
              ref.navigate('AlertDetailScreen', {
                alertId: opts.alertId,
                circleId: opts.circleId,
                patientId: opts.patientId,
              });
            } else {
              ref.navigate('FamilyAlertsScreen');
            }
            return;
          }
          if (isRoutine && isUuid(opts.patientId)) {
            ref.navigate('PatientRoutinesScreen', { patientId: opts.patientId });
            return;
          }
          if (isMemory) {
            if (isUuid(opts.memoryId) && isUuid(opts.patientId)) {
              ref.navigate('PatientMemoryViewerScreen', { memoryId: opts.memoryId, patientId: opts.patientId });
              return;
            }
            if (isUuid(opts.patientId)) {
              ref.navigate('PatientMemoriesScreen', { patientId: opts.patientId });
              return;
            }
          }
          if (isCareCircle) {
            if (isUuid(opts.circleId)) {
              ref.navigate('CareCircleManageScreen', { circleId: opts.circleId });
            } else {
              ref.navigate('FamilyHomeScreen');
            }
            return;
          }
          ref.navigate('NotificationHistoryScreen');
          return;
        }

        if (currentRole === 'CAREGIVER') {
          if (isUrgent) {
            ref.navigate('CaregiverAlertFeedScreen');
            return;
          }
          if (isRoutine && isUuid(opts.patientId)) {
            ref.navigate('CaregiverPatientRoutinesScreen', { patientId: opts.patientId });
            return;
          }
          if (isMemory && isUuid(opts.patientId)) {
            ref.navigate('CaregiverPatientDetailScreen', { patientId: opts.patientId });
            return;
          }
          if (isCareCircle && isUuid(opts.circleId)) {
            if (t.includes('JOIN_REQUEST') && !t.includes('REVIEWED')) {
              ref.navigate('CareCircleManageScreen', { circleId: opts.circleId });
            } else {
              ref.navigate('CaregiverCareCircleScreen', { circleId: opts.circleId });
            }
            return;
          }
          ref.navigate('NotificationHistoryScreen');
          return;
        }

        ref.navigate('NotificationHistoryScreen');
      } catch (err) {
        console.warn('[NotificationContext] Safe navigation failed:', err);
      }
    };

    attempt(14);
  }, []);

  const sendReceiptAck = useCallback(async (notificationId: string, ackType: 'RECEIVED' | 'OPENED') => {
    if (!isUuid(notificationId)) return;
    if (ackType === 'RECEIVED' && addBounded(ackedReceivedIdsRef.current, notificationId)) {
      return;
    }
    try {
      const instId = await getOrCreateInstallationId().catch(() => undefined);
      const res = await acknowledgeNotificationReceipt(notificationId, ackType, instId);
      if (typeof res.unread_count === 'number') {
        setUnreadCount(res.unread_count);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  /**
   * Revalidate notification access with the backend before showing protected banner details
   * or routing to protected screens. Deduplicates across FCM and Socket.IO.
   */
  const handleIncomingNotification = useCallback(async (raw: {
    notificationId?: string | null;
    recipientUserId?: string | null;
    notificationType?: string | null;
  }) => {
    const uid = activeAccountRef.current;
    const epoch = sessionEpochRef.current;
    if (!uid) return;
    if (raw.recipientUserId && raw.recipientUserId !== uid) return;

    const nid = typeof raw.notificationId === 'string' && isUuid(raw.notificationId)
      ? raw.notificationId
      : null;

    if (nid && addBounded(seenNotificationIdsRef.current, nid)) {
      return;
    }

    void refreshUnreadCount();

    if (!nid) {
      setBanner({
        visible: true,
        title: String(i18n.t('notifications:push.defaultTitle')),
        body: String(i18n.t('notifications:push.defaultBody')),
        type: 'GENERAL',
        contentAccessAllowed: false,
        onPress: undefined,
      });
      return;
    }

    try {
      const serverNotif = await fetchNotificationById(nid);
      if (sessionEpochRef.current !== epoch || activeAccountRef.current !== uid) return;

      const allowed = serverNotif.content_access_allowed === true;
      const type = allowed ? inferBannerType(serverNotif.notification_type) : 'GENERAL';
      const data = serverNotif.payload ?? {};
      const localized = resolveNotificationText(serverNotif, (k, p) => i18n.t(k as any, p as any));

      setBanner({
        visible: true,
        notificationId: serverNotif.id,
        title: allowed ? localized.title : String(i18n.t('notifications:push.defaultTitle')),
        body: allowed ? localized.body : String(i18n.t('notifications:push.defaultBody')),
        type,
        contentAccessAllowed: allowed,
        onPress: () => {
          void sendReceiptAck(serverNotif.id, 'OPENED');
          navigateSafely({
            notificationType: serverNotif.notification_type,
            contentAccessAllowed: allowed,
            routeHint: data.route_hint ?? data.routeHint ?? null,
            alertId: serverNotif.alert_id ?? data.alert_id ?? data.alertId,
            circleId: data.circle_id ?? data.circleId,
            patientId: data.patient_id ?? data.patientId,
            memoryId: data.memory_id ?? data.memoryId,
            requestId: data.request_id ?? data.requestId,
          });
        },
      });
    } catch {
      if (sessionEpochRef.current !== epoch || activeAccountRef.current !== uid) return;
      setBanner({
        visible: true,
        notificationId: nid,
        title: String(i18n.t('notifications:push.defaultTitle')),
        body: String(i18n.t('notifications:push.defaultBody')),
        type: 'GENERAL',
        contentAccessAllowed: false,
        onPress: () => navigateSafely({ notificationType: null, contentAccessAllowed: false }),
      });
    }
  }, [navigateSafely, refreshUnreadCount, sendReceiptAck]);

  // Ensure Android channels and notification presentation are configured at startup
  useEffect(() => {
    void bootstrapLocalNotifications().catch((err) => {
      console.warn('[NotificationContext] Local notification bootstrap failed:', err);
    });
  }, []);

  // Keep FCM token state & sync token refresh to backend whenever authenticated
  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        await bootstrapLocalNotifications();
        const token = await messaging().getToken();
        if (mounted && token) setFcmToken(token);
      } catch (err) {
        console.warn('[NotificationContext] Could not get FCM token:', err);
      }
    })();

    const unsubRefresh = messaging().onTokenRefresh((token) => {
      setFcmToken(token);
      const uid = activeAccountRef.current;
      const epoch = sessionEpochRef.current;
      if (uid) {
        void syncRefreshedFcmToken(
          token,
          () => sessionEpochRef.current !== epoch || activeAccountRef.current !== uid,
        );
      }
    });

    return () => {
      mounted = false;
      unsubRefresh();
    };
  }, []);

  // Foreground FCM messages -> ignore silent LOCATION_REQUEST, ACK receipt, present once & revalidate
  useEffect(() => {
    const unsubForeground = messaging().onMessage(
      async (remoteMessage: FirebaseMessagingTypes.RemoteMessage) => {
        const data = (remoteMessage.data || {}) as Record<string, any>;
        if (data.type === 'LOCATION_REQUEST') {
          return;
        }

        const uid = activeAccountRef.current;
        if (!uid) return;
        if (data.recipient_user_id && data.recipient_user_id !== uid) return;

        const nid = typeof (data.notification_id ?? data.notificationId) === 'string'
          ? String(data.notification_id ?? data.notificationId)
          : null;

        if (nid && isUuid(nid)) {
          void sendReceiptAck(nid, 'RECEIVED');
        }

        if (Platform.OS !== 'web' && (!nid || !addBounded(osNotifiedIdsRef.current, nid))) {
          const perm = await checkNativePushPermission();
          if (perm.granted && activeAccountRef.current === uid) {
            const channelId = inferChannelId(data.notification_type, data.channel_id);
            await presentForegroundLocalNotification({
              title: remoteMessage.notification?.title || String(i18n.t('notifications:push.defaultTitle')),
              body: remoteMessage.notification?.body || String(i18n.t('notifications:push.defaultBody')),
              channelId,
              data,
            }).catch(() => {});
          }
        }

        await handleIncomingNotification({
          notificationId: nid,
          recipientUserId: data.recipient_user_id ?? data.recipientUserId ?? null,
          notificationType: data.notification_type ?? data.type ?? null,
        });
      },
    );
    return () => unsubForeground();
  }, [handleIncomingNotification, sendReceiptAck]);

  const handleNotificationTapData = useCallback(async (data?: Record<string, any> | null) => {
    if (!data) return;
    if (data.type === 'LOCATION_REQUEST') return;

    const uid = activeAccountRef.current;
    const epoch = sessionEpochRef.current;
    if (!uid) return;
    if (data.recipient_user_id && data.recipient_user_id !== uid) return;

    const rawNid = data.notification_id ?? data.notificationId;
    const nid = typeof rawNid === 'string' && isUuid(rawNid) ? rawNid : null;
    const tapDedupKey = nid || `${String(data.notification_type || 'GENERAL')}:${String(data.alert_id || data.request_id || '')}`;

    if (tapDedupKey && addBounded(handledTapIdsRef.current, tapDedupKey)) {
      return;
    }

    void refreshUnreadCount();

    if (!nid) {
      navigateSafely({
        notificationType: data.notification_type ?? null,
        contentAccessAllowed: true,
        routeHint: data.route_hint ?? null,
        alertId: data.alert_id ?? data.alertId,
        circleId: data.circle_id ?? data.circleId,
        patientId: data.patient_id ?? data.patientId,
        memoryId: data.memory_id ?? data.memoryId,
        requestId: data.request_id ?? data.requestId,
      });
      return;
    }

    void sendReceiptAck(nid, 'OPENED');

    try {
      const serverNotif = await fetchNotificationById(nid);
      if (sessionEpochRef.current !== epoch || activeAccountRef.current !== uid) return;
      const p = serverNotif.payload ?? {};
      navigateSafely({
        notificationType: serverNotif.notification_type,
        contentAccessAllowed: serverNotif.content_access_allowed === true,
        routeHint: p.route_hint ?? p.routeHint ?? data.route_hint ?? null,
        alertId: serverNotif.alert_id ?? p.alert_id ?? p.alertId ?? data.alert_id,
        circleId: p.circle_id ?? p.circleId ?? data.circle_id,
        patientId: p.patient_id ?? p.patientId ?? data.patient_id,
        memoryId: p.memory_id ?? p.memoryId ?? data.memory_id,
        requestId: p.request_id ?? p.requestId ?? data.request_id,
      });
    } catch {
      if (sessionEpochRef.current === epoch && activeAccountRef.current === uid) {
        navigateSafely({ notificationType: null, contentAccessAllowed: false });
      }
    }
  }, [navigateSafely, refreshUnreadCount, sendReceiptAck]);

  // Background FCM tap + Expo local notification tap (unified)
  useEffect(() => {
    const unsubBackgroundFcm = messaging().onNotificationOpenedApp((remoteMessage) => {
      void handleNotificationTapData(remoteMessage?.data as Record<string, any> | undefined);
    });

    const unsubExpoResponse = Notifications.addNotificationResponseReceivedListener((response) => {
      const rawData = response?.notification?.request?.content?.data as Record<string, any> | undefined;
      void handleNotificationTapData(rawData);
    });

    return () => {
      unsubBackgroundFcm();
      unsubExpoResponse.remove();
    };
  }, [handleNotificationTapData]);

  // Cold-start taps from either FCM or foreground local notifications once authenticated
  useEffect(() => {
    if (!userId) return;
    void messaging()
      .getInitialNotification()
      .then((remoteMessage) => {
        if (remoteMessage?.data) {
          return handleNotificationTapData(remoteMessage.data as Record<string, any>);
        }
      })
      .catch(() => {});

    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        const rawData = response?.notification?.request?.content?.data as Record<string, any> | undefined;
        if (rawData) {
          return handleNotificationTapData(rawData);
        }
      })
      .catch(() => {});
  }, [userId, handleNotificationTapData]);

  // WebSocket live notification sync + reconnection + immediate revocation invalidation
  useEffect(() => {
    if (!userId) return;
    let boundSocket: any = null;

    const onNew = (notif: any) => {
      void handleIncomingNotification({
        notificationId: notif?.id ?? null,
        recipientUserId: notif?.user_id ?? null,
        notificationType: notif?.notification_type ?? null,
      });
    };

    const onRead = (evt: any) => {
      if (typeof evt?.unread_count === 'number' && activeAccountRef.current === userId) {
        setUnreadCount(evt.unread_count);
      } else {
        void refreshUnreadCount();
      }
    };

    const onRevokeOrConnect = () => {
      setBanner(EMPTY_BANNER);
      void refreshUnreadCount();
    };

    const onConnect = () => {
      void refreshUnreadCount();
    };

    const bind = () => {
      const s = getSocket();
      if (!s || s === boundSocket) return;
      if (boundSocket) {
        boundSocket.off('notification:new', onNew);
        boundSocket.off('notification:read', onRead);
        boundSocket.off('connect', onConnect);
        boundSocket.off('circle:member_removed', onRevokeOrConnect);
        boundSocket.off('circle:terminated', onRevokeOrConnect);
        boundSocket.off('relationship:change', onRevokeOrConnect);
        boundSocket.off('permission:updated', onRevokeOrConnect);
      }
      boundSocket = s;
      s.on('notification:new', onNew);
      s.on('notification:read', onRead);
      s.on('connect', onConnect);
      s.on('circle:member_removed', onRevokeOrConnect);
      s.on('circle:terminated', onRevokeOrConnect);
      s.on('relationship:change', onRevokeOrConnect);
      s.on('permission:updated', onRevokeOrConnect);
    };

    bind();
    const poll = setInterval(bind, 1000);

    return () => {
      clearInterval(poll);
      if (boundSocket) {
        boundSocket.off('notification:new', onNew);
        boundSocket.off('notification:read', onRead);
        boundSocket.off('connect', onConnect);
        boundSocket.off('circle:member_removed', onRevokeOrConnect);
        boundSocket.off('circle:terminated', onRevokeOrConnect);
        boundSocket.off('relationship:change', onRevokeOrConnect);
        boundSocket.off('permission:updated', onRevokeOrConnect);
      }
    };
  }, [userId, handleIncomingNotification, refreshUnreadCount]);

  // Notification Permission Helpers
  const checkNotificationPermissions = useCallback(async () => {
    const res = await checkNativePushPermission();
    return res.status;
  }, []);

  const requestNotificationPermissions = useCallback(async () => {
    const perm = await requestNativePushPermission();
    if (perm.granted) {
      const uid = activeAccountRef.current;
      const epoch = sessionEpochRef.current;
      const reg = await bootstrapFcmToken({
        requestPermission: false,
        shouldAbort: () => sessionEpochRef.current !== epoch || activeAccountRef.current !== uid,
      });
      if (reg.token) setFcmToken(reg.token);
      return true;
    }

    if (!perm.canAskAgain) {
      Alert.alert(
        String(i18n.t('notifications:settings.permissionBannerTitle')),
        String(i18n.t('notifications:settings.permissionBannerBody')),
        [
          { text: String(i18n.t('common:actions.cancel')), style: 'cancel' },
          { text: String(i18n.t('common:actions.openSettings')), onPress: () => Linking.openSettings() },
        ],
      );
      return false;
    }

    Alert.alert(
      String(i18n.t('notifications:settings.enablePermission')),
      String(i18n.t('notifications:settings.permissionBannerBody')),
      [
        { text: String(i18n.t('common:actions.cancel')), style: 'cancel' },
        { text: String(i18n.t('common:actions.tryAgain')), onPress: () => void requestNotificationPermissions() },
      ],
    );
    return false;
  }, []);

  // Auto-prompt PATIENT, CAREGIVER, and FAMILY on native startup when permission isn't granted
  const notifUserRole = user?.role;
  const notifUserId = user?.id;
  useEffect(() => {
    if (!notifUserId || Platform.OS === 'web') return;
    if (notifUserRole === 'PATIENT' || notifUserRole === 'CAREGIVER' || notifUserRole === 'FAMILY') {
      const epoch = sessionEpochRef.current;
      void (async () => {
        const perm = await checkNativePushPermission();
        if (sessionEpochRef.current !== epoch || activeAccountRef.current !== notifUserId) return;
        if (perm.granted) {
          const reg = await bootstrapFcmToken({
            requestPermission: false,
            shouldAbort: () => sessionEpochRef.current !== epoch || activeAccountRef.current !== notifUserId,
          });
          if (reg.token) setFcmToken(reg.token);
          return;
        }
        if (perm.canAskAgain) {
          const requested = await requestNativePushPermission();
          if (requested.granted && sessionEpochRef.current === epoch && activeAccountRef.current === notifUserId) {
            const reg = await bootstrapFcmToken({
              requestPermission: false,
              shouldAbort: () => sessionEpochRef.current !== epoch || activeAccountRef.current !== notifUserId,
            });
            if (reg.token) setFcmToken(reg.token);
          }
        }
      })();
    }
  }, [notifUserId, notifUserRole]);

  const incrementUnread = useCallback(() => {
    void refreshUnreadCount();
  }, [refreshUnreadCount]);

  const resetUnread = useCallback(() => {
    setUnreadCount(0);
  }, []);

  const value = useMemo<NotificationContextValue>(
    () => ({
      fcmToken,
      unreadCount,
      banner,
      dismissBanner,
      refreshUnreadCount,
      incrementUnread,
      resetUnread,
      navigationRef,
      checkNotificationPermissions,
      requestNotificationPermissions,
    }),
    [
      fcmToken,
      unreadCount,
      banner,
      dismissBanner,
      refreshUnreadCount,
      incrementUnread,
      resetUnread,
      navigationRef,
      checkNotificationPermissions,
      requestNotificationPermissions,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = (): NotificationContextValue => {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
};
