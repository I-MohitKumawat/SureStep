/**
 * SureStep — src/context/TaskContext.tsx
 *
 * Single authoritative client store for patient routine occurrences, backed
 * exclusively by canonical `/patients/:patientId/routines/occurrences` and
 * `/routines/occurrences/:occurrenceId/sign-off` endpoints.
 *
 * Guarantees:
 *   - Scoped to `(patientId, YYYY-MM-DD)` in device local date (no UTC off-by-one)
 *   - Deduplicates concurrent focus/interval/socket/manual refreshes
 *   - Discards stale responses across user/patient/date transitions
 *   - Distills distinct loading, error, refresh-error, and empty states
 *   - Enforces synchronous duplicate-tap protection on sign-off
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchOccurrences,
  signOffOccurrence,
  type RoutineCategory,
  type RoutineInstruction,
  type RoutineOccurrence,
} from '../services/routineService';
import type { TaskCategory, TaskPriority } from '../types/enums';
import { useAuth } from './AuthContext';
import { getSocket } from '../services/socketClient';
import { formatLocalYYYYMMDD } from '../utils/dateUtils';

export type TaskStatus = 'pending' | 'done' | 'overdue' | 'cancelled';
export type { TaskCategory, TaskPriority };

export type Task = {
  id: string;
  patientId: string;
  routineId: string;
  title: string;
  instructionsMd?: string;
  instructions?: RoutineInstruction[] | null;
  notes?: string | null;
  photo_url?: string | null;
  description?: string;
  category: TaskCategory;
  /** Display-only default: canonical routine definitions have no priority. */
  priority: TaskPriority;
  iconName?: string;
  icon?: string;
  time: string;
  scheduled_time: string;
  scheduledTimestamp?: string;
  scheduledDate: string;
  status: TaskStatus;
  canonicalStatus: RoutineOccurrence['status'];
  completedAt?: string;
  completedBy?: string;
  completionSource?: RoutineOccurrence['completion_source'];
  signedOffAt?: string;
  createdAt: string;
  updatedAt: string;
};

type TaskContextValue = {
  tasks: Task[];
  loading: boolean;
  errorByScope: Record<string, string | null>;
  loadedScopes: Record<string, boolean>;
  loadTasksForPatient: (
    patientId: string,
    forceRefresh?: boolean,
    date?: string,
  ) => Promise<void>;
  /** Sign off an occurrence. Only 'done' is valid in V1. */
  updateTaskStatus: (taskId: string, status: TaskStatus, notes?: string) => Promise<void>;
  getTasksForPatient: (patientId: string, date?: string) => Task[];
  getErrorForScope: (patientId: string, date?: string) => string | null;
  hasLoadedScope: (patientId: string, date?: string) => boolean;
};

const CATEGORY_MAP: Record<RoutineCategory, TaskCategory> = {
  MEDICATION: 'medication',
  MEAL: 'meal',
  EXERCISE: 'exercise',
  HYGIENE: 'hygiene',
  APPOINTMENT: 'appointment',
};

const CANONICAL_STATUS_MAP: Record<RoutineOccurrence['status'], TaskStatus> = {
  SCHEDULED: 'pending',
  ONGOING: 'pending',
  COMPLETED: 'done',
  OVERDUE: 'overdue',
  CANCELLED: 'cancelled',
};

