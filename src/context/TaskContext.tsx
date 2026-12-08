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
import i18n from '../i18n';
import {
  fetchOccurrences,
  signOffOccurrence,
  undoOccurrenceCompletion,
  type RoutineCategory,
  type RoutineInstruction,
  type RoutineOccurrence,
} from '../services/routineService';
import type { TaskCategory, TaskPriority } from '../types/enums';
import { useAuth } from './AuthContext';
import { getSocket } from '../services/socketClient';
import { formatLocalHHMM, formatLocalYYYYMMDD } from '../utils/dateUtils';
import { parseStrictHHMM } from '../utils/routineUtils';
import {
  getOfflineCacheSessionState,
  OFFLINE_CACHE_TTLS,
  purgeOfflineCacheForUser,
  readEncryptedUserCache,
  writeEncryptedUserCache,
} from '../utils/offlineCache';
import {
  enqueueOfflineRoutineOperation,
  generateClientOpId,
  readOfflineRoutineQueue,
  reconcileOfflineRoutineQueue,
  type RejectedOfflineRoutineOp,
} from '../utils/offlineRoutineQueue';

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
  categoryLabel?: string | null;
  linkedActivityId?: string | null;
  isOptional?: boolean;
  scheduleTimezone?: string;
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
  completedByName?: string;
  completedByRole?: string;
  completionSource?: RoutineOccurrence['completion_source'];
  signedOffAt?: string;
  completionServerReceivedAt?: string;
  isLateCompletion?: boolean;
  pendingOfflineSync?: boolean;
  createdAt: string;
  updatedAt: string;
};

type TaskContextValue = {
  tasks: Task[];
  loading: boolean;
  errorByScope: Record<string, string | null>;
  loadedScopes: Record<string, boolean>;
  staleAtByScope: Record<string, number | null>;
  pendingSyncCount: number;
  syncConflicts: RejectedOfflineRoutineOp[];
  dismissSyncConflicts: () => void;
  loadTasksForPatient: (
    patientId: string,
    forceRefresh?: boolean,
    date?: string,
  ) => Promise<void>;
  /** Sign off an occurrence. Supports offline queuing for authenticated patients. */
  updateTaskStatus: (taskId: string, status: TaskStatus, notes?: string) => Promise<void>;
  /** Undo a completed occurrence transactionally and idempotently. */
  undoTaskStatus: (taskId: string, reason?: string) => Promise<void>;
  syncOfflineRoutineQueue: () => Promise<void>;
  getTasksForPatient: (patientId: string, date?: string) => Task[];
  getErrorForScope: (patientId: string, date?: string) => string | null;
  getStaleTimestampForScope: (patientId: string, date?: string) => number | null;
  hasLoadedScope: (patientId: string, date?: string) => boolean;
};

