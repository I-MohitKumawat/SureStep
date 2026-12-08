/**
 * SureStep — src/services/notificationService.ts
 *
 * Notification history, read state, preferences, and diagnostic notifications.
 * Routine reminders are not a V1 entity; routine progress is represented by
 * canonical routine occurrences.
 */
import apiClient from './apiClient';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface NotificationLog {
  id: string;
  user_id: string;
  alert_id: string | null;
  channel: string;
  title: string;
  body: string;
  title_key?: string | null;
  body_key?: string | null;
  template_params?: Record<string, any> | null;
  payload: Record<string, any>;
  delivered: boolean;
  is_read: boolean;
  read_at: string | null;
  notification_type: string | null;
  priority: string | null;
  action_link: string | null;
  created_at: string;
  is_test?: boolean;
  /** Server decision after current-access check. Missing is not authorization. */
  content_access_allowed?: boolean;
}

export interface NotificationSettings {
  user_id: string;
  role: string;
  reminder_sounds: boolean;
  reminder_vibration: boolean;
  reminder_volume: number;
  reminder_frequency: number;
  alert_categories: string[];
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  escalation_pref: string;
  escalation_rules: Array<{
    level: number;
    offset_minutes: number;
    action: string;
  }>;
  digest_frequency: string;
  critical_alert_pref: string;
  safety_alerts_enabled?: boolean;
  routine_reminders_enabled?: boolean;
  care_circle_updates_enabled?: boolean;
  general_updates_enabled?: boolean;
}

export interface NotificationHistoryPage {
  notifications: NotificationLog[];
  unread_count: number;
  has_more: boolean;
  next_cursor: string | null;
}

export interface ActivityFeedItem {
  id: string;
  category: 'SAFETY' | 'ROUTINE' | 'CIRCLE' | 'RELATIONSHIP';
  event_type: string;
  title: string;
  subtitle: string | null;
  occurred_at: string;
  patient_id: string | null;
  patient_name: string | null;
  circle_id: string | null;
  entity_type: string;
  entity_id: string;
  content_access_allowed: boolean;
  destination: {
    screen: string | null;
    params: Record<string, string>;
  };
}

export interface ActivityFeedPage {
  activities: ActivityFeedItem[];
  has_more: boolean;
  next_cursor: string | null;
}

function normalizeNotificationItem(item: any): NotificationLog {
  const parsedParams = typeof item.template_params === 'string'
    ? (() => { try { return JSON.parse(item.template_params); } catch { return null; } })()
    : (item.template_params ?? null);
  return {
    ...item,
    title_key: typeof item.title_key === 'string' ? item.title_key : null,
    body_key: typeof item.body_key === 'string' ? item.body_key : null,
    template_params: parsedParams && typeof parsedParams === 'object' ? parsedParams : null,
    content_access_allowed: item.content_access_allowed === true,
    payload: typeof item.payload === 'string'
      ? (() => { try { return JSON.parse(item.payload); } catch { return {}; } })()
      : (item.payload ?? {}),
  };
}

export function resolveNotificationText(
  item: Pick<NotificationLog, 'title' | 'body' | 'title_key' | 'body_key' | 'template_params' | 'content_access_allowed'>,
  t: (key: string, params?: Record<string, any>) => any,
): { title: string; body: string } {
  if (item.content_access_allowed === false) {
    return {
      title: String(t('notifications:notifications.redactedTitle')),
      body: String(t('notifications:notifications.redactedBody')),
    };
  }
  const params: Record<string, any> = { ...(item.template_params || {}) };
  if (params.periodKey) {
    params.periodLabel = String(t(`notifications:${params.periodKey}`));
  } else if (params.periodLabel === '24 hours') {
    params.periodLabel = String(t('notifications:notifications.period24Hours'));
  } else if (params.periodLabel === '7 days') {
    params.periodLabel = String(t('notifications:notifications.period7Days'));
  }

  const title = item.title_key
    ? String(t(`notifications:${item.title_key}`, { ...params, defaultValue: item.title }))
    : item.title;
  const body = item.body_key
    ? String(t(`notifications:${item.body_key}`, { ...params, defaultValue: item.body }))
    : item.body;
  return { title, body };
}

// ─── Notification History ─────────────────────────────────────────────────────

