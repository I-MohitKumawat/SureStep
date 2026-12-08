/**
 * SureStep — src/hooks/useRoutineEditor.ts
 *
 * Shared business logic hook for creating, editing, validating, and deleting
 * routine definitions across Patient, Family, and Caregiver roles.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import {
  DEFAULT_ROUTINE_TIME,
  FAMILY_RECURRENCE_OPTIONS,
  ROUTINE_EDITOR_ADAPTERS,
} from '../constants/routines';
import {
  createRoutineDefinition,
  deleteRoutineDefinition,
  tryNormalizeRoutineCategory,
  updateRoutineDefinition,
  uploadRoutineInstructionImage,
  type RoutineDefinition,
} from '../services/routineService';
import type {
  RoutineEditorAdapterConfig,
  RoutineEditorMode,
  RoutineEditorRole,
  RoutineFormState,
  RoutineRecurrencePreset,
  RoutineStepDraft,
  StepPendingImageAsset,
} from '../types/routineForm.types';
import {
  buildInitialRoutineFormState,
  createStepDraft,
  dateToHHMM,
  hhmmToDate,
  inferRecurrencePreset,
  parseStrictHHMM,
  serializeRoutineForm,
  validateRoutineForm,
} from '../utils/routineUtils';
import i18n from '../i18n';
import { translateApiError } from '../i18n/errorMap';

export interface UseRoutineEditorOptions {
  patientId: string;
  role: RoutineEditorRole;
  mode: RoutineEditorMode;
  routine?: Partial<RoutineDefinition> | null;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onSuccess?: (action: 'created' | 'updated' | 'deleted') => void;
}

function suggestNextTime(existingTimes: string[]): string {
  if (existingTimes.length === 0) return DEFAULT_ROUTINE_TIME;
  const last = parseStrictHHMM(existingTimes[existingTimes.length - 1]) ?? DEFAULT_ROUTINE_TIME;
  const [hStr, mStr] = last.split(':');
  for (let offset = 4; offset < 24; offset += 1) {
    const candidate = `${String((Number(hStr) + offset) % 24).padStart(2, '0')}:${mStr}`;
    if (!existingTimes.includes(candidate)) return candidate;
  }
  for (let hour = 0; hour < 24; hour += 1) {
    const candidate = `${String(hour).padStart(2, '0')}:${mStr}`;
    if (!existingTimes.includes(candidate)) return candidate;
  }
  return DEFAULT_ROUTINE_TIME;
}

export function useRoutineEditor({
  patientId,
  role,
  mode,
  routine,
  canCreate,
  canEdit,
  canDelete,
  onSuccess,
}: UseRoutineEditorOptions) {
  const adapter: RoutineEditorAdapterConfig = useMemo(
    () => ROUTINE_EDITOR_ADAPTERS[role],
    [role],
  );

  const [form, setForm] = useState<RoutineFormState>(() =>
    buildInitialRoutineFormState(routine),
  );
  const formRef = useRef<RoutineFormState>(form);
  formRef.current = form;
  const stepUploadSeqRef = useRef<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // activeTimePickerIdx: null = closed, -1 = adding new slot, >=0 = editing existing index
  const [activeTimePickerIdx, setActiveTimePickerIdx] = useState<number | null>(null);
  const [webTimeDraft, setWebTimeDraft] = useState<string>(DEFAULT_ROUTINE_TIME);
  const [iosTimeDraft, setIosTimeDraft] = useState<Date>(() => hhmmToDate(DEFAULT_ROUTINE_TIME));

  const lastRoutineIdRef = useRef<string | undefined>(routine?.id);
  useEffect(() => {
    if (routine?.id !== lastRoutineIdRef.current || (mode === 'edit' && routine)) {
      lastRoutineIdRef.current = routine?.id;
      setForm(buildInitialRoutineFormState(routine));
      setErrorMessage(null);
      setActiveTimePickerIdx(null);
    }
  }, [routine, mode]);

  const setTitle = useCallback((title: string) => {
    setForm((prev) => ({ ...prev, title }));
    setErrorMessage(null);
  }, []);

  const setCategory = useCallback((labelOrCode: string) => {
    const resolved = tryNormalizeRoutineCategory(labelOrCode);
    if (!resolved) return;
    setForm((prev) => ({
      ...prev,
      category: resolved,
      categoryLabel: resolved === 'CUSTOM' ? prev.categoryLabel : '',
      linkedActivityId: resolved === 'ACTIVITY' ? prev.linkedActivityId : null,
      isOptional: resolved === 'MEDICATION' ? false : prev.isOptional,
      legacyCategory: null,
    }));
    setErrorMessage(null);
  }, []);

  const setCustomCategoryLabel = useCallback((categoryLabel: string) => {
    setForm((prev) => ({
      ...prev,
      category: 'CUSTOM',
      categoryLabel,
      legacyCategory: null,
    }));
    setErrorMessage(null);
  }, []);

  const setLinkedActivityId = useCallback((linkedActivityId: string) => {
    setForm((prev) => ({
      ...prev,
      category: 'ACTIVITY',
      linkedActivityId,
      legacyCategory: null,
    }));
    setErrorMessage(null);
  }, []);

  const setIsOptional = useCallback((nextOptional: boolean) => {
    setForm((prev) => ({
      ...prev,
      isOptional: prev.category === 'MEDICATION' ? false : Boolean(nextOptional),
    }));
    setErrorMessage(null);
  }, []);

  const setFrequency = useCallback((frequency: 'DAILY' | 'WEEKLY') => {
    setForm((prev) => {
      const nextDays =
        frequency === 'WEEKLY' && (prev.daysOfWeek.length === 0 || prev.daysOfWeek.length === 7)
          ? []
          : prev.daysOfWeek;
      return {
        ...prev,
        frequency,
        recurrencePreset: frequency === 'DAILY' ? 'DAILY' : inferRecurrencePreset('WEEKLY', nextDays),
        daysOfWeek: frequency === 'DAILY' ? [0, 1, 2, 3, 4, 5, 6] : nextDays,
      };
    });
    setErrorMessage(null);
  }, []);

  const setRecurrencePreset = useCallback((preset: RoutineRecurrencePreset) => {
    const found = FAMILY_RECURRENCE_OPTIONS.find((opt) => opt.key === preset);
    setForm((prev) => {
      const nextDays =
        preset === 'CUSTOM'
          ? prev.frequency === 'WEEKLY' && prev.daysOfWeek.length > 0 && prev.daysOfWeek.length < 7
            ? prev.daysOfWeek
            : []
          : [...(found?.days ?? [0, 1, 2, 3, 4, 5, 6])];
      return {
        ...prev,
        recurrencePreset: preset,
        frequency: preset === 'DAILY' ? 'DAILY' : 'WEEKLY',
        daysOfWeek: nextDays,
      };
    });
    setErrorMessage(null);
  }, []);

  const toggleDayOfWeek = useCallback((dayIndex: number) => {
    setForm((prev) => {
      const baseDays =
        prev.frequency === 'DAILY' ? [] : prev.daysOfWeek;
      const exists = baseDays.includes(dayIndex);
      const nextDays = exists
        ? baseDays.filter((d) => d !== dayIndex)
        : [...baseDays, dayIndex].sort((a, b) => a - b);
      return {
        ...prev,
        frequency: 'WEEKLY',
        recurrencePreset: inferRecurrencePreset('WEEKLY', nextDays),
        daysOfWeek: nextDays,
      };
    });
    setErrorMessage(null);
  }, []);

  const openTimePicker = useCallback(
    (index: number) => {
      const current = form.times[index] || suggestNextTime(form.times);
      setWebTimeDraft(current);
      setIosTimeDraft(hhmmToDate(current));
      setActiveTimePickerIdx(index);
      setErrorMessage(null);
    },
    [form.times],
  );

  const addTimeSlot = useCallback(() => {
    const suggested = suggestNextTime(form.times);
    setWebTimeDraft(suggested);
    setIosTimeDraft(hhmmToDate(suggested));
    setActiveTimePickerIdx(-1);
    setErrorMessage(null);
  }, [form.times]);

  const closeTimePicker = useCallback(() => {
    setActiveTimePickerIdx(null);
  }, []);

  const commitTimeValue = useCallback(
    (targetIdx: number, hhmm: string): boolean => {
      const valid = parseStrictHHMM(hhmm);
      if (!valid) {
        setErrorMessage(i18n.t('routines:editor.invalidTime24h'));
        return false;
      }

      const duplicate = form.times.some((existing, idx) => existing === valid && idx !== targetIdx);
      if (duplicate) {
        setErrorMessage(i18n.t('routines:editor.duplicateTime', { time: valid }));
        return false;
      }

      setForm((prev) => {
        const next = [...prev.times];
        if (targetIdx >= 0 && targetIdx < next.length) {
          next[targetIdx] = valid;
        } else {
          next.push(valid);
        }
        return { ...prev, times: next.sort() };
      });
      setErrorMessage(null);
      return true;
    },
    [form.times],
  );

  const handleNativeTimeChange = useCallback(
    (event: DateTimePickerEvent, selectedDate?: Date) => {
      if (activeTimePickerIdx === null) return;

      if (Platform.OS === 'android') {
        const idx = activeTimePickerIdx;
        setActiveTimePickerIdx(null);
        if (event.type !== 'set' || !selectedDate) {
          return;
        }
        commitTimeValue(idx, dateToHHMM(selectedDate));
        return;
      }

      // iOS spinner updates a draft without closing or mutating schedule until confirmed
      if (selectedDate) {
        setIosTimeDraft(selectedDate);
      }
    },
    [activeTimePickerIdx, commitTimeValue],
  );

  const confirmIosTime = useCallback(() => {
    if (activeTimePickerIdx === null) return;
    if (commitTimeValue(activeTimePickerIdx, dateToHHMM(iosTimeDraft))) {
      setActiveTimePickerIdx(null);
    }
  }, [activeTimePickerIdx, commitTimeValue, iosTimeDraft]);

  const commitWebTimeDraft = useCallback(() => {
    if (activeTimePickerIdx === null) return;
    if (commitTimeValue(activeTimePickerIdx, webTimeDraft)) {
      setActiveTimePickerIdx(null);
    }
  }, [activeTimePickerIdx, commitTimeValue, webTimeDraft]);

  const removeTimeSlot = useCallback((index: number) => {
    setForm((prev) => ({
      ...prev,
      times: prev.times.filter((_, idx) => idx !== index),
    }));
    setActiveTimePickerIdx((prev) => (prev === index ? null : prev));
    setErrorMessage(null);
  }, []);

  const addStep = useCallback(() => {
    setForm((prev) => ({
      ...prev,
      steps: [...prev.steps, createStepDraft('', '')],
    }));
    setErrorMessage(null);
  }, []);

  const patchStepById = useCallback(
    (stepId: string, patch: Partial<RoutineStepDraft>) => {
      setForm((prev) => ({
        ...prev,
        steps: prev.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
      }));
    },
    [],
  );

  const removeStepPhoto = useCallback(
    (stepId: string) => {
      stepUploadSeqRef.current[stepId] = (stepUploadSeqRef.current[stepId] ?? 0) + 1;
      patchStepById(stepId, {
        mediaId: null,
        photoUri: null,
        localPreviewUri: null,
        pendingAsset: null,
        uploadStatus: 'idle',
        uploadProgress: 0,
        uploadError: null,
      });
      setErrorMessage(null);
    },
    [patchStepById],
  );

  const updateStep = useCallback(
    (stepId: string, patch: { title?: string; description?: string; photoUri?: string | null }) => {
      if (patch.photoUri === null) {
        removeStepPhoto(stepId);
        return;
      }
      patchStepById(stepId, patch);
      setErrorMessage(null);
    },
    [patchStepById, removeStepPhoto],
  );

  const startStepPhotoUpload = useCallback(
    async (stepId: string, asset: StepPendingImageAsset) => {
      const canModify = mode === 'create' ? canCreate : canEdit;
      if (!canModify) {
        Alert.alert(
          i18n.t('routines:editor.accessRestrictedTitle'),
          i18n.t('routines:editor.attachImageDenied'),
        );
        return;
      }

      const seq = (stepUploadSeqRef.current[stepId] ?? 0) + 1;
      stepUploadSeqRef.current[stepId] = seq;

      patchStepById(stepId, {
        localPreviewUri: asset.uri,
        pendingAsset: asset,
        mediaId: null,
        photoUri: null,
        uploadStatus: 'uploading',
        uploadProgress: 5,
        uploadError: null,
      });
      setErrorMessage(null);

      try {
        const uploaded = await uploadRoutineInstructionImage(
          patientId,
          asset,
          (percent) => {
            if (stepUploadSeqRef.current[stepId] !== seq) return;
            patchStepById(stepId, { uploadProgress: percent });
          },
        );
        if (stepUploadSeqRef.current[stepId] !== seq) return;

        patchStepById(stepId, {
          mediaId: uploaded.mediaId,
          photoUri: uploaded.photoUrl,
          localPreviewUri: null,
          pendingAsset: null,
          uploadStatus: 'uploaded',
          uploadProgress: 100,
          uploadError: null,
        });
      } catch (err: any) {
        if (stepUploadSeqRef.current[stepId] !== seq) return;
        const msg = translateApiError(err, i18n.t.bind(i18n), 'routines:editor.uploadFailed');
        patchStepById(stepId, {
          uploadStatus: 'error',
          uploadProgress: 0,
          uploadError: msg,
        });
      }
    },
    [canCreate, canEdit, mode, patchStepById, patientId],
  );

  const pickStepPhoto = useCallback(
    async (stepId: string) => {
      if (!adapter.allowStepPhotos) return;
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert(
          i18n.t('routines:editor.photoAccessRequiredTitle'),
          i18n.t('routines:editor.photoAccessRequiredBody'),
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.75,
      });

      if (result.canceled || !result.assets?.[0]?.uri) {
        return;
      }

      const picked = result.assets[0];
      await startStepPhotoUpload(stepId, {
        uri: picked.uri,
        fileName: picked.fileName ?? null,
        mimeType: picked.mimeType ?? null,
      });
    },
    [adapter.allowStepPhotos, startStepPhotoUpload],
  );

  const retryStepPhoto = useCallback(
    async (stepId: string) => {
      const targetStep = formRef.current.steps.find((s) => s.id === stepId);
      if (!targetStep?.pendingAsset?.uri) {
        await pickStepPhoto(stepId);
        return;
      }
      await startStepPhotoUpload(stepId, targetStep.pendingAsset);
    },
    [pickStepPhoto, startStepPhotoUpload],
  );

  const removeStep = useCallback((stepId: string) => {
    stepUploadSeqRef.current[stepId] = (stepUploadSeqRef.current[stepId] ?? 0) + 1;
    setForm((prev) => ({
      ...prev,
      steps: prev.steps.filter((s) => s.id !== stepId),
    }));
    setErrorMessage(null);
  }, []);

  const moveStep = useCallback((index: number, direction: -1 | 1) => {
    setForm((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.steps.length) return prev;
      const copy = [...prev.steps];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return { ...prev, steps: copy };
    });
  }, []);

  const setFamilyNotes = useCallback((familyNotes: string) => {
    setForm((prev) => ({ ...prev, familyNotes }));
  }, []);

  const submit = useCallback(async (): Promise<boolean> => {
    const canProceed = mode === 'create' ? canCreate : canEdit;
    if (!canProceed) {
      const deniedMsg = i18n.t('routines:editor.manageDenied');
      setErrorMessage(deniedMsg);
      return false;
    }

    const validation = validateRoutineForm(form);
    if (!validation.valid) {
      setErrorMessage(validation.message || i18n.t('routines:editor.checkDetailsFallback'));
      return false;
    }

    const payload = serializeRoutineForm(form);
    setSubmitting(true);
    setErrorMessage(null);
    try {
      if (mode === 'edit' && routine?.id) {
        await updateRoutineDefinition(patientId, routine.id, {
          title: payload.title,
          ...(payload.category ? { category: payload.category } : {}),
          categoryLabel: payload.categoryLabel,
          linkedActivityId: payload.linkedActivityId,
          isOptional: payload.isOptional,
          scheduleTimezone: payload.scheduleTimezone,
          description: payload.description,
          instructions: payload.instructions,
          notes: payload.notes,
          schedulePattern: payload.schedulePattern,
        });
        onSuccess?.('updated');
      } else {
        if (!payload.category) {
          setErrorMessage(i18n.t('routines:editor.selectCategoryError'));
          return false;
        }
        await createRoutineDefinition(patientId, {
          title: payload.title,
          category: payload.category,
          categoryLabel: payload.categoryLabel,
          linkedActivityId: payload.linkedActivityId,
          isOptional: payload.isOptional,
          scheduleTimezone: payload.scheduleTimezone,
          description: payload.description,
          instructions: payload.instructions,
          notes: payload.notes,
          schedulePattern: payload.schedulePattern,
        });
        onSuccess?.('created');
      }
      return true;
    } catch (err: any) {
      const serverMsg = translateApiError(err, i18n.t.bind(i18n), 'routines:editor.saveFailedFallback');
      setErrorMessage(serverMsg);
      return false;
    } finally {
      setSubmitting(false);
    }
  }, [canCreate, canEdit, form, mode, onSuccess, patientId, routine?.id]);

  const confirmDelete = useCallback(() => {
    if (mode !== 'edit' || !routine?.id || !canDelete) return;
    Alert.alert(
      i18n.t('routines:editor.deleteConfirmTitle'),
      i18n.t('routines:editor.deleteConfirmBody', {
        title: routine.title || i18n.t('routines:shared.thisRoutineFallback'),
      }),
      [
        { text: i18n.t('common:actions.cancel'), style: 'cancel' },
        {
          text: i18n.t('common:actions.delete'),
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteRoutineDefinition(patientId, routine.id!);
              onSuccess?.('deleted');
            } catch (err: any) {
              const msg = translateApiError(err, i18n.t.bind(i18n), 'routines:editor.deleteFailedFallback');
              setErrorMessage(msg);
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  }, [canDelete, mode, onSuccess, patientId, routine?.id, routine?.title]);

  const activePickerDate = useMemo(() => {
    if (Platform.OS === 'ios') return iosTimeDraft;
    if (activeTimePickerIdx !== null && activeTimePickerIdx >= 0 && form.times[activeTimePickerIdx]) {
      return hhmmToDate(form.times[activeTimePickerIdx]);
    }
    return hhmmToDate(suggestNextTime(form.times));
  }, [activeTimePickerIdx, form.times, iosTimeDraft]);

  return {
    adapter,
    form,
    submitting,
    deleting,
    errorMessage,
    activeTimePickerIdx,
    activePickerDate,
    webTimeDraft,
    setWebTimeDraft,
    setTitle,
    setCategoryLabel: setCategory,
    setCustomCategoryLabel,
    setLinkedActivityId,
    setIsOptional,
    setFrequency,
    setRecurrencePreset,
    toggleDayOfWeek,
    openTimePicker,
    closeTimePicker,
    handleNativeTimeChange,
    confirmIosTime,
    commitWebTimeDraft,
    addTimeSlot,
    removeTimeSlot,
    addStep,
    updateStep,
    removeStep,
    moveStep,
    pickStepPhoto,
    retryStepPhoto,
    removeStepPhoto,
    setFamilyNotes,
    submit,
    confirmDelete,
  };
}
