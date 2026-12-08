/**
 * SureStep — src/services/routineService.ts
 *
 * Canonical client for routine definitions, routine occurrences, and
 * occurrence sign-off.
 *
 * Baselines:
 *   - docs/architecture/TARGET_ARCHITECTURE.md (Sections 3.4, 4.3, 5.2)
 *   - docs/workflows/04-PATIENT-CARE.md (Sections 3, 12, 14, 26)
 *
 * There is no Skip, Missed, Snoozed, or "unsure" state. The only care
 * participation mutation is signing off a scheduled/ongoing occurrence.
 */
import { Platform } from 'react-native';
import apiClient from './apiClient';

export type RoutineCategory =
  | 'MEDICATION'
  | 'MEAL'
  | 'EXERCISE'
  | 'HYGIENE'
  | 'APPOINTMENT'
  | 'ACTIVITY'
  | 'CUSTOM';

export type RoutineStatus = 'SCHEDULED' | 'ONGOING' | 'COMPLETED' | 'OVERDUE' | 'CANCELLED';

export interface RoutineSchedulePattern {
  frequency?: 'DAILY' | 'WEEKLY' | string;
  time?: string;
  daysOfWeek?: number[];
  times?: string[];
}

export interface RoutineInstruction {
  id: string;
  title: string;
  description?: string;
  mediaId?: string | null;
  photoUrl?: string | null;
}

export interface UploadedRoutineMedia {
  mediaId: string;
  photoUrl: string;
  mimeType: string;
  sizeBytes: number;
}

