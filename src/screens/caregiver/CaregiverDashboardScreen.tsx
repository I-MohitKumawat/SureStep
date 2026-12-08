import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { KeyboardAwareScreenContainer, useKeyboardScrollIntoView } from '../../components/shared/KeyboardAwareContainer';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { useCaregiverDashboard } from '../../hooks/useCaregiverDashboard';
import { useRolePalette } from '../../theme/rolePalette';
import { RAvatar, RButton, RCard, RIcon, RProgress, RRow, RText } from '../../components/ui/RoleUI';
import { AccountPhoto, AppLanguageControl, AppearanceControl, MemberLocationSharingControl, SignOutControl } from '../../components/ui/AccountControls';
import { DashboardBottomBar } from '../../components/caregiver/dashboard/DashboardBottomBar';
import { useAppTranslation } from '../../i18n';
import { formatLocalizedWeekdayDate } from '../../i18n/formatting';
import type { CareCircle } from '../../services/careCircleService';
import type { Patient } from '../../types/caregiverDashboard.types';
import type { CaregiverStackParams } from '../../types/navigation.types';
import { openPhoneDialer } from '../../utils/emergencyUtils';

type Props = NativeStackScreenProps<CaregiverStackParams, 'CaregiverTriageScreen'>;

export const CaregiverDashboardScreen: React.FC<Props> = ({ navigation }) => {
  const { consumePostOnboardingRoute, appLocale } = useAuth();
  const d = useCaregiverDashboard();
  const { unreadCount, checkNotificationPermissions, requestNotificationPermissions } = useNotifications();
  const { t } = useAppTranslation(['caregiver', 'common', 'safety']);
  const p = useRolePalette('CAREGIVER');
  const scrollProps = useKeyboardScrollIntoView();
  const [notifPerm, setNotifPerm] = React.useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      const target = consumePostOnboardingRoute();
      if (target) {
        navigation.navigate(target);
      }
    }, [consumePostOnboardingRoute, navigation]),
  );

  React.useEffect(() => {
    if (Platform.OS === 'web' || d.activeTab !== 'Settings') return;
    let alive = true;
    void checkNotificationPermissions()
      .then((v) => {
        if (alive) setNotifPerm(v);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [d.activeTab, checkNotificationPermissions]);

  const requests = () => navigation.navigate('CareRequestsListScreen', { initialTab: 'ALL' });
  const profile = () => navigation.navigate('CaregiverProfileEditScreen');
  const join = () => navigation.navigate('JoinCareCircleScreen');
  const createCircle = () => navigation.navigate('CreateCareCircleScreen');
  const openCircle = (circle: CareCircle) => {
    if (circle.is_owner || circle.role_in_circle === 'OWNER') {
      navigation.navigate('CareCircleManageScreen', { circleId: circle.id });
    } else {
      navigation.navigate('CaregiverCareCircleScreen', { circleId: circle.id });
    }
  };
  const open = (patient: Patient) =>
    navigation.navigate('CaregiverPatientDetailScreen', { patientId: patient.id, patientName: patient.name });
  const call = async (patient: Patient) => {
    const res = await openPhoneDialer(patient.phone);
    if (!res.ok) {
      Alert.alert(
        res.reason === 'invalid' ? t('common:account.phoneUnavailable') : t('common:actions.call'),
        res.reason === 'invalid'
          ? t('common:account.noPhoneMsg')
          : t('common:account.dialerFailed', { target: res.phone || patient.name }),
      );
    }
  };
  const alertFeed = () => navigation.navigate('CaregiverAlertFeedScreen');

  const patientCard = (patient: Patient) => {
    const incidents = d.activeAlerts.filter((a) => a.patient_id === patient.id && a.status !== 'RESOLVED');
    return (
      <RCard p={p} key={patient.id}>
        <Pressable onPress={() => open(patient)} accessibilityRole="button" className="flex-row items-center gap-3">
          <RAvatar p={p} name={patient.name} uri={patient.photoUrl} />
          <View className="flex-1 gap-1">
            <RText p={p} bold size={18}>{patient.name}</RText>
            <RText p={p} size={13} muted>{patient.city || t('caregiver:dashboard.assignedPatientFallback')}</RText>
          </View>
          <Ionicons name="chevron-forward" size={20} color={p.muted} />
        </Pressable>
        {d.alertsAvailable && incidents.length > 0 ? (
          <RText p={p} bold color={p.danger}>
            {t('caregiver:dashboard.openIncidents', { count: incidents.length })}
          </RText>
        ) : null}
        {patient.tasksAvailable ? (
          <>
            <RText p={p} size={14} bold>{t('caregiver:dashboard.routinesComplete', { done: patient.completedTasks, total: patient.totalTasks })}</RText>
            <RProgress p={p} done={patient.completedTasks} total={patient.totalTasks} />
            {patient.overdueTasks > 0 ? (
              <RText p={p} color={p.dark ? '#FCD34D' : '#92400E'} size={13}>
                {t('caregiver:dashboard.overdueCount', { count: patient.overdueTasks })}
              </RText>
            ) : null}
          </>
        ) : (
          <RText p={p} muted size={13}>{t('caregiver:dashboard.routineStatusUnavailable')}</RText>
        )}
        <View className="flex-row gap-2">
          <View className="flex-1">
            <RButton p={p} secondary icon="call-outline" label={t('common:actions.call')} onPress={() => void call(patient)} />
          </View>
          <View className="flex-1">
            <RButton
              p={p}
              secondary
              icon="location-outline"
              label={t('caregiver:dashboard.locationBtn')}
              onPress={() =>
                navigation.navigate('CaregiverPatientMapScreen', { patientId: patient.id, patientName: patient.name })
              }
            />
          </View>
        </View>
        <RButton
          p={p}
          secondary
          icon="calendar-outline"
          label={t('caregiver:dashboard.viewRoutines')}
          onPress={() =>
            navigation.navigate('CaregiverPatientRoutinesScreen', { patientId: patient.id, patientName: patient.name })
          }
        />
      </RCard>
    );
  };

  const renderCirclesSection = () => {
    if (d.circlesLoading && d.circles.length === 0) return null;
    if (d.circles.length === 0 && d.pendingJoinRequests.length === 0) return null;

    return (
      <RCard p={p}>
        <View className="flex-row items-center justify-between">
          <RText p={p} bold size={17}>{t('caregiver:dashboard.circlesCount', { count: d.circles.length })}</RText>
          <Pressable onPress={createCircle} accessibilityRole="button">
            <RText p={p} bold size={13} color={p.accent}>{t('caregiver:dashboard.newCircle')}</RText>
          </Pressable>
        </View>

        {d.circles.length > 1 ? (
          <View className="gap-2">
            <RText p={p} muted size={12}>{t('caregiver:dashboard.selectCirclePrompt')}</RText>
            <View className="flex-row flex-wrap gap-2">
              {d.circles.map((c) => {
                const selected = d.selectedCircleId === c.id;
                return (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    onPress={() => d.setSelectedCircleId(selected ? null : c.id)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: selected ? p.accent : p.border,
                      backgroundColor: selected ? p.soft : p.bg,
                    }}
                  >
                    <RText p={p} size={13} bold={selected} color={selected ? p.accent : p.ink}>
                      {c.name}
                      {c.is_owner ? t('caregiver:dashboard.ownerTag') : ''}
                    </RText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {d.selectedCircle ? (
          <RRow
            p={p}
            icon={d.selectedCircle.is_owner ? 'shield-checkmark-outline' : 'people-outline'}
            title={d.selectedCircle.name}
            detail={
              d.selectedCircle.is_owner
                ? t('caregiver:dashboard.ownerManageHint')
                : t('caregiver:dashboard.memberViewHint')
            }
            onPress={() => openCircle(d.selectedCircle!)}
          />
        ) : (
          d.circles.map((c) => (
            <RRow
              key={c.id}
              p={p}
              icon={c.is_owner ? 'shield-checkmark-outline' : 'people-outline'}
              title={c.name}
              detail={c.is_owner ? t('caregiver:dashboard.ownerManageShort') : t('caregiver:dashboard.memberInspectShort')}
              onPress={() => openCircle(c)}
            />
          ))
        )}

        {d.pendingJoinRequests.length > 0 ? (
          <RText p={p} size={13} color={p.accent}>
            {t('caregiver:dashboard.pendingRequestsBanner', {
              count: d.pendingJoinRequests.length,
              circles: d.pendingJoinRequests.map((r) => r.circle_name).filter(Boolean).join(', '),
            })}
          </RText>
        ) : null}

        <View className="flex-row gap-2">
          <View className="flex-1">
            <RButton p={p} secondary icon="add-circle-outline" label={t('caregiver:dashboard.createCircle')} onPress={createCircle} />
          </View>
          <View className="flex-1">
            <RButton p={p} secondary icon="enter-outline" label={t('caregiver:dashboard.joinCircle')} onPress={join} />
          </View>
        </View>
      </RCard>
    );
  };

  const renderEmptyPatientsState = () => {
    if (d.loading || d.error || d.patients.length > 0) return null;

    if (d.workspaceState === 'PENDING_JOIN') {
      return (
        <RCard p={p} tint>
          <RIcon p={p} icon="time-outline" size={50} />
          <RText p={p} size={23} bold>{t('caregiver:dashboard.statePendingTitle')}</RText>
          <RText p={p} muted>
            {t('caregiver:dashboard.statePendingBody', {
              circles: d.pendingJoinRequests.map((r) => r.circle_name).filter(Boolean).join(', ') || t('careCircle:manage.title'),
            })}
          </RText>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <RButton p={p} label={t('caregiver:dashboard.createCareCircle')} onPress={createCircle} />
            </View>
            <View className="flex-1">
              <RButton p={p} secondary label={t('caregiver:dashboard.joinAnother')} onPress={join} />
            </View>
          </View>
        </RCard>
      );
    }

    if (d.workspaceState === 'NOTICE_PERIOD') {
      return (
        <RCard p={p} tint>
          <RIcon p={p} icon="hourglass-outline" size={50} />
          <RText p={p} size={23} bold>{t('caregiver:dashboard.stateNoticeTitle')}</RText>
          <RText p={p} muted>
            {t('caregiver:dashboard.stateNoticeBody')}
          </RText>
          {d.selectedCircle ? (
            <RButton p={p} label={t('caregiver:dashboard.openCareCircle')} onPress={() => openCircle(d.selectedCircle!)} />
          ) : null}
        </RCard>
      );
    }

    if (d.workspaceState === 'SUSPENDED') {
      return (
        <RCard p={p} tint>
          <RIcon p={p} icon="pause-circle-outline" size={50} />
          <RText p={p} size={23} bold>{t('caregiver:dashboard.stateSuspendedTitle')}</RText>
          <RText p={p} muted>
            {t('caregiver:dashboard.stateSuspendedBody')}
          </RText>
          {d.selectedCircle ? (
            <RButton p={p} secondary label={t('caregiver:dashboard.viewCareCircle')} onPress={() => openCircle(d.selectedCircle!)} />
          ) : null}
        </RCard>
      );
    }

    if (d.workspaceState === 'TERMINATED') {
      return (
        <RCard p={p} tint>
          <RIcon p={p} icon="close-circle-outline" size={50} />
          <RText p={p} size={23} bold>{t('caregiver:dashboard.stateTerminatedTitle')}</RText>
          <RText p={p} muted>
            {t('caregiver:dashboard.stateTerminatedBody')}
          </RText>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <RButton p={p} label={t('caregiver:dashboard.createCareCircle')} onPress={createCircle} />
            </View>
            <View className="flex-1">
              <RButton p={p} secondary label={t('caregiver:dashboard.joinCareCircle')} onPress={join} />
            </View>
          </View>
        </RCard>
      );
    }

    if (d.workspaceState === 'AWAITING_ASSIGNMENT') {
      const ownsSelectedOrAny = Boolean(d.selectedCircle?.is_owner || d.circles.some((c) => c.is_owner));
      const targetCircle = d.selectedCircle ?? (d.circles.length === 1 ? d.circles[0] : null);
      return (
        <RCard p={p} tint>
          <RIcon p={p} icon="people-outline" size={50} />
          <RText p={p} size={23} bold>{t('caregiver:dashboard.stateAwaitingTitle')}</RText>
          <RText p={p} muted>
            {ownsSelectedOrAny
              ? t('caregiver:dashboard.stateAwaitingOwnerBody')
              : t('caregiver:dashboard.stateAwaitingMemberBody')}
          </RText>
          {targetCircle ? (
            <RButton p={p} label={targetCircle.is_owner ? t('caregiver:dashboard.manageCareCircle') : t('caregiver:dashboard.viewCareCircle')} onPress={() => openCircle(targetCircle)} />
          ) : null}
        </RCard>
      );
    }

    return (
      <RCard p={p} tint>
        <RIcon p={p} icon="briefcase-outline" size={56} />
        <RText p={p} size={25} bold>{t('caregiver:dashboard.stateNoCircleTitle')}</RText>
        <RText p={p} muted>
          {t('caregiver:dashboard.stateNoCircleBody')}
        </RText>
        <View className="gap-2">
          <RButton p={p} label={t('caregiver:dashboard.createCareCircle')} icon="add-circle-outline" onPress={createCircle} />
          <RButton p={p} secondary label={t('caregiver:dashboard.joinCareCircle')} icon="people-outline" onPress={join} />
        </View>
      </RCard>
    );
  };

  const openCount = d.activeAlerts.filter((a) => a.status !== 'RESOLVED').length;
  const summary = (label: string, value: string, action: () => void) => (
    <Pressable
      accessibilityRole="button"
      onPress={action}
      style={{
        flex: 1,
        minWidth: 0,
        padding: 12,
        borderRadius: 16,
        backgroundColor: p.surface,
        borderWidth: 1,
        borderColor: p.border,
        gap: 5,
      }}
    >
      <RText p={p} muted size={12}>{label}</RText>
      <RText p={p} bold size={23}>{value}</RText>
    </Pressable>
  );
  const status = d.loading ? '—' : d.error ? '—' : String(d.patients.length);

  return (
    <ScreenContainer edges={['top', 'left', 'right']} style={{ paddingHorizontal: 0, paddingVertical: 0, backgroundColor: p.bg }}>
      <KeyboardAwareScreenContainer applyBottomSafeArea>
        <View className="flex-row items-center gap-3 px-4 py-3">
          <View className="flex-1">
            <RText p={p} size={24} bold>
              {d.activeTab === 'Home' ? t('common:appName') : d.activeTab === 'Work' ? t('common:tabs.patients') : d.activeTab === 'Alerts' ? t('common:tabs.alerts') : t('common:tabs.profile')}
            </RText>
            {d.activeTab === 'Home' ? <RText p={p} muted size={14}>{t('caregiver:dashboard.workspaceSubtitle')}</RText> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('notifications:history.title')}
            onPress={() => navigation.navigate('NotificationHistoryScreen')}
            className="h-12 w-12 rounded-[14px] items-center justify-center border"
            style={{ backgroundColor: p.surface, borderColor: p.border }}
          >
            <Ionicons name="notifications-outline" size={23} color={p.accent} />
            {unreadCount > 0 ? (
              <View className="absolute top-2 right-2 h-2 w-2 rounded-full" style={{ backgroundColor: p.danger }} />
            ) : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common:tabs.profile')}
            onPress={() => d.setActiveTab('Settings')}
          >
            <View
              className="h-12 w-12 rounded-[14px] items-center justify-center border"
              style={{ backgroundColor: p.surface, borderColor: p.border }}
            >
              <Ionicons name="settings-outline" size={23} color={p.accent} />
            </View>
          </Pressable>
        </View>

        <ScrollView
          ref={scrollProps.scrollRef}
          onScroll={scrollProps.onScroll}
          scrollEventThrottle={scrollProps.scrollEventThrottle}
          key={d.activeTab}
          className="flex-1"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: 24,
            gap: 14,
            width: '100%',
            maxWidth: 760,
            alignSelf: 'center',
          }}
          refreshControl={
            <RefreshControl refreshing={d.refreshing} onRefresh={d.handleRefresh} tintColor={p.accent} colors={[p.primary]} />
          }
        >
          {d.activeTab === 'Home' ? (
            <>
              <RCard p={p} tint>
                <View className="flex-row items-center gap-3">
                  <RAvatar p={p} name={d.caregiverName} uri={d.caregiverPhoto} size={60} />
                  <View className="flex-1 gap-1">
                    <RText p={p} bold size={22}>{t('caregiver:dashboard.hello', { name: d.firstName })}</RText>
                    <RText p={p} muted size={13}>{d.professionalRole}</RText>
                    <RText p={p} size={12} color={p.accent}>{d.visibilityLabel}</RText>
                  </View>
                </View>
                <RText p={p} muted size={13}>
                  {formatLocalizedWeekdayDate(new Date(), appLocale)}
                </RText>
              </RCard>

              <View className="flex-row gap-2">
                {summary(t('caregiver:dashboard.summaryPatients'), status, () => d.setActiveTab('Work'))}
                {summary(t('caregiver:dashboard.summaryRequests'), d.pendingCount === null ? '—' : String(d.pendingCount), requests)}
                {summary(t('caregiver:dashboard.summaryIncidents'), d.alertsAvailable ? String(openCount) : '—', alertFeed)}
              </View>

              {d.loading ? (
                <ActivityIndicator color={p.accent} />
              ) : d.error ? (
                <RCard p={p}>
                  <RText p={p} bold>{t('caregiver:dashboard.careUnavailable')}</RText>
                  <RButton p={p} secondary label={t('common:actions.tryAgain')} onPress={() => void d.refreshAll()} />
                </RCard>
              ) : null}

              {d.alertsAvailable && openCount > 0 ? (
                <RCard p={p} style={{ backgroundColor: p.dangerBg }}>
                  <RRow p={p} icon="alert-circle-outline" title={t('caregiver:dashboard.openIncidents', { count: openCount })} onPress={alertFeed} />
                </RCard>
              ) : null}

              {renderEmptyPatientsState()}
              {renderCirclesSection()}

              {!d.error && d.patients.length > 0 ? (
                <>
                  <RText p={p} size={20} bold>{t('caregiver:dashboard.todaysCare')}</RText>
                  {d.sortedPatients.map(patientCard)}
                </>
              ) : null}

              <RCard p={p}>
                <RRow p={p} icon="person-outline" title={t('caregiver:dashboard.professionalProfile')} detail={d.visibilityLabel} onPress={profile} />
                <RRow p={p} icon="storefront-outline" title={t('caregiver:dashboard.myServices')} onPress={() => navigation.navigate('CaregiverServicesScreen')} />
              </RCard>
            </>
          ) : d.activeTab === 'Work' ? (
            <>
              <RText p={p} size={20} bold>{t('caregiver:dashboard.assignedPatients')}</RText>
              {d.loading ? (
                <ActivityIndicator color={p.accent} />
              ) : d.error ? (
                <RCard p={p}>
                  <RText p={p} bold>{t('caregiver:dashboard.loadPatientsError')}</RText>
                  <RButton p={p} secondary label={t('common:actions.retry')} onPress={() => void d.refreshAll()} />
                </RCard>
              ) : d.patients.length === 0 ? (
                <RCard p={p}>
                  <RText p={p} muted>{t('caregiver:dashboard.noPatientsAssigned')}</RText>
                </RCard>
              ) : (
                <>
                  <TextInput
                    value={d.searchQuery}
                    onChangeText={d.setSearchQuery}
                    accessibilityLabel={t('caregiver:dashboard.searchPatients')}
                    placeholder={t('caregiver:dashboard.searchPatients')}
                    placeholderTextColor={p.muted}
                    className="min-h-[48px] rounded-xl border px-4 font-inter-regular"
                    style={{ backgroundColor: p.surface, borderColor: p.border, color: p.ink }}
                  />
                  {d.filteredPatients.length ? (
                    d.filteredPatients.map(patientCard)
                  ) : (
                    <RText p={p} muted>{t('caregiver:dashboard.noMatchingPatients')}</RText>
                  )}
                </>
              )}
              {renderCirclesSection()}
              <RCard p={p}>
                <RRow p={p} icon="add-circle-outline" title={t('caregiver:dashboard.createCareCircle')} onPress={createCircle} />
                <RRow p={p} icon="people-outline" title={t('caregiver:dashboard.joinCareCircle')} onPress={join} />
                <RRow p={p} icon="mail-outline" title={t('caregiver:dashboard.careRequests')} onPress={requests} />
              </RCard>
            </>
          ) : d.activeTab === 'Alerts' ? (
            <>
              <RCard p={p}>
                <RIcon p={p} icon="shield-outline" size={52} />
                <RText p={p} bold size={22}>
                  {d.loading
                    ? t('caregiver:dashboard.loadingIncidents')
                    : !d.alertsAvailable
                      ? d.patients.length === 0
                        ? t('caregiver:dashboard.noActiveAssignments')
                        : t('caregiver:dashboard.incidentsUnavailable')
                      : t('caregiver:dashboard.openIncidents', { count: openCount })}
                </RText>
                <RText p={p} muted size={13}>
                  {d.patients.length === 0
                    ? t('caregiver:dashboard.alertsEmptyHint')
                    : t('caregiver:dashboard.alertsSafetyNote')}
                </RText>
                <RButton p={p} label={t('caregiver:dashboard.viewIncidentFeed')} onPress={alertFeed} />
              </RCard>
              {d.alertsAvailable
                ? d.activeAlerts
                    .filter((a) => a.status !== 'RESOLVED')
                    .map((a) => (
                      <RCard p={p} key={a.id} style={{ backgroundColor: p.dangerBg }}>
                        <RRow
                          p={p}
                          icon="alert-circle-outline"
                          title={
                            a.alert_type === 'SOS_MANUAL'
                              ? t('safety:alerts.types.SOS')
                              : t(`safety:alerts.types.${String(a.alert_type)}`, {
                                  defaultValue: String(a.alert_type)
                                    .replace(/_/g, ' ')
                                    .toLowerCase()
                                    .replace(/^./, (c) => c.toUpperCase()),
                                })
                          }
                          detail={a.patient_name || d.patients.find((pt) => pt.id === a.patient_id)?.name || t('caregiver:dashboard.assignedPatientFallback')}
                          onPress={alertFeed}
                        />
                      </RCard>
                    ))
                : null}
            </>
          ) : (
            <>
              <AccountPhoto p={p} />
              <RText p={p} bold size={19}>{t('caregiver:dashboard.professionalTools')}</RText>
              <RCard p={p}>
                <RRow p={p} icon="search-outline" title={t('caregiver:dashboard.careOpportunities')} detail={t('caregiver:dashboard.careOpportunitiesDesc')} onPress={() => navigation.navigate('CareOpportunitiesScreen')} />
                <RRow p={p} icon="mail-outline" title={t('caregiver:dashboard.careRequests')} onPress={requests} />
                <RRow p={p} icon="time-outline" title={t('caregiver:dashboard.careActivity')} onPress={() => navigation.navigate('CareActivityScreen')} />
                <RRow p={p} icon="briefcase-outline" title={t('caregiver:dashboard.professionalProfile')} detail={d.visibilityLabel} onPress={profile} />
                <RRow p={p} icon="storefront-outline" title={t('caregiver:dashboard.myServices')} onPress={() => navigation.navigate('CaregiverServicesScreen')} />
                <RRow p={p} icon="calendar-outline" title={t('caregiver:dashboard.availability')} onPress={() => navigation.navigate('CaregiverAvailabilityScreen')} />
                <RRow p={p} icon="add-circle-outline" title={t('caregiver:dashboard.createCareCircle')} onPress={createCircle} />
                <RRow p={p} icon="people-outline" title={t('caregiver:dashboard.joinCareCircle')} onPress={join} />
              </RCard>
              <RText p={p} bold size={19}>{t('caregiver:dashboard.notificationsSection')}</RText>
              <RCard p={p}>
                <RRow
                  p={p}
                  icon="notifications-outline"
                  title={t('caregiver:dashboard.notificationPrefs')}
                  detail={
                    Platform.OS === 'web'
                      ? t('caregiver:dashboard.pushBrowser')
                      : notifPerm === 'granted'
                        ? t('caregiver:dashboard.pushGranted')
                        : notifPerm === 'denied'
                          ? t('caregiver:dashboard.pushDenied')
                          : t('caregiver:dashboard.pushPending')
                  }
                  onPress={() => navigation.navigate('NotificationSettingsScreen')}
                />
                {Platform.OS !== 'web' && notifPerm !== 'granted' ? (
                  <RButton
                    p={p}
                    secondary
                    label={notifPerm === 'denied' ? t('common:actions.openSettings') : t('caregiver:dashboard.enablePush')}
                    onPress={() => {
                      if (notifPerm === 'denied') {
                        void Linking.openSettings();
                      } else {
                        void requestNotificationPermissions().then((ok) => setNotifPerm(ok ? 'granted' : 'denied'));
                      }
                    }}
                  />
                ) : null}
              </RCard>
              <MemberLocationSharingControl p={p} />
              <RText p={p} bold size={19}>{t('caregiver:dashboard.appSettingsSection')}</RText>
              <AppLanguageControl p={p} />
              <AppearanceControl p={p} />
              <SignOutControl p={p} />
            </>
          )}
        </ScrollView>
        <DashboardBottomBar activeTab={d.activeTab} notificationCount={unreadCount} onSelectTab={d.setActiveTab} />
      </KeyboardAwareScreenContainer>
    </ScreenContainer>
  );
};
