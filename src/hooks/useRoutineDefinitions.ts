/**
 * SureStep — src/hooks/useRoutineDefinitions.ts
 *
 * Shared hook for loading, filtering, toggling active state, deleting, and
 * realtime-syncing routine definitions for a specific patient.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  deleteRoutineDefinition,
  fetchRoutineDefinitions,
  updateRoutineDefinition,
  type RoutineDefinition,
} from '../services/routineService';
import { getSocket } from '../services/socketClient';
import type { RoutineListFilter } from '../types/routineForm.types';

export interface UseRoutineDefinitionsOptions {
  patientId: string;
  includeInactive?: boolean;
  canToggleActive?: boolean;
  canDelete?: boolean;
}

function toFriendlyLoadError(err: any): string {
  const status = err?.response?.status;
  if (status === 401 || status === 403) {
    return 'You do not have permission to view routines for this patient.';
  }
  if (status && status >= 500) {
    return 'Our server is temporarily unavailable. Please try again shortly.';
  }
  return 'Unable to load routines right now. Check your connection and try again.';
}

export function useRoutineDefinitions({
  patientId,
  includeInactive = true,
  canToggleActive = false,
  canDelete = false,
}: UseRoutineDefinitionsOptions) {
  const [routines, setRoutines] = useState<RoutineDefinition[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RoutineListFilter>('ALL');

  const requestSeqRef = useRef(0);
  const routinesCountRef = useRef(0);
  routinesCountRef.current = routines.length;

  const loadRoutines = useCallback(
    async (silent = false) => {
      if (!patientId) {
        setRoutines([]);
        setLoading(false);
        setRefreshing(false);
        setError(null);
        return;
      }

      const seq = ++requestSeqRef.current;
      if (!silent && routinesCountRef.current === 0) setLoading(true);
      try {
        const data = await fetchRoutineDefinitions(patientId, includeInactive);
        if (seq !== requestSeqRef.current) return;
        setRoutines(Array.isArray(data) ? data : []);
        setError(null);
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        if (__DEV__) {
          console.warn('[useRoutineDefinitions] Failed to load routines:', err?.message ?? err);
        }
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          setRoutines([]);
        }
        setError(toFriendlyLoadError(err));
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [includeInactive, patientId],
  );

  useFocusEffect(
    useCallback(() => {
      void loadRoutines(routinesCountRef.current > 0);
    }, [loadRoutines]),
  );

  useEffect(() => {
    const socket = getSocket();
    if (!socket || !patientId) return;

    socket.emit('join:patient', patientId);
    const onRoutineChanged = (payload: any) => {
      const targetId = payload?.patientId ?? payload?.patient_id;
      if (targetId && targetId !== patientId) return;
      void loadRoutines(true);
    };

    socket.on('routine:definition:updated', onRoutineChanged);
    return () => {
      socket.off('routine:definition:updated', onRoutineChanged);
    };
  }, [loadRoutines, patientId]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await loadRoutines(true);
  }, [loadRoutines]);

  const retry = useCallback(async () => {
    await loadRoutines(false);
  }, [loadRoutines]);

  const toggleActive = useCallback(
    async (routine: RoutineDefinition) => {
      if (!canToggleActive) {
        Alert.alert('Access restricted', 'You do not have permission to update routine status.');
        return;
      }
      const nextActive = routine.is_active === false;
      try {
        await updateRoutineDefinition(patientId, routine.id, { isActive: nextActive });
        await loadRoutines(true);
      } catch (err: any) {
        if (__DEV__) {
          console.warn('[useRoutineDefinitions] Toggle failed:', err?.message ?? err);
        }
        Alert.alert(
          'Update failed',
          err?.response?.data?.error?.message ||
            err?.response?.data?.message ||
            'Could not update routine status.',
        );
      }
    },
    [canToggleActive, loadRoutines, patientId],
  );

  const removeRoutine = useCallback(
    (routine: RoutineDefinition) => {
      if (!canDelete) {
        Alert.alert('Access restricted', 'You do not have permission to delete routines.');
        return;
      }
      Alert.alert(
        'Remove routine',
        `Deactivate "${routine.title}" from the care plan?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: async () => {
              try {
                await deleteRoutineDefinition(patientId, routine.id);
                await loadRoutines(true);
              } catch (err: any) {
                if (__DEV__) {
                  console.warn('[useRoutineDefinitions] Remove failed:', err?.message ?? err);
                }
                Alert.alert(
                  'Remove failed',
                  err?.response?.data?.error?.message ||
                    err?.response?.data?.message ||
                    'Could not remove routine.',
                );
              }
            },
          },
        ],
      );
    },
    [canDelete, loadRoutines, patientId],
  );

  const filteredRoutines = useMemo(() => {
    if (filter === 'ACTIVE') return routines.filter((r) => r.is_active !== false);
    if (filter === 'PAUSED') return routines.filter((r) => r.is_active === false);
    return routines;
  }, [filter, routines]);

  return {
    routines,
    filteredRoutines,
    loading,
    refreshing,
    error,
    isRefreshError: routines.length > 0 && Boolean(error),
    filter,
    setFilter,
    refresh,
    retry,
    loadRoutines,
    toggleActive,
    removeRoutine,
  };
}
