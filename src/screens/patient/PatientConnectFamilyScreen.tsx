import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Modal, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../hooks/useAuth';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import {
  leaveCareCircle,
  listCapabilityChangeRequests,
  listMyCareCircles,
  listMyPendingJoinRequests,
  listOwnerCareAgreements,
  lookupCircleInvite,
  redeemCircleInvite,
  respondCapabilityChangeRequest,
  respondOwnerCareAgreement,
  revokeOwnerCareAgreement,
  type PatientOwnerCareAgreement,
  type PendingCircleJoinRequest,
} from '../../services/careCircleService';
import { fetchMyFamily, type FamilyMemberItem } from '../../services/relationshipService';
import { updatePatientCapabilities } from '../../services/userService';
import type { PatientStackParams } from '../../types/navigation.types';
import {
  SettingsPage,
  SettingsCard,
  SettingsHeading,
  SettingsDivider,
  type SettingsIcon,
  SettingsText,
  SettingsAvatar,
  SettingsButton,
  SettingsNotice,
  SettingsChoice,
  RetainedCapabilitiesFields,
  type RetainedCapabilities,
  useSettingsPalette,
} from '../../components/patient/settings/PatientSettingsUI';
import i18n, { useAppTranslation } from '../../i18n';
import { translateApiError } from '../../i18n/errorMap';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientConnectFamilyScreen'>;
type Invite = Awaited<ReturnType<typeof lookupCircleInvite>>;

const INITIAL_JOIN_CAPABILITIES: RetainedCapabilities = {
  manageOwnRoutines: null,
  findCaregivers: null,
};

