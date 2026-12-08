
/**
 * SureStep — RoutineScheduleFields.tsx
 *
 * Universal routine scheduling fields.
 * Supports native and web time selection,
 * multiple time slots and recurrence.
 */

import React from 'react';

import {
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';

import { Feather } from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeContext';

import type {
  RoutineRecurrencePreset,
} from '../../types/routineForm.types';

import {
  formatTimeDisplay,
  hhmmToDate,
} from '../../utils/routineUtils';

import {
  RoutineRecurrenceSelector,
} from './RoutineRecurrenceSelector';
import { useAppTranslation } from '../../i18n';

export interface RoutineScheduleFieldsProps {
  times: string[];
  allowMultiTime: boolean;
  usePresetRecurrence: boolean;

  frequency: 'DAILY' | 'WEEKLY';

  recurrencePreset: RoutineRecurrencePreset;
  daysOfWeek: number[];

  activeTimePickerIdx: number | null;
  activePickerDate?: Date;
  webTimeDraft: string;

  onChangeWebTimeDraft: (val: string) => void;
  onOpenTimePicker: (index: number) => void;
  onCloseTimePicker: () => void;
  onNativeTimeChange: (event: DateTimePickerEvent, date?: Date) => void;
  onConfirmIosTime?: () => void;
  onCommitWebTime: () => void;

  onAddTimeSlot: () => void;
  onRemoveTimeSlot: (index: number) => void;

  onChangeFrequency: (
    freq: 'DAILY' | 'WEEKLY'
  ) => void;

  onChangePreset: (
    preset: RoutineRecurrencePreset
  ) => void;

  onToggleDay: (dayIndex: number) => void;
}

export const RoutineScheduleFields: React.FC<
  RoutineScheduleFieldsProps
> = ({
  times,
  allowMultiTime,
  usePresetRecurrence,
  frequency,
  recurrencePreset,
  daysOfWeek,
  activeTimePickerIdx,
  activePickerDate,
  webTimeDraft,
  onChangeWebTimeDraft,
  onOpenTimePicker,
  onCloseTimePicker,
  onNativeTimeChange,
  onConfirmIosTime,
  onCommitWebTime,
  onAddTimeSlot,
  onRemoveTimeSlot,
  onChangeFrequency,
  onChangePreset,
  onToggleDay,
}) => {

  const theme = useTheme();
  const { t } = useAppTranslation(['routines', 'common']);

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

      {/* Section heading */}

      <View className="mb-[18px] flex-row items-center gap-[12px]">

        <View
          className="h-[42px] w-[42px] items-center justify-center rounded-[12px]"
          style={{
            backgroundColor: accentBackground,
          }}
        >

          <Feather
            name="clock"
            size={22}
            color={accent}
          />

        </View>

        <Text
          className="flex-1 font-inter-semibold text-[17px] leading-[24px]"
          style={{
            color: theme.colors.textPrimary,
          }}
        >
          {t('routines:editor.scheduleHeading')}
        </Text>

      </View>

      {/* Scheduled times label */}

      <Text
        className="mb-[12px] font-inter-medium text-[14px] leading-[20px]"
        style={{
          color: theme.colors.textPrimary,
        }}
      >
        {times.length === 1
          ? t('routines:editor.scheduledTimeSingular')
          : t('routines:editor.scheduledTimePlural')}

        <Text style={{ color: accent }}>
          {' *'}
        </Text>

      </Text>

      {/* Time slots */}

      <View className="gap-[10px]">

        {times.map((hhmm, index) => {

          const active =
            activeTimePickerIdx === index;

          const formattedTime =
            formatTimeDisplay(hhmm);

          return (
            <View
              key={`${hhmm}_${index}`}
              className="flex-row items-center gap-[8px]"
            >

              {/* Editable time */}

              <Pressable
                onPress={() =>
                  onOpenTimePicker(index)
                }
                accessibilityRole="button"
                accessibilityLabel={t('routines:editor.editTimeA11y', {
                  index: index + 1,
                  time: formattedTime,
                })}
                accessibilityState={{
                  selected: active,
                }}
                className="min-h-[66px] flex-1 flex-row items-center gap-[12px] rounded-[12px] border p-[12px] active:opacity-75"
                style={{
                  backgroundColor: active
                    ? accentBackground
                    : softBackground,

                  borderColor: active
                    ? accent
                    : theme.colors.borderSubtle,
                }}
              >

                <View
                  className="h-[36px] w-[36px] items-center justify-center rounded-[10px]"
                  style={{
                    backgroundColor: active
                      ? isDark
                        ? '#305244'
                        : '#D0EADF'
                      : accentBackground,
                  }}
                >

                  <Feather
                    name="clock"
                    size={20}
                    color={accent}
                  />

                </View>

                <View className="flex-1">

                  <Text
                    className="font-inter-regular text-[12px] leading-[17px]"
                    style={{
                      color: theme.colors.textSecondary,
                    }}
                  >
                    {times.length > 1
                      ? t('routines:editor.timeSlotLabel', { index: index + 1 })
                      : t('routines:editor.scheduledTimeSingular')}
                  </Text>

                  <Text
                    className="mt-[2px] font-inter-semibold text-[17px] leading-[24px]"
                    style={{
                      color: theme.colors.textPrimary,
                    }}
                  >
                    {formattedTime}
                  </Text>

                </View>

                <Feather
                  name="edit-2"
                  size={17}
                  color={
                    active
                      ? accent
                      : theme.colors.textSecondary
                  }
                />

              </Pressable>

              {/* Remove time slot */}

              {times.length > 0 && (

                <Pressable
                  onPress={() =>
                    onRemoveTimeSlot(index)
                  }
                  accessibilityRole="button"
                  accessibilityLabel={t('routines:editor.removeTimeA11y', { time: formattedTime })}
                  className="h-[46px] w-[46px] items-center justify-center rounded-[12px] border active:opacity-70"
                  style={{
                    backgroundColor: softBackground,
                    borderColor:
                      theme.colors.borderSubtle,
                  }}
                >

                  <Feather
                    name="trash-2"
                    size={18}
                    color={theme.colors.textSecondary}
                  />

                </Pressable>

              )}

            </View>
          );
        })}

        {/* Empty schedule presentation */}

        {times.length === 0 && (

          <View
            className="items-center rounded-[12px] border border-dashed px-[16px] py-[20px]"
            style={{
              backgroundColor: softBackground,
              borderColor: theme.colors.borderSubtle,
            }}
          >

            <Feather
              name="clock"
              size={25}
              color={theme.colors.textSecondary}
            />

            <Text
              className="mt-[10px] text-center font-inter-medium text-[14px]"
              style={{
                color: theme.colors.textPrimary,
              }}
            >
              {t('routines:editor.noTimeSelected')}
            </Text>

            {allowMultiTime && (

              <Text
                className="mt-[4px] text-center font-inter-regular text-[12px] leading-[18px]"
                style={{
                  color: theme.colors.textSecondary,
                }}
              >
                {t('routines:editor.addTimeHint')}
              </Text>

            )}

          </View>

        )}

      </View>

      {/* Add another scheduled time */}

      {allowMultiTime && (

        <Pressable
          onPress={onAddTimeSlot}
          accessibilityRole="button"
          accessibilityLabel={t('routines:editor.addScheduledTimeA11y')}
          className="mt-[12px] min-h-[46px] flex-row items-center justify-center gap-[8px] rounded-[12px] active:opacity-75"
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
            {times.length === 0
              ? t('routines:editor.addTime')
              : t('routines:editor.addAnotherTime')}
          </Text>

        </Pressable>

      )}

      {/* Time picker */}

      {activeTimePickerIdx !== null && (

        Platform.OS === 'web' ? (

          /* Web time picker */

          <View
            className="mt-[14px] rounded-[14px] border p-[14px]"
            style={{
              backgroundColor: softBackground,
              borderColor: accent,
            }}
          >

            <View className="mb-[12px] flex-row items-center gap-[8px]">

              <Feather
                name="clock"
                size={18}
                color={accent}
              />

              <Text
                className="flex-1 font-inter-semibold text-[14px]"
                style={{
                  color: theme.colors.textPrimary,
                }}
              >
                {t('routines:editor.selectTimeTitle')}
              </Text>

            </View>

            <Text
              className="mb-[8px] font-inter-regular text-[12px] leading-[18px]"
              style={{
                color: theme.colors.textSecondary,
              }}
            >
              {t('routines:editor.webTimeFormatHint')}
            </Text>

            <TextInput
              value={webTimeDraft}
              onChangeText={onChangeWebTimeDraft}
              placeholder="09:00"
              placeholderTextColor={
                theme.colors.textSecondary
              }
              accessibilityLabel={t('routines:editor.webTimeA11y')}
              autoCapitalize="none"
              autoCorrect={false}
              className="min-h-[54px] rounded-[12px] border px-[14px] text-center font-inter-semibold text-[22px]"
              style={{
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderSubtle,
                color: theme.colors.textPrimary,
              }}
            />

            <View className="mt-[12px] flex-row gap-[10px]">

              <Pressable
                onPress={onCloseTimePicker}
                accessibilityRole="button"
                className="min-h-[46px] flex-1 items-center justify-center rounded-[12px] border active:opacity-70"
                style={{
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderSubtle,
                }}
              >

                <Text
                  className="font-inter-medium text-[14px]"
                  style={{
                    color: theme.colors.textSecondary,
                  }}
                >
                  {t('common:actions.cancel')}
                </Text>

              </Pressable>

              <Pressable
                onPress={onCommitWebTime}
                accessibilityRole="button"
                className="min-h-[46px] flex-1 items-center justify-center rounded-[12px] active:opacity-75"
                style={{
                  backgroundColor: '#0E7A67',
                }}
              >

                <Text className="font-inter-semibold text-[14px] text-white">
                  {t('common:actions.confirm')}
                </Text>

              </Pressable>

            </View>

          </View>

        ) : (

          /* Native Android and iOS time picker */

          <View
            className={
              Platform.OS === 'ios'
                ? 'mt-[14px] rounded-[14px] border p-[12px]'
                : ''
            }
            style={
              Platform.OS === 'ios'
                ? {
                    backgroundColor: softBackground,
                    borderColor:
                      theme.colors.borderSubtle,
                  }
                : undefined
            }
          >

            {Platform.OS === 'ios' && (

              <Text
                className="mb-[8px] font-inter-semibold text-[14px]"
                style={{
                  color: theme.colors.textPrimary,
                }}
              >
                {t('routines:editor.selectTimeTitle')}
              </Text>

            )}

            <DateTimePicker
              value={
                activePickerDate ??
                hhmmToDate(
                  (activeTimePickerIdx >= 0 ? times[activeTimePickerIdx] : undefined) ||
                  '09:00'
                )
              }
              mode="time"
              display={
                Platform.OS === 'ios'
                  ? 'spinner'
                  : 'default'
              }
              themeVariant={
                isDark ? 'dark' : 'light'
              }
              onChange={(event, date) =>
                onNativeTimeChange(event, date)
              }
            />

            {Platform.OS === 'ios' && (

              <View className="mt-[8px] flex-row gap-[10px]">

                <Pressable
                  onPress={onCloseTimePicker}
                  accessibilityRole="button"
                  className="min-h-[46px] flex-1 items-center justify-center rounded-[12px] border active:opacity-70"
                  style={{
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.borderSubtle,
                  }}
                >

                  <Text
                    className="font-inter-medium text-[14px]"
                    style={{
                      color: theme.colors.textSecondary,
                    }}
                  >
                    {t('common:actions.cancel')}
                  </Text>

                </Pressable>

                <Pressable
                  onPress={onConfirmIosTime ?? onCloseTimePicker}
                  accessibilityRole="button"
                  className="min-h-[46px] flex-1 items-center justify-center rounded-[12px] active:opacity-75"
                  style={{
                    backgroundColor: '#0E7A67',
                  }}
                >

                  <Text className="font-inter-semibold text-[14px] text-white">
                    {t('common:actions.done')}
                  </Text>

                </Pressable>

              </View>

            )}

          </View>

        )

      )}

      {/* Divider */}

      <View
        className="mt-[18px] h-px"
        style={{
          backgroundColor:
            theme.colors.borderSubtle,
        }}
      />

      {/* Shared recurrence controls */}

      <RoutineRecurrenceSelector
        usePresetRecurrence={usePresetRecurrence}
        frequency={frequency}
        recurrencePreset={recurrencePreset}
        daysOfWeek={daysOfWeek}
        onChangeFrequency={onChangeFrequency}
        onChangePreset={onChangePreset}
        onToggleDay={onToggleDay}
      />

    </View>
  );
};
