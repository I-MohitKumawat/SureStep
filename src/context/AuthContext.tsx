/**
 * SureStep — src/context/AuthContext.tsx
 * Global auth provider. Mounted at AppShell level (outside all role navigators).
 *
 * Uses Firebase Auth's onAuthStateChanged as the single source of truth for
 * whether a user is signed in. When Firebase reports a signed-in user, we:
 *   1. Register their getIdToken() as the Axios token resolver
 *   2. Call GET /users/me on the backend to load their DB profile + role
 *   3. Transition to the correct auth status for RoleNavigator routing
 *
 * Status values: 'loading' | 'unauthenticated' | 'no_role' | 'no_profile' | 'authenticated'
 */
import React, {
  createContext, useCallback, useContext, useEffect,
  useMemo, useRef, useState, type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { getAuth, onAuthStateChanged, signOut, getIdToken, type FirebaseAuthTypes } from '@react-native-firebase/auth';
import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import type { UserRoleType } from '../types/enums';
import type { CareContext } from '../types/api.types';
import { resolveLanguageCode } from '../constants/languages';
import i18n, {
  changeAuthenticatedAppLocale,
  flushPendingAccountLocaleSync,
  getActiveAppLocale,
  restoreGuestAppLocale,
  syncAccountLocaleOnSession,
} from '../i18n';
import type { ReleasedAppLocale } from '../i18n/config';
import { bootstrapLocalNotifications } from '../services/localAlarmService';
import { setFirebaseTokenResolver, clearFirebaseTokenResolver } from '../services/apiClient';
import { connectSocket, disconnectSocket, getSocket, setSocketTokenResolver } from '../services/socketClient';
import { getMe, getPatientProfile, updateMe, updateMyPreferences } from '../services/userService';
import { bootstrapFcmToken, unregisterCurrentPushDevice } from '../services/fcmTokenService';
import locationService from '../services/locationService';
import {
  clearPersistedLocationSharingContext,
  getCareLocationSharingConsent,
  loadSyncedMemberLocationConsent,
  setPersistedLocationSharingConsent,
  subscribeCareLocationConsentChanges,
} from '../utils/geofenceUtils';
import { stopAllPatientLocationTracking } from '../utils/locationTask';
import {
  getEligibleOfflineAuthSnapshot,
  OFFLINE_CACHE_TTLS,
  purgeAllOfflineCaches,
  purgeOfflineCacheForUser,
  readEncryptedUserCache,
  saveOfflineAuthSnapshot,
  setOfflineCacheActiveUser,
  updateOfflineAuthSnapshotFields,
  writeEncryptedUserCache,
  type OfflineAuthSnapshot,
  type OfflineCachedEmergencyContact,
} from '../utils/offlineCache';

// ─── Types ────────────────────────────────────────────────────────────────────

export type AuthStatus =
  | 'loading'           // Checking stored tokens on app start
  | 'unauthenticated'   // No valid Firebase session
  | 'no_role'           // Firebase session exists, but no DB record yet / needs onboarding
  | 'no_profile'        // Has role but profile setup not completed
  | 'authenticated';    // Fully authenticated and onboarded

export type AuthUser = {
  id:                  string;
  phone:               string;
  name:                string;
  role:                UserRoleType | 'NEW_USER';
  photo_url?:          string;
  preferred_language?: string;
  app_locale?:         string;
  city?:               string;
  date_of_birth?:      string;
  gender?:             string;
  suppress_early_routine_confirmation?: boolean;
};

export type RefreshUserResult = {
  status: AuthStatus | null;
  error?: string;
};

type AuthContextValue = {
  status:               AuthStatus;
  user:                 AuthUser | null;
  firebaseUser:         FirebaseAuthTypes.User | null;
  careContext:          CareContext | null;
  activeRole:           UserRoleType | 'NEW_USER' | null;
  networkError:         boolean;
  networkErrorMessage?: string | null;
  isRetrying:           boolean;
  isOfflineMode:        boolean;
  offlineAvailable:     boolean;
  offlineCachedAt:      number | null;
  offlineEmergencyContact: OfflineCachedEmergencyContact | null;
  suppressEarlyRoutineConfirmation: boolean;
  appLocale:            ReleasedAppLocale;
  changeAppLocale:      (nextLocale: string) => Promise<ReleasedAppLocale>;
  postOnboardingRoute:  'CaregiverProfileEditScreen' | 'CaregiverServicesScreen' | null;
  setPostOnboardingRoute: (route: 'CaregiverProfileEditScreen' | 'CaregiverServicesScreen' | null) => void;
  consumePostOnboardingRoute: () => 'CaregiverProfileEditScreen' | 'CaregiverServicesScreen' | null;
  retryAuth:            () => Promise<void>;
  refreshUser:          (force?: boolean) => Promise<RefreshUserResult>;
  enterOfflineMode:     () => Promise<boolean>;
  setSuppressEarlyRoutineConfirmation: (value: boolean) => Promise<void>;
  cacheEmergencyContactSnapshot: (contact: Partial<OfflineCachedEmergencyContact>) => Promise<void>;
  login:                (user: AuthUser, careCtx?: CareContext, role?: UserRoleType) => void;
  logout:               () => void;
  setStatus:            (s: AuthStatus) => void;
  updateUser:           (patch: Partial<AuthUser>) => void;
};

// ─── Context ──────────────────────────────────────────────────────────────────

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// ─── Provider ─────────────────────────────────────────────────────────────────

const isKnownAppRole = (role: unknown): role is UserRoleType =>
  role === 'PATIENT' || role === 'FAMILY' || role === 'CAREGIVER';

const REVOKED_FIREBASE_CODES = new Set([
  'auth/user-disabled',
  'auth/user-not-found',
  'auth/user-token-expired',
  'auth/invalid-user-token',
]);

const sameEmergencyContact = (
  a: OfflineCachedEmergencyContact | null,
  b: OfflineCachedEmergencyContact | null,
): boolean =>
  a === b ||
  Boolean(
    a &&
      b &&
      (a.emergency_contact_name ?? null) === (b.emergency_contact_name ?? null) &&
      (a.emergency_contact_phone ?? null) === (b.emergency_contact_phone ?? null) &&
      (a.emergency_contact_relation ?? null) === (b.emergency_contact_relation ?? null),
  );

const sameJsonValue = <T,>(prev: T, next: T): boolean => {
  if (prev === next) return true;
  if (!prev || !next) return false;
  try {
    return JSON.stringify(prev) === JSON.stringify(next);
  } catch {
    return false;
  }
};

const SESSION_COALESCE_MS = 2500;

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [status,              setStatus]              = useState<AuthStatus>('loading');
  const [user,                setUser]                = useState<AuthUser | null>(null);
  const [firebaseUser,        setFirebaseUser]        = useState<FirebaseAuthTypes.User | null>(null);
  const [careContext,         setCareContext]         = useState<CareContext | null>(null);
  const [activeRole,          setActiveRole]          = useState<UserRoleType | 'NEW_USER' | null>(null);
  const [networkError,        setNetworkError]        = useState(false);
  const [networkErrorMessage, setNetworkErrorMessage] = useState<string | null>(null);
  const [isRetrying,          setIsRetrying]          = useState(false);
  const [isOfflineMode,       setIsOfflineMode]       = useState(false);
  const [offlineAvailable,    setOfflineAvailable]    = useState(false);
  const [offlineCachedAt,     setOfflineCachedAt]     = useState<number | null>(null);
  const [offlineEmergencyContact, setOfflineEmergencyContact] = useState<OfflineCachedEmergencyContact | null>(null);
  const [appLocale,           setAppLocale]           = useState<ReleasedAppLocale>(() => getActiveAppLocale());
  const [postOnboardingRoute, setPostOnboardingRoute] = useState<'CaregiverProfileEditScreen' | 'CaregiverServicesScreen' | null>(null);
  const postOnboardingRouteRef = useRef<'CaregiverProfileEditScreen' | 'CaregiverServicesScreen' | null>(null);
  postOnboardingRouteRef.current = postOnboardingRoute;
  const consumePostOnboardingRoute = useCallback(() => {
    const r = postOnboardingRouteRef.current;
    postOnboardingRouteRef.current = null;
    setPostOnboardingRoute(null);
    return r;
  }, []);
  const resolutionSeq = useRef(0);
  const offlineSnapshotRef = useRef<OfflineAuthSnapshot | null>(null);
  const lastResolvedUserIdRef = useRef<string | null>(null);
  const lastFirebaseUidRef = useRef<string | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  const careContextRef = useRef<CareContext | null>(null);
  const offlineEmergencyContactRef = useRef<OfflineCachedEmergencyContact | null>(null);
  const isRetryingRef = useRef(false);
  const inFlightResolveRef = useRef<{ uid: string; promise: Promise<RefreshUserResult> } | null>(null);
  const lastResolveResultRef = useRef<{ uid: string; at: number; result: RefreshUserResult } | null>(null);
  const mountedRef = useRef(true);

  userRef.current = user;
  careContextRef.current = careContext;
  offlineEmergencyContactRef.current = offlineEmergencyContact;
  isRetryingRef.current = isRetrying;

  useEffect(() => {
    mountedRef.current = true;
    const onLanguageChanged = (lng: string) => {
      if (!mountedRef.current) return;
      setAppLocale(getActiveAppLocale());
      void bootstrapLocalNotifications(Boolean(lng)).catch(() => {});
    };
    i18n.on('languageChanged', onLanguageChanged);
    return () => {
      mountedRef.current = false;
      i18n.off('languageChanged', onLanguageChanged);
      resolutionSeq.current++;
      inFlightResolveRef.current = null;
    };
  }, []);

  const resolveSession = useCallback(async (fbUser: FirebaseAuthTypes.User, force = false): Promise<RefreshUserResult> => {
    if (!force && inFlightResolveRef.current?.uid === fbUser.uid) {
      return inFlightResolveRef.current.promise;
    }
    const recent = lastResolveResultRef.current;
    if (!force && recent && recent.uid === fbUser.uid && Date.now() - recent.at < SESSION_COALESCE_MS) {
      return recent.result;
    }

    const currentSeq = ++resolutionSeq.current;
    const run = (async (): Promise<RefreshUserResult> => {
    try {
      console.log('[AUTH] GET /users/me started');
      const response = await getMe();
      if (currentSeq !== resolutionSeq.current) return { status: null };
      console.log('[AUTH] GET /users/me succeeded');
      const resData = (response.data as any)?.data || response.data;
      const dbUser = resData?.user || resData;
      const resActiveRole = resData?.activeRole || dbUser?.role;
      const resCareContext = resData?.careContext || null;

      // Account switched on device: invalidate session cache fence and purge prior user's caches cleanly
      if (lastResolvedUserIdRef.current && dbUser?.id && lastResolvedUserIdRef.current !== dbUser.id) {
        setOfflineCacheActiveUser(null);
        void purgeOfflineCacheForUser(lastResolvedUserIdRef.current, lastFirebaseUidRef.current);
      }

      // Fail closed for missing user row or unknown/malformed role
      const roleCandidate =
        resActiveRole && resActiveRole !== 'NEW_USER' ? resActiveRole : dbUser?.role;
      if (!dbUser?.id || !isKnownAppRole(roleCandidate)) {
        setOfflineCacheActiveUser(null);
        void purgeOfflineCacheForUser(dbUser?.id ?? lastResolvedUserIdRef.current, fbUser.uid);
        offlineSnapshotRef.current = null;
        setUser(null);
        setCareContext(null);
        setActiveRole(null);
        setIsOfflineMode(false);
        setOfflineAvailable(false);
        setOfflineCachedAt(null);
        setOfflineEmergencyContact(null);
        setNetworkError(false);
        setNetworkErrorMessage(null);
        console.log('[AUTH] Status transition -> no_role');
        setStatus('no_role');
        return { status: 'no_role' };
      }

      const profiles = resCareContext?.profiles || {};
      const hasRoleProfile =
        roleCandidate === 'PATIENT'
          ? Boolean(profiles.hasPatientProfile)
          : roleCandidate === 'CAREGIVER'
            ? Boolean(profiles.hasCaregiverProfile)
            : Boolean(profiles.hasFamilyProfile);

      // Use authoritative role-specific profile completion rather than name alone
      const isProfileComplete =
        hasRoleProfile &&
        Boolean(dbUser.name && String(dbUser.name).trim()) &&
        (dbUser.onboarding_complete !== false || Boolean(profiles.profileSubmitted));

      const suppressEarly = Boolean(
        resCareContext?.preferences?.suppressEarlyRoutineConfirmation ??
          dbUser.suppress_early_routine_confirmation,
      );

      if (!isProfileComplete) {
        const syncedNoProfileLocale = await syncAccountLocaleOnSession(
          dbUser.id,
          dbUser.app_locale ?? resCareContext?.preferences?.appLocale ?? null,
          async (locale) => {
            await updateMe({ app_locale: locale });
          },
        );
        if (currentSeq !== resolutionSeq.current || getAuth().currentUser?.uid !== fbUser.uid) {
          return { status: null };
        }
        setAppLocale(syncedNoProfileLocale);
        setOfflineCacheActiveUser(null);
        void purgeOfflineCacheForUser(dbUser.id, fbUser.uid);
        offlineSnapshotRef.current = null;
        setUser({
          id:        dbUser.id,
          phone:     dbUser.phone || fbUser.phoneNumber || '',
          name:      dbUser.name || '',
          role:      roleCandidate,
          photo_url: dbUser.photo_url || undefined,
          preferred_language: resolveLanguageCode(dbUser.preferred_language),
          app_locale: syncedNoProfileLocale,
          suppress_early_routine_confirmation: suppressEarly,
        });
        setCareContext(resCareContext);
        setActiveRole(roleCandidate);
        setIsOfflineMode(false);
        setOfflineAvailable(false);
        setOfflineCachedAt(null);
        setOfflineEmergencyContact(null);
        setNetworkError(false);
        setNetworkErrorMessage(null);
        console.log('[AUTH] Status transition -> no_profile');
        setStatus('no_profile');
        return { status: 'no_profile' };
      }

      const syncedAccountLocale = await syncAccountLocaleOnSession(
        dbUser.id,
        dbUser.app_locale ?? resCareContext?.preferences?.appLocale ?? null,
        async (locale) => {
          await updateMe({ app_locale: locale });
        },
      );
      if (!mountedRef.current || currentSeq !== resolutionSeq.current || getAuth().currentUser?.uid !== fbUser.uid) {
        return { status: null };
      }
      setAppLocale(syncedAccountLocale);

      const resolvedUser: AuthUser = {
        id:                  dbUser.id,
        phone:               dbUser.phone || fbUser.phoneNumber || '',
        name:                String(dbUser.name).trim(),
        role:                roleCandidate,
        photo_url:           dbUser.photo_url || undefined,
        preferred_language:  resolveLanguageCode(dbUser.preferred_language),
        app_locale:          syncedAccountLocale,
        city:                dbUser.city || undefined,
        date_of_birth:       dbUser.date_of_birth || undefined,
        gender:              dbUser.gender || undefined,
        suppress_early_routine_confirmation: suppressEarly,
      };
      lastResolvedUserIdRef.current = resolvedUser.id;
      lastFirebaseUidRef.current = fbUser.uid;
      if (!mountedRef.current) return { status: null };
      setUser((prev) => (sameJsonValue(prev, resolvedUser) ? prev : resolvedUser));
      setCareContext((prev) => (sameJsonValue(prev, resCareContext) ? prev : resCareContext));
      setActiveRole((prev) => (prev === roleCandidate ? prev : roleCandidate));
      setNetworkError(false);
      setNetworkErrorMessage(null);
      setIsOfflineMode(false);
      setOfflineAvailable(false);
      setOfflineCachedAt(null);

      // Persist limited encrypted offline session & emergency contact strictly for authenticated PATIENTs
      if (resolvedUser.role === 'PATIENT') {
        const sessionEpoch = setOfflineCacheActiveUser(resolvedUser.id);
        const verifiedAtMs = Date.now();
        void (async () => {
          if (!mountedRef.current || currentSeq !== resolutionSeq.current || getAuth().currentUser?.uid !== fbUser.uid) return;
          const cachedContact =
            (await readEncryptedUserCache<OfflineCachedEmergencyContact>(resolvedUser.id, 'emergency_contact'))?.value ??
            offlineEmergencyContactRef.current;
          if (!mountedRef.current || currentSeq !== resolutionSeq.current || getAuth().currentUser?.uid !== fbUser.uid) return;
          await saveOfflineAuthSnapshot(
            {
              firebaseUid: fbUser.uid,
              user: {
                ...resolvedUser,
                role: 'PATIENT',
              },
              careContext: resCareContext,
              emergencyContact: cachedContact ?? null,
              verifiedAt: verifiedAtMs,
            },
            verifiedAtMs,
            { sessionEpoch },
          );

          try {
            const profRes = await getPatientProfile(resolvedUser.id);
            const prof = profRes?.data?.data?.profile ?? profRes?.data?.profile ?? profRes?.data?.data;
            if (prof && mountedRef.current && currentSeq === resolutionSeq.current && getAuth().currentUser?.uid === fbUser.uid) {
              const contactSnapshot: OfflineCachedEmergencyContact = {
                emergency_contact_name: prof.emergency_contact_name || null,
                emergency_contact_phone: prof.emergency_contact_phone || null,
                emergency_contact_relation: prof.emergency_contact_relation || null,
                updatedAt: new Date().toISOString(),
              };
              setOfflineEmergencyContact((prev) =>
                sameEmergencyContact(prev, contactSnapshot) ? prev : contactSnapshot,
              );
              await writeEncryptedUserCache(
                resolvedUser.id,
                'emergency_contact',
                contactSnapshot,
                OFFLINE_CACHE_TTLS.EMERGENCY_PROFILE_MS,
                Date.now(),
                { sessionEpoch },
              );
              await updateOfflineAuthSnapshotFields(
                fbUser.uid,
                resolvedUser.id,
                (prev) => ({
                  ...prev,
                  emergencyContact: contactSnapshot,
                }),
                Date.now(),
                { sessionEpoch },
              );
            }
          } catch {
            // Preserve existing cached contact on failure
          }
        })();
      } else {
        setOfflineCacheActiveUser(null);
        offlineSnapshotRef.current = null;
        setOfflineEmergencyContact((prev) => (prev === null ? prev : null));
        void purgeOfflineCacheForUser(resolvedUser.id, fbUser.uid);
      }

      // Connect socket (re-check session generation and Firebase identity after async token retrieval)
      try {
        const token = await fbUser.getIdToken();
        if (currentSeq !== resolutionSeq.current) return { status: null };
        if (getAuth().currentUser?.uid !== fbUser.uid) return { status: null };
        if (token) connectSocket(token);
      } catch {
        if (currentSeq !== resolutionSeq.current) return { status: null };
        console.warn('[AuthContext] Failed to resolve token for socket connection');
      }

      if (currentSeq !== resolutionSeq.current) return { status: null };
      if (getAuth().currentUser?.uid !== fbUser.uid) return { status: null };

      // Resolve persisted consent BEFORE transitioning to authenticated so
      // PatientHomeScreen & the authoritative tracker never observe a startup race.
      if (resolvedUser.role === 'PATIENT') {
        const sharingEnabled = resCareContext?.profiles?.locationSharingEnabled === true;
        await setPersistedLocationSharingConsent(sharingEnabled, resolvedUser.id);
        if (!sharingEnabled) {
          await stopAllPatientLocationTracking();
        }
      } else {
        await setPersistedLocationSharingConsent(false, resolvedUser.id);
        await stopAllPatientLocationTracking();
      }

      if (currentSeq !== resolutionSeq.current) return { status: null };
      if (getAuth().currentUser?.uid !== fbUser.uid) return { status: null };
      console.log('[AUTH] Status transition -> authenticated');
      setStatus('authenticated');
      void (async () => {
        await bootstrapFcmToken({
          requestPermission: false,
          shouldAbort: () =>
            currentSeq !== resolutionSeq.current || getAuth().currentUser?.uid !== fbUser.uid,
        });
      })();
      return { status: 'authenticated' };
    } catch (err: any) {
      if (currentSeq !== resolutionSeq.current) return { status: null };
      const httpStatus = err?.response?.status;
      const errCode = String(err?.code || '');
      const backendCode = String(err?.response?.data?.error?.code || '');

      // True 404: Firebase user exists, but no DB user account exists anymore
      if (httpStatus === 404) {
        console.log('[AuthContext] User not in DB (404) — purging offline cache & directing to onboarding');
        setOfflineCacheActiveUser(null);
        void purgeOfflineCacheForUser(lastResolvedUserIdRef.current, fbUser.uid);
        offlineSnapshotRef.current = null;
        setUser(null);
        setCareContext(null);
        setActiveRole(null);
        setIsOfflineMode(false);
        setOfflineAvailable(false);
        setOfflineCachedAt(null);
        setOfflineEmergencyContact(null);
        setNetworkError(false);
        setNetworkErrorMessage(null);
        setStatus('no_role');
        return { status: 'no_role' };
      }

      // Invalid credentials or revoked access (401 / 403 / Firebase token revoked/disabled)
      if (
        httpStatus === 401 ||
        httpStatus === 403 ||
        REVOKED_FIREBASE_CODES.has(errCode) ||
        backendCode === 'UNAUTHENTICATED' ||
        backendCode === 'ACCOUNT_DELETED' ||
        backendCode === 'ACCESS_DENIED'
      ) {
        console.warn(`[AUTH] Credentials rejected or revoked (http=${httpStatus}, code=${errCode}/${backendCode}) — purging private caches`);
        setOfflineCacheActiveUser(null);
        void purgeOfflineCacheForUser(lastResolvedUserIdRef.current, fbUser.uid);
        void clearPersistedLocationSharingContext();
        void stopAllPatientLocationTracking();
        clearFirebaseTokenResolver();
        disconnectSocket();
        offlineSnapshotRef.current = null;
        setUser(null);
        setCareContext(null);
        setActiveRole(null);
        setIsOfflineMode(false);
        setOfflineAvailable(false);
        setOfflineCachedAt(null);
        setOfflineEmergencyContact(null);
        setNetworkError(false);
        setNetworkErrorMessage(null);
        try {
          if (getAuth().currentUser) {
            await signOut(getAuth());
          }
        } catch {}
        setStatus('unauthenticated');
        return { status: 'unauthenticated', error: 'Your session expired or access was revoked. Please sign in again.' };
      }

      // Distinguish transient network / server failures from credential rejection
      const errMsg = err?.response?.data?.error?.message || err?.message || 'Unknown error';
      console.warn(`[AUTH] GET /users/me network/server failure: status=${httpStatus}, code=${errCode}, message=${errMsg}`);

      let errorMsg = 'Could not connect to SureStep server.';
      if (httpStatus) {
        errorMsg = `Server error (${httpStatus}).`;
      } else if (errCode === 'ECONNABORTED' || errMsg?.includes('timeout')) {
        errorMsg = 'Connection timed out.';
      } else if (errMsg) {
        errorMsg = errMsg;
      }

      setNetworkError(true);
      setNetworkErrorMessage(errorMsg);

      // Check encrypted offline eligibility for previously authenticated PATIENT
      const eligibleSnap = await getEligibleOfflineAuthSnapshot(fbUser.uid);
      if (currentSeq !== resolutionSeq.current) return { status: null };
      offlineSnapshotRef.current = eligibleSnap;
      setOfflineAvailable(Boolean(eligibleSnap));

      // Keep authenticated patients in limited offline mode if already active; otherwise allow Retry or Use Offline
      setStatus((prev) => {
        if (prev === 'authenticated') {
          setIsOfflineMode(true);
          return 'authenticated';
        }
        return 'loading';
      });
      return { status: 'loading', error: errorMsg };
    }
    })();
    inFlightResolveRef.current = { uid: fbUser.uid, promise: run };
    try {
      const result = await run;
      if (result.status !== null && currentSeq === resolutionSeq.current && mountedRef.current) {
        lastResolveResultRef.current = { uid: fbUser.uid, at: Date.now(), result };
      }
      return result;
    } finally {
      if (inFlightResolveRef.current?.promise === run) {
        inFlightResolveRef.current = null;
      }
    }
  }, []);

  const enterOfflineMode = useCallback(async (): Promise<boolean> => {
    const authInstance = getAuth();
    const fbUser = authInstance.currentUser;
    if (!fbUser) return false;

    const snap = offlineSnapshotRef.current ?? (await getEligibleOfflineAuthSnapshot(fbUser.uid));
    if (!snap || snap.firebaseUid !== fbUser.uid || snap.user.role !== 'PATIENT') {
      setOfflineAvailable(false);
      return false;
    }

    lastResolvedUserIdRef.current = snap.user.id;
    lastFirebaseUidRef.current = fbUser.uid;
    setOfflineCacheActiveUser(snap.user.id);
    setUser(snap.user);
    setCareContext(snap.careContext as CareContext);
    setActiveRole('PATIENT');
    setOfflineCachedAt(snap.verifiedAt);
    setOfflineEmergencyContact(snap.emergencyContact ?? null);
    const offlineLocale = await syncAccountLocaleOnSession(
      snap.user.id,
      snap.user.app_locale ?? snap.careContext?.preferences?.appLocale ?? null,
      async () => {},
    );
    setAppLocale(offlineLocale);
    setIsOfflineMode(true);
    setNetworkError(true);
    const sharingEnabled = snap.careContext?.profiles?.locationSharingEnabled === true;
    await setPersistedLocationSharingConsent(sharingEnabled, snap.user.id);
    if (!sharingEnabled) {
      await stopAllPatientLocationTracking();
    }
    setStatus('authenticated');
    return true;
  }, []);

  const setSuppressEarlyRoutineConfirmation = useCallback(async (nextVal: boolean) => {
    setUser((prev) => (prev ? { ...prev, suppress_early_routine_confirmation: nextVal } : prev));
    setCareContext((prev) =>
      prev
        ? {
            ...prev,
            preferences: { suppressEarlyRoutineConfirmation: nextVal },
          }
        : prev,
    );
    const fbUid = getAuth().currentUser?.uid;
    const currentUser = userRef.current;
    const currentCareCtx = careContextRef.current;
    if (currentUser?.id && currentUser.role === 'PATIENT' && fbUid && currentCareCtx) {
      void updateOfflineAuthSnapshotFields(fbUid, currentUser.id, (prev) => ({
        ...prev,
        user: { ...prev.user, role: 'PATIENT', suppress_early_routine_confirmation: nextVal },
        careContext: {
          ...prev.careContext,
          preferences: { suppressEarlyRoutineConfirmation: nextVal },
        },
        emergencyContact: offlineEmergencyContactRef.current ?? prev.emergencyContact,
      }));
    }
    try {
      await updateMyPreferences({ suppressEarlyRoutineConfirmation: nextVal });
    } catch (err) {
      console.warn('[AuthContext] Failed syncing confirmation preference to server:', err);
    }
  }, []);

  const cacheEmergencyContactSnapshot = useCallback(async (contact: Partial<OfflineCachedEmergencyContact>) => {
    if (!user?.id || user.role !== 'PATIENT') return;
    const next: OfflineCachedEmergencyContact = {
      emergency_contact_name: contact.emergency_contact_name ?? null,
      emergency_contact_phone: contact.emergency_contact_phone ?? null,
      emergency_contact_relation: contact.emergency_contact_relation ?? null,
      updatedAt: new Date().toISOString(),
    };
    setOfflineEmergencyContact(next);
    await writeEncryptedUserCache(user.id, 'emergency_contact', next, OFFLINE_CACHE_TTLS.EMERGENCY_PROFILE_MS);
    const fbUid = getAuth().currentUser?.uid;
    if (fbUid) {
      void updateOfflineAuthSnapshotFields(fbUid, user.id, (prev) => ({
        ...prev,
        emergencyContact: next,
      }));
    }
  }, [user?.id, user?.role]);

  const changeAppLocale = useCallback(async (nextLocale: string): Promise<ReleasedAppLocale> => {
    const activeUserId = userRef.current?.id;
    const activeFbUid = getAuth().currentUser?.uid ?? null;
    if (!activeUserId) {
      return appLocale;
    }

    const updated = await changeAuthenticatedAppLocale(
      activeUserId,
      nextLocale,
      async (locale) => {
        // Strictly send app_locale only — never overwrite preferred_language or spoken languages
        await updateMe({ app_locale: locale });
      },
      () => lastResolvedUserIdRef.current === activeUserId && getAuth().currentUser?.uid === activeFbUid,
    );

    if (lastResolvedUserIdRef.current === activeUserId) {
      setAppLocale(updated);
      setUser((prev) => (prev && prev.id === activeUserId ? { ...prev, app_locale: updated } : prev));
      setCareContext((prev) =>
        prev
          ? {
              ...prev,
              preferences: {
                suppressEarlyRoutineConfirmation: Boolean(prev.preferences?.suppressEarlyRoutineConfirmation),
                appLocale: updated,
              },
            }
          : prev,
      );
      if (userRef.current?.role === 'PATIENT' && activeFbUid) {
        void updateOfflineAuthSnapshotFields(activeFbUid, activeUserId, (prev) => ({
          ...prev,
          user: { ...prev.user, app_locale: updated },
          careContext: {
            ...prev.careContext,
            preferences: {
              suppressEarlyRoutineConfirmation: Boolean(prev.careContext?.preferences?.suppressEarlyRoutineConfirmation),
              appLocale: updated,
            },
          },
        }));
      }
    }
    return updated;
  }, [appLocale]);

  const retryAuth = useCallback(async () => {
    const authInstance = getAuth();
    if (authInstance.currentUser) {
      setIsRetrying(true);
      try {
        await resolveSession(authInstance.currentUser, true);
      } finally {
        if (mountedRef.current) setIsRetrying(false);
      }
    }
  }, [resolveSession]);

  const refreshUser = useCallback(async (force = false): Promise<RefreshUserResult> => {
    const authInstance = getAuth();
    if (authInstance.currentUser) {
      return await resolveSession(authInstance.currentUser, force);
    }
    return { status: null, error: 'No active Firebase session.' };
  }, [resolveSession]);

  useEffect(() => {
    // onAuthStateChanged fires once immediately with the persisted session (or null)
    // and then whenever sign-in / sign-out happens.
    const authInstance = getAuth();
    const unsubscribe = onAuthStateChanged(authInstance, async (fbUser) => {
      if (!mountedRef.current) return;
      if (!fbUser) {
        resolutionSeq.current++;
        inFlightResolveRef.current = null;
        lastResolveResultRef.current = null;
        setOfflineCacheActiveUser(null);
        // Signed out — purge private encrypted caches and stop background patient location context
        const prevUserId = lastResolvedUserIdRef.current;
        const prevUid = lastFirebaseUidRef.current;
        lastResolvedUserIdRef.current = null;
        lastFirebaseUidRef.current = null;
        offlineSnapshotRef.current = null;
        clearFirebaseTokenResolver();
        disconnectSocket();
        setFirebaseUser(null);
        setUser(null);
        setCareContext(null);
        setActiveRole(null);
        setNetworkError(false);
        setNetworkErrorMessage(null);
        setIsRetrying(false);
        setIsOfflineMode(false);
        setOfflineAvailable(false);
        setOfflineCachedAt(null);
        setOfflineEmergencyContact(null);
        setStatus('unauthenticated');
        void restoreGuestAppLocale().then((loc) => {
          if (mountedRef.current) setAppLocale(loc);
        }).catch(() => {});
        void (prevUserId || prevUid ? purgeOfflineCacheForUser(prevUserId, prevUid) : purgeAllOfflineCaches());
        void clearPersistedLocationSharingContext();
        void stopAllPatientLocationTracking();
        return;
      }

      if (lastFirebaseUidRef.current && lastFirebaseUidRef.current !== fbUser.uid) {
        setOfflineCacheActiveUser(null);
        void purgeOfflineCacheForUser(lastResolvedUserIdRef.current, lastFirebaseUidRef.current);
      }
      lastFirebaseUidRef.current = fbUser.uid;

      // Signed in — wire up the Axios token resolver so every request carries
      // a fresh Firebase ID token automatically.
      setFirebaseUser(fbUser);
      const resolver = () => getIdToken(fbUser);
      setFirebaseTokenResolver(resolver);
      setSocketTokenResolver(resolver);

      // Now resolve the user's DB profile + care context from backend
      await resolveSession(fbUser);
    });

    return unsubscribe; // Clean up the listener on unmount
  }, [resolveSession]);

  const login = useCallback(async (authUser: AuthUser, careCtx?: CareContext, role?: UserRoleType) => {
    const currentSeq = ++resolutionSeq.current;
    const expectedUid = getAuth().currentUser?.uid ?? null;
    setUser(authUser);
    if (careCtx) setCareContext(careCtx);
    if (role) setActiveRole(role);
    try {
      const fbUser = getAuth().currentUser;
      if (fbUser) {
        const token = await fbUser.getIdToken();
        if (currentSeq !== resolutionSeq.current) return;
        if (getAuth().currentUser?.uid !== expectedUid) return;
        if (token) connectSocket(token);
      }
    } catch (err) {
      if (currentSeq !== resolutionSeq.current) return;
      console.warn('[AuthContext] Failed to connect socket on login:', err);
    }
    if (currentSeq !== resolutionSeq.current) return;
    if (expectedUid && getAuth().currentUser?.uid !== expectedUid) return;
    if (authUser.role === 'PATIENT') {
      const sharingEnabled = careCtx?.profiles?.locationSharingEnabled === true;
      await setPersistedLocationSharingConsent(sharingEnabled, authUser.id);
      if (!sharingEnabled) {
        await stopAllPatientLocationTracking();
      }
    } else {
      await setPersistedLocationSharingConsent(false, authUser.id);
      await stopAllPatientLocationTracking();
    }
    if (currentSeq !== resolutionSeq.current) return;
    if (expectedUid && getAuth().currentUser?.uid !== expectedUid) return;
    setNetworkError(false);
    setStatus('authenticated');
  }, []);

  const logout = useCallback(async () => {
    resolutionSeq.current++;
    postOnboardingRouteRef.current = null;
    setPostOnboardingRoute(null);
    setOfflineCacheActiveUser(null);
    const userIdToPurge = user?.id ?? lastResolvedUserIdRef.current;
    const uidToPurge = firebaseUser?.uid ?? lastFirebaseUidRef.current;
    // Unregister only this physical device BEFORE Firebase signOut clears the auth bearer token
    try {
      await Promise.race([
        unregisterCurrentPushDevice(),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    } catch {
      // Offline/transient failure: never assume server binding was revoked
    }
    try {
      const authInstance = getAuth();
      if (authInstance.currentUser) {
        await signOut(authInstance);
      }
    } catch (err) {
      console.error('[AuthContext] Sign out error:', err);
    } finally {
      lastResolvedUserIdRef.current = null;
      lastFirebaseUidRef.current = null;
      inFlightResolveRef.current = null;
      lastResolveResultRef.current = null;
      offlineSnapshotRef.current = null;
      clearFirebaseTokenResolver();
      disconnectSocket();
      setFirebaseUser(null);
      setUser(null);
      setCareContext(null);
      setActiveRole(null);
      setNetworkError(false);
      setNetworkErrorMessage(null);
      setIsRetrying(false);
      setIsOfflineMode(false);
      setOfflineAvailable(false);
      setOfflineCachedAt(null);
      setOfflineEmergencyContact(null);
      setStatus('unauthenticated');
      void restoreGuestAppLocale().then((loc) => {
        if (mountedRef.current) setAppLocale(loc);
      }).catch(() => {});
      // Purge all private encrypted caches on explicit logout
      void (userIdToPurge || uidToPurge
        ? purgeOfflineCacheForUser(userIdToPurge, uidToPurge)
        : purgeAllOfflineCaches());
      // Stop patient background location and clear persisted consent context on logout
      void clearPersistedLocationSharingContext();
      void stopAllPatientLocationTracking();
    }
  }, [user?.id, firebaseUser?.uid]);

  const updateUser = useCallback((patch: Partial<AuthUser>) => {
    setUser((prev) => {
      if (!prev) return null;
      return { ...prev, ...patch };
    });
  }, []);

  // Live capability & Care Circle sync for Patients
  useEffect(() => {
    if (status !== 'authenticated' || !user || user.role !== 'PATIENT') {
      return;
    }

    const socket = getSocket();
    if (!socket) return;

    const handleCapabilitySync = () => {
      void refreshUser(true);
    };

    const events = [
      'patient:capabilities_updated',
      'circle:join_reviewed',
      'circle:member_removed',
      'circle:member_left',
      'circle:terminated',
    ];
    events.forEach((ev) => socket.on(ev, handleCapabilitySync));
    return () => {
      events.forEach((ev) => socket.off(ev, handleCapabilitySync));
    };
  }, [status, user?.id, user?.role, refreshUser]);

  // Automatically revalidate identity & permissions when connectivity returns during offline mode
  const offlineUid = firebaseUser?.uid ?? null;
  useEffect(() => {
    if (!isOfflineMode || !offlineUid) return;

    const triggerRevalidation = () => {
      const currentFb = getAuth().currentUser;
      if (currentFb && !isRetryingRef.current) {
        void resolveSession(currentFb, true);
      }
    };

    const unsubNet = NetInfo.addEventListener((netState) => {
      if (netState.isConnected && netState.isInternetReachable !== false) {
        triggerRevalidation();
      }
    });
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void NetInfo.fetch().then((s) => {
          if (s.isConnected && s.isInternetReachable !== false) {
            triggerRevalidation();
          }
        });
      }
    });

    return () => {
      unsubNet();
      appSub.remove();
    };
  }, [isOfflineMode, offlineUid, resolveSession]);

  // Retry any offline app_locale update when connectivity resumes for the active authenticated user
  useEffect(() => {
    const activeUid = user?.id ?? null;
    if (!activeUid) return;

    const flush = () => {
      void flushPendingAccountLocaleSync(
        activeUid,
        async (locale) => {
          await updateMe({ app_locale: locale });
        },
        () => lastResolvedUserIdRef.current === activeUid,
      );
    };

    const unsubNet = NetInfo.addEventListener((netState) => {
      if (netState.isConnected && netState.isInternetReachable !== false) {
        flush();
      }
    });
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void NetInfo.fetch().then((s) => {
          if (s.isConnected && s.isInternetReachable !== false) {
            flush();
          }
        });
      }
    });

    return () => {
      unsubNet();
      appSub.remove();
    };
  }, [user?.id]);

  // Caregiver and Family location watching — strictly requires explicit per-account opt-in consent
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id || (user.role !== 'CAREGIVER' && user.role !== 'FAMILY')) {
      return;
    }

    const activeUserId = user.id;
    let sub: Location.LocationSubscription | null = null;
    let isCleaningUp = false;

    const stopWatching = () => {
      try {
        sub?.remove();
      } catch {
        // Ignore teardown race
      }
      sub = null;
    };

    const startWatching = async () => {
      try {
        if (sub || isCleaningUp) return;
        const hasExplicitConsent = await loadSyncedMemberLocationConsent(activeUserId);
        if (!hasExplicitConsent || isCleaningUp || sub) {
          return;
        }

        const { status: fgStatus } = await Location.requestForegroundPermissionsAsync();
        if (fgStatus !== 'granted') {
          console.warn('[AuthContext] Foreground location permission denied for', user.role);
          return;
        }

        if (isCleaningUp || sub) return;

        sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 30000,
            distanceInterval: 10,
          },
          async (loc) => {
            if (isCleaningUp) return;
            if (!(await getCareLocationSharingConsent(activeUserId))) {
              stopWatching();
              return;
            }
            try {
              let batteryPct: number | undefined;
              const batteryLevel = await Battery.getBatteryLevelAsync().catch(() => -1);
              if (batteryLevel >= 0) {
                batteryPct = Math.round(batteryLevel * 100);
              }

              await locationService.postPing({
                lat: loc.coords.latitude,
                lng: loc.coords.longitude,
                accuracy_m: loc.coords.accuracy ?? undefined,
                speed_kmh: loc.coords.speed != null && loc.coords.speed >= 0 ? loc.coords.speed * 3.6 : undefined,
                heading: loc.coords.heading ?? undefined,
                battery_pct: batteryPct,
                recorded_at: new Date(loc.timestamp).toISOString(),
                source: 'PHONE',
                consent_granted: true,
              });
            } catch (err) {
              console.warn('[AuthContext] Failed to send location ping:', err);
            }
          }
        );
      } catch (err) {
        console.warn('[AuthContext] Error setting up location watch:', err);
      }
    };

    const unsubscribeConsent = subscribeCareLocationConsentChanges((changedUserId, enabled) => {
      if (changedUserId !== activeUserId || isCleaningUp) return;
      if (!enabled) {
        stopWatching();
      } else {
        void startWatching();
      }
    });

    void startWatching();

    return () => {
      isCleaningUp = true;
      unsubscribeConsent();
      stopWatching();
    };
  }, [status, user?.id, user?.role]);

  const suppressEarlyRoutineConfirmation = Boolean(
    careContext?.preferences?.suppressEarlyRoutineConfirmation ??
      user?.suppress_early_routine_confirmation,
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      firebaseUser,
      careContext,
      activeRole,
      networkError,
      networkErrorMessage,
      isRetrying,
      isOfflineMode,
      offlineAvailable,
      offlineCachedAt,
      offlineEmergencyContact,
      suppressEarlyRoutineConfirmation,
      appLocale,
      changeAppLocale,
      postOnboardingRoute,
      setPostOnboardingRoute,
      consumePostOnboardingRoute,
      retryAuth,
      refreshUser,
      enterOfflineMode,
      setSuppressEarlyRoutineConfirmation,
      cacheEmergencyContactSnapshot,
      login,
      logout,
      setStatus,
      updateUser,
    }),
    [
      status,
      user,
      firebaseUser,
      careContext,
      activeRole,
      networkError,
      networkErrorMessage,
      isRetrying,
      isOfflineMode,
      offlineAvailable,
      offlineCachedAt,
      offlineEmergencyContact,
      suppressEarlyRoutineConfirmation,
      appLocale,
      changeAppLocale,
      postOnboardingRoute,
      setPostOnboardingRoute,
      consumePostOnboardingRoute,
      retryAuth,
      refreshUser,
      enterOfflineMode,
      setSuppressEarlyRoutineConfirmation,
      cacheEmergencyContactSnapshot,
      login,
      logout,
      updateUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// ─── Hook — the ONLY export components use ────────────────────────────────────

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
