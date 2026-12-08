/**
 * SureStep — src/services/localAlarmService.ts
 *
 * Local Expo notification channel bootstrap (for Android 8+ channels required by FCM)
 * and foreground local presentation / diagnostic test notifications.
 * Routine scheduling and occurrence state remain exclusively server-authoritative.
 */
import * as Notifications from 'expo-notifications';
import { SchedulableTriggerInputTypes } from 'expo-notifications';
import { Platform } from 'react-native';
import i18n from '../i18n';

export type SureStepChannelId = 'alerts' | 'routines' | 'care_circle' | 'default';

let channelBootstrapPromise: Promise<void> | null = null;
let channelBootstrapLocale: string | null = null;

/**
 * Configure foreground notification presentation and register all required Android
 * notification channels BEFORE any FCM token registration or push dispatch.
 */
export async function bootstrapLocalNotifications(force = false): Promise<void> {
  const activeLocale = i18n.language || 'en';
  if (!force && channelBootstrapPromise && channelBootstrapLocale === activeLocale) {
    return channelBootstrapPromise;
  }

  channelBootstrapLocale = activeLocale;
  channelBootstrapPromise = (async () => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowList: true,
      }),
    });

    if (Platform.OS === 'android') {
      const t = i18n.getFixedT(activeLocale, 'notifications');
      await Notifications.setNotificationChannelAsync('alerts', {
        name: t('channels.alertsName'),
        description: t('channels.alertsDesc'),
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 250, 500],
        lightColor: '#DC2626',
        sound: 'default',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      });

      await Notifications.setNotificationChannelAsync('routines', {
        name: t('channels.routinesName'),
        description: t('channels.routinesDesc'),
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 150, 250],
        sound: 'default',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      });

      await Notifications.setNotificationChannelAsync('care_circle', {
        name: t('channels.careCircleName'),
        description: t('channels.careCircleDesc'),
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: 'default',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      });

      await Notifications.setNotificationChannelAsync('default', {
        name: t('channels.defaultName'),
        description: t('channels.defaultDesc'),
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: 'default',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      });
    }
  })().catch((err) => {
    channelBootstrapPromise = null;
    channelBootstrapLocale = null;
    throw err;
  });

  return channelBootstrapPromise;
}

/** Present one lock-screen-safe foreground notification in the appropriate Android channel. */
export async function presentForegroundLocalNotification(params: {
  title: string;
  body: string;
  channelId?: SureStepChannelId;
  data?: Record<string, any>;
}): Promise<string> {
  await bootstrapLocalNotifications();
  const channelId: SureStepChannelId = params.channelId || 'default';
  return Notifications.scheduleNotificationAsync({
    content: {
      title: params.title,
      body: params.body,
      sound: 'default',
      data: {
        ...(params.data || {}),
        channel_id: channelId,
      },
      ...(Platform.OS === 'android' ? { channelId } : {}),
    } as any,
    trigger: null,
  });
}

/** Schedule a one-shot diagnostic alarm in N seconds. */
export async function scheduleTestAlarm(delaySeconds = 5): Promise<string> {
  await bootstrapLocalNotifications();
  const trigger = {
    type: SchedulableTriggerInputTypes.TIME_INTERVAL,
    seconds: delaySeconds,
    repeats: false,
  } as const;

  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'Test notification',
      body: `Diagnostic notification triggered (${delaySeconds}s).`,
      sound: 'default',
      data: { isTest: true, route_hint: 'notification_history' },
      ...(Platform.OS === 'android' ? { channelId: 'default' } : {}),
    } as any,
    trigger,
  });
}