export interface RoutineDefinition {
  id: string;
  patient_id: string;
  title: string;
  category: RoutineCategory;
  category_label?: string | null;
  linked_activity_id?: string | null;
  is_optional?: boolean;
  schedule_timezone?: string;
  description: string | null;
  instructions?: RoutineInstruction[] | null;
  notes?: string | null;
  schedule_pattern: RoutineSchedulePattern;
  is_active: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface RoutineOccurrence {
  id: string;
  routine_id: string;
  patient_id: string;
  title: string;
  category: RoutineCategory;
  category_label?: string | null;
  linked_activity_id?: string | null;
  is_optional?: boolean;
  schedule_timezone?: string;
  description: string | null;
  instructions?: RoutineInstruction[] | null;
  notes?: string | null;
  photo_url?: string | null;
  scheduled_date: string;
  scheduled_time: string;
  status: RoutineStatus;
  started_at?: string | null;
  completed_at?: string | null;
  completed_by?: string | null;
  completed_by_name?: string | null;
  completed_by_role?: string | null;
  completion_source?: 'PATIENT_SELF' | 'CAREGIVER_ASSISTED' | 'FAMILY' | null;
  completion_notes?: string | null;
  signed_off_at?: string | null;
  completion_server_received_at?: string | null;
  is_late_completion?: boolean;
  completion_event_count?: number;
  created_at: string;
}

export interface RoutineCompletionEventRecord {
  id: string;
  occurrence_id: string;
  routine_id: string;
  patient_id: string;
  event_type: 'COMPLETED' | 'UNDONE';
  actor_id: string;
  actor_role: string;
  actor_name?: string | null;
  completion_source?: string | null;
  reason?: string | null;
  client_op_id?: string | null;
  occurred_at: string;
}

export interface CreateRoutineDTO {
  title: string;
  category: RoutineCategory;
  categoryLabel?: string | null;
  linkedActivityId?: string | null;
  isOptional?: boolean;
  scheduleTimezone?: string;
  description?: string | null;
  instructions?: RoutineInstruction[] | null;
  notes?: string | null;
  schedulePattern: RoutineSchedulePattern;
}

export interface UpdateRoutineDTO {
  title?: string;
  category?: RoutineCategory;
  categoryLabel?: string | null;
  linkedActivityId?: string | null;
  isOptional?: boolean;
  scheduleTimezone?: string;
  description?: string | null;
  instructions?: RoutineInstruction[] | null;
  notes?: string | null;
  schedulePattern?: RoutineSchedulePattern;
  isActive?: boolean;
}

// ─── Routine Definitions ──────────────────────────────────────────────────────

export async function fetchRoutineDefinitions(
  patientId: string,
  includeInactive = false
): Promise<RoutineDefinition[]> {
  const res = await apiClient.get(`/patients/${patientId}/routines`, {
    params: includeInactive ? { includeInactive: 'true' } : undefined,
    timeout: 10_000,
  });
  const routines: RoutineDefinition[] = res.data?.data?.routines ?? res.data?.routines ?? [];
  return includeInactive ? routines : routines.filter((r) => r.is_active !== false);
}

export async function getRoutineDefinition(
  patientId: string,
  routineId: string
): Promise<RoutineDefinition | null> {
  const res = await apiClient.get(`/patients/${patientId}/routines/${routineId}`, {
    timeout: 10_000,
  });
  return res.data?.data?.routine ?? res.data?.routine ?? null;
}

export async function createRoutineDefinition(
  patientId: string,
  dto: CreateRoutineDTO
): Promise<RoutineDefinition> {
  const res = await apiClient.post(`/patients/${patientId}/routines`, dto, {
    timeout: 12_000,
  });
  return res.data?.data?.routine ?? res.data?.routine;
}

export async function updateRoutineDefinition(
  patientId: string,
  routineId: string,
  dto: UpdateRoutineDTO
): Promise<RoutineDefinition> {
  const res = await apiClient.patch(`/patients/${patientId}/routines/${routineId}`, dto, {
    timeout: 12_000,
  });
  return res.data?.data?.routine ?? res.data?.routine;
}

export async function deleteRoutineDefinition(
  patientId: string,
  routineId: string
): Promise<void> {
  await apiClient.delete(`/patients/${patientId}/routines/${routineId}`, { timeout: 10_000 });
}

export async function uploadRoutineInstructionImage(
  patientId: string,
  asset: {
    uri: string;
    fileName?: string | null;
    mimeType?: string | null;
  },
  onProgress?: (percent: number) => void,
): Promise<UploadedRoutineMedia> {
  const rawName = asset.fileName || asset.uri.split('/').pop()?.split('?')[0] || `step_${Date.now()}.jpg`;
  const extMatch = /\.(\w+)$/.exec(rawName);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
  const normalizedExt = ext === 'png' || ext === 'webp' ? ext : 'jpg';
  const filename = extMatch ? rawName : `step_${Date.now()}.${normalizedExt}`;
  const mimeType =
    asset.mimeType && ['image/jpeg', 'image/png', 'image/webp'].includes(asset.mimeType.toLowerCase())
      ? asset.mimeType.toLowerCase()
      : normalizedExt === 'png'
        ? 'image/png'
        : normalizedExt === 'webp'
          ? 'image/webp'
          : 'image/jpeg';

  const formData = new FormData();
  if (Platform.OS === 'web' && (asset.uri.startsWith('blob:') || asset.uri.startsWith('data:'))) {
    const resp = await fetch(asset.uri);
    const blob = await resp.blob();
    formData.append('photo', blob, filename);
  } else {
    formData.append('photo', {
      uri: asset.uri,
      name: filename,
      type: mimeType,
    } as any);
  }

  const res = await apiClient.post(`/patients/${patientId}/routines/media`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60_000,
    onUploadProgress: (evt) => {
      if (!onProgress) return;
      if (evt.total && evt.total > 0) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    },
  });

  const payload = res.data?.data ?? res.data;
  if (!payload?.mediaId || !payload?.photoUrl) {
    throw new Error('Image upload succeeded but did not return a valid media reference.');
  }
  onProgress?.(100);
  return {
    mediaId: payload.mediaId,
    photoUrl: payload.photoUrl,
    mimeType: payload.mimeType || mimeType,
    sizeBytes: Number(payload.sizeBytes ?? 0),
  };
}

