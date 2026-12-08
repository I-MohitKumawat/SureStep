/**
 * SureStep — src/utils/routineUtils.ts
 *
 * Role-consistent parsing, formatting, strict validation, and schedule
 * normalization helpers shared across the universal routine module.
 */
import {
  CATEGORY_THEME_MAP,
  DAYS_SHORT,
  DEFAULT_ROUTINE_TIME,
  ROUTINE_CATEGORY_OPTIONS,
  STRICT_TIME_RE,
  WEEKEND_INDICES,
  WEEKDAY_INDICES,
} from '../constants/routines';
import {
  tryNormalizeRoutineCategory,
  type RoutineCategory,
  type RoutineDefinition,
  type RoutineInstruction,
  type RoutineOccurrence,
} from '../services/routineService';
import { ACTIVITY_TYPE_MAP } from '../services/activityService';
import type {
  RoutineEditorValidationResult,
  RoutineFormState,
  RoutineRecurrencePreset,
  RoutineStepDraft,
  SerializedRoutinePayload,
} from '../types/routineForm.types';
import { i18n } from '../i18n';
import { formatLocalizedTime } from '../i18n/formatting';

let stepSeed = 0;

export function createStepDraft(
  title = '',
  description = '',
  photoUri: string | null = null,
  existingId?: string,
  mediaId: string | null = null,
): RoutineStepDraft {
  stepSeed += 1;
  return {
    id: existingId || `step_${Date.now()}_${stepSeed}`,
    title,
    description,
    mediaId,
    photoUri,
    localPreviewUri: null,
    uploadStatus: mediaId || photoUri ? 'uploaded' : 'idle',
    uploadProgress: mediaId || photoUri ? 100 : 0,
    uploadError: null,
    pendingAsset: null,
  };
}

/**
 * Strictly validates 24-hour HH:MM input (00:00–23:59).
 * Returns canonical zero-padded HH:MM or null if invalid.
 */
