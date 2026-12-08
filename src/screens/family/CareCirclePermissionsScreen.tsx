import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { FamilyStackParams } from '../../types/navigation.types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useFamilyContext } from '../../context/FamilyContext';
import {
  getCareCircleDetails,
  listCircleCaregivers,
  listCircleMembers,
  listCirclePatients,
  MANAGE_ROUTINES_PERMISSION,
  updateMemberPermissions,
  type CaregiverRelationship,
  type CircleMember,
  type CirclePatient,
} from '../../services/careCircleService';
import { getSocket } from '../../services/socketClient';
import { CircleAvatar, CircleButton, CircleCard, CircleHeader, CircleState, CircleText, roleLabel, useCirclePalette } from '../../components/care-circle/CircleUI';
import { useAppTranslation } from '../../i18n';
import { translateApiError } from '../../i18n/errorMap';

type Props = NativeStackScreenProps<any>;
const strict = { throwOnError: true } as const;
const OPTION_DEFS = [
  { key: 'Manage Member Permissions', i18nKey: 'manageMemberPermissions' },
  { key: 'Manage Caregiver Relationships', i18nKey: 'manageCaregiverRelationships' },
  { key: 'Search/Request Caregivers', i18nKey: 'searchRequestCaregivers' },
  { key: 'Manage Patient Memories', i18nKey: 'managePatientMemories' },
  { key: MANAGE_ROUTINES_PERMISSION, i18nKey: 'manageRoutines' },
] as const;

