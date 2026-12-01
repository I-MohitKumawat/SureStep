/**
 * SureStep — src/screens/family/CareCirclePermissionsScreen.tsx
 * Screen for Care Circle Owner to delegate canonical care permissions to a member.
 *
 * The 4 canonical delegatable permissions:
 *   1. Manage Member Permissions
 *   2. Manage Caregiver Relationships
 *   3. Search/Request Caregivers
 *   4. Manage Patient Memories
 *
 * Safe Zone management and Incident Resolution are non-delegable Owner-only capabilities.
 */
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { FamilyStackParams } from '../../types/navigation.types';
import {
  listCircleMembers,
  listCirclePatients,
  MANAGE_ROUTINES_PERMISSION,
  updateMemberPermissions,
  type CircleMember,
  type CirclePatient,
} from '../../services/careCircleService';
import { useFamilyContext } from '../../context/FamilyContext';
import { useAuth } from '../../context/AuthContext';
import { C } from '../../theme/colors';
import { F } from '../../theme/fonts';

type Props = NativeStackScreenProps<FamilyStackParams, 'CareCirclePermissionsScreen'>;

interface PermissionItem {
  key: string;
  title: string;
  description: string;
}

const DELEGATABLE_PERMISSIONS: PermissionItem[] = [
  {
    key: 'Search/Request Caregivers',
    title: 'Search & Request Caregivers',
    description: 'Allows searching for verified caregivers and posting care schedule requests.',
  },
  {
    key: 'Manage Caregiver Relationships',
    title: 'Manage Caregiver Contracts',
    description: 'Allows approving care proposals, setting assignments, and managing care agreements.',
  },
  {
    key: 'Manage Patient Memories',
    title: 'Manage Cherished Memories',
    description: 'Allows adding, editing, and deleting photos, videos, and stories for the patient.',
  },
  {
    key: 'Manage Member Permissions',
    title: 'Delegate Circle Permissions',
    description: 'Allows modifying access permissions for non-owner members of this circle.',
  },
  {
    key: MANAGE_ROUTINES_PERMISSION,
    title: 'Manage routines',
    description: 'Allows creating, editing, pausing, resuming, and removing routine definitions.',
  },
];

