/**
 * SureStep — src/services/activityService.ts
 *
 * Canonical voluntary activity recording & history client.
 * Zero clinical scoring, zero mock history, and authorized-only family portrait loading.
 */
import apiClient, { API_BASE_URL } from './apiClient';
import { fetchPatientMemories, type MemoryItem } from './memoryService';
import { fetchConnectedPeople, type ConnectedPerson } from './relationshipService';
import { classifyMemoryMediaUri } from '../utils/routineMediaUri';
import i18n from '../i18n';

export type CanonicalActivityType =
  | 'PHOTO_MATCH'
  | 'MEMORY_MATCH'
  | 'WORD_GAME'
  | 'PUZZLE'
  | 'GENTLE_MOVEMENT'
  | 'MUSIC_LISTEN'
  | 'QUIET_REFLECTION'
  | 'BREATHING_GUIDE';

export interface ActivityCompletionMeta {
  activityType?: CanonicalActivityType;
  variant?: string | null;
  metrics?: Record<string, unknown>;
}

export interface ActivityAttemptRecord {
  id: string;
  patient_id: string;
  activity_type: CanonicalActivityType | string;
  activity_id?: string | null;
  variant?: string | null;
  client_session_id?: string | null;
  duration_seconds: number;
  completed: boolean;
  completed_at?: string | null;
  created_at: string;
  metrics?: Record<string, unknown>;
}

export interface ActivityHistoryResponse {
  activities: ActivityAttemptRecord[];
  has_more: boolean;
  next_cursor: string | null;
  clinical_disclaimer: string | null;
}

export interface FamiliarPersonCard {
  personId: string;
  name: string;
  relationship: string;
  portraitUri: string;
  isPrivateMemoryMedia: boolean;
}

const DISALLOWED_EXTERNAL_AVATAR_HOSTS = new Set([
  'ui-avatars.com',
  'www.gravatar.com',
  'gravatar.com',
  'api.dicebear.com',
  'avatars.dicebear.com',
]);

export const ACTIVITY_TYPE_MAP: Record<
  string,
  { activityType: CanonicalActivityType; defaultVariant?: string; title: string }
> = {
  'memory-match': { activityType: 'MEMORY_MATCH', title: 'Match the pairs' },
  'word-search': { activityType: 'WORD_GAME', defaultVariant: 'HOME', title: 'Make a word' },
  'jigsaw-puzzle': { activityType: 'PUZZLE', defaultVariant: '1-4', title: 'Number puzzle' },
  'sit-and-step': { activityType: 'GENTLE_MOVEMENT', defaultVariant: 'seated-steps', title: 'Seated steps' },
  'spin-and-strengthen': { activityType: 'GENTLE_MOVEMENT', defaultVariant: 'arm-circles', title: 'Arm circles' },
  'neck-relief': { activityType: 'GENTLE_MOVEMENT', defaultVariant: 'neck-movement', title: 'Gentle neck movement' },
  'music-listen': { activityType: 'MUSIC_LISTEN', title: 'Listen to music' },
  'meditation': { activityType: 'QUIET_REFLECTION', title: 'Quiet moments' },
  'breathing-exercise': { activityType: 'BREATHING_GUIDE', title: 'Breathe and relax' },
};

const REPORT_LABELS: Record<string, string> = {
  PHOTO_MATCH: 'Family photo matching',
  MEMORY_MATCH: 'Match the pairs',
  WORD_GAME: 'Make a word',
  PUZZLE: 'Number puzzle',
  GENTLE_MOVEMENT: 'Gentle movement',
  MUSIC_LISTEN: 'Listen to music',
  QUIET_REFLECTION: 'Quiet moments',
  BREATHING_GUIDE: 'Breathe and relax',
};

export function resolveActivityDescriptor(
  activityId: string,
  meta?: ActivityCompletionMeta,
): { activityType: CanonicalActivityType; variant: string | null } {
  const base = ACTIVITY_TYPE_MAP[activityId];
  const activityType = meta?.activityType ?? base?.activityType ?? 'PUZZLE';
  const variant = meta?.variant ?? base?.defaultVariant ?? null;
  return { activityType, variant };
}

