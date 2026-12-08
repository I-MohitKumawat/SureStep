/**
 * SureStep — src/components/caregiver/dashboard/DashboardManageTab.tsx
 *
 * Caregiver patient management tab combining Today's Flow occurrences and
 * Care Plan routine templates using the shared routine components and
 * permission-aware controls.
 */
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { RoutineList } from '../../routines/RoutineList';
import { RoutineOccurrenceCard } from '../../routines/RoutineOccurrenceCard';
import { TaskInstructionsModal, type TaskInstructionData } from '../../patient/TaskInstructionsModal';
import { useRoutinePermissions } from '../../../hooks/useRoutinePermissions';
import {
  deleteRoutineDefinition,
  updateRoutineDefinition,
  type RoutineDefinition,
} from '../../../services/routineService';
import { useTasks } from '../../../context/TaskContext';
import { useAuth } from '../../../hooks/useAuth';
import { useTheme } from '../../../theme/ThemeContext';
import type { RoutineListFilter, RoutinePermissions } from '../../../types/routineForm.types';
import { resolveEffectiveOccurrenceStatus, taskToOccurrenceView } from '../../../utils/routineUtils';
import { confirmEarlyRoutineCompletionIfNeeded } from '../../../utils/routineConfirmation';

type Props = {
  patientName: string;
  patientId: string;
  tasks: any[];
  templates: RoutineDefinition[];
  loading: boolean;
  onRefresh: () => void | Promise<void>;
  permissions?: RoutinePermissions;
};

type TabType = 'daily_flow' | 'care_plan';

