import React, { useCallback, useRef, useState } from 'react';
import { Alert, Modal, Pressable, RefreshControl, ScrollView, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { FamilyStackParams } from '../../types/navigation.types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFamilyContext } from '../../context/FamilyContext';
import { useAuth } from '../../context/AuthContext';
import {
  assignCaregiverToPatient,
  createCapabilityChangeRequest,
  deleteCareCircle,
  establishCaregiverRelationship,
  getCareCircleDetails,
  leaveCareCircle,
  listCircleCaregivers,
  listCircleMembers,
  listCirclePatients,
  listJoinRequests,
  listOwnerCareAgreements,
  proposeOwnerCareAgreement,
  removeCircleMember,
  respondOwnerCareAgreement,
  restoreCaregiverRelationship,
  reviewJoinRequest,
  revokeCaregiverAssignment,
  submitCaregiverNotice,
  suspendCaregiverRelationship,
  terminateCaregiverRelationship,
  transferCircleOwnership,
  type CareCircle,
  type CaregiverRelationship,
  type CircleMember,
  type CirclePatient,
  type JoinRequest,
  type PatientOwnerCareAgreement,
} from '../../services/careCircleService';
import {
  CircleAvatar,
  CircleButton,
  CircleCard,
  CircleHeader,
  CircleState,
  CircleText,
  roleLabel,
  useCirclePalette,
} from '../../components/care-circle/CircleUI';
import { useAppTranslation } from '../../i18n';
import { translateApiError } from '../../i18n/errorMap';

type Props = NativeStackScreenProps<any>;
const strict = { throwOnError: true } as const;

export const CareCircleManageScreen: React.FC<Props> = ({ route, navigation }) => {
  const { circleId } = (route.params ?? {}) as FamilyStackParams['CareCircleManageScreen'];
  const p = useCirclePalette();
  const insets = useSafeAreaInsets();
  const { t } = useAppTranslation(['careCircle', 'common', 'errors']);
  const { user } = useAuth();
  const { reloadFamilyData } = useFamilyContext();

  const relStatusLabel = (status: CaregiverRelationship['status']): string => {
    const key = status === 'ACTIVE' || status === 'NOTICE_PERIOD' || status === 'SUSPENDED' || status === 'TERMINATED'
      ? status
      : null;
    const translated = key ? t(`careCircle:statuses.${key}` as any) : status;
    return t('careCircle:manage.relStatusPrefix', { status: translated });
  };

  const [circle, setCircle] = useState<CareCircle | null>(null);
  const [members, setMembers] = useState<CircleMember[]>([]);
  const [patients, setPatients] = useState<CirclePatient[]>([]);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [caregivers, setCaregivers] = useState<CaregiverRelationship[]>([]);
  const [ownerAgreements, setOwnerAgreements] = useState<Record<string, PatientOwnerCareAgreement[]>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const [assignModalRel, setAssignModalRel] = useState<CaregiverRelationship | null>(null);
  const [selectedAssignPatientId, setSelectedAssignPatientId] = useState<string | null>(null);
  const [agreementModalPatient, setAgreementModalPatient] = useState<CirclePatient | null>(null);
  const [allowMemoryProposal, setAllowMemoryProposal] = useState(false);
  const [agreementReason, setAgreementReason] = useState('');

  const lock = useRef(false);
  const seq = useRef(0);

  const isCaregiverViewer = user?.role === 'CAREGIVER';
  const actor = members.find((m) => m.user_id === user?.id);
  const owner = !!user?.id && circle?.owner_id === user.id && !!actor;
  const canManage = !!actor && (owner || !!actor.permissions?.includes('Manage Member Permissions'));
  const canManageRelationships =
    !!actor && (owner || !!actor.permissions?.includes('Manage Caregiver Relationships'));
  const ready = !!circle && !!actor && !error && !loading && !refreshing;

  const load = useCallback(
    async (refresh = false) => {
      const id = ++seq.current;
      setError('');
      if (refresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [c, ms, pts, cgs] = await Promise.all([
          getCareCircleDetails(circleId, strict),
          listCircleMembers(circleId, strict),
          listCirclePatients(circleId, strict),
          listCircleCaregivers(circleId).catch(() => [] as CaregiverRelationship[]),
        ]);
        const me = ms.find((m) => m.user_id === user?.id);
        if (!c || c.id !== circleId || !me) throw new Error('Circle access unavailable.');
        const canReview = c.owner_id === user?.id || me.permissions?.includes('Manage Member Permissions');
        const rs = canReview ? await listJoinRequests(circleId, strict) : [];

        let agMap: Record<string, PatientOwnerCareAgreement[]> = {};
        if (c.owner_id === user?.id && user?.role === 'CAREGIVER' && pts.length > 0) {
          const entries = await Promise.all(
            pts.map(async (pt) => [pt.id, await listOwnerCareAgreements(circleId, pt.id).catch(() => [])] as const),
          );
          agMap = Object.fromEntries(entries);
        }

        if (seq.current !== id) return;
        setCircle(c);
        setMembers(ms);
        setPatients(pts);
        setCaregivers(cgs);
        setRequests(rs.filter((r) => r.status === 'PENDING'));
        setOwnerAgreements(agMap);
        } catch (e: any) {
        if (seq.current === id) {
          setCircle(null);
          setMembers([]);
          setPatients([]);
          setCaregivers([]);
          setRequests([]);
          setOwnerAgreements({});
          setError(translateApiError(e, t, 'careCircle:manage.loadError'));
        }
      } finally {
        if (seq.current === id) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [circleId, t, user?.id, user?.role],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        seq.current++;
      };
    }, [load]),
  );

  const mutate = async (key: string, operation: () => Promise<any>, exit = false) => {
    if (lock.current || !ready) return;
    lock.current = true;
    setBusy(key);
    try {
      await operation();
      await reloadFamilyData().catch(() => {});
      if (exit) {
        if (isCaregiverViewer) {
          if (typeof navigation.popToTop === 'function') navigation.popToTop();
          else navigation.goBack();
        } else {
          navigation.navigate('FamilyTabs', { screen: 'FamilyHomeTab' });
        }
      } else {
        await load(true);
      }
    } catch (e: any) {
      Alert.alert(t('careCircle:manage.updateFailedTitle'), translateApiError(e, t, 'careCircle:manage.updateFailedBody'));
      await load(true);
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };

  const confirm = (title: string, message: string, label: string, action: () => void, destructive = true) =>
    Alert.alert(title, message, [
      { text: t('common:actions.cancel'), style: 'cancel' },
      { text: label, style: destructive ? 'destructive' : 'default', onPress: action },
    ]);

  // Joined caregiver members who do not have a non-terminated relationship yet
  const activeOrNoticeRelCaregiverIds = new Set(
    caregivers.filter((r) => r.status !== 'TERMINATED').map((r) => r.caregiver_id),
  );
  const caregiverMembersWithoutRel = members.filter(
    (m) =>
      !m.is_owner &&
      (m.user_global_role === 'CAREGIVER' || m.role_in_circle === 'CAREGIVER') &&
      !activeOrNoticeRelCaregiverIds.has(m.user_id),
  );

  return (
    <View className="flex-1" style={{ backgroundColor: p.bg }}>
      <CircleHeader title={t('careCircle:manage.title')} subtitle={circle?.name} onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: insets.bottom + 32 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={p.accent} colors={[p.button]} />
        }
      >
        {loading ? (
          <CircleState loading message={t('careCircle:manage.loading')} />
        ) : error || !circle || !actor ? (
          <CircleState message={error || t('careCircle:manage.unavailable')} retry={() => void load()} />
        ) : (
          <>
            <CircleCard>
              <View className="flex-row items-center gap-[12px]">
                <CircleAvatar icon="people-outline" />
                <View className="flex-1">
                  <CircleText kind="section">{circle.name}</CircleText>
                  <CircleText kind="caption">
                    {owner
                      ? t('careCircle:manage.youAreOwner', { role: roleLabel(user?.role) })
                      : circle.owner_name
                        ? t('careCircle:manage.ownerName', { name: circle.owner_name })
                        : t('careCircle:manage.circleMember')}
                  </CircleText>
                </View>
              </View>
              <View className="flex-row flex-wrap gap-[8px]">
                <View className="rounded-[12px] flex-1 p-[12px]" style={{ backgroundColor: p.soft }}>
                  <CircleText kind="section">{patients.length}</CircleText>
                  <CircleText kind="caption">{t('careCircle:manage.patientsCountLabel')}</CircleText>
                </View>
                <View className="rounded-[12px] flex-1 p-[12px]" style={{ backgroundColor: p.soft }}>
                  <CircleText kind="section">{members.length}</CircleText>
                  <CircleText kind="caption">{t('careCircle:manage.membersCountLabel')}</CircleText>
                </View>
              </View>
              {canManage ? (
                <CircleButton
                  label={t('careCircle:manage.invitePeople')}
                  icon="person-add-outline"
                  disabled={!ready || !!busy}
                  onPress={() => navigation.navigate('CareCircleInviteScreen', { circleId })}
                />
              ) : null}
            </CircleCard>

            {canManage ? (
              <>
                <CircleText kind="section">{t('careCircle:manage.joinRequestsCount', { count: requests.length })}</CircleText>
                {requests.length === 0 ? (
                  <CircleState message={t('careCircle:manage.noPendingRequests')} />
                ) : (
                  requests.map((r) => (
                    <CircleCard key={r.id}>
                      <View className="flex-row items-center gap-[12px]">
                        <CircleAvatar name={r.user_name} />
                        <View className="flex-1">
                          <CircleText kind="label">{r.user_name || t('careCircle:manage.applicantFallback')}</CircleText>
                          <CircleText kind="caption">{roleLabel(r.role_requested || r.role_in_circle)}</CircleText>
                        </View>
                      </View>
                      <CircleText kind="caption">
                        {t('careCircle:manage.joinApprovalHint')}
                      </CircleText>
                      <View className="flex-row gap-[8px]">
                        <View className="flex-1">
                          <CircleButton
                            label={t('common:actions.decline')}
                            variant="secondary"
                            disabled={!ready || !!busy}
                            onPress={() =>
                              confirm(t('careCircle:manage.declineRequestTitle'), t('careCircle:manage.declineRequestBody'), t('common:actions.decline'), () =>
                                void mutate(r.id, () => reviewJoinRequest(circleId, r.id, 'REJECTED')),
                              )
                            }
                          />
                        </View>
                        <View className="flex-1">
                          <CircleButton
                            label={t('common:actions.approve')}
                            busy={busy === r.id}
                            disabled={!ready || !!busy}
                            onPress={() =>
                              confirm(
                                t('careCircle:manage.approveMembershipTitle'),
                                t('careCircle:manage.approveMembershipBody', { name: r.user_name || t('careCircle:manage.someoneFallback') }),
                                t('common:actions.approve'),
                                () => void mutate(r.id, () => reviewJoinRequest(circleId, r.id, 'ACCEPTED')),
                                false,
                              )
                            }
                          />
                        </View>
                      </View>
                    </CircleCard>
                  ))
                )}
              </>
            ) : null}

            <CircleText kind="section">{t('careCircle:manage.peopleReceivingCare')}</CircleText>
            {patients.length === 0 ? (
              <CircleState message={t('careCircle:manage.noPatientsJoined')} />
            ) : (
              patients.map((pt) => {
                const clinicalAllowed = !isCaregiverViewer || pt.clinical_access_allowed === true || pt.is_assigned === true;
                const ptAgreements = ownerAgreements[pt.id] || [];
                const pendingAgreement = ptAgreements.find((a) => a.status === 'PENDING');
                const acceptedAgreement = ptAgreements.find((a) => a.status === 'ACCEPTED');
                return (
                  <CircleCard key={pt.id}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('careCircle:manage.viewPatientA11y', { name: pt.name })}
                      onPress={() => {
                        if (!isCaregiverViewer) {
                          navigation.navigate('PatientOverviewScreen', { patientId: pt.id, patientName: pt.name });
                        } else if (clinicalAllowed) {
                          navigation.navigate('CaregiverPatientDetailScreen', { patientId: pt.id, patientName: pt.name });
                        } else {
                          Alert.alert(
                            t('careCircle:manage.agreementRequiredTitle'),
                            t('careCircle:manage.agreementRequiredBody'),
                          );
                        }
                      }}
                      android_ripple={{ color: p.soft }}
                    >
                      <View className="flex-row items-center gap-[12px]">
                        <CircleAvatar name={pt.name} uri={pt.photo_url} />
                        <View className="flex-1">
                          <CircleText kind="label">{pt.name}</CircleText>
                          <CircleText kind="caption">
                            {pt.care_mode === 'SELF'
                              ? t('careCircle:manage.selfManagedMode')
                              : pt.care_mode === 'ASSISTED'
                                ? t('careCircle:manage.assistedCareMode')
                                : t('common:roles.PATIENT')}
                            {isCaregiverViewer
                              ? clinicalAllowed
                                ? t('careCircle:manage.assignedToYouSuffix')
                                : t('careCircle:manage.awaitingAgreementSuffix')
                              : ''}
                          </CircleText>
                        </View>
                        {clinicalAllowed ? <Ionicons name="chevron-forward" color={p.muted} size={20} /> : null}
                      </View>
                    </Pressable>

                    {owner && isCaregiverViewer ? (
                      <View className="gap-[8px]">
                        {clinicalAllowed ? (
                          <>
                            <View className="flex-row gap-[8px]">
                              <View className="flex-1">
                                <CircleButton
                                  label={t('careCircle:manage.safeZonesButton')}
                                  icon="location-outline"
                                  variant="secondary"
                                  disabled={!ready || !!busy}
                                  onPress={() =>
                                    navigation.navigate('PatientSafeZonesScreen', {
                                      circleId,
                                      patientId: pt.id,
                                      patientName: pt.name,
                                    })
                                  }
                                />
                              </View>
                              <View className="flex-1">
                                <CircleButton
                                  label={t('careCircle:manage.openCareButton')}
                                  icon="medkit-outline"
                                  disabled={!ready || !!busy}
                                  onPress={() =>
                                    navigation.navigate('CaregiverPatientDetailScreen', {
                                      patientId: pt.id,
                                      patientName: pt.name,
                                    })
                                  }
                                />
                              </View>
                            </View>
                            {(pt.care_mode === 'SELF' || pt.can_manage_own_routines) ? (
                              <CircleButton
                                label={t('careCircle:manage.proposeRoutineAssist')}
                                icon="calendar-outline"
                                variant="secondary"
                                busy={busy === `cap-${pt.id}`}
                                disabled={!ready || !!busy}
                                onPress={() =>
                                  confirm(
                                    t('careCircle:manage.proposeRoutineAssistTitle'),
                                    t('careCircle:manage.proposeRoutineAssistBody', { name: pt.name }),
                                    t('careCircle:manage.sendProposal'),
                                    () =>
                                      void mutate(`cap-${pt.id}`, () =>
                                        createCapabilityChangeRequest(circleId, pt.id, {
                                          can_manage_own_routines: false,
                                          reason: 'Caregiver Circle owner offered routine management support',
                                        }),
                                      ),
                                    false,
                                  )
                                }
                              />
                            ) : null}
                            {acceptedAgreement ? (
                              <CircleText kind="caption">
                                {t('careCircle:manage.careAgreementActive')}
                                {acceptedAgreement.allow_memory_management ? t('careCircle:manage.memoryManagementAgreedSuffix') : ''}
                              </CircleText>
                            ) : null}
                          </>
                        ) : pendingAgreement ? (
                          <>
                            <CircleText kind="caption">
                              {t('careCircle:manage.agreementPending')}
                              {pendingAgreement.allow_memory_management ? t('careCircle:manage.includesMemorySuffix') : ''}.
                            </CircleText>
                            <CircleButton
                              label={t('careCircle:manage.cancelProposal')}
                              variant="secondary"
                              busy={busy === pendingAgreement.id}
                              disabled={!ready || !!busy}
                              onPress={() =>
                                confirm(t('careCircle:manage.cancelProposalTitle'), t('careCircle:manage.cancelProposalBody'), t('careCircle:manage.withdrawAction'), () =>
                                  void mutate(pendingAgreement.id, () =>
                                    respondOwnerCareAgreement(circleId, pt.id, pendingAgreement.id, 'CANCEL'),
                                  ),
                                )
                              }
                            />
                          </>
                        ) : (
                          <CircleButton
                            label={t('careCircle:manage.requestCareAgreement')}
                            icon="document-text-outline"
                            variant="secondary"
                            disabled={!ready || !!busy}
                            onPress={() => {
                              setAllowMemoryProposal(false);
                              setAgreementReason('');
                              setAgreementModalPatient(pt);
                            }}
                          />
                        )}
                      </View>
                    ) : null}
                  </CircleCard>
                );
              })
            )}

            {(canManageRelationships || caregivers.length > 0) ? (
              <>
                <CircleText kind="section">{t('careCircle:manage.caregiverRelSection')}</CircleText>
                {canManageRelationships && caregiverMembersWithoutRel.length > 0 ? (
                  caregiverMembersWithoutRel.map((m) => (
                    <CircleCard key={`unrel-${m.user_id}`}>
                      <View className="flex-row items-center gap-[12px]">
                        <CircleAvatar name={m.name} uri={m.photo_url} />
                        <View className="flex-1">
                          <CircleText kind="label">{m.name}</CircleText>
                          <CircleText kind="caption">{t('careCircle:manage.noActiveRelYet')}</CircleText>
                        </View>
                      </View>
                      <CircleButton
                        label={t('careCircle:manage.establishRelButton')}
                        icon="link-outline"
                        busy={busy === `rel-${m.user_id}`}
                        disabled={!ready || !!busy}
                        onPress={() =>
                          confirm(
                            t('careCircle:manage.establishRelTitle'),
                            t('careCircle:manage.establishRelBody', { name: m.name, circleName: circle.name }),
                            t('careCircle:manage.establishAction'),
                            () =>
                              void mutate(`rel-${m.user_id}`, () =>
                                establishCaregiverRelationship(circleId, m.user_id),
                              ),
                            false,
                          )
                        }
                      />
                    </CircleCard>
                  ))
                ) : null}

                {caregivers.length === 0 ? (
                  <CircleState message={t('careCircle:manage.noCaregiverRels')} />
                ) : (
                  caregivers.map((rel) => {
                    const isSelfOwnerCaregiver = rel.caregiver_id === circle.owner_id;
                    const activeAssignments = (rel.assignments || []).filter((a) => a.is_active);
                    const memberActive = members.some((m) => m.user_id === rel.caregiver_id);
                    const canAssignThis =
                      canManageRelationships &&
                      (rel.status === 'ACTIVE' || rel.status === 'NOTICE_PERIOD') &&
                      !isSelfOwnerCaregiver &&
                      patients.some((pt) => !activeAssignments.some((a) => a.patient_id === pt.id));

                    return (
                      <CircleCard key={rel.id}>
                        <View className="flex-row items-center gap-[12px]">
                          <CircleAvatar name={rel.caregiver_name} uri={rel.photo_url} />
                          <View className="flex-1">
                            <CircleText kind="label">
                              {rel.caregiver_name}
                              {rel.caregiver_id === user?.id ? t('careCircle:manage.youSuffix') : ''}
                            </CircleText>
                            <CircleText kind="caption">
                              {relStatusLabel(rel.status)} · {memberActive ? t('careCircle:manage.circleMember') : t('careCircle:manage.externalNotMember')}
                            </CircleText>
                          </View>
                        </View>

                        <View className="gap-[6px]">
                          <CircleText kind="caption">
                            {t('careCircle:manage.assignedPatientsCount', { count: activeAssignments.length })}
                          </CircleText>
                          {activeAssignments.length === 0 ? (
                            <CircleText kind="caption">{t('careCircle:manage.noneAssignedYet')}</CircleText>
                          ) : (
                            activeAssignments.map((a) => (
                              <View
                                key={a.assignment_id}
                                className="flex-row items-center justify-between rounded-[12px] px-[12px] py-[8px]"
                                style={{ backgroundColor: p.soft }}
                              >
                                <CircleText kind="label">{a.patient_name}</CircleText>
                                {canManageRelationships && !isSelfOwnerCaregiver ? (
                                  <Pressable
                                    accessibilityRole="button"
                                    disabled={!ready || !!busy}
                                    onPress={() =>
                                      confirm(
                                        t('careCircle:manage.revokeAssignmentTitle'),
                                        t('careCircle:manage.revokeAssignmentBody', { caregiverName: rel.caregiver_name, patientName: a.patient_name }),
                                        t('common:actions.revoke'),
                                        () =>
                                          void mutate(`revoke-${a.assignment_id}`, () =>
                                            revokeCaregiverAssignment(circleId, rel.id, a.patient_id),
                                          ),
                                      )
                                    }
                                    style={{ paddingHorizontal: 10, paddingVertical: 6 }}
                                  >
                                    <CircleText kind="danger">{t('common:actions.revoke')}</CircleText>
                                  </Pressable>
                                ) : null}
                              </View>
                            ))
                          )}
                        </View>

                        {isSelfOwnerCaregiver && activeAssignments.length === 0 ? (
                          <CircleText kind="caption">
                            {t('careCircle:manage.selfCareAgreementHint')}
                          </CircleText>
                        ) : null}

                        {canAssignThis ? (
                          <CircleButton
                            label={t('careCircle:team.assignPatient')}
                            icon="person-add-outline"
                            variant="secondary"
                            disabled={!ready || !!busy}
                            onPress={() => {
                              setSelectedAssignPatientId(null);
                              setAssignModalRel(rel);
                            }}
                          />
                        ) : null}

                        {canManageRelationships && rel.caregiver_id !== user?.id ? (
                          <View className="flex-row flex-wrap gap-[8px]">
                            {rel.status === 'ACTIVE' ? (
                              <View className="flex-1">
                                <CircleButton
                                  label={t('careCircle:manage.suspend')}
                                  variant="secondary"
                                  busy={busy === `susp-${rel.id}`}
                                  disabled={!ready || !!busy}
                                  onPress={() =>
                                    confirm(
                                      t('careCircle:manage.suspendRelTitle'),
                                      t('careCircle:manage.suspendRelBody', { name: rel.caregiver_name }),
                                      t('careCircle:manage.suspend'),
                                      () => void mutate(`susp-${rel.id}`, () => suspendCaregiverRelationship(circleId, rel.id)),
                                    )
                                  }
                                />
                              </View>
                            ) : null}
                            {rel.status === 'SUSPENDED' ? (
                              <View className="flex-1">
                                <CircleButton
                                  label={t('careCircle:manage.restore')}
                                  variant="secondary"
                                  busy={busy === `rest-${rel.id}`}
                                  disabled={!ready || !!busy}
                                  onPress={() =>
                                    confirm(
                                      t('careCircle:manage.restoreRelTitle'),
                                      t('careCircle:manage.restoreRelBody', { name: rel.caregiver_name }),
                                      t('careCircle:manage.restore'),
                                      () =>
                                        void mutate(
                                          `rest-${rel.id}`,
                                          () => restoreCaregiverRelationship(circleId, rel.id),
                                          false,
                                        ),
                                      false,
                                    )
                                  }
                                />
                              </View>
                            ) : null}
                            {rel.status !== 'TERMINATED' ? (
                              <View className="flex-1">
                                <CircleButton
                                  label={t('careCircle:manage.terminate')}
                                  variant="danger"
                                  busy={busy === `term-${rel.id}`}
                                  disabled={!ready || !!busy}
                                  onPress={() =>
                                    confirm(
                                      t('careCircle:manage.terminateRelTitle'),
                                      t('careCircle:manage.terminateRelBody', { name: rel.caregiver_name, circleName: circle.name }),
                                      t('careCircle:manage.terminate'),
                                      () =>
                                        void mutate(`term-${rel.id}`, () =>
                                          terminateCaregiverRelationship(circleId, rel.id, {}),
                                        ),
                                    )
                                  }
                                />
                              </View>
                            ) : null}
                          </View>
                        ) : null}

                        {rel.caregiver_id === user?.id && rel.status === 'ACTIVE' && !owner ? (
                          <CircleButton
                            label={t('careCircle:manage.submitNoticeButton')}
                            variant="secondary"
                            busy={busy === `notice-${rel.id}`}
                            disabled={!ready || !!busy}
                            onPress={() =>
                              confirm(
                                t('careCircle:manage.submitNoticeTitle'),
                                t('careCircle:manage.submitNoticeBody'),
                                t('careCircle:manage.submitNoticeAction'),
                                () => void mutate(`notice-${rel.id}`, () => submitCaregiverNotice(circleId, rel.id, {})),
                              )
                            }
                          />
                        ) : null}
                      </CircleCard>
                    );
                  })
                )}
              </>
            ) : null}

            <CircleText kind="section">{t('careCircle:manage.membersTab')}</CircleText>
            {members.map((m) => {
              const isOwnerMember = m.is_owner || m.role_in_circle === 'OWNER' || m.user_id === circle.owner_id;
              const isMe = m.user_id === user?.id;
              const patient = m.user_global_role === 'PATIENT';
              const edit =
                canManage &&
                !isOwnerMember &&
                !isMe &&
                !patient &&
                (m.user_global_role === 'FAMILY' ||
                  m.user_global_role === 'CAREGIVER' ||
                  m.role_in_circle === 'CAREGIVER');
              const eligibleRecipient =
                owner &&
                !isOwnerMember &&
                !isMe &&
                (m.user_global_role === 'FAMILY' || m.user_global_role === 'CAREGIVER');
              return (
                <CircleCard key={m.user_id || m.id}>
                  <View className="flex-row items-center gap-[12px]">
                    <CircleAvatar name={m.name} uri={m.photo_url} />
                    <View className="flex-1">
                      <CircleText kind="label">
                        {m.name}
                        {isMe ? t('careCircle:manage.youSuffix') : ''}
                      </CircleText>
                      <CircleText kind="caption">
                        {isOwnerMember ? t('careCircle:manage.ownerBadge') : roleLabel(m.user_global_role || m.role_in_circle)}
                      </CircleText>
                    </View>
                  </View>
                  {edit ? (
                    <CircleButton
                      label={t('careCircle:manage.permissionsButton')}
                      icon="shield-checkmark-outline"
                      variant="secondary"
                      disabled={!ready || !!busy}
                      onPress={() =>
                        navigation.navigate('CareCirclePermissionsScreen', {
                          circleId,
                          memberId: m.id,
                          memberName: m.name,
                        })
                      }
                    />
                  ) : null}
                  {eligibleRecipient ? (
                    <CircleButton
                      label={t('careCircle:manage.transferOwnership')}
                      variant="secondary"
                      disabled={!ready || !!busy}
                      onPress={() =>
                        confirm(
                          t('careCircle:manage.transferConfirmTitle'),
                          t('careCircle:manage.transferOwnershipLongBody', { circleName: circle.name, name: m.name }),
                          t('careCircle:manage.transferAction'),
                          () => void mutate(m.id, () => transferCircleOwnership(circleId, m.user_id)),
                        )
                      }
                    />
                  ) : null}
                  {canManage && !isOwnerMember && !isMe ? (
                    <CircleButton
                      label={t('careCircle:manage.removeMember')}
                      variant="danger"
                      disabled={!ready || !!busy}
                      onPress={() =>
                        confirm(
                          t('careCircle:manage.removeMemberLongTitle'),
                          t('careCircle:manage.removeMemberLongBody', { name: m.name }),
                          t('common:actions.remove'),
                          () => void mutate(m.id, () => removeCircleMember(circleId, m.id)),
                        )
                      }
                    />
                  ) : null}
                </CircleCard>
              );
            })}

            <CircleText kind="section">{t('careCircle:manage.circleSettingsSection')}</CircleText>
            <CircleCard>
              <CircleText>
                {owner
                  ? t('careCircle:manage.ownerExitHint')
                  : t('careCircle:manage.memberExitHint')}
              </CircleText>
              <CircleButton
                label={owner ? t('careCircle:manage.terminateCircle') : t('careCircle:manage.leaveCircle')}
                variant="danger"
                disabled={!ready || !!busy}
                onPress={() =>
                  confirm(
                    owner ? t('careCircle:manage.terminateConfirmTitle') : t('careCircle:manage.leaveConfirmTitle'),
                    owner
                      ? t('careCircle:manage.terminateCircleBody')
                      : t('careCircle:manage.leaveCircleBody'),
                    t('common:actions.confirm'),
                    () => void mutate('exit', () => (owner ? deleteCareCircle(circleId) : leaveCareCircle(circleId)), true),
                  )
                }
              />
            </CircleCard>
          </>
        )}
      </ScrollView>

      {/* Explicit Patient Assignment Picker Modal */}
      <Modal
        transparent
        visible={!!assignModalRel}
        animationType="fade"
        onRequestClose={() => setAssignModalRel(null)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.58)', justifyContent: 'center', padding: 20 }}>
          <View
            accessibilityViewIsModal
            style={{
              backgroundColor: p.surface,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: p.border,
              padding: 20,
              gap: 14,
              maxWidth: 440,
              width: '100%',
              alignSelf: 'center',
            }}
          >
            <CircleText kind="section">{t('careCircle:manage.assignModalTitle', { name: assignModalRel?.caregiver_name || '' })}</CircleText>
            <CircleText kind="caption">
              {t('careCircle:manage.assignModalDesc')}
            </CircleText>
            <View style={{ gap: 8 }}>
              {patients.map((pt) => {
                const alreadyAssigned = assignModalRel?.assignments?.some(
                  (a) => a.is_active && a.patient_id === pt.id,
                );
                const selected = selectedAssignPatientId === pt.id;
                return (
                  <Pressable
                    key={pt.id}
                    disabled={alreadyAssigned}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, disabled: !!alreadyAssigned }}
                    onPress={() => setSelectedAssignPatientId(pt.id)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      padding: 12,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: selected ? p.accent : p.border,
                      backgroundColor: selected ? p.soft : p.bg,
                      opacity: alreadyAssigned ? 0.5 : 1,
                    }}
                  >
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color={selected ? p.accent : p.muted}
                    />
                    <View className="flex-1">
                      <CircleText kind="label">{pt.name}</CircleText>
                      {alreadyAssigned ? <CircleText kind="caption">{t('careCircle:manage.alreadyAssigned')}</CircleText> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <View className="flex-row gap-[10px]">
              <View className="flex-1">
                <CircleButton label={t('common:actions.cancel')} variant="secondary" onPress={() => setAssignModalRel(null)} />
              </View>
              <View className="flex-1">
                <CircleButton
                  label={t('careCircle:manage.assignAction')}
                  disabled={!selectedAssignPatientId || !!busy}
                  busy={busy === 'assign-patient'}
                  onPress={() => {
                    if (!assignModalRel || !selectedAssignPatientId) return;
                    const relId = assignModalRel.id;
                    const pid = selectedAssignPatientId;
                    setAssignModalRel(null);
                    void mutate('assign-patient', () => assignCaregiverToPatient(circleId, relId, pid));
                  }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Caregiver Owner Care Agreement Proposal Modal */}
      <Modal
        transparent
        visible={!!agreementModalPatient}
        animationType="fade"
        onRequestClose={() => setAgreementModalPatient(null)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.58)', justifyContent: 'center', padding: 20 }}>
          <View
            accessibilityViewIsModal
            style={{
              backgroundColor: p.surface,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: p.border,
              padding: 20,
              gap: 14,
              maxWidth: 440,
              width: '100%',
              alignSelf: 'center',
            }}
          >
            <CircleText kind="section">{t('careCircle:manage.agreementModalTitle', { name: agreementModalPatient?.name || '' })}</CircleText>
            <CircleText kind="caption">
              {t('careCircle:manage.agreementModalDesc')}
            </CircleText>
            <View
              className="flex-row items-center justify-between rounded-[14px] p-[12px]"
              style={{ backgroundColor: p.soft }}
            >
              <View className="flex-1 pr-[10px]">
                <CircleText kind="label">{t('careCircle:manage.includeMemoryManagement')}</CircleText>
                <CircleText kind="caption">{t('careCircle:manage.includeMemoryDesc')}</CircleText>
              </View>
              <Switch
                value={allowMemoryProposal}
                onValueChange={setAllowMemoryProposal}
                trackColor={{ true: p.button, false: p.border }}
              />
            </View>
            <TextInput
              value={agreementReason}
              onChangeText={setAgreementReason}
              placeholder={t('careCircle:manage.optionalNotePlaceholder')}
              placeholderTextColor={p.muted}
              style={{
                minHeight: 46,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: p.border,
                paddingHorizontal: 12,
                color: p.text,
                backgroundColor: p.bg,
              }}
            />
            <View className="flex-row gap-[10px]">
              <View className="flex-1">
                <CircleButton label={t('common:actions.cancel')} variant="secondary" onPress={() => setAgreementModalPatient(null)} />
              </View>
              <View className="flex-1">
                <CircleButton
                  label={t('careCircle:manage.sendRequest')}
                  busy={busy === 'propose-agreement'}
                  disabled={!!busy}
                  onPress={() => {
                    if (!agreementModalPatient) return;
                    const pid = agreementModalPatient.id;
                    const mem = allowMemoryProposal;
                    const reason = agreementReason.trim() || undefined;
                    setAgreementModalPatient(null);
                    void mutate('propose-agreement', () =>
                      proposeOwnerCareAgreement(circleId, pid, {
                        allowMemoryManagement: mem,
                        reason,
                      }),
                    );
                  }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};
