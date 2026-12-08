import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';

import { useAuth } from '../../hooks/useAuth';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import { useCaregiver } from '../../hooks/useCaregiver';
import { usePatientTracking } from '../../context/PatientTrackingContext';
import { useTasks } from '../../context/TaskContext';
import { getSocket } from '../../services/socketClient';
import type { PatientStackParams } from '../../types/navigation.types';
import {
  checkLaunchLocationAvailabilityWarning,
  getLocationAvailabilityStatus,
  markLaunchLocationWarningConsumed,
  reconcilePatientLocationTracking,
  sendImmediateLocationPing,
  stopAllPatientLocationTracking,
  updateBackgroundTrackingMode,
  type MissingLocationRequirement,
} from '../../utils/locationTask';
import { formatLocalYYYYMMDD } from '../../utils/dateUtils';
import { useAppTranslation } from '../../i18n';
import { formatLocalizedTime } from '../../i18n/formatting';
import { getIndicSafeTextStyle } from '../../i18n/typography';
import {
  formatTimeDisplay,
  isEarlyOccurrenceCompletion,
  resolveEffectiveOccurrenceStatus,
  selectCurrentRoutineOccurrence,
  taskToOccurrenceView,
} from '../../utils/routineUtils';
import { useTheme } from '../../theme/ThemeContext';
import { fetchUnreadMemoriesStatus } from '../../services/memoryService';

import { HomeHeader } from '../../components/patient/home/HomeHeader';
import { PatientOrientation } from '../../components/patient/home/PatientOrientation';
import {
  CurrentRoutineCard,
  type RoutineOccurrence,
} from '../../components/patient/home/CurrentRoutineCard';
import { TodaySchedule } from '../../components/patient/home/TodaySchedule';
import type { ScheduleItemData } from '../../components/patient/home/ScheduleItem';
import {
  TaskInstructionsModal,
  type TaskInstructionData,
} from '../../components/patient/TaskInstructionsModal';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientHomeScreen'>;

