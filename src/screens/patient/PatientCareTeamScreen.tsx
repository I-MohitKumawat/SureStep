import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Modal, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../../hooks/useAuth';
import { useCaregiver } from '../../hooks/useCaregiver';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import {
  resolveCircleIdForPatient,
  listCircleCaregivers,
  listCircleMembers,
  terminateCaregiverRelationship,
  type CaregiverRelationship,
} from '../../services/careCircleService';
import type { CaregiverListing } from '../../types/caregiverListing.types';
import type { PatientStackParams } from '../../types/navigation.types';
import { formatDate } from '../../utils/dateUtils';
import {
  SettingsPage,
  SettingsCard,
  SettingsHeading,
  SettingsText,
  SettingsAvatar,
  SettingsButton,
  SettingsNotice,
  SettingsChoice,
  useSettingsPalette,
} from '../../components/patient/settings/PatientSettingsUI';
import { KeyboardAwareModalContainer, useKeyboardScrollIntoView } from '../../components/shared/KeyboardAwareContainer';

type Nav = NativeStackNavigationProp<PatientStackParams>;

type CareRelationshipEndReason =
  | 'CARE_NO_LONGER_REQUIRED'
  | 'FAMILY_TAKING_OVER'
  | 'FOUND_DIFFERENT_CARE'
  | 'CAREGIVER_NOT_A_GOOD_FIT'
  | 'SCHEDULE_CHANGED'
  | 'CAREGIVER_REQUESTED_END'
  | 'OTHER';

const END_REASON_OPTIONS: { reason: CareRelationshipEndReason; label: string; desc: string }[] = [
  {
    reason: 'CARE_NO_LONGER_REQUIRED',
    label: 'Care No Longer Required',
    desc: 'Patient care needs have reduced or concluded',
  },
  {
    reason: 'FAMILY_TAKING_OVER',
    label: 'Family Taking Over Care',
    desc: 'Family members will handle daily care routines',
  },
  {
    reason: 'FOUND_DIFFERENT_CARE',
    label: 'Found Different Care Provider',
    desc: 'Transitioning to another caregiver or facility',
  },
  {
    reason: 'CAREGIVER_NOT_A_GOOD_FIT',
    label: 'Not a Good Fit',
    desc: 'Compatibility or care style mismatch',
  },
  {
    reason: 'SCHEDULE_CHANGED',
    label: 'Schedule Changed',
    desc: 'Timing, shift, or availability conflict',
  },
  {
    reason: 'CAREGIVER_REQUESTED_END',
    label: 'Caregiver Requested End',
    desc: 'Arrangement concluded at caregiver request',
  },
  {
    reason: 'OTHER',
    label: 'Other Reason',
    desc: 'Other circumstances (specify in notes below)',
  },
];

