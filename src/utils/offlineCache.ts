/**
 * SureStep — src/utils/offlineCache.ts
 *
 * Account-scoped encrypted offline cache using per-account 256-bit keys held in
 * expo-secure-store and reviewed XChaCha20-Poly1305 AEAD (@noble/ciphers/chacha.js)
 * with AAD binding in AsyncStorage.
 *
 * Security invariants:
 *   - Offline cache entries use audited AEAD (XChaCha20-Poly1305, 192-bit nonce, 128-bit Poly1305 tag).
 *   - Web/insecure environments where SecureStore is unavailable fail closed (no disk persistence).
 *   - Every entry carries verified userId scope, AAD binding, cachedAt, and hard expiresAt TTL.
 *   - Active session epoch fencing rejects stale async cache writes after logout or account switch.
 *   - Local preference/contact updates preserve original auth snapshot verifiedAt & expiresAt.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';

export const OFFLINE_CACHE_TTLS = {
  AUTH_SESSION_MS: 7 * 24 * 60 * 60 * 1000,       // 7 days max offline eligibility window
  ROUTINES_MS: 48 * 60 * 60 * 1000,               // 48 hours stale limit for scheduled routines
  CONNECTED_PEOPLE_MS: 7 * 24 * 60 * 60 * 1000,   // 7 days for My People directory/contact cards
  MEMORY_META_MS: 24 * 60 * 60 * 1000,            // 24 hours metadata summary
  EMERGENCY_PROFILE_MS: 7 * 24 * 60 * 60 * 1000,  // 7 days bound to auth snapshot
  QUEUE_MS: 7 * 24 * 60 * 60 * 1000,              // 7 days max offline routine op queue retention
} as const;

const ENVELOPE_VERSION = 2;
const NONCE_BYTES = 24;
const CACHE_INDEX_KEY = '@surestep:offline_cache_users_v1';
const STORAGE_PREFIX = '@surestep:enc_cache_v1';
const AUTH_BY_UID_KEY = '@surestep:enc_uid_map_v1';
const SECURE_KEY_PREFIX = 'surestep_offline_key_v1_';

export interface OfflineCachedEmergencyContact {
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relation: string | null;
  updatedAt: string;
}

export interface OfflineAuthSnapshot {
  version: 1;
  firebaseUid: string;
  user: {
    id: string;
    phone: string;
    name: string;
    role: 'PATIENT';
    photo_url?: string;
    preferred_language?: string;
    app_locale?: string;
    city?: string;
    date_of_birth?: string;
    gender?: string;
    suppress_early_routine_confirmation?: boolean;
  };
  careContext: {
    relationships: any[];
    profiles: {
      hasPatientProfile: boolean;
      hasCaregiverProfile: boolean;
      hasFamilyProfile: boolean;
      patientOnboardingSource?: string | null;
      patientCareMode?: 'SELF' | 'ASSISTED' | null;
      canManageOwnRoutines?: boolean | null;
      canFindCaregivers?: boolean | null;
      locationSharingEnabled?: boolean | null;
      hasActiveCareCircle?: boolean;
      profileSubmitted?: boolean;
    };
    preferences?: {
      suppressEarlyRoutineConfirmation: boolean;
      appLocale?: string;
    };
  };
  emergencyContact?: OfflineCachedEmergencyContact | null;
  verifiedAt: number;
  expiresAt: number;
}

export interface OfflineEnvelope {
  v: 2;
  alg: 'XCHACHA20-POLY1305';
  userId: string;
  scope: string;
  cachedAt: number;
  expiresAt: number;
  nonceHex: string;
  cipherHex: string;
}

export interface OfflineReadResult<T> {
  value: T;
  cachedAt: number;
  expiresAt: number;
  isStale: boolean;
}

export interface OfflineCryptoStorageDrivers {
  isSecureStoreAvailable: () => Promise<boolean>;
  getSecureItem: (key: string) => Promise<string | null>;
  setSecureItem: (key: string, value: string) => Promise<void>;
  deleteSecureItem: (key: string) => Promise<void>;
  getStorageItem: (key: string) => Promise<string | null>;
  setStorageItem: (key: string, value: string) => Promise<void>;
  removeStorageItem: (key: string) => Promise<void>;
  getAllStorageKeys: () => Promise<readonly string[]>;
  randomBytes: (len: number) => Promise<Uint8Array>;
}

const defaultDrivers: OfflineCryptoStorageDrivers = {
  isSecureStoreAvailable: async () => {
    try {
      return await SecureStore.isAvailableAsync();
    } catch {
      return false;
    }
  },
  getSecureItem: (key) => SecureStore.getItemAsync(key),
  setSecureItem: (key, value) =>
    SecureStore.setItemAsync(key, value, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }),
  deleteSecureItem: (key) => SecureStore.deleteItemAsync(key),
  getStorageItem: (key) => AsyncStorage.getItem(key),
  setStorageItem: (key, value) => AsyncStorage.setItem(key, value),
  removeStorageItem: (key) => AsyncStorage.removeItem(key),
  getAllStorageKeys: () => AsyncStorage.getAllKeys(),
  randomBytes: (len) => Crypto.getRandomBytesAsync(len),
};

let drivers: OfflineCryptoStorageDrivers = defaultDrivers;

// Active session fence prevents in-flight async writes from persisting data after logout or account switch.
let sessionFenceEnabled = false;
let activeSessionUserId: string | null = null;
let activeSessionEpoch = 0;

export function setOfflineCacheActiveUser(userId: string | null): number {
  sessionFenceEnabled = true;
  activeSessionUserId = userId;
  activeSessionEpoch += 1;
  return activeSessionEpoch;
}

export function getOfflineCacheSessionState(): {
  fenced: boolean;
  activeUserId: string | null;
  epoch: number;
} {
  return {
    fenced: sessionFenceEnabled,
    activeUserId: activeSessionUserId,
    epoch: activeSessionEpoch,
  };
}

export function resetOfflineCacheSessionFenceForTest(): void {
  sessionFenceEnabled = false;
  activeSessionUserId = null;
  activeSessionEpoch = 0;
}

export function setOfflineCacheDriversForTest(custom?: Partial<OfflineCryptoStorageDrivers>) {
  drivers = custom ? { ...defaultDrivers, ...custom } : defaultDrivers;
}

function isWritePermittedForSession(userId: string, capturedEpoch: number): boolean {
  if (!sessionFenceEnabled) return true;
  return activeSessionUserId === userId && activeSessionEpoch === capturedEpoch;
}

function utf8Encode(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const cp = str.charCodeAt(i);
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function utf8Decode(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder().decode(bytes);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if (b < 0xe0 && i + 1 < bytes.length) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[++i] & 0x3f));
    } else if (i + 2 < bytes.length) {
      out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f));
    }
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (typeof hex !== 'string' || !/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function sanitizeSecureId(id: string): string {
  return String(id || '').replace(/[^a-zA-Z0-9._-]/g, '_');
}

function buildStorageKey(userId: string, scope: string): string {
  return `${STORAGE_PREFIX}:${sanitizeSecureId(userId)}:${sanitizeSecureId(scope)}`;
}

async function getOrCreateUserMasterKey(
  userId: string,
  createIfMissing: boolean,
  capturedEpoch: number,
): Promise<Uint8Array | null> {
  if (createIfMissing && !isWritePermittedForSession(userId, capturedEpoch)) return null;
  const available = await drivers.isSecureStoreAvailable();
  if (!available) return null;
  if (createIfMissing && !isWritePermittedForSession(userId, capturedEpoch)) return null;

  const secureKeyName = `${SECURE_KEY_PREFIX}${sanitizeSecureId(userId)}`;
  const existingHex = await drivers.getSecureItem(secureKeyName);
  if (existingHex) {
    const parsed = hexToBytes(existingHex);
    if (parsed && parsed.length === 32) return parsed;
  }
  if (!createIfMissing) return null;

  const fresh = await drivers.randomBytes(32);
  if (fresh.length !== 32 || !isWritePermittedForSession(userId, capturedEpoch)) return null;
  await drivers.setSecureItem(secureKeyName, bytesToHex(fresh));
  await registerCachedUserId(userId);
  return fresh;
}

async function registerCachedUserId(userId: string): Promise<void> {
  try {
    const raw = await drivers.getStorageItem(CACHE_INDEX_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list) || list.includes(userId)) return;
    await drivers.setStorageItem(CACHE_INDEX_KEY, JSON.stringify([...list, userId]));
  } catch {
    // Non-fatal registry update
  }
}

export async function writeEncryptedUserCache<T>(
  userId: string,
  scope: string,
  value: T,
  ttlMs: number,
  now = Date.now(),
  options?: { sessionEpoch?: number; expiresAtOverride?: number },
): Promise<boolean> {
  if (!userId || !scope) return false;
  const capturedEpoch = options?.sessionEpoch ?? activeSessionEpoch;
  if (!isWritePermittedForSession(userId, capturedEpoch)) return false;

  try {
    const masterKey = await getOrCreateUserMasterKey(userId, true, capturedEpoch);
    if (!masterKey) return false;
    if (!isWritePermittedForSession(userId, capturedEpoch)) return false;

    const nonce = await drivers.randomBytes(NONCE_BYTES);
    if (nonce.length !== NONCE_BYTES) return false;

    const cachedAt = now;
    const expiresAt = options?.expiresAtOverride ?? now + ttlMs;
    if (expiresAt <= now) return false;

    const aad = utf8Encode(`v${ENVELOPE_VERSION}|XCHACHA20-POLY1305|${userId}|${scope}|${cachedAt}|${expiresAt}`);
    const plaintext = utf8Encode(JSON.stringify(value));
    const aead = xchacha20poly1305(masterKey, nonce, aad);
    const sealed = aead.encrypt(plaintext);

    if (!isWritePermittedForSession(userId, capturedEpoch)) return false;

    const envelope: OfflineEnvelope = {
      v: ENVELOPE_VERSION,
      alg: 'XCHACHA20-POLY1305',
      userId,
      scope,
      cachedAt,
      expiresAt,
      nonceHex: bytesToHex(nonce),
      cipherHex: bytesToHex(sealed),
    };

    await drivers.setStorageItem(buildStorageKey(userId, scope), JSON.stringify(envelope));
    return true;
  } catch (err) {
    console.warn(`[offlineCache] Failed writing encrypted cache (${scope}):`, err);
    return false;
  }
}

export async function readEncryptedUserCache<T>(
  userId: string,
  scope: string,
  options?: { staleAfterMs?: number; now?: number },
): Promise<OfflineReadResult<T> | null> {
  if (!userId || !scope) return null;
  const storageKey = buildStorageKey(userId, scope);
  try {
    const raw = await drivers.getStorageItem(storageKey);
    if (!raw) return null;

    const env = JSON.parse(raw) as OfflineEnvelope;
    if (
      !env ||
      env.v !== ENVELOPE_VERSION ||
      env.alg !== 'XCHACHA20-POLY1305' ||
      env.userId !== userId ||
      env.scope !== scope ||
      typeof env.cachedAt !== 'number' ||
      typeof env.expiresAt !== 'number'
    ) {
      await drivers.removeStorageItem(storageKey);
      return null;
    }

    const now = options?.now ?? Date.now();
    if (now > env.expiresAt) {
      await drivers.removeStorageItem(storageKey);
      return null;
    }

    const masterKey = await getOrCreateUserMasterKey(userId, false, activeSessionEpoch);
    if (!masterKey) {
      await drivers.removeStorageItem(storageKey);
      return null;
    }

    const nonce = hexToBytes(env.nonceHex);
    const sealed = hexToBytes(env.cipherHex);
    if (!nonce || !sealed || nonce.length !== NONCE_BYTES || sealed.length < 16) {
      await drivers.removeStorageItem(storageKey);
      return null;
    }

    const aad = utf8Encode(`v${ENVELOPE_VERSION}|XCHACHA20-POLY1305|${env.userId}|${env.scope}|${env.cachedAt}|${env.expiresAt}`);
    const aead = xchacha20poly1305(masterKey, nonce, aad);
    const plaintext = aead.decrypt(sealed);
    const value = JSON.parse(utf8Decode(plaintext)) as T;
    const staleAfterMs = options?.staleAfterMs ?? Number.MAX_SAFE_INTEGER;
    return {
      value,
      cachedAt: env.cachedAt,
      expiresAt: env.expiresAt,
      isStale: now - env.cachedAt > staleAfterMs,
    };
  } catch {
    await drivers.removeStorageItem(storageKey).catch(() => {});
    return null;
  }
}

export async function removeEncryptedUserCache(userId: string, scope: string): Promise<void> {
  if (!userId || !scope) return;
  await drivers.removeStorageItem(buildStorageKey(userId, scope)).catch(() => {});
}

export async function saveOfflineAuthSnapshot(
  snapshot: Omit<OfflineAuthSnapshot, 'version' | 'expiresAt'>,
  now = Date.now(),
  options?: { sessionEpoch?: number; expiresAtOverride?: number },
): Promise<boolean> {
  if (snapshot.user.role !== 'PATIENT') return false;
  const capturedEpoch = options?.sessionEpoch ?? activeSessionEpoch;
  if (!isWritePermittedForSession(snapshot.user.id, capturedEpoch)) return false;

  const expiresAt = options?.expiresAtOverride ?? snapshot.verifiedAt + OFFLINE_CACHE_TTLS.AUTH_SESSION_MS;
  const remainingTtlMs = expiresAt - now;
  if (remainingTtlMs <= 0) return false;

  const full: OfflineAuthSnapshot = {
    ...snapshot,
    version: 1,
    verifiedAt: snapshot.verifiedAt,
    expiresAt,
  };
  const ok = await writeEncryptedUserCache(
    snapshot.user.id,
    'auth_session',
    full,
    remainingTtlMs,
    now,
    { sessionEpoch: capturedEpoch, expiresAtOverride: expiresAt },
  );
  if (!ok || !isWritePermittedForSession(snapshot.user.id, capturedEpoch)) return false;

  try {
    const mapRaw = await drivers.getStorageItem(AUTH_BY_UID_KEY);
    if (!isWritePermittedForSession(snapshot.user.id, capturedEpoch)) return false;
    const map: Record<string, string> = mapRaw ? JSON.parse(mapRaw) : {};
    map[snapshot.firebaseUid] = snapshot.user.id;
    await drivers.setStorageItem(AUTH_BY_UID_KEY, JSON.stringify(map));
  } catch {
    // Non-fatal
  }
  return true;
}

/**
 * Updates cached fields on an existing encrypted offline auth snapshot while
 * strictly preserving its original verifiedAt and expiresAt timestamps so
 * local edits (preferences, contact cache) never extend offline session expiry.
 */
