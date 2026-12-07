/**
 * SureStep — src/context/PatientTrackingContext.tsx
 *
 * Single source of truth for patient tracking and awareness state.
 * Shares coords, zones, patientState, and refresh actions between the Caregiver Detail screen
 * and the Live Location Map screen.
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { Coords, GeofenceZone } from '../utils/geofenceUtils';
import type { ApiPatientState } from '../services/geofenceService';
import type { PatientTelemetry } from '../services/safetyService';
import { fetchPatientState, requestLocationRefresh } from '../services/geofenceService';
import { fetchLatestPatientLocation, fetchPatientGeofences } from '../utils/geofenceUtils';
import { getSocket } from '../services/socketClient';
import { useAuth } from './AuthContext';

export type SetActivePatientOptions = {
  skipFetch?: boolean;
};

export type SafetyTrackingSyncPayload = {
  telemetry?: PatientTelemetry | null;
  zones?: GeofenceZone[] | null;
  clearLocation?: boolean;
};

type PatientTrackingContextValue = {
  activePatientId: string | null;
  setActivePatientId: (id: string | null, options?: SetActivePatientOptions) => void;
  setLiveSafetyConsumer: (patientId: string | null) => void;
  syncFromSafetySnapshot: (patientId: string, payload: SafetyTrackingSyncPayload) => void;
  coords: Coords | null;
  coordsTs: number;
  zones: GeofenceZone[];
  patientState: ApiPatientState | null;
  accuracyM?: number;
  speedKmh?: number;
  refreshing: boolean;
  refreshLocation: () => Promise<void>;
  setPatientState: React.Dispatch<React.SetStateAction<ApiPatientState | null>>;
  setCoords: (c: Coords | null) => void;
  setCoordsTs: (ts: number) => void;
  setZones: React.Dispatch<React.SetStateAction<GeofenceZone[]>>;
};

export const PatientTrackingContext = createContext<PatientTrackingContextValue | undefined>(undefined);

export const PatientTrackingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { status, user } = useAuth();
  const authUserId = status === 'authenticated' ? user?.id : undefined;
  const [activePatientId, setActivePatientId] = useState<string | null>(null);

  const [coords, setCoords] = useState<Coords | null>(null);
  const [coordsTs, setCoordsTs] = useState<number>(0);
  const [zones, setZones] = useState<GeofenceZone[]>([]);
  const [patientState, setPatientState] = useState<ApiPatientState | null>(null);
  const [accuracyM, setAccuracyM] = useState<number | undefined>(undefined);
  const [speedKmh, setSpeedKmh] = useState<number | undefined>(undefined);
  const [refreshing, setRefreshing] = useState(false);

  const trackingEpochRef = useRef(0);
  const activePatientIdRef = useRef<string | null>(null);
  const skipFetchForPatientRef = useRef<string | null>(null);
  const liveSafetyConsumerRef = useRef<string | null>(null);
  activePatientIdRef.current = activePatientId;

  const clearTrackingState = useCallback(() => {
    setCoords(null);
    setCoordsTs(0);
    setZones([]);
    setPatientState(null);
    setAccuracyM(undefined);
    setSpeedKmh(undefined);
    setRefreshing(false);
  }, []);

  const setActivePatientIdWithOptions = useCallback(
    (id: string | null, options?: SetActivePatientOptions) => {
      if (options?.skipFetch && id && id !== activePatientIdRef.current) {
        skipFetchForPatientRef.current = id;
      } else if (!options?.skipFetch) {
        skipFetchForPatientRef.current = null;
      }
      setActivePatientId(id);
    },
    [],
  );

  const setLiveSafetyConsumer = useCallback((patientId: string | null) => {
    liveSafetyConsumerRef.current = patientId;
  }, []);

  const syncFromSafetySnapshot = useCallback(
    (patientId: string, payload: SafetyTrackingSyncPayload) => {
      if (!patientId || activePatientIdRef.current !== patientId) return;

      if (payload.zones) {
        setZones(payload.zones);
      }

      if (payload.clearLocation) {
        setCoords(null);
        setCoordsTs(0);
        setAccuracyM(undefined);
        setSpeedKmh(undefined);
        setPatientState((prev) =>
          prev
            ? {
                ...prev,
                last_known_lat: null,
                last_known_lng: null,
                last_known_zone_id: null,
                current_zone_name: null,
                last_ping_at: null,
                battery_pct: null,
                network_status: null,
                location_sharing_enabled: false,
                location_access_allowed: false,
                location_freshness: 'DISABLED',
                freshness_tier: 'UNAVAILABLE',
              }
            : prev,
        );
        return;
      }

      const t = payload.telemetry;
      if (!t || t.patient_id !== patientId) return;

      const accessBlocked =
        t.sharing_enabled === false ||
        t.location_access_allowed === false ||
        t.freshness_tier === 'UNAVAILABLE' ||
        t.location_freshness === 'DISABLED';

      const pingMs =
        t.last_ping_at && Number.isFinite(Date.parse(t.last_ping_at))
          ? Date.parse(t.last_ping_at)
          : 0;
      const hasValidPoint =
        !accessBlocked &&
        typeof t.latitude === 'number' &&
        Number.isFinite(t.latitude) &&
        Math.abs(t.latitude) <= 90 &&
        typeof t.longitude === 'number' &&
        Number.isFinite(t.longitude) &&
        Math.abs(t.longitude) <= 180 &&
        pingMs > 0;

      if (hasValidPoint) {
        setCoords({ latitude: t.latitude!, longitude: t.longitude! });
        setCoordsTs(pingMs);
        setAccuracyM(
          typeof (t.accuracy_meters ?? t.accuracy_m) === 'number' &&
            Number.isFinite(t.accuracy_meters ?? t.accuracy_m)
            ? Number(t.accuracy_meters ?? t.accuracy_m)
            : undefined,
        );
        setSpeedKmh(
          typeof t.speed_kmh === 'number' && Number.isFinite(t.speed_kmh)
            ? t.speed_kmh
            : undefined,
        );
      } else {
        setCoords(null);
        setCoordsTs(0);
        setAccuracyM(undefined);
        setSpeedKmh(undefined);
      }

      setPatientState((prev) => ({
        patient_id: patientId,
        location_state: t.location_state ?? prev?.location_state ?? 'NO_SIGNAL',
        safety_state: t.safety_state ?? prev?.safety_state ?? '',
        routine_state: prev?.routine_state ?? '',
        engagement_state: prev?.engagement_state ?? 'NO_INTERACTION',
        last_known_lat: hasValidPoint ? t.latitude! : null,
        last_known_lng: hasValidPoint ? t.longitude! : null,
        last_known_zone_id: accessBlocked ? null : prev?.last_known_zone_id ?? null,
        current_zone_name: accessBlocked ? null : (t.current_zone_name ?? null),
        last_ping_at: accessBlocked ? null : (t.last_ping_at ?? null),
        stationary_since: prev?.stationary_since ?? null,
        sos_active: t.sos_active ?? prev?.sos_active ?? false,
        computed_at: prev?.computed_at ?? '',
        battery_pct: accessBlocked ? null : (t.battery_pct ?? null),
        network_status: accessBlocked ? null : (t.network_status ?? null),
        ...(t.sharing_enabled !== undefined ? { location_sharing_enabled: t.sharing_enabled } : {}),
        ...(t.location_access_allowed !== undefined ? { location_access_allowed: t.location_access_allowed } : {}),
        ...(t.location_freshness !== undefined ? { location_freshness: t.location_freshness } : {}),
        ...(t.freshness_tier !== undefined ? { freshness_tier: t.freshness_tier } : {}),
        ...(t.is_low_confidence !== undefined ? { is_low_confidence: t.is_low_confidence } : {}),
        ...((t as any).safety_verified !== undefined ? { safety_verified: (t as any).safety_verified } : {}),
        ...((t as any).safety_observation_status !== undefined
          ? { safety_observation_status: (t as any).safety_observation_status }
          : {}),
        ...(t.has_active_safe_zone !== undefined ? { has_active_safe_zone: t.has_active_safe_zone } : {}),
      }));
    },
    [],
  );

  // Clear active patient and cached telemetry immediately on signout or account switch
  useEffect(() => {
    trackingEpochRef.current++;
    if (!authUserId) {
      skipFetchForPatientRef.current = null;
      liveSafetyConsumerRef.current = null;
      setActivePatientId(null);
      clearTrackingState();
    }
  }, [authUserId, clearTrackingState]);

  // 1. Load initial data on patient or auth change (always clear prior patient state atomically first)
  useEffect(() => {
    trackingEpochRef.current++;
    clearTrackingState();
    if (!authUserId || !activePatientId) {
      return;
    }

    if (skipFetchForPatientRef.current === activePatientId) {
      skipFetchForPatientRef.current = null;
      return;
    }

    const expectedEpoch = trackingEpochRef.current;

    const loadInitialData = async () => {
      try {
        const [latestLoc, fetchedZones, fetchedState] = await Promise.all([
          fetchLatestPatientLocation(activePatientId),
          fetchPatientGeofences(activePatientId),
          fetchPatientState(activePatientId),
        ]);

        if (expectedEpoch !== trackingEpochRef.current) return;

        const sharingAllowed =
          fetchedState?.location_sharing_enabled !== false &&
          fetchedState?.location_access_allowed !== false &&
          fetchedState?.freshness_tier !== 'UNAVAILABLE';

        if (sharingAllowed && latestLoc && Number.isFinite(latestLoc.recordedAt) && latestLoc.recordedAt > 0) {
          setCoords({ latitude: latestLoc.latitude, longitude: latestLoc.longitude });
          setCoordsTs(latestLoc.recordedAt);
          if (latestLoc.accuracyM !== undefined) setAccuracyM(latestLoc.accuracyM);
          if (latestLoc.speedKmh !== undefined) setSpeedKmh(latestLoc.speedKmh);
        } else if (
          sharingAllowed &&
          fetchedState &&
          fetchedState.last_known_lat != null &&
          fetchedState.last_known_lng != null &&
          fetchedState.last_ping_at &&
          Number.isFinite(Date.parse(fetchedState.last_ping_at))
        ) {
          setCoords({
            latitude: Number(fetchedState.last_known_lat),
            longitude: Number(fetchedState.last_known_lng),
          });
          setCoordsTs(new Date(fetchedState.last_ping_at).getTime());
        } else {
          setCoords(null);
          setCoordsTs(0);
          setAccuracyM(undefined);
          setSpeedKmh(undefined);
        }
        if (fetchedZones) {
          setZones(fetchedZones);
        }
        if (fetchedState) {
          setPatientState(fetchedState);
        }
      } catch (err: any) {
        if (expectedEpoch !== trackingEpochRef.current) return;
        const httpStatus = err?.response?.status;
        if (httpStatus === 401 || httpStatus === 403) {
          clearTrackingState();
        }
        console.warn('[PatientTrackingContext] Failed to load initial data:', err);
      }
    };

    void loadInitialData();

    return () => {
      trackingEpochRef.current++;
    };
  }, [authUserId, activePatientId, clearTrackingState]);

  // 2. Real-time WebSocket subscriptions scoped to activePatientId
  useEffect(() => {
    const socket = getSocket();
    if (!socket || !activePatientId) return;

    socket.emit('join:patient', activePatientId);

    const handleStateChange = (data: any) => {
      if (data.patient_id !== activePatientId) return;

      const accessBlocked =
        data.location_sharing_enabled === false || data.location_access_allowed === false;
      if (accessBlocked) {
        setCoords(null);
        setCoordsTs(0);
        setAccuracyM(undefined);
        setSpeedKmh(undefined);
      }

      // Preserve genuine ping timestamp; never replace last_ping_at with computed_at
      const tsStr = data.last_ping_at ?? null;
      const ts = tsStr && Number.isFinite(Date.parse(tsStr)) ? new Date(tsStr).getTime() : 0;

      if (!accessBlocked && data.freshness_tier !== 'UNAVAILABLE' && data.location_freshness !== 'DISABLED') {
        if (data.coords && ts > 0) {
          setCoords({ latitude: data.coords.latitude, longitude: data.coords.longitude });
          setCoordsTs(ts);
        } else if (data.last_known_lat != null && data.last_known_lng != null && ts > 0) {
          setCoords({ latitude: data.last_known_lat, longitude: data.last_known_lng });
          setCoordsTs(ts);
        }
      }

      setPatientState((prev) => {
        const nextSharing =
          data.location_sharing_enabled !== undefined
            ? data.location_sharing_enabled
            : prev?.location_sharing_enabled;
        const nextAccess =
          accessBlocked
            ? false
            : data.location_access_allowed !== undefined
              ? data.location_access_allowed
              : prev?.location_access_allowed;
        const nextFreshness =
          accessBlocked
            ? 'DISABLED'
            : data.location_freshness !== undefined
              ? data.location_freshness
              : prev?.location_freshness;
        const nextTier =
          accessBlocked
            ? 'UNAVAILABLE'
            : data.freshness_tier !== undefined
              ? data.freshness_tier
              : prev?.freshness_tier;

        return {
          patient_id:       activePatientId,
          location_state:   data.location_state   ?? prev?.location_state   ?? 'NO_SIGNAL',
          safety_state:     data.safety_state     ?? prev?.safety_state     ?? '',
          routine_state:    data.routine_state    ?? prev?.routine_state    ?? '',
          engagement_state: data.engagement_state ?? prev?.engagement_state ?? 'NO_INTERACTION',
          last_known_lat:
            accessBlocked ? null : (data.last_known_lat ?? prev?.last_known_lat ?? null),
          last_known_lng:
            accessBlocked ? null : (data.last_known_lng ?? prev?.last_known_lng ?? null),
          last_known_zone_id:
            accessBlocked ? null : (data.last_known_zone_id ?? prev?.last_known_zone_id ?? null),
          current_zone_name:
            accessBlocked
              ? null
              : data.current_zone_name !== undefined
                ? data.current_zone_name
                : (prev?.current_zone_name ?? null),
          last_ping_at:
            accessBlocked ? null : (data.last_ping_at ?? prev?.last_ping_at ?? null),
          stationary_since: prev?.stationary_since ?? null,
          sos_active:       data.sos_active       ?? prev?.sos_active       ?? false,
          computed_at:      data.computed_at      ?? prev?.computed_at      ?? '',
          battery_pct:      accessBlocked ? null : (data.battery_pct ?? prev?.battery_pct ?? null),
          network_status:   accessBlocked ? null : (data.network_status ?? prev?.network_status ?? null),
          ...(nextSharing !== undefined ? { location_sharing_enabled: nextSharing } : {}),
          ...(nextAccess !== undefined ? { location_access_allowed: nextAccess } : {}),
          ...(nextFreshness !== undefined ? { location_freshness: nextFreshness } : {}),
          ...(nextTier !== undefined ? { freshness_tier: nextTier } : {}),
          ...(data.is_low_confidence !== undefined
            ? { is_low_confidence: data.is_low_confidence }
            : prev?.is_low_confidence !== undefined
              ? { is_low_confidence: prev.is_low_confidence }
              : {}),
          ...(data.safety_verified !== undefined
            ? { safety_verified: data.safety_verified }
            : prev?.safety_verified !== undefined
              ? { safety_verified: prev.safety_verified }
              : {}),
          ...(data.safety_observation_status !== undefined
            ? { safety_observation_status: data.safety_observation_status }
            : prev?.safety_observation_status !== undefined
              ? { safety_observation_status: prev.safety_observation_status }
              : {}),
          ...(data.has_active_safe_zone !== undefined
            ? { has_active_safe_zone: data.has_active_safe_zone }
            : prev?.has_active_safe_zone !== undefined
              ? { has_active_safe_zone: prev.has_active_safe_zone }
              : {}),
        };
      });

      if (!accessBlocked) {
        const accuracyVal = data.accuracy !== undefined ? data.accuracy : data.accuracy_m;
        if (accuracyVal !== undefined && accuracyVal !== null) {
          setAccuracyM(accuracyVal);
        }

        const speedVal = data.speed !== undefined ? data.speed : data.speed_kmh;
        if (speedVal !== undefined && speedVal !== null) {
          setSpeedKmh(speedVal);
        }
      }
    };

    const handleGeofencesChange = (data: any) => {
      if (data.patientId !== activePatientId) return;
      if (liveSafetyConsumerRef.current === activePatientId) return;
      const expectedEpoch = trackingEpochRef.current;
      fetchPatientGeofences(activePatientId)
        .then((fetchedZones) => {
          if (expectedEpoch !== trackingEpochRef.current) return;
          if (fetchedZones) setZones(fetchedZones);
        })
        .catch((err) => {
          if (expectedEpoch !== trackingEpochRef.current) return;
          if (err?.response?.status === 401 || err?.response?.status === 403) {
            clearTrackingState();
          }
          console.warn('[PatientTrackingContext] Failed to refetch zones on socket event:', err);
        });
    };

    const handleAccessRevoked = (data: any) => {
      const targetPatient = data?.patientId ?? data?.patient_id;
      if (!targetPatient || targetPatient === activePatientId) {
        trackingEpochRef.current++;
        clearTrackingState();
      }
    };

    const handleCapabilitiesUpdated = (data: any) => {
      const targetPatient = data?.patientId ?? data?.patient_id;
      if (targetPatient && targetPatient !== activePatientId) return;

      if (data?.locationSharingEnabled === false) {
        setCoords(null);
        setCoordsTs(0);
        setAccuracyM(undefined);
        setSpeedKmh(undefined);
        setPatientState((prev) =>
          prev
            ? {
                ...prev,
                last_known_lat: null,
                last_known_lng: null,
                last_known_zone_id: null,
                current_zone_name: null,
                last_ping_at: null,
                battery_pct: null,
                network_status: null,
                location_sharing_enabled: false,
                location_access_allowed: false,
                location_freshness: 'DISABLED',
                freshness_tier: 'UNAVAILABLE',
              }
            : prev,
        );
        return;
      }

      if (data?.locationSharingEnabled === true) {
        if (liveSafetyConsumerRef.current === activePatientId) return;
        const expectedEpoch = trackingEpochRef.current;
        void Promise.all([
          fetchLatestPatientLocation(activePatientId),
          fetchPatientState(activePatientId),
        ])
          .then(([latestLoc, fetchedState]) => {
            if (expectedEpoch !== trackingEpochRef.current) return;
            if (latestLoc) {
              setCoords({ latitude: latestLoc.latitude, longitude: latestLoc.longitude });
              if (latestLoc.recordedAt) setCoordsTs(latestLoc.recordedAt);
              if (latestLoc.accuracyM !== undefined) setAccuracyM(latestLoc.accuracyM);
              if (latestLoc.speedKmh !== undefined) setSpeedKmh(latestLoc.speedKmh);
            }
            if (fetchedState) {
              setPatientState(fetchedState);
            }
          })
          .catch(() => undefined);
      }
    };

    socket.on('state:change', handleStateChange);
    socket.on('patient:capabilities_updated', handleCapabilitiesUpdated);
    socket.on('geofences:change', handleGeofencesChange);
    socket.on('relationship:change', handleAccessRevoked);
    socket.on('circle:member_removed', handleAccessRevoked);
    socket.on('circle:member_left', handleAccessRevoked);
    socket.on('circle:terminated', handleAccessRevoked);

    return () => {
      socket.off('state:change', handleStateChange);
      socket.off('patient:capabilities_updated', handleCapabilitiesUpdated);
      socket.off('geofences:change', handleGeofencesChange);
      socket.off('relationship:change', handleAccessRevoked);
      socket.off('circle:member_removed', handleAccessRevoked);
      socket.off('circle:member_left', handleAccessRevoked);
      socket.off('circle:terminated', handleAccessRevoked);
    };
  }, [activePatientId, clearTrackingState]);

  // 3. Centralized location and state refresh loop
  const refreshLocation = useCallback(async () => {
    if (!authUserId || !activePatientId) return;
    const expectedEpoch = trackingEpochRef.current;
    setRefreshing(true);
    try {
      // Refresh geofences directly
      fetchPatientGeofences(activePatientId)
        .then((fetchedZones) => {
          if (expectedEpoch !== trackingEpochRef.current) return;
          if (fetchedZones) setZones(fetchedZones);
        })
        .catch(() => {});

      await requestLocationRefresh(activePatientId);
      if (expectedEpoch !== trackingEpochRef.current) return;
      const currentCoordsTs = coordsTs;

      // Poll up to 6 times, waiting 1.5s between polls (9s max timeout)
      for (let poll = 0; poll < 6; poll++) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (expectedEpoch !== trackingEpochRef.current) return;
        const latestLoc = await fetchLatestPatientLocation(activePatientId);
        if (expectedEpoch !== trackingEpochRef.current) return;

        if (latestLoc && latestLoc.recordedAt > currentCoordsTs) {
          setCoords({ latitude: latestLoc.latitude, longitude: latestLoc.longitude });
          setCoordsTs(latestLoc.recordedAt);
          if (latestLoc.accuracyM !== undefined) setAccuracyM(latestLoc.accuracyM);
          if (latestLoc.speedKmh !== undefined) setSpeedKmh(latestLoc.speedKmh);

          if (latestLoc.batteryPct !== undefined) {
            setPatientState((prev) => prev ? { ...prev, battery_pct: latestLoc.batteryPct } : null);
          }

          const state = await fetchPatientState(activePatientId);
          if (expectedEpoch === trackingEpochRef.current && state) setPatientState(state);

          break;
        }
      }
    } catch (err: any) {
      if (expectedEpoch === trackingEpochRef.current && (err?.response?.status === 401 || err?.response?.status === 403)) {
        clearTrackingState();
      }
      console.warn('[PatientTrackingContext] refreshLocation failed:', err);
    } finally {
      if (expectedEpoch === trackingEpochRef.current) {
        setRefreshing(false);
      }
    }
  }, [authUserId, activePatientId, coordsTs, clearTrackingState]);

  const value = useMemo(() => ({
    activePatientId,
    setActivePatientId: setActivePatientIdWithOptions,
    setLiveSafetyConsumer,
    syncFromSafetySnapshot,
    coords,
    coordsTs,
    zones,
    patientState,
    accuracyM,
    speedKmh,
    refreshing,
    refreshLocation,
    setPatientState,
    setCoords,
    setCoordsTs,
    setZones,
  }), [
    activePatientId,
    setActivePatientIdWithOptions,
    setLiveSafetyConsumer,
    syncFromSafetySnapshot,
    coords,
    coordsTs,
    zones,
    patientState,
    accuracyM,
    speedKmh,
    refreshing,
    refreshLocation,
  ]);

  return (
    <PatientTrackingContext.Provider value={value}>
      {children}
    </PatientTrackingContext.Provider>
  );
};

export const usePatientTracking = () => {
  const ctx = useContext(PatientTrackingContext);
  if (!ctx) {
    throw new Error('usePatientTracking must be used within a PatientTrackingProvider');
  }
  return ctx;
};