export const PatientConnectFamilyScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useAppTranslation('patient');
  const p = useSettingsPalette();
  const { user, isOfflineMode, refreshUser } = useAuth();
  const {
    careMode,
    canManageOwnRoutines,
    canFindCaregivers,
    hasActiveCareCircle,
    onboardingSource,
  } = usePatientCareMode();
  const patientId = user?.id || null;

  const [code, setCode] = useState('');
  const [joinOpen, setJoinOpen] = useState(false);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [verifiedCode, setVerifiedCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [approveOwnerAssign, setApproveOwnerAssign] = useState(false);
  const [joinCaps, setJoinCaps] = useState<RetainedCapabilities>(INITIAL_JOIN_CAPABILITIES);

  const [family, setFamily] = useState<FamilyMemberItem[]>([]);
  const [circleId, setCircleId] = useState<string | null>(null);
  const [circleName, setCircleName] = useState<string | null>(null);
  const [pendingReq, setPendingReq] = useState<PendingCircleJoinRequest | null>(null);
  const [agreements, setAgreements] = useState<PatientOwnerCareAgreement[]>([]);
  const [capRequests, setCapRequests] = useState<any[]>([]);
  const [agreementMemoryOpt, setAgreementMemoryOpt] = useState<Record<string, boolean>>({});
  const [decisionBusyId, setDecisionBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editingCaps, setEditingCaps] = useState(false);
  const [draftCaps, setDraftCaps] = useState<RetainedCapabilities>(INITIAL_JOIN_CAPABILITIES);
  const [initialCaps, setInitialCaps] = useState<RetainedCapabilities>(INITIAL_JOIN_CAPABILITIES);
  const capsLock = useRef(false);
  const [savingCaps, setSavingCaps] = useState(false);
  const [capsError, setCapsError] = useState<string | null>(null);

  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  const requestRef = useRef(false);
  const validationSeq = useRef(0);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setLoadError(null);
    if (!patientId) {
      setFamily([]);
      setCircleId(null);
      setCircleName(null);
      setPendingReq(null);
      setAgreements([]);
      setCapRequests([]);
      setLoading(false);
      return;
    }

    if (isOfflineMode) {
      setLoadError(i18n.t('patient:connectFamily.offlineLoadError'));
      setLoading(false);
      return;
    }

    try {
      const [members, circles, pendingList] = await Promise.all([
        fetchMyFamily({ throwOnError: true }),
        listMyCareCircles({ throwOnError: true }),
        listMyPendingJoinRequests(),
      ]);
      if (seq !== loadSeq.current) return;

      const activeCircle = circles[0]?.id ? circles[0] : null;
      const [agList, capList] = activeCircle?.id
        ? await Promise.all([
            listOwnerCareAgreements(activeCircle.id, patientId).catch(() => []),
            listCapabilityChangeRequests(activeCircle.id, patientId).catch(() => []),
          ])
        : [[], []];
      if (seq !== loadSeq.current) return;

      setFamily(members);
      setCircleId(activeCircle?.id ?? null);
      setCircleName(activeCircle ? activeCircle.name || i18n.t('patient:connectFamily.circleFallback') : null);
      setPendingReq(activeCircle ? null : (pendingList[0] ?? null));
      setAgreements(agList);
      setCapRequests(capList);
      await refreshUser();
    } catch {
      if (seq === loadSeq.current) {
        setLoadError(i18n.t('patient:connectFamily.loadError'));
      }
    } finally {
      if (seq === loadSeq.current) {
        setLoading(false);
      }
    }
  }, [patientId, isOfflineMode, refreshUser]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        loadSeq.current++;
        validationSeq.current++;
        setChecking(false);
      };
    }, [load]),
  );

  const verify = async () => {
    if (isOfflineMode) {
      setError(t('connectFamily.offlineJoinError'));
      return;
    }
    if (!/^\d{6}$/.test(code) || checking || submitting) return;
    const seq = ++validationSeq.current;
    setChecking(true);
    setError(null);
    setInvite(null);
    setAck(false);
    setApproveOwnerAssign(false);
    setJoinCaps(INITIAL_JOIN_CAPABILITIES);
    try {
      const result = await lookupCircleInvite(code);
      if (!result.id || !result.circleId) throw new Error('Invalid invitation');
      if (seq === validationSeq.current) {
        setInvite(result);
        setVerifiedCode(code);
        Keyboard.dismiss();
        setJoinOpen(true);
      }
    } catch (e: any) {
      if (seq === validationSeq.current) {
        setError(translateApiError(e, t, 'patient:connectFamily.verifyErrorFallback'));
      }
    } finally {
      if (seq === validationSeq.current) setChecking(false);
    }
  };

  const canSubmitJoin =
    !isOfflineMode &&
    !pendingReq &&
    !hasActiveCareCircle &&
    Boolean(invite) &&
    ack &&
    verifiedCode === code &&
    joinCaps.manageOwnRoutines !== null &&
    joinCaps.findCaregivers !== null &&
    !loading &&
    !loadError &&
    !circleId &&
    family.length === 0;

  const join = async () => {
    if (isOfflineMode) {
      setError(t('connectFamily.offlineJoinError'));
      return;
    }
    if (!canSubmitJoin || requestRef.current || !patientId) return;
    requestRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const createdReq = await redeemCircleInvite(verifiedCode, {
        manageOwnRoutines: Boolean(joinCaps.manageOwnRoutines),
        findCaregivers: Boolean(joinCaps.findCaregivers),
        ...(invite?.ownerRole === 'CAREGIVER' ? { approveOwnerCareAssignment: approveOwnerAssign } : {}),
      });
      setPendingReq({
        id: createdReq?.id || 'pending',
        circle_id: invite!.circleId,
        circle_name: invite!.circleName || t('connectFamily.circleFallback'),
        owner_name: invite!.ownerName || '',
        status: 'PENDING',
        requested_manage_own_routines: Boolean(joinCaps.manageOwnRoutines),
        requested_find_caregivers: Boolean(joinCaps.findCaregivers),
        created_at: createdReq?.created_at || new Date().toISOString(),
      });
      setJoinOpen(false);
      setInvite(null);
      setVerifiedCode('');
      setCode('');
    } catch (e: any) {
      const err = e?.response?.data?.error;
      setError(
        err?.code === 'ALREADY_REQUESTED' || err?.code === 'PENDING_REQUEST_EXISTS'
          ? t('connectFamily.alreadyPendingError')
          : translateApiError(e, t, 'patient:connectFamily.joinErrorFallback'),
      );
    } finally {
      requestRef.current = false;
      setSubmitting(false);
    }
  };

  const openEditCapabilities = () => {
    setCapsError(null);
    const current = { manageOwnRoutines: canManageOwnRoutines, findCaregivers: canFindCaregivers };
    setDraftCaps(current);
    setInitialCaps(current);
    setEditingCaps(true);
  };

  const capsChanged = draftCaps.manageOwnRoutines !== initialCaps.manageOwnRoutines ||
    draftCaps.findCaregivers !== initialCaps.findCaregivers;
  const closePreferences = () => {
    if (capsLock.current) return;
    const close = () => { setEditingCaps(false); setCapsError(null); };
    if (!capsChanged) { close(); return; }
    Alert.alert(t('common:dates.discardTitle'), t('connectFamily.discardPrefsBody'), [
      { text: t('common:dates.keepEditing'), style: 'cancel' },
      { text: t('common:dates.discard'), style: 'destructive', onPress: close },
    ]);
  };

  const saveCapabilities = async () => {
    if (isOfflineMode) {
      setCapsError(t('connectFamily.offlinePrefsError'));
      return;
    }
    if (
      capsLock.current ||
      !capsChanged ||
      onboardingSource === 'FAMILY' ||
      careMode === 'ASSISTED' ||
      joined ||
      careMode === null ||
      draftCaps.manageOwnRoutines === null ||
      draftCaps.findCaregivers === null
    ) {
      return;
    }
    capsLock.current = true;
    setSavingCaps(true);
    setCapsError(null);
    try {
      await updatePatientCapabilities({
        can_manage_own_routines: draftCaps.manageOwnRoutines,
        can_find_caregivers: draftCaps.findCaregivers,
      });
      await refreshUser();
      setEditingCaps(false);
    } catch (e: any) {
      setCapsError(translateApiError(e, t, 'patient:connectFamily.savePrefsError'));
    } finally {
      capsLock.current = false;
      setSavingCaps(false);
    }
  };

  const confirmLeaveCircle = async () => {
    if (isOfflineMode) {
      setLeaveError(t('connectFamily.offlineLeaveError'));
      return;
    }
    if (!circleId || leaving) return;
    setLeaving(true);
    setLeaveError(null);
    try {
      await leaveCareCircle(circleId);
      setLeaveConfirmOpen(false);
      await load();
    } catch (e: any) {
      setLeaveError(translateApiError(e, t, 'patient:connectFamily.leaveErrorFallback'));
    } finally {
      setLeaving(false);
    }
  };

  const joined = Boolean(circleId || circleName || family.length > 0 || hasActiveCareCircle);
  const canSelfUpdateCapabilities =
    !isOfflineMode && onboardingSource !== 'FAMILY' && careMode !== 'ASSISTED' && !joined;
  const infoRow = (icon: SettingsIcon, label: string, value: string) => (
    <View className="flex-row items-center gap-3 py-1">
      <View className="w-[46px] h-[46px] rounded-[14px] items-center justify-center" style={{ backgroundColor: p.tint }}>
        <Ionicons name={icon} size={23} color={p.accent} />
      </View>
      <View className="flex-1 gap-1">
        <Text className="font-inter-medium text-[13px]" style={{color:p.muted}}>{label}</Text>
        <Text className="font-inter-semibold text-[16px] leading-[23px]" style={{color:p.text}}>{value}</Text>
      </View>
    </View>
  );

  return (
    <>
      <SettingsPage
        title={t('connectFamily.title')}
        subtitle={t('connectFamily.subtitle')}
        patientId={patientId}
        onBack={() => {
          if (!submitting && !savingCaps && !leaving) navigation.goBack();
        }}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void load()}
            tintColor={p.accent}
            colors={[p.accent]}
          />
        }
      >
        <SettingsCard>
          <View className="flex-row items-center gap-3">
            <View className="w-[58px] h-[58px] rounded-[18px] items-center justify-center" style={{backgroundColor:p.tint}}>
              <Ionicons name="people-outline" size={29} color={p.accent}/>
            </View>
            <View className="flex-1 gap-1">
              <SettingsHeading>
                {loading || loadError
                  ? t('connectFamily.connectionsHeading')
                  : joined
                    ? circleName || t('connectFamily.yourCircleHeading')
                    : pendingReq
                      ? t('connectFamily.requestSentHeading')
                      : t('connectFamily.independentCareHeading')}
              </SettingsHeading>
              <SettingsText muted>
                {loading
                  ? t('connectFamily.checkingConnection')
                  : loadError
                    ? t('connectFamily.statusUnavailable')
                    : joined
                      ? t('connectFamily.connectedStatus')
                      : pendingReq
                        ? t('connectFamily.waitingApprovalStatus')
                        : t('connectFamily.notConnectedStatus')}
              </SettingsText>
            </View>
          </View>
          {loading ? (
            <ActivityIndicator color={p.accent} />
          ) : loadError ? (
            <>
              <SettingsNotice error message={loadError} />
              <SettingsButton secondary label={t('common:actions.tryAgain')} onPress={() => void load()} />
            </>
          ) : joined ? (
            <>
              <SettingsDivider />
              {family.length === 0 ? (
                <SettingsText muted>
                  {t('connectFamily.noOtherMembers', {
                    circleName: circleName || t('connectFamily.aCareCircle'),
                  })}
                </SettingsText>
              ) : (
                family.map((f) => (
                  <View key={f.id} className="flex-row items-center gap-3">
                    <SettingsAvatar name={f.name} uri={f.photo_url} />
                    <View className="flex-1">
                      <SettingsText>{f.name}</SettingsText>
                      <SettingsText muted>
                        {f.relationship_type?.replace(/_/g, ' ') || t('connectFamily.familyFallback')}
                      </SettingsText>
                    </View>
                  </View>
                ))
              )}
              <SettingsButton
                secondary
                label={t('connectFamily.viewMyPeople')}
                onPress={() => navigation.navigate('PatientTabs', { screen: 'FamilyTab' })}
              />

            </>
          ) : (
            <SettingsText muted>
              {t('connectFamily.connectReadyHint')}
            </SettingsText>
          )}
        </SettingsCard>

        <SettingsCard>
          <SettingsHeading>{t('connectFamily.independenceHeading')}</SettingsHeading>
          {careMode === null ? (
            <SettingsText muted>{t('connectFamily.careStatusUnavailable')}</SettingsText>
          ) : (
            <>
              {infoRow('calendar-outline', t('connectFamily.myRoutinesLabel'), canManageOwnRoutines ? t('connectFamily.iManageRoutines') : t('connectFamily.managedByNetwork'))}
              <SettingsDivider />
              {infoRow('search-outline', t('connectFamily.findingCaregiversLabel'), canFindCaregivers ? t('connectFamily.iCanFindCaregivers') : t('connectFamily.managedByNetwork'))}
              <SettingsText muted>{t('connectFamily.stillCompleteHint')}</SettingsText>
              {canSelfUpdateCapabilities ? (
                <SettingsButton secondary icon="options-outline" label={t('connectFamily.changePreferences')} onPress={openEditCapabilities} />
              ) : joined || careMode === 'ASSISTED' || onboardingSource === 'FAMILY' ? (
                <SettingsNotice message={t('connectFamily.activeCirclePrefsNotice')} />
              ) : null}
            </>
          )}
        </SettingsCard>

        {!loading &&
          !loadError &&
          !joined &&
          (pendingReq ? (
            <SettingsCard>
              <View className="flex-row items-center gap-2"><Ionicons name="time-outline" size={24} color={p.accent}/><SettingsHeading>{t('connectFamily.waitingApprovalStatus')}</SettingsHeading></View>
              <SettingsText>
                {t('connectFamily.pendingWaitPrefix', {
                  circleName: pendingReq.circle_name,
                  organizer: pendingReq.owner_name
                    ? t('connectFamily.organizerSuffix', { name: pendingReq.owner_name })
                    : '',
                })}
              </SettingsText>
              {pendingReq.requested_manage_own_routines !== null &&
                pendingReq.requested_find_caregivers !== null && (
                  <SettingsNotice
                    message={t('connectFamily.requestedChoices', {
                      routines: pendingReq.requested_manage_own_routines
                        ? t('connectFamily.choiceManageOwn')
                        : t('connectFamily.choiceCircleManage'),
                      caregivers: pendingReq.requested_find_caregivers
                        ? t('connectFamily.choiceFindSelf')
                        : t('connectFamily.choiceCircleFind'),
                    })}
                  />
                )}
              <SettingsButton secondary label={t('connectFamily.refreshStatus')} onPress={() => void load()} />
            </SettingsCard>
          ) : (
            <SettingsCard>
              <View className="flex-row items-center gap-2"><Ionicons name="key-outline" size={24} color={p.accent}/><SettingsHeading>{t('connectFamily.joinHeading')}</SettingsHeading></View>
              <SettingsText muted>
                {t('connectFamily.joinPrompt')}
              </SettingsText>
              <TextInput
                accessibilityLabel={t('connectFamily.codeInputA11y')}
                value={code}
                onChangeText={(v) => {
                  validationSeq.current++;
                  setChecking(false);
                  setCode(v.replace(/[^0-9]/g, '').slice(0, 6));
                  setInvite(null);
                  setVerifiedCode('');
                  setAck(false);
                  setApproveOwnerAssign(false);
                  setJoinCaps(INITIAL_JOIN_CAPABILITIES);
                  setError(null);
                }}
                editable={!submitting && !isOfflineMode}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="– – – – – –"
                placeholderTextColor={p.muted}
                className="min-h-[60px] text-center font-inter-semibold text-[24px] tracking-widest border rounded-[14px] px-3"
                style={{ backgroundColor: p.soft, borderColor: p.border, color: p.text }}
              />
              <SettingsButton
                label={t('common:actions.checkCode')}
                icon="arrow-forward-outline"
                disabled={code.length !== 6 || submitting || isOfflineMode}
                busy={checking}
                onPress={() => void verify()}
              />
              {error && <SettingsNotice error message={error} />}
              {invite && <SettingsButton secondary label={t('connectFamily.reviewJoinRequest')} onPress={() => { Keyboard.dismiss(); setJoinOpen(true); }} />}
            </SettingsCard>
          ))}
        {!loading && !loadError && !isOfflineMode && joined && circleId && patientId && (
          <>
            {agreements
              .filter((a) => a.status === 'PENDING' || a.status === 'ACCEPTED')
              .map((a) => {
                const memChoice = agreementMemoryOpt[a.id] ?? a.allow_memory_management;
                const busyThis = decisionBusyId === a.id;
                return (
                  <SettingsCard key={a.id}>
                    <SettingsHeading>
                      {a.status === 'PENDING' ? t('connectFamily.agreementPendingTitle') : t('connectFamily.agreementActiveTitle')}
                    </SettingsHeading>
                    <SettingsText>
                      {a.status === 'PENDING'
                        ? t('connectFamily.agreementPendingDesc', { name: a.owner_name || t('connectFamily.organizerFallback') })
                        : t('connectFamily.agreementActiveDesc', { name: a.owner_name || t('connectFamily.organizerFallback') })}
                    </SettingsText>
                    {a.reason ? <SettingsText muted>{t('connectFamily.notePrefix', { note: a.reason })}</SettingsText> : null}
                    {a.status === 'PENDING' ? (
                      <>
                        <SettingsChoice
                          multiple
                          label={t('connectFamily.allowMemoryBoard')}
                          selected={memChoice}
                          disabled={busyThis}
                          onPress={() =>
                            setAgreementMemoryOpt((prev) => ({ ...prev, [a.id]: !memChoice }))
                          }
                        />
                        <SettingsButton
                          label={t('connectFamily.acceptAgreement')}
                          busy={busyThis}
                          disabled={!!decisionBusyId}
                          onPress={() => {
                            setDecisionBusyId(a.id);
                            void respondOwnerCareAgreement(circleId, patientId, a.id, 'ACCEPT', memChoice)
                              .then(() => load())
                              .catch((e: any) =>
                                Alert.alert(t('connectFamily.unableToRespond'), translateApiError(e, t, 'patient:connectFamily.tryAgain')),
                              )
                              .finally(() => setDecisionBusyId(null));
                          }}
                        />
                        <SettingsButton
                          secondary
                          label={t('common:actions.decline')}
                          disabled={!!decisionBusyId}
                          onPress={() => {
                            setDecisionBusyId(a.id);
                            void respondOwnerCareAgreement(circleId, patientId, a.id, 'DECLINE')
                              .then(() => load())
                              .catch((e: any) =>
                                Alert.alert(t('connectFamily.unableToDecline'), translateApiError(e, t, 'patient:connectFamily.tryAgain')),
                              )
                              .finally(() => setDecisionBusyId(null));
                          }}
                        />
                      </>
                    ) : (
                      <>
                        <SettingsNotice
                          message={
                            a.allow_memory_management
                              ? t('connectFamily.includesMemoryNotice')
                              : t('connectFamily.careSafetyOnlyNotice')
                          }
                        />
                        <SettingsButton
                          secondary
                          danger
                          label={t('connectFamily.revokeAgreement')}
                          busy={busyThis}
                          disabled={!!decisionBusyId}
                          onPress={() =>
                            Alert.alert(
                              t('connectFamily.revokeConfirmTitle'),
                              t('connectFamily.revokeConfirmBody'),
                              [
                                { text: t('common:actions.cancel'), style: 'cancel' },
                                {
                                  text: t('common:actions.revoke'),
                                  style: 'destructive',
                                  onPress: () => {
                                    setDecisionBusyId(a.id);
                                    void revokeOwnerCareAgreement(circleId, patientId, a.id)
                                      .then(() => load())
                                      .catch((e: any) =>
                                        Alert.alert(
                                          t('connectFamily.unableToRevoke'),
                                          translateApiError(e, t, 'patient:connectFamily.tryAgain'),
                                        ),
                                      )
                                      .finally(() => setDecisionBusyId(null));
                                  },
                                },
                              ],
                            )
                          }
                        />
                      </>
                    )}
                  </SettingsCard>
                );
              })}

            {capRequests
              .filter((r) => r.status === 'PENDING')
              .map((r) => {
                const busyThis = decisionBusyId === r.id;
                const changes: string[] = [];
                if (typeof r.requested_can_manage_own_routines === 'boolean') {
                  changes.push(
                    r.requested_can_manage_own_routines
                      ? t('connectFamily.changeKeepRoutines')
                      : t('connectFamily.changeAssistRoutines'),
                  );
                }
                if (typeof r.requested_can_find_caregivers === 'boolean') {
                  changes.push(
                    r.requested_can_find_caregivers
                      ? t('connectFamily.changeKeepSearch')
                      : t('connectFamily.changeCircleSearch'),
                  );
                }
                return (
                  <SettingsCard key={r.id}>
                    <SettingsHeading>{t('connectFamily.proposedUpdateHeading')}</SettingsHeading>
                    <SettingsText>
                      {t('connectFamily.suggestedText', {
                        name: r.initiator_name || t('connectFamily.circleFallback'),
                        changes: changes.length > 0 ? changes.join('; ') : t('connectFamily.carePreferenceUpdateFallback'),
                      })}
                    </SettingsText>
                    {r.reason ? <SettingsText muted>{t('connectFamily.notePrefix', { note: r.reason })}</SettingsText> : null}
                    <SettingsButton
                      label={t('connectFamily.acceptChange')}
                      busy={busyThis}
                      disabled={!!decisionBusyId}
                      onPress={() => {
                        setDecisionBusyId(r.id);
                        void respondCapabilityChangeRequest(circleId, patientId, r.id, 'ACCEPT')
                          .then(() => load())
                          .catch((e: any) =>
                            Alert.alert(t('connectFamily.unableToRespond'), translateApiError(e, t, 'patient:connectFamily.tryAgain')),
                          )
                          .finally(() => setDecisionBusyId(null));
                      }}
                    />
                    <SettingsButton
                      secondary
                      label={t('common:actions.decline')}
                      disabled={!!decisionBusyId}
                      onPress={() => {
                        setDecisionBusyId(r.id);
                        void respondCapabilityChangeRequest(circleId, patientId, r.id, 'DECLINE')
                          .then(() => load())
                          .catch((e: any) =>
                            Alert.alert(t('connectFamily.unableToDecline'), translateApiError(e, t, 'patient:connectFamily.tryAgain')),
                          )
                          .finally(() => setDecisionBusyId(null));
                      }}
                    />
                  </SettingsCard>
                );
              })}
          </>
        )}
        {!loading && !loadError && !isOfflineMode && joined && circleId && (
          <SettingsCard>
            <SettingsHeading>{t('connectFamily.membershipHeading')}</SettingsHeading>
            <SettingsText muted>{t('connectFamily.membershipHint')}</SettingsText>
            <SettingsButton secondary danger icon="log-out-outline" label={t('connectFamily.leaveCircleBtn')} onPress={() => { setLeaveError(null); setLeaveConfirmOpen(true); }} />
          </SettingsCard>
        )}
      </SettingsPage>

      <Modal visible={joinOpen && !!invite} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => { if (!requestRef.current) setJoinOpen(false); }}>
        <SafeAreaView edges={['top','bottom','left','right']} style={{flex:1,backgroundColor:p.bg}}>
          <View style={{padding:16,gap:6,borderBottomWidth:1,borderColor:p.border}}>
            <Text accessibilityRole="header" className="font-inter-semibold text-[26px]" style={{color:p.text}}>{t('connectFamily.joinModalTitle')}</Text>
            <SettingsText muted>{t('connectFamily.codeVerifiedSubtitle')}</SettingsText>
          </View>
          <ScrollView style={{flex:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:16,width:'100%',maxWidth:640,alignSelf:'center'}}>
            {invite && <>
                  <SettingsNotice message={t('connectFamily.joinNotice')} />
                  <SettingsHeading>{invite.circleName || t('connectFamily.circleFallback')}</SettingsHeading>
                  <SettingsText muted>
                    {t('connectFamily.organizerLabel', { name: invite.ownerName || t('connectFamily.nameNotProvided') })}
                  </SettingsText>

                  <RetainedCapabilitiesFields
                    value={joinCaps}
                    onChange={setJoinCaps}
                    disabled={submitting}
                  />

                  {invite.ownerRole === 'CAREGIVER' ? (
                    <SettingsChoice
                      multiple
                      label={t('connectFamily.allowCaregiverDirectLabel')}
                      selected={approveOwnerAssign}
                      disabled={submitting}
                      onPress={() => setApproveOwnerAssign((v) => !v)}
                    />
                  ) : null}

                  <SettingsChoice
                    multiple
                    label={t('connectFamily.recognizeCircleLabel')}
                    selected={ack}
                    disabled={submitting}
                    onPress={() => setAck((v) => !v)}
                  />

            </>}
          </ScrollView>
          <View style={{padding:16,gap:8,backgroundColor:p.surface,borderTopWidth:1,borderColor:p.border}}>
            {error && <SettingsNotice error message={error}/>}
            <SettingsButton label={t('connectFamily.joinModalTitle')} disabled={!canSubmitJoin} busy={submitting} onPress={() => void join()}/>
            <SettingsButton secondary label={t('connectFamily.backToCode')} disabled={submitting} onPress={() => setJoinOpen(false)}/>
          </View>
        </SafeAreaView>
      </Modal>

      <Modal visible={editingCaps} animationType="slide" presentationStyle="fullScreen" onRequestClose={closePreferences}>
        <SafeAreaView edges={['top','bottom','left','right']} style={{flex:1, backgroundColor:p.bg}}>
          <View className="px-4 py-4 gap-2" style={{borderBottomWidth:1,borderColor:p.border}}>
            <Text accessibilityRole="header" className="font-inter-semibold text-[26px] leading-[34px]" style={{color:p.text}}>{t('connectFamily.myPreferencesTitle')}</Text>
            <SettingsText muted>{t('connectFamily.myPreferencesSub')}</SettingsText>
          </View>
          <ScrollView style={{flex:1}} contentContainerStyle={{padding:16,gap:16,width:'100%',maxWidth:640,alignSelf:'center'}} showsVerticalScrollIndicator={false}>
            <RetainedCapabilitiesFields value={draftCaps} onChange={setDraftCaps} disabled={savingCaps || isOfflineMode || !canSelfUpdateCapabilities} />
            {isOfflineMode && <SettingsNotice message={t('connectFamily.reconnectToSave')} />}
          </ScrollView>
          <View style={{backgroundColor:p.surface,borderTopWidth:1,borderColor:p.border,padding:16}}>
            <View className="gap-2" style={{width:'100%',maxWidth:640,alignSelf:'center'}}>
              {capsError && <SettingsNotice error message={capsError}/>}
              <SettingsButton icon="checkmark-outline" label={t('connectFamily.savePreferences')} busy={savingCaps} disabled={!capsChanged || !canSelfUpdateCapabilities || careMode === null || draftCaps.manageOwnRoutines === null || draftCaps.findCaregivers === null} onPress={() => void saveCapabilities()} />
              <SettingsButton secondary label={t('common:actions.cancel')} disabled={savingCaps} onPress={closePreferences} />
            </View>
          </View>
        </SafeAreaView>
      </Modal>

      <Modal
        transparent
        visible={leaveConfirmOpen}
        animationType="fade"
        onRequestClose={() => {
          if (!leaving) setLeaveConfirmOpen(false);
        }}
      >
        <View
          className="flex-1 items-center justify-center px-5"
          style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
        >
          <View accessibilityViewIsModal className="w-full max-w-[420px]">
            <SettingsCard>
              <SettingsHeading>{t('connectFamily.leaveModalTitle', { circleName: circleName || t('connectFamily.circleFallback') })}</SettingsHeading>
              <SettingsText muted>
                {t('connectFamily.leaveModalBody')}
              </SettingsText>
              {leaveError && <SettingsNotice error message={leaveError} />}
              <SettingsButton
                danger
                label={t('connectFamily.leaveCircleBtn')}
                busy={leaving}
                onPress={() => void confirmLeaveCircle()}
              />
              <SettingsButton
                secondary
                label={t('common:actions.cancel')}
                disabled={leaving}
                onPress={() => setLeaveConfirmOpen(false)}
              />
            </SettingsCard>
          </View>
        </View>
      </Modal>
    </>
  );
};