export const DashboardManageTab: React.FC<Props> = ({
  patientName,
  patientId,
  tasks,
  templates,
  loading,
  onRefresh,
  permissions: externalPermissions,
}) => {
  const navigation = useNavigation<any>();
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const { suppressEarlyRoutineConfirmation, setSuppressEarlyRoutineConfirmation } = useAuth();
  const { updateTaskStatus, undoTaskStatus } = useTasks();

  const internalPermissions = useRoutinePermissions(externalPermissions ? '' : patientId);
  const perms = externalPermissions ?? internalPermissions;

  const [activeTab, setActiveTab] = useState<TabType>('daily_flow');
  const [filter, setFilter] = useState<RoutineListFilter>('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [signingOffId, setSigningOffId] = useState<string | null>(null);
  const [viewingTemplate, setViewingTemplate] = useState<TaskInstructionData | null>(null);

  const handleOpenTemplateInstructions = (routine: RoutineDefinition) => {
    setViewingTemplate({
      id: routine.id,
      patient_id: routine.patient_id,
      title: routine.title,
      scheduled_time:
        routine.schedule_pattern?.time || routine.schedule_pattern?.times?.[0] || '',
      instructions: routine.instructions ?? null,
      notes: routine.notes ?? null,
      description: routine.description ?? null,
    });
  };

  const filteredTemplates = useMemo(() => {
    if (filter === 'ACTIVE') return templates.filter((t) => t.is_active !== false);
    if (filter === 'PAUSED') return templates.filter((t) => t.is_active === false);
    return templates;
  }, [filter, templates]);

  const occurrences = useMemo(() => {
    const now = new Date();
    const mapped = tasks
      .map((t) => taskToOccurrenceView(t))
      .sort((a, b) => (a.scheduled_time || '').localeCompare(b.scheduled_time || ''));
    return mapped.map((occ) => ({
      ...occ,
      status: resolveEffectiveOccurrenceStatus(occ, now, mapped),
    }));
  }, [tasks]);

  const requiredOccurrences = occurrences.filter((o) => o.status !== 'CANCELLED' && !o.is_optional);
  const completedCount = requiredOccurrences.filter((o) => o.status === 'COMPLETED').length;
  const totalTasks = requiredOccurrences.length;
  const adherenceRate = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleOpenRoutines = () => {
    navigation.navigate('CaregiverPatientRoutinesScreen', {
      patientId,
      patientName,
    });
  };

  const handleAddRoutine = () => {
    if (perms.permissionsLoading || !perms.canCreateRoutine) return;
    navigation.navigate('CaregiverRoutineEditorScreen', {
      patientId,
      patientName,
      mode: 'create',
    });
  };

  const handleEditRoutine = (routine: RoutineDefinition) => {
    if (perms.permissionsLoading || !perms.canEditRoutine) return;
    navigation.navigate('CaregiverRoutineEditorScreen', {
      patientId,
      patientName,
      mode: 'edit',
      routine,
    });
  };

  const handleToggleActive = async (routine: RoutineDefinition) => {
    if (!perms.canToggleRoutineActive) return;
    try {
      await updateRoutineDefinition(patientId, routine.id, {
        isActive: routine.is_active === false,
      });
      await onRefresh();
    } catch (err: any) {
      Alert.alert(
        'Update failed',
        err?.response?.data?.message || err?.message || 'Could not update routine status.',
      );
    }
  };

  const handleDeleteRoutine = (routine: RoutineDefinition) => {
    if (!perms.canDeleteRoutine) return;
    Alert.alert(
      'Delete routine',
      `Remove "${routine.title}" from ${patientName}'s care plan?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteRoutineDefinition(patientId, routine.id);
              await onRefresh();
            } catch (err: any) {
              Alert.alert(
                'Delete failed',
                err?.response?.data?.message || err?.message || 'Could not delete routine.',
              );
            }
          },
        },
      ],
    );
  };

  const handleSignOff = async (occurrenceId: string) => {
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
          await onRefresh();
        } catch (err: any) {
          Alert.alert(
            'Sign-off failed',
            err?.response?.data?.message || err?.message || 'Could not sign off occurrence.',
          );
        } finally {
          setSigningOffId(null);
        }
      },
    });
  };

  const performUndo = async (occurrenceId: string) => {
    if (!perms.canSignOffOccurrence) return;
    setSigningOffId(occurrenceId);
    try {
      await undoTaskStatus(occurrenceId, 'Undone from caregiver dashboard');
      await onRefresh();
    } catch (err: any) {
      Alert.alert(
        t('routines:shared.undoFailedTitle'),
        translateApiError(err, t, 'routines:shared.undoFailedBody'),
      );
    } finally {
      setSigningOffId(null);
    }
  };

  const handleUndo = (occurrenceId: string) => {
    if (!perms.canSignOffOccurrence) return;
    const target = occurrences.find((o) => o.id === occurrenceId);
    Alert.alert(
      t('routines:shared.undoConfirmTitle'),
      t('routines:shared.undoConfirmBody', { title: target?.title || t('routines:shared.thisRoutineFallback') }),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('routines:manage.undoCompletion'),
          style: 'destructive',
          onPress: () => {
            void performUndo(occurrenceId);
          },
        },
      ],
    );
  };

  return (
    <View className="flex-1" style={{ backgroundColor: theme.colors.background }}>
      <View className="px-4 pt-3 pb-2">
        <View className="flex-row items-center justify-between gap-2 mb-3">
          <TouchableOpacity
            onPress={handleOpenRoutines}
            accessibilityRole="button"
            className="flex-row items-center px-3 py-2 rounded-xl border"
            style={{
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderSubtle,
            }}
          >
            <Feather name="list" size={14} color="#0E7A67" />
            <Text className="text-xs font-inter-bold ml-1.5" style={{ color: '#0E7A67' }}>
              {t('caregiver:manageTab.openRoutinesBtn')}
            </Text>
          </TouchableOpacity>

          {!perms.permissionsLoading && perms.canCreateRoutine ? (
            <TouchableOpacity
              onPress={handleAddRoutine}
              accessibilityRole="button"
              className="flex-row items-center px-3.5 py-2 rounded-xl"
              style={{ backgroundColor: '#0E7A67' }}
            >
              <Feather name="plus" size={14} color="#FFFFFF" />
              <Text className="text-xs font-inter-bold text-white ml-1.5">{t('routines:manage.addRoutine')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View
          className="flex-row p-1 rounded-xl border"
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.borderSubtle,
          }}
        >
          <TouchableOpacity
            onPress={() => setActiveTab('daily_flow')}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'daily_flow' }}
            className="flex-1 py-2.5 rounded-lg items-center"
            style={{
              backgroundColor: activeTab === 'daily_flow' ? '#0E7A67' : 'transparent',
            }}
          >
            <Text
              className="text-xs font-inter-bold"
              style={{
                color:
                  activeTab === 'daily_flow' ? '#FFFFFF' : theme.colors.textSecondary,
              }}
            >
              {t('routines:shared.todayFlowTab')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('care_plan')}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'care_plan' }}
            className="flex-1 py-2.5 rounded-lg items-center"
            style={{
              backgroundColor: activeTab === 'care_plan' ? '#0E7A67' : 'transparent',
            }}
          >
            <Text
              className="text-xs font-inter-bold"
              style={{
                color:
                  activeTab === 'care_plan' ? '#FFFFFF' : theme.colors.textSecondary,
              }}
            >
              {t('caregiver:manageTab.carePlanCount', { count: templates.length })}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {loading && occurrences.length === 0 && templates.length === 0 ? (
        <View className="flex-1 items-center justify-center py-14">
          <ActivityIndicator size="large" color="#0E7A67" />
          <Text
            className="text-xs font-inter-medium mt-2"
            style={{ color: theme.colors.textSecondary }}
          >
            {t('caregiver:manageTab.syncingRoutines')}
          </Text>
        </View>
      ) : activeTab === 'care_plan' ? (
        <RoutineList
          routines={filteredTemplates}
          loading={loading}
          refreshing={refreshing}
          filter={filter}
          showFilterTabs
          showEmptyCreate={false}
          canCreate={!perms.permissionsLoading && perms.canCreateRoutine}
          canEdit={!perms.permissionsLoading && perms.canEditRoutine}
          canToggleActive={!perms.permissionsLoading && perms.canToggleRoutineActive}
          canDelete={!perms.permissionsLoading && perms.canDeleteRoutine}
          onChangeFilter={setFilter}
          onRefresh={() => void handleRefresh()}
          onPressRoutine={
            !perms.permissionsLoading && perms.canEditRoutine
              ? handleEditRoutine
              : handleOpenTemplateInstructions
          }
          onEditRoutine={!perms.permissionsLoading && perms.canEditRoutine ? handleEditRoutine : undefined}
          onToggleActive={!perms.permissionsLoading && perms.canToggleRoutineActive ? (r) => void handleToggleActive(r) : undefined}
          onDeleteRoutine={!perms.permissionsLoading && perms.canDeleteRoutine ? handleDeleteRoutine : undefined}
          emptyTitle={t('caregiver:manageTab.emptyTemplatesTitle')}
          emptyDescription={t('caregiver:manageTab.emptyTemplatesDesc', { name: patientName })}
        />
      ) : (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void handleRefresh()}
              tintColor="#0E7A67"
            />
          }
        >
          <View
            className="p-4 rounded-2xl border mb-4 flex-row items-center justify-between"
            style={{
              backgroundColor: isDark ? '#14332C' : '#E6F5F1',
              borderColor: '#A7DDD0',
            }}
          >
            <View className="flex-1 pr-3">
              <Text className="font-inter-bold text-sm" style={{ color: '#105C49' }}>
                {t('caregiver:manageTab.dailyProgressTitle')}
              </Text>
              <Text className="font-inter-regular text-xs mt-0.5" style={{ color: '#0E7A67' }}>
                {t('caregiver:manageTab.completedCountDesc', { done: completedCount, total: totalTasks })}
              </Text>
            </View>
            <View
              className="w-12 h-12 rounded-full items-center justify-center"
              style={{ backgroundColor: '#0E7A67' }}
            >
              <Text className="font-inter-bold text-xs text-white">{adherenceRate}%</Text>
            </View>
          </View>

          {occurrences.length === 0 ? (
            <View
              className="p-7 rounded-2xl border items-center"
              style={{
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderSubtle,
              }}
            >
              <Feather name="calendar" size={26} color="#0E7A67" />
              <Text
                className="font-inter-bold text-base mt-2.5"
                style={{ color: theme.colors.textPrimary }}
              >
                {t('caregiver:manageTab.noRoutinesTodayTitle')}
              </Text>
              <Text
                className="font-inter-regular text-xs text-center mt-1"
                style={{ color: theme.colors.textSecondary }}
              >
                {t('caregiver:manageTab.noRoutinesTodayDesc', { name: patientName })}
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
      )}

      <TaskInstructionsModal
        visible={Boolean(viewingTemplate)}
        task={viewingTemplate}
        onClose={() => setViewingTemplate(null)}
      />
    </View>
  );
};

export default DashboardManageTab;
