import AsyncStorage from '@react-native-async-storage/async-storage';
import { resolveAppLocale, detectDeviceAppLocale, type ReleasedAppLocale } from './config';

const GUEST_LOCALE_KEY = 'surestep:app_locale:guest';
const USER_LOCALE_KEY_PREFIX = 'surestep:app_locale:user:';
const PENDING_SYNC_KEY_PREFIX = 'surestep:app_locale:pending_sync:';

export interface PendingLocaleSyncRecord {
  userId: string;
  locale: ReleasedAppLocale;
  seq: number;
  updatedAt: number;
}

let globalLocaleSeq = 0;

export function nextLocaleSeq(): number {
  globalLocaleSeq += 1;
  return globalLocaleSeq;
}

export function getCurrentLocaleSeq(): number {
  return globalLocaleSeq;
}

export async function readGuestLocale(): Promise<ReleasedAppLocale | null> {
  try {
    const raw = await AsyncStorage.getItem(GUEST_LOCALE_KEY);
    return raw ? resolveAppLocale(raw) : null;
  } catch {
    return null;
  }
}

export async function writeGuestLocale(locale: ReleasedAppLocale): Promise<void> {
  try {
    await AsyncStorage.setItem(GUEST_LOCALE_KEY, locale);
  } catch {
    // Best-effort local persistence
  }
}

export async function readUserLocale(userId: string): Promise<ReleasedAppLocale | null> {
  if (!userId) return null;
  try {
    const raw = await AsyncStorage.getItem(`${USER_LOCALE_KEY_PREFIX}${userId}`);
    return raw ? resolveAppLocale(raw) : null;
  } catch {
    return null;
  }
}

export async function writeUserLocale(userId: string, locale: ReleasedAppLocale): Promise<void> {
  if (!userId) return;
  try {
    await AsyncStorage.setItem(`${USER_LOCALE_KEY_PREFIX}${userId}`, locale);
  } catch {
    // Best-effort local persistence
  }
}

export async function readPendingLocaleSync(userId: string): Promise<PendingLocaleSyncRecord | null> {
  if (!userId) return null;
  try {
    const raw = await AsyncStorage.getItem(`${PENDING_SYNC_KEY_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.userId !== userId || typeof parsed.locale !== 'string') return null;
    return {
      userId,
      locale: resolveAppLocale(parsed.locale),
      seq: Number(parsed.seq || 0),
      updatedAt: Number(parsed.updatedAt || 0),
    };
  } catch {
    return null;
  }
}

export async function savePendingLocaleSync(
  userId: string,
  locale: ReleasedAppLocale,
  seq: number,
): Promise<void> {
  if (!userId) return;
  try {
    const record: PendingLocaleSyncRecord = {
      userId,
      locale,
      seq,
      updatedAt: Date.now(),
    };
    await AsyncStorage.setItem(`${PENDING_SYNC_KEY_PREFIX}${userId}`, JSON.stringify(record));
  } catch {
    // Best-effort local persistence
  }
}

export async function clearPendingLocaleSync(userId: string, minSeq?: number): Promise<void> {
  if (!userId) return;
  try {
    if (minSeq !== undefined) {
      const existing = await readPendingLocaleSync(userId);
      if (existing && existing.seq > minSeq) return;
    }
    await AsyncStorage.removeItem(`${PENDING_SYNC_KEY_PREFIX}${userId}`);
  } catch {
    // Best-effort cleanup
  }
}

export async function resolveBootstrapLocale(): Promise<ReleasedAppLocale> {
  const guest = await readGuestLocale();
  if (guest) return guest;
  return detectDeviceAppLocale();
}