export async function updateOfflineAuthSnapshotFields(
  firebaseUid: string,
  userId: string,
  updater: (prev: OfflineAuthSnapshot) => Omit<OfflineAuthSnapshot, 'version' | 'verifiedAt' | 'expiresAt'>,
  now = Date.now(),
  options?: { sessionEpoch?: number },
): Promise<boolean> {
  if (!firebaseUid || !userId) return false;
  const capturedEpoch = options?.sessionEpoch ?? activeSessionEpoch;
  if (!isWritePermittedForSession(userId, capturedEpoch)) return false;

  const existing = await readEncryptedUserCache<OfflineAuthSnapshot>(userId, 'auth_session', { now });
  if (!existing?.value) return false;
  const prev = existing.value;
  if (
    prev.version !== 1 ||
    prev.firebaseUid !== firebaseUid ||
    prev.user?.id !== userId ||
    now > prev.expiresAt
  ) {
    return false;
  }

  const nextFields = updater(prev);
  return saveOfflineAuthSnapshot(
    {
      ...nextFields,
      firebaseUid: prev.firebaseUid,
      verifiedAt: prev.verifiedAt,
    },
    now,
    {
      sessionEpoch: capturedEpoch,
      expiresAtOverride: prev.expiresAt,
    },
  );
}

