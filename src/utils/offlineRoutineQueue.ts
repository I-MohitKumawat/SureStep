/**
 * SureStep — src/utils/offlineRoutineQueue.ts
 *
 * Encrypted, account-scoped FIFO queue for offline routine sign-off & undo actions.
 * Guarantees:
 *   - Serialized per-user read-modify-write mutex prevents lost operations on concurrent taps or sync.
 *   - Explicit storage failure and capacity limits (never silently drops older items or fakes success).
 *   - Differential FIFO reconciliation preserves operations enqueued while sync is in flight.
 *   - Structured rejectedOperations metadata for visible UI sync conflict feedback.
 */
import * as Crypto from 'expo-crypto';
import {
  getOfflineCacheSessionState,
  OFFLINE_CACHE_TTLS,
  readEncryptedUserCache,
  removeEncryptedUserCache,
  writeEncryptedUserCache,
} from './offlineCache';

export type OfflineRoutineOpType = 'COMPLETE' | 'UNDO';

export interface QueuedRoutineOperation {
  clientOpId: string;
  userId: string;
  patientId: string;
  routineId: string;
  occurrenceId: string;
  title?: string;
  scheduledDate: string;
  opType: OfflineRoutineOpType;
  notes?: string;
  reason?: string;
  queuedAt: string;
}

export interface RejectedOfflineRoutineOp {
  clientOpId: string;
  occurrenceId: string;
  title?: string;
  opType: OfflineRoutineOpType;
  status?: number;
  reason: string;
}

export type EnqueueOfflineRoutineResult =
  | {
      ok: true;
      operation: QueuedRoutineOperation;
      queueLength: number;
    }
  | {
      ok: false;
      code: 'INVALID_INPUT' | 'QUEUE_FULL' | 'STORAGE_FAILED';
      message: string;
      queueLength: number;
    };

export const MAX_QUEUED_OPS = 100;
const QUEUE_SCOPE = 'routine_op_queue';

const queueLocks = new Map<string, Promise<unknown>>();
const activeSyncByUser = new Map<string, Promise<ReconcileRoutineQueueResult>>();

function runWithQueueLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = queueLocks.get(userId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  const tracked = next.finally(() => {
    if (queueLocks.get(userId) === tracked) {
      queueLocks.delete(userId);
    }
  });
  queueLocks.set(userId, tracked);
  return next;
}

