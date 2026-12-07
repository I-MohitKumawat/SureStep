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

type Props = NativeStackScreenProps<PatientStackParams, 'PatientConnectFamilyScreen'>;
type Invite = Awaited<ReturnType<typeof lookupCircleInvite>>;

const INITIAL_JOIN_CAPABILITIES: RetainedCapabilities = {
  manageOwnRoutines: null,
  findCaregivers: null,
};

export const PatientConnectFamilyScreen: React.FC<Props> = ({ navigation }) => {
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
  const [joinCaps, setJoinCaps] = useState<RetainedCapabilities>(INITIAL_JOIN_CAPABILITIES);

  const [family, setFamily] = useState<FamilyMemberItem[]>([]);
  const [circleId, setCircleId] = useState<string | null>(null);
  const [circleName, setCircleName] = useState<string | null>(null);
  const [pendingReq, setPendingReq] = useState<PendingCircleJoinRequest | null>(null);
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
      setLoading(false);
      return;
    }

    if (isOfflineMode) {
      setLoadError('Care Circle details and membership changes require an active internet connection.');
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
      setError('Joining a Care Circle requires an active internet connection.');
      return;
    }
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
        Keyboard.dismiss();
        setJoinOpen(true);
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
      setError('Joining a Care Circle requires an active internet connection.');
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
      setJoinOpen(false);
      setInvite(null);
      setVerifiedCode('');
      setCode('');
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
    Alert.alert('Discard changes?', 'Your new preferences have not been saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard changes', style: 'destructive', onPress: close },
    ]);
  };

  const saveCapabilities = async () => {
    if (isOfflineMode) {
      setCapsError('Preference and permission changes require an active internet connection.');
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
      setCapsError(
        e?.response?.data?.error?.message ||
          'Could not save your preferences. Please try again.',
      );
    } finally {
      capsLock.current = false;
      setSavingCaps(false);
    }
  };

  const confirmLeaveCircle = async () => {
    if (isOfflineMode) {
      setLeaveError('Leaving a Care Circle requires an active internet connection.');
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
      setLeaveError(
        e?.response?.data?.error?.message || 'Could not leave Care Circle. Please try again.',
      );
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
        title="Care Circle"
        subtitle="Your support network, your choices."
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
              <SettingsHeading>{loading || loadError ? 'Your connections' : joined ? circleName || 'Your Care Circle' : pendingReq ? 'Request sent' : 'Independent care'}</SettingsHeading>
              <SettingsText muted>{loading ? 'Checking your connection…' : loadError ? 'Status unavailable' : joined ? 'Connected to a Care Circle' : pendingReq ? 'Waiting for approval' : 'Not connected to a Care Circle'}</SettingsText>
            </View>
          </View>
          {loading ? (
            <ActivityIndicator color={p.accent} />
          ) : loadError ? (
            <>
              <SettingsNotice error message={loadError} />
              <SettingsButton secondary label="Try again" onPress={() => void load()} />
            </>
          ) : joined ? (
            <>
              <SettingsDivider />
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

            </>
          ) : (
            <SettingsText muted>
              You can connect with family or a caregiver whenever you are ready.
            </SettingsText>
          )}
        </SettingsCard>

        <SettingsCard>
          <SettingsHeading>My independence</SettingsHeading>
          {careMode === null ? (
            <SettingsText muted>Care management status unavailable.</SettingsText>
          ) : (
            <>
              {infoRow('calendar-outline', 'My routines', canManageOwnRoutines ? 'I manage my routines' : 'Managed by my care network')}
              <SettingsDivider />
              {infoRow('search-outline', 'Finding caregivers', canFindCaregivers ? 'I can find caregivers' : 'Managed by my care network')}
              <SettingsText muted>You can still view and complete your daily routines.</SettingsText>
              {canSelfUpdateCapabilities ? (
                <SettingsButton secondary icon="options-outline" label="Change my preferences" onPress={openEditCapabilities} />
              ) : joined || careMode === 'ASSISTED' || onboardingSource === 'FAMILY' ? (
                <SettingsNotice message="Routine and caregiver search permissions in an active Care Circle require an agreed Care Circle change. Location sharing remains under your direct control." />
              ) : null}
            </>
          )}
        </SettingsCard>

        {!loading &&
          !loadError &&
          !joined &&
          (pendingReq ? (
            <SettingsCard>
              <View className="flex-row items-center gap-2"><Ionicons name="time-outline" size={24} color={p.accent}/><SettingsHeading>Waiting for approval</SettingsHeading></View>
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
              <View className="flex-row items-center gap-2"><Ionicons name="key-outline" size={24} color={p.accent}/><SettingsHeading>Join a Care Circle</SettingsHeading></View>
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
                editable={!submitting && !isOfflineMode}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="– – – – – –"
                placeholderTextColor={p.muted}
                className="min-h-[60px] text-center font-inter-semibold text-[24px] tracking-widest border rounded-[14px] px-3"
                style={{ backgroundColor: p.soft, borderColor: p.border, color: p.text }}
              />
              <SettingsButton
                label="Check code"
                icon="arrow-forward-outline"
                disabled={code.length !== 6 || submitting || isOfflineMode}
                busy={checking}
                onPress={() => void verify()}
              />
              {error && <SettingsNotice error message={error} />}
              {invite && <SettingsButton secondary label="Review join request" onPress={() => { Keyboard.dismiss(); setJoinOpen(true); }} />}
            </SettingsCard>
          ))}
        {!loading && !loadError && !isOfflineMode && joined && circleId && (
          <SettingsCard>
            <SettingsHeading>Membership</SettingsHeading>
            <SettingsText muted>You can leave your Care Circle if your care arrangements change.</SettingsText>
            <SettingsButton secondary danger icon="log-out-outline" label="Leave Care Circle" onPress={() => { setLeaveError(null); setLeaveConfirmOpen(true); }} />
          </SettingsCard>
        )}
      </SettingsPage>

      <Modal visible={joinOpen && !!invite} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => { if (!requestRef.current) setJoinOpen(false); }}>
        <SafeAreaView edges={['top','bottom','left','right']} style={{flex:1,backgroundColor:p.bg}}>
          <View style={{padding:16,gap:6,borderBottomWidth:1,borderColor:p.border}}>
            <Text accessibilityRole="header" className="font-inter-semibold text-[26px]" style={{color:p.text}}>Request to join</Text>
            <SettingsText muted>Code verified · Review your preferences</SettingsText>
          </View>
          <ScrollView style={{flex:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:16,width:'100%',maxWidth:640,alignSelf:'center'}}>
            {invite && <>
                  <SettingsNotice message="Joining a Care Circle connects you with a support network after approval. Review the organizer and choose your preferences before requesting to join." />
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

            </>}
          </ScrollView>
          <View style={{padding:16,gap:8,backgroundColor:p.surface,borderTopWidth:1,borderColor:p.border}}>
            {error && <SettingsNotice error message={error}/>}
            <SettingsButton label="Request to join" disabled={!canSubmitJoin} busy={submitting} onPress={() => void join()}/>
            <SettingsButton secondary label="Back to code" disabled={submitting} onPress={() => setJoinOpen(false)}/>
          </View>
        </SafeAreaView>
      </Modal>

      <Modal visible={editingCaps} animationType="slide" presentationStyle="fullScreen" onRequestClose={closePreferences}>
        <SafeAreaView edges={['top','bottom','left','right']} style={{flex:1, backgroundColor:p.bg}}>
          <View className="px-4 py-4 gap-2" style={{borderBottomWidth:1,borderColor:p.border}}>
            <Text accessibilityRole="header" className="font-inter-semibold text-[26px] leading-[34px]" style={{color:p.text}}>My preferences</Text>
            <SettingsText muted>Choose what you want to manage yourself.</SettingsText>
          </View>
          <ScrollView style={{flex:1}} contentContainerStyle={{padding:16,gap:16,width:'100%',maxWidth:640,alignSelf:'center'}} showsVerticalScrollIndicator={false}>
            <RetainedCapabilitiesFields value={draftCaps} onChange={setDraftCaps} disabled={savingCaps || isOfflineMode || !canSelfUpdateCapabilities} />
            {isOfflineMode && <SettingsNotice message="Reconnect to save your preferences." />}
          </ScrollView>
          <View style={{backgroundColor:p.surface,borderTopWidth:1,borderColor:p.border,padding:16}}>
            <View className="gap-2" style={{width:'100%',maxWidth:640,alignSelf:'center'}}>
              {capsError && <SettingsNotice error message={capsError}/>}
              <SettingsButton icon="checkmark-outline" label="Save preferences" busy={savingCaps} disabled={!capsChanged || !canSelfUpdateCapabilities || careMode === null || draftCaps.manageOwnRoutines === null || draftCaps.findCaregivers === null} onPress={() => void saveCapabilities()} />
              <SettingsButton secondary label="Cancel" disabled={savingCaps} onPress={closePreferences} />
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
