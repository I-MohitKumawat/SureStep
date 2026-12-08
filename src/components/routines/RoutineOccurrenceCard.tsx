
import React from 'react';

import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
} from 'react-native';

import {
  Feather,
  Ionicons,
} from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeContext';

import type {
  RoutineInstruction,
} from '../../services/routineService';

import {
  parseRoutineContent,
  formatTimeDisplay,
} from '../../utils/routineUtils';

import {
  AuthorizedRoutineImage,
} from './AuthorizedRoutineImage';
import { useAppTranslation } from '../../i18n';

export interface RoutineOccurrence {
  id: string;
  routine_id: string;
  patient_id: string;

  scheduled_date: string;
  scheduled_time: string;

  status:
    | 'SCHEDULED'
    | 'ONGOING'
    | 'COMPLETED'
    | 'OVERDUE'
    | 'CANCELLED';

  title: string;
  category: string;
  category_label?: string | null;
  linked_activity_id?: string | null;
  is_optional?: boolean;
  schedule_timezone?: string;

  description?: string | null;
  instructions?: RoutineInstruction[] | null;
  notes?: string | null;

  photo_url?: string | null;
  instructions_md?: string | null;

  completed_by?: string | null;
  signed_off_at?: string | null;
  is_late_completion?: boolean;
}

export interface RoutineOccurrenceCardProps {
  occurrence: RoutineOccurrence | null;
  canSignOff?: boolean;
  signingOff?: boolean;
  onSignOff?: () => void;
  onUndo?: () => void;

  onComplete?: (
    occurrenceId: string,
  ) => Promise<void>;

  onViewInstructions?: (
    occurrence: RoutineOccurrence,
  ) => void;

  isSubmitting?: boolean;
}

type IconName =
  React.ComponentProps<typeof Ionicons>['name'];

const CATEGORY_VISUALS: Record<
  string,
  {
    label: string;
    icon: IconName;
    color: string;
    background: string;
    darkColor: string;
    darkBackground: string;
  }
> = {
  MEDICATION: {
    label: 'Medication',
    icon: 'medkit-outline',
    color: '#0E7A67',
    background: '#E6F5F1',
    darkColor: '#6EE7B7',
    darkBackground: '#203E32',
  },

  MEAL: {
    label: 'Meals',
    icon: 'restaurant-outline',
    color: '#B45309',
    background: '#FEF3C7',
    darkColor: '#FCD34D',
    darkBackground: '#382D1C',
  },

  EXERCISE: {
    label: 'Exercise',
    icon: 'walk-outline',
    color: '#15803D',
    background: '#DCFCE7',
    darkColor: '#86EFAC',
    darkBackground: '#203A2A',
  },

  HYGIENE: {
    label: 'Personal care',
    icon: 'water-outline',
    color: '#0369A1',
    background: '#E0F2FE',
    darkColor: '#7DD3FC',
    darkBackground: '#1D3541',
  },

  APPOINTMENT: {
    label: 'Appointment',
    icon: 'calendar-outline',
    color: '#6D28D9',
    background: '#EDE9FE',
    darkColor: '#C4B5FD',
    darkBackground: '#302942',
  },

  ACTIVITY: {
    label: 'Activity',
    icon: 'game-controller-outline',
    color: '#0E7A67',
    background: '#E6F5F1',
    darkColor: '#6EE7B7',
    darkBackground: '#203E32',
  },

  CUSTOM: {
    label: 'Custom',
    icon: 'pricetag-outline',
    color: '#475569',
    background: '#F1F5F9',
    darkColor: '#CBD5E1',
    darkBackground: '#27303F',
  },
};

const DEFAULT_VISUAL = {
  label: 'Routine',
  icon: 'calendar-outline' as IconName,
  color: '#0E7A67',
  background: '#E4F3EC',
  darkColor: '#6EE7B7',
  darkBackground: '#203E32',
};

export const RoutineOccurrenceCard: React.FC<
  RoutineOccurrenceCardProps