export async function fetchNotificationHistoryPage(params?: {
  cursor?: string | null;
  limit?: number;
}): Promise<NotificationHistoryPage> {
  const query: Record<string, any> = {};
  if (params?.cursor) query.cursor = params.cursor;
  if (params?.limit) query.limit = params.limit;
  const res = await apiClient.get('/alerts/history', { params: query });
  const data = res.data?.data ?? res.data;
  const list: unknown = data?.notifications;
  if (!Array.isArray(list) || list.some(item => !item || typeof item.id !== 'string' || typeof item.user_id !== 'string')) {
    throw new Error('Invalid notification history response');
  }
  const notifications = list.map(normalizeNotificationItem);
  return {
    notifications,
    unread_count:
      typeof data?.unread_count === 'number'
        ? data.unread_count
        : notifications.filter((n) => !n.is_read).length,
    has_more: Boolean(data?.has_more),
    next_cursor: typeof data?.next_cursor === 'string' ? data.next_cursor : null,
  };
}

export async function fetchNotificationHistory(): Promise<NotificationLog[]> {
  const page = await fetchNotificationHistoryPage();
  return page.notifications;
}

export async function fetchUnreadNotificationCount(): Promise<number> {
  const res = await apiClient.get('/alerts/unread-count');
  const count = res.data?.data?.unread_count ?? res.data?.unread_count;
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) {
    throw new Error('Invalid unread count response');
  }
  return count;
}

export async function fetchNotificationById(id: string): Promise<NotificationLog> {
  const res = await apiClient.get(`/alerts/notifications/${id}`);
  const item = res.data?.data?.notification ?? res.data?.notification;
  if (!item || typeof item.id !== 'string' || typeof item.user_id !== 'string') {
    throw new Error('Invalid notification response');
  }
  return normalizeNotificationItem(item);
}

export async function markNotificationRead(id: string): Promise<number | undefined> {
  const res = await apiClient.post(`/alerts/${id}/read`);
  const count = res.data?.data?.unread_count ?? res.data?.unread_count;
  return typeof count === 'number' ? count : undefined;
}

export async function markAllNotificationsRead(): Promise<number | undefined> {
  const res = await apiClient.post('/alerts/read-all');
  const count = res.data?.data?.unread_count ?? res.data?.unread_count;
  return typeof count === 'number' ? count : undefined;
}

export async function fetchActivityFeed(params?: {
  patientId?: string;
  category?: 'SAFETY' | 'ROUTINE' | 'CIRCLE' | 'RELATIONSHIP';
  cursor?: string | null;
  limit?: number;
}): Promise<ActivityFeedPage> {
  const res = await apiClient.get('/activity', { params });
  const data = res.data?.data ?? res.data;
  if (!Array.isArray(data?.activities)) {
    throw new Error('Invalid activity feed response');
  }
  return {
    activities: data.activities,
    has_more: Boolean(data.has_more),
    next_cursor: typeof data.next_cursor === 'string' ? data.next_cursor : null,
  };
}

// ─── Notification Settings ────────────────────────────────────────────────────

export async function fetchNotificationSettings(): Promise<NotificationSettings> {
  const res = await apiClient.get('/alerts/settings');
  const settings = res.data?.data?.settings ?? res.data?.settings;
  if (!settings || typeof settings.user_id !== 'string' || typeof settings.role !== 'string') throw new Error('Invalid notification settings response');
  return settings;
}

export async function updateNotificationSettings(
  patch: Partial<Omit<NotificationSettings, 'user_id' | 'role'>>,
): Promise<NotificationSettings> {
  const res = await apiClient.put('/alerts/settings', patch);
  const settings = res.data?.data?.settings ?? res.data?.settings;
  if (!settings || typeof settings.user_id !== 'string' || typeof settings.role !== 'string') throw new Error('Invalid notification settings response');
  return settings;
}

// ─── Test / Validation Endpoints ──────────────────────────────────────────────

export async function triggerTestNotification(): Promise<NotificationLog> {
  const res = await apiClient.post('/alerts/test/notification');
  return res.data?.data?.notification ?? res.data?.notification;
}

export async function acknowledgeNotificationReceipt(
  notificationId: string,
  ackType: 'RECEIVED' | 'OPENED',
  installationId?: string,
): Promise<{ unread_count?: number; ack_type: string }> {
  const res = await apiClient.post(`/alerts/${notificationId}/ack-receipt`, {
    ack_type: ackType,
    installation_id: installationId,
  });
  const data = res.data?.data ?? res.data ?? {};
  return {
    unread_count: typeof data.unread_count === 'number' ? data.unread_count : undefined,
    ack_type: data.ack_type ?? ackType,
  };
}

export async function fetchAlertDeliveryStatus(alertId: string) {
  const res = await apiClient.get(`/alerts/${alertId}/delivery-status`);
  return res.data?.data?.delivery ?? res.data?.delivery;
}
