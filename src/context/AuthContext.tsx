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
import { getAuth, onAuthStateChanged, signOut, getIdToken, type FirebaseAuthTypes } from '@react-native-firebase/auth';
import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import type { UserRoleType } from '../types/enums';
import type { CareContext } from '../types/api.types';
import { resolveLanguageCode } from '../constants/languages';
import { setFirebaseTokenResolver, clearFirebaseTokenResolver } from '../services/apiClient';
import { connectSocket, disconnectSocket, getSocket, setSocketTokenResolver } from '../services/socketClient';
import { getMe } from '../services/userService';
import { bootstrapFcmToken } from '../services/fcmTokenService';
import { bootstrapExpoPushToken } from '../services/expoPushService';
import locationService from '../services/locationService';
import {
  clearPersistedLocationSharingContext,
  getCareLocationSharingConsent,
  setPersistedLocationSharingConsent,
} from '../utils/geofenceUtils';
import {
  requestBackgroundLocationPermission,
  startBackgroundLocationUpdates,
  stopBackgroundLocationUpdates,
} from '../services/backgroundLocationService';
import { stopBackgroundTracking } from '../utils/locationTask';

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
  city?:               string;
  date_of_birth?:      string;
  gender?:             string;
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
  retryAuth:            () => Promise<void>;
  refreshUser:          () => Promise<RefreshUserResult>;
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

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [status,              setStatus]              = useState<AuthStatus>('loading');
  const [user,                setUser]                = useState<AuthUser | null>(null);
  const [firebaseUser,        setFirebaseUser]        = useState<FirebaseAuthTypes.User | null>(null);
  const [careContext,         setCareContext]         = useState<CareContext | null>(null);
  const [activeRole,          setActiveRole]          = useState<UserRoleType | 'NEW_USER' | null>(null);
  const [networkError,        setNetworkError]        = useState(false);
  const [networkErrorMessage, setNetworkErrorMessage] = useState<string | null>(null);
  const [isRetrying,          setIsRetrying]          = useState(false);
  const resolutionSeq = useRef(0);

  const resolveSession = useCallback(async (fbUser: FirebaseAuthTypes.User): Promise<RefreshUserResult> => {
    const currentSeq = ++resolutionSeq.current;
    try {
      console.log('[AUTH] GET /users/me started');
      const response = await getMe();
      if (currentSeq !== resolutionSeq.current) return { status: null };
      console.log('[AUTH] GET /users/me succeeded');
      const resData = (response.data as any)?.data || response.data;
      const dbUser = resData?.user || resData;
      const resActiveRole = resData?.activeRole || dbUser?.role;
      const resCareContext = resData?.careContext || null;

      // Fail closed for missing user row or unknown/malformed role
      const roleCandidate =
        resActiveRole && resActiveRole !== 'NEW_USER' ? resActiveRole : dbUser?.role;
      if (!dbUser?.id || !isKnownAppRole(roleCandidate)) {
        setUser(null);
        setCareContext(null);
        setActiveRole(null);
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

      if (!isProfileComplete) {
        setUser({
          id:        dbUser.id,
          phone:     dbUser.phone || fbUser.phoneNumber || '',
          name:      dbUser.name || '',
          role:      roleCandidate,
          photo_url: dbUser.photo_url || undefined,
        });
        setCareContext(resCareContext);
        setActiveRole(roleCandidate);
        setNetworkError(false);
        setNetworkErrorMessage(null);
        console.log('[AUTH] Status transition -> no_profile');
        setStatus('no_profile');
        return { status: 'no_profile' };
      }

      const resolvedUser: AuthUser = {
        id:                  dbUser.id,
        phone:               dbUser.phone || fbUser.phoneNumber || '',
        name:                String(dbUser.name).trim(),
        role:                roleCandidate,
        photo_url:           dbUser.photo_url || undefined,
        preferred_language:  resolveLanguageCode(dbUser.preferred_language),
        city:                dbUser.city || undefined,
        date_of_birth:       dbUser.date_of_birth || undefined,
        gender:              dbUser.gender || undefined,
      };
      setUser(resolvedUser);
      setCareContext(resCareContext);
      setActiveRole(roleCandidate);
      setNetworkError(false);
      setNetworkErrorMessage(null);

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
      console.log('[AUTH] Status transition -> authenticated');
      setStatus('authenticated');
      void (async () => {
        if (currentSeq !== resolutionSeq.current) return;
        const fcmRegistered = await bootstrapFcmToken();
        if (currentSeq !== resolutionSeq.current) return;
        if (!fcmRegistered) {
          await bootstrapExpoPushToken();
        }
      })();

      if (resolvedUser.role === 'PATIENT') {
        const sharingEnabled = resCareContext?.profiles?.locationSharingEnabled === true;
        void setPersistedLocationSharingConsent(sharingEnabled, resolvedUser.id);
        if (sharingEnabled) {
          void (async () => {
            const granted = await requestBackgroundLocationPermission();
            if (currentSeq !== resolutionSeq.current) return;
            if (getAuth().currentUser?.uid !== fbUser.uid) return;
            if (granted) await startBackgroundLocationUpdates();
          })();
        } else {
          void stopBackgroundLocationUpdates();
          void stopBackgroundTracking();
        }
      } else {
        void setPersistedLocationSharingConsent(false, resolvedUser.id);
        void stopBackgroundLocationUpdates();
        void stopBackgroundTracking();
      }
      return { status: 'authenticated' };
    } catch (err: any) {
      if (currentSeq !== resolutionSeq.current) return { status: null };
      if (err.response?.status === 404) {
        // True 404: Authenticated with Firebase, but no SureStep user account yet.
        console.log('[AuthContext] User not in DB (404) — directing to onboarding');
        setNetworkError(false);
        setNetworkErrorMessage(null);
        setStatus('no_role');
        return { status: 'no_role' };
      } else {
        const httpStatus = err.response?.status;
        const errCode = err.code;
        const errMsg = err.response?.data?.error?.message || err.message || 'Unknown error';
        console.warn(`[AUTH] GET /users/me failed: status=${httpStatus}, code=${errCode}, message=${errMsg}`);

        // Transient network or server failure (e.g. Render cold start or 500 error)
        let errorMsg = 'Could not connect to SureStep server.';
        if (err.response?.status) {
          errorMsg = `Server error (${err.response.status}).`;
        } else if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
          errorMsg = 'Connection timed out.';
        } else if (err.message) {
          errorMsg = err.message;
        }

        console.warn('[AuthContext] getMe failed with network/server error:', errorMsg);
        setNetworkError(true);
        setNetworkErrorMessage(errorMsg);
        // Do not log user out! If already authenticated, maintain state. Otherwise stay in loading and allow retry.
        setStatus((prev) => (prev === 'authenticated' ? 'authenticated' : 'loading'));
        return { status: 'loading', error: errorMsg };
      }
    }
  }, []);

  const retryAuth = useCallback(async () => {
    const authInstance = getAuth();
    if (authInstance.currentUser) {
      setIsRetrying(true);
      try {
        await resolveSession(authInstance.currentUser);
      } finally {
        setIsRetrying(false);
      }
    }
  }, [resolveSession]);

  const refreshUser = useCallback(async (): Promise<RefreshUserResult> => {
    const authInstance = getAuth();
    if (authInstance.currentUser) {
      return await resolveSession(authInstance.currentUser);
    }
    return { status: null, error: 'No active Firebase session.' };
  }, [resolveSession]);

  useEffect(() => {
    // onAuthStateChanged fires once immediately with the persisted session (or null)
    // and then whenever sign-in / sign-out happens.
    const authInstance = getAuth();
    const unsubscribe = onAuthStateChanged(authInstance, async (fbUser) => {
      if (!fbUser) {
        resolutionSeq.current++;
        // Signed out — clear everything and stop background patient location context
        clearFirebaseTokenResolver();
        disconnectSocket();
        setFirebaseUser(null);
        setUser(null);
        setCareContext(null);
        setActiveRole(null);
        setNetworkError(false);
        setNetworkErrorMessage(null);
        setIsRetrying(false);
        setStatus('unauthenticated');
        void clearPersistedLocationSharingContext();
        void stopBackgroundLocationUpdates();
        void stopBackgroundTracking();
        return;
      }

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
    setNetworkError(false);
    setStatus('authenticated');
  }, []);

  const logout = useCallback(async () => {
    resolutionSeq.current++;
    try {
      const authInstance = getAuth();
      if (authInstance.currentUser) {
        await signOut(authInstance);
      }
    } catch (err) {
      console.error('[AuthContext] Sign out error:', err);
    } finally {
      clearFirebaseTokenResolver();
      disconnectSocket();
      setFirebaseUser(null);
      setUser(null);
      setCareContext(null);
      setActiveRole(null);
      setNetworkError(false);
      setNetworkErrorMessage(null);
      setIsRetrying(false);
      setStatus('unauthenticated');
      // Stop patient background location and clear persisted consent context on logout
      void clearPersistedLocationSharingContext();
      void stopBackgroundLocationUpdates();
      void stopBackgroundTracking();
    }
  }, []);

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
      void refreshUser();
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

  // Caregiver and Family location watching — strictly requires explicit per-account opt-in consent
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id || (user.role !== 'CAREGIVER' && user.role !== 'FAMILY')) {
      return;
    }

    const activeUserId = user.id;
    let sub: Location.LocationSubscription | null = null;
    let isCleaningUp = false;

    const startWatching = async () => {
      try {
        const hasExplicitConsent = await getCareLocationSharingConsent(activeUserId);
        if (!hasExplicitConsent || isCleaningUp) {
          return;
        }

        const { status: fgStatus } = await Location.requestForegroundPermissionsAsync();
        if (fgStatus !== 'granted') {
          console.warn('[AuthContext] Foreground location permission denied for', user.role);
          return;
        }

        if (isCleaningUp) return;

        sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 30000,
            distanceInterval: 10,
          },
          async (loc) => {
            if (isCleaningUp) return;
            if (!(await getCareLocationSharingConsent(activeUserId))) return;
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

    void startWatching();

    return () => {
      isCleaningUp = true;
      if (sub) {
        sub.remove();
      }
    };
  }, [status, user?.id, user?.role]);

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
      retryAuth,
      refreshUser,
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
      retryAuth,
      refreshUser,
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