> = ({
  occurrence,
  canSignOff = true,
  signingOff = false,
  onSignOff,
  onUndo,
  onComplete,
  onViewInstructions,
  isSubmitting = false,
}) => {
  const effectiveSubmitting = signingOff || isSubmitting;
  const { t } = useAppTranslation(['routines', 'common']);
  const theme = useTheme();

  const isDark = theme.mode === 'dark';

  const accent = isDark
    ? '#6EE7B7'
    : '#0E7A67';

  const softBackground = isDark
    ? '#16201E'
    : '#F5F8F6';

  const accentBackground = isDark
    ? '#203E32'
    : '#E4F3EC';

  const parsedContent = occurrence
    ? parseRoutineContent(occurrence)
    : null;

  const steps =
    parsedContent?.steps.filter(
      (step) => step.title.trim().length > 0,
    ) ?? [];

  const notes = parsedContent?.notes;

  const hasInstructions =
    steps.length > 0 ||
    Boolean(notes) ||
    Boolean(occurrence?.photo_url);

  /*
   * Retain authenticated image rendering.
   */

  const photoUri = occurrence
    ? occurrence.photo_url ||
      steps.find((step) => step.photoUri)
        ?.photoUri ||
      null
    : null;

  const occCat = occurrence?.category ?? '';
  const baseVisual =
    CATEGORY_VISUALS[occCat] ?? DEFAULT_VISUAL;

  const visual =
    occCat === 'CUSTOM' && occurrence?.category_label?.trim()
      ? { ...baseVisual, label: occurrence.category_label.trim() }
      : {
          ...baseVisual,
          label: CATEGORY_VISUALS[occCat]
            ? t(`routines:card.categories.${occCat}` as any, { defaultValue: baseVisual.label })
            : t('routines:card.categories.ROUTINE', { defaultValue: baseVisual.label }),
        };

  const categoryColor = isDark
    ? visual.darkColor
    : visual.color;

  const categoryBackground = isDark
    ? visual.darkBackground
    : visual.background;

  const isCompleted =
    occurrence?.status === 'COMPLETED';

  const isOverdue =
    occurrence?.status === 'OVERDUE';

  const isCancelled =
    occurrence?.status === 'CANCELLED';

  /*
   * Match the shared routine module's
   * existing completion eligibility.
   */

  const canComplete =
    canSignOff &&
    (occurrence?.status === 'SCHEDULED' ||
      occurrence?.status === 'ONGOING' ||
      (occurrence?.status === 'OVERDUE' &&
        occurrence?.category !== 'MEDICATION'));

  /*
   * Keep the outer View and its styles stable
   * between empty and populated states.
   *
   * Avoid NativeWind shadow utilities and
   * active modifiers to prevent the previously
   * identified CSS interop navigation crash.
   */

  return (
    <View
      className="my-[8px] rounded-[24px] border p-[18px]"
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

      {!occurrence ? (

        /* Empty routine state */

        <View className="items-center justify-center px-[12px] py-[20px]">

          <View
            className="h-[58px] w-[58px] items-center justify-center rounded-[18px]"
            style={{
              backgroundColor: accentBackground,
            }}
          >
            <Feather
              name="calendar"
              size={27}
              color={accent}
            />
          </View>

          <Text
            className="mt-[14px] text-center font-inter-semibold text-[17px] leading-[24px]"
            style={{
              color: theme.colors.textPrimary,
            }}
          >
            {t('routines:card.noRoutineTitle')}
          </Text>

          <Text
            className="mt-[5px] text-center font-inter-regular text-[14px] leading-[21px]"
            style={{
              color: theme.colors.textSecondary,
            }}
          >
            {t('routines:card.noRoutineSubtitle')}
          </Text>

        </View>

      ) : (

        <>

          {/* Category and routine identity */}

          <View className="flex-row items-start gap-[12px]">

            <View
              className="h-[56px] w-[56px] shrink-0 items-center justify-center rounded-[16px]"
              style={{
                backgroundColor:
                  categoryBackground,
              }}
            >
              <Ionicons
                name={visual.icon}
                size={28}
                color={categoryColor}
              />
            </View>

            <View className="flex-1">

              <Text
                className="font-inter-medium text-[12px] leading-[18px]"
                style={{
                  color: categoryColor,
                }}
              >
                {visual.label}
              </Text>

              <Text
                className="mt-[3px] font-inter-semibold text-[21px] leading-[28px]"
                style={{
                  color: theme.colors.textPrimary,
                }}
              >
                {occurrence.title}
              </Text>

              <View className="mt-[6px] flex-row flex-wrap items-center gap-[6px]">

                <Feather
                  name="clock"
                  size={16}
                  color={
                    theme.colors.textSecondary
                  }
                />

                <Text
                  className="font-inter-medium text-[14px] leading-[21px]"
                  style={{
                    color:
                      theme.colors.textSecondary,
                  }}
                >
                  {formatTimeDisplay(
                    occurrence.scheduled_time,
                  )}
                </Text>

              </View>

            </View>

          </View>

          {/* Optional instruction reference image */}

          {!!photoUri && (

            <View
              className="mt-[16px] overflow-hidden rounded-[14px] border"
              style={{
                backgroundColor:
                  softBackground,

                borderColor:
                  theme.colors.borderSubtle,
              }}
            >

              <AuthorizedRoutineImage
                uri={photoUri}
                className="w-full"
                style={{
                  aspectRatio: 16 / 9,
                }}
                resizeMode="contain"
                accessibilityLabel={
                  t('routines:card.referenceImageA11y', { title: occurrence.title })
                }
              />

            </View>

          )}

          {/* Instruction viewer */}

          {hasInstructions && Boolean(onViewInstructions) && (

            <Pressable
              onPress={() =>
                onViewInstructions?.(occurrence)
              }
              accessibilityRole="button"
              accessibilityLabel={
                t('routines:card.viewInstructionsA11y', { title: occurrence.title })
              }
              className="mt-[16px] min-h-[58px] flex-row items-center gap-[12px] rounded-[14px] px-[12px] py-[12px]"
              style={{
                backgroundColor:
                  softBackground,

                opacity:
                  1,
              }}
            >

              <View
                className="h-[38px] w-[38px] items-center justify-center rounded-[10px]"
                style={{
                  backgroundColor:
                    accentBackground,
                }}
              >
                <Feather
                  name="book-open"
                  size={21}
                  color={accent}
                />
              </View>

              <View className="flex-1">

                <Text
                  className="font-inter-medium text-[15px] leading-[22px]"
                  style={{
                    color:
                      theme.colors.textPrimary,
                  }}
                >
                  {t('routines:card.viewInstructions')}
                </Text>

                {steps.length > 0 && (

                  <Text
                    className="mt-[2px] font-inter-regular text-[12px] leading-[18px]"
                    style={{
                      color:
                        theme.colors.textSecondary,
                    }}
                  >
                    {t('routines:card.steps', { count: steps.length })}
                  </Text>

                )}

              </View>

              <Feather
                name="chevron-right"
                size={21}
                color={
                  theme.colors.textSecondary
                }
              />

            </Pressable>

          )}

          {/* Primary completion button */}

          {canComplete && (

            <Pressable
              onPress={() => {
                if (effectiveSubmitting) return;
                if (onSignOff) {
                  onSignOff();
                } else if (onComplete) {
                  void onComplete(occurrence.id);
                }
              }}
              disabled={effectiveSubmitting}
              accessibilityRole="button"
              accessibilityLabel={t('routines:card.iveDoneThis')}
              accessibilityState={{
                disabled: effectiveSubmitting,
                busy: effectiveSubmitting,
              }}
              className="mt-[18px] min-h-[58px] flex-row items-center justify-center gap-[10px] rounded-full px-[16px] py-[14px]"
              style={{
                backgroundColor: '#0E7A67',

                opacity: effectiveSubmitting
                  ? 0.65
                  : 1,
              }}
            >

              {effectiveSubmitting ? (

                <ActivityIndicator
                  size="small"
                  color="#FFFFFF"
                />

              ) : (

                <Feather
                  name="check-circle"
                  size={23}
                  color="#FFFFFF"
                />

              )}

              <Text className="font-inter-semibold text-[17px] leading-[24px] text-white">

                {effectiveSubmitting
                  ? t('common:actions.saving')
                  : t('routines:card.iveDoneThis')}

              </Text>

            </Pressable>

          )}

          {/* Completed state */}

          {isCompleted && (

            <View className="mt-[18px] gap-[8px]">

              <View
                className="min-h-[54px] flex-row items-center justify-center gap-[10px] rounded-[14px] px-[12px] py-[12px]"
                style={{
                  backgroundColor:
                    accentBackground,
                }}
              >

                <Feather
                  name="check-circle"
                  size={23}
                  color={accent}
                />

                <Text
                  className="font-inter-semibold text-[16px] leading-[23px]"
                  style={{
                    color: accent,
                  }}
                >
                  {occurrence.is_late_completion
                    ? t('routines:statuses.COMPLETED_LATE')
                    : t('routines:statuses.COMPLETED')}
                </Text>

              </View>

              {canSignOff && onUndo && (
                <Pressable
                  onPress={() => {
                    if (!effectiveSubmitting) onUndo();
                  }}
                  disabled={effectiveSubmitting}
                  accessibilityRole="button"
                  accessibilityLabel={t('routines:manage.undoCompletion')}
                  className="min-h-[42px] flex-row items-center justify-center gap-[8px] rounded-[12px] border px-[12px]"
                  style={{
                    backgroundColor: softBackground,
                    borderColor: theme.colors.borderSubtle,
                    opacity: effectiveSubmitting ? 0.6 : 1,
                  }}
                >
                  <Feather
                    name="rotate-ccw"
                    size={16}
                    color={theme.colors.textSecondary}
                  />
                  <Text
                    className="font-inter-medium text-[13px]"
                    style={{ color: theme.colors.textSecondary }}
                  >
                    {effectiveSubmitting ? t('routines:card.undoing') : t('routines:manage.undoCompletion')}
                  </Text>
                </Pressable>
              )}

            </View>

          )}

          {/* Overdue state */}

          {isOverdue && (

            <View
              className="mt-[16px] flex-row items-center gap-[9px] rounded-[12px] p-[12px]"
              style={{
                backgroundColor: isDark
                  ? '#382D1C'
                  : '#FFFBEB',
              }}
            >

              <Feather
                name="alert-circle"
                size={20}
                color={
                  isDark
                    ? '#FCD34D'
                    : '#B45309'
                }
              />

              <Text
                className="flex-1 font-inter-medium text-[14px] leading-[21px]"
                style={{
                  color: isDark
                    ? '#FCD34D'
                    : '#92400E',
                }}
              >
                {occurrence?.category === 'MEDICATION'
                  ? t('routines:patientCard.medicationOverdueNotice')
                  : t('routines:card.overdueCanComplete')}
              </Text>

            </View>

          )}

          {/* Cancelled state */}

          {isCancelled && (

            <View
              className="mt-[16px] flex-row items-center gap-[9px] rounded-[12px] p-[12px]"
              style={{
                backgroundColor:
                  softBackground,
              }}
            >

              <Feather
                name="x-circle"
                size={20}
                color={
                  theme.colors.textSecondary
                }
              />

              <Text
                className="flex-1 font-inter-medium text-[14px] leading-[21px]"
                style={{
                  color:
                    theme.colors.textSecondary,
                }}
              >
                {t('routines:card.cancelled')}
              </Text>

            </View>

          )}

        </>

      )}

    </View>
  );
};
