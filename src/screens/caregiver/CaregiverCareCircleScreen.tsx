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
  getCareCircleDetails,
  leaveCareCircle,
  listCircleMembers,
  generateCircleInvite,
  getActiveCircleInvite,
  revokeActiveCircleInvite,
  type CareCircle,
  type CircleMember,
} from '../../services/careCircleService';
import { useAuth } from '../../context/AuthContext';
import { getSocket } from '../../services/socketClient';
import { useAppTranslation } from '../../i18n';
import { formatLocalizedDate, formatLocalizedDateTime } from '../../i18n/formatting';

type Props = NativeStackScreenProps<CaregiverStackParams, 'CaregiverCareCircleScreen'>;

export const CaregiverCareCircleScreen: React.FC<Props> = ({ route, navigation }) => {
  const { t } = useAppTranslation('caregiver');
  const C = useScreenColors('CAREGIVER');
  const p = useRolePalette('CAREGIVER');
  const styles = makeStyles(C);

  const { circleId: paramCircleId, patientId, patientName } = route.params || {};
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState<'members' | 'invites'>('members');
  const [circleId, setCircleId] = useState<string | null>(paramCircleId ?? null);
  const [circleDetails, setCircleDetails] = useState<CareCircle | null>(null);
  const [members, setMembers] = useState<CircleMember[]>([]);
  const [invite, setInvite] = useState<{ code: string; expires_at: string } | null>(null);
  const [canManageMembers, setCanManageMembers] = useState(false);
  const [isCircleOwner, setIsCircleOwner] = useState(false);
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
      const resolvedCircleId =
        paramCircleId ||
        (patientId ? await resolveCircleIdForPatient(patientId, { throwOnError: true }) : null);
      if (seq !== loadSeqRef.current) return;
      setCircleId(resolvedCircleId);
      if (!resolvedCircleId) {
        setCircleDetails(null);
        setMembers([]);
        setInvite(null);
        setCanManageMembers(false);
        setIsCircleOwner(false);
        setActiveTab('members');
        return;
      }

      const [details, memberRows] = await Promise.all([
        getCareCircleDetails(resolvedCircleId).catch(() => null),
        listCircleMembers(resolvedCircleId, { throwOnError: true }),
      ]);
      if (seq !== loadSeqRef.current) return;
      setCircleDetails(details);
      setMembers(memberRows);

      const myMembership = memberRows.find((member) => member.user_id === user?.id);
      const ownerMatch = Boolean(
        (details?.owner_id && details.owner_id === user?.id) || myMembership?.is_owner,
      );
      const canManage =
        ownerMatch ||
        (user?.role !== 'CAREGIVER' &&
          Boolean(myMembership?.permissions?.includes('Manage Member Permissions')));
      setIsCircleOwner(ownerMatch);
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
      setCircleDetails(null);
      setMembers([]);
      setInvite(null);
      setCanManageMembers(false);
      setIsCircleOwner(false);
      Alert.alert(t('common:actions.dismiss') ? t('careCircleScreen.loadError') : 'Error');
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [paramCircleId, patientId, user?.id, user?.role]);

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
      Alert.alert(t('careCircleScreen.modalTitle'), t('careCircleScreen.generateError'));
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async () => {
    if (!circleId) return;
    Alert.alert(
      t('careCircleScreen.revokeTitle'),
      t('careCircleScreen.revokeBody'),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('common:actions.revoke'),
          style: 'destructive',
          onPress: async () => {
            try {
              await revokeActiveCircleInvite(circleId);
              setInvite(null);
              setNewInvite(null);
              Alert.alert(t('careCircleScreen.revokeSuccessTitle'), t('careCircleScreen.revokeSuccessBody'));
            } catch (err) {
              console.error('[CaregiverCareCircle] Revoke failed:', err);
              Alert.alert(t('careCircleScreen.revokeTitle'), t('careCircleScreen.revokeError'));
            }
          },
        },
      ]
    );
  };

  const handleCopyCode = (code: string) => {
    Clipboard.setString(code);
    Alert.alert(t('careCircleScreen.copiedTitle'), t('careCircleScreen.copiedBody'));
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
          <Text style={styles.headerTitle}>
            {circleDetails?.name
              ? circleDetails.name
              : patientName
                ? t('careCircleScreen.patientCircleTitle', { name: patientName })
                : t('careCircleScreen.circleTitleFallback')}
          </Text>
          <Text style={styles.headerSubtitle}>
            {isCircleOwner
              ? t('careCircleScreen.youOwnSubtitle')
              : patientName
                ? t('careCircleScreen.supportingSubtitle', { name: patientName })
                : t('careCircleScreen.membersSubtitle')}
          </Text>
        </View>
      </View>

      {!loading && circleId && (isCircleOwner || canManageMembers) ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <Pressable
            onPress={() => navigation.navigate('CareCircleManageScreen', { circleId })}
            style={{
              backgroundColor: C.primary,
              borderRadius: 12,
              paddingVertical: 11,
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontFamily: F.semiBold, fontSize: 14 }}>
              {t('careCircleScreen.manageCircleBtn')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {!loading && circleId && !isCircleOwner && members.some((m) => m.user_id === user?.id) ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <Pressable
            onPress={() =>
              Alert.alert(t('careCircleScreen.leaveConfirmTitle'), t('careCircleScreen.leaveConfirmBody'), [
                { text: t('common:actions.cancel'), style: 'cancel' },
                {
                  text: t('careCircleScreen.leaveAction'),
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await leaveCareCircle(circleId);
                      navigation.goBack();
                    } catch {
                      Alert.alert(t('careCircleScreen.leaveErrorTitle'), t('common:actions.tryAgain'));
                    }
                  },
                },
              ])
            }
            style={{
              borderWidth: 1,
              borderColor: C.border,
              borderRadius: 12,
              paddingVertical: 9,
              paddingHorizontal: 14,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: C.error ?? '#B91C1C', fontFamily: F.medium, fontSize: 13 }}>
              {t('careCircleScreen.leaveBtn')}
            </Text>
          </Pressable>
        </View>
      ) : null}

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
          <Text style={[styles.tabLabel, activeTab === 'members' && styles.tabLabelActive]}>{t('careCircleScreen.membersTab')}</Text>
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
            <Text style={[styles.tabLabel, activeTab === 'invites' && styles.tabLabelActive]}>{t('careCircleScreen.invitesTab')}</Text>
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
                <Text style={styles.emptyText}>{t('careCircleScreen.noMembers')}</Text>
              ) : (
                members.map((member) => (
                  <View key={member.id} style={styles.memberCard}>
                    <RAvatar p={p} name={member.name || t('careCircleScreen.memberFallback')} uri={member.photo_url} size={48}/>
                    <View style={styles.memberInfo}>
                      <Text style={styles.memberName}>{member.name}</Text>
                      <Text style={styles.memberRole}>
                        {member.is_owner
                          ? t('careCircleScreen.roleOwner')
                          : member.role_in_circle === 'CAREGIVER'
                            ? t('careCircleScreen.roleCaregiver')
                            : t('careCircleScreen.roleMember')}
                      </Text>
                    </View>
                    <View style={[styles.statusBadge, styles.statusBadgeActive]}>
                      <Text style={[styles.statusBadgeText, styles.statusBadgeTextActive]}>
                        {member.is_owner
                          ? t('careCircleScreen.badgeOwner')
                          : (t as any)(`common:roles.${member.role_in_circle}`, {
                              defaultValue: member.role_in_circle.toLowerCase(),
                            })}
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
                  {t('careCircleScreen.invitePermissionNotice')}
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
                    <Text style={styles.generateButtonText}>{t('careCircleScreen.generateBtn')}</Text>
                  </Pressable>

                  {!invite ? (
                    <Text style={styles.emptyText}>{t('careCircleScreen.noActiveInvite')}</Text>
                  ) : (
                    <View style={styles.codeCard}>
                      <View style={styles.codeHeader}>
                        <Text style={styles.codeVal}>{invite.code}</Text>
                        <View style={[styles.codeBadge, isExpired(invite.expires_at) ? styles.codeExpired : styles.codeActive]}>
                          <Text style={[styles.codeBadgeText, isExpired(invite.expires_at) ? styles.codeTextExpired : styles.codeTextActive]}>
                            {isExpired(invite.expires_at) ? t('careCircleScreen.expired') : t('careCircleScreen.active')}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.codeDetails}>
                        <Text style={styles.detailText}>
                          {t('careCircleScreen.expiresLabel')}
                          <Text style={styles.detailVal}>
                            {formatLocalizedDate(invite.expires_at)}
                          </Text>
                        </Text>
                      </View>

                      <View style={styles.codeActions}>
                        <Pressable
                          style={styles.iconButton}
                          onPress={() => handleCopyCode(invite.code)}
                        >
                          <Ionicons name="copy-outline" size={16} color="#4B5563" />
                          <Text style={styles.iconButtonText}>{t('careCircleScreen.copy')}</Text>
                        </Pressable>
                        {!isExpired(invite.expires_at) && (
                          <Pressable
                            style={[styles.iconButton, styles.revokeBtn]}
                            onPress={handleRevoke}
                          >
                            <Ionicons name="trash-outline" size={16} color="#DC2626" />
                            <Text style={[styles.iconButtonText, styles.revokeText]}>{t('common:actions.revoke')}</Text>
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
              <Text style={styles.modalTitle}>{t('careCircleScreen.modalTitle')}</Text>
              <Pressable onPress={() => setGenModalVisible(false)}>
                <Ionicons name="close" size={24} color="#6B7280" />
              </Pressable>
            </View>

            {newInvite ? (
              <View style={styles.inviteResultContainer}>
                <Text style={styles.inviteResultSubtitle}>{t('careCircleScreen.sharePrivatePrompt')}</Text>
                
                <Text style={styles.inviteBigCode}>{newInvite.code}</Text>

                <Text style={styles.inviteExpiryNote}>
                  {t('careCircleScreen.expiresOn', { date: formatLocalizedDateTime(newInvite.expires_at) })}
                </Text>

                <Pressable
                  style={styles.modalPrimaryBtn}
                  onPress={() => handleCopyCode(newInvite.code)}
                >
                  <Text style={styles.modalPrimaryBtnText}>{t('careCircleScreen.copyCode')}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.inviteFormContainer}>
                <Text style={styles.formLabel}>
                  {t('careCircleScreen.generateDesc')}
                </Text>

                <Pressable
                  style={[styles.modalPrimaryBtn, generating && { opacity: 0.8 }]}
                  onPress={handleGenerate}
                  disabled={generating}
                >
                  {generating ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalPrimaryBtnText}>{t('careCircleScreen.generateAction')}</Text>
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
