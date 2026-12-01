/**
 * SureStep — src/screens/family/PatientRoutinesScreen.tsx
 *
 * Family care plan screen composed from useRoutinePermissions,
 * useRoutineDefinitions, and the shared RoutineList component.
 */
import React, { useState } from 'react';
import { Modal, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { RoutineList } from '../../components/routines/RoutineList';
import { useRoutineDefinitions } from '../../hooks/useRoutineDefinitions';
import { useRoutinePermissions } from '../../hooks/useRoutinePermissions';
import type { RoutineDefinition } from '../../services/routineService';
import { useTheme } from '../../theme/ThemeContext';
import type { FamilyStackParams } from '../../types/navigation.types';

type ScreenRouteProp = RouteProp<FamilyStackParams, 'PatientRoutinesScreen'>;

export const PatientRoutinesScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<ScreenRouteProp>();
  const theme = useTheme();

  const patientId = route.params?.patientId ?? '';
  const patientName = route.params?.patientName ?? 'Patient';

  const perms = useRoutinePermissions(patientId);
  const {
    routines,
    filteredRoutines,
    loading,
    refreshing,
    error,
    isRefreshError,
    filter,
    setFilter,
    refresh,
    retry,
    toggleActive,
    removeRoutine,
  } = useRoutineDefinitions({
    patientId,
    includeInactive: true,
    canToggleActive: perms.canToggleRoutineActive,
    canDelete: perms.canDeleteRoutine,
  });

  const [activeMenuRoutine, setActiveMenuRoutine] = useState<RoutineDefinition | null>(null);

  const openCreate = () => {
    if (!perms.canCreateRoutine) return;
    navigation.navigate('PatientRoutineEditorScreen', {
      patientId,
      patientName,
      mode: 'create',
    });
  };

  const openEdit = (routine: RoutineDefinition) => {
    if (!perms.canEditRoutine) return;
    navigation.navigate('PatientRoutineEditorScreen', {
      patientId,
      patientName,
      mode: 'edit',
      routine,
    });
  };

  const activeCount = routines.filter((r) => r.is_active !== false).length;

  return (
    <SafeAreaView
      className="flex-1"
      style={{ backgroundColor: theme.colors.background }}
      edges={['top', 'left', 'right']}
    >
      <View
        className="flex-row items-center justify-between px-4 py-3 border-b"
        style={{
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.borderSubtle,
        }}
      >
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          accessibilityLabel="Back"
          className="p-2 rounded-xl"
        >
          <Feather name="arrow-left" size={20} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View className="items-center">
          <Text
            className="text-base font-bold"
            style={{ color: theme.colors.textPrimary }}
          >
            {patientName}&apos;s Routines
          </Text>
          <Text
            className="text-[11px]"
            style={{ color: theme.colors.textSecondary }}
          >
            Care plan templates
          </Text>
        </View>
        {!perms.permissionsLoading && perms.canCreateRoutine ? (
          <TouchableOpacity
            onPress={openCreate}
            accessibilityRole="button"
            className="flex-row items-center px-3 py-1.5 rounded-xl"
            style={{ backgroundColor: '#0E7A67' }}
          >
            <Feather name="plus" size={15} color="#FFFFFF" />
            <Text className="text-xs font-bold text-white ml-1">Add</Text>
          </TouchableOpacity>
        ) : (
          <View className="w-12" />
        )}
      </View>

      <RoutineList
        routines={filteredRoutines}
        loading={loading}
        refreshing={refreshing}
        error={error}
        isRefreshError={isRefreshError}
        filter={filter}
        showFilterTabs
        showEmptyCreate={false}
        canCreate={!perms.permissionsLoading && perms.canCreateRoutine}
        canEdit={perms.canEditRoutine}
        canToggleActive={perms.canToggleRoutineActive}
        canDelete={perms.canDeleteRoutine}
        onChangeFilter={setFilter}
        onRefresh={() => void refresh()}
        onRetry={() => void retry()}
        onCreate={openCreate}
        onPressRoutine={(r) => (perms.canEditRoutine ? openEdit(r) : undefined)}
        onOpenMenu={
          perms.canEditRoutine || perms.canToggleRoutineActive || perms.canDeleteRoutine
            ? (r) => setActiveMenuRoutine(r)
            : undefined
        }
        emptyTitle="No routines scheduled yet"
        emptyDescription={`Create daily medication, meal, or activity routines for ${patientName}.`}
        headerSlot={
          <View
            className="p-4 rounded-2xl border mb-4 flex-row items-center justify-between"
            style={{
              backgroundColor: theme.mode === 'dark' ? '#14332C' : '#E6F5F1',
              borderColor: '#A7DDD0',
            }}
          >
            <View className="flex-1 mr-3">
              <Text className="text-xs font-bold uppercase tracking-wider" style={{ color: '#0E7A67' }}>
                Care Plan Overview
              </Text>
              <Text className="text-base font-bold mt-0.5" style={{ color: '#105C49' }}>
                {activeCount} Active Routine{activeCount === 1 ? '' : 's'}
              </Text>
            </View>
            <View
              className="w-10 h-10 rounded-full items-center justify-center"
              style={{ backgroundColor: '#0E7A67' }}
            >
              <Feather name="check-circle" size={20} color="#FFFFFF" />
            </View>
          </View>
        }
      />

      <Modal
        visible={Boolean(activeMenuRoutine)}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveMenuRoutine(null)}
      >
        <Pressable
          className="flex-1 justify-end bg-black/45"
          onPress={() => setActiveMenuRoutine(null)}
        >
          <Pressable
            className="rounded-t-3xl p-5"
            style={{ backgroundColor: theme.colors.surface }}
            onPress={() => {}}
          >
            <Text
              className="text-base font-bold mb-3"
              style={{ color: theme.colors.textPrimary }}
            >
              {activeMenuRoutine?.title}
            </Text>

            {perms.canEditRoutine ? (
              <TouchableOpacity
                onPress={() => {
                  const target = activeMenuRoutine;
                  setActiveMenuRoutine(null);
                  if (target) openEdit(target);
                }}
                className="flex-row items-center py-3.5 border-b"
                style={{ borderColor: theme.colors.borderSubtle }}
              >
                <Feather name="edit-2" size={18} color="#0E7A67" />
                <Text
                  className="text-sm font-semibold ml-3"
                  style={{ color: theme.colors.textPrimary }}
                >
                  Edit routine
                </Text>
              </TouchableOpacity>
            ) : null}

            {perms.canToggleRoutineActive ? (
              <TouchableOpacity
                onPress={() => {
                  const target = activeMenuRoutine;
                  setActiveMenuRoutine(null);
                  if (target) void toggleActive(target);
                }}
                className="flex-row items-center py-3.5 border-b"
                style={{ borderColor: theme.colors.borderSubtle }}
              >
                <Feather
                  name={activeMenuRoutine?.is_active === false ? 'play-circle' : 'pause-circle'}
                  size={18}
                  color={theme.colors.textSecondary}
                />
                <Text
                  className="text-sm font-semibold ml-3"
                  style={{ color: theme.colors.textPrimary }}
                >
                  {activeMenuRoutine?.is_active === false ? 'Resume routine' : 'Pause routine'}
                </Text>
              </TouchableOpacity>
            ) : null}

            {perms.canDeleteRoutine ? (
              <TouchableOpacity
                onPress={() => {
                  const target = activeMenuRoutine;
                  setActiveMenuRoutine(null);
                  if (target) removeRoutine(target);
                }}
                className="flex-row items-center py-3.5"
              >
                <Feather name="trash-2" size={18} color={theme.colors.error} />
                <Text
                  className="text-sm font-semibold ml-3"
                  style={{ color: theme.colors.error }}
                >
                  Delete routine
                </Text>
              </TouchableOpacity>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

export default PatientRoutinesScreen;
