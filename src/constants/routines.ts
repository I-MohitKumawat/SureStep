/**
 * SureStep — src/constants/routines.ts
 *
 * Shared static constants for routine categories, schedules, and UI presets
 * across Patient, Family, and Professional Caregiver interfaces.
 */
import type { RoutineCategory } from '../services/routineService';
import type {
  RoutineCategoryOption,
  RoutineEditorAdapterConfig,
  RoutineEditorRole,
  RoutineRecurrencePreset,
} from '../types/routineForm.types';

export const DEFAULT_ROUTINE_TIME = '09:00';
export const STRICT_TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export const DAYS_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
export const DAYS_FULL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const WEEKDAY_INDICES = [1, 2, 3, 4, 5] as const;
export const WEEKEND_INDICES = [0, 6] as const;
export const ALL_DAY_INDICES = [0, 1, 2, 3, 4, 5, 6] as const;

export const FAMILY_RECURRENCE_OPTIONS: ReadonlyArray<{
  key: RoutineRecurrencePreset;
  label: string;
  days: number[];
}> = [
  { key: 'DAILY', label: 'Every day', days: [0, 1, 2, 3, 4, 5, 6] },
  { key: 'WEEKDAYS', label: 'Weekdays', days: [1, 2, 3, 4, 5] },
  { key: 'WEEKENDS', label: 'Weekends', days: [0, 6] },
  { key: 'CUSTOM', label: 'Custom', days: [1, 3, 5] },
];

export const ROUTINE_CATEGORY_OPTIONS: ReadonlyArray<RoutineCategoryOption> = [
  {
    id: 'MEDICATION',
    label: 'Medication',
    familyLabel: 'Medication',
    category: 'MEDICATION',
    emoji: '💊',
    icon: 'activity',
    accentColor: '#0E7A67',
    softBg: '#E6F5F1',
    softBorder: '#A7DDD0',
  },
  {
    id: 'MEAL',
    label: 'Meal',
    familyLabel: 'Nutrition & Meals',
    category: 'MEAL',
    emoji: '🍽️',
    icon: 'coffee',
    accentColor: '#B45309',
    softBg: '#FEF3C7',
    softBorder: '#FCD34D',
  },
  {
    id: 'EXERCISE',
    label: 'Exercise',
    familyLabel: 'Exercise',
    category: 'EXERCISE',
    emoji: '🚶',
    icon: 'sun',
    accentColor: '#15803D',
    softBg: '#DCFCE7',
    softBorder: '#86EFAC',
  },
  {
    id: 'HYGIENE',
    label: 'Hygiene',
    familyLabel: 'Personal care',
    category: 'HYGIENE',
    emoji: '🧼',
    icon: 'droplet',
    accentColor: '#0369A1',
    softBg: '#E0F2FE',
    softBorder: '#7DD3FC',
  },
  {
    id: 'APPOINTMENT',
    label: 'Appointment',
    familyLabel: 'Appointment',
    category: 'APPOINTMENT',
    emoji: '📅',
    icon: 'calendar',
    accentColor: '#6D28D9',
    softBg: '#EDE9FE',
    softBorder: '#C4B5FD',
  },
  {
    id: 'ACTIVITY',
    label: 'Activity',
    familyLabel: 'Activity',
    category: 'ACTIVITY',
    emoji: '🧩',
    icon: 'compass',
    accentColor: '#0E7A67',
    softBg: '#E6F5F1',
    softBorder: '#A7DDD0',
  },
  {
    id: 'CUSTOM',
    label: 'Custom',
    familyLabel: 'Custom',
    category: 'CUSTOM',
    emoji: '🏷️',
    icon: 'tag',
    accentColor: '#475569',
    softBg: '#F1F5F9',
    softBorder: '#CBD5E1',
  },
];

export const CATEGORY_THEME_MAP: Record<
  RoutineCategory,
  { emoji: string; label: string; accentColor: string; softBg: string }
> = {
  MEDICATION: { emoji: '💊', label: 'Medication', accentColor: '#0E7A67', softBg: '#E6F5F1' },
  MEAL: { emoji: '🍽️', label: 'Meals', accentColor: '#B45309', softBg: '#FEF3C7' },
  EXERCISE: { emoji: '🚶', label: 'Exercise', accentColor: '#15803D', softBg: '#DCFCE7' },
  HYGIENE: { emoji: '🧼', label: 'Personal care', accentColor: '#0369A1', softBg: '#E0F2FE' },
  APPOINTMENT: { emoji: '📅', label: 'Appointment', accentColor: '#6D28D9', softBg: '#EDE9FE' },
  ACTIVITY: { emoji: '🧩', label: 'Activity', accentColor: '#0E7A67', softBg: '#E6F5F1' },
  CUSTOM: { emoji: '🏷️', label: 'Custom', accentColor: '#475569', softBg: '#F1F5F9' },
};

const UNIVERSAL_ADAPTER_DEFAULTS = {
  usePresetRecurrence: true,
  allowMultiTime: true,
  allowStepDescription: true,
  allowStepPhotos: true,
  showFamilyNotes: true,
  requireStepTitle: false,
  showCategoryInput: true,
  allowDeleteInEditMode: true,
} as const;

export const ROUTINE_EDITOR_ADAPTERS: Record<RoutineEditorRole, RoutineEditorAdapterConfig> = {
  patient: {
    role: 'patient',
    ...UNIVERSAL_ADAPTER_DEFAULTS,
  },
  caregiver: {
    role: 'caregiver',
    ...UNIVERSAL_ADAPTER_DEFAULTS,
  },
  family: {
    role: 'family',
    ...UNIVERSAL_ADAPTER_DEFAULTS,
  },
};
