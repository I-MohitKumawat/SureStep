
/**
 * SureStep — RoutineDetailsFields.tsx
 *
 * Shared routine name and category fields.
 * Patient, Family and Caregiver.
 */

import React, { useState } from 'react';

import {
  Text,
  TextInput,
  View,
} from 'react-native';

import { Feather } from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeContext';

import type {
  RoutineEditorRole,
} from '../../types/routineForm.types';

import {
  RoutineCategorySelector,
} from './RoutineCategorySelector';
import { useAppTranslation } from '../../i18n';

export interface RoutineDetailsFieldsProps {
  title: string;
  categoryLabel: string;
  customCategoryLabel?: string;
  linkedActivityId?: string | null;
  isOptional?: boolean;
  legacyCategory?: string | null;
  role: RoutineEditorRole;
  showCategoryInput?: boolean;
  onChangeTitle: (value: string) => void;
  onSelectCategory: (label: string) => void;
  onChangeCustomCategoryLabel?: (value: string) => void;
  onSelectLinkedActivity?: (activityId: string) => void;
  onToggleOptional?: (next: boolean) => void;
}

export const RoutineDetailsFields: React.FC<
  RoutineDetailsFieldsProps
> = ({
  title,
  categoryLabel,
  customCategoryLabel,
  linkedActivityId,
  isOptional,
  legacyCategory,
  role,
  showCategoryInput = false,
  onChangeTitle,
  onSelectCategory,
  onChangeCustomCategoryLabel,
  onSelectLinkedActivity,
  onToggleOptional,
}) => {

  const theme = useTheme();
  const { t } = useAppTranslation(['routines']);

  const isDark = theme.mode === 'dark';

  const [focused, setFocused] =
    useState(false);

  const accent = isDark
    ? '#6EE7B7'
    : '#0E7A67';

  const softBackground = isDark
    ? '#16201E'
    : '#F5F8F6';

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

      {/* Section header */}

      <View className="mb-[18px] flex-row items-center gap-[12px]">

        <View
          className="h-[42px] w-[42px] items-center justify-center rounded-[12px]"
          style={{
            backgroundColor: isDark
              ? '#203E32'
              : '#E4F3EC',
          }}
        >

          <Feather
            name="clipboard"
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
          {t('routines:editor.routineDetailsHeading')}
        </Text>

      </View>

      {/* Routine name */}

      <View>

        <Text
          className="mb-[8px] font-inter-medium text-[14px]"
          style={{
            color: theme.colors.textPrimary,
          }}
        >
          {t('routines:editor.routineNameLabel')}

          <Text
            style={{
              color: accent,
            }}
          >
            {' *'}
          </Text>

        </Text>

        <View
          className="min-h-[52px] rounded-[12px] border px-[12px]"
          style={{
            backgroundColor: softBackground,

            borderColor: focused
              ? accent
              : theme.colors.borderSubtle,
          }}
        >

          <TextInput
            value={title}
            onChangeText={onChangeTitle}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={t('routines:editor.routineNamePlaceholder')}
            placeholderTextColor={
              theme.colors.textSecondary
            }
            autoCapitalize="sentences"
            returnKeyType="done"
            accessibilityLabel={t('routines:editor.routineNameLabel')}
            className="min-h-[52px] font-inter-regular text-[15px]"
            style={{
              color: theme.colors.textPrimary,
            }}
          />

        </View>

      </View>

      {/* Section divider */}

      <View
        className="mt-[18px] h-px"
        style={{
          backgroundColor:
            theme.colors.borderSubtle,
        }}
      />

      {/* Shared category selector */}

      <RoutineCategorySelector
        selectedLabel={categoryLabel}
        customCategoryLabel={customCategoryLabel}
        linkedActivityId={linkedActivityId}
        isOptional={isOptional}
        legacyCategory={legacyCategory}
        role={role}
        showCategoryInput={showCategoryInput}
        onSelectCategory={onSelectCategory}
        onChangeCustomCategoryLabel={onChangeCustomCategoryLabel}
        onSelectLinkedActivity={onSelectLinkedActivity}
        onToggleOptional={onToggleOptional}
      />

    </View>
  );
};