export const PatientHomeScreen: React.FC<Props> = ({ navigation, route }) => {
  const {
    user,
    status,
    isOfflineMode,
    offlineCachedAt,
    refreshUser,
    suppressEarlyRoutineConfirmation,
    setSuppressEarlyRoutineConfirmation,
  } = useAuth();
  const { mode, colors } = useTheme();
  const { t, i18n } = useAppTranslation(['patient', 'routines', 'safety', 'common']);
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { setActivePatientId } = usePatientTracking();
  const { reloadCaregiver } = useCaregiver();
  const {
    tasks,
    loading: tasksLoading,
    pendingSyncCount,
    syncConflicts,
    dismissSyncConflicts,
    loadTasksForPatient,
    updateTaskStatus,
    getErrorForScope,
    getStaleTimestampForScope,
    hasLoadedScope,
  } = useTasks();

  const patientId = status === 'authenticated' && user?.id ? user.id : null;
  const displayName = user?.name || 'Friend';
  const photoUrl = user?.photo_url || (user as any)?.profile_photo_url || null;

  // Independent capability: routine configuration access (distinct from Care Circle membership)
  const { canManageOwnRoutines, locationSharingEnabled } = usePatientCareMode();

  // Screen State
  const [todayStr, setTodayStr] = useState<string>(() => formatLocalYYYYMMDD());
  const [nowClock, setNowClock] = useState<Date>(() => new Date());
  const [selectedOccurrenceId, setSelectedOccurrenceId] = useState<string | null>(null);
  const [hasNewMemories, setHasNewMemories] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [earlyOccurrence, setEarlyOccurrence] = useState<RoutineOccurrence | null>(null);
  const [muteEarly, setMuteEarly] = useState(false);
  const [helpOccurrence, setHelpOccurrence] = useState<TaskInstructionData | null>(null);
  const [locationWarningMissing, setLocationWarningMissing] = useState<MissingLocationRequirement[]>([]);

  const scrollViewRef = useRef<ScrollView | null>(null);
  const submittingIdRef = useRef<string | null>(null);
  const manualRefreshInFlightRef = useRef(false);
  const memoriesSeqRef = useRef(0);
  const activeScopeKey = patientId ? `${patientId}:${todayStr}` : '';

  const syncLocalClockAndDay = useCallback(() => {
    const now = new Date();
    setNowClock(now);
    const localDay = formatLocalYYYYMMDD(now);
    setTodayStr((prev) => (prev === localDay ? prev : localDay));
    return localDay;
  }, []);

  // Backward-compatibility redirect if route params include initialTab
  useEffect(() => {
    const initialTab = (route.params as any)?.initialTab;
    if (initialTab === 'Activity') {
      navigation.navigate('PatientTabs', { screen: 'ActivitiesTab' } as any);
    } else if (initialTab === 'Family') {
      navigation.navigate('PatientTabs', { screen: 'FamilyTab' } as any);
    }
  }, [(route.params as any)?.initialTab, navigation]);

  // Reset UI selection & memory banner immediately when patient or local day changes
  useEffect(() => {
    memoriesSeqRef.current += 1;
    setSelectedOccurrenceId(null);
    setHelpOccurrence(null);
    setEarlyOccurrence(null);
    setMuteEarly(false);
    setSubmittingId(null);
    submittingIdRef.current = null;
    setHasNewMemories(false);
  }, [activeScopeKey]);

  // ─── Independent Fresh/Unread Memory Check ──────────────────────────────────
  const fetchMemoriesAvailability = useCallback(async () => {
    if (!patientId) {
      setHasNewMemories(false);
      return;
    }
    const reqSeq = ++memoriesSeqRef.current;
    try {
      const unread = await fetchUnreadMemoriesStatus(patientId);
      if (reqSeq !== memoriesSeqRef.current) return;
      setHasNewMemories(Boolean(unread.hasUnread));
    } catch {
      // Preserve prior state on transient failure; reset already ran on scope change
    }
  }, [patientId]);

  // ─── Authoritative Routine & Home Refresh ───────────────────────────────────
  const fetchHomeData = useCallback(
    async (isManualRefresh = false, forceRoutines = false) => {
      if (!patientId) return;
      if (isManualRefresh && manualRefreshInFlightRef.current) return;

      const currentDay = syncLocalClockAndDay();
      if (isManualRefresh) {
        manualRefreshInFlightRef.current = true;
        setRefreshing(true);
      }

      try {
        await Promise.all([
          loadTasksForPatient(patientId, isManualRefresh || forceRoutines, currentDay),
          fetchMemoriesAvailability(),
          ...(isManualRefresh ? [refreshUser().catch(() => undefined)] : []),
        ]);
      } finally {
        if (isManualRefresh) {
          manualRefreshInFlightRef.current = false;
          setRefreshing(false);
        }
      }
    },
    [patientId, syncLocalClockAndDay, loadTasksForPatient, fetchMemoriesAvailability, refreshUser],
  );

  // Focus & initial fetch
  useEffect(() => {
    if (patientId && isFocused) {
      void fetchHomeData(false, false);
    }
  }, [patientId, todayStr, isFocused, fetchHomeData]);

  // Foreground resume rollover check + refresh
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && patientId && isFocused) {
        void fetchHomeData(false, false);
      }
    });
    return () => sub.remove();
  }, [patientId, isFocused, fetchHomeData]);

  // Periodic background refresh & midnight date check every 60 seconds
  useEffect(() => {
    if (!patientId || !isFocused) return;
    const interval = setInterval(() => {
      void fetchHomeData(false, false);
    }, 60_000);
    return () => clearInterval(interval);
  }, [patientId, isFocused, fetchHomeData]);

  // ─── Scoped Occurrences & Derived State ─────────────────────────────────────
  const occurrences: RoutineOccurrence[] = useMemo(() => {
    if (!patientId) return [];
    const base = tasks
      .filter((t) => t.patientId === patientId && (!t.scheduledDate || t.scheduledDate === todayStr))
      .map((t) => {
        const view = taskToOccurrenceView(t);
        return {
          ...view,
          instructions_md: view.description ?? null,
        } as RoutineOccurrence;
      })
      .sort((a, b) => (a.scheduled_time || '').localeCompare(b.scheduled_time || ''));
    return base.map((occ) => ({
      ...occ,
      status: resolveEffectiveOccurrenceStatus(occ, nowClock, base),
    }));
  }, [tasks, patientId, todayStr, nowClock]);

  const routineError = patientId ? getErrorForScope(patientId, todayStr) : null;
  const staleAt = patientId ? getStaleTimestampForScope(patientId, todayStr) : null;
  const loadedForToday = patientId ? hasLoadedScope(patientId, todayStr) : false;
  const loading = Boolean(patientId) && tasksLoading && !loadedForToday && occurrences.length === 0;

  // ─── Current Routine Occurrence ─────────────────────────────────────────────
  const currentOccurrence = useMemo(
    () =>
      occurrences.find((o) => o.id === selectedOccurrenceId && o.status !== 'CANCELLED') ??
      selectCurrentRoutineOccurrence(occurrences, nowClock, selectedOccurrenceId),
    [occurrences, nowClock, selectedOccurrenceId],
  );

  // ─── Today Schedule Items ───────────────────────────────────────────────────
  const scheduleItems: ScheduleItemData[] = useMemo(() => {
    return occurrences.map((occ) => {
      const isCurrent = currentOccurrence?.id === occ.id;
      const titleLower = occ.title.toLowerCase();
      const isActivity =
        occ.category === 'EXERCISE' ||
        (occ as any).category === 'ACTIVITY' ||
        titleLower.includes('walk') ||
        titleLower.includes('exercise') ||
        titleLower.includes('stretch') ||
        titleLower.includes('puzzle') ||
        titleLower.includes('game');

      return {
        id: occ.id,
        type: isActivity ? 'ACTIVITY' : 'ROUTINE',
        title: occ.title,
        timeStr: formatTimeDisplay(occ.scheduled_time),
        status: occ.status,
        isActive: isCurrent,
        rawItem: occ,
      };
    });
  }, [occurrences, currentOccurrence]);

  // ─── Routine Sign-Off ("I've done this") + Early Confirmation ───────────────
  const completeRoutine = useCallback(
    async (occurrenceId: string) => {
      if (!patientId || submittingIdRef.current !== null) return;
      submittingIdRef.current = occurrenceId;
      setSubmittingId(occurrenceId);
      try {
        await updateTaskStatus(occurrenceId, 'done', 'Completed by patient');
        // Never pin a newly completed routine as the active Home card; let progression advance.
        setSelectedOccurrenceId((prev) => (prev === occurrenceId ? null : prev));
      } catch (err: any) {
        console.warn('[PatientHomeScreen] Sign-off error:', err);
        Alert.alert(
          'Notice',
          err?.response?.data?.error?.message ||
            err?.message ||
            'Could not complete routine. Please try again.',
        );
      } finally {
        submittingIdRef.current = null;
        setSubmittingId(null);
      }
    },
    [patientId, updateTaskStatus],
  );

  const handleRoutineComplete = useCallback(
    async (occurrenceId: string) => {
      if (!patientId || submittingIdRef.current !== null || earlyOccurrence) return;
      const target = occurrences.find((o) => o.id === occurrenceId);
      const canCompleteTarget =
        target &&
        (['SCHEDULED', 'ONGOING'].includes(target.status) ||
          (target.status === 'OVERDUE' && target.category !== 'MEDICATION'));
      if (!canCompleteTarget) return;
      if (
        isEarlyOccurrenceCompletion(target) &&
        (target.category === 'MEDICATION' || !suppressEarlyRoutineConfirmation)
      ) {
        setMuteEarly(false);
        setEarlyOccurrence(target);
        return;
      }
      await completeRoutine(occurrenceId);
    },
    [patientId, occurrences, earlyOccurrence, suppressEarlyRoutineConfirmation, completeRoutine],
  );

  // ─── View Instructions Action ───────────────────────────────────────────────
  const handleViewInstructions = useCallback((occurrence: RoutineOccurrence) => {
    setHelpOccurrence({
      id: occurrence.id,
      patientId: occurrence.patient_id,
      title: occurrence.title,
      scheduled_time: occurrence.scheduled_time,
      instructions_md: occurrence.instructions_md || occurrence.description,
      instructions: occurrence.instructions ?? null,
      notes: occurrence.notes ?? null,
      description: occurrence.description,
      photo_url: occurrence.photo_url,
    });
  }, []);

  // ─── Schedule Item Selection (explicit inspection, zero accidental sign-off) ─
  const handleScheduleItemPress = useCallback(
    (item: ScheduleItemData) => {
      const occ = item.rawItem as RoutineOccurrence;
      if (!occ || occ.status === 'CANCELLED') return;

      // Selecting another item in Today's schedule focuses it in CurrentRoutineCard
      // so the user can inspect details or explicitly tap "I've done this".
      if (currentOccurrence?.id !== occ.id) {
        setSelectedOccurrenceId(occ.id);
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }

      const hasRichContent = Boolean(
        occ.instructions_md ||
          occ.description ||
          occ.instructions?.length ||
          occ.notes ||
          occ.photo_url,
      );
      if (hasRichContent || item.type === 'ROUTINE') {
        handleViewInstructions(occ);
      } else {
        navigation.navigate('PatientTabs', { screen: 'ActivitiesTab' } as any);
      }
    },
    [currentOccurrence?.id, handleViewInstructions, navigation],
  );

  // ─── Manage Routine Press (Self-Managed Patient) ────────────────────────────
  const handleManagePress = useCallback(() => {
    navigation.navigate('PatientRoutinesScreen' as any, {
      patientId: patientId || undefined,
      patientName: displayName,
    });
  }, [navigation, patientId, displayName]);

  // ─── Authoritative Location Tracking & Availability Warning ─────────────────
  useEffect(() => {
    if (!patientId) {
      setLocationWarningMissing([]);
      void stopAllPatientLocationTracking();
      return;
    }

    setActivePatientId(patientId);
    let active = true;

    const syncLocationLifecycle = async (isAppResume = false) => {
      if (locationSharingEnabled !== true) {
        if (active) setLocationWarningMissing([]);
        await reconcilePatientLocationTracking({
          patientId,
          sharingEnabled: false,
        });
        return;
      }

      const result = await reconcilePatientLocationTracking({
        patientId,
        sharingEnabled: true,
        requestPermissions: false,
        sendImmediate: true,
      });
      if (!active) return;

      if (isAppResume) {
        // Re-check when returning from device settings; auto-clear warning if resolved.
        const currentAvail = await getLocationAvailabilityStatus(true);
        if (!active) return;
        if (currentAvail.missingRequirements.length === 0) {
          setLocationWarningMissing([]);
        }
        return;
      }

      const warnAvail = await checkLaunchLocationAvailabilityWarning(locationSharingEnabled);
      if (active && warnAvail && warnAvail.missingRequirements.length > 0) {
        setLocationWarningMissing(warnAvail.missingRequirements);
      }
    };

    void syncLocationLifecycle(false);

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncLocationLifecycle(true);
      }
    });

    return () => {
      active = false;
      appSub.remove();
    };
  }, [patientId, locationSharingEnabled, setActivePatientId]);

  // WebSocket listeners for safety state & relationship changes (routines sync via TaskContext)
  useEffect(() => {
    const socket = getSocket();
    if (!socket || !patientId) return;

    socket.emit('join:patient', patientId);

    const handleLocationRequest = async () => {
      if (locationSharingEnabled !== true) return;
      await sendImmediateLocationPing(patientId, 'foreground').catch(() => undefined);
    };

    const handleStateChange = (data: any) => {
      if (locationSharingEnabled !== true) return;
      const inEmergency =
        data?.safety_status === 'WANDERING' ||
        data?.safety_status === 'CRITICAL' ||
        data?.safety_status === 'UNSAFE' ||
        data?.sos_active === true;
      void updateBackgroundTrackingMode(patientId, inEmergency);
    };

    const handleRelationshipChange = () => {
      void reloadCaregiver(patientId, true);
    };

    const handleMemoryUpdate = (payload: any) => {
      const targetId = payload?.patientId ?? payload?.patient_id;
      if (targetId && targetId !== patientId) return;
      void fetchMemoriesAvailability();
    };

    socket.on('location:request', handleLocationRequest);
    socket.on('state:change', handleStateChange);
    socket.on('relationship:change', handleRelationshipChange);
    socket.on('memory:created', handleMemoryUpdate);
    socket.on('memory:updated', handleMemoryUpdate);
    socket.on('memory:deleted', handleMemoryUpdate);

    return () => {
      socket.off('location:request', handleLocationRequest);
      socket.off('state:change', handleStateChange);
      socket.off('relationship:change', handleRelationshipChange);
      socket.off('memory:created', handleMemoryUpdate);
      socket.off('memory:updated', handleMemoryUpdate);
      socket.off('memory:deleted', handleMemoryUpdate);
    };
  }, [patientId, locationSharingEnabled, reloadCaregiver, fetchMemoriesAvailability]);

  // ─── Render ─────────────────────────────────────────────────────────────────
  const screenBg = colors.background;
  const isBusy = loading || refreshing;

  return (
    <View
      className="flex-1"
      style={{
        paddingTop: Math.max(insets.top, 12),
        backgroundColor: screenBg,
      }}
    >
      <StatusBar
        barStyle={mode === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={screenBg}
        translucent={false}
      />

      <ScrollView
        ref={scrollViewRef}
        className="flex-1"
        contentContainerStyle={{
          paddingBottom: 28,
          paddingHorizontal: 16,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchHomeData(true)}
            tintColor="#0E7A67"
            colors={['#0E7A67']}
            progressBackgroundColor={mode === 'dark' ? '#1C2422' : '#FFFFFF'}
          />
        }
      >
        <View className="w-full max-w-[640px] self-center">
          {/* 1. Brand Header & SOS */}
          <HomeHeader patientId={patientId} showSettings onSettings={() => navigation.navigate('PatientSettingsScreen')} />

          {/* 2. Patient Orientation (Avatar, Greeting, Date, Memories entry) */}
          <PatientOrientation
            displayName={displayName}
            photoUrl={photoUrl}
            hasNewMemories={hasNewMemories}
            onPressMemories={() => navigation.navigate('PatientMemoriesScreen')}
          />

          {locationWarningMissing.length > 0 && (
            <View
              accessibilityRole="alert"
              className="mb-3 rounded-xl border p-3 gap-2"
              style={{
                borderColor: mode === 'dark' ? '#92400E' : '#F59E0B',
                backgroundColor: mode === 'dark' ? '#3B2506' : '#FEF3C7',
              }}
            >
              <Text
                className="font-inter-semibold text-sm"
                style={[{ color: mode === 'dark' ? '#FDE68A' : '#92400E' }, getIndicSafeTextStyle(14)]}
              >
                {t('safety:permissions.foregroundTitle')}
              </Text>
              <Text
                className="font-inter-regular text-xs"
                style={[{ color: mode === 'dark' ? '#FCD34D' : '#78350F' }, getIndicSafeTextStyle(12, { latinRatio: 1.48 })]}
              >
                {locationWarningMissing.includes('SERVICES_OFF')
                  ? t('safety:permissions.foregroundBody')
                  : locationWarningMissing.includes('FOREGROUND_DENIED')
                    ? t('safety:permissions.foregroundBody')
                    : t('safety:permissions.backgroundBody')}
              </Text>
              <View className="flex-row items-center gap-4">
                <Pressable
                  onPress={() => {
                    markLaunchLocationWarningConsumed();
                    setLocationWarningMissing([]);
                    navigation.navigate('PatientLocationScreen');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t('common:actions.openSettings')}
                  className="min-h-[36px] justify-center"
                >
                  <Text
                    className="font-inter-semibold text-xs"
                    style={[{ color: mode === 'dark' ? '#6EE7B7' : '#0E7A67' }, getIndicSafeTextStyle(12)]}
                  >
                    {t('common:actions.openSettings')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    markLaunchLocationWarningConsumed();
                    setLocationWarningMissing([]);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t('common:actions.dismiss')}
                  className="min-h-[36px] justify-center"
                >
                  <Text
                    className="font-inter-semibold text-xs"
                    style={[{ color: mode === 'dark' ? '#FDE68A' : '#92400E' }, getIndicSafeTextStyle(12)]}
                  >
                    {t('common:actions.dismiss')}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          <Text className="font-inter-semibold text-[20px] mb-3" style={[{ color: colors.textPrimary }, getIndicSafeTextStyle(20, { latinRatio: 1.38 })]}>
            {t('routines:patientCard.upNext')}
          </Text>
          {syncConflicts.length > 0 && (
            <View
              accessibilityRole="alert"
              className="mb-3 rounded-xl border p-3 gap-2"
              style={{
                borderColor: mode === 'dark' ? '#92400E' : '#F59E0B',
                backgroundColor: mode === 'dark' ? '#3B2506' : '#FEF3C7',
              }}
            >
              <Text
                className="font-inter-semibold text-sm"
                style={[{ color: mode === 'dark' ? '#FDE68A' : '#92400E' }, getIndicSafeTextStyle(14)]}
              >
                {t('patient:home.syncConflictsTitle', { count: syncConflicts.length })}
              </Text>
              {syncConflicts.slice(0, 3).map((conflict) => (
                <Text
                  key={conflict.clientOpId}
                  className="font-inter-regular text-xs"
                  style={[{ color: mode === 'dark' ? '#FCD34D' : '#78350F' }, getIndicSafeTextStyle(12, { latinRatio: 1.48 })]}
                >
                  • {conflict.title || t('routines:categories.GENERAL')}: {conflict.reason}
                </Text>
              ))}
              <Pressable
                onPress={dismissSyncConflicts}
                accessibilityRole="button"
                accessibilityLabel={t('common:actions.dismiss')}
                className="self-start min-h-[36px] justify-center px-1"
              >
                <Text
                  className="font-inter-semibold text-xs"
                  style={[{ color: mode === 'dark' ? '#FDE68A' : '#92400E' }, getIndicSafeTextStyle(12)]}
                >
                  {t('common:actions.dismiss')}
                </Text>
              </Pressable>
            </View>
          )}
          {(isOfflineMode || Boolean(routineError && occurrences.length > 0) || staleAt !== null || pendingSyncCount > 0) && (
            <View
              className="mb-3 rounded-xl border p-3 flex-row items-center gap-3"
              style={{ borderColor: colors.borderSubtle, backgroundColor: colors.surface }}
            >
              <Text className="flex-1 font-inter-regular text-sm" style={[{ color: colors.textSecondary }, getIndicSafeTextStyle(14, { latinRatio: 1.45 })]}>
                {isOfflineMode
                  ? `${t('common:account.offlineBanner')}${staleAt || offlineCachedAt ? ` · ${formatLocalizedTime(new Date(staleAt ?? offlineCachedAt!), i18n.language)}` : ''}${pendingSyncCount > 0 ? ` · ${t('common:account.syncPendingBanner')} (${pendingSyncCount})` : ''}`
                  : routineError
                    ? t('patient:home.offlineCachedMsg', { time: formatLocalizedTime(new Date(), i18n.language) })
                    : pendingSyncCount > 0
                      ? t('patient:home.offlinePendingCount', { count: pendingSyncCount })
                      : t('patient:home.offlineCachedMsg', { time: formatLocalizedTime(new Date(staleAt!), i18n.language) })}
              </Text>
              <Pressable
                onPress={() => void fetchHomeData(true)}
                disabled={isBusy}
                accessibilityRole="button"
                accessibilityLabel={t('common:actions.retry')}
                accessibilityState={{ disabled: isBusy, busy: isBusy }}
                className="min-h-[44px] justify-center px-2"
                style={{ opacity: isBusy ? 0.65 : 1 }}
              >
                <Text className="font-inter-semibold text-sm" style={[{ color: mode === 'dark' ? '#6EE7B7' : '#0E7A67' }, getIndicSafeTextStyle(14)]}>
                  {t('common:actions.retry')}
                </Text>
              </Pressable>
            </View>
          )}
          {/* 3. Current Routine Card */}
          <CurrentRoutineCard
            occurrence={currentOccurrence}
            onComplete={handleRoutineComplete}
            onViewInstructions={handleViewInstructions}
            loading={loading}
            error={routineError}
            onRetry={isBusy ? undefined : () => void fetchHomeData(true)}
            isSubmitting={submittingId !== null}
          />

          {/* 4. Today Schedule List */}
          <TodaySchedule
            items={scheduleItems}
            isSelfManaged={canManageOwnRoutines}
            onManagePress={handleManagePress}
            onItemPress={handleScheduleItemPress}
            loading={loading}
            error={routineError}
          />
        </View>
      </ScrollView>

      <Modal visible={!!earlyOccurrence} transparent animationType="fade" onRequestClose={() => setEarlyOccurrence(null)}>
        <View className="flex-1 justify-center px-5" style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}>
          <ScrollView bounces={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
            <View accessibilityViewIsModal className="rounded-[24px] p-5 gap-4 w-full max-w-[440px] self-center" style={{ backgroundColor: colors.surface }}>
              <Text accessibilityRole="header" className="font-inter-semibold text-[24px]" style={[{ color: colors.textPrimary }, getIndicSafeTextStyle(24)]}>{t('routines:patientCard.earlyRoutineTitle')}</Text>
              <Text className="font-inter-regular text-base" style={[{ color: colors.textSecondary }, getIndicSafeTextStyle(16, { latinRatio: 1.48 })]}>
                {t('routines:patientCard.earlyRoutineBody', {
                  title: earlyOccurrence?.title || '',
                  time: formatTimeDisplay(earlyOccurrence?.scheduled_time || ''),
                })}
              </Text>
              {earlyOccurrence?.category !== 'MEDICATION' && !isOfflineMode && (
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: muteEarly }} onPress={() => setMuteEarly((v) => !v)} className="min-h-[48px] flex-row items-center gap-3">
                  <Text className="text-[24px]" style={{ color: mode === 'dark' ? '#6EE7B7' : '#0E7A67' }}>{muteEarly ? '☑' : '☐'}</Text>
                  <Text className="flex-1 font-inter-medium text-[15px]" style={[{ color: colors.textPrimary }, getIndicSafeTextStyle(15)]}>{t('routines:patientCard.earlyConfirmMute')}</Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                className="min-h-[54px] rounded-[14px] items-center justify-center p-3"
                style={{ backgroundColor: '#0E7A67' }}
                onPress={() => {
                  const target = earlyOccurrence;
                  setEarlyOccurrence(null);
                  if (!target || target.patient_id !== patientId || submittingIdRef.current !== null || !occurrences.some((o) => o.id === target.id && ['SCHEDULED', 'ONGOING'].includes(o.status))) return;
                  if (muteEarly && target.category !== 'MEDICATION' && !isOfflineMode) void setSuppressEarlyRoutineConfirmation(true).catch(() => {});
                  void completeRoutine(target.id);
                }}
              >
                <Text className="font-inter-semibold text-base text-white" style={getIndicSafeTextStyle(16)}>{t('routines:patientCard.earlyConfirmYes')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setEarlyOccurrence(null)}
                className="min-h-[48px] items-center justify-center rounded-[14px]"
                style={{ backgroundColor: mode === 'dark' ? '#203E32' : '#E4F3EC' }}
              >
                <Text className="font-inter-semibold text-base" style={[{ color: mode === 'dark' ? '#6EE7B7' : '#0E7A67' }, getIndicSafeTextStyle(16)]}>{t('common:actions.cancel')}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>
      {/* Task Instructions Modal */}
      <TaskInstructionsModal
        visible={helpOccurrence !== null}
        task={helpOccurrence}
        onClose={() => setHelpOccurrence(null)}
      />
    </View>
  );
};
