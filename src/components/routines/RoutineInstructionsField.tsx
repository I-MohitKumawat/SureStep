
/**
 * SureStep — RoutineInstructionsField.tsx
 *
 * Shared optional instruction steps and care notes.
 * Patient, Family and Caregiver.
 */

import React, { useEffect, useState } from 'react';

import {
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Feather } from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeContext';

import type {
  RoutineStepDraft,
} from '../../types/routineForm.types';

import { RoutineStepCard } from './RoutineStepCard';
import { useAppTranslation } from '../../i18n';

export interface RoutineInstructionsFieldProps {
  steps: RoutineStepDraft[];

  allowStepDescription: boolean;
  allowStepPhotos: boolean;

  showFamilyNotes: boolean;
  familyNotes: string;

  onAddStep: () => void;

  onUpdateStep: (
    stepId: string,
    patch: {
      title?: string;
      description?: string;
      photoUri?: string | null;
    },
  ) => void;

  onMoveStep: (
    index: number,
    direction: -1 | 1,
  ) => void;

  onRemoveStep: (stepId: string) => void;

  onPickStepPhoto?: (stepId: string) => void;
  onRetryStepPhoto?: (stepId: string) => void;
  onRemoveStepPhoto?: (stepId: string) => void;

  onChangeFamilyNotes: (value: string) => void;
}

export const RoutineInstructionsField: React.FC<
  RoutineInstructionsFieldProps
