/**
 * SureStep — src/context/FamilyContext.tsx
 *
 * Upgraded canonical Family state provider supporting:
 * - Multi-circle tenancy (or State A: No Circle)
 * - Multi-patient support with active patient switching
 * - Canonical Care Circle memberships & 4 delegatable permissions
 * - Real-time socket subscriptions for active patient telemetry
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getSocket } from '../services/socketClient';
import {
  listMyCareCircles,
  listCircleMembers,
  listCirclePatients,
  type CareCircle,
  type CircleMember,
  type CirclePatient,
} from '../services/careCircleService';
import { getFamilyProfile, type FamilyProfile } from '../services/familyService';
import { useAuth } from './AuthContext';

// ─── Context Value ────────────────────────────────────────────────────────────

interface FamilyContextValue {
  circles: CareCircle[];
  activeCircle: CareCircle | null;
  patients: CirclePatient[];
  activePatient: CirclePatient | null;
  patient: CirclePatient | null; // Compatibility alias for activePatient
  careCircle: CircleMember[];
  profile: FamilyProfile | null;
  isLoading: boolean;
  contextError: string | null;
  hasPatient: boolean;
  isOwner: boolean;
  permissions: string[];
  hasPermission: (permissionName: string) => boolean;
  setActivePatientId: (patientId: string) => void;
  setActiveCircleId: (circleId: string) => void;
  refresh: (force?: boolean) => Promise<void>;
  reloadFamilyData: (force?: boolean) => Promise<void>;
  updateLocalPatientState: (patch: Partial<CirclePatient>) => void;
}

export const FamilyContext = createContext<FamilyContextValue>({
  circles: [],
  activeCircle: null,
  patients: [],
  activePatient: null,
  patient: null,
  careCircle: [],
  profile: null,
  isLoading: true,
  contextError: null,
  hasPatient: false,
  isOwner: false,
  permissions: [],
  hasPermission: () => false,
  setActivePatientId: () => {},
  setActiveCircleId: () => {},
  refresh: async () => {},
  reloadFamilyData: async () => {},
  updateLocalPatientState: () => {},
});

export const useFamilyContext = () => useContext(FamilyContext);

// ─── Provider Component ───────────────────────────────────────────────────────

const OWNER_PERMISSIONS = [
  'Manage Member Permissions',
  'Manage Caregiver Relationships',
  'Search/Request Caregivers',
  'Manage Patient Memories',
  'Manage Routines',
];
const EMPTY_PERMISSIONS: string[] = [];
const FAMILY_REFRESH_COALESCE_MS = 3500;

export const FamilyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [circles, setCircles] = useState<CareCircle[]>([]);
  const [activeCircle, setActiveCircle] = useState<CareCircle | null>(null);
  const [patients, setPatients] = useState<CirclePatient[]>([]);
  const [activePatient, setActivePatient] = useState<CirclePatient | null>(null);
  const [careCircle, setCareCircle] = useState<CircleMember[]>([]);
  const [profile, setProfile] = useState<FamilyProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [contextError, setContextError] = useState<string | null>(null);

  const activePatientIdRef = useRef<string | null>(null);
  const activeCircleIdRef = useRef<string | null>(null);
  const activeAccountIdRef = useRef<string | null>(null);
  const patientsRef = useRef<CirclePatient[]>([]);
  const circlesRef = useRef<CareCircle[]>([]);
  const refreshSeqRef = useRef(0);
  const inFlightRefreshRef = useRef<{ userId: string | null; promise: Promise<void> } | null>(null);
  const lastRefreshAtRef = useRef<{ userId: string; at: number } | null>(null);

  patientsRef.current = patients;
  circlesRef.current = circles;

  const clearFamilyState = useCallback(() => {
    setCircles([]);
    setActiveCircle(null);
    setPatients([]);
    setActivePatient(null);
    setCareCircle([]);
    setProfile(null);
    activeCircleIdRef.current = null;
    activePatientIdRef.current = null;
  }, []);

  const refresh = useCallback(async (force = false) => {
    const userId = user?.id ?? null;
    if (!userId || user?.role !== 'FAMILY') {
      activeAccountIdRef.current = null;
      lastRefreshAtRef.current = null;
      inFlightRefreshRef.current = null;
      clearFamilyState();
      setContextError(null);
      setIsLoading(false);
      return;
    }

    if (!force && inFlightRefreshRef.current?.userId === userId) {
      return inFlightRefreshRef.current.promise;
    }
    if (
      !force &&
      activeAccountIdRef.current === userId &&
      lastRefreshAtRef.current?.userId === userId &&
      Date.now() - lastRefreshAtRef.current.at < FAMILY_REFRESH_COALESCE_MS
    ) {
      return;
    }

    const seq = ++refreshSeqRef.current;
    const run = (async () => {
      if (activeAccountIdRef.current !== userId) {
        activeAccountIdRef.current = userId;
        clearFamilyState();
        setIsLoading(true);
      }
      setContextError(null);

      try {
        // 1. Fetch user profile strictly for current account
        const profRes = await getFamilyProfile().catch(() => null);
        if (seq !== refreshSeqRef.current) return;
        const loadedProfile = profRes?.data?.data?.profile;
        const nextProfile =
          loadedProfile && loadedProfile.user_id === userId ? loadedProfile : null;

        // 2. Strictly fetch Circles for the user (never swallow failures into empty State A)
        const userCircles = await listMyCareCircles({ throwOnError: true });
        if (seq !== refreshSeqRef.current) return;

        const targetCircleId = activeCircleIdRef.current;
        const currentCircle =
          userCircles.find((c) => c.id === targetCircleId) ?? userCircles[0] ?? null;

        // 3. Atomically resolve Circle members + patients before committing Circle state
        if (currentCircle) {
          const [resolvedMembers, resolvedPatients] = await Promise.all([
            listCircleMembers(currentCircle.id, { throwOnError: true }),
            listCirclePatients(currentCircle.id, { throwOnError: true }),
          ]);
          if (seq !== refreshSeqRef.current) return;

          const targetPatientId = activePatientIdRef.current;
          const currentPatient =
            resolvedPatients.find((p: CirclePatient) => p.id === targetPatientId) ??
            resolvedPatients[0] ??
            null;

          setProfile(nextProfile);
          setCircles(userCircles);
          setActiveCircle(currentCircle);
          activeCircleIdRef.current = currentCircle.id;
          setCareCircle(resolvedMembers);
          setPatients(resolvedPatients);
          setActivePatient(currentPatient);
          activePatientIdRef.current = currentPatient?.id ?? null;
        } else {
          setProfile(nextProfile);
          setCircles([]);
          setActiveCircle(null);
          activeCircleIdRef.current = null;
          setCareCircle([]);
          setPatients([]);
          setActivePatient(null);
          activePatientIdRef.current = null;
        }
        lastRefreshAtRef.current = { userId, at: Date.now() };
      } catch (err: any) {
        if (seq !== refreshSeqRef.current) return;
        const status = err?.response?.status;
        if (status === 401 || status === 403 || status === 404) {
          clearFamilyState();
        }
        setContextError(
          err?.response?.data?.error?.message ||
            err?.message ||
            'Could not load Care Circle information.',
        );
        console.warn('[FamilyContext] refresh error:', err);
      } finally {
        if (seq === refreshSeqRef.current) {
          setIsLoading(false);
        }
      }
    })();

    inFlightRefreshRef.current = { userId, promise: run };
    try {
      await run;
    } finally {
      if (inFlightRefreshRef.current?.promise === run) {
        inFlightRefreshRef.current = null;
      }
    }
  }, [user?.id, user?.role, clearFamilyState]);

  const setActivePatientId = useCallback((patientId: string) => {
    const found = patientsRef.current.find((p) => p.id === patientId) ?? null;
    setActivePatient(found);
    activePatientIdRef.current = found?.id ?? null;
  }, []);

  const setActiveCircleId = useCallback((circleId: string) => {
    const found = circlesRef.current.find((c) => c.id === circleId) ?? null;
    setActiveCircle(found);
    activeCircleIdRef.current = found?.id ?? null;
  }, []);

  const updateLocalPatientState = useCallback((patch: Partial<CirclePatient>) => {
    setActivePatient((prev) => (prev ? { ...prev, ...patch } : prev));
    setPatients((prev) =>
      prev.map((p) => (p.id === activePatientIdRef.current ? { ...p, ...patch } : p))
    );
  }, []);

  // Compute permissions & ownership
  const myMemberRecord = careCircle.find((m) => m.user_id === user?.id);
  const isOwner = Boolean(
    (activeCircle && (
      activeCircle.owner_id === user?.id ||
      activeCircle.is_owner ||
      activeCircle.role_in_circle === 'OWNER' ||
      (activeCircle as any).callerRole === 'OWNER'
    )) ||
    myMemberRecord?.is_owner ||
    myMemberRecord?.role_in_circle === 'OWNER'
  );

  const permissions = useMemo(
    () => (isOwner ? OWNER_PERMISSIONS : myMemberRecord?.permissions ?? EMPTY_PERMISSIONS),
    [isOwner, myMemberRecord?.permissions],
  );

  const hasPermission = useCallback(
    (permissionName: string) => {
      if (isOwner) return true;
      return permissions.includes(permissionName);
    },
    [isOwner, permissions]
  );

  // ─── Initial Load ─────────────────────────────────────────────────────────
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // ─── Circle Membership / Permission Events ────────────────────────────────
  // These events do not depend on an active patient and must keep authorization
  // state fresh after invites, reviews, removals, leave, transfer, or permission changes.
  useEffect(() => {
    if (!user?.id || user?.role !== 'FAMILY') return;
    const socket = getSocket();
    if (!socket) return;

    const handleCircleChange = () => {
      void refresh(true);
    };

    const circleEvents = [
      'circle:join_request',
      'circle:join_reviewed',
      'circle:membership_changed',
      'circle:permissions_changed',
      'circle:member_removed',
      'circle:member_left',
      'circle:ownership_transferred',
      'circle:terminated',
      'relationship:change',
    ];

    circleEvents.forEach((event) => socket.on(event, handleCircleChange));

    return () => {
      circleEvents.forEach((event) => socket.off(event, handleCircleChange));
    };
  }, [user?.id, user?.role, refresh]);

  // ─── Real-time Patient Socket Subscriptions ───────────────────────────────
  useEffect(() => {
    const socket = getSocket();
    const patientId = activePatient?.id;
    if (!socket || !patientId || user?.role !== 'FAMILY') return;

    socket.emit('join:patient', patientId);

    const handleStateChange = (data: any) => {
      if (data.patient_id !== patientId) return;
      updateLocalPatientState({
        safety_state: data.safety_state,
        current_zone_name: data.current_zone_name,
        last_known_lat: data.lat,
        last_known_lng: data.lng,
        battery_pct: data.battery_pct,
        last_ping_at: data.last_ping_at,
      });
    };

    socket.on('state:change', handleStateChange);

    return () => {
      socket.off('state:change', handleStateChange);
      socket.emit('leave:patient', patientId);
    };
  }, [activePatient?.id, user?.role, updateLocalPatientState]);

  const value = useMemo<FamilyContextValue>(
    () => ({
      circles,
      activeCircle,
      patients,
      activePatient,
      patient: activePatient,
      careCircle,
      profile,
      isLoading,
      contextError,
      hasPatient: Boolean(activePatient),
      isOwner,
      permissions,
      hasPermission,
      setActivePatientId,
      setActiveCircleId,
      refresh,
      reloadFamilyData: refresh,
      updateLocalPatientState,
    }),
    [
      circles,
      activeCircle,
      patients,
      activePatient,
      careCircle,
      profile,
      isLoading,
      contextError,
      isOwner,
      permissions,
      hasPermission,
      setActivePatientId,
      setActiveCircleId,
      refresh,
      updateLocalPatientState,
    ],
  );

  return (
    <FamilyContext.Provider value={value}>
      {children}
    </FamilyContext.Provider>
  );
};
