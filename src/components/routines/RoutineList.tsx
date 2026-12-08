
/**
 * SureStep — RoutineList.tsx
 *
 * Shared routine management list.
 *
 * Supports:
 * - All / Active / Paused filters
 * - Pull-to-refresh
 * - Initial loading
 * - Empty states
 * - Initial and refresh errors
 * - Permission-aware routine actions
 */

import React from 'react';

import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';

import { Feather } from '@expo/vector-icons';

import type {
  RoutineDefinition,
} from '../../services/routineService';

import { useTheme } from '../../theme/ThemeContext';

import type {
  RoutineListFilter,
} from '../../types/routineForm.types';

import { RoutineCard } from './RoutineCard';
import { useAppTranslation } from '../../i18n';

export interface RoutineListProps {
  routines: RoutineDefinition[];

  loading: boolean;
  refreshing?: boolean;

  error?: string | null;
  isRefreshError?: boolean;

  filter?: RoutineListFilter;
  showFilterTabs?: boolean;
  showEmptyCreate?: boolean;

  canCreate?: boolean;
  canEdit?: boolean;
  canToggleActive?: boolean;
  canDelete?: boolean;

  emptyTitle?: string;
  emptyDescription?: string;

  onChangeFilter?: (
    filter: RoutineListFilter
  ) => void;

  onRefresh?: () => void;
  onRetry?: () => void;
  onCreate?: () => void;

  onPressRoutine?: (
    routine: RoutineDefinition
  ) => void;

  onEditRoutine?: (
    routine: RoutineDefinition
  ) => void;

  onToggleActive?: (
    routine: RoutineDefinition
  ) => void;

  onDeleteRoutine?: (
    routine: RoutineDefinition
  ) => void;

  onOpenMenu?: (
    routine: RoutineDefinition
  ) => void;

  headerSlot?: React.ReactNode;
}

const FILTER_OPTIONS: ReadonlyArray<{
  key: RoutineListFilter;
  labelKey: 'filterAll' | 'filterActive' | 'filterPaused';
}> = [
  {
    key: 'ALL',
    labelKey: 'filterAll',
  },
  {
    key: 'ACTIVE',
    labelKey: 'filterActive',
  },
  {
    key: 'PAUSED',
    labelKey: 'filterPaused',
  },
];

export const RoutineList: React.FC<
  RoutineListProps
