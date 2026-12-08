
/**
 * SureStep — src/components/routines/RoutineEditorForm.tsx
 *
 * Universal routine creation and editing layout.
 * Shared by Patient, Family and Caregiver.
 */

import React from 'react';

import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';

import { Feather } from '@expo/vector-icons';

import type { useRoutineEditor } from '../../hooks/useRoutineEditor';
import { useTheme } from '../../theme/ThemeContext';
import type { RoutineEditorMode } from '../../types/routineForm.types';

import { RoutineDetailsFields } from './RoutineDetailsFields';
import { RoutineInstructionsField } from './RoutineInstructionsField';
import { RoutineScheduleFields } from './RoutineScheduleFields';
import { KeyboardAwareScreenContainer, useKeyboardScrollIntoView } from '../shared/KeyboardAwareContainer';
import { useAppTranslation } from '../../i18n';

export interface RoutineEditorFormProps {
  editor: ReturnType<typeof useRoutineEditor>;
  mode: RoutineEditorMode;
  canSubmit: boolean;
  canDelete: boolean;
  patientName?: string;
  submitLabel?: string;
}

export const RoutineEditorForm: React.FC<
  RoutineEditorFormProps
> = ({
  editor,
  mode,
  canSubmit,
  canDelete,
  patientName,
  submitLabel,
}) => {
  const theme = useTheme();
  const { t } = useAppTranslation(['routines', 'common']);

  const isDark = theme.mode === 'dark';

  const { adapter, form } = editor;

  const accent = isDark
    ? '#6EE7B7'
    : '#0E7A67';

  const ctaLabel =
    submitLabel ||
    (mode === 'edit'
      ? t('common:actions.saveChanges')
      : t('routines:editor.createRoutine'));

  const busy =
    editor.submitting ||
    editor.deleting;

  const submitDisabled =
    !canSubmit || busy;

  const showDelete =
    mode === 'edit' &&
    adapter.allowDeleteInEditMode &&
    canDelete;

  const scrollProps = useKeyboardScrollIntoView();

  return (
    <KeyboardAwareScreenContainer
      applyBottomSafeArea
      style={{
        backgroundColor: theme.colors.background,
      }}
    >

      {/* Scrollable form */}

      <ScrollView
        ref={scrollProps.scrollRef}
        onScroll={scrollProps.onScroll}
        scrollEventThrottle={scrollProps.scrollEventThrottle}
        className="flex-1"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: 24,
        }}
      >

        <View className="w-full max-w-[640px] self-center">

          {/* Patient context */}

          {!!patientName && (
            <View
              className="mb-[16px] flex-row items-center gap-[12px] rounded-[16px] border p-[12px]"
              style={{
                backgroundColor: isDark
                  ? '#14332C'
                  : '#E4F3EC',

                borderColor: isDark
                  ? '#304F43'
                  : '#D0E7DC',
              }}
            >

              <View
                className="h-[42px] w-[42px] items-center justify-center rounded-[12px]"
                style={{
                  backgroundColor: isDark
                    ? '#203E32'
                    : '#FFFFFF',
                }}
              >

                <Feather
                  name="user"
                  size={21}
                  color={accent}
                />

              </View>

              <View className="flex-1">

                <Text
                  className="font-inter-regular text-[12px]"
                  style={{
                    color: theme.colors.textSecondary,
                  }}
                >
                  {mode === 'edit'
                    ? t('routines:editor.editingRoutineFor')
                    : t('routines:editor.creatingRoutineFor')}
                </Text>

                <Text
                  className="mt-[3px] font-inter-semibold text-[15px] leading-[21px]"
                  style={{
                    color: theme.colors.textPrimary,
                  }}
                >
                  {patientName}
                </Text>

              </View>

            </View>
          )}

          {/* Routine details */}

          <RoutineDetailsFields
            title={form.title}
            categoryLabel={form.category ?? ''}
            customCategoryLabel={form.categoryLabel}
            linkedActivityId={form.linkedActivityId}
            isOptional={form.isOptional}
            legacyCategory={form.legacyCategory}
            role={adapter.role}
            showCategoryInput={adapter.showCategoryInput}
            onChangeTitle={editor.setTitle}
            onSelectCategory={editor.setCategoryLabel}
            onChangeCustomCategoryLabel={editor.setCustomCategoryLabel}
            onSelectLinkedActivity={editor.setLinkedActivityId}
            onToggleOptional={editor.setIsOptional}
          />

          {/* Schedule and recurrence */}

          <RoutineScheduleFields
            times={form.times}
            allowMultiTime={
              adapter.allowMultiTime
            }
            usePresetRecurrence={
              adapter.usePresetRecurrence
            }
            frequency={form.frequency}
            recurrencePreset={
              form.recurrencePreset
            }
            daysOfWeek={form.daysOfWeek}
            activeTimePickerIdx={
              editor.activeTimePickerIdx
            }
            activePickerDate={
              editor.activePickerDate
            }
            webTimeDraft={
              editor.webTimeDraft
            }
            onChangeWebTimeDraft={
              editor.setWebTimeDraft
            }
            onOpenTimePicker={
              editor.openTimePicker
            }
            onCloseTimePicker={
              editor.closeTimePicker
            }
            onNativeTimeChange={
              editor.handleNativeTimeChange
            }
            onConfirmIosTime={
              editor.confirmIosTime
            }
            onCommitWebTime={
              editor.commitWebTimeDraft
            }
            onAddTimeSlot={
              editor.addTimeSlot
            }
            onRemoveTimeSlot={
              editor.removeTimeSlot
            }
            onChangeFrequency={
              editor.setFrequency
            }
            onChangePreset={
              editor.setRecurrencePreset
            }
            onToggleDay={
              editor.toggleDayOfWeek
            }
          />

          {/* Instructions */}

          <RoutineInstructionsField
            steps={form.steps}
            allowStepDescription={
              adapter.allowStepDescription
            }
            allowStepPhotos={
              adapter.allowStepPhotos
            }
            showFamilyNotes={
              adapter.showFamilyNotes
            }
            familyNotes={
              form.familyNotes
            }
            onAddStep={
              editor.addStep
            }
            onUpdateStep={
              editor.updateStep
            }
            onMoveStep={
              editor.moveStep
            }
            onRemoveStep={
              editor.removeStep
            }
            onPickStepPhoto={
              adapter.allowStepPhotos
                ? (stepId) => void editor.pickStepPhoto(stepId)
                : undefined
            }
            onRetryStepPhoto={
              adapter.allowStepPhotos
                ? (stepId) => void editor.retryStepPhoto(stepId)
                : undefined
            }
            onRemoveStepPhoto={
              editor.removeStepPhoto
            }
            onChangeFamilyNotes={
              editor.setFamilyNotes
            }
          />

          {/* Secondary destructive action */}

          {showDelete && (
            <Pressable
              disabled={busy}
              onPress={editor.confirmDelete}
              accessibilityRole="button"
              accessibilityLabel={t('routines:editor.deleteRoutine')}
              accessibilityState={{
                disabled: busy,
                busy: editor.deleting,
              }}
              className="min-h-[48px] flex-row items-center justify-center gap-[8px] rounded-[12px] border"
              style={{
                borderColor: theme.colors.borderSubtle,
                backgroundColor: theme.colors.surface,
                opacity: busy ? 0.5 : 1,
              }}
            >

              {editor.deleting ? (
                <ActivityIndicator
                  size="small"
                  color={theme.colors.error}
                />
              ) : (
                <Feather
                  name="trash-2"
                  size={17}
                  color={theme.colors.error}
                />
              )}

              <Text
                className="font-inter-medium text-[13px]"
                style={{
                  color: theme.colors.error,
                }}
              >
                {editor.deleting
                  ? t('routines:editor.deleting')
                  : t('routines:editor.deleteRoutine')}
              </Text>

            </Pressable>
          )}

        </View>

      </ScrollView>

      {/* Fixed bottom action area */}

      <View
        className="border-t px-[16px] pb-[12px] pt-[12px]"
        style={{
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.borderSubtle,
        }}
      >

        <View className="w-full max-w-[640px] self-center">

          {/* Error presentation */}

          {!!editor.errorMessage && (
            <View
              accessibilityLiveRegion="polite"
              accessibilityRole="alert"
              className="mb-[12px] flex-row items-start gap-[10px] rounded-[12px] border p-[12px]"
              style={{
                backgroundColor: isDark
                  ? '#33291A'
                  : '#FFFBEB',

                borderColor: isDark
                  ? '#634C29'
                  : '#FDE68A',
              }}
            >

              <Feather
                name="alert-circle"
                size={19}
                color={
                  isDark
                    ? '#FCD34D'
                    : '#B45309'
                }
              />

              <View className="flex-1">

                <Text
                  className="font-inter-semibold text-[13px]"
                  style={{
                    color: theme.colors.textPrimary,
                  }}
                >
                  {t('routines:editor.checkRoutineTitle')}
                </Text>

                <Text
                  className="mt-[4px] font-inter-regular text-[12px] leading-[18px]"
                  style={{
                    color: theme.colors.textSecondary,
                  }}
                >
                  {editor.errorMessage}
                </Text>

              </View>

            </View>
          )}

          {/* Primary save action */}

          <Pressable
            disabled={submitDisabled}
            onPress={() => void editor.submit()}
            accessibilityRole="button"
            accessibilityLabel={ctaLabel}
            accessibilityState={{
              disabled: submitDisabled,
              busy: editor.submitting,
            }}
            className="min-h-[54px] flex-row items-center justify-center gap-[9px] rounded-full px-[16px] py-[12px]"
            style={{
              backgroundColor:
                !canSubmit || editor.deleting
                  ? isDark
                    ? '#30453B'
                    : '#E5E0D8'
                  : '#0E7A67',

              opacity: editor.submitting
                ? 0.8
                : 1,
            }}
          >

            {editor.submitting ? (
              <ActivityIndicator
                size="small"
                color={
                  canSubmit
                    ? '#FFFFFF'
                    : theme.colors.textSecondary
                }
              />
            ) : (
              <Feather
                name="check-circle"
                size={21}
                color={
                  submitDisabled
                    ? theme.colors.textSecondary
                    : '#FFFFFF'
                }
              />
            )}

            <Text
              className="font-inter-semibold text-[15px]"
              style={{
                color:
                  !canSubmit || editor.deleting
                    ? theme.colors.textSecondary
                    : '#FFFFFF',
              }}
            >
              {editor.submitting
                ? t('routines:editor.savingRoutine')
                : ctaLabel}
            </Text>

          </Pressable>

        </View>

      </View>

    </KeyboardAwareScreenContainer>
  );
};