export const CareCirclePermissionsScreen: React.FC<Props> = ({ route, navigation }) => {
  const insets = useSafeAreaInsets();
  const { circleId, memberId, memberName } = route.params;
  const { user } = useAuth();
  const { isOwner, hasPermission, careCircle, patients: contextPatients } = useFamilyContext();

  const actorMember = careCircle.find((m) => m.user_id === user?.id);
  const canManage = isOwner || hasPermission('Manage Member Permissions');
  const isSelf = actorMember?.id === memberId;
  const canEdit = canManage && !isSelf;
  const actorPermissions = isOwner
    ? DELEGATABLE_PERMISSIONS.map((item) => item.key)
    : actorMember?.permissions ?? [];

  /**
   * A delegated manager may only toggle permissions they hold themselves and can
   * never grant or revoke `Manage Member Permissions` (Owner-controlled).
   */
  const canToggle = (permissionKey: string) => {
    if (!canEdit) return false;
    if (isOwner) return true;
    if (permissionKey === 'Manage Member Permissions') return false;
    return actorPermissions.includes(permissionKey);
  };

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [targetMember, setTargetMember] = useState<CircleMember | null>(null);
  const [circlePatients, setCirclePatients] = useState<CirclePatient[]>(contextPatients);
  const [routinePatientIds, setRoutinePatientIds] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    const fetchMember = async () => {
      try {
        const [members, pts] = await Promise.all([
          listCircleMembers(circleId),
          contextPatients.length > 0 ? Promise.resolve(contextPatients) : listCirclePatients(circleId),
        ]);
        const target = members.find((m) => m.id === memberId) ?? null;
        if (active) {
          setCirclePatients(pts);
          setTargetMember(target);
          if (target) {
            setPermissions(target.permissions || []);
            const scopedIds = target.routine_patient_ids ?? [];
            setRoutinePatientIds(scopedIds);
          }
        }
      } catch (err) {
        console.warn('Failed to load member permissions:', err);
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchMember();
    return () => {
      active = false;
    };
  }, [circleId, memberId, contextPatients]);

  const togglePermission = (permKey: string) => {
    const isCaregiverTarget =
      targetMember?.role_in_circle === 'CAREGIVER' ||
      targetMember?.user_global_role === 'CAREGIVER';
    if (
      permKey === MANAGE_ROUTINES_PERMISSION &&
      isCaregiverTarget &&
      !permissions.includes(MANAGE_ROUTINES_PERMISSION) &&
      circlePatients.length === 0
    ) {
      Alert.alert(
        'No Patients in Circle',
        'Add a patient to this Care Circle before granting "Manage routines" to a caregiver.'
      );
      return;
    }

    setPermissions((prev) => {
      const removing = prev.includes(permKey);
      if (permKey === MANAGE_ROUTINES_PERMISSION) {
        if (removing) {
          setRoutinePatientIds([]);
        } else if (circlePatients.length === 1) {
          setRoutinePatientIds([circlePatients[0].id]);
        } else {
          // Multi-patient Circle: require explicit patient selection instead of auto-granting all
          setRoutinePatientIds((current) => current.filter((id) => circlePatients.some((p) => p.id === id)));
        }
      }
      return removing ? prev.filter((p) => p !== permKey) : [...prev, permKey];
    });
  };

  const toggleRoutinePatient = (patientId: string) => {
    setRoutinePatientIds((prev) => {
      const next = prev.includes(patientId)
        ? prev.filter((id) => id !== patientId)
        : [...prev, patientId];
      if (next.length === 0) {
        setPermissions((p) => p.filter((k) => k !== MANAGE_ROUTINES_PERMISSION));
      } else if (!permissions.includes(MANAGE_ROUTINES_PERMISSION)) {
        setPermissions((p) => [...p, MANAGE_ROUTINES_PERMISSION]);
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!canManage) {
      Alert.alert('Not allowed', 'You need "Manage Member Permissions" to change this member\'s access.');
      return;
    }
    if (isSelf) {
      Alert.alert('Not allowed', 'You cannot modify your own permissions.');
      return;
    }
    const isCaregiverTarget =
      targetMember?.role_in_circle === 'CAREGIVER' ||
      targetMember?.user_global_role === 'CAREGIVER';
    const hasManageRoutines = permissions.includes(MANAGE_ROUTINES_PERMISSION);
    if (isCaregiverTarget && hasManageRoutines && circlePatients.length > 0 && routinePatientIds.length === 0) {
      Alert.alert('Select a Patient', 'Choose at least one patient for routine management permission.');
      return;
    }
    try {
      setSaving(true);
      const effectiveRoutinePatientIds =
        hasManageRoutines && isCaregiverTarget && circlePatients.length > 0
          ? routinePatientIds
          : hasManageRoutines
            ? []
            : [];
      await updateMemberPermissions(circleId, memberId, permissions, {
        routinePatientIds: hasManageRoutines ? effectiveRoutinePatientIds : undefined,
      });
      Alert.alert('Permissions Updated', `Permissions for ${memberName} have been updated.`);
      navigation.goBack();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to update permissions.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="arrow-back" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Member Permissions</Text>
          <Text style={styles.headerSubtitle}>Configure access for {memberName}</Text>
        </View>
        <TouchableOpacity
          style={[styles.saveHeaderBtn, saving && { opacity: 0.6 }]}
          onPress={handleSave}
          disabled={saving || loading || !canEdit}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#0E7A67" />
          ) : (
            <Text style={[styles.saveHeaderText, !canEdit && { opacity: 0.4 }]}>Save</Text>
          )}
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#0E7A67" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 40 }]}
          showsVerticalScrollIndicator={false}
        >
          {/* Authority Notice Card */}
          <View style={styles.noticeCard}>
            <Ionicons name="information-circle-outline" size={20} color="#0E7A67" />
            <Text style={styles.noticeCardText}>
              {isOwner
                ? 'Safe Zone configuration and emergency incident resolution are non-delegable and remain exclusive to the Care Circle Owner.'
                : isSelf
                ? 'You cannot modify your own permissions. Ask the Circle Owner to make changes.'
                : !canManage
                ? 'You need "Manage Member Permissions" to change this member\'s access.'
                : 'You can only delegate permissions you hold yourself. "Manage Member Permissions" is controlled by the Circle Owner.'}
            </Text>
          </View>

          {/* Permissions Toggles List */}
          <View style={styles.permList}>
            {DELEGATABLE_PERMISSIONS.map((item) => {
              const isEnabled = permissions.includes(item.key);
              const editable = canToggle(item.key);
              return (
                <View key={item.key}>
                  <View style={[styles.permItem, !editable && { opacity: 0.55 }]}>
                    <View style={styles.permTextWrap}>
                      <Text style={styles.permTitle}>{item.title}</Text>
                      <Text style={styles.permDesc}>{item.description}</Text>
                    </View>
                    <Switch
                      value={isEnabled}
                      onValueChange={() => togglePermission(item.key)}
                      disabled={!editable}
                      trackColor={{ false: '#E5E0D8', true: '#0E7A67' }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                  {item.key === MANAGE_ROUTINES_PERMISSION &&
                    isEnabled &&
                    (targetMember?.role_in_circle === 'CAREGIVER' || targetMember?.user_global_role === 'CAREGIVER') &&
                    circlePatients.length >= 1 && (
                      <View style={{ paddingHorizontal: 16, paddingBottom: 12, backgroundColor: '#FAF8F5' }}>
                        <Text style={[styles.permDesc, { marginBottom: 8, fontFamily: F.semiBold }]}>
                          Applies to patient(s):
                        </Text>
                        {circlePatients.map((pt) => {
                          const checked = routinePatientIds.includes(pt.id);
                          return (
                            <View
                              key={pt.id}
                              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}
                            >
                              <Text style={styles.permTitle}>{pt.name}</Text>
                              <Switch
                                value={checked}
                                onValueChange={() => toggleRoutinePatient(pt.id)}
                                disabled={!editable}
                                trackColor={{ false: '#E5E0D8', true: '#0E7A67' }}
                                thumbColor="#FFFFFF"
                              />
                            </View>
                          );
                        })}
                      </View>
                    )}
                </View>
              );
            })}
          </View>

          {/* Primary Save Button */}
          <TouchableOpacity
            style={[styles.saveBtn, (saving || !canEdit) && { opacity: 0.7 }]}
            onPress={handleSave}
            disabled={saving || !canEdit}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.saveBtnText}>Save Permissions</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF8F5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E0D8',
    backgroundColor: '#FAF8F5',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E5E0D8',
  },
  headerTitleWrap: {
    flex: 1,
    marginLeft: 12,
  },
  headerTitle: {
    fontFamily: F.bold,
    fontSize: 18,
    color: '#161E1C',
  },
  headerSubtitle: {
    fontFamily: F.regular,
    fontSize: 13,
    color: '#52605D',
    marginTop: 2,
  },
  saveHeaderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  saveHeaderText: {
    fontFamily: F.semiBold,
    fontSize: 15,
    color: '#0E7A67',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#EBF5F3',
    borderRadius: 12,
    padding: 14,
    gap: 10,
    marginBottom: 20,
  },
  noticeCardText: {
    fontFamily: F.regular,
    fontSize: 13,
    color: '#0E7A67',
    flex: 1,
    lineHeight: 18,
  },
  permList: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E0D8',
    overflow: 'hidden',
    marginBottom: 24,
  },
  permItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0ECE4',
  },
  permTextWrap: {
    flex: 1,
    marginRight: 12,
  },
  permTitle: {
    fontFamily: F.semiBold,
    fontSize: 15,
    color: '#161E1C',
    marginBottom: 4,
  },
  permDesc: {
    fontFamily: F.regular,
    fontSize: 12,
    color: '#52605D',
    lineHeight: 17,
  },
  saveBtn: {
    backgroundColor: '#0E7A67',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontFamily: F.bold,
    fontSize: 16,
    color: '#FFFFFF',
  },
});
