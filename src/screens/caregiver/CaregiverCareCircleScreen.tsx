import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Modal,
  Alert,
  Clipboard,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { RAvatar } from '../../components/ui/RoleUI';
import { useRolePalette } from '../../theme/rolePalette';
import { ScreenContainer } from '../../components/shared/ScreenContainer';
import type { CaregiverStackParams } from '../../types/navigation.types';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import {
  resolveCircleIdForPatient,
  listCircleMembers,
  generateCircleInvite,
  getActiveCircleInvite,
  revokeActiveCircleInvite,
  type CircleMember,
} from '../../services/careCircleService';
import { useAuth } from '../../context/AuthContext';
import { getSocket } from '../../services/socketClient';

type Props = NativeStackScreenProps<CaregiverStackParams, 'CaregiverCareCircleScreen'>;

export const CaregiverCareCircleScreen: React.FC<Props> = ({ route, navigation }) => {
  const C = useScreenColors('CAREGIVER');
  const p = useRolePalette('CAREGIVER');
  const styles = makeStyles(C);

  const { patientId, patientName } = route.params;
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState<'members' | 'invites'>('members');
  const [circleId, setCircleId] = useState<string | null>(null);
  const [members, setMembers] = useState<CircleMember[]>([]);
  const [invite, setInvite] = useState<{ code: string; expires_at: string } | null>(null);
  const [canManageMembers, setCanManageMembers] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  // Modal states
  const [genModalVisible, setGenModalVisible] = useState(false);
  const [newInvite, setNewInvite] = useState<{ code: string; expires_at: string } | null>(null);
  const loadSeqRef = useRef(0);

  const loadData = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const resolvedCircleId = await resolveCircleIdForPatient(patientId, { throwOnError: true });
      if (seq !== loadSeqRef.current) return;
      setCircleId(resolvedCircleId);
      if (!resolvedCircleId) {
        setMembers([]);
        setInvite(null);
        setCanManageMembers(false);
        setActiveTab('members');
        return;
      }

      const memberRows = await listCircleMembers(resolvedCircleId, { throwOnError: true });
      if (seq !== loadSeqRef.current) return;
      setMembers(memberRows);

      const myMembership = memberRows.find((member) => member.user_id === user?.id);
      const canManage =
        user?.role !== 'CAREGIVER' &&
        Boolean(
          myMembership?.is_owner ||
            myMembership?.permissions?.includes('Manage Member Permissions'),
        );
      setCanManageMembers(canManage);

      if (canManage) {
        const activeInvite = await getActiveCircleInvite(resolvedCircleId);
        if (seq !== loadSeqRef.current) return;
        setInvite(activeInvite);
      } else {
        setInvite(null);
        setActiveTab('members');
      }
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      console.error('[CaregiverCareCircle] Failed to load data:', err);
      setMembers([]);
      setInvite(null);
      setCanManageMembers(false);
      Alert.alert('Error', 'Failed to load Care Circle members.');
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [patientId, user?.id, user?.role]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const handleRelationshipChange = (data: any) => {
      console.log('[CaregiverCareCircleScreen] relationship:change event received', data);
      void loadData();
    };

    const circleEvents = [
      'relationship:change',
      'circle:membership_changed',
      'circle:permissions_changed',
      'circle:member_removed',
      'circle:member_left',
      'circle:ownership_transferred',
      'circle:terminated',
    ];
    circleEvents.forEach((ev) => socket.on(ev, handleRelationshipChange));

    return () => {
      circleEvents.forEach((ev) => socket.off(ev, handleRelationshipChange));
    };
  }, [loadData]);

  const handleGenerate = async () => {
    if (!circleId) return;
    setGenerating(true);
    try {
      const created = await generateCircleInvite(circleId);
      if (created.code) {
        setNewInvite(created);
        setInvite(created);
      }
    } catch (err) {
      console.error('[CaregiverCareCircle] Generate failed:', err);
      Alert.alert('Error', 'Failed to generate invite code.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async () => {
    if (!circleId) return;
    Alert.alert(
      'Revoke Invite Code',
      'Are you sure you want to revoke the active invite code? It will immediately become inactive.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            try {
              await revokeActiveCircleInvite(circleId);
              setInvite(null);
              setNewInvite(null);
              Alert.alert('Success', 'Invite code has been revoked.');
            } catch (err) {
              console.error('[CaregiverCareCircle] Revoke failed:', err);
              Alert.alert('Error', 'Failed to revoke invite code.');
            }
          },
        },
      ]
    );
  };

  const handleCopyCode = (code: string) => {
    Clipboard.setString(code);
    Alert.alert('Copied', 'Invite code copied to clipboard!');
  };

  const isExpired = (expiresAt: string) => new Date(expiresAt).getTime() < Date.now();

  return (
    <ScreenContainer edges={['top', 'bottom']} style={styles.screen}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color={C.textPrimary} />
        </Pressable>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>{patientName}'s Care Circle</Text>
          <Text style={styles.headerSubtitle}>People supporting this patient</Text>
        </View>
      </View>

      {/* Tabs */}
      <View style={styles.tabBar}>
        <Pressable
          style={[styles.tabItem, activeTab === 'members' && styles.tabItemActive]}
          onPress={() => setActiveTab('members')}
        >
          <Ionicons
            name="people-outline"
            size={18}
            color={activeTab === 'members' ? C.primary : '#6B7280'}
            style={{ marginRight: 6 }}
          />
          <Text style={[styles.tabLabel, activeTab === 'members' && styles.tabLabelActive]}>Members</Text>
        </Pressable>
        {canManageMembers ? (
          <Pressable
            style={[styles.tabItem, activeTab === 'invites' && styles.tabItemActive]}
            onPress={() => setActiveTab('invites')}
          >
            <Ionicons
              name="key-outline"
              size={18}
              color={activeTab === 'invites' ? C.primary : '#6B7280'}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.tabLabel, activeTab === 'invites' && styles.tabLabelActive]}>Invite Codes</Text>
          </Pressable>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={C.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {activeTab === 'members' ? (
            <>
              {members.length === 0 ? (
                <Text style={styles.emptyText}>No members linked to this Care Circle yet.</Text>
              ) : (
                members.map((member) => (
                  <View key={member.id} style={styles.memberCard}>
                    <RAvatar p={p} name={member.name || "Member"} uri={member.photo_url} size={48}/>
                    <View style={styles.memberInfo}>
                      <Text style={styles.memberName}>{member.name}</Text>
                      <Text style={styles.memberRole}>
                        {member.is_owner
                          ? 'Circle Owner'
                          : member.role_in_circle === 'CAREGIVER'
                            ? 'Professional Caregiver'
                            : 'Circle Member'}
                      </Text>
                    </View>
                    <View style={[styles.statusBadge, styles.statusBadgeActive]}>
                      <Text style={[styles.statusBadgeText, styles.statusBadgeTextActive]}>
                        {member.is_owner ? 'owner' : member.role_in_circle.toLowerCase()}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </>
          ) : (
            <>
              {!canManageMembers ? (
                <Text style={styles.emptyText}>
                  Only the Circle Owner or a member with Manage Member Permissions can invite people to this Care Circle.
                </Text>
              ) : (
                <>
                  {/* Generate Invite Button */}
                  <Pressable
                    style={styles.generateButton}
                    onPress={() => {
                      setNewInvite(null);
                      setGenModalVisible(true);
                    }}
                  >
                    <Ionicons name="add" size={20} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.generateButtonText}>Generate Invite Code</Text>
                  </Pressable>

                  {!invite ? (
                    <Text style={styles.emptyText}>No active invite code.</Text>
                  ) : (
                    <View style={styles.codeCard}>
                      <View style={styles.codeHeader}>
                        <Text style={styles.codeVal}>{invite.code}</Text>
                        <View style={[styles.codeBadge, isExpired(invite.expires_at) ? styles.codeExpired : styles.codeActive]}>
                          <Text style={[styles.codeBadgeText, isExpired(invite.expires_at) ? styles.codeTextExpired : styles.codeTextActive]}>
                            {isExpired(invite.expires_at) ? 'Expired' : 'Active'}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.codeDetails}>
                        <Text style={styles.detailText}>
                          Expires:{' '}
                          <Text style={styles.detailVal}>
                            {new Date(invite.expires_at).toLocaleDateString()}
                          </Text>
                        </Text>
                      </View>

                      <View style={styles.codeActions}>
                        <Pressable
                          style={styles.iconButton}
                          onPress={() => handleCopyCode(invite.code)}
                        >
                          <Ionicons name="copy-outline" size={16} color="#4B5563" />
                          <Text style={styles.iconButtonText}>Copy</Text>
                        </Pressable>
                        {!isExpired(invite.expires_at) && (
                          <Pressable
                            style={[styles.iconButton, styles.revokeBtn]}
                            onPress={handleRevoke}
                          >
                            <Ionicons name="trash-outline" size={16} color="#DC2626" />
                            <Text style={[styles.iconButtonText, styles.revokeText]}>Revoke</Text>
                          </Pressable>
                        )}
                      </View>
                    </View>
                  )}
                </>
              )}
            </>
          )}
        </ScrollView>
      )}

      {/* Modal: Generate Invite Code */}
      <Modal
        visible={genModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setGenModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Generate Invite</Text>
              <Pressable onPress={() => setGenModalVisible(false)}>
                <Ionicons name="close" size={24} color="#6B7280" />
              </Pressable>
            </View>

            {newInvite ? (
              <View style={styles.inviteResultContainer}>
                <Text style={styles.inviteResultSubtitle}>Share this 6-digit invitation code privately:</Text>
                
                <Text style={styles.inviteBigCode}>{newInvite.code}</Text>

                <Text style={styles.inviteExpiryNote}>
                  Expires on {new Date(newInvite.expires_at).toLocaleString()}
                </Text>

                <Pressable
                  style={styles.modalPrimaryBtn}
                  onPress={() => handleCopyCode(newInvite.code)}
                >
                  <Text style={styles.modalPrimaryBtnText}>Copy Code</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.inviteFormContainer}>
                <Text style={styles.formLabel}>
                  Generate a 6-digit Care Circle invitation. The applicant requests to join and a member with Manage Member Permissions decides whether to accept.
                </Text>

                <Pressable
                  style={[styles.modalPrimaryBtn, generating && { opacity: 0.8 }]}
                  onPress={handleGenerate}
                  disabled={generating}
                >
                  {generating ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalPrimaryBtnText}>Generate Invite</Text>
                  )}
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const makeStyles = (C:ScreenColors) => StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: C.surfaceAlt,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: C.surface,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  backButton: {
    padding: 4,
    marginRight: 12,
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: C.textPrimary,
    fontFamily: F.bold,
  },
  headerSubtitle: {
    fontSize: 13,
    color: C.textSecondary,
    fontFamily: F.regular,
    marginTop: 2,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: C.primary,
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: C.textSecondary,
    fontFamily: F.semiBold,
  },
  tabLabelActive: {
    color: C.accent,
  },
  scrollContent: {
    padding: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    textAlign: 'center',
    color: C.textMuted,
    fontFamily: F.regular,
    marginTop: 32,
    fontSize: 15,
  },
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surface,
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  memberAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  memberAvatarText: {
    color: C.accent,
    fontSize: 16,
    fontWeight: '700',
    fontFamily: F.bold,
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 16,
    fontWeight: '600',
    color: C.textPrimary,
    fontFamily: F.semiBold,
  },
  memberRole: {
    fontSize: 13,
    color: C.textSecondary,
    fontFamily: F.regular,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeActive: {
    backgroundColor: C.safe,
  },
  statusBadgePending: {
    backgroundColor: '#FEF3C7',
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: F.semiBold,
  },
  statusBadgeTextActive: {
    color: C.safeText,
  },
  statusBadgeTextPending: {
    color: '#D97706',
  },
  generateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.primary,
    paddingVertical: 14,
    borderRadius: 12,
    marginBottom: 16,
  },
  generateButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    fontFamily: F.semiBold,
  },
  codeCard: {
    backgroundColor: C.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  codeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: C.surfaceAlt,
    paddingBottom: 10,
    marginBottom: 10,
  },
  codeVal: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 2,
    color: C.accent,
    fontFamily: F.bold,
  },
  codeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  codeBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    fontFamily: F.semiBold,
  },
  codeActive: {
    backgroundColor: '#E0F2FE',
  },
  codeTextActive: {
    color: '#0369A1',
  },
  codeUsed: {
    backgroundColor: C.safe,
  },
  codeTextUsed: {
    color: C.safeText,
  },
  codeExpired: {
    backgroundColor: C.surfaceAlt,
  },
  codeTextExpired: {
    color: C.textSecondary,
  },
  codeDetails: {
    marginBottom: 12,
  },
  detailText: {
    fontSize: 13,
    color: C.textSecondary,
    fontFamily: F.regular,
    marginBottom: 4,
  },
  detailVal: {
    color: C.textBody,
    fontWeight: '500',
    fontFamily: F.medium,
  },
  codeActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: C.surfaceAlt,
    paddingTop: 10,
  },
  iconButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginLeft: 8,
    borderWidth: 1,
    borderColor: C.border,
  },
  iconButtonText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#4B5563',
    fontFamily: F.medium,
    marginLeft: 4,
  },
  revokeBtn: {
    borderColor: '#FCA5A5',
  },
  revokeText: {
    color: C.error,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.4)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: C.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: C.textPrimary,
    fontFamily: F.bold,
  },
  inviteFormContainer: {
    marginTop: 8,
  },
  formLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: C.textBody,
    fontFamily: F.semiBold,
    marginBottom: 12,
  },
  roleSelectCard: {
    backgroundColor: C.surfaceAlt,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: C.border,
  },
  roleSelectCardActive: {
    borderColor: C.primary,
    backgroundColor: C.primaryLight,
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  radioCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#9CA3AF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  radioCircleActive: {
    borderColor: C.primary,
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.primary,
  },
  roleLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: C.textBody,
    fontFamily: F.semiBold,
  },
  roleLabelActive: {
    color: C.accent,
  },
  roleDesc: {
    fontSize: 12,
    color: C.textSecondary,
    fontFamily: F.regular,
    marginLeft: 26,
  },
  modalPrimaryBtn: {
    backgroundColor: C.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  modalPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    fontFamily: F.semiBold,
  },
  inviteResultContainer: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  inviteResultSubtitle: {
    fontSize: 14,
    color: '#4B5563',
    fontFamily: F.regular,
    textAlign: 'center',
    marginBottom: 16,
  },
  inviteBigCode: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: 6,
    color: C.accent,
    fontFamily: F.bold,
    textAlign: 'center',
    marginBottom: 16,
  },
  qrContainer: {
    padding: 8,
    backgroundColor: C.surface,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    marginBottom: 16,
  },
  inviteExpiryNote: {
    fontSize: 12,
    color: C.textSecondary,
    fontFamily: F.regular,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 12,
  },
});
