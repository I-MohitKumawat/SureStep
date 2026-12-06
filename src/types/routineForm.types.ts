/**
 * SureStep — src/types/routineForm.types.ts
 *
 * Shared TypeScript contracts for the universal routine module
 * (permissions, editor drafts, role adapters, and list filters).
 */
import type {
  RoutineCategory,
  RoutineDefinition,
  RoutineInstruction,
  RoutineSchedulePattern,
} from '../services/routineService';

export type RoutineEditorRole = 'patient' | 'family' | 'caregiver';
export type RoutineEditorMode = 'create' | 'edit';
export type RoutineListFilter = 'ALL' | 'ACTIVE' | 'PAUSED';
export type RoutineRecurrencePreset = 'DAILY' | 'WEEKDAYS' | 'WEEKENDS' | 'CUSTOM';

export interface RoutinePermissions {
  canViewRoutines: boolean;
  canCreateRoutine: boolean;
  canEditRoutine: boolean;
  canDeleteRoutine: boolean;
  canToggleRoutineActive: boolean;
  canSignOffOccurrence: boolean;
  permissionsLoading: boolean;
}

export type StepPhotoUploadStatus = 'idle' | 'uploading' | 'uploaded' | 'error';

export interface StepPendingImageAsset {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
}

export interface RoutineStepDraft {
  id: string;
  title: string;
  description?: string;
  mediaId?: string | null;
  photoUri?: string | null;
  localPreviewUri?: string | null;
  uploadStatus?: StepPhotoUploadStatus;
  uploadProgress?: number;
  uploadError?: string | null;
  pendingAsset?: StepPendingImageAsset | null;
}

export interface RoutineFormState {
  title: string;
  category: RoutineCategory | null;
  categoryLabel: string;
  linkedActivityId: string | null;
  isOptional: boolean;
  scheduleTimezone: string;
  legacyCategory: string | null;
  frequency: 'DAILY' | 'WEEKLY';
  recurrencePreset: RoutineRecurrencePreset;
  times: string[];
  daysOfWeek: number[];
  steps: RoutineStepDraft[];
  familyNotes: string;
}

export interface RoutineEditorAdapterConfig {
  role: RoutineEditorRole;
  usePresetRecurrence: boolean;
  allowMultiTime: boolean;
  allowStepDescription: boolean;
  allowStepPhotos: boolean;
  showFamilyNotes: boolean;
  requireStepTitle: boolean;
  showCategoryInput: boolean;
  allowDeleteInEditMode: boolean;
}

export interface RoutineEditorValidationResult {
  valid: boolean;
  message?: string;
}

export interface SerializedRoutinePayload {
  title: string;
  category?: RoutineCategory;
  categoryLabel?: string | null;
  linkedActivityId?: string | null;
  isOptional?: boolean;
  scheduleTimezone?: string;
  description: string | null;
  instructions: RoutineInstruction[];
  notes: string | null;
  schedulePattern: RoutineSchedulePattern;
}

export interface RoutineCategoryOption {
  id: string;
  label: string;
  familyLabel?: string;
  category: RoutineCategory;
  emoji: string;
  icon: string;
  accentColor: string;
  softBg: string;
  softBorder: string;
}

export type RoutineDraftSource = Partial<RoutineDefinition> & {
  id?: string;
};