> = ({
  steps,
  allowStepDescription,
  allowStepPhotos,
  showFamilyNotes,
  familyNotes,
  onAddStep,
  onUpdateStep,
  onMoveStep,
  onRemoveStep,
  onPickStepPhoto,
  onRetryStepPhoto,
  onRemoveStepPhoto,
  onChangeFamilyNotes,
}) => {

  const theme = useTheme();
  const { t } = useAppTranslation(['routines']);

  const isDark = theme.mode === 'dark';

  /*
   * Existing instructions and notes remain
   * visible when opening an existing routine.
   *
   * These states only control presentation.
   */

  const [instructionsExpanded, setInstructionsExpanded] =
    useState(steps.length > 0);

  const [notesExpanded, setNotesExpanded] =
    useState(Boolean(familyNotes.trim()));

  const [notesFocused, setNotesFocused] =
    useState(false);

  const hasSteps = steps.length > 0;
  const hasNotesText = Boolean(familyNotes.trim());

  useEffect(() => {
    if (hasSteps) {
      setInstructionsExpanded(true);
    }
  }, [hasSteps]);

  useEffect(() => {
    if (hasNotesText) {
      setNotesExpanded(true);
    }
  }, [hasNotesText]);

  const accent = isDark
    ? '#6EE7B7'
    : '#0E7A67';

  const softBackground = isDark
    ? '#16201E'
    : '#F5F8F6';

  const accentBackground = isDark
    ? '#203E32'
    : '#E4F3EC';

  const hasNotes =
    Boolean(familyNotes.trim());

  const stepCount = steps.length;

  return (
    <View
      className="mb-[16px] rounded-[20px] border p-[16px]"
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.borderSubtle,

        shadowColor: '#244A42',
        shadowOpacity: isDark ? 0 : 0.05,

        shadowOffset: {
          width: 0,
          height: 2,
        },

        shadowRadius: 6,
        elevation: isDark ? 0 : 1,
      }}
    >

      {/* Instructions section header */}

      <Pressable
        onPress={() =>
          setInstructionsExpanded(
            (previous) => !previous,
          )
        }
        accessibilityRole="button"
        accessibilityLabel={t('routines:patientCard.instructionsTitle')}
        accessibilityState={{
          expanded: instructionsExpanded,
        }}
        className="min-h-[48px] flex-row items-center gap-[12px] active:opacity-75"
      >

        <View
          className="h-[42px] w-[42px] items-center justify-center rounded-[12px]"
          style={{
            backgroundColor: accentBackground,
          }}
        >

          <Feather
            name="list"
            size={22}
            color={accent}
          />

        </View>

        <View className="flex-1">

          <Text
            className="font-inter-semibold text-[17px] leading-[24px]"
            style={{
              color: theme.colors.textPrimary,
            }}
          >
            {t('routines:editor.instructionsHeading')}
          </Text>

          <Text
            className="mt-[2px] font-inter-regular text-[12px] leading-[18px]"
            style={{
              color: theme.colors.textSecondary,
            }}
          >
            {stepCount > 0
              ? t('routines:editor.stepsAdded', { count: stepCount })
              : t('routines:editor.optional')}
          </Text>

        </View>

        <Feather
          name={
            instructionsExpanded
              ? 'chevron-up'
              : 'chevron-down'
          }
          size={21}
          color={theme.colors.textSecondary}
        />

      </Pressable>

      {/* Expanded instructions */}

      {instructionsExpanded && (

        <View className="mt-[16px]">

          <View
            className="mb-[16px] h-px"
            style={{
              backgroundColor:
                theme.colors.borderSubtle,
            }}
          />

          {/* Existing instruction steps */}

          {steps.length > 0 ? (

            <View>

              {steps.map((step, index) => (

                <RoutineStepCard
                  key={step.id}
                  step={step}
                  index={index}
                  totalCount={steps.length}

                  allowDescription={
                    allowStepDescription
                  }

                  allowPhotos={
                    allowStepPhotos
                  }

                  onChangeStep={(patch) =>
                    onUpdateStep(
                      step.id,
                      patch,
                    )
                  }

                  onMoveUp={() =>
                    onMoveStep(index, -1)
                  }

                  onMoveDown={() =>
                    onMoveStep(index, 1)
                  }

                  onRemove={() =>
                    onRemoveStep(step.id)
                  }

                  onPickPhoto={
                    onPickStepPhoto
                      ? () =>
                          onPickStepPhoto(step.id)
                      : undefined
                  }
                  onRetryPhoto={
                    onRetryStepPhoto
                      ? () =>
                          onRetryStepPhoto(step.id)
                      : undefined
                  }
                  onRemovePhoto={
                    onRemoveStepPhoto
                      ? () =>
                          onRemoveStepPhoto(step.id)
                      : undefined
                  }
                />

              ))}

            </View>

          ) : (

            /* Compact empty state */

            <View
              className="mb-[12px] items-center justify-center rounded-[12px] border border-dashed px-[12px] py-[18px]"
              style={{
                backgroundColor: softBackground,
                borderColor:
                  theme.colors.borderSubtle,
              }}
            >

              <Feather
                name="clipboard"
                size={23}
                color={theme.colors.textSecondary}
              />

              <Text
                className="mt-[8px] text-center font-inter-regular text-[13px] leading-[19px]"
                style={{
                  color: theme.colors.textSecondary,
                }}
              >
                {t('routines:editor.noInstructionsAdded')}
              </Text>

            </View>

          )}

          {/* Add instruction step */}

          <Pressable
            onPress={onAddStep}
            accessibilityRole="button"
            accessibilityLabel={t('routines:editor.addInstructionStepA11y')}
            className="min-h-[48px] flex-row items-center justify-center gap-[8px] rounded-[12px] px-[12px] py-[10px] active:opacity-75"
            style={{
              backgroundColor: accentBackground,
            }}
          >

            <Feather
              name="plus-circle"
              size={19}
              color={accent}
            />

            <Text
              className="font-inter-medium text-[14px] leading-[20px]"
              style={{
                color: accent,
              }}
            >
              {stepCount > 0
                ? t('routines:editor.addAnotherStep')
                : t('routines:editor.addStep')}
            </Text>

          </Pressable>

        </View>

      )}

      {/* Optional care notes */}

      {showFamilyNotes && (

        <View className="mt-[16px]">

          {/* Section divider */}

          <View
            className="mb-[12px] h-px"
            style={{
              backgroundColor:
                theme.colors.borderSubtle,
            }}
          />

          {/* Care notes header */}

          <Pressable
            onPress={() =>
              setNotesExpanded(
                (previous) => !previous,
              )
            }
            accessibilityRole="button"
            accessibilityLabel={t('routines:editor.careNotesTitle')}
            accessibilityState={{
              expanded: notesExpanded,
            }}
            className="min-h-[48px] flex-row items-center gap-[10px] active:opacity-75"
          >

            <View
              className="h-[36px] w-[36px] items-center justify-center rounded-[10px]"
              style={{
                backgroundColor: hasNotes
                  ? accentBackground
                  : softBackground,
              }}
            >

              <Feather
                name="file-text"
                size={19}
                color={
                  hasNotes
                    ? accent
                    : theme.colors.textSecondary
                }
              />

            </View>

            <View className="flex-1">

              <Text
                className="font-inter-medium text-[14px] leading-[20px]"
                style={{
                  color: theme.colors.textPrimary,
                }}
              >
                {t('routines:editor.careNotesTitle')}
              </Text>

              <Text
                className="mt-[2px] font-inter-regular text-[12px] leading-[18px]"
                style={{
                  color: hasNotes
                    ? accent
                    : theme.colors.textSecondary,
                }}
              >
                {hasNotes
                  ? t('routines:editor.notesAdded')
                  : t('routines:editor.optional')}
              </Text>

            </View>

            <Feather
              name={
                notesExpanded
                  ? 'chevron-up'
                  : 'chevron-down'
              }
              size={19}
              color={theme.colors.textSecondary}
            />

          </Pressable>

          {/* Expanded notes input */}

          {notesExpanded && (

            <View className="mt-[12px]">

              <View
                className="rounded-[12px] border px-[12px] py-[10px]"
                style={{
                  backgroundColor: softBackground,

                  borderColor: notesFocused
                    ? accent
                    : theme.colors.borderSubtle,
                }}
              >

                <TextInput
                  value={familyNotes}
                  onChangeText={
                    onChangeFamilyNotes
                  }
                  onFocus={() =>
                    setNotesFocused(true)
                  }
                  onBlur={() =>
                    setNotesFocused(false)
                  }
                  placeholder={t('routines:editor.careNotesPlaceholder')}
                  placeholderTextColor={
                    theme.colors.textSecondary
                  }
                  accessibilityLabel={t('routines:editor.careNotesA11y')}
                  autoCapitalize="sentences"
                  multiline
                  className="min-h-[90px] font-inter-regular text-[14px] leading-[21px]"
                  style={{
                    color: theme.colors.textPrimary,
                    textAlignVertical: 'top',
                  }}
                />

              </View>

            </View>

          )}

        </View>

      )}

    </View>
  );
};