const ACTIVITY_ID_TRANSLATION_KEYS: Record<string, string> = {
  'memory-match': 'patient:activities.pairsTitle',
  'word-search': 'patient:activities.wordTitle',
  'jigsaw-puzzle': 'patient:activities.numberTitle',
  'sit-and-step': 'patient:activities.stepsTitle',
  'spin-and-strengthen': 'patient:activities.armTitle',
  'neck-relief': 'patient:activities.neckTitle',
  'music-listen': 'patient:activities.musicTitle',
  'meditation': 'patient:activities.quietTitle',
  'breathing-exercise': 'patient:activities.breatheTitle',
};

const REPORT_TYPE_TRANSLATION_KEYS: Record<string, string> = {
  PHOTO_MATCH: 'patient:activityReports.photoMatchingTitle',
  MEMORY_MATCH: 'patient:activities.pairsTitle',
  WORD_GAME: 'patient:activities.wordTitle',
  PUZZLE: 'patient:activities.numberTitle',
  GENTLE_MOVEMENT: 'caregiver:dashboard.gentleMovement',
  MUSIC_LISTEN: 'patient:activities.musicTitle',
  QUIET_REFLECTION: 'patient:activities.quietTitle',
  BREATHING_GUIDE: 'patient:activities.breatheTitle',
};

export function resolveActivityHistoryLabel(row: Pick<ActivityAttemptRecord, 'activity_type' | 'activity_id' | 'variant'>): string {
  if (row.activity_id && ACTIVITY_TYPE_MAP[row.activity_id]) {
    const key = ACTIVITY_ID_TRANSLATION_KEYS[row.activity_id];
    const base = key ? i18n.t(key as any) : ACTIVITY_TYPE_MAP[row.activity_id].title;
    if (row.activity_type === 'PHOTO_MATCH') return i18n.t('patient:activityReports.photoMatchingTitle');
    if (row.variant && !['HOME', '1-4', 'seated-steps', 'arm-circles', 'neck-movement'].includes(row.variant)) {
      return `${base} · ${row.variant}`;
    }
    return base;
  }
  const typeKey = REPORT_TYPE_TRANSLATION_KEYS[row.activity_type];
  if (typeKey) return i18n.t(typeKey as any);
  return REPORT_LABELS[row.activity_type] ?? i18n.t('patient:activityReports.genericActivity');
}

export function createClientSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `act-${Date.now()}-${rand}`;
}

export async function recordPatientActivityAttempt(
  patientId: string,
  payload: {
    activityId: string;
    activityType: CanonicalActivityType;
    variant?: string | null;
    clientSessionId: string;
    durationSeconds: number;
    completed: boolean;
    metrics?: Record<string, unknown>;
  },
): Promise<{ activity: ActivityAttemptRecord | null; deduplicated: boolean }> {
  if (!patientId) {
    throw new Error('Patient account required to record activity');
  }

  const res = await apiClient.post(`/patients/${patientId}/activities`, {
    activity_id: payload.activityId,
    activity_type: payload.activityType,
    variant: payload.variant ?? null,
    client_session_id: payload.clientSessionId,
    duration_seconds: Math.max(0, Math.round(payload.durationSeconds)),
    completed: Boolean(payload.completed),
    metrics: payload.metrics ?? {},
  });

  const data = res.data?.data ?? res.data;
  return {
    activity: data?.activity ?? null,
    deduplicated: Boolean(data?.deduplicated),
  };
}

export async function fetchPatientActivityHistory(
  patientId: string,
  options?: { limit?: number; cursor?: string | null; signal?: AbortSignal },
): Promise<ActivityHistoryResponse> {
  const params: Record<string, string | number> = {
    limit: options?.limit ?? 20,
  };
  if (options?.cursor) {
    params.cursor = options.cursor;
  }

  const res = await apiClient.get(`/patients/${patientId}/activities`, {
    params,
    signal: options?.signal,
  });

  const payload = res.data?.data ?? res.data;
  const rows = payload?.activities;
  if (
    !Array.isArray(rows) ||
    rows.some(
      (r: any) => !r || typeof r.id !== 'string' || typeof r.activity_type !== 'string',
    )
  ) {
    throw new Error('Unexpected activity history response');
  }

  return {
    activities: rows,
    has_more: Boolean(payload?.has_more),
    next_cursor: typeof payload?.next_cursor === 'string' ? payload.next_cursor : null,
    clinical_disclaimer:
      typeof payload?.clinical_disclaimer === 'string' ? payload.clinical_disclaimer : null,
  };
}