export function parseStrictHHMM(value: string | undefined | null): string | null {
  const trimmed = (value ?? '').trim();
  const match = trimmed.match(STRICT_TIME_RE);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatTimeDisplay(time24?: string | null): string {
  if (!time24) return '—';
  const match = String(time24).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return String(time24);
  const hh = Number(match[1]);
  const mm = match[2];
  if (Number.isNaN(hh) || hh < 0 || hh > 23) return String(time24);
  return formatLocalizedTime(`${String(hh).padStart(2, '0')}:${mm}`) || `${hh % 12 || 12}:${mm} ${hh >= 12 ? 'PM' : 'AM'}`;
}

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export function hhmmToDate(hhmm: string): Date {
  const valid = parseStrictHHMM(hhmm) ?? DEFAULT_ROUTINE_TIME;
  const [hStr, mStr] = valid.split(':');
  const d = new Date();
  d.setHours(Number(hStr), Number(mStr), 0, 0);
  return d;
}

export function dateToHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function arraysEqualSorted(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  return sa.every((v, idx) => v === sb[idx]);
}

export function inferRecurrencePreset(
  frequency: 'DAILY' | 'WEEKLY',
  days: number[],
): RoutineRecurrencePreset {
  if (frequency === 'DAILY' || days.length === 0 || days.length === 7) return 'DAILY';
  if (arraysEqualSorted(days, WEEKDAY_INDICES)) return 'WEEKDAYS';
  if (arraysEqualSorted(days, WEEKEND_INDICES)) return 'WEEKENDS';
  return 'CUSTOM';
}

export function formatRecurrenceSummary(
  routine: Pick<RoutineDefinition, 'schedule_pattern'>,
): string {
  const freq = String(routine.schedule_pattern?.frequency ?? 'DAILY').toUpperCase();
  const days = Array.isArray(routine.schedule_pattern?.daysOfWeek)
    ? routine.schedule_pattern.daysOfWeek
    : [];
  if (freq === 'DAILY' || days.length === 0 || days.length === 7) {
    return i18n.t('routines:frequencies.DAILY' as any) as unknown as string;
  }
  if (arraysEqualSorted(days, WEEKDAY_INDICES)) {
    return i18n.t('routines:list.weekdays' as any) as unknown as string;
  }
  if (arraysEqualSorted(days, WEEKEND_INDICES)) {
    return i18n.t('routines:list.weekends' as any) as unknown as string;
  }
  return days
    .filter((d) => d >= 0 && d <= 6)
    .sort((a, b) => a - b)
    .map((d) => {
      const k = DAY_KEYS[d];
      return (k ? (i18n.t(`common:time.days.${k}` as any) as unknown as string) : DAYS_SHORT[d]) || DAYS_SHORT[d];
    })
    .join(' · ');
}

export function getRoutineTimes(routine?: Partial<RoutineDefinition> | null): string[] {
  if (!routine) return [];
  const patternTimes = routine.schedule_pattern?.times;
  if (Array.isArray(patternTimes) && patternTimes.length > 0) {
    return patternTimes
      .map((t) => parseStrictHHMM(String(t)) ?? String(t).slice(0, 5))
      .filter(Boolean);
  }
  const single = routine.schedule_pattern?.time;
  if (single) {
    const valid = parseStrictHHMM(String(single));
    return [valid ?? String(single).slice(0, 5)];
  }
  return [];
}

export function getCategoryVisual(category?: string | null, categoryLabel?: string | null) {
  const normalized = tryNormalizeRoutineCategory(category);
  if (normalized === 'CUSTOM' && categoryLabel && categoryLabel.trim()) {
    return {
      ...CATEGORY_THEME_MAP.CUSTOM,
      label: categoryLabel.trim(),
    };
  }
  if (normalized) {
    const base = CATEGORY_THEME_MAP[normalized];
    const translated = i18n.t(`routines:card.categories.${normalized}` as any, { defaultValue: base.label }) as unknown as string;
    return { ...base, label: translated || base.label };
  }
  if (category && category.trim()) {
    return {
      emoji: '📋',
      label: category.trim(),
      accentColor: '#475569',
      softBg: '#F1F5F9',
    };
  }
  const ap = CATEGORY_THEME_MAP.APPOINTMENT;
  return {
    ...ap,
    label: (i18n.t('routines:card.categories.APPOINTMENT' as any, { defaultValue: ap.label }) as unknown as string) || ap.label,
  };
}

export function getCategoryLabelForRole(
  category: RoutineCategory,
  role: 'patient' | 'family' | 'caregiver',
  categoryLabel?: string | null,
): string {
  if (category === 'CUSTOM' && categoryLabel && categoryLabel.trim()) {
    return categoryLabel.trim();
  }
  const translated = i18n.t(`routines:card.categories.${category}` as any, { defaultValue: '' }) as unknown as string;
  if (translated) return translated;
  const option = ROUTINE_CATEGORY_OPTIONS.find((opt) => opt.category === category);
  if (option) {
    return role === 'family' && option.familyLabel ? option.familyLabel : option.label;
  }
  return CATEGORY_THEME_MAP[category]?.label ?? category;
}

export function resolveDeviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz.trim()) return tz.trim();
  } catch {
    // Fallback below
  }
  return 'Asia/Kolkata';
}

export interface ParsedRoutineContent {
  steps: RoutineStepDraft[];
  notes: string;
}