export const PatientCareTeamScreen: React.FC = () => {
  const p = useSettingsPalette();
  const navigation = useNavigation<Nav>();
  const { user } = useAuth();
  const { canFindCaregivers } = usePatientCareMode();
  const { caregivers, loading, reloadCaregivers } = useCaregiver();

  const [circleId, setCircleId] = useState<string | null>(null);
  const [relationships, setRelationships] = useState<CaregiverRelationship[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CaregiverListing | null>(null);
  const [reason, setReason] = useState<CareRelationshipEndReason | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  const seq = useRef(0);
  const endRef = useRef(false);

  const load = useCallback(async () => {
    const token = ++seq.current;
    setCanManage(false);
    setError(null);
    if (!user?.id) return;

    try {
      const [id] = await Promise.all([
        resolveCircleIdForPatient(user.id, { throwOnError: true }),
        reloadCaregivers(true),
      ]);
      if (token !== seq.current) return;
      setCircleId(id);
      if (!id) {
        setRelationships([]);
        return;
      }

      const [rels, members] = await Promise.all([
        listCircleCaregivers(id, { throwOnError: true }),
        listCircleMembers(id, { throwOnError: true }),
      ]);
      if (token !== seq.current) return;

      setRelationships(rels.filter((r) => r.assignments?.some((a) => a.patient_id === user.id)));
      const me = members.find((m) => m.user_id === user.id);
      setCanManage(
        Boolean(me && (me.is_owner || me.permissions?.includes('Manage Caregiver Relationships'))),
      );
    } catch {
      if (token === seq.current) {
        setError('Could not check your care team.');
      }
    }
  }, [user?.id, reloadCaregivers]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        seq.current++;
      };
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const close = () => {
    if (endRef.current) return;
    setSelected(null);
    setReason(null);
    setNotes('');
    setEndError(null);
  };
  const modalScrollProps = useKeyboardScrollIntoView();

  const end = async () => {
    if (!selected || !reason || !circleId || !canManage || endRef.current) return;
    const id = selected.relationshipId || selected.relationship_id;
    if (!id) {
      setEndError('Care relationship could not be identified.');
      return;
    }
    endRef.current = true;
    setBusy(true);
    setEndError(null);
    try {
      await terminateCaregiverRelationship(circleId, id, {
        reason,
        notes: notes.trim() || undefined,
      });
      setSelected(null);
      await load();
    } catch (e: any) {
      setEndError(
        e?.response?.data?.error?.message ||
          e?.response?.data?.message ||
          'Could not end care. Please try again.',
      );
    } finally {
      endRef.current = false;
      setBusy(false);
    }
  };

  const active = caregivers.filter((c) =>
    ['ACTIVE', 'CONFIRMED', 'NOTICE_PERIOD', 'PENDING'].includes((c.status || '').toUpperCase()),
  );
  const history = relationships.filter((r) => r.status === 'TERMINATED');

  return (
    <>
      <SettingsPage
        title="Care team"
        subtitle="Current and previous care arrangements."
        patientId={user?.id || null}
        onBack={() => navigation.goBack()}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={p.accent}
            colors={[p.accent]}
          />
        }
      >
        <SettingsCard>
          {canFindCaregivers && (
            <SettingsButton
              label="Find a caregiver"
              icon="search-outline"
              onPress={() =>
                navigation.navigate('CareDiscoveryScreen', {
                  targetPatientId: user?.id,
                  targetPatientName: user?.name,
                })
              }
            />
          )}
          <SettingsButton
            secondary
            label="Care requests"
            onPress={() =>
              navigation.navigate('CareRequestsListScreen', {
                initialTab: 'ALL',
                targetPatientId: user?.id,
                targetPatientName: user?.name,
              })
            }
          />
        </SettingsCard>

        {error && <SettingsNotice error message={error} />}

        <SettingsHeading>Current care</SettingsHeading>
        {loading && active.length === 0 ? (
          <ActivityIndicator color={p.accent} />
        ) : active.length === 0 ? (
          <SettingsCard>
            <SettingsText muted>No current care arrangements are listed.</SettingsText>
          </SettingsCard>
        ) : (
          active.map((c) => {
            const rel = relationships.find(
              (r) => r.caregiver_id === c.id && r.status === 'NOTICE_PERIOD',
            );
            const pending = c.status === 'PENDING';
            return (
              <SettingsCard key={c.id}>
                <View className="flex-row items-center gap-3">
                  <SettingsAvatar name={c.name} uri={c.photoUrl || c.profile_photo_url} />
                  <View className="flex-1 gap-1">
                    <SettingsHeading>{c.name}</SettingsHeading>
                    <SettingsText muted>
                      {c.professional_role || c.specialty || 'Caregiver'}
                    </SettingsText>
                    <SettingsText muted>
                      {pending
                        ? 'Request pending'
                        : rel || c.status === 'NOTICE_PERIOD'
                          ? 'Departure notice active'
                          : 'Connected'}
                    </SettingsText>
                  </View>
                </View>
                {rel && (
                  <SettingsNotice
                    message={
                      rel.notice_expires_at
                        ? `Notice period ends on ${formatDate(rel.notice_expires_at)}.`
                        : 'A departure notice has been recorded.'
                    }
                  />
                )}
                <SettingsButton
                  secondary
                  label="View profile"
                  onPress={() =>
                    navigation.navigate('CaregiverProfileScreen', {
                      source: 'TEAM',
                      caregiver: c,
                      targetPatientId: user?.id,
                      targetPatientName: user?.name,
                    })
                  }
                />
                {canManage &&
                  !pending &&
                  Boolean(c.relationshipId || c.relationship_id) && (
                    <SettingsButton
                      secondary
                      danger
                      label="End care"
                      onPress={() => {
                        setReason(null);
                        setNotes('');
                        setEndError(null);
                        setSelected(c);
                      }}
                    />
                  )}
              </SettingsCard>
            );
          })
        )}

        <SettingsHeading>Care history</SettingsHeading>
        {history.length === 0 ? (
          <SettingsCard>
            <SettingsText muted>No previous care arrangements are listed.</SettingsText>
          </SettingsCard>
        ) : (
          history.map((r) => (
            <SettingsCard key={r.id}>
              <View className="flex-row items-center gap-3">
                <SettingsAvatar name={r.caregiver_name} uri={r.photo_url} />
                <View className="flex-1">
                  <SettingsHeading>{r.caregiver_name}</SettingsHeading>
                  <SettingsText muted>
                    {r.ended_at ? `Ended ${formatDate(r.ended_at)}` : 'Ended'}
                  </SettingsText>
                </View>
              </View>
              <SettingsText muted>
                {END_REASON_OPTIONS.find((o) => o.reason === r.termination_reason)?.label ||
                  r.termination_reason ||
                  'Relationship ended'}
              </SettingsText>
              {!!r.termination_notes && <SettingsText>{r.termination_notes}</SettingsText>}
            </SettingsCard>
          ))
        )}
      </SettingsPage>

      <Modal visible={selected !== null} transparent animationType="fade" onRequestClose={close}>
        <KeyboardAwareModalContainer
          className="justify-center px-4 py-8"
          style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
        >
          <View
            accessibilityViewIsModal
            className="w-full max-w-[500px] self-center rounded-[20px] overflow-hidden"
            style={{ backgroundColor: p.surface, maxHeight: '90%' }}
          >
            <ScrollView
              ref={modalScrollProps.scrollRef}
              onScroll={modalScrollProps.onScroll}
              scrollEventThrottle={modalScrollProps.scrollEventThrottle}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 16, gap: 12 }}
            >
              <SettingsHeading>End care with {selected?.name}?</SettingsHeading>
              <SettingsNotice message="This ends the care relationship and may revoke access for every assigned patient in this circle. Confirm that ending the arrangement is appropriate." />
              <SettingsText>Choose a reason</SettingsText>
              {END_REASON_OPTIONS.map((o) => (
                <SettingsChoice
                  key={o.reason}
                  label={o.label}
                  selected={reason === o.reason}
                  disabled={busy}
                  onPress={() => setReason(o.reason)}
                />
              ))}
              <SettingsText muted>Notes (optional)</SettingsText>
              <TextInput
                accessibilityLabel="End care notes"
                value={notes}
                onChangeText={setNotes}
                maxLength={500}
                multiline
                editable={!busy}
                placeholder="Handover details"
                placeholderTextColor={p.muted}
                className="min-h-[90px] rounded-[12px] border p-3 font-inter-regular text-[14px]"
                style={{
                  backgroundColor: p.soft,
                  borderColor: p.border,
                  color: p.text,
                  textAlignVertical: 'top',
                }}
              />
              {endError && <SettingsNotice error message={endError} />}
              <SettingsButton
                danger
                label="Confirm end care"
                disabled={!reason || !canManage}
                busy={busy}
                onPress={() => void end()}
              />
              <SettingsButton secondary label="Cancel" disabled={busy} onPress={close} />
            </ScrollView>
          </View>
        </KeyboardAwareModalContainer>
      </Modal>
    </>
  );
};
