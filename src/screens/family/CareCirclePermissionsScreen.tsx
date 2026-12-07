import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FamilyStackParams } from '../../types/navigation.types';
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

type Props = NativeStackScreenProps<FamilyStackParams, 'CareCirclePermissionsScreen'>;
const strict = { throwOnError: true } as const;
const options = [
  { key: 'Manage Member Permissions', title: 'Manage member permissions', desc: 'Delegate permissions to other members.' },
  { key: 'Manage Caregiver Relationships', title: 'Manage caregiver relationships', desc: 'Manage care arrangements and assignments.' },
  { key: 'Search/Request Caregivers', title: 'Find caregivers', desc: 'Search and send care requests.' },
  { key: 'Manage Patient Memories', title: 'Manage memories', desc: 'Share, edit and remove patient memories.' },
  { key: MANAGE_ROUTINES_PERMISSION, title: 'Manage routines', desc: 'Create, edit, pause and remove routines.' },
];

export const CareCirclePermissionsScreen: React.FC<Props> = ({ route, navigation }) => {
  const { circleId, memberId, memberName } = route.params;
  const p = useCirclePalette();
  const insets = useSafeAreaInsets();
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
    } catch {
      if (id === seq.current && !background) {
        setError('Could not load member permissions.');
      }
    } finally {
      if (id === seq.current && !background) setLoading(false);
    }
  }, [circleId, memberId, user?.id]);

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
        Alert.alert('No eligible assigned patients', 'Assign this caregiver to an active patient before granting Manage Routines.');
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
      Alert.alert('Unable to save', e?.response?.data?.error?.message || e?.message || 'Check your access and try again.');
    } finally {
      lock.current = false;
      setSaving(false);
    }
  };

  const displayOptions = caregiver ? options.filter((item) => item.key === MANAGE_ROUTINES_PERMISSION) : options;

  return (
    <View className="flex-1" style={{ backgroundColor: p.bg }}>
      <CircleHeader title="Permissions" onBack={() => navigation.goBack()} />
      {loading ? (
        <View className="p-[16px]"><CircleState loading message="Loading permissions…" /></View>
      ) : error || !target ? (
        <View className="p-[16px]"><CircleState message={error || 'Member unavailable.'} retry={() => void load(false)} /></View>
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
                  ? 'Patients retain autonomy and personal location consent controls. Delegated Care Circle administration permissions do not apply to Patient accounts.'
                  : !canEdit
                    ? 'You can view these permissions, but cannot edit them.'
                    : owner
                      ? 'Choose only the access this member needs.'
                      : 'You can delegate only authority you hold. Owner-controlled permissions are locked.'}
              </CircleText>
            </CircleCard>

            {staleNotice ? (
              <CircleCard>
                <CircleText kind="danger">Permissions changed on the server while you were editing. Unsaved changes are preserved.</CircleText>
                <CircleButton label="Reload latest permissions" variant="secondary" onPress={() => { dirtyRef.current = false; void load(false); }} />
              </CircleCard>
            ) : null}

            {isPatientTarget ? null : (
              <>
                <CircleText kind="section">{caregiver ? 'Patient care access' : 'Delegated access'}</CircleText>
                {caregiver ? (
                  <CircleCard>
                    <CircleText kind="label">Care relationship access (read-only)</CircleText>
                    <CircleText kind="caption">
                      Caregivers can view and sign off care only for actively assigned patients (including valid notice periods). Circle admin and memory permissions cannot be delegated to caregivers.
                    </CircleText>
                  </CircleCard>
                ) : null}

                {displayOptions.map((item) => {
                  const checked = permissions.includes(item.key);
                  const editable = canToggle(item.key) && !(caregiver && item.key === MANAGE_ROUTINES_PERMISSION && lockedScope);
                  return (
                    <CircleCard key={item.key}>
                      <View className="flex-row items-center gap-[10px]">
                        <View className="flex-1 gap-[4px]">
                          <CircleText kind="label">{item.title}</CircleText>
                          <CircleText kind="caption">{item.desc}</CircleText>
                          {!editable ? <CircleText kind="caption">Read only</CircleText> : null}
                        </View>
                        <Switch
                          accessibilityLabel={item.title}
                          value={checked}
                          disabled={!editable}
                          onValueChange={(v) => toggle(item.key, v)}
                          trackColor={{ false: p.border, true: p.button }}
                          thumbColor="#FFFFFF"
                        />
                      </View>
                      {caregiver && item.key === MANAGE_ROUTINES_PERMISSION && checked ? (
                        <View className="gap-[10px] rounded-[14px] p-[12px]" style={{ backgroundColor: p.soft }}>
                          <CircleText kind="label">Choose assigned patients</CircleText>
                          <CircleText kind="caption">
                            This grant applies only to actively assigned patients you select. No patient is selected automatically.
                          </CircleText>
                          {eligiblePatients.length === 0 ? (
                            <CircleText>No active patient assignments yet for this caregiver.</CircleText>
                          ) : (
                            eligiblePatients.map((pt) => (
                              <View key={pt.id} className="flex-row items-center gap-[10px]">
                                <View className="flex-1"><CircleText>{pt.name}</CircleText></View>
                                <Switch
                                  accessibilityLabel={`Manage routines for ${pt.name}`}
                                  value={scopes.includes(pt.id)}
                                  disabled={!canScope(pt.id)}
                                  onValueChange={(v) => togglePatient(pt.id, v)}
                                  trackColor={{ false: p.border, true: p.button }}
                                  thumbColor="#FFFFFF"
                                />
                              </View>
                            ))
                          )}
                          {invalidScope ? <CircleText kind="danger">Choose at least one assigned patient to save.</CircleText> : null}
                          {lockedScope ? <CircleText kind="caption">Some existing grants are outside your authority and cannot be changed here.</CircleText> : null}
                        </View>
                      ) : null}
                    </CircleCard>
                  );
                })}
              </>
            )}

            <CircleCard>
              <CircleText kind="label">Owner-only actions</CircleText>
              <CircleText>Safe Zone management, ownership transfer, and incident resolution remain restricted to eligible Circle Owners.</CircleText>
            </CircleCard>
          </ScrollView>

          {canEdit ? (
            <View className="border-t px-[16px] pt-[12px]" style={{ backgroundColor: p.surface, borderColor: p.border, paddingBottom: Math.max(insets.bottom, 12) }}>
              <CircleButton
                label={saving ? 'Saving…' : 'Save permissions'}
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