export function generateClientOpId(): string {
  try {
    return Crypto.randomUUID();
  } catch {
    return `op_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

async function readQueueUnsafe(
  userId: string,
  now = Date.now(),
): Promise<QueuedRoutineOperation[]> {
  if (!userId) return [];
  const res = await readEncryptedUserCache<QueuedRoutineOperation[]>(userId, QUEUE_SCOPE, { now });
  if (!res || !Array.isArray(res.value)) return [];
  return res.value.filter((op) => op && op.userId === userId && op.occurrenceId && op.clientOpId);
}

export async function readOfflineRoutineQueue(
  userId: string,
  now = Date.now(),
): Promise<QueuedRoutineOperation[]> {
  if (!userId) return [];
  return runWithQueueLock(userId, () => readQueueUnsafe(userId, now));
}

export async function enqueueOfflineRoutineOperation(
  op: Omit<QueuedRoutineOperation, 'clientOpId' | 'queuedAt'> & { clientOpId?: string },
  now = Date.now(),
): Promise<EnqueueOfflineRoutineResult> {
  if (!op.userId || !op.patientId || !op.occurrenceId) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Missing required routine operation details.',
      queueLength: 0,
    };
  }

  return runWithQueueLock(op.userId, async () => {
    const existing = await readQueueUnsafe(op.userId, now);
    if (existing.length >= MAX_QUEUED_OPS) {
      return {
        ok: false,
        code: 'QUEUE_FULL',
        message: `Offline queue is full (${MAX_QUEUED_OPS} pending changes). Connect to the internet to sync before making more offline routine updates.`,
        queueLength: existing.length,
      };
    }

    const fullOp: QueuedRoutineOperation = {
      ...op,
      clientOpId: op.clientOpId || generateClientOpId(),
      queuedAt: new Date(now).toISOString(),
    };

    const next = [...existing, fullOp];
    const written = await writeEncryptedUserCache(
      op.userId,
      QUEUE_SCOPE,
      next,
      OFFLINE_CACHE_TTLS.QUEUE_MS,
      now,
    );

    if (!written) {
      return {
        ok: false,
        code: 'STORAGE_FAILED',
        message: 'Could not save offline routine change securely on this device. Connect to the internet and try again.',
        queueLength: existing.length,
      };
    }

    return {
      ok: true,
      operation: fullOp,
      queueLength: next.length,
    };
  });
}

export async function clearOfflineRoutineQueue(userId: string): Promise<void> {
  if (!userId) return;
  await runWithQueueLock(userId, () => removeEncryptedUserCache(userId, QUEUE_SCOPE));
}

export interface ReconcileRoutineQueueResult {
  syncedCount: number;
  droppedCount: number;
  remainingCount: number;
  authRevoked: boolean;
  rejectedOperations: RejectedOfflineRoutineOp[];
  storageWriteFailed?: boolean;
}

/**
 * Replays queued routine operations strictly in FIFO order using idempotent clientOpId.
 * - Serializes concurrent sync invocations per user.
 * - Uses differential commit under queue lock so operations enqueued while replay is in flight are preserved.
 * - Records detailed rejectedOperations when server returns 400/404/409/422.
 * - Halts replay on transient network/5xx errors without losing pending entries.
 */
export async function reconcileOfflineRoutineQueue(
  userId: string,
  executors: {
    signOff: (
      occurrenceId: string,
      notes?: string,
      clientOpId?: string,
      clientCompletedAt?: string,
    ) => Promise<unknown>;
    undo: (
      occurrenceId: string,
      reason?: string,
      clientOpId?: string,
      clientOccurredAt?: string,
    ) => Promise<unknown>;
    shouldContinue?: () => boolean;
  },
  now = Date.now(),
): Promise<ReconcileRoutineQueueResult> {
  if (!userId) {
    return {
      syncedCount: 0,
      droppedCount: 0,
      remainingCount: 0,
      authRevoked: false,
      rejectedOperations: [],
    };
  }

  const inFlight = activeSyncByUser.get(userId);
  if (inFlight) {
    return inFlight;
  }

  const run = (async (): Promise<ReconcileRoutineQueueResult> => {
    const startEpoch = getOfflineCacheSessionState().epoch;
    const queue = await readOfflineRoutineQueue(userId, now);
    if (queue.length === 0) {
      return {
        syncedCount: 0,
        droppedCount: 0,
        remainingCount: 0,
        authRevoked: false,
        rejectedOperations: [],
      };
    }

    let syncedCount = 0;
    let droppedCount = 0;
    let authRevoked = false;
    const settledOpIds = new Set<string>();
    const rejectedOperations: RejectedOfflineRoutineOp[] = [];

    for (let i = 0; i < queue.length; i++) {
      if (executors.shouldContinue && !executors.shouldContinue()) {
        break;
      }
      const currentSession = getOfflineCacheSessionState();
      if (currentSession.fenced && (currentSession.activeUserId !== userId || currentSession.epoch !== startEpoch)) {
        break;
      }

      const op = queue[i];
      try {
        if (op.opType === 'COMPLETE') {
          await executors.signOff(op.occurrenceId, op.notes, op.clientOpId, op.queuedAt);
        } else {
          await executors.undo(op.occurrenceId, op.reason, op.clientOpId, op.queuedAt);
        }
        settledOpIds.add(op.clientOpId);
        syncedCount++;
      } catch (err: any) {
        const httpStatus = err?.response?.status;
        if (httpStatus === 401 || httpStatus === 403) {
          authRevoked = true;
          await clearOfflineRoutineQueue(userId);
          return {
            syncedCount,
            droppedCount,
            remainingCount: 0,
            authRevoked: true,
            rejectedOperations,
          };
        }
        if (httpStatus === 400 || httpStatus === 404 || httpStatus === 409 || httpStatus === 422) {
          settledOpIds.add(op.clientOpId);
          droppedCount++;
          rejectedOperations.push({
            clientOpId: op.clientOpId,
            occurrenceId: op.occurrenceId,
            title: op.title,
            opType: op.opType,
            status: httpStatus,
            reason:
              err?.response?.data?.error?.message ||
              err?.message ||
              'Routine state changed on server before sync.',
          });
          continue;
        }
        // Network or transient server error: preserve this and any later operations
        break;
      }
    }

    const commitOutcome = await runWithQueueLock(userId, async () => {
      if (executors.shouldContinue && !executors.shouldContinue()) {
        const latest = await readQueueUnsafe(userId, now);
        return { remainingCount: latest.length, storageWriteFailed: false };
      }
      const currentSession = getOfflineCacheSessionState();
      if (currentSession.fenced && (currentSession.activeUserId !== userId || currentSession.epoch !== startEpoch)) {
        return { remainingCount: 0, storageWriteFailed: false };
      }

      const latest = await readQueueUnsafe(userId, now);
      const nextRemaining = latest.filter((item) => !settledOpIds.has(item.clientOpId));
      if (nextRemaining.length === 0) {
        await removeEncryptedUserCache(userId, QUEUE_SCOPE);
        return { remainingCount: 0, storageWriteFailed: false };
      }
      const ok = await writeEncryptedUserCache(
        userId,
        QUEUE_SCOPE,
        nextRemaining,
        OFFLINE_CACHE_TTLS.QUEUE_MS,
        now,
        { sessionEpoch: startEpoch },
      );
      return {
        remainingCount: nextRemaining.length,
        storageWriteFailed: !ok,
      };
    });

    return {
      syncedCount,
      droppedCount,
      remainingCount: commitOutcome.remainingCount,
      authRevoked,
      rejectedOperations,
      storageWriteFailed: commitOutcome.storageWriteFailed,
    };
  })().finally(() => {
    if (activeSyncByUser.get(userId) === run) {
      activeSyncByUser.delete(userId);
    }
  });

  activeSyncByUser.set(userId, run);
  return run;
}