> = ({
  routines,
  loading,
  refreshing = false,

  error = null,
  isRefreshError = false,

  filter = 'ALL',
  showFilterTabs = true,
  showEmptyCreate = false,

  canCreate = false,
  canEdit = false,
  canToggleActive = false,
  canDelete = false,

  emptyTitle,
  emptyDescription,

  onChangeFilter,
  onRefresh,
  onRetry,
  onCreate,

  onPressRoutine,
  onEditRoutine,
  onToggleActive,
  onDeleteRoutine,
  onOpenMenu,

  headerSlot,
}) => {

  const theme = useTheme();
  const { t } = useAppTranslation(['routines', 'common']);

  const isDark = theme.mode === 'dark';

  const accent = isDark
    ? '#6EE7B7'
    : '#0E7A67';

  const accentBackground = isDark
    ? '#203E32'
    : '#E4F3EC';

  const filterBackground = isDark
    ? '#16201E'
    : '#E8EEEA';

  const warningColor = isDark
    ? '#FCD34D'
    : '#B45309';

  const warningBackground = isDark
    ? '#33291A'
    : '#FFFBEB';

  const warningBorder = isDark
    ? '#634C29'
    : '#FDE68A';

  /*
   * The parent owns filtering and fetching.
   * Do not filter the supplied list again.
   */

  const routineCount = routines.length;

  const isInitialLoading =
    loading && routineCount === 0;

  const hasInitialError =
    !loading &&
    Boolean(error) &&
    routineCount === 0;

  const hasRefreshError =
    isRefreshError &&
    Boolean(error) &&
    routineCount > 0;

  /*
   * Preserve custom empty-state copy.
   * Use filter-specific wording only when
   * the default empty-state copy is supplied.
   */

  const resolvedEmptyTitle =
    emptyTitle
      ? emptyTitle
      : filter === 'ACTIVE'
        ? t('routines:list.emptyActiveTitle')
        : filter === 'PAUSED'
          ? t('routines:list.emptyPausedTitle')
          : t('routines:list.emptyTitle');

  const resolvedEmptyDescription =
    emptyDescription
      ? emptyDescription
      : filter === 'ACTIVE'
        ? t('routines:list.emptyActiveDesc')
        : filter === 'PAUSED'
          ? t('routines:list.emptyPausedDesc')
          : t('routines:list.emptyDescription');

  return (
    <ScrollView
      className="flex-1"
      style={{
        backgroundColor:
          theme.colors.background,
      }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 40,
        flexGrow: 1,
      }}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={accent}
            colors={['#0E7A67']}
            progressBackgroundColor={
              theme.colors.surface
            }
          />
        ) : undefined
      }
    >

      <View className="w-full max-w-[640px] flex-1 self-center">

        {/* Parent-provided header */}

        {headerSlot}

        {/* Routine filters */}

        {showFilterTabs && onChangeFilter && (

          <View
            accessibilityRole="tablist"
            className="mb-[16px] flex-row gap-[4px] rounded-[14px] p-[4px]"
            style={{
              backgroundColor:
                filterBackground,
            }}
          >

            {FILTER_OPTIONS.map((option) => {

              const selected =
                filter === option.key;
              const optLabel = t(`routines:list.${option.labelKey}`);

              return (

                <Pressable
                  key={option.key}
                  onPress={() =>
                    onChangeFilter(option.key)
                  }
                  accessibilityRole="tab"
                  accessibilityLabel={t('routines:list.filterA11y', { label: optLabel })}
                  accessibilityState={{
                    selected,
                  }}
                  className="min-h-[44px] flex-1 items-center justify-center rounded-[11px] px-[6px] py-[10px] active:opacity-75"
                  style={{
                    backgroundColor:
                      selected
                        ? theme.colors.surface
                        : 'transparent',

                    shadowColor: '#244A42',

                    shadowOpacity:
                      selected && !isDark
                        ? 0.06
                        : 0,

                    shadowOffset: {
                      width: 0,
                      height: 1,
                    },

                    shadowRadius: 3,

                    elevation:
                      selected && !isDark
                        ? 1
                        : 0,
                  }}
                >

                  <Text
                    className="text-center font-inter-medium text-[13px] leading-[19px]"
                    style={{
                      color: selected
                        ? accent
                        : theme.colors.textSecondary,
                    }}
                  >
                    {optLabel}
                  </Text>

                </Pressable>

              );
            })}

          </View>

        )}

        {/* Cached data refresh failure */}

        {hasRefreshError && (

          <View
            accessibilityLiveRegion="polite"
            className="mb-[14px] rounded-[14px] border p-[12px]"
            style={{
              backgroundColor:
                warningBackground,

              borderColor:
                warningBorder,
            }}
          >

            <View className="flex-row items-start gap-[10px]">

              <Feather
                name="alert-circle"
                size={19}
                color={warningColor}
                style={{ marginTop: 2 }}
              />

              <View className="flex-1">

                <Text
                  className="font-inter-semibold text-[13px] leading-[19px]"
                  style={{
                    color: warningColor,
                  }}
                >
                  {t('routines:list.refreshErrorTitle')}
                </Text>

                <Text
                  className="mt-[4px] font-inter-regular text-[12px] leading-[18px]"
                  style={{
                    color:
                      theme.colors.textSecondary,
                  }}
                >
                  {error}
                </Text>

                <Text
                  className="mt-[4px] font-inter-regular text-[12px] leading-[18px]"
                  style={{
                    color:
                      theme.colors.textSecondary,
                  }}
                >
                  {t('routines:list.showingExisting')}
                </Text>

              </View>

              {!!onRetry && (

                <Pressable
                  onPress={onRetry}
                  disabled={refreshing}
                  accessibilityRole="button"
                  accessibilityLabel={t('routines:list.retryRefreshA11y')}
                  accessibilityState={{
                    disabled: refreshing,
                    busy: refreshing,
                  }}
                  className="min-h-[44px] min-w-[52px] items-center justify-center rounded-[10px] px-[8px] active:opacity-70"
                  style={{
                    backgroundColor:
                      accentBackground,
                  }}
                >

                  {refreshing ? (

                    <ActivityIndicator
                      size="small"
                      color={accent}
                    />

                  ) : (

                    <Text
                      className="font-inter-medium text-[13px]"
                      style={{
                        color: accent,
                      }}
                    >
                      {t('common:actions.retry')}
                    </Text>

                  )}

                </Pressable>

              )}

            </View>

          </View>

        )}

        {/* Initial loading state */}

        {isInitialLoading ? (

          <View className="min-h-[240px] items-center justify-center px-[20px] py-[40px]">

            <View
              className="h-[64px] w-[64px] items-center justify-center rounded-[20px]"
              style={{
                backgroundColor:
                  accentBackground,
              }}
            >

              <ActivityIndicator
                size="large"
                color={accent}
              />

            </View>

            <Text
              accessibilityLiveRegion="polite"
              className="mt-[14px] text-center font-inter-medium text-[14px] leading-[21px]"
              style={{
                color:
                  theme.colors.textSecondary,
              }}
            >
              {t('routines:list.loadingRoutines')}
            </Text>

          </View>

        ) : hasInitialError ? (

          /* Initial request failure */

          <View
            className="items-center rounded-[20px] border px-[24px] py-[32px]"
            style={{
              backgroundColor:
                theme.colors.surface,

              borderColor:
                theme.colors.borderSubtle,
            }}
          >

            <View
              className="mb-[16px] h-[64px] w-[64px] items-center justify-center rounded-[20px]"
              style={{
                backgroundColor:
                  warningBackground,
              }}
            >

              <Feather
                name="wifi-off"
                size={28}
                color={warningColor}
              />

            </View>

            <Text
              accessibilityLiveRegion="polite"
              className="text-center font-inter-semibold text-[17px] leading-[24px]"
              style={{
                color:
                  theme.colors.textPrimary,
              }}
            >
              {t('routines:list.loadErrorTitle')}
            </Text>

            <Text
              className="mt-[8px] max-w-[280px] text-center font-inter-regular text-[13px] leading-[20px]"
              style={{
                color:
                  theme.colors.textSecondary,
              }}
            >
              {error}
            </Text>

            {!!onRetry && (

              <Pressable
                onPress={onRetry}
                disabled={refreshing}
                accessibilityRole="button"
                accessibilityLabel={t('routines:list.tryLoadAgainA11y')}
                accessibilityState={{
                  disabled: refreshing,
                  busy: refreshing,
                }}
                className="mt-[20px] min-h-[48px] flex-row items-center justify-center gap-[8px] rounded-[12px] px-[24px] py-[12px] active:opacity-75"
                style={{
                  backgroundColor:
                    '#0E7A67',

                  opacity: refreshing
                    ? 0.7
                    : 1,
                }}
              >

                {refreshing ? (

                  <ActivityIndicator
                    size="small"
                    color="#FFFFFF"
                  />

                ) : (

                  <Feather
                    name="refresh-cw"
                    size={17}
                    color="#FFFFFF"
                  />

                )}

                <Text className="font-inter-semibold text-[14px] text-white">

                  {refreshing
                    ? t('routines:list.tryingAgain')
                    : t('common:actions.tryAgain')}

                </Text>

              </Pressable>

            )}

          </View>

        ) : routineCount === 0 ? (

          /* Successfully loaded empty list */

          <View
            className="items-center rounded-[20px] border px-[24px] py-[32px]"
            style={{
              backgroundColor:
                theme.colors.surface,

              borderColor:
                theme.colors.borderSubtle,
            }}
          >

            <View
              className="mb-[16px] h-[68px] w-[68px] items-center justify-center rounded-[22px]"
              style={{
                backgroundColor:
                  accentBackground,
              }}
            >

              <Feather
                name={
                  filter === 'PAUSED'
                    ? 'pause-circle'
                    : 'calendar'
                }
                size={30}
                color={accent}
              />

            </View>

            <Text
              className="text-center font-inter-semibold text-[17px] leading-[24px]"
              style={{
                color:
                  theme.colors.textPrimary,
              }}
            >
              {resolvedEmptyTitle}
            </Text>

            {!!resolvedEmptyDescription && (

              <Text
                className="mt-[8px] max-w-[280px] text-center font-inter-regular text-[13px] leading-[20px]"
                style={{
                  color:
                    theme.colors.textSecondary,
                }}
              >
                {resolvedEmptyDescription}
              </Text>

            )}

            {/* Preserve parent-controlled creation CTA */}

            {showEmptyCreate &&
              canCreate &&
              onCreate && (

                <Pressable
                  onPress={onCreate}
                  accessibilityRole="button"
                  accessibilityLabel={t('routines:list.addRoutineA11y')}
                  className="mt-[20px] min-h-[48px] flex-row items-center justify-center gap-[8px] rounded-[12px] px-[24px] py-[12px] active:opacity-75"
                  style={{
                    backgroundColor:
                      accentBackground,
                  }}
                >

                  <Feather
                    name="plus"
                    size={19}
                    color={accent}
                  />

                  <Text
                    className="font-inter-semibold text-[14px] leading-[20px]"
                    style={{
                      color: accent,
                    }}
                  >
                    {t('routines:manage.addRoutine')}
                  </Text>

                </Pressable>

              )}

          </View>

        ) : (

          /* Routine definitions */

          <View>

            {/* List summary */}

            <View className="mb-[12px] flex-row items-center justify-between px-[2px]">

              <Text
                className="font-inter-medium text-[12px] leading-[18px]"
                style={{
                  color:
                    theme.colors.textSecondary,
                }}
              >

                {t('routines:list.count', { count: routineCount })}

              </Text>

              {!!onRefresh && (

                <Pressable
                  onPress={onRefresh}
                  disabled={refreshing || loading}
                  accessibilityRole="button"
                  accessibilityLabel={t('routines:list.refreshListA11y')}
                  accessibilityState={{
                    disabled:
                      refreshing || loading,

                    busy:
                      refreshing || loading,
                  }}
                  className="h-[44px] w-[44px] items-center justify-center rounded-[10px] active:opacity-70"
                >

                  {refreshing || loading ? (

                    <ActivityIndicator
                      size="small"
                      color={accent}
                    />

                  ) : (

                    <Feather
                      name="refresh-cw"
                      size={17}
                      color={
                        theme.colors.textSecondary
                      }
                    />

                  )}

                </Pressable>

              )}

            </View>

            {/* Shared routine cards */}

            {routines.map((routine) => (

              <RoutineCard
                key={routine.id}
                routine={routine}

                canEdit={canEdit}
                canToggleActive={canToggleActive}
                canDelete={canDelete}

                onPress={
                  onPressRoutine
                    ? () =>
                        onPressRoutine(routine)
                    : undefined
                }

                onEdit={
                  onEditRoutine
                    ? () =>
                        onEditRoutine(routine)
                    : undefined
                }

                onToggleActive={
                  onToggleActive
                    ? () =>
                        onToggleActive(routine)
                    : undefined
                }

                onDelete={
                  onDeleteRoutine
                    ? () =>
                        onDeleteRoutine(routine)
                    : undefined
                }

                onOpenMenu={
                  onOpenMenu
                    ? () =>
                        onOpenMenu(routine)
                    : undefined
                }
              />

            ))}

          </View>

        )}

      </View>

    </ScrollView>
  );
};
