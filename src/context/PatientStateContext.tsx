/**
 * SureStep — src/context/PatientStateContext.tsx
 * Multi-patient state map for caregiver and family navigators.
 * Renamed + restructured from: app/context/caregiverContext.ts
 * Key change: holds Map<patient_id, PatientState> instead of a single caregiver state.
 * Mounted inside CaregiverNavigator and FamilyNavigator (NOT globally).
 */
import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import type { PatientState } from '../types/api.types';
import apiClient from '../services/apiClient';
import { getSocket } from '../services/socketClient';
import { useAuth } from './AuthContext';

type PatientStateMap = Map<string, PatientState>;

type PatientStateContextValue = {
  stateMap:           PatientStateMap;
  loading:            boolean;
  loadMyPatients:     () => Promise<void>;
  getPatientState:    (patientId: string) => PatientState | undefined;
};

const PatientStateContext = createContext<PatientStateContextValue | null>(null);

export const PatientStateProvider = ({ children }: { children: ReactNode }) => {
  const { status, user } = useAuth();
  const authUserId = status === 'authenticated' ? user?.id : undefined;
  const authUserRole = status === 'authenticated' ? user?.role : undefined;

  const [stateMap, setStateMap] = useState<PatientStateMap>(new Map());
  const [loading,  setLoading]  = useState(false);
  const stateMapRef = useRef<PatientStateMap>(stateMap);
  stateMapRef.current = stateMap;
  const inFlightRef = useRef<Promise<void> | null>(null);
  const sessionSeqRef = useRef(0);

  useEffect(() => {
    sessionSeqRef.current++;
    inFlightRef.current = null;
    setStateMap(new Map());
    setLoading(false);
  }, [authUserId, authUserRole]);

  const loadMyPatients = useCallback(async () => {
    if (!authUserId || authUserRole !== 'CAREGIVER') {
      setStateMap(new Map());
      return;
    }
    if (inFlightRef.current) return inFlightRef.current;
    const seq = sessionSeqRef.current;
    const run = (async () => {
      setLoading((prev) => (stateMapRef.current.size === 0 ? true : prev));
      try {
        const { data } = await apiClient.get('/awareness/my-patients/states');
        if (seq !== sessionSeqRef.current) return;
        const entries: PatientState[] = data.data ?? [];
        setStateMap(new Map(entries.map((s) => [s.patient_id, s])));
      } catch (e: any) {
        if (seq !== sessionSeqRef.current) return;
        const httpStatus = e?.response?.status;
        if (httpStatus === 401 || httpStatus === 403) {
          setStateMap(new Map());
        } else {
          console.warn('[PatientStateContext] loadMyPatients failed:', e);
        }
      } finally {
        if (seq === sessionSeqRef.current) {
          setLoading(false);
          inFlightRef.current = null;
        }
      }
    })();
    inFlightRef.current = run;
    return run;
  }, [authUserId, authUserRole]);

  useEffect(() => {
    if (!authUserId || authUserRole !== 'CAREGIVER') return;
    let boundSocket: any = null;

    const handleRevocation = (data: any) => {
      const revokedPatientId = data?.patientId ?? data?.patient_id;
      if (revokedPatientId) {
        setStateMap((prev) => {
          if (!prev.has(revokedPatientId)) return prev;
          const next = new Map(prev);
          next.delete(revokedPatientId);
          return next;
        });
      } else {
        void loadMyPatients();
      }
    };

    const unbind = (s: any) => {
      if (!s) return;
      s.off('relationship:change', handleRevocation);
      s.off('circle:member_removed', handleRevocation);
      s.off('circle:member_left', handleRevocation);
      s.off('circle:terminated', handleRevocation);
    };

    const bind = () => {
      const s = getSocket();
      if (!s || s === boundSocket) return;
      unbind(boundSocket);
      boundSocket = s;
      s.on('relationship:change', handleRevocation);
      s.on('circle:member_removed', handleRevocation);
      s.on('circle:member_left', handleRevocation);
      s.on('circle:terminated', handleRevocation);
    };

    bind();
    const timer = setInterval(bind, 1000);
    return () => {
      clearInterval(timer);
      unbind(boundSocket);
    };
  }, [authUserId, authUserRole, loadMyPatients]);

  const getPatientState = useCallback(
    (patientId: string) => stateMap.get(patientId),
    [stateMap],
  );

  const value = useMemo<PatientStateContextValue>(
    () => ({ stateMap, loading, loadMyPatients, getPatientState }),
    [stateMap, loading, loadMyPatients, getPatientState],
  );

  return <PatientStateContext.Provider value={value}>{children}</PatientStateContext.Provider>;
};

export const usePatientState = (): PatientStateContextValue => {
  const ctx = useContext(PatientStateContext);
  if (!ctx) throw new Error('usePatientState must be used within PatientStateProvider');
  return ctx;
};
