
/**
 * SureStep — RoutineCard.tsx
 *
 * Shared routine definition card for Patient,
 * Family and Caregiver management interfaces.
 *
 * Presentation only. Permission capabilities
 * and mutation callbacks remain externally controlled.
 */

import React from 'react';

import {
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import {
  Feather,
  Ionicons,
} from '@expo/vector-icons';

import type {
  RoutineDefinition,
  RoutineCategory,
} from '../../services/routineService';

import { useTheme } from '../../theme/ThemeContext';

import {
  formatRecurrenceSummary,
  formatTimeDisplay,
  getCategoryVisual,
  getRoutineTimes,
} from '../../utils/routineUtils';
import { useAppTranslation } from '../../i18n';

export interface RoutineCardProps {
  routine: RoutineDefinition;

  canEdit?: boolean;
  canToggleActive?: boolean;
  canDelete?: boolean;

  onPress?: () => void;
  onEdit?: () => void;
  onToggleActive?: () => void;
  onDelete?: () => void;
  onOpenMenu?: () => void;
}

type IoniconName =
  React.ComponentProps<typeof Ionicons>['name'];

type FeatherIconName =
  React.ComponentProps<typeof Feather>['name'];

/* Consistent routine category icons */

const CATEGORY_ICONS: Record<
  RoutineCategory,
  IoniconName
> = {
  MEDICATION: 'medkit-outline',
  MEAL: 'restaurant-outline',
  EXERCISE: 'walk-outline',
  HYGIENE: 'water-outline',
  APPOINTMENT: 'calendar-outline',
  ACTIVITY: 'game-controller-outline',
  CUSTOM: 'pricetag-outline',
};

/* Accessible category colors for dark mode */

const DARK_CATEGORY_COLORS: Record<
  RoutineCategory,
  {
    foreground: string;
    background: string;
  }
> = {
  MEDICATION: {
    foreground: '#6EE7B7',
    background: '#203E32',
  },
  MEAL: {
    foreground: '#FCD34D',
    background: '#382D1C',
  },
  EXERCISE: {
    foreground: '#86EFAC',
    background: '#203A2A',
  },
  HYGIENE: {
    foreground: '#7DD3FC',
    background: '#1D3541',
  },
  APPOINTMENT: {
    foreground: '#C4B5FD',
    background: '#302942',
  },
  ACTIVITY: {
    foreground: '#6EE7B7',
    background: '#203E32',
  },
  CUSTOM: {
    foreground: '#CBD5E1',
    background: '#27303F',
  },
};

export const RoutineCard: React.FC<
  RoutineCardProps
> = ({
  routine,

  canEdit = false,
  canToggleActive = false,
  canDelete = false,

  onPress,
  onEdit,
  onToggleActive,
  onDelete,
  onOpenMenu,
}) => {

  const theme = useTheme();
  const { t } = useAppTranslation(['routines', 'common']);

  const { width, fontScale } =
    useWindowDimensions();

  const isDark = theme.mode === 'dark';

  const stackActions =
    width < 360 || fontScale > 1.3;

  const visual =
    getCategoryVisual(routine.category, routine.category_label);

  const times =
    getRoutineTimes(routine);

  const recurrenceText =
    formatRecurrenceSummary(routine);

  const isPaused =
    routine.is_active === false;

  const accent = isDark
    ? '#6EE7B7'
    : '#0E7A67';

  const softBackground = isDark
    ? '#16201E'
    : '#F5F8F6';

  const pausedColor = isDark
    ? '#FCD34D'
    : '#B45309';

  const dangerColor = isDark
    ? '#FCA5A5'
    : theme.colors.error;

  const darkCategory =
    DARK_CATEGORY_COLORS[routine.category];

  const categoryColor = isDark
    ? darkCategory?.foreground ?? accent
    : visual.accentColor;

  const categoryBackground = isDark
    ? darkCategory?.background ?? '#203E32'
    : visual.softBg;

  const categoryIcon =
    CATEGORY_ICONS[routine.category] ??
    'calendar-outline';

  /*
   * Preserve the existing capability checks.
   * A callback alone does not grant permission.
   */

  const showEdit =
    canEdit && Boolean(onEdit);

  const showToggle =
    canToggleActive &&
    Boolean(onToggleActive);

  const showDelete =
    canDelete && Boolean(onDelete);

  const hasAnyMutationCapability =
    showEdit ||
    showToggle ||
    showDelete;

  const showMenu =
    hasAnyMutationCapability &&
    Boolean(onOpenMenu);

  /*
   * Keep mutation controls separate from
   * the primary card navigation target.
   */

  const actions: {
    key: string;
    label: string;
    icon: FeatherIconName;
    color: string;
    onPress: () => void;
  }[] = [];

  if (showEdit && onEdit) {
    actions.push({
      key: 'edit',
      label: t('common:actions.edit'),
      icon: 'edit-2',
      color: accent,
      onPress: onEdit,
    });
  }

  if (showToggle && onToggleActive) {
    actions.push({
      key: 'toggle',
      label: isPaused
        ? t('routines:list.resume')
        : t('routines:list.pause'),

      icon: isPaused
        ? 'play-circle'
        : 'pause-circle',

      color: theme.colors.textSecondary,
      onPress: onToggleActive,
    });
  }

  if (showDelete && onDelete) {
    actions.push({
      key: 'delete',
      label: t('common:actions.delete'),
      icon: 'trash-2',
      color: dangerColor,
      onPress: onDelete,
    });
  }

  /* Primary routine heading */

  const heading = (

    <View className="flex-row items-start gap-[12px]">

      {/* Category icon */}

      <View
        className="h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[13px]"
        style={{
          backgroundColor:
            categoryBackground,
        }}
      >

        <Ionicons
          name={categoryIcon}
          size={24}
          color={categoryColor}
        />

      </View>

      {/* Routine category and title */}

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
          className="mt-[3px] font-inter-semibold text-[16px] leading-[23px]"
          style={{
            color:
              theme.colors.textPrimary,
          }}
        >
          {routine.title}
        </Text>

      </View>

    </View>

  );

  /* Schedule and recurrence information */

  const scheduleContent = (

    <View
      className="mt-[14px] gap-[9px] rounded-[12px] p-[12px]"
      style={{
        backgroundColor:
          softBackground,
      }}
    >

      {/* Scheduled times */}

      <View className="flex-row items-start gap-[9px]">

        <Feather
          name="clock"
          size={16}
          color={
            theme.colors.textSecondary
          }
          style={{ marginTop: 2 }}
        />

        <View className="flex-1">

          <Text
            className="font-inter-medium text-[14px] leading-[21px]"
            style={{
              color:
                theme.colors.textPrimary,
            }}
          >
            {times.length > 0
              ? times
                  .map((time) =>
                    formatTimeDisplay(time),
                  )
                  .join(', ')
              : 'No scheduled time'}
          </Text>

        </View>

      </View>

      {/* Recurrence */}

      <View className="flex-row items-start gap-[9px]">

        <Feather
          name="repeat"
          size={15}
          color={
            theme.colors.textSecondary
          }
          style={{ marginTop: 2 }}
        />

        <Text
          className="flex-1 font-inter-regular text-[13px] leading-[19px]"
          style={{
            color:
              theme.colors.textSecondary,
          }}
        >
          {recurrenceText}
        </Text>

      </View>

    </View>

  );

  /* Routine status and navigation hint */

  const statusContent = (

    <View className="mt-[14px] flex-row flex-wrap items-center justify-between gap-[8px]">

      <View className="flex-row items-center gap-[6px]">

        <View
          className="h-[7px] w-[7px] rounded-full"
          style={{
            backgroundColor: isPaused
              ? pausedColor
              : accent,
          }}
        />

        <Text
          className="font-inter-medium text-[12px] leading-[18px]"
          style={{
            color: isPaused
              ? pausedColor
              : accent,
          }}
        >
          {isPaused
            ? t('routines:list.statusPaused')
            : t('routines:list.statusActive')}
        </Text>

      </View>

      {/* Only display a navigation hint if actionable */}

      {!!onPress && (

        <View className="flex-row items-center gap-[3px]">

          <Text
            className="font-inter-regular text-[12px] leading-[18px]"
            style={{
              color:
                theme.colors.textSecondary,
            }}
          >
            {t('routines:list.viewRoutine')}
          </Text>

          <Feather
            name="chevron-right"
            size={16}
            color={
              theme.colors.textSecondary
            }
          />

        </View>

      )}

    </View>

  );

  return (
    <View
      className="mb-[12px] rounded-[18px] border"
      style={{
        backgroundColor:
          theme.colors.surface,

        borderColor:
          theme.colors.borderSubtle,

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

      <View className="p-[16px]">

        {/* Heading and independent menu target */}

        <View className="flex-row items-start gap-[4px]">

          {onPress ? (

            <Pressable
              onPress={onPress}
              accessibilityRole="button"
              accessibilityLabel={t('routines:list.openRoutineA11y', { title: routine.title })}
              className="flex-1 min-h-[46px] active:opacity-75"
            >
              {heading}
            </Pressable>

          ) : (

            <View className="flex-1">
              {heading}
            </View>

          )}

          {showMenu && onOpenMenu && (

            <Pressable
              onPress={onOpenMenu}
              accessibilityRole="button"
              accessibilityLabel={t('routines:list.optionsForA11y', { title: routine.title })}
              className="h-[44px] w-[40px] items-center justify-center rounded-[10px] active:opacity-70"
            >

              <Feather
                name="more-vertical"
                size={21}
                color={
                  theme.colors.textSecondary
                }
              />

            </Pressable>

          )}

        </View>

        {/* Schedule and status navigation target */}

        {onPress ? (

          <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={t('routines:list.viewScheduleA11y', { title: routine.title })}
            className="active:opacity-75"
          >

            {scheduleContent}
            {statusContent}

          </Pressable>

        ) : (

          <View>
            {scheduleContent}
            {statusContent}
          </View>

        )}

      </View>

      {/* Inline management actions when no menu is supplied */}

      {!showMenu &&
        hasAnyMutationCapability && (

          <View
            className={
              stackActions
                ? 'gap-[6px] border-t p-[10px]'
                : 'flex-row gap-[6px] border-t p-[10px]'
            }
            style={{
              borderColor:
                theme.colors.borderSubtle,
            }}
          >

            {actions.map((action) => (

              <Pressable
                key={action.key}
                onPress={action.onPress}
                accessibilityRole="button"
                accessibilityLabel={`${action.label} ${routine.title}`}
                className="min-h-[44px] flex-row items-center justify-center gap-[6px] rounded-[10px] px-[8px] py-[10px] active:opacity-70"
                style={{
                  flex: stackActions
                    ? undefined
                    : 1,

                  backgroundColor:
                    action.key === 'edit'
                      ? isDark
                        ? '#203E32'
                        : '#E4F3EC'
                      : action.key === 'delete'
                        ? isDark
                          ? '#332222'
                          : '#FCECEB'
                        : softBackground,
                }}
              >

                <Feather
                  name={action.icon}
                  size={16}
                  color={action.color}
                />

                <Text
                  className="font-inter-medium text-[12px] leading-[18px]"
                  style={{
                    color: action.color,
                  }}
                >
                  {action.label}
                </Text>

              </Pressable>

            ))}

          </View>

        )}

    </View>
  );
};