const CATEGORY_MAP: Record<RoutineCategory, TaskCategory> = {
  MEDICATION: 'medication',
  MEAL: 'meal',
  EXERCISE: 'exercise',
  HYGIENE: 'hygiene',
  APPOINTMENT: 'appointment',
  ACTIVITY: 'activity',
  CUSTOM: 'custom',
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
    categoryLabel: row.category_label ?? null,
    linkedActivityId: row.linked_activity_id ?? null,
    isOptional: Boolean(row.is_optional),
    scheduleTimezone: row.schedule_timezone ?? undefined,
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
    completedByName: row.completed_by_name ?? undefined,
    completedByRole: row.completed_by_role ?? undefined,
    completionSource: row.completion_source ?? undefined,
    signedOffAt: row.signed_off_at ?? undefined,
    completionServerReceivedAt: row.completion_server_received_at ?? undefined,
    isLateCompletion: Boolean(row.is_late_completion),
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
  const [staleAtByScope, setStaleAtByScope] = useState<Record<string, number | null>>({});
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncConflicts, setSyncConflicts] = useState<RejectedOfflineRoutineOp[]>([]);

  const tasksRef = useRef<Task[]>([]);
  const lastFetchedRef = useRef<Record<string, number>>({});
  const lastDateByPatientRef = useRef<Record<string, string>>({});
  const inFlightRef = useRef<Record<string, Promise<void>>>({});
  const requestSeqByScopeRef = useRef<Record<string, number>>({});
  const socketTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const signingOffIdsRef = useRef<Set<string>>(new Set());
  const sessionSeqRef = useRef(0);
  const syncInFlightRef = useRef<Promise<void> | null>(null);

  const { firebaseUser, status, user, isOfflineMode, refreshUser } = useAuth();
  const refreshUserRef = useRef(refreshUser);
  refreshUserRef.current = refreshUser;
  const authUserId = status === 'authenticated' ? user?.id : undefined;
  const authUserRole = status === 'authenticated' ? user?.role : undefined;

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
    setStaleAtByScope({});
    setPendingSyncCount(0);
    setSyncConflicts([]);
    setLoading(false);
  }, [authUserId]);

  const dismissSyncConflicts = useCallback(() => {
    setSyncConflicts([]);
  }, []);

  const applyQueuedOpsToTasks = useCallback((rows: Task[], queuedOps: Awaited<ReturnType<typeof readOfflineRoutineQueue>>): Task[] => {
    if (!queuedOps.length) return rows;
    const opsByOcc = new Map<string, typeof queuedOps[number]>();
    for (const op of queuedOps) {
      opsByOcc.set(op.occurrenceId, op);
    }
    return rows.map((t) => {
      const pendingOp = opsByOcc.get(t.id);
      if (!pendingOp) return t;
      if (pendingOp.opType === 'COMPLETE') {
        return {
          ...t,
          status: 'done',
          canonicalStatus: 'COMPLETED',
          completedAt: pendingOp.queuedAt,
          signedOffAt: pendingOp.queuedAt,
          pendingOfflineSync: true,
        };
      }
      const sched = parseStrictHHMM(t.scheduled_time) ?? t.scheduled_time;
      const nowHHMM = formatLocalHHMM(new Date());
      const todayStr = formatLocalYYYYMMDD(new Date());
      const arrived = t.scheduledDate < todayStr || (t.scheduledDate === todayStr && sched <= nowHHMM);
      return {
        ...t,
        status: 'pending',
        canonicalStatus: arrived ? 'ONGOING' : 'SCHEDULED',
        completedAt: undefined,
        signedOffAt: undefined,
        pendingOfflineSync: true,
      };
    });
  }, []);

  const syncOfflineRoutineQueue = useCallback(async () => {
    if (!authUserId || authUserRole !== 'PATIENT' || isOfflineMode) return;
    if (syncInFlightRef.current) return syncInFlightRef.current;

    const run = (async () => {
      const expectedSession = sessionSeqRef.current;
      const result = await reconcileOfflineRoutineQueue(authUserId, {
        signOff: (occurrenceId, notes, clientOpId, clientCompletedAt) =>
          signOffOccurrence(occurrenceId, notes, clientOpId, clientCompletedAt),
        undo: (occurrenceId, reason, clientOpId, clientOccurredAt) =>
          undoOccurrenceCompletion(occurrenceId, reason, clientOpId, clientOccurredAt),
        shouldContinue: () => expectedSession === sessionSeqRef.current,
      });
      if (expectedSession !== sessionSeqRef.current) return;
      setPendingSyncCount(result.remainingCount);
      if (result.authRevoked) {
        await purgeOfflineCacheForUser(authUserId);
        if (expectedSession !== sessionSeqRef.current) return;
        setTasks([]);
        setLoadedScopes({});
        void refreshUserRef.current();
        return;
      }
      if (result.rejectedOperations.length > 0) {
        setSyncConflicts((prev) => {
          const byId = new Map(prev.map((item) => [item.clientOpId, item]));
          for (const rej of result.rejectedOperations) {
            byId.set(rej.clientOpId, rej);
          }
          return Array.from(byId.values());
        });
      }
      if (result.syncedCount > 0 || result.droppedCount > 0) {
        setTasks((prev) => prev.map((t) => ({ ...t, pendingOfflineSync: false })));
        lastFetchedRef.current = {};
      }
    })();

    syncInFlightRef.current = run;
    try {
      await run;
    } finally {
      if (syncInFlightRef.current === run) {
        syncInFlightRef.current = null;
      }
    }
  }, [authUserId, authUserRole, isOfflineMode]);

  const loadTasksForPatient = useCallback(
    async (patientId: string, forceRefresh = false, date?: string) => {
      if (!authUserId || !patientId) return;

      const effectiveDate = date || formatLocalYYYYMMDD();
      const cacheKey = `${patientId}:${effectiveDate}`;
      const previousDate = lastDateByPatientRef.current[patientId];
      const canUsePatientDiskCache = authUserRole === 'PATIENT' && authUserId === patientId;

      // Date rolled over or explicit day changed for this patient: discard stale-day tasks immediately
      if (previousDate && previousDate !== effectiveDate) {
        setTasks((prev) => prev.filter((t) => t.patientId !== patientId || t.scheduledDate === effectiveDate));
        setErrorByScope((prev) => ({ ...prev, [cacheKey]: null }));
      }
      lastDateByPatientRef.current[patientId] = effectiveDate;

      if (inFlightRef.current[cacheKey] !== undefined) {
        return inFlightRef.current[cacheKey];
      }

      // If offline mode is active, hydrate directly from encrypted account cache without hanging on network
      if (isOfflineMode && canUsePatientDiskCache) {
        const expectedOfflineSession = sessionSeqRef.current;
        const cached = await readEncryptedUserCache<Task[]>(authUserId, `routines:${cacheKey}`);
        const queuedOps = await readOfflineRoutineQueue(authUserId);
        if (expectedOfflineSession !== sessionSeqRef.current) return;
        setPendingSyncCount(queuedOps.length);
        if (cached?.value) {
          const merged = applyQueuedOpsToTasks(cached.value, queuedOps);
          setTasks((prev) => [...prev.filter((t) => t.patientId !== patientId), ...merged]);
          setLoadedScopes((prev) => ({ ...prev, [cacheKey]: true }));
          setStaleAtByScope((prev) => ({ ...prev, [cacheKey]: cached.cachedAt }));
          setErrorByScope((prev) => ({ ...prev, [cacheKey]: null }));
        } else {
          setErrorByScope((prev) => ({
            ...prev,
            [cacheKey]: String(i18n.t('patient:home.noOfflineRoutines')),
          }));
        }
        return;
      }

      const socket = getSocket();
      if (socket) socket.emit('join:patient', patientId);

      const now = Date.now();
      const lastFetched = lastFetchedRef.current[cacheKey] || 0;
      const isStale = now - lastFetched > 15_000;
      const hasCachedForDate = tasksRef.current.some(
        (t) => t.patientId === patientId && t.scheduledDate === effectiveDate,
      );

      if (hasCachedForDate && !isStale && !forceRefresh) return;

      const expectedSession = sessionSeqRef.current;
      const sessionEpoch = getOfflineCacheSessionState().epoch;
      const reqSeq = (requestSeqByScopeRef.current[cacheKey] || 0) + 1;
      requestSeqByScopeRef.current[cacheKey] = reqSeq;

      const promise = (async () => {
        if (!hasCachedForDate) setLoading(true);
        try {
          if (canUsePatientDiskCache) {
            await syncOfflineRoutineQueue();
          }

          const rows = await fetchOccurrences(patientId, effectiveDate);
          if (
            expectedSession !== sessionSeqRef.current ||
            requestSeqByScopeRef.current[cacheKey] !== reqSeq ||
            lastDateByPatientRef.current[patientId] !== effectiveDate
          ) {
            return;
          }

          let mapped = rows
            .filter((row) => {
              const rowDate = normalizeDateKey(row.scheduled_date);
              return !rowDate || rowDate === effectiveDate;
            })
            .map(mapOccurrenceToTask);

          if (canUsePatientDiskCache) {
            const queuedOps = await readOfflineRoutineQueue(authUserId);
            if (expectedSession !== sessionSeqRef.current) return;
            setPendingSyncCount(queuedOps.length);
            mapped = applyQueuedOpsToTasks(mapped, queuedOps);
            await writeEncryptedUserCache(
              authUserId,
              `routines:${cacheKey}`,
              mapped,
              OFFLINE_CACHE_TTLS.ROUTINES_MS,
              Date.now(),
              { sessionEpoch },
            );
            if (expectedSession !== sessionSeqRef.current) return;
          }

          setTasks((prev) => [
            ...prev.filter((t) => t.patientId !== patientId),
            ...mapped,
          ]);
          lastFetchedRef.current[cacheKey] = Date.now();
          setLoadedScopes((prev) => ({ ...prev, [cacheKey]: true }));
          setStaleAtByScope((prev) => ({ ...prev, [cacheKey]: null }));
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
            setStaleAtByScope((prev) => ({ ...prev, [cacheKey]: null }));
            if (canUsePatientDiskCache) {
              void purgeOfflineCacheForUser(authUserId);
            }
          } else if (canUsePatientDiskCache && !tasksRef.current.some((t) => t.patientId === patientId && t.scheduledDate === effectiveDate)) {
            const cached = await readEncryptedUserCache<Task[]>(authUserId, `routines:${cacheKey}`);
            if (cached?.value) {
              const queuedOps = await readOfflineRoutineQueue(authUserId);
              setPendingSyncCount(queuedOps.length);
              const merged = applyQueuedOpsToTasks(cached.value, queuedOps);
              setTasks((prev) => [...prev.filter((t) => t.patientId !== patientId), ...merged]);
              setLoadedScopes((prev) => ({ ...prev, [cacheKey]: true }));
              setStaleAtByScope((prev) => ({ ...prev, [cacheKey]: cached.cachedAt }));
            }
          }
          setErrorByScope((prev) => ({
            ...prev,
            [cacheKey]: String(i18n.t('patient:home.loadRoutinesError')),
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
    [authUserId, authUserRole, isOfflineMode, applyQueuedOpsToTasks, syncOfflineRoutineQueue],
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
        throw new Error('Use undoTaskStatus to revert a completed routine occurrence.');
      }

      if (signingOffIdsRef.current.has(taskId)) {
        return;
      }

      const target = tasksRef.current.find((t) => t.id === taskId);
      if (!target) throw new Error('Routine occurrence not found in the current agenda');
      if (target.status === 'done' || target.canonicalStatus === 'COMPLETED') return;

      signingOffIdsRef.current.add(taskId);
      const expectedSession = sessionSeqRef.current;
      const sessionEpoch = getOfflineCacheSessionState().epoch;
      const clientOpId = generateClientOpId();
      const canQueueOffline =
        Boolean(authUserId) && authUserRole === 'PATIENT' && authUserId === target.patientId;

      const applyCompletedLocally = async (queued: boolean) => {
        if (expectedSession !== sessionSeqRef.current) return;
        const nowIso = new Date().toISOString();
        const isLate =
          target.canonicalStatus === 'OVERDUE' || target.status === 'overdue';
        let updatedForPatient: Task[] = [];
        setTasks((prev) => {
          const next = prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: 'done' as const,
                  canonicalStatus: 'COMPLETED' as const,
                  completedAt: nowIso,
                  signedOffAt: nowIso,
                  isLateCompletion: isLate,
                  pendingOfflineSync: queued,
                }
              : t,
          );
          updatedForPatient = next.filter(
            (t) => t.patientId === target.patientId && t.scheduledDate === target.scheduledDate,
          );
          return next;
        });
        if (canUseQueueCache(canQueueOffline, target.scheduledDate) && authUserId) {
          await writeEncryptedUserCache(
            authUserId,
            `routines:${target.patientId}:${target.scheduledDate || formatLocalYYYYMMDD()}`,
            updatedForPatient,
            OFFLINE_CACHE_TTLS.ROUTINES_MS,
            Date.now(),
            { sessionEpoch },
          );
        }
      };

      const canUseQueueCache = (ok: boolean, d: string) => Boolean(ok && d);
      let attemptedOfflineEnqueue = false;

      try {
        if (isOfflineMode && canQueueOffline && authUserId) {
          attemptedOfflineEnqueue = true;
          const enqueueResult = await enqueueOfflineRoutineOperation({
            clientOpId,
            userId: authUserId,
            patientId: target.patientId,
            routineId: target.routineId,
            occurrenceId: target.id,
            title: target.title,
            scheduledDate: target.scheduledDate || formatLocalYYYYMMDD(),
            opType: 'COMPLETE',
            notes,
          });
          if (!enqueueResult.ok) {
            throw new Error(enqueueResult.message);
          }
          if (expectedSession !== sessionSeqRef.current) return;
          setPendingSyncCount(enqueueResult.queueLength);
          await applyCompletedLocally(true);
          return;
        }

        await signOffOccurrence(taskId, notes, clientOpId);
        if (expectedSession !== sessionSeqRef.current) return;

        await applyCompletedLocally(false);
        const scopeDate = target.scheduledDate || formatLocalYYYYMMDD();
        lastFetchedRef.current[`${target.patientId}:${scopeDate}`] = 0;
        void loadTasksForPatient(target.patientId, true, scopeDate);
      } catch (err: any) {
        const httpStatus = err?.response?.status;
        if (!attemptedOfflineEnqueue && !httpStatus && canQueueOffline && authUserId) {
          const enqueueResult = await enqueueOfflineRoutineOperation({
            clientOpId,
            userId: authUserId,
            patientId: target.patientId,
            routineId: target.routineId,
            occurrenceId: target.id,
            title: target.title,
            scheduledDate: target.scheduledDate || formatLocalYYYYMMDD(),
            opType: 'COMPLETE',
            notes,
          });
          if (expectedSession !== sessionSeqRef.current) return;
          if (!enqueueResult.ok) {
            throw new Error(enqueueResult.message);
          }
          setPendingSyncCount(enqueueResult.queueLength);
          await applyCompletedLocally(true);
          return;
        }
        throw err;
      } finally {
        signingOffIdsRef.current.delete(taskId);
      }
    },
    [authUserId, authUserRole, isOfflineMode, loadTasksForPatient],
  );

  const undoTaskStatus = useCallback(
    async (taskId: string, reason?: string) => {
      if (signingOffIdsRef.current.has(taskId)) {
        return;
      }

      const target = tasksRef.current.find((t) => t.id === taskId);
      if (!target) throw new Error('Routine occurrence not found in the current agenda');
      if (target.status !== 'done' && target.canonicalStatus !== 'COMPLETED') return;

      signingOffIdsRef.current.add(taskId);
      const expectedSession = sessionSeqRef.current;
      const sessionEpoch = getOfflineCacheSessionState().epoch;
      const clientOpId = generateClientOpId();
      const canQueueOffline =
        Boolean(authUserId) && authUserRole === 'PATIENT' && authUserId === target.patientId;

      const applyUndoneLocally = async (queued: boolean, serverNextStatus?: RoutineOccurrence['status']) => {
        if (expectedSession !== sessionSeqRef.current) return;
        const sched = parseStrictHHMM(target.scheduled_time) ?? target.scheduled_time;
        const nowHHMM = formatLocalHHMM(new Date());
        const todayStr = formatLocalYYYYMMDD(new Date());
        const arrived =
          target.scheduledDate < todayStr ||
          (target.scheduledDate === todayStr && sched <= nowHHMM);
        const nextCanonical = serverNextStatus ?? (arrived ? 'ONGOING' : 'SCHEDULED');

        let updatedForPatient: Task[] = [];
        setTasks((prev) => {
          const next = prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: 'pending' as const,
                  canonicalStatus: nextCanonical,
                  completedAt: undefined,
                  signedOffAt: undefined,
                  pendingOfflineSync: queued,
                }
              : t,
          );
          updatedForPatient = next.filter(
            (t) => t.patientId === target.patientId && t.scheduledDate === target.scheduledDate,
          );
          return next;
        });

        if (canQueueOffline && authUserId) {
          await writeEncryptedUserCache(
            authUserId,
            `routines:${target.patientId}:${target.scheduledDate || formatLocalYYYYMMDD()}`,
            updatedForPatient,
            OFFLINE_CACHE_TTLS.ROUTINES_MS,
            Date.now(),
            { sessionEpoch },
          );
        }
      };

      let attemptedOfflineEnqueue = false;
      try {
        if (isOfflineMode && canQueueOffline && authUserId) {
          attemptedOfflineEnqueue = true;
          const enqueueResult = await enqueueOfflineRoutineOperation({
            clientOpId,
            userId: authUserId,
            patientId: target.patientId,
            routineId: target.routineId,
            occurrenceId: target.id,
            title: target.title,
            scheduledDate: target.scheduledDate || formatLocalYYYYMMDD(),
            opType: 'UNDO',
            reason,
          });
          if (!enqueueResult.ok) {
            throw new Error(enqueueResult.message);
          }
          if (expectedSession !== sessionSeqRef.current) return;
          setPendingSyncCount(enqueueResult.queueLength);
          await applyUndoneLocally(true);
          return;
        }

        const res = await undoOccurrenceCompletion(taskId, reason, clientOpId);
        if (expectedSession !== sessionSeqRef.current) return;

        await applyUndoneLocally(false, res?.occurrence?.status);
        const scopeDate = target.scheduledDate || formatLocalYYYYMMDD();
        lastFetchedRef.current[`${target.patientId}:${scopeDate}`] = 0;
        void loadTasksForPatient(target.patientId, true, scopeDate);
      } catch (err: any) {
        const httpStatus = err?.response?.status;
        if (!attemptedOfflineEnqueue && !httpStatus && canQueueOffline && authUserId) {
          const enqueueResult = await enqueueOfflineRoutineOperation({
            clientOpId,
            userId: authUserId,
            patientId: target.patientId,
            routineId: target.routineId,
            occurrenceId: target.id,
            title: target.title,
            scheduledDate: target.scheduledDate || formatLocalYYYYMMDD(),
            opType: 'UNDO',
            reason,
          });
          if (expectedSession !== sessionSeqRef.current) return;
          if (!enqueueResult.ok) {
            throw new Error(enqueueResult.message);
          }
          setPendingSyncCount(enqueueResult.queueLength);
          await applyUndoneLocally(true);
          return;
        }
        throw err;
      } finally {
        signingOffIdsRef.current.delete(taskId);
      }
    },
    [authUserId, authUserRole, isOfflineMode, loadTasksForPatient],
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

  const getStaleTimestampForScope = useCallback(
    (patientId: string, date?: string) => {
      if (!patientId) return null;
      const scopeKey = `${patientId}:${date || formatLocalYYYYMMDD()}`;
      return staleAtByScope[scopeKey] ?? null;
    },
    [staleAtByScope],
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
      staleAtByScope,
      pendingSyncCount,
      syncConflicts,
      dismissSyncConflicts,
      loadTasksForPatient,
      updateTaskStatus,
      undoTaskStatus,
      syncOfflineRoutineQueue,
      getTasksForPatient,
      getErrorForScope,
      getStaleTimestampForScope,
      hasLoadedScope,
    }),
    [
      tasks,
      loading,
      errorByScope,
      loadedScopes,
      staleAtByScope,
      pendingSyncCount,
      syncConflicts,
      dismissSyncConflicts,
      loadTasksForPatient,
      updateTaskStatus,
      undoTaskStatus,
      syncOfflineRoutineQueue,
      getTasksForPatient,
      getErrorForScope,
      getStaleTimestampForScope,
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