const ROUTINE_MEDIA_PATH_RE =
  /^\/?(?:api\/v1\/)?patients\/[0-9a-f-]{36}\/routines\/media\/([0-9a-f-]{36})(?:[?#]|$)/i;

export function isPersistedRemotePhotoUrl(uri: unknown): string | null {
  if (typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  if (trimmed.includes('/uploads/')) return null;
  if (ROUTINE_MEDIA_PATH_RE.test(trimmed)) {
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return null;
}

function resolvePersistedStepMedia(
  item: any,
  patientId?: string,
): { mediaId: string | null; photoUri: string | null } {
  const rawMediaId =
    typeof item?.mediaId === 'string' && item.mediaId.trim()
      ? item.mediaId.trim()
      : null;
  const rawPhoto = isPersistedRemotePhotoUrl(item?.photoUrl ?? item?.photo_url);

  if (rawMediaId && patientId && !rawPhoto) {
    return {
      mediaId: rawMediaId,
      photoUri: `/patients/${patientId}/routines/media/${rawMediaId}`,
    };
  }
  if (!rawMediaId && rawPhoto) {
    const match = rawPhoto.match(
      /\/patients\/[0-9a-f-]{36}\/routines\/media\/([0-9a-f-]{36})(?:[?#]|$)/i,
    );
    return {
      mediaId: match ? match[1] : null,
      photoUri: rawPhoto,
    };
  }
  return { mediaId: rawMediaId, photoUri: rawPhoto };
}

/**
 * Canonical backward-compatible reader across structured `instructions` JSONB +
 * `notes` TEXT and all legacy `description` formats (JSON object arrays, JSON
 * string arrays, numbered lines `1. Title - Desc`, newline lists, and plain text).
 */
export function parseRoutineContent(source?: {
  patient_id?: string | null;
  patientId?: string | null;
  instructions?: RoutineInstruction[] | null;
  notes?: string | null;
  description?: string | null;
  instructions_md?: string | null;
  instructionsMd?: string | null;
} | null): ParsedRoutineContent {
  const storedNotes = typeof source?.notes === 'string' ? source.notes.trim() : '';
  const rawPid = source?.patient_id ?? source?.patientId;
  const patientId =
    typeof rawPid === 'string' && rawPid.trim()
      ? rawPid.trim()
      : undefined;

  if (Array.isArray(source?.instructions)) {
    const steps = source.instructions
      .map((item) => {
        const media = resolvePersistedStepMedia(item, patientId);
        return createStepDraft(
          String(item?.title ?? '').trim(),
          typeof item?.description === 'string' ? item.description.trim() : '',
          media.photoUri,
          typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : undefined,
          media.mediaId,
        );
      })
      .filter((s) => s.title.length > 0 || (s.description ?? '').length > 0 || Boolean(s.photoUri) || Boolean(s.mediaId));
    return { steps, notes: storedNotes };
  }

  const rawText = (
    source?.description ??
    source?.instructions_md ??
    source?.instructionsMd ??
    ''
  ).trim();

  if (!rawText) {
    return { steps: [], notes: storedNotes };
  }

  if (rawText.startsWith('[')) {
    try {
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed)) {
        const steps = parsed
          .map((item: any) => {
            if (typeof item === 'string') {
              return createStepDraft(item.trim(), '');
            }
            const media = resolvePersistedStepMedia(item, patientId);
            return createStepDraft(
              String(item?.title ?? item?.text ?? '').trim(),
              typeof item?.description === 'string' ? item.description.trim() : '',
              media.photoUri,
              typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : undefined,
              media.mediaId,
            );
          })
          .filter((s) => s.title.length > 0 || (s.description ?? '').length > 0 || Boolean(s.photoUri) || Boolean(s.mediaId));
        return { steps, notes: storedNotes };
      }
    } catch {
      // Fall back to line-based parsing preserving rawText verbatim
    }
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let extractedNotes = storedNotes;
  const stepLines: string[] = [];
  for (const line of lines) {
    const notesMatch = line.match(/^(?:family\s+)?notes:\s*(.+)$/i);
    if (notesMatch && !extractedNotes) {
      extractedNotes = notesMatch[1].trim();
      continue;
    }
    stepLines.push(line);
  }

  const steps: RoutineStepDraft[] = stepLines.map((line) => {
    const withoutPrefix = line.replace(/^\d+[\.)]\s*/, '');
    const dashIdx = withoutPrefix.indexOf(' - ');
    if (dashIdx > 0) {
      return createStepDraft(
        withoutPrefix.slice(0, dashIdx).trim(),
        withoutPrefix.slice(dashIdx + 3).trim(),
      );
    }
    return createStepDraft(withoutPrefix, '');
  });

  return { steps, notes: extractedNotes };
}

/**
 * Convenience parser used by occurrence/instruction viewers that display steps.
 */
export function parseRoutineInstructions(
  rawInstructionsOrDescription:
    | string
    | RoutineInstruction[]
    | undefined
    | null,
  fallbackDescription?: string | null,
): RoutineStepDraft[] {
  if (Array.isArray(rawInstructionsOrDescription)) {
    return parseRoutineContent({
      instructions: rawInstructionsOrDescription,
      description: fallbackDescription,
    }).steps;
  }
  return parseRoutineContent({
    description: rawInstructionsOrDescription || fallbackDescription || '',
  }).steps;
}

export function buildInitialRoutineFormState(
  routine: Partial<RoutineDefinition> | undefined | null,
): RoutineFormState {
  const isEditing = Boolean(routine?.id);
  const parsedCategory = routine?.category
    ? tryNormalizeRoutineCategory(routine.category)
    : null;
  const legacyCategory =
    isEditing && routine?.category && !parsedCategory
      ? String(routine.category)
      : null;

  const rawFreq = String(routine?.schedule_pattern?.frequency ?? 'DAILY').toUpperCase();
  const frequency: 'DAILY' | 'WEEKLY' = rawFreq === 'WEEKLY' ? 'WEEKLY' : 'DAILY';
  const rawDays = Array.isArray(routine?.schedule_pattern?.daysOfWeek)
    ? routine.schedule_pattern.daysOfWeek
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    : [];
  const daysOfWeek =
    frequency === 'WEEKLY'
      ? Array.from(new Set(rawDays)).sort((a, b) => a - b)
      : [0, 1, 2, 3, 4, 5, 6];

  const times = isEditing ? getRoutineTimes(routine) : [];
  const parsedContent = isEditing ? parseRoutineContent(routine) : { steps: [], notes: '' };

  return {
    title: routine?.title ?? '',
    category: parsedCategory,
    categoryLabel:
      parsedCategory === 'CUSTOM' && typeof routine?.category_label === 'string'
        ? routine.category_label
        : '',
    linkedActivityId:
      parsedCategory === 'ACTIVITY' && typeof routine?.linked_activity_id === 'string'
        ? routine.linked_activity_id
        : null,
    isOptional: parsedCategory === 'MEDICATION' ? false : Boolean(routine?.is_optional),
    scheduleTimezone:
      typeof routine?.schedule_timezone === 'string' && routine.schedule_timezone.trim()
        ? routine.schedule_timezone.trim()
        : resolveDeviceTimezone(),
    legacyCategory,
    frequency,
    recurrencePreset: isEditing ? inferRecurrencePreset(frequency, daysOfWeek) : 'DAILY',
    times,
    daysOfWeek,
    steps: parsedContent.steps,
    familyNotes: parsedContent.notes,
  };
}

export function validateRoutineForm(
  form: RoutineFormState,
): RoutineEditorValidationResult {
  if (!form.title.trim() || form.title.trim().length < 2) {
    return {
      valid: false,
      message: 'Please enter a routine title of at least 2 characters.',
    };
  }

  if (!form.category && !form.legacyCategory) {
    return {
      valid: false,
      message: 'Please select a routine category.',
    };
  }

  if (form.category === 'CUSTOM') {
    const labelLen = (form.categoryLabel ?? '').trim().length;
    if (labelLen < 2 || labelLen > 60) {
      return {
        valid: false,
        message: 'Please enter a custom category label between 2 and 60 characters.',
      };
    }
  }

  if (form.category === 'ACTIVITY') {
    const actId = (form.linkedActivityId ?? '').trim();
    if (!actId || !ACTIVITY_TYPE_MAP[actId]) {
      return {
        valid: false,
        message: 'Please choose an existing activity to link with this routine.',
      };
    }
  }

  if (form.category === 'MEDICATION' && form.isOptional) {
    return {
      valid: false,
      message: 'Medication routines cannot be marked optional.',
    };
  }

  if (form.times.length === 0) {
    return {
      valid: false,
      message: 'Please add at least one scheduled time.',
    };
  }

  const normalizedTimes: string[] = [];
  for (const rawTime of form.times) {
    const strict = parseStrictHHMM(rawTime);
    if (!strict) {
      return {
        valid: false,
        message: 'One or more scheduled times are invalid. Use 24-hour HH:MM format (00:00-23:59).',
      };
    }
    normalizedTimes.push(strict);
  }

  if (new Set(normalizedTimes).size !== normalizedTimes.length) {
    return {
      valid: false,
      message: 'Duplicate scheduled times are not allowed.',
    };
  }

  if (form.frequency === 'WEEKLY' && form.daysOfWeek.length === 0) {
    return {
      valid: false,
      message: 'Please select at least one day of the week.',
    };
  }

  for (let idx = 0; idx < form.steps.length; idx++) {
    const step = form.steps[idx];
    if (!step.title.trim()) {
      return {
        valid: false,
        message: `Please enter instructions for step ${idx + 1} or remove empty steps.`,
      };
    }
    if (step.uploadStatus === 'uploading') {
      return {
        valid: false,
        message: `Please wait for step ${idx + 1} reference photo upload to finish.`,
      };
    }
    if (step.uploadStatus === 'error') {
      return {
        valid: false,
        message: `Step ${idx + 1} reference photo failed to upload. Retry or remove it before saving.`,
      };
    }
  }

  return { valid: true };
}

export function serializeRoutineForm(
  form: RoutineFormState,
): SerializedRoutinePayload {
  const validTimes = Array.from(
    new Set(
      form.times
        .map((t) => parseStrictHHMM(t))
        .filter((t): t is string => t !== null),
    ),
  ).sort();

  const isWeekly = form.frequency === 'WEEKLY';
  const daysOfWeek = isWeekly
    ? Array.from(new Set(form.daysOfWeek)).sort((a, b) => a - b)
    : undefined;

  const instructions: RoutineInstruction[] = form.steps
    .map((step, idx) => {
      const title = step.title.trim();
      const desc = (step.description ?? '').trim();
      const persistedPhoto = isPersistedRemotePhotoUrl(step.photoUri);
      const mediaId =
        typeof step.mediaId === 'string' && step.mediaId.trim()
          ? step.mediaId.trim()
          : undefined;
      return {
        id: step.id || `step_${idx + 1}`,
        title,
        ...(desc ? { description: desc } : {}),
        ...(mediaId ? { mediaId } : {}),
        ...(persistedPhoto ? { photoUrl: persistedPhoto } : {}),
      };
    })
    .filter((s) => s.title.length > 0);

  const descriptionText =
    instructions.length > 0
      ? instructions
          .map((s) => (s.description ? `${s.title} - ${s.description}` : s.title))
          .join('\n')
      : null;

  const trimmedNotes = form.familyNotes.trim();
  const trimmedLabel = (form.categoryLabel ?? '').trim();

  return {
    title: form.title.trim(),
    ...(form.category ? { category: form.category } : {}),
    categoryLabel: form.category === 'CUSTOM' ? (trimmedLabel || null) : null,
    linkedActivityId: form.category === 'ACTIVITY' ? (form.linkedActivityId || null) : null,
    isOptional: form.category === 'MEDICATION' ? false : Boolean(form.isOptional),
    scheduleTimezone: (form.scheduleTimezone || resolveDeviceTimezone()).trim(),
    description: descriptionText,
    instructions,
    notes: trimmedNotes ? trimmedNotes : null,
    schedulePattern: {
      frequency: isWeekly ? 'WEEKLY' : 'DAILY',
      time: validTimes[0],
      times: validTimes,
      ...(isWeekly && daysOfWeek ? { daysOfWeek } : {}),
    },
  };
}

import { formatLocalHHMM, formatLocalYYYYMMDD } from './dateUtils';

export const ROUTINE_OVERDUE_GRACE_MINUTES = 60;

function parseFlexibleHHMM(value?: string | null): string | null {
  const match = String(value ?? '')
    .trim()
    .match(/^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

function parseTimeMinutes(timeStr?: string | null): number | null {
  const hhmm = parseFlexibleHHMM(timeStr);
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Resolves the effective live status of a routine occurrence against `now`
 * (using the routine's timezone when provided, or local device time otherwise).
 * Preserves COMPLETED / CANCELLED / OVERDUE as immutable states, promotes
 * ONGOING/SCHEDULED occurrences to OVERDUE once superseded by a later slot of
 * the same routine or past the 60-minute completion grace window, and promotes
 * arrived SCHEDULED occurrences within the active window to ONGOING.
 */
export function resolveEffectiveOccurrenceStatus<
  T extends Pick<RoutineOccurrence, 'id' | 'scheduled_time' | 'status'> & {
    routine_id?: string | null;
    scheduled_date?: string | null;
    schedule_timezone?: string | null;
  },
>(
  occurrence: T,
  now: Date = new Date(),
  allOccurrences: readonly T[] = [],
): RoutineOccurrence['status'] {
  if (
    occurrence.status === 'COMPLETED' ||
    occurrence.status === 'CANCELLED' ||
    occurrence.status === 'OVERDUE'
  ) {
    return occurrence.status;
  }

  const tz = occurrence.schedule_timezone?.trim();
  const { dateStr: nowDate, timeStr: nowTimeStr } = tz
    ? getDateAndTimeInZone(now, tz)
    : { dateStr: formatLocalYYYYMMDD(now), timeStr: `${formatLocalHHMM(now)}:00` };
  const schedDate =
    String(occurrence.scheduled_date || '').match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || nowDate;

  if (schedDate < nowDate) {
    return 'OVERDUE';
  }

  const schedMin = parseTimeMinutes(occurrence.scheduled_time);
  const nowMin = parseTimeMinutes(nowTimeStr);
  const schedHHMM = parseFlexibleHHMM(occurrence.scheduled_time);
  const nowHHMM = parseFlexibleHHMM(nowTimeStr) ?? formatLocalHHMM(now);

  if (occurrence.routine_id && allOccurrences.length > 0 && schedHHMM) {
    const supersededByLaterSlot = allOccurrences.some((other) => {
      if (other.id === occurrence.id || other.routine_id !== occurrence.routine_id) return false;
      if (other.status === 'CANCELLED') return false;
      const otherDate =
        String(other.scheduled_date || '').match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || nowDate;
      const otherHHMM = parseFlexibleHHMM(other.scheduled_time);
      if (!otherHHMM) return false;
      const isLaterThanOccurrence =
        otherDate > schedDate || (otherDate === schedDate && otherHHMM > schedHHMM);
      const hasOtherArrived =
        otherDate < nowDate || (otherDate === nowDate && otherHHMM <= nowHHMM);
      return isLaterThanOccurrence && hasOtherArrived;
    });
    if (supersededByLaterSlot) {
      return 'OVERDUE';
    }
  }

  if (schedDate === nowDate && schedMin !== null && nowMin !== null) {
    const elapsedMinutes = nowMin - schedMin;
    if (elapsedMinutes >= ROUTINE_OVERDUE_GRACE_MINUTES) {
      return 'OVERDUE';
    }
    if (elapsedMinutes >= 0 && occurrence.status === 'SCHEDULED') {
      return 'ONGOING';
    }
  }

  return occurrence.status;
}

/**
 * Non-medication routines remain completable after passing the 60-minute
 * overdue window; overdue MEDICATION doses stay blocked from late sign-off
 * so the UI never encourages taking/giving a late medication dose.
 */
export function isOverdueOccurrenceCompletable(
  occurrence?: Pick<RoutineOccurrence, 'status' | 'category'> | null,
): boolean {
  return (
    occurrence?.status === 'OVERDUE' && occurrence?.category !== 'MEDICATION'
  );
}

/**
 * Selects the current focused occurrence for Patient Home.
 *
 * - Sorts occurrences chronologically by 24h `scheduled_time`.
 * - Never falls back to a `CANCELLED` occurrence.
 * - Allows explicit user selection (`selectedOccurrenceId`) of any non-cancelled occurrence.
 * - Uses local device time (`now`) alongside canonical backend status:
 *   1. Earliest `ONGOING` occurrence (within its active grace window)
 *   2. Earliest `SCHEDULED` occurrence whose local time has arrived (`<= nowHHMM`)
 *   3. Next upcoming `SCHEDULED` occurrence (`> nowHHMM`)
 *   4. Most recent `OVERDUE` occurrence (preferring completable non-medication items)
 *   5. Most recently completed occurrence
 */
export function selectCurrentRoutineOccurrence<
  T extends Pick<RoutineOccurrence, 'id' | 'scheduled_time' | 'status'> & {
    routine_id?: string | null;
    category?: RoutineOccurrence['category'] | string | null;
    scheduled_date?: string | null;
    schedule_timezone?: string | null;
  },
>(
  occurrences: readonly T[],
  now: Date = new Date(),
  selectedOccurrenceId?: string | null,
): T | null {
  if (!Array.isArray(occurrences) || occurrences.length === 0) return null;

  const sortKey = (timeStr?: string | null) =>
    parseFlexibleHHMM(timeStr) ?? String(timeStr ?? '');

  const normalized = occurrences.map((occ) => ({
    raw: occ,
    effectiveStatus: resolveEffectiveOccurrenceStatus(occ, now, occurrences),
  }));

  const sorted = [...normalized].sort((a, b) => {
    const cmp = sortKey(a.raw.scheduled_time).localeCompare(sortKey(b.raw.scheduled_time));
    return cmp !== 0 ? cmp : String(a.raw.id).localeCompare(String(b.raw.id));
  });

  const nonCancelled = sorted.filter((entry) => entry.effectiveStatus !== 'CANCELLED');
  if (nonCancelled.length === 0) return null;

  if (selectedOccurrenceId) {
    const chosen = nonCancelled.find((entry) => entry.raw.id === selectedOccurrenceId);
    if (chosen) return chosen.raw;
  }

  const nowHHMM = formatLocalHHMM(now);
  const ongoing = nonCancelled.filter((entry) => entry.effectiveStatus === 'ONGOING');
  if (ongoing.length > 0) {
    const arrivedOngoing = ongoing.find(
      (entry) => sortKey(entry.raw.scheduled_time) <= nowHHMM,
    );
    return (arrivedOngoing ?? ongoing[0]).raw;
  }

  const scheduled = nonCancelled.filter((entry) => entry.effectiveStatus === 'SCHEDULED');
  if (scheduled.length > 0) {
    const arrivedScheduled = scheduled.find(
      (entry) => sortKey(entry.raw.scheduled_time) <= nowHHMM,
    );
    return (arrivedScheduled ?? scheduled[0]).raw;
  }

  const completableOverdue = [...nonCancelled]
    .reverse()
    .find(
      (entry) =>
        entry.effectiveStatus === 'OVERDUE' &&
        entry.raw.category !== 'MEDICATION',
    );
  if (completableOverdue) return completableOverdue.raw;

  const overdue = [...nonCancelled]
    .reverse()
    .find((entry) => entry.effectiveStatus === 'OVERDUE');
  if (overdue) return overdue.raw;

  const completed = [...nonCancelled]
    .reverse()
    .find((entry) => entry.effectiveStatus === 'COMPLETED');
  return completed?.raw ?? null;
}

/**
 * Adapts a TaskContext projection (`Task`) into a `RoutineOccurrence`-shaped
 * view model so shared `RoutineOccurrenceCard` renders identically in
 * SharedPatientRoutinesScreen and DashboardManageTab.
 */
export function taskToOccurrenceView(task: any): RoutineOccurrence {
  const canonicalStatus =
    task.canonicalStatus ??
    (task.status === 'done'
      ? 'COMPLETED'
      : task.status === 'overdue'
        ? 'OVERDUE'
        : task.status === 'cancelled'
          ? 'CANCELLED'
          : 'SCHEDULED');

  const category = tryNormalizeRoutineCategory(task.category) ?? 'APPOINTMENT';

  return {
    id: task.id,
    routine_id: task.routineId ?? task.routine_id ?? task.id,
    patient_id: task.patientId ?? task.patient_id ?? '',
    title: task.title ?? '',
    category,
    category_label: task.categoryLabel ?? task.category_label ?? null,
    linked_activity_id: task.linkedActivityId ?? task.linked_activity_id ?? null,
    is_optional: Boolean(task.isOptional ?? task.is_optional),
    schedule_timezone: task.scheduleTimezone ?? task.schedule_timezone ?? undefined,
    description:
      task.instructionsMd ??
      task.instructions_md ??
      task.description ??
      task.patient_hint ??
      null,
    instructions: Array.isArray(task.instructions) ? task.instructions : null,
    notes: typeof task.notes === 'string' ? task.notes : null,
    photo_url: typeof task.photo_url === 'string' ? task.photo_url : null,
    scheduled_time: task.scheduled_time ?? task.time ?? '',
    scheduled_date: task.scheduledDate ?? task.scheduled_date ?? '',
    status: canonicalStatus,
    completed_at: task.completedAt ?? null,
    completed_by: task.completedBy ?? null,
    completed_by_name: task.completedByName ?? null,
    completion_source: task.completionSource ?? null,
    signed_off_at: task.signedOffAt ?? task.completedAt ?? null,
    is_late_completion: Boolean(task.isLateCompletion ?? task.is_late_completion),
    created_at: task.createdAt ?? '',
  };
}

function getDateAndTimeInZone(date: Date, timeZone: string): { dateStr: string; timeStr: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const rawHour = get('hour');
    const hh = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
    return {
      dateStr: `${get('year')}-${get('month')}-${get('day')}`,
      timeStr: `${hh}:${get('minute').padStart(2, '0')}:${get('second').padStart(2, '0')}`,
    };
  } catch {
    return {
      dateStr: formatLocalYYYYMMDD(date),
      timeStr: `${formatLocalHHMM(date)}:00`,
    };
  }
}

/**
 * Returns true if the occurrence is being completed strictly ahead of its
 * scheduled date/time in the routine's timezone.
 */
export function isEarlyOccurrenceCompletion(
  occurrence: {
    scheduled_date?: string | null;
    scheduled_time?: string | null;
    schedule_timezone?: string | null;
    status?: string | null;
  },
  now: Date = new Date(),
): boolean {
  if (!occurrence || occurrence.status === 'COMPLETED' || occurrence.status === 'CANCELLED') {
    return false;
  }
  const schedDate = String(occurrence.scheduled_date || '').match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
  const timeMatch = String(occurrence.scheduled_time || '')
    .trim()
    .match(/^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
  if (!schedDate || !timeMatch) return false;
  const schedTime = `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}:${timeMatch[3] ?? '00'}`;
  const tz = occurrence.schedule_timezone?.trim() || resolveDeviceTimezone();
  const { dateStr: nowDate, timeStr: nowTime } = getDateAndTimeInZone(now, tz);
  if (schedDate > nowDate) return true;
  if (schedDate === nowDate && schedTime > nowTime) return true;
  return false;
}
