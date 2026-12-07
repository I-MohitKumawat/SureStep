/**
 * SureStep — src/screens/shared/SharedPatientRoutinesScreen.tsx
 *
 * Unified Patient + Professional Caregiver routine screen using
 * useRoutinePermissions, useRoutineDefinitions, RoutineList, and
 * RoutineOccurrenceCard.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { RoutineList } from '../../components/routines/RoutineList';
import { RoutineOccurrenceCard } from '../../components/routines/RoutineOccurrenceCard';
import { useAuth } from '../../context/AuthContext';
import { useTasks } from '../../context/TaskContext';
import { useRoutineDefinitions } from '../../hooks/useRoutineDefinitions';
import { useRoutinePermissions } from '../../hooks/useRoutinePermissions';
import type { RoutineDefinition } from '../../services/routineService';
import { useTheme } from '../../theme/ThemeContext';
import { resolveEffectiveOccurrenceStatus, taskToOccurrenceView } from '../../utils/routineUtils';
import { confirmEarlyRoutineCompletionIfNeeded } from '../../utils/routineConfirmation';

type ScreenTab = 'daily_flow' | 'care_plan';

type Props = {
  navigation: any;
  route: {
    params?: {
      patientId?: string;
      patientName?: string;
    };
  };
};

export const SharedPatientRoutinesScreen: React.FC<Props> = ({ navigation, route }) => {
  const { user, suppressEarlyRoutineConfirmation, setSuppressEarlyRoutineConfirmation } = useAuth();
  const theme = useTheme();
  const patientId = route.params?.patientId || user?.id || '';
  const patientName = route.params?.patientName || user?.name || 'Patient';

  const perms = useRoutinePermissions(patientId);
  const { tasks: contextTasks, loadTasksForPatient, updateTaskStatus, undoTaskStatus } = useTasks();
  const {
    filteredRoutines,
    loading: templatesLoading,
    refreshing: templatesRefreshing,
    error: templatesError,
    isRefreshError: templatesRefreshError,
    filter,
    setFilter,
    refresh: refreshTemplates,
    retry: retryTemplates,
    toggleActive,
    removeRoutine,
  } = useRoutineDefinitions({
    patientId,
    includeInactive: true,
    canToggleActive: perms.canToggleRoutineActive,
    canDelete: perms.canDeleteRoutine,
  });

  const [activeTab, setActiveTab] = useState<ScreenTab>('daily_flow');
  const [tasksLoading, setTasksLoading] = useState(true);
  const [signingOffId, setSigningOffId] = useState<string | null>(null);

  const patientTasks = useMemo(
    () => contextTasks.filter((t) => t.patientId === patientId),
    [contextTasks, patientId],
  );

  const occurrences = useMemo(() => {
    const now = new Date();
    const mapped = patientTasks
      .map((t) => taskToOccurrenceView(t))
      .sort((a, b) => (a.scheduled_time || '').localeCompare(b.scheduled_time || ''));
    return mapped.map((occ) => ({
      ...occ,
      status: resolveEffectiveOccurrenceStatus(occ, now, mapped),
    }));
  }, [patientTasks]);

  const hasLoadedFlowOnceRef = useRef(false);

  const loadFlow = useCallback(
    async (force = false) => {
      if (!patientId) {
        setTasksLoading(false);
        return;
      }
      if (!hasLoadedFlowOnceRef.current && occurrences.length === 0) {
        setTasksLoading(true);
      }
      try {
        await loadTasksForPatient(patientId, force);
        hasLoadedFlowOnceRef.current = true;
      } catch {
        // TaskContext logs load failures gracefully
      } finally {
        setTasksLoading(false);
      }
    },
    [loadTasksForPatient, patientId, occurrences.length],
  );

  useFocusEffect(
    useCallback(() => {
      void loadFlow(false);
    }, [loadFlow]),
  );

  const handleRefreshFlow = useCallback(async () => {
    await Promise.all([loadFlow(true), refreshTemplates()]);
  }, [loadFlow, refreshTemplates]);

  const handleSignOff = useCallback(
    async (occurrenceId: string) => {
      if (!perms.canSignOffOccurrence) return;
      const target = occurrences.find((o) => o.id === occurrenceId);
      if (!target) return;
      await confirmEarlyRoutineCompletionIfNeeded({
        occurrence: target,
        suppressNonMedicationEarlyConfirmation: suppressEarlyRoutineConfirmation,
        onSuppressFutureNonMedication: () => setSuppressEarlyRoutineConfirmation(true),
        onConfirmComplete: async () => {
          setSigningOffId(occurrenceId);
          try {
            await updateTaskStatus(occurrenceId, 'done');
          } catch (err: any) {
            Alert.alert(
              'Sign-off failed',
              err?.response?.data?.message || err?.message || 'Could not sign off this routine.',
            );
          } finally {
            setSigningOffId(null);
          }
        },
      });
    },
    [
      occurrences,
      perms.canSignOffOccurrence,
      setSuppressEarlyRoutineConfirmation,
      suppressEarlyRoutineConfirmation,
      updateTaskStatus,
    ],
  );

  const performUndo = useCallback(
    async (occurrenceId: string) => {
      if (!perms.canSignOffOccurrence) return;
      setSigningOffId(occurrenceId);
      try {
        await undoTaskStatus(occurrenceId, 'Undone from routine list');
      } catch (err: any) {
        Alert.alert(
          'Undo failed',
          err?.response?.data?.message || err?.message || 'Could not undo routine completion.',
        );
      } finally {
        setSigningOffId(null);
      }
    },
    [perms.canSignOffOccurrence, undoTaskStatus],
  );

  const handleUndo = useCallback(
    (occurrenceId: string) => {
      if (!perms.canSignOffOccurrence) return;
      const target = occurrences.find((o) => o.id === occurrenceId);
      Alert.alert(
        'Undo completion?',
        `Mark "${target?.title || 'this routine'}" as not completed yet?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Undo completion',
            style: 'destructive',
            onPress: () => {
              void performUndo(occurrenceId);
            },
          },
        ],
      );
    },
    [occurrences, perms.canSignOffOccurrence, performUndo],
  );

  const editorScreenName =
    user?.role === 'CAREGIVER'
      ? 'CaregiverRoutineEditorScreen'
      : user?.role === 'FAMILY' ? 'PatientRoutineEditorScreen' : 'PatientSelfRoutineEditorScreen';

  const openCreate = () => {
    if (!perms.canCreateRoutine) return;
    navigation.navigate(editorScreenName, {
      patientId,
      patientName,
      mode: 'create',
    });
  };

  const openEdit = (routine: RoutineDefinition) => {
    if (!perms.canEditRoutine) return;
    navigation.navigate(editorScreenName, {
      patientId,
      patientName,
      mode: 'edit',
      routine,
    });
  };

  const requiredOccurrences = occurrences.filter((o) => o.status !== 'CANCELLED' && !o.is_optional);
  const doneCount = requiredOccurrences.filter((o) => o.status === 'COMPLETED').length;
  const totalCount = requiredOccurrences.length;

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
            {user?.role === 'PATIENT' ? 'My Routines' : `${patientName}'s Routines`}
          </Text>
          <Text
            className="text-[11px]"
            style={{ color: theme.colors.textSecondary }}
          >
            Daily flow & care plan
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

      <View
        className="flex-row mx-4 mt-3 p-1 rounded-xl border"
        style={{
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.borderSubtle,
        }}
      >
        {(
          [
            { key: 'daily_flow', label: "Today's Flow" },
            { key: 'care_plan', label: 'Care Plan' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              className="flex-1 py-2.5 rounded-lg items-center"
              style={{ backgroundColor: active ? '#0E7A67' : 'transparent' }}
            >
              <Text
                className="text-xs font-bold"
                style={{ color: active ? '#FFFFFF' : theme.colors.textSecondary }}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {activeTab === 'daily_flow' ? (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          refreshControl={
            <RefreshControl
              refreshing={tasksLoading && occurrences.length > 0}
              onRefresh={() => void handleRefreshFlow()}
              tintColor="#0E7A67"
            />
          }
        >
          <View
            className="p-4 rounded-2xl border mb-4 flex-row items-center justify-between"
            style={{
              backgroundColor: theme.mode === 'dark' ? '#14332C' : '#E6F5F1',
              borderColor: '#A7DDD0',
            }}
          >
            <View>
              <Text className="text-sm font-bold" style={{ color: '#105C49' }}>
                Today&apos;s Progress
              </Text>
              <Text className="text-xs mt-0.5" style={{ color: '#0E7A67' }}>
                {doneCount} of {totalCount} completed
              </Text>
            </View>
            <View
              className="px-3 py-1.5 rounded-full"
              style={{ backgroundColor: '#0E7A67' }}
            >
              <Text className="text-xs font-bold text-white">
                {totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0}%
              </Text>
            </View>
          </View>

          {tasksLoading && occurrences.length === 0 ? (
            <View className="py-16 items-center">
              <ActivityIndicator size="large" color="#0E7A67" />
            </View>
          ) : occurrences.length === 0 ? (
            <View
              className="p-8 rounded-2xl border items-center"
              style={{
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderSubtle,
              }}
            >
              <Feather name="sun" size={28} color="#0E7A67" />
              <Text
                className="text-base font-bold mt-3"
                style={{ color: theme.colors.textPrimary }}
              >
                All caught up for today
              </Text>
              <Text
                className="text-xs text-center mt-1"
                style={{ color: theme.colors.textSecondary }}
              >
                Scheduled daily occurrences will appear here automatically.
              </Text>
            </View>
          ) : (
            occurrences.map((occ) => (
              <RoutineOccurrenceCard
                key={occ.id}
                occurrence={occ}
                canSignOff={perms.canSignOffOccurrence}
                signingOff={signingOffId === occ.id}
                onSignOff={() => void handleSignOff(occ.id)}
                onUndo={() => void handleUndo(occ.id)}
              />
            ))
          )}
        </ScrollView>
      ) : (
        <RoutineList
          routines={filteredRoutines}
          loading={templatesLoading}
          refreshing={templatesRefreshing}
          error={templatesError}
          isRefreshError={templatesRefreshError}
          filter={filter}
          showFilterTabs
          showEmptyCreate={false}
          canCreate={!perms.permissionsLoading && perms.canCreateRoutine}
          canEdit={perms.canEditRoutine}
          canToggleActive={perms.canToggleRoutineActive}
          canDelete={perms.canDeleteRoutine}
          onChangeFilter={setFilter}
          onRefresh={() => void refreshTemplates()}
          onRetry={() => void retryTemplates()}
          onCreate={openCreate}
          onPressRoutine={perms.canEditRoutine ? openEdit : undefined}
          onEditRoutine={perms.canEditRoutine ? openEdit : undefined}
          onToggleActive={perms.canToggleRoutineActive ? (r) => void toggleActive(r) : undefined}
          onDeleteRoutine={perms.canDeleteRoutine ? removeRoutine : undefined}
          emptyTitle="No routine templates yet"
          emptyDescription="Routine templates define recurring schedules for daily care."
        />
      )}
    </SafeAreaView>
  );
};

export default SharedPatientRoutinesScreen;