function displayTime(time?: string): string {
  if (!time) return '';
  const [hRaw, mRaw] = time.split(':');
  const h = parseInt(hRaw, 10);
  const m = parseInt(mRaw, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return time;
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

function normalizeDateKey(raw?: string | null): string {
  if (!raw) return '';
  const match = String(raw).match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : String(raw);
}

export function mapOccurrenceToTask(row: RoutineOccurrence): Task {
  const category = CATEGORY_MAP[row.category] ?? 'custom';
  const scheduledDate = normalizeDateKey(row.scheduled_date);
  return {
    id: row.id,
    patientId: row.patient_id,
    routineId: row.routine_id,
    title: row.title ?? '',
    instructionsMd: row.description ?? '',
    instructions: row.instructions ?? null,
    notes: row.notes ?? null,
    photo_url: row.photo_url ?? null,
    description: row.description ?? '',
    category,
    priority: 'medium',
    iconName: category,
    icon: category,
    time: displayTime(row.scheduled_time),
    scheduled_time: row.scheduled_time,
    scheduledTimestamp: `${scheduledDate}T${row.scheduled_time}`,
    scheduledDate,
    status: CANONICAL_STATUS_MAP[row.status] ?? 'pending',
    canonicalStatus: row.status,
    completedAt: row.completed_at ?? undefined,
    completedBy: row.completed_by ?? undefined,
    completionSource: row.completion_source ?? undefined,
    signedOffAt: row.signed_off_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.signed_off_at ?? row.created_at,
  };
}

const TaskContext = createContext<TaskContextValue | null>(null);

export const TaskProvider = ({ children }: { children: ReactNode }) => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorByScope, setErrorByScope] = useState<Record<string, string | null>>({});
  const [loadedScopes, setLoadedScopes] = useState<Record<string, boolean>>({});

  const tasksRef = useRef<Task[]>([]);
  const lastFetchedRef = useRef<Record<string, number>>({});
  const lastDateByPatientRef = useRef<Record<string, string>>({});
  const inFlightRef = useRef<Record<string, Promise<void>>>({});
  const requestSeqByScopeRef = useRef<Record<string, number>>({});
  const socketTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const signingOffIdsRef = useRef<Set<string>>(new Set());
  const sessionSeqRef = useRef(0);

  const { firebaseUser, status, user } = useAuth();
  const authUserId = status === 'authenticated' ? user?.id : undefined;

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  // Clear all cached state immediately on sign-out or account change
  useEffect(() => {
    sessionSeqRef.current++;
    Object.values(socketTimerRef.current).forEach(clearTimeout);
    socketTimerRef.current = {};
    tasksRef.current = [];
    lastFetchedRef.current = {};
    lastDateByPatientRef.current = {};
    inFlightRef.current = {};
    requestSeqByScopeRef.current = {};
    signingOffIdsRef.current.clear();
    setTasks([]);
    setErrorByScope({});
    setLoadedScopes({});
    setLoading(false);
  }, [authUserId]);

  const loadTasksForPatient = useCallback(
    async (patientId: string, forceRefresh = false, date?: string) => {
      if (!authUserId || !patientId) return;

      const effectiveDate = date || formatLocalYYYYMMDD();
      const cacheKey = `${patientId}:${effectiveDate}`;
      const previousDate = lastDateByPatientRef.current[patientId];

      // Date rolled over or explicit day changed for this patient: discard stale-day tasks immediately
      if (previousDate && previousDate !== effectiveDate) {
        setTasks((prev) => prev.filter((t) => t.patientId !== patientId || t.scheduledDate === effectiveDate));
        setErrorByScope((prev) => ({ ...prev, [cacheKey]: null }));
      }
      lastDateByPatientRef.current[patientId] = effectiveDate;

      const socket = getSocket();
      if (socket) socket.emit('join:patient', patientId);

      // Reuse existing in-flight request for the exact same patient+date scope
      if (inFlightRef.current[cacheKey] !== undefined) {
        return inFlightRef.current[cacheKey];
      }

      const now = Date.now();
      const lastFetched = lastFetchedRef.current[cacheKey] || 0;
      const isStale = now - lastFetched > 60_000;
      const hasCachedForDate = tasksRef.current.some(
        (t) => t.patientId === patientId && t.scheduledDate === effectiveDate,
      );

      if (hasCachedForDate && !isStale && !forceRefresh) return;

      const expectedSession = sessionSeqRef.current;
      const reqSeq = (requestSeqByScopeRef.current[cacheKey] || 0) + 1;
      requestSeqByScopeRef.current[cacheKey] = reqSeq;

      const promise = (async () => {
        setLoading(true);
        try {
          const rows = await fetchOccurrences(patientId, effectiveDate);
          if (
            expectedSession !== sessionSeqRef.current ||
            requestSeqByScopeRef.current[cacheKey] !== reqSeq ||
            lastDateByPatientRef.current[patientId] !== effectiveDate
          ) {
            return;
          }

          const mapped = rows
            .filter((row) => {
              const rowDate = normalizeDateKey(row.scheduled_date);
              return !rowDate || rowDate === effectiveDate;
            })
            .map(mapOccurrenceToTask);

          setTasks((prev) => [
            ...prev.filter((t) => t.patientId !== patientId),
            ...mapped,
          ]);
          lastFetchedRef.current[cacheKey] = Date.now();
          setLoadedScopes((prev) => ({ ...prev, [cacheKey]: true }));
          setErrorByScope((prev) => ({ ...prev, [cacheKey]: null }));
        } catch (e: any) {
          if (
            expectedSession !== sessionSeqRef.current ||
            requestSeqByScopeRef.current[cacheKey] !== reqSeq
          ) {
            return;
          }
          const httpStatus = e?.response?.status;
          if (httpStatus === 401 || httpStatus === 403) {
            setTasks((prev) => prev.filter((t) => t.patientId !== patientId));
            delete lastFetchedRef.current[cacheKey];
            setLoadedScopes((prev) => ({ ...prev, [cacheKey]: false }));
          }
          setErrorByScope((prev) => ({
            ...prev,
            [cacheKey]: 'Could not load routines. Check your connection and try again.',
          }));
          console.warn('[TaskContext] loadTasksForPatient failed:', e);
        } finally {
          if (expectedSession === sessionSeqRef.current) {
            setLoading(false);
          }
          delete inFlightRef.current[cacheKey];
        }
      })();

      inFlightRef.current[cacheKey] = promise;
      return promise;
    },
    [authUserId],
  );

  // Coalesced real-time updates & access-revocation clearing
  useEffect(() => {
    const socket = getSocket();
    if (!socket || !firebaseUser || !authUserId) return;

    const sessionSeq = sessionSeqRef.current;

    const refreshPatient = (data: any) => {
      const patientId = data?.patientId ?? data?.patient_id;
      if (!patientId) return;

      const effectiveDate = lastDateByPatientRef.current[patientId] || formatLocalYYYYMMDD();
      const cacheKey = `${patientId}:${effectiveDate}`;
      lastFetchedRef.current[cacheKey] = 0;

      if (socketTimerRef.current[patientId]) {
        clearTimeout(socketTimerRef.current[patientId]);
      }

      socketTimerRef.current[patientId] = setTimeout(() => {
        delete socketTimerRef.current[patientId];
        if (sessionSeq !== sessionSeqRef.current) return;
        void loadTasksForPatient(patientId, true, effectiveDate);
      }, 150);
    };

    const handleAccessRevoked = (data: any) => {
      const revokedPatientId = data?.patientId ?? data?.patient_id;
      lastFetchedRef.current = {};
      if (revokedPatientId) {
        if (socketTimerRef.current[revokedPatientId]) {
          clearTimeout(socketTimerRef.current[revokedPatientId]);
          delete socketTimerRef.current[revokedPatientId];
        }
        setTasks((prev) => prev.filter((t) => t.patientId !== revokedPatientId));
      } else {
        sessionSeqRef.current++;
        setTasks([]);
        setErrorByScope({});
        setLoadedScopes({});
      }
    };

    socket.on('routine:occurrence:updated', refreshPatient);
    socket.on('routine:occurrence:created', refreshPatient);
    socket.on('routine:definition:updated', refreshPatient);
    socket.on('routine:update', refreshPatient);
    socket.on('task:update', refreshPatient);
    socket.on('relationship:change', handleAccessRevoked);
    socket.on('circle:member_removed', handleAccessRevoked);
    socket.on('circle:member_left', handleAccessRevoked);
    socket.on('circle:terminated', handleAccessRevoked);

    return () => {
      Object.values(socketTimerRef.current).forEach(clearTimeout);
      socketTimerRef.current = {};
      socket.off('routine:occurrence:updated', refreshPatient);
      socket.off('routine:occurrence:created', refreshPatient);
      socket.off('routine:definition:updated', refreshPatient);
      socket.off('routine:update', refreshPatient);
      socket.off('task:update', refreshPatient);
      socket.off('relationship:change', handleAccessRevoked);
      socket.off('circle:member_removed', handleAccessRevoked);
      socket.off('circle:member_left', handleAccessRevoked);
      socket.off('circle:terminated', handleAccessRevoked);
    };
  }, [firebaseUser, authUserId, loadTasksForPatient]);

  const updateTaskStatus = useCallback(
    async (taskId: string, nextStatus: TaskStatus, notes?: string) => {
      if (nextStatus !== 'done') {
        throw new Error(
          'Routine occurrences only support sign-off. Missed, skipped, unsure, and undo states do not exist in V1.',
        );
      }

      if (signingOffIdsRef.current.has(taskId)) {
        return;
      }

      const target = tasksRef.current.find((t) => t.id === taskId);
      if (!target) throw new Error('Routine occurrence not found in the current agenda');
      if (target.status === 'done' || target.canonicalStatus === 'COMPLETED') return;

      signingOffIdsRef.current.add(taskId);
      const expectedSession = sessionSeqRef.current;

      try {
        await signOffOccurrence(taskId, notes);
        if (expectedSession !== sessionSeqRef.current) return;

        const nowIso = new Date().toISOString();
        setTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: 'done',
                  canonicalStatus: 'COMPLETED',
                  completedAt: nowIso,
                  signedOffAt: nowIso,
                }
              : t,
          ),
        );

        const scopeDate = target.scheduledDate || formatLocalYYYYMMDD();
        lastFetchedRef.current[`${target.patientId}:${scopeDate}`] = 0;
        void loadTasksForPatient(target.patientId, true, scopeDate);
      } finally {
        signingOffIdsRef.current.delete(taskId);
      }
    },
    [loadTasksForPatient],
  );

  const getTasksForPatient = useCallback(
    (patientId: string, date?: string) => {
      const targetDate = date || undefined;
      return tasks.filter(
        (t) => t.patientId === patientId && (!targetDate || t.scheduledDate === targetDate),
      );
    },
    [tasks],
  );

  const getErrorForScope = useCallback(
    (patientId: string, date?: string) => {
      if (!patientId) return null;
      const scopeKey = `${patientId}:${date || formatLocalYYYYMMDD()}`;
      return errorByScope[scopeKey] ?? null;
    },
    [errorByScope],
  );

  const hasLoadedScope = useCallback(
    (patientId: string, date?: string) => {
      if (!patientId) return false;
      const scopeKey = `${patientId}:${date || formatLocalYYYYMMDD()}`;
      return Boolean(loadedScopes[scopeKey]);
    },
    [loadedScopes],
  );

  const value = useMemo<TaskContextValue>(
    () => ({
      tasks,
      loading,
      errorByScope,
      loadedScopes,
      loadTasksForPatient,
      updateTaskStatus,
      getTasksForPatient,
      getErrorForScope,
      hasLoadedScope,
    }),
    [
      tasks,
      loading,
      errorByScope,
      loadedScopes,
      loadTasksForPatient,
      updateTaskStatus,
      getTasksForPatient,
      getErrorForScope,
      hasLoadedScope,
    ],
  );

  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
};

export const useTasks = (): TaskContextValue => {
  const ctx = useContext(TaskContext);
  if (!ctx) throw new Error('useTasks must be used within TaskProvider');
  return ctx;
};