export async function getEligibleOfflineAuthSnapshot(
  firebaseUid: string,
  now = Date.now(),
): Promise<OfflineAuthSnapshot | null> {
  if (!firebaseUid) return null;
  try {
    const mapRaw = await drivers.getStorageItem(AUTH_BY_UID_KEY);
    const map: Record<string, string> = mapRaw ? JSON.parse(mapRaw) : {};
    const userId = map[firebaseUid];
    if (!userId) return null;

    const cached = await readEncryptedUserCache<OfflineAuthSnapshot>(userId, 'auth_session', { now });
    if (!cached) return null;
    const snap = cached.value;
    if (
      snap.version !== 1 ||
      snap.firebaseUid !== firebaseUid ||
      snap.user?.role !== 'PATIENT' ||
      !snap.user?.id ||
      !snap.user?.name ||
      !snap.careContext?.profiles?.hasPatientProfile ||
      now > snap.expiresAt
    ) {
      await purgeOfflineCacheForUser(userId, firebaseUid);
      return null;
    }
    return snap;
  } catch {
    return null;
  }
}

export async function purgeOfflineCacheForUser(
  userId?: string | null,
  firebaseUid?: string | null,
): Promise<void> {
  try {
    const allKeys = await drivers.getAllStorageKeys();
    const targets: string[] = [];
    if (userId) {
      const userPrefix = `${STORAGE_PREFIX}:${sanitizeSecureId(userId)}:`;
      for (const k of allKeys) {
        if (k.startsWith(userPrefix)) targets.push(k);
      }
      await Promise.all(targets.map((k) => drivers.removeStorageItem(k).catch(() => {})));
      await drivers.deleteSecureItem(`${SECURE_KEY_PREFIX}${sanitizeSecureId(userId)}`).catch(() => {});
    }

    const mapRaw = await drivers.getStorageItem(AUTH_BY_UID_KEY);
    if (mapRaw) {
      const map: Record<string, string> = JSON.parse(mapRaw);
      let changed = false;
      for (const [uid, mappedUserId] of Object.entries(map)) {
        if ((firebaseUid && uid === firebaseUid) || (userId && mappedUserId === userId)) {
          delete map[uid];
          changed = true;
        }
      }
      if (changed) {
        if (Object.keys(map).length === 0) {
          await drivers.removeStorageItem(AUTH_BY_UID_KEY);
        } else {
          await drivers.setStorageItem(AUTH_BY_UID_KEY, JSON.stringify(map));
        }
      }
    }
  } catch (err) {
    console.warn('[offlineCache] Failed purging user offline cache:', err);
  }
}

