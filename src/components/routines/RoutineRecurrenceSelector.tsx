
/**
 * SureStep — RoutineRecurrenceSelector.tsx
 *
 * Shared recurrence selection for Patient,
 * Family and Caregiver.
 */

import React from 'react';

import {
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { Feather } from '@expo/vector-icons';

import {
  DAYS_FULL,
  FAMILY_RECURRENCE_OPTIONS,
} from '../../constants/routines';

import { useTheme } from '../../theme/ThemeContext';

import type {
  RoutineRecurrencePreset,
} from '../../types/routineForm.types';
import { useAppTranslation } from '../../i18n';

export interface RoutineRecurrenceSelectorProps {
  usePresetRecurrence: boolean;
  frequency: 'DAILY' | 'WEEKLY';
  recurrencePreset: RoutineRecurrencePreset;
  daysOfWeek: number[];

  onChangeFrequency: (
    freq: 'DAILY' | 'WEEKLY'
  ) => void;

  onChangePreset: (
    preset: RoutineRecurrencePreset
  ) => void;

  onToggleDay: (dayIndex: number) => void;
}

type FeatherIconName =
  React.ComponentProps<typeof Feather>['name'];

const PRESET_ICONS: Record<
  RoutineRecurrencePreset,
  FeatherIconName
> = {
  DAILY: 'repeat',
  WEEKDAYS: 'calendar',
  WEEKENDS: 'sun',
  CUSTOM: 'sliders',
};

const FULL_DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const RoutineRecurrenceSelector: React.FC<
  RoutineRecurrenceSelectorProps
> = ({
  usePresetRecurrence,
  frequency,
  recurrencePreset,
  daysOfWeek,
  onChangeFrequency,
  onChangePreset,
  onToggleDay,
}) => {

  const theme = useTheme();
  const { t } = useAppTranslation(['routines']);

  const isDark = theme.mode === 'dark';

  const { width, fontScale } =
    useWindowDimensions();

  const singleColumn =
    width < 360 || fontScale > 1.3;

  const compactDays =
    width < 360 || fontScale > 1.3;

  const accent = isDark
    ? '#6EE7B7'
    : '#0E7A67';

  const selectedTextColor = isDark
    ? '#A7F3D0'
    : '#0E6650';

  const softBackground = isDark
    ? '#16201E'
    : '#F5F8F6';

  const selectedBackground = isDark
    ? '#203E32'
    : '#E4F3EC';

  /*
   * Preserve the existing recurrence visibility
   * and scheduling behaviour.
   */

  const showWeekdayRow = usePresetRecurrence
    ? recurrencePreset === 'CUSTOM' ||
      frequency === 'WEEKLY'
    : frequency === 'WEEKLY';

  const fullDayNames = t('routines:editor.daysFull', { returnObjects: true }) as unknown as string[];
  const shortDayNames = t('routines:editor.daysShort', { returnObjects: true }) as unknown as string[];
  const dayNamesFull = Array.isArray(fullDayNames) && fullDayNames.length === 7 ? fullDayNames : FULL_DAY_NAMES;
  const dayNamesShort = Array.isArray(shortDayNames) && shortDayNames.length === 7 ? shortDayNames : DAYS_FULL;

  const selectedDayNames = dayNamesShort.filter(
    (_day, index) =>
      daysOfWeek.includes(index),
  );

  const selectedDayCount =
    selectedDayNames.length;

  const hasWeekdayError =
    frequency === 'WEEKLY' &&
    selectedDayCount === 0;

  /*
   * Shared visual option renderer.
   * Does not modify recurrence state directly.
   */

  const renderOption = (
    key: string,
    label: string,
    icon: FeatherIconName,
    active: boolean,
    onPress: () => void,
  ) => (

    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{
        checked: active,
        selected: active,
      }}
      className="min-h-[54px] flex-row items-center gap-[9px] rounded-[12px] border px-[12px] py-[12px] active:opacity-75"
      style={{
        width: singleColumn
          ? '100%'
          : '48.5%',

        backgroundColor: active
          ? selectedBackground
          : softBackground,

        borderColor: active
          ? accent
          : theme.colors.borderSubtle,
      }}
    >

      <Feather
        name={icon}
        size={18}
        color={
          active
            ? accent
            : theme.colors.textSecondary
        }
      />

      <Text
        className="flex-1 font-inter-medium text-[13px] leading-[19px]"
        style={{
          color: active
            ? selectedTextColor
            : theme.colors.textPrimary,
        }}
      >
        {label}
      </Text>

      <Feather
        name={
          active
            ? 'check-circle'
            : 'circle'
        }
        size={16}
        color={
          active
            ? accent
            : isDark
              ? '#52665D'
              : '#C6D1CC'
        }
      />

    </Pressable>

  );

  return (
    <View className="mt-[18px]">

      {/* Recurrence label */}

      <Text
        className="mb-[12px] font-inter-medium text-[14px] leading-[20px]"
        style={{
          color: theme.colors.textPrimary,
        }}
      >
        {t('routines:manage.fieldFrequency')}
      </Text>

      {/* Recurrence options */}

      <View
        accessibilityRole="radiogroup"
        className="flex-row flex-wrap justify-between gap-y-[10px]"
      >

        {usePresetRecurrence

          ? FAMILY_RECURRENCE_OPTIONS.map(
              (option) => {

                const active =
                  option.key === 'DAILY'
                    ? frequency === 'DAILY'
                    : frequency === 'WEEKLY' &&
                      recurrencePreset === option.key;

                return renderOption(
                  option.key,
                  t(`routines:editor.presets.${option.key}` as any, { defaultValue: option.label }),
                  PRESET_ICONS[option.key],
                  active,
                  () =>
                    onChangePreset(option.key),
                );

              },
            )

          : (['DAILY', 'WEEKLY'] as const).map(
              (freq) => {

                const active =
                  frequency === freq;

                return renderOption(
                  freq,

                  freq === 'DAILY'
                    ? t('routines:editor.everyDay')
                    : t('routines:editor.specificDays'),

                  freq === 'DAILY'
                    ? 'repeat'
                    : 'calendar',

                  active,

                  () =>
                    onChangeFrequency(freq),
                );

              },
            )}

      </View>

      {/* Weekday selection */}

      {showWeekdayRow && (

        <View className="mt-[18px]">

          {/* Divider */}

          <View
            className="mb-[16px] h-px"
            style={{
              backgroundColor:
                theme.colors.borderSubtle,
            }}
          />

          {/* Day selection heading */}

          <View className="mb-[12px] flex-row flex-wrap items-center justify-between gap-[8px]">

            <Text
              className="font-inter-medium text-[14px] leading-[20px]"
              style={{
                color: theme.colors.textPrimary,
              }}
            >
              {t('routines:editor.repeatOn')}
            </Text>

            <Text
              className="font-inter-medium text-[12px] leading-[18px]"
              style={{
                color:
                  selectedDayCount > 0
                    ? accent
                    : theme.colors.textSecondary,
              }}
            >
              {t('routines:editor.daysSelected', { count: selectedDayCount })}
            </Text>

          </View>

          {/* Responsive weekday buttons */}

          <View className="flex-row flex-wrap gap-[8px]">

            {dayNamesShort.map(
              (dayLabel, index) => {

                const selected =
                  daysOfWeek.includes(index);

                return (

                  <Pressable
                    key={`${DAYS_FULL[index]}_${index}`}
                    onPress={() =>
                      onToggleDay(index)
                    }
                    accessibilityRole="checkbox"
                    accessibilityLabel={
                      dayNamesFull[index]
                    }
                    accessibilityState={{
                      checked: selected,
                    }}
                    className="min-h-[48px] items-center justify-center rounded-[12px] border px-[6px] py-[10px] active:opacity-75"
                    style={{
                      width: compactDays
                        ? '30%'
                        : '22.5%',

                      backgroundColor: selected
                        ? selectedBackground
                        : softBackground,

                      borderColor: selected
                        ? accent
                        : theme.colors.borderSubtle,
                    }}
                  >

                    <Text
                      className="font-inter-medium text-[13px] leading-[19px]"
                      style={{
                        color: selected
                          ? selectedTextColor
                          : theme.colors.textPrimary,
                      }}
                    >
                      {dayLabel}
                    </Text>

                  </Pressable>

                );
              },
            )}

          </View>

          {/* Selection summary */}

          {selectedDayCount > 0 && (

            <View
              className="mt-[12px] flex-row items-center gap-[8px] rounded-[10px] px-[12px] py-[10px]"
              style={{
                backgroundColor:
                  selectedBackground,
              }}
            >

              <Feather
                name="calendar"
                size={15}
                color={accent}
              />

              <Text
                className="flex-1 font-inter-regular text-[12px] leading-[18px]"
                style={{
                  color: selectedTextColor,
                }}
              >
                {selectedDayNames.join(', ')}
              </Text>

            </View>

          )}

          {/* Existing validation feedback */}

          {hasWeekdayError && (

            <View className="mt-[10px] flex-row items-center gap-[7px]">

              <Feather
                name="alert-circle"
                size={15}
                color={theme.colors.error}
              />

              <Text
                accessibilityLiveRegion="polite"
                className="flex-1 font-inter-regular text-[12px] leading-[18px]"
                style={{
                  color: theme.colors.error,
                }}
              >
                {t('routines:editor.selectOneDayError')}
              </Text>

            </View>

          )}

        </View>

      )}

    </View>
  );
};
