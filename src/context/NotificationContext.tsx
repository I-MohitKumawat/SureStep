/**
 * SureStep — src/context/NotificationContext.tsx
 *
 * Account-scoped notification provider mounted at AppShell level.
 * Uses server-authoritative unread totals, per-notification access revalidation
 * before showing protected banner details, Socket.IO/FCM deduplication, and
 * strictly allowlisted role-appropriate navigation.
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
import { bootstrapLocalNotifications } from '../services/localAlarmService';
import {
  fetchNotificationById,
  fetchUnreadNotificationCount,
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
  if (t.includes('GEOFENCE') || t.includes('ZONE') || t.includes('BREACH')) return 'GEOFENCE';
  if (t.includes('ROUTINE') || t.includes('TASK')) return 'ROUTINE';
  if (t.includes('REMINDER')) return 'REMINDER';
  if (t.includes('RELATIONSHIP') || t.includes('REQUEST') || t.includes('JOIN') || t.includes('CIRCLE')) {
    return 'RELATIONSHIP';
  }
  return 'GENERAL';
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
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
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

  // Reset per-account state on login switch / logout
  useEffect(() => {
    clearPendingNavTimers();
    seenNotificationIdsRef.current.clear();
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

  const navigateSafely = useCallback((opts: {
    notificationType?: string | null;
    contentAccessAllowed: boolean;
    alertId?: unknown;
    circleId?: unknown;
    patientId?: unknown;
  }) => {
    const uid = activeAccountRef.current;
    const currentRole = activeRoleRef.current;
    if (!uid || !currentRole) return;

    const attempt = (retriesLeft: number) => {
      if (activeAccountRef.current !== uid) return;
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

      const t = (opts.notificationType ?? '').toUpperCase();
      const isUrgent = t.includes('SOS') || t.includes('GEOFENCE') || t.includes('ZONE') || t.includes('BREACH');

      try {
        if (currentRole === 'PATIENT') {
          ref.navigate('PatientHomeScreen');
          return;
        }
        if (
          opts.contentAccessAllowed &&
          currentRole === 'FAMILY' &&
          isUrgent &&
          isUuid(opts.alertId) &&
          isUuid(opts.circleId) &&
          isUuid(opts.patientId)
        ) {
          ref.navigate('AlertDetailScreen', {
            alertId: opts.alertId,
            circleId: opts.circleId,
            patientId: opts.patientId,
          });
          return;
        }
        if (opts.contentAccessAllowed && currentRole === 'CAREGIVER' && isUrgent) {
          ref.navigate('CaregiverAlertFeedScreen');
          return;
        }
        ref.navigate('NotificationHistoryScreen');
      } catch (err) {
        console.warn('[NotificationContext] Safe navigation failed:', err);
      }
    };

    attempt(12);
  }, []);

  const recordAndCheckDedup = useCallback((notificationId?: string | null): boolean => {
    if (!notificationId) return false;
    const set = seenNotificationIdsRef.current;
    if (set.has(notificationId)) return true;
    if (set.size >= 150) {
      const oldest = set.values().next().value;
      if (oldest) set.delete(oldest);
    }
    set.add(notificationId);
    return false;
  }, []);

  /**
   * Revalidate notification access with the backend before displaying details
   * in an in-app banner or navigating to protected screens.
   */
  const handleIncomingNotification = useCallback(async (raw: {
    notificationId?: string | null;
    recipientUserId?: string | null;
    notificationType?: string | null;
  }) => {
    const uid = activeAccountRef.current;
    if (!uid) return;
    if (raw.recipientUserId && raw.recipientUserId !== uid) return;

    const nid = typeof raw.notificationId === 'string' && isUuid(raw.notificationId)
      ? raw.notificationId
      : null;

    if (nid && recordAndCheckDedup(nid)) {
      return;
    }

    void refreshUnreadCount();

    if (!nid) {
      setBanner({
        visible: true,
        title: 'New notification',
        body: 'Open notifications to review your update.',
        type: 'GENERAL',
        contentAccessAllowed: false,
        onPress: undefined,
      });
      return;
    }

    try {
      const serverNotif = await fetchNotificationById(nid);
      if (activeAccountRef.current !== uid) return;

      const allowed = serverNotif.content_access_allowed === true;
      const type = allowed ? inferBannerType(serverNotif.notification_type) : 'GENERAL';
      const data = serverNotif.payload ?? {};

      setBanner({
        visible: true,
        notificationId: serverNotif.id,
        title: allowed ? serverNotif.title : 'New notification',
        body: allowed ? serverNotif.body : 'Open notifications to review your update.',
        type,
        contentAccessAllowed: allowed,
        onPress: allowed
          ? () =>
              navigateSafely({
                notificationType: serverNotif.notification_type,
                contentAccessAllowed: true,
                alertId: serverNotif.alert_id ?? data.alert_id ?? data.alertId,
                circleId: data.circle_id ?? data.circleId,
                patientId: data.patient_id ?? data.patientId,
              })
          : undefined,
      });
    } catch {
      if (activeAccountRef.current !== uid) return;
      setBanner({
        visible: true,
        notificationId: nid,
        title: 'New notification',
        body: 'Open notifications to review your update.',
        type: 'GENERAL',
        contentAccessAllowed: false,
        onPress: undefined,
      });
    }
  }, [navigateSafely, recordAndCheckDedup, refreshUnreadCount]);

  // Bootstrap local notifications
  useEffect(() => {
    void (async () => {
      try {
        await bootstrapLocalNotifications();
      } catch (err) {
        console.warn('[NotificationContext] Local notification bootstrap failed:', err);
      }
    })();
  }, []);

  // FCM token listener
  useEffect(() => {
    const getToken = async () => {
      try {
        const token = await messaging().getToken();
        setFcmToken(token);
      } catch (err) {
        console.warn('[NotificationContext] Could not get FCM token:', err);
      }
    };
    void getToken();

    const unsubRefresh = messaging().onTokenRefresh((token) => setFcmToken(token));
    return () => unsubRefresh();
  }, []);

  // Foreground FCM messages -> server revalidation & dedup
  useEffect(() => {
    const unsubForeground = messaging().onMessage(
      async (remoteMessage: FirebaseMessagingTypes.RemoteMessage) => {
        const data = remoteMessage.data as Record<string, any> | undefined;
        await handleIncomingNotification({
          notificationId: data?.notification_id ?? data?.notificationId ?? null,
          recipientUserId: data?.recipient_user_id ?? data?.recipientUserId ?? null,
          notificationType: data?.notification_type ?? data?.type ?? null,
        });
      },
    );
    return () => unsubForeground();
  }, [handleIncomingNotification]);

  const handleNotificationTap = useCallback(async (remoteMessage: FirebaseMessagingTypes.RemoteMessage | null) => {
    if (!remoteMessage) return;
    const uid = activeAccountRef.current;
    if (!uid) return;
    const data = remoteMessage.data as Record<string, any> | undefined;
    if (data?.recipient_user_id && data.recipient_user_id !== uid) return;

    void refreshUnreadCount();

    const nid = typeof data?.notification_id === 'string' && isUuid(data.notification_id)
      ? data.notification_id
      : null;

    if (!nid) {
      navigateSafely({ notificationType: null, contentAccessAllowed: false });
      return;
    }

    try {
      const serverNotif = await fetchNotificationById(nid);
      if (activeAccountRef.current !== uid) return;
      const p = serverNotif.payload ?? {};
      navigateSafely({
        notificationType: serverNotif.notification_type,
        contentAccessAllowed: serverNotif.content_access_allowed === true,
        alertId: serverNotif.alert_id ?? p.alert_id ?? p.alertId,
        circleId: p.circle_id ?? p.circleId,
        patientId: p.patient_id ?? p.patientId,
      });
    } catch {
      if (activeAccountRef.current === uid) {
        navigateSafely({ notificationType: null, contentAccessAllowed: false });
      }
    }
  }, [navigateSafely, refreshUnreadCount]);

  // Background FCM tap
  useEffect(() => {
    const unsubBackground = messaging().onNotificationOpenedApp((remoteMessage) => {
      void handleNotificationTap(remoteMessage);
    });
    return () => unsubBackground();
  }, [handleNotificationTap]);

  // Cold-start FCM tap
  useEffect(() => {
    if (!userId) return;
    void messaging()
      .getInitialNotification()
      .then((remoteMessage) => handleNotificationTap(remoteMessage))
      .catch(() => {});
  }, [userId, handleNotificationTap]);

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
    const { status: permStatus } = await Notifications.getPermissionsAsync();
    return permStatus;
  }, []);

  const requestNotificationPermissions = useCallback(async () => {
    const { status: permStatus, canAskAgain } = await Notifications.requestPermissionsAsync();
    if (permStatus === 'granted') {
      return true;
    }

    if (permStatus === 'denied' && !canAskAgain) {
      Alert.alert(
        'Notifications Disabled',
        'Notification permissions are permanently denied. Please enable them in system settings to receive vital health reminders.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ],
      );
      return false;
    }

    if (permStatus === 'denied') {
      Alert.alert(
        'Permissions Required',
        'SureStep requires notification permissions to alert you of routine reminders and safety events.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Try Again', onPress: () => void requestNotificationPermissions() },
        ],
      );
      return false;
    }

    return false;
  }, []);

  // Auto-prompt patients and caregivers on native startup if permission is not granted
  const notifUserRole = user?.role;
  const notifUserId = user?.id;
  useEffect(() => {
    if (!notifUserId || Platform.OS === 'web') return;
    if (notifUserRole === 'PATIENT' || notifUserRole === 'CAREGIVER') {
      void (async () => {
        const { status: permStatus } = await Notifications.getPermissionsAsync();
        if (permStatus !== 'granted') {
          await Notifications.requestPermissionsAsync();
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