export async function purgeAllOfflineCaches(): Promise<void> {
  try {
    const allKeys = await drivers.getAllStorageKeys();
    const knownUserIds = new Set<string>();
    try {
      const idxRaw = await drivers.getStorageItem(CACHE_INDEX_KEY);
      const list = idxRaw ? JSON.parse(idxRaw) : [];
      if (Array.isArray(list)) {
        list.forEach((id) => typeof id === 'string' && knownUserIds.add(id));
      }
    } catch {}
    try {
      const mapRaw = await drivers.getStorageItem(AUTH_BY_UID_KEY);
      const map = mapRaw ? JSON.parse(mapRaw) : {};
      Object.values(map).forEach((id) => typeof id === 'string' && knownUserIds.add(id));
    } catch {}

    await Promise.all(
      allKeys
        .filter((k) => k.startsWith(`${STORAGE_PREFIX}:`) || k === AUTH_BY_UID_KEY || k === CACHE_INDEX_KEY)
        .map((k) => drivers.removeStorageItem(k).catch(() => {})),
    );
    await Promise.all(
      Array.from(knownUserIds).map((uid) =>
        drivers.deleteSecureItem(`${SECURE_KEY_PREFIX}${sanitizeSecureId(uid)}`).catch(() => {}),
      ),
    );
  } catch (err) {
    console.warn('[offlineCache] Failed purging all offline caches:', err);
  }
}