export const CareCirclePermissionsScreen: React.FC<Props> = ({ route, navigation }) => {
  const { circleId, memberId, memberName } = (route.params ?? {}) as FamilyStackParams['CareCirclePermissionsScreen'];
  const p = useCirclePalette();
  const insets = useSafeAreaInsets();
  const { t } = useAppTranslation(['careCircle', 'common', 'errors']);
  const { user } = useAuth();
  const { reloadFamilyData } = useFamilyContext();

  const [actor, setActor] = useState<CircleMember | null>(null);
  const [owner, setOwner] = useState(false);
  const [target, setTarget] = useState<CircleMember | null>(null);
  const [patients, setPatients] = useState<CirclePatient[]>([]);
  const [caregivers, setCaregivers] = useState<CaregiverRelationship[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [scopes, setScopes] = useState<string[]>([]);
  const [initial, setInitial] = useState<{ permissions: string[]; scopes: string[] }>({ permissions: [], scopes: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [staleNotice, setStaleNotice] = useState(false);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const seq = useRef(0);
  const dirtyRef = useRef(false);

  const isPatientTarget = target?.user_global_role === 'PATIENT';
  const caregiver = !isPatientTarget && (target?.user_global_role === 'CAREGIVER' || target?.role_in_circle === 'CAREGIVER');
  const family = target?.user_global_role === 'FAMILY';
  const canEdit =
    !!actor &&
    !!target &&
    !target.is_owner &&
    target.role_in_circle !== 'OWNER' &&
    target.user_id !== user?.id &&
    !isPatientTarget &&
    (family || caregiver) &&
    (owner || !!actor.permissions?.includes('Manage Member Permissions'));

  const eligiblePatients = useMemo(() => {
    if (!caregiver || !target?.user_id) return patients;
    const assignedIds = new Set<string>();
    for (const rel of caregivers) {
      if (rel.caregiver_id !== target.user_id) continue;
      if (rel.status !== 'ACTIVE' && rel.status !== 'NOTICE_PERIOD') continue;
      for (const assign of rel.assignments || []) {
        if (assign.is_active && assign.patient_id) {
          assignedIds.add(assign.patient_id);
        }
      }
    }
    return patients.filter((pt) => assignedIds.has(pt.id));
  }, [caregiver, target?.user_id, caregivers, patients]);

  const canToggle = (key: string) =>
    canEdit &&
    !saving &&
    (owner || (key !== 'Manage Member Permissions' && !!actor?.permissions?.includes(key))) &&
    (!caregiver || key === MANAGE_ROUTINES_PERMISSION);

  const canScope = (id: string) =>
    canToggle(MANAGE_ROUTINES_PERMISSION) &&
    eligiblePatients.some((pt) => pt.id === id) &&
    (owner ||
      !!actor?.routine_patient_ids?.includes(id) ||
      !!actor?.permission_records?.some((r) => r.permission_name === MANAGE_ROUTINES_PERMISSION && (!r.patient_id || r.patient_id === id)));

  const load = useCallback(async (background = false) => {
    const id = ++seq.current;
    if (!background) {
      setLoading(true);
      setError('');
    }
    try {
      const [c, ms, pts, cgs] = await Promise.all([
        getCareCircleDetails(circleId, strict),
        listCircleMembers(circleId, strict),
        listCirclePatients(circleId, strict),
        listCircleCaregivers(circleId).catch(() => [] as CaregiverRelationship[]),
      ]);
      const me = ms.find((m) => m.user_id === user?.id);
      const t = ms.find((m) => m.id === memberId);
      if (!c || c.id !== circleId || !me || !t) throw new Error('Member access unavailable');
      if (id !== seq.current) return;

      const keys = [...(t.permissions || [])];
      const ids = [...(t.routine_patient_ids || [])];
      setActor(me);
      setOwner(c.owner_id === user?.id);
      setTarget({ ...t, is_owner: t.is_owner || t.user_id === c.owner_id });
      setPatients(pts);
      setCaregivers(cgs);

      if (background && dirtyRef.current) {
        setStaleNotice(true);
      } else {
        setPermissions(keys);
        setScopes(ids);
        setInitial({ permissions: keys, scopes: ids });
        setStaleNotice(false);
      }
    } catch (e: any) {
      if (id === seq.current && !background) {
        setError(translateApiError(e, t, 'careCircle:permissions.loadError'));
      }
    } finally {
      if (id === seq.current && !background) setLoading(false);
    }
  }, [circleId, memberId, t, user?.id]);

  useFocusEffect(useCallback(() => {
    void load(false);
    return () => { seq.current++; };
  }, [load]));

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onChanged = (payload: any) => {
      if (payload?.circleId && payload.circleId !== circleId) return;
      void load(true);
    };
    const events = ['circle:permissions_changed', 'relationship:change', 'circle:member_removed', 'circle:ownership_transferred'];
    events.forEach((ev) => socket.on(ev, onChanged));
    return () => { events.forEach((ev) => socket.off(ev, onChanged)); };
  }, [circleId, load]);

  const enabled = permissions.includes(MANAGE_ROUTINES_PERMISSION);
  const equal = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  const dirty = !equal(permissions, initial.permissions) || !equal(scopes, initial.scopes);
  dirtyRef.current = dirty;

  const lockedScope = caregiver && !owner && scopes.some((id) => !canScope(id));
  const toggle = (key: string, value: boolean) => {
    if (!canToggle(key)) return;
    if (key === MANAGE_ROUTINES_PERMISSION && caregiver) {
      if (!value && lockedScope) return;
      if (value && !eligiblePatients.some((pt) => canScope(pt.id))) {
        Alert.alert(t('careCircle:permissions.noEligiblePatientsTitle'), t('careCircle:permissions.noEligiblePatientsBody'));
        return;
      }
      if (!value) setScopes([]);
    }
    setPermissions((old) => (value ? [...new Set([...old, key])] : old.filter((x) => x !== key)));
  };
  const togglePatient = (id: string, value: boolean) => {
    if (!canScope(id)) return;
    setScopes((old) => (value ? [...new Set([...old, id])] : old.filter((x) => x !== id)));
  };
  const invalidScope = caregiver && enabled && (scopes.length === 0 || scopes.some((id) => !eligiblePatients.some((pt) => pt.id === id)));

  const save = async () => {
    if (!canEdit || !dirty || invalidScope || lock.current || error) return;
    lock.current = true;
    setSaving(true);
    try {
      await updateMemberPermissions(circleId, memberId, permissions, {
        routinePatientIds: caregiver && enabled ? scopes : undefined,
      });
      setInitial({ permissions: [...permissions], scopes: [...scopes] });
      dirtyRef.current = false;
      setStaleNotice(false);
      await reloadFamilyData().catch(() => {});
      navigation.goBack();
    } catch (e: any) {
      Alert.alert(t('careCircle:permissions.saveFailedTitle'), translateApiError(e, t, 'careCircle:permissions.saveFailedBody'));
    } finally {
      lock.current = false;
      setSaving(false);
    }
  };

  const displayOptions = caregiver ? OPTION_DEFS.filter((item) => item.key === MANAGE_ROUTINES_PERMISSION) : OPTION_DEFS;

  return (
    <View className="flex-1" style={{ backgroundColor: p.bg }}>
      <CircleHeader title={t('careCircle:permissions.screenTitle')} onBack={() => navigation.goBack()} />
      {loading ? (
        <View className="p-[16px]"><CircleState loading message={t('careCircle:permissions.loading')} /></View>
      ) : error || !target ? (
        <View className="p-[16px]"><CircleState message={error || t('careCircle:permissions.memberUnavailable')} retry={() => void load(false)} /></View>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }}>
            <CircleCard>
              <View className="flex-row gap-[12px] items-center">
                <CircleAvatar name={target.name || memberName} uri={target.photo_url} />
                <View className="flex-1">
                  <CircleText kind="section">{target.name || memberName}</CircleText>
                  <CircleText kind="caption">{roleLabel(target.user_global_role || target.role_in_circle)}</CircleText>
                </View>
              </View>
              <CircleText>
                {isPatientTarget
                  ? t('careCircle:permissions.patientAutonomyNote')
                  : !canEdit
                    ? t('careCircle:permissions.viewOnlyNote')
                    : owner
                      ? t('careCircle:permissions.ownerEditNote')
                      : t('careCircle:permissions.delegateEditNote')}
              </CircleText>
            </CircleCard>

            {staleNotice ? (
              <CircleCard>
                <CircleText kind="danger">{t('careCircle:permissions.staleNotice')}</CircleText>
                <CircleButton label={t('careCircle:permissions.reloadLatest')} variant="secondary" onPress={() => { dirtyRef.current = false; void load(false); }} />
              </CircleCard>
            ) : null}

            {isPatientTarget ? null : (
              <>
                <CircleText kind="section">{caregiver ? t('careCircle:permissions.patientCareAccessSection') : t('careCircle:permissions.delegatedAccessSection')}</CircleText>
                {caregiver ? (
                  <CircleCard>
                    <CircleText kind="label">{t('careCircle:permissions.careRelAccessTitle')}</CircleText>
                    <CircleText kind="caption">
                      {t('careCircle:permissions.careRelAccessBody')}
                    </CircleText>
                  </CircleCard>
                ) : null}

                {displayOptions.map((item) => {
                  const checked = permissions.includes(item.key);
                  const editable = canToggle(item.key) && !(caregiver && item.key === MANAGE_ROUTINES_PERMISSION && lockedScope);
                  const itemTitle = t(`careCircle:permissions.options.${item.i18nKey}.title`);
                  const itemDesc = t(`careCircle:permissions.options.${item.i18nKey}.desc`);
                  return (
                    <CircleCard key={item.key}>
                      <View className="flex-row items-center gap-[10px]">
                        <View className="flex-1 gap-[4px]">
                          <CircleText kind="label">{itemTitle}</CircleText>
                          <CircleText kind="caption">{itemDesc}</CircleText>
                          {!editable ? <CircleText kind="caption">{t('careCircle:permissions.readOnlyLabel')}</CircleText> : null}
                        </View>
                        <Switch
                          accessibilityLabel={itemTitle}
                          value={checked}
                          disabled={!editable}
                          onValueChange={(v) => toggle(item.key, v)}
                          trackColor={{ false: p.border, true: p.button }}
                          thumbColor="#FFFFFF"
                        />
                      </View>
                      {caregiver && item.key === MANAGE_ROUTINES_PERMISSION && checked ? (
                        <View className="gap-[10px] rounded-[14px] p-[12px]" style={{ backgroundColor: p.soft }}>
                          <CircleText kind="label">{t('careCircle:permissions.chooseAssignedPatients')}</CircleText>
                          <CircleText kind="caption">
                            {t('careCircle:permissions.chooseAssignedPatientsDesc')}
                          </CircleText>
                          {eligiblePatients.length === 0 ? (
                            <CircleText>{t('careCircle:permissions.noActiveAssignments')}</CircleText>
                          ) : (
                            eligiblePatients.map((pt) => (
                              <View key={pt.id} className="flex-row items-center gap-[10px]">
                                <View className="flex-1"><CircleText>{pt.name}</CircleText></View>
                                <Switch
                                  accessibilityLabel={t('careCircle:permissions.manageRoutinesForA11y', { name: pt.name })}
                                  value={scopes.includes(pt.id)}
                                  disabled={!canScope(pt.id)}
                                  onValueChange={(v) => togglePatient(pt.id, v)}
                                  trackColor={{ false: p.border, true: p.button }}
                                  thumbColor="#FFFFFF"
                                />
                              </View>
                            ))
                          )}
                          {invalidScope ? <CircleText kind="danger">{t('careCircle:permissions.selectAtLeastOnePatient')}</CircleText> : null}
                          {lockedScope ? <CircleText kind="caption">{t('careCircle:permissions.lockedScopeHint')}</CircleText> : null}
                        </View>
                      ) : null}
                    </CircleCard>
                  );
                })}
              </>
            )}

            <CircleCard>
              <CircleText kind="label">{t('careCircle:permissions.ownerOnlyActionsTitle')}</CircleText>
              <CircleText>{t('careCircle:permissions.ownerOnlyActionsBody')}</CircleText>
            </CircleCard>
          </ScrollView>

          {canEdit ? (
            <View className="border-t px-[16px] pt-[12px]" style={{ backgroundColor: p.surface, borderColor: p.border, paddingBottom: Math.max(insets.bottom, 12) }}>
              <CircleButton
                label={saving ? t('common:actions.saving') : t('careCircle:permissions.savePermissions')}
                icon="checkmark-outline"
                busy={saving}
                disabled={!dirty || invalidScope}
                onPress={() => void save()}
              />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
};
