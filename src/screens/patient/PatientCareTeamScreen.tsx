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
import { useAppTranslation } from '../../i18n';
import { translateApiError } from '../../i18n/errorMap';
import { formatRoleLabel } from '../../constants/careTaxonomy';

type Nav = NativeStackNavigationProp<PatientStackParams>;

type CareRelationshipEndReason =
  | 'CARE_NO_LONGER_REQUIRED'
  | 'FAMILY_TAKING_OVER'
  | 'FOUND_DIFFERENT_CARE'
  | 'CAREGIVER_NOT_A_GOOD_FIT'
  | 'SCHEDULE_CHANGED'
  | 'CAREGIVER_REQUESTED_END'
  | 'OTHER';

const END_REASON_KEYS: CareRelationshipEndReason[] = [
  'CARE_NO_LONGER_REQUIRED',
  'FAMILY_TAKING_OVER',
  'FOUND_DIFFERENT_CARE',
  'CAREGIVER_NOT_A_GOOD_FIT',
  'SCHEDULE_CHANGED',
  'CAREGIVER_REQUESTED_END',
  'OTHER',
];

export const PatientCareTeamScreen: React.FC = () => {
  const { t } = useAppTranslation('patient');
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
        setError(t('careTeamScreen.loadError'));
      }
    }
  }, [user?.id, reloadCaregivers, t]);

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
      setEndError(t('careTeamScreen.identifyRelError'));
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
      setEndError(translateApiError(e, t, 'patient:careTeamScreen.endCareError'));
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
        title={t('careTeamScreen.title')}
        subtitle={t('careTeamScreen.subtitle')}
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
              label={t('careTeamScreen.findCaregiverBtn')}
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
            label={t('careTeamScreen.careRequestsBtn')}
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

        <SettingsHeading>{t('careTeamScreen.currentCareHeading')}</SettingsHeading>
        {loading && active.length === 0 ? (
          <ActivityIndicator color={p.accent} />
        ) : active.length === 0 ? (
          <SettingsCard>
            <SettingsText muted>{t('careTeamScreen.emptyCurrentCare')}</SettingsText>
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
                      {c.professional_role
                        ? formatRoleLabel(c.professional_role)
                        : c.specialty || t('careTeamScreen.caregiverFallback')}
                    </SettingsText>
                    <SettingsText muted>
                      {pending
                        ? t('careTeamScreen.requestPending')
                        : rel || c.status === 'NOTICE_PERIOD'
                          ? t('careTeamScreen.departureNoticeActive')
                          : t('careTeamScreen.connected')}
                    </SettingsText>
                  </View>
                </View>
                {rel && (
                  <SettingsNotice
                    message={
                      rel.notice_expires_at
                        ? t('careTeamScreen.noticeEndsOn', { date: formatDate(rel.notice_expires_at) })
                        : t('careTeamScreen.noticeRecorded')
                    }
                  />
                )}
                <SettingsButton
                  secondary
                  label={t('careTeamScreen.viewProfile')}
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
                      label={t('careTeamScreen.endCareBtn')}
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

        <SettingsHeading>{t('careTeamScreen.careHistoryHeading')}</SettingsHeading>
        {history.length === 0 ? (
          <SettingsCard>
            <SettingsText muted>{t('careTeamScreen.emptyCareHistory')}</SettingsText>
          </SettingsCard>
        ) : (
          history.map((r) => (
            <SettingsCard key={r.id}>
              <View className="flex-row items-center gap-3">
                <SettingsAvatar name={r.caregiver_name} uri={r.photo_url} />
                <View className="flex-1">
                  <SettingsHeading>{r.caregiver_name}</SettingsHeading>
                  <SettingsText muted>
                    {r.ended_at ? t('careTeamScreen.endedOn', { date: formatDate(r.ended_at) }) : t('careTeamScreen.endedFallback')}
                  </SettingsText>
                </View>
              </View>
              <SettingsText muted>
                {r.termination_reason && END_REASON_KEYS.includes(r.termination_reason as CareRelationshipEndReason)
                  ? (t as any)(`careTeamScreen.reasons.${r.termination_reason}`)
                  : r.termination_reason || t('careTeamScreen.relationshipEndedFallback')}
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
              <SettingsHeading>{t('careTeamScreen.endCareModalTitle', { name: selected?.name || '' })}</SettingsHeading>
              <SettingsNotice message={t('careTeamScreen.endCareWarning')} />
              <SettingsText>{t('careTeamScreen.chooseReason')}</SettingsText>
              {END_REASON_KEYS.map((reasonKey) => (
                <SettingsChoice
                  key={reasonKey}
                  label={(t as any)(`careTeamScreen.reasons.${reasonKey}`)}
                  selected={reason === reasonKey}
                  disabled={busy}
                  onPress={() => setReason(reasonKey)}
                />
              ))}
              <SettingsText muted>{t('careTeamScreen.notesOptional')}</SettingsText>
              <TextInput
                accessibilityLabel={t('careTeamScreen.notesA11y')}
                value={notes}
                onChangeText={setNotes}
                maxLength={500}
                multiline
                editable={!busy}
                placeholder={t('careTeamScreen.notesPlaceholder')}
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
                label={t('careTeamScreen.confirmEndCare')}
                disabled={!reason || !canManage}
                busy={busy}
                onPress={() => void end()}
              />
              <SettingsButton secondary label={t('common:actions.cancel')} disabled={busy} onPress={close} />
            </ScrollView>
          </View>
        </KeyboardAwareModalContainer>
      </Modal>
    </>
  );
};