// ─── Routine Occurrences & Sign-Off ───────────────────────────────────────────

export async function fetchOccurrences(
  patientId: string,
  date?: string
): Promise<RoutineOccurrence[]> {
  const res = await apiClient.get(`/patients/${patientId}/routines/occurrences`, {
    params: date ? { date } : undefined,
    timeout: 10_000,
  });
  const payload = res?.data?.data ?? res?.data;
  if (!payload || !Array.isArray(payload.occurrences)) {
    throw new Error('Malformed routine occurrences response');
  }
  return payload.occurrences;
}

/** @deprecated Use fetchOccurrences(patientId, date); kept as a named convenience. */
export const fetchTodayOccurrences = (patientId: string) => fetchOccurrences(patientId);

export async function signOffOccurrence(
  occurrenceId: string,
  notes?: string,
  clientOpId?: string,
  clientCompletedAt?: string,
): Promise<any> {
  const res = await apiClient.post(
    `/routines/occurrences/${occurrenceId}/sign-off`,
    {
      notes,
      ...(clientOpId ? { clientOpId } : {}),
      ...(clientCompletedAt ? { clientCompletedAt } : {}),
    },
    { timeout: 10_000 },
  );
  return res.data?.data ?? res.data;
}

export async function undoOccurrenceCompletion(
  occurrenceId: string,
  reason?: string,
  clientOpId?: string,
  clientOccurredAt?: string,
): Promise<any> {
  const res = await apiClient.post(
    `/routines/occurrences/${occurrenceId}/undo`,
    {
      ...(reason ? { reason } : {}),
      ...(clientOpId ? { clientOpId } : {}),
      ...(clientOccurredAt ? { clientOccurredAt } : {}),
    },
    { timeout: 10_000 },
  );
  return res.data?.data ?? res.data;
}

export async function fetchOccurrenceHistory(
  occurrenceId: string,
): Promise<RoutineCompletionEventRecord[]> {
  const res = await apiClient.get(`/routines/occurrences/${occurrenceId}/history`, {
    timeout: 10_000,
  });
  const payload = res?.data?.data ?? res?.data;
  return Array.isArray(payload?.events) ? payload.events : [];
}

// ─── Display Helpers ──────────────────────────────────────────────────────────

const CATEGORY_ALIASES: Record<string, RoutineCategory> = {
  MEDICATION: 'MEDICATION',
  MEDS: 'MEDICATION',
  MEAL: 'MEAL',
  MEALS: 'MEAL',
  FOOD: 'MEAL',
  NUTRITION: 'MEAL',
  NUTRITION_MEALS: 'MEAL',
  EXERCISE: 'EXERCISE',
  WALK: 'EXERCISE',
  HYGIENE: 'HYGIENE',
  PERSONAL_CARE: 'HYGIENE',
  APPOINTMENT: 'APPOINTMENT',
  THERAPY: 'APPOINTMENT',
  ACTIVITY: 'ACTIVITY',
  GAMES: 'ACTIVITY',
  RELAXING: 'ACTIVITY',
  CUSTOM: 'CUSTOM',
};

/**
 * Returns the canonical RoutineCategory for recognized values/aliases, or
 * null when empty or unrecognized (never coerces unknown values silently).
 */
export function tryNormalizeRoutineCategory(value?: string | null): RoutineCategory | null {
  const cleaned = (value || '')
    .trim()
    .toUpperCase()
    .replace(/&/g, ' ')
    .replace(/\s+/g, '_');
  if (!cleaned) return null;
  return CATEGORY_ALIASES[cleaned] ?? null;
}

export function normalizeRoutineCategory(value?: string | null): RoutineCategory {
  return tryNormalizeRoutineCategory(value) ?? 'APPOINTMENT';
}