/**
 * Validates that a portrait URL is either:
 *   1. An authorized private Batch 02 memory media URL belonging to `patientId`, OR
 *   2. An explicit external HTTPS uploaded profile photo (excluding third-party avatar generators).
 */
export function classifyGenuinePortraitUri(
  rawUri: string | null | undefined,
  patientId: string,
): { valid: boolean; uri: string; isPrivateMemoryMedia: boolean } {
  const classified = classifyMemoryMediaUri(rawUri, API_BASE_URL);
  if (classified.kind === 'authorized-media') {
    const expectedPrefix = `/patients/${patientId}/memories/media/`;
    if (!classified.apiRelativePath?.startsWith(expectedPrefix)) {
      return { valid: false, uri: '', isPrivateMemoryMedia: false };
    }
    return { valid: true, uri: classified.resolvedUrl, isPrivateMemoryMedia: true };
  }
  if (classified.kind === 'public-external') {
    try {
      const parsed = new URL(classified.resolvedUrl);
      if (parsed.protocol !== 'https:') {
        return { valid: false, uri: '', isPrivateMemoryMedia: false };
      }
      if (DISALLOWED_EXTERNAL_AVATAR_HOSTS.has(parsed.hostname.toLowerCase())) {
        return { valid: false, uri: '', isPrivateMemoryMedia: false };
      }
      return { valid: true, uri: classified.resolvedUrl, isPrivateMemoryMedia: false };
    } catch {
      return { valid: false, uri: '', isPrivateMemoryMedia: false };
    }
  }
  return { valid: false, uri: '', isPrivateMemoryMedia: false };
}

/**
 * Loads up to 4 verified, currently-connected My People portraits for familiar face/name matching.
 * Uses only live connected people + authorized patient photo memories.
 */
export async function loadAuthorizedFamiliarPortraits(
  patientId: string,
): Promise<FamiliarPersonCard[]> {
  if (!patientId) return [];

  const [people, memoriesRes] = await Promise.all([
    fetchConnectedPeople({ throwOnError: true }),
    fetchPatientMemories(patientId, { limit: 50, throwOnError: true }),
  ]);

  const photoMemoriesByPerson = new Map<string, MemoryItem>();
  for (const mem of memoriesRes.memories) {
    if (mem.media_type !== 'PHOTO' || !mem.associated_person_id) continue;
    if (!photoMemoriesByPerson.has(mem.associated_person_id)) {
      const check = classifyGenuinePortraitUri(mem.media_key, patientId);
      if (check.valid) {
        photoMemoriesByPerson.set(mem.associated_person_id, mem);
      }
    }
  }

  const cards: FamiliarPersonCard[] = [];
  const seenPersonIds = new Set<string>();

  for (const person of people as ConnectedPerson[]) {
    if (!person.id || !person.name?.trim() || seenPersonIds.has(person.id)) continue;

    const profileCheck = classifyGenuinePortraitUri(person.photoUrl, patientId);
    if (profileCheck.valid) {
      seenPersonIds.add(person.id);
      cards.push({
        personId: person.id,
        name: person.name.trim(),
        relationship: person.relationship?.trim() || 'Family & Care',
        portraitUri: profileCheck.uri,
        isPrivateMemoryMedia: profileCheck.isPrivateMemoryMedia,
      });
    } else {
      const taggedPhoto = photoMemoriesByPerson.get(person.id);
      if (taggedPhoto) {
        const memCheck = classifyGenuinePortraitUri(taggedPhoto.media_key, patientId);
        if (memCheck.valid) {
          seenPersonIds.add(person.id);
          cards.push({
            personId: person.id,
            name: person.name.trim(),
            relationship: person.relationship?.trim() || 'Family & Care',
            portraitUri: memCheck.uri,
            isPrivateMemoryMedia: memCheck.isPrivateMemoryMedia,
          });
        }
      }
    }

    if (cards.length >= 4) break;
  }

  return cards;
}
