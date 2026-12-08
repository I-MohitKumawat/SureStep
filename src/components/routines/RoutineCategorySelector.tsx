
/**
 * SureStep — src/components/routines/RoutineCategorySelector.tsx
 *
 * Shared category selection for Patient, Family and Caregiver.
 */

import React, { useState } from 'react';

import {
  Pressable,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';

import { ROUTINE_CATEGORY_OPTIONS } from '../../constants/routines';

import {
  tryNormalizeRoutineCategory,
  type RoutineCategory,
} from '../../services/routineService';
import { ACTIVITY_TYPE_MAP } from '../../services/activityService';

import { useTheme } from '../../theme/ThemeContext';

import type {
  RoutineEditorRole,
} from '../../types/routineForm.types';
import { useAppTranslation } from '../../i18n';

const ACTIVITY_KEY_BY_ID: Record<string, string> = {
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

export interface RoutineCategorySelectorProps {
  selectedLabel: string;
  customCategoryLabel?: string;
  linkedActivityId?: string | null;
  isOptional?: boolean;
  legacyCategory?: string | null;
  role: RoutineEditorRole;
  showCategoryInput?: boolean;
  onSelectCategory: (label: string) => void;
  onChangeCustomCategoryLabel?: (value: string) => void;
  onSelectLinkedActivity?: (activityId: string) => void;
  onToggleOptional?: (next: boolean) => void;
}

/* Category icons — presentation only */

const CATEGORY_ICONS: Record<
  RoutineCategory,
  React.ComponentProps<typeof Ionicons>['name']
> = {
  MEDICATION: 'medkit-outline',
  MEAL: 'restaurant-outline',
  EXERCISE: 'walk-outline',
  HYGIENE: 'water-outline',
  APPOINTMENT: 'calendar-outline',
  ACTIVITY: 'game-controller-outline',
  CUSTOM: 'pricetag-outline',
};

export const RoutineCategorySelector: React.FC<
  RoutineCategorySelectorProps
> = ({
  selectedLabel,
  customCategoryLabel = '',
  linkedActivityId = null,
  isOptional = false,
  legacyCategory,
  role,
  showCategoryInput: _showCategoryInput = true,
  onSelectCategory,
  onChangeCustomCategoryLabel,
  onSelectLinkedActivity,
  onToggleOptional,
}) => {

  const theme = useTheme();
  const { t } = useAppTranslation(['routines', 'patient']);

  const { width, fontScale } =
    useWindowDimensions();

  const isDark = theme.mode === 'dark';

  const [inputFocused, setInputFocused] =
    useState(false);

  const singleColumn =
    width < 360 || fontScale > 1.3;

  const normalizedSelected =
    tryNormalizeRoutineCategory(selectedLabel);

  const accent = isDark
    ? '#6EE7B7'
    : '#0E7A67';

  const softBackground = isDark
    ? '#16201E'
    : '#F8FAF9';

  const selectedBackground = isDark
    ? '#203E32'
    : '#E4F3EC';

  const iconBackground = isDark
    ? '#263630'
    : '#EDF1EF';

  const selectedIconBackground = isDark
    ? '#305244'
    : '#D0EADF';

  return (
    <View className="mt-[18px]">

      {/* Field label */}

      <Text
        className="mb-[12px] font-inter-medium text-[14px] leading-[20px]"
        style={{
          color: theme.colors.textPrimary,
        }}
      >
        {t('routines:manage.fieldCategory')}
        <Text style={{ color: accent }}>
          {' *'}
        </Text>
      </Text>

      {!!legacyCategory && !normalizedSelected && (
        <Text
          className="mb-[10px] font-inter-regular text-[12px] leading-[18px]"
          style={{
            color: theme.colors.textSecondary,
          }}
        >
          {t('routines:editor.legacyCategoryNote', { category: legacyCategory })}
        </Text>
      )}

      {/* Responsive category cards */}

      <View className="flex-row flex-wrap justify-between gap-y-[10px]">

        {ROUTINE_CATEGORY_OPTIONS.map(
          (option, index) => {

            const fallbackLabel =
              role === 'family' &&
              option.familyLabel
                ? option.familyLabel
                : option.label;
            const displayLabel = t(`routines:card.categories.${option.category}` as any, {
              defaultValue: fallbackLabel,
            });

            const active =
              normalizedSelected ===
              option.category;

            const isLastUnpaired =
              index ===
                ROUTINE_CATEGORY_OPTIONS.length - 1 &&
              ROUTINE_CATEGORY_OPTIONS.length % 2 !== 0;

            const fullWidth =
              singleColumn || isLastUnpaired;

            return (
              <Pressable
                key={option.id}
                onPress={() =>
                  onSelectCategory(option.category)
                }
                accessibilityRole="radio"
                accessibilityLabel={displayLabel}
                accessibilityState={{
                  checked: active,
                  selected: active,
                }}
                className="min-h-[62px] flex-row items-center gap-[8px] rounded-[12px] border px-[10px] py-[10px]"
                style={{
                  width: fullWidth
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

                {/* Category icon */}

                <View
                  className="h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[9px]"
                  style={{
                    backgroundColor: active
                      ? selectedIconBackground
                      : iconBackground,
                  }}
                >

                  <Ionicons
                    name={
                      CATEGORY_ICONS[option.category]
                      ?? 'calendar-outline'
                    }
                    size={19}
                    color={
                      active
                        ? accent
                        : theme.colors.textSecondary
                    }
                  />

                </View>

                {/* Category name */}

                <Text
                  className="flex-1 font-inter-medium text-[12px] leading-[18px]"
                  style={{
                    color: active
                      ? isDark
                        ? '#A7F3D0'
                        : '#0E6650'
                      : theme.colors.textPrimary,
                  }}
                >
                  {displayLabel}
                </Text>

                {/* Selection indicator */}

                <Ionicons
                  name={
                    active
                      ? 'checkmark-circle'
                      : 'ellipse-outline'
                  }
                  size={17}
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
          },
        )}

      </View>

      {/* Custom category label input when CUSTOM selected */}

      {onChangeCustomCategoryLabel && normalizedSelected === 'CUSTOM' && (

        <View className="mt-[14px]">

          <Text
            className="mb-[8px] font-inter-medium text-[13px] leading-[19px]"
            style={{
              color: theme.colors.textSecondary,
            }}
          >
            {t('routines:editor.customCategoryLabel')}
          </Text>

          <View
            className="min-h-[48px] flex-row items-center gap-[10px] rounded-[12px] border px-[12px]"
            style={{
              backgroundColor: softBackground,

              borderColor: inputFocused
                ? accent
                : theme.colors.borderSubtle,
            }}
          >

            <Ionicons
              name="pricetag-outline"
              size={18}
              color={
                inputFocused
                  ? accent
                  : theme.colors.textSecondary
              }
            />

            <TextInput
              value={customCategoryLabel}
              onChangeText={(text) => onChangeCustomCategoryLabel?.(text)}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              placeholder={t('routines:editor.customCategoryPlaceholder')}
              placeholderTextColor={
                theme.colors.textSecondary
              }
              accessibilityLabel={t('routines:editor.customCategoryLabel')}
              autoCapitalize="sentences"
              maxLength={60}
              returnKeyType="done"
              className="min-h-[48px] flex-1 font-inter-regular text-[14px] leading-[20px]"
              style={{
                color: theme.colors.textPrimary,
              }}
            />

          </View>

        </View>

      )}

      {/* Existing activity identifier selector when ACTIVITY selected */}

      {normalizedSelected === 'ACTIVITY' && onSelectLinkedActivity && (
        <View className="mt-[14px]">
          <Text
            className="mb-[8px] font-inter-medium text-[13px] leading-[19px]"
            style={{ color: theme.colors.textSecondary }}
          >
            {t('routines:editor.linkedActivityLabel')}
          </Text>
          <View className="flex-row flex-wrap gap-[8px]">
            {Object.entries(ACTIVITY_TYPE_MAP).map(([actId, meta]) => {
              const chosen = linkedActivityId === actId;
              const actKey = ACTIVITY_KEY_BY_ID[actId];
              return (
                <Pressable
                  key={actId}
                  onPress={() => onSelectLinkedActivity(actId)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: chosen, selected: chosen }}
                  className="min-h-[40px] flex-row items-center gap-[6px] rounded-[10px] border px-[10px] py-[6px]"
                  style={{
                    backgroundColor: chosen ? selectedBackground : softBackground,
                    borderColor: chosen ? accent : theme.colors.borderSubtle,
                  }}
                >
                  <Text
                    className="font-inter-medium text-[12px]"
                    style={{
                      color: chosen
                        ? isDark ? '#A7F3D0' : '#0E6650'
                        : theme.colors.textPrimary,
                    }}
                  >
                    {actKey ? t(actKey as any, { defaultValue: meta.title }) : meta.title}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {/* Optional vs Required toggle (never available for MEDICATION) */}

      {normalizedSelected && normalizedSelected !== 'MEDICATION' && onToggleOptional && (
        <Pressable
          onPress={() => onToggleOptional(!isOptional)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isOptional }}
          className="mt-[14px] min-h-[46px] flex-row items-center gap-[10px] rounded-[12px] border px-[12px] py-[8px]"
          style={{
            backgroundColor: isOptional ? selectedBackground : softBackground,
            borderColor: isOptional ? accent : theme.colors.borderSubtle,
          }}
        >
          <Ionicons
            name={isOptional ? 'checkbox' : 'square-outline'}
            size={20}
            color={isOptional ? accent : theme.colors.textSecondary}
          />
          <View className="flex-1">
            <Text
              className="font-inter-medium text-[13px]"
              style={{ color: theme.colors.textPrimary }}
            >
              {t('routines:editor.optionalRoutineTitle')}
            </Text>
            <Text
              className="font-inter-regular text-[12px]"
              style={{ color: theme.colors.textSecondary }}
            >
              {t('routines:editor.optionalRoutineDesc')}
            </Text>
          </View>
        </Pressable>
      )}

    </View>
  );
};
