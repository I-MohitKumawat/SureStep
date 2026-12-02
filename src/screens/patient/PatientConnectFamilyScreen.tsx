import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Modal, RefreshControl, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../hooks/useAuth';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import {
  leaveCareCircle,
  listMyCareCircles,
  listMyPendingJoinRequests,
  lookupCircleInvite,
  redeemCircleInvite,
  type PendingCircleJoinRequest,
} from '../../services/careCircleService';
import { fetchMyFamily, type FamilyMemberItem } from '../../services/relationshipService';
import { updatePatientCapabilities } from '../../services/userService';
import type { PatientStackParams } from '../../types/navigation.types';
import {
  SettingsPage,
  SettingsCard,
  SettingsHeading,
  SettingsText,
  SettingsAvatar,
  SettingsButton,
  SettingsNotice,
  SettingsChoice,
  RetainedCapabilitiesFields,
  type RetainedCapabilities,
  useSettingsPalette,
} from '../../components/patient/settings/PatientSettingsUI';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientConnectFamilyScreen'>;
type Invite = Awaited<ReturnType<typeof lookupCircleInvite>>;

const INITIAL_JOIN_CAPABILITIES: RetainedCapabilities = {
  manageOwnRoutines: null,
  findCaregivers: null,
};

export const PatientConnectFamilyScreen: React.FC<Props> = ({ navigation }) => {
  const p = useSettingsPalette();
  const { user, refreshUser } = useAuth();
  const {
    careMode,
    canManageOwnRoutines,
    canFindCaregivers,
    hasActiveCareCircle,
    onboardingSource,
  } = usePatientCareMode();
  const patientId = user?.id || null;

  const [code, setCode] = useState('');
  const [invite, setInvite] = useState<Invite | null>(null);
  const [verifiedCode, setVerifiedCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [joinCaps, setJoinCaps] = useState<RetainedCapabilities>(INITIAL_JOIN_CAPABILITIES);

  const [family, setFamily] = useState<FamilyMemberItem[]>([]);
  const [circleId, setCircleId] = useState<string | null>(null);
  const [circleName, setCircleName] = useState<string | null>(null);
  const [pendingReq, setPendingReq] = useState<PendingCircleJoinRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editingCaps, setEditingCaps] = useState(false);
  const [draftCaps, setDraftCaps] = useState<RetainedCapabilities>(INITIAL_JOIN_CAPABILITIES);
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
      setFamily(members);
      setCircleId(activeCircle?.id ?? null);
      setCircleName(activeCircle ? activeCircle.name || 'Care Circle' : null);
      setPendingReq(activeCircle ? null : (pendingList[0] ?? null));
      await refreshUser();
    } catch {
      if (seq === loadSeq.current) {
        setLoadError('Could not check your care circle. Try again.');
      }
    } finally {
      if (seq === loadSeq.current) {
        setLoading(false);
      }
    }
  }, [patientId, refreshUser]);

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
    if (!/^\d{6}$/.test(code) || checking || submitting) return;
    const seq = ++validationSeq.current;
    setChecking(true);
    setError(null);
    setInvite(null);
    setAck(false);
    setJoinCaps(INITIAL_JOIN_CAPABILITIES);
    try {
      const result = await lookupCircleInvite(code);
      if (!result.id || !result.circleId) throw new Error('Invalid invitation');
      if (seq === validationSeq.current) {
        setInvite(result);
        setVerifiedCode(code);
      }
    } catch (e: any) {
      if (seq === validationSeq.current) {
        setError(
          e?.response?.data?.error?.message ||
            'Could not verify this code. Check it with the person who invited you.',
        );
      }
    } finally {
      if (seq === validationSeq.current) setChecking(false);
    }
  };

  const canSubmitJoin =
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
    if (!canSubmitJoin || requestRef.current || !patientId) return;
    requestRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const createdReq = await redeemCircleInvite(verifiedCode, {
        manageOwnRoutines: Boolean(joinCaps.manageOwnRoutines),
        findCaregivers: Boolean(joinCaps.findCaregivers),
      });
      setPendingReq({
        id: createdReq?.id || 'pending',
        circle_id: invite!.circleId,
        circle_name: invite!.circleName || 'Care Circle',
        owner_name: invite!.ownerName || '',
        status: 'PENDING',
        requested_manage_own_routines: Boolean(joinCaps.manageOwnRoutines),
        requested_find_caregivers: Boolean(joinCaps.findCaregivers),
        created_at: createdReq?.created_at || new Date().toISOString(),
      });
    } catch (e: any) {
      const err = e?.response?.data?.error;
      setError(
        err?.code === 'ALREADY_REQUESTED' || err?.code === 'PENDING_REQUEST_EXISTS'
          ? 'You already have a pending request for this circle.'
          : err?.message || 'Could not send your request. Please try again.',
      );
    } finally {
      requestRef.current = false;
      setSubmitting(false);
    }
  };

  const openEditCapabilities = () => {
    setCapsError(null);
    setDraftCaps({
      manageOwnRoutines: canManageOwnRoutines,
      findCaregivers: canFindCaregivers,
    });
    setEditingCaps(true);
  };

  const saveCapabilities = async () => {
    if (
      savingCaps ||
      draftCaps.manageOwnRoutines === null ||
      draftCaps.findCaregivers === null
    ) {
      return;
    }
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
      setCapsError(
        e?.response?.data?.error?.message ||
          'Could not save your preferences. Please try again.',
      );
    } finally {
      setSavingCaps(false);
    }
  };

  const confirmLeaveCircle = async () => {
    if (!circleId || leaving) return;
    setLeaving(true);
    setLeaveError(null);
    try {
      await leaveCareCircle(circleId);
      setLeaveConfirmOpen(false);
      await load();
    } catch (e: any) {
      setLeaveError(
        e?.response?.data?.error?.message || 'Could not leave Care Circle. Please try again.',
      );
    } finally {
      setLeaving(false);
    }
  };

  const joined = Boolean(circleId || circleName || family.length > 0 || hasActiveCareCircle);
  const canSelfUpdateCapabilities = onboardingSource !== 'FAMILY';

  return (
    <>
      <SettingsPage
        title="Care Circle"
        subtitle="Connect with the people supporting you and choose what you manage yourself."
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
          <SettingsHeading>{circleName || 'Your connections'}</SettingsHeading>
          {loading ? (
            <ActivityIndicator color={p.accent} />
          ) : loadError ? (
            <>
              <SettingsNotice error message={loadError} />
              <SettingsButton secondary label="Try again" onPress={() => void load()} />
            </>
          ) : joined ? (
            <>
              <SettingsText muted>Connected care network</SettingsText>
              {family.length === 0 ? (
                <SettingsText muted>
                  You belong to {circleName || 'a Care Circle'}. No other members are listed yet.
                </SettingsText>
              ) : (
                family.map((f) => (
                  <View key={f.id} className="flex-row items-center gap-3">
                    <SettingsAvatar name={f.name} uri={f.photo_url} />
                    <View className="flex-1">
                      <SettingsText>{f.name}</SettingsText>
                      <SettingsText muted>
                        {f.relationship_type?.replace(/_/g, ' ') || 'Family'}
                      </SettingsText>
                    </View>
                  </View>
                ))
              )}
              <SettingsButton
                secondary
                label="View my people"
                onPress={() => navigation.navigate('PatientTabs', { screen: 'FamilyTab' })}
              />
              {circleId && (
                <SettingsButton
                  secondary
                  danger
                  label="Leave Care Circle"
                  onPress={() => {
                    setLeaveError(null);
                    setLeaveConfirmOpen(true);
                  }}
                />
              )}
            </>
          ) : (
            <SettingsText muted>
              You are currently using SureStep independently with no active Care Circle.
            </SettingsText>
          )}
        </SettingsCard>

        <SettingsCard>
          <SettingsHeading>My independence</SettingsHeading>
          {careMode === null ? (
            <SettingsText muted>Care management status unavailable.</SettingsText>
          ) : (
            <>
              <SettingsText>
                Routines:{' '}
                {canManageOwnRoutines
                  ? "I manage my own routines"
                  : 'Managed by my care circle'}
              </SettingsText>
              <SettingsText>
                Caregiver discovery:{' '}
                {canFindCaregivers
                  ? 'I can search for caregivers'
                  : 'Managed by my care circle'}
              </SettingsText>
              <SettingsText muted>
                You can always view and complete your daily routines.
              </SettingsText>
              {canSelfUpdateCapabilities && !editingCaps && (
                <SettingsButton
                  secondary
                  label="Change my preferences"
                  onPress={openEditCapabilities}
                />
              )}
              {editingCaps && (
                <View className="gap-3 pt-1">
                  <RetainedCapabilitiesFields
                    value={draftCaps}
                    onChange={setDraftCaps}
                    disabled={savingCaps}
                  />
                  {capsError && <SettingsNotice error message={capsError} />}
                  <SettingsButton
                    label="Save preferences"
                    busy={savingCaps}
                    onPress={() => void saveCapabilities()}
                  />
                  <SettingsButton
                    secondary
                    label="Cancel"
                    disabled={savingCaps}
                    onPress={() => {
                      setEditingCaps(false);
                      setCapsError(null);
                    }}
                  />
                </View>
              )}
            </>
          )}
        </SettingsCard>

        {!loading &&
          !loadError &&
          !joined &&
          (pendingReq ? (
            <SettingsCard>
              <SettingsHeading>Request pending approval</SettingsHeading>
              <SettingsText>
                You asked to join {pendingReq.circle_name}
                {pendingReq.owner_name ? ` (organizer: ${pendingReq.owner_name})` : ''}. The circle
                organizer must approve your request before any Care Circle connection becomes active.
              </SettingsText>
              {pendingReq.requested_manage_own_routines !== null &&
                pendingReq.requested_find_caregivers !== null && (
                  <SettingsNotice
                    message={`Your requested choices: ${
                      pendingReq.requested_manage_own_routines
                        ? 'manage own routines'
                        : 'let care circle manage routines'
                    }; ${
                      pendingReq.requested_find_caregivers
                        ? 'find caregivers yourself'
                        : 'let care circle handle caregiver search'
                    }.`}
                  />
                )}
              <SettingsButton secondary label="Refresh status" onPress={() => void load()} />
            </SettingsCard>
          ) : (
            <SettingsCard>
              <SettingsHeading>Join a Care Circle</SettingsHeading>
              <SettingsText muted>
                Ask your family member or caregiver for their six-digit invitation code.
              </SettingsText>
              <TextInput
                accessibilityLabel="Six-digit invitation code"
                value={code}
                onChangeText={(v) => {
                  validationSeq.current++;
                  setChecking(false);
                  setCode(v.replace(/[^0-9]/g, '').slice(0, 6));
                  setInvite(null);
                  setVerifiedCode('');
                  setAck(false);
                  setJoinCaps(INITIAL_JOIN_CAPABILITIES);
                  setError(null);
                }}
                editable={!submitting}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="000000"
                placeholderTextColor={p.muted}
                className="min-h-[60px] text-center font-inter-semibold text-[24px] tracking-widest border rounded-[14px] px-3"
                style={{ backgroundColor: p.soft, borderColor: p.border, color: p.text }}
              />
              <SettingsButton
                label="Check code"
                secondary
                disabled={code.length !== 6 || submitting}
                busy={checking}
                onPress={() => void verify()}
              />
              {error && <SettingsNotice error message={error} />}
              {invite && (
                <View className="gap-3">
                  <SettingsNotice message="Joining a Care Circle adds support from people you invite and approve. Your routines, memories, and chosen independence settings stay yours." />
                  <SettingsHeading>{invite.circleName || 'Care Circle'}</SettingsHeading>
                  <SettingsText muted>
                    Organizer: {invite.ownerName || 'Name not provided'}
                  </SettingsText>

                  <RetainedCapabilitiesFields
                    value={joinCaps}
                    onChange={setJoinCaps}
                    disabled={submitting}
                  />

                  <SettingsChoice
                    multiple
                    label="I recognize this care circle and want to request access with these preferences."
                    selected={ack}
                    disabled={submitting}
                    onPress={() => setAck((v) => !v)}
                  />

                  <SettingsButton
                    label="Request to join"
                    disabled={!canSubmitJoin}
                    busy={submitting}
                    onPress={() => void join()}
                  />
                </View>
              )}
            </SettingsCard>
          ))}
      </SettingsPage>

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
              <SettingsHeading>Leave {circleName || 'Care Circle'}?</SettingsHeading>
              <SettingsText muted>
                Third-party Care Circle and caregiver access to your account will stop right away.
                Your saved routines and memories will stay intact.
              </SettingsText>
              {leaveError && <SettingsNotice error message={leaveError} />}
              <SettingsButton
                danger
                label="Leave Care Circle"
                busy={leaving}
                onPress={() => void confirmLeaveCircle()}
              />
              <SettingsButton
                secondary
                label="Cancel"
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
