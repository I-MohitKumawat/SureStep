/**
 * SureStep — src/screens/shared/CareRequestDetailScreen.tsx
 *
 * Detailed View & Decision Surface for Care Requests.
 * Supports:
 *  - Requester (Patient/Family) view: track status, view caregiver details, withdraw pending request
 *  - Caregiver view: privacy-safe triage pre-acceptance (firstName, approxAge, city),
 *    Accept / Decline actions, full disclosure post-acceptance.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { AuthorizedAvatarImage } from '../../components/shared/AuthorizedAvatarImage';
import { KeyboardAwareModalContainer, useKeyboardScrollIntoView } from '../../components/shared/KeyboardAwareContainer';
import { useAuth } from '../../hooks/useAuth';
import { useFamilyContext } from '../../context/FamilyContext';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import type {
  CareRequest,
  CaregiverDeclineReason,
  RequesterWithdrawReason,
} from '../../types/care.types';
import {
  DECLINE_REASON_OPTIONS,
  WITHDRAW_REASON_OPTIONS,
  SHIFT_OPTIONS,
  CAPABILITY_OPTIONS,
} from '../../types/care.types';
import {
  getCareRequestById,
  acceptCareRequest,
  declineCareRequest,
  withdrawCareRequest,
  type CareRequestError,
} from '../../services/careRequestService';
import {
  establishCaregiverRelationship,
  listCircleCaregivers,
  resolveCircleIdForPatient,
} from '../../services/careCircleService';
import { getSocket } from '../../services/socketClient';
import { useAppTranslation } from '../../i18n';
import { translateApiError } from '../../i18n/errorMap';
import { formatCapabilityLabel, formatRoleLabel, formatShiftLabel } from '../../constants/careTaxonomy';
import { formatLocalizedCurrencyInr } from '../../i18n/formatting';

type Props = NativeStackScreenProps<any, 'CareRequestDetailScreen'>;

export const CareRequestDetailScreen: React.FC<Props> = ({ route, navigation }) => {
  const { t } = useAppTranslation('marketplace');
  const C = useScreenColors();
  const styles = makeStyles(C);
  const daysShort = (t('routines:editor.daysShort', { returnObjects: true }) as string[]) || [];

  const { requestId, isCaregiverViewer: paramIsCg, onUpdated } = route.params || {};
  const { user } = useAuth();
  const { isOwner, hasPermission } = useFamilyContext();
  const patientCareMode = usePatientCareMode();

  const isCaregiverViewer = paramIsCg !== undefined ? paramIsCg : user?.role === 'CAREGIVER';
  const canWithdrawRequest =
    user?.role === 'FAMILY'
      ? isOwner || hasPermission('Search/Request Caregivers')
      : user?.role === 'PATIENT'
        ? patientCareMode.canFindCaregivers
        : false;

  const [request, setRequest] = useState<CareRequest | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [circleId, setCircleId] = useState<string | null>(null);
  const [hasCircleRel, setHasCircleRel] = useState<boolean>(false);
  const [onboardingBusy, setOnboardingBusy] = useState<boolean>(false);

  // Decline Modal State (Caregiver)
  const [declineModalVisible, setDeclineModalVisible] = useState(false);
  const [selectedDeclineReason, setSelectedDeclineReason] =
    useState<CaregiverDeclineReason>('SCHEDULE_CONFLICT');
  const [declineNotes, setDeclineNotes] = useState('');

  // Withdraw Modal State (Requester)
  const [withdrawModalVisible, setWithdrawModalVisible] = useState(false);
  const [selectedWithdrawReason, setSelectedWithdrawReason] =
    useState<RequesterWithdrawReason>('FOUND_ALTERNATIVE_CARE');
  const [withdrawNotes, setWithdrawNotes] = useState('');
  const declineScrollProps = useKeyboardScrollIntoView();
  const withdrawScrollProps = useKeyboardScrollIntoView();

  // Load Request Details
  const loadDetail = useCallback(async () => {
    if (!requestId) return;
    try {
      setLoading(true);
      setError(null);
      const req = await getCareRequestById(requestId);
      setRequest(req);
      if (req?.status === 'ACCEPTED' && req.patientId && !isCaregiverViewer) {
        const cid = await resolveCircleIdForPatient(req.patientId).catch(() => null);
        setCircleId(cid);
        if (cid) {
          const cgs = await listCircleCaregivers(cid).catch(() => []);
          setHasCircleRel(
            cgs.some((r) => r.caregiver_id === req.caregiverId && r.status !== 'TERMINATED'),
          );
        } else {
          setHasCircleRel(false);
        }
      } else {
        setCircleId(null);
        setHasCircleRel(false);
      }
    } catch (err: any) {
      console.warn('[CareRequestDetailScreen] Failed to load request:', err);
      setError(translateApiError(err, t, 'marketplace:careRequestsUi.detail.loadErrorFallback'));
    } finally {
      setLoading(false);
    }
  }, [requestId, isCaregiverViewer, t]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket || !requestId) return;

    const handleCareRequestEvent = (data: any) => {
      if (data?.requestId === requestId || data?.request?.id === requestId || !data?.requestId) {
        console.log('[CareRequestDetailScreen] Socket event received for request:', requestId);
        void loadDetail();
      }
    };

    socket.on('care_request:accepted', handleCareRequestEvent);
    socket.on('care_request:declined', handleCareRequestEvent);
    socket.on('care_request:withdrawn', handleCareRequestEvent);
    socket.on('care_request:expired', handleCareRequestEvent);
    socket.on('relationship:change', handleCareRequestEvent);

    return () => {
      socket.off('care_request:accepted', handleCareRequestEvent);
      socket.off('care_request:declined', handleCareRequestEvent);
      socket.off('care_request:withdrawn', handleCareRequestEvent);
      socket.off('care_request:expired', handleCareRequestEvent);
      socket.off('relationship:change', handleCareRequestEvent);
    };
  }, [requestId, loadDetail]);

  // ── Action Handlers ────────────────────────────────────────────────────────

  const handleAccept = async () => {
    if (!request) return;

    Alert.alert(
      t('careRequestsUi.detail.acceptConfirmTitle'),
      t('careRequestsUi.detail.acceptConfirmBody', {
        name: request.patient?.firstName || t('careRequestsUi.detail.patientFallback'),
      }),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('careRequestsUi.detail.confirmAcceptBtn'),
          style: 'default',
          onPress: async () => {
            setActionLoading(true);
            try {
              const res = await acceptCareRequest(request.id);
              setRequest(res.request);
              if (onUpdated) onUpdated();
              Alert.alert(
                t('careRequestsUi.detail.acceptedTitle'),
                t('careRequestsUi.detail.acceptedBody'),
              );
            } catch (err: any) {
              const error = err as CareRequestError;
              console.warn('[CareRequestDetailScreen] Accept failed:', error);
              Alert.alert(
                t('careRequestsUi.detail.unableToAcceptTitle'),
                translateApiError(error, t, 'marketplace:careRequestsUi.detail.acceptErrorFallback'),
              );
            } finally {
              setActionLoading(false);
            }
          },
        },
      ],
    );
  };

  const handleConfirmDecline = async () => {
    if (!request) return;
    setDeclineModalVisible(false);
    setActionLoading(true);

    try {
      const res = await declineCareRequest(request.id, {
        declineReason: selectedDeclineReason,
        responseNotes: declineNotes.trim() ? declineNotes.trim() : null,
      });
      setRequest(res.request);
      if (onUpdated) onUpdated();
      Alert.alert(t('careRequestsUi.detail.declinedTitle'), t('careRequestsUi.detail.declinedBody'));
    } catch (err: any) {
      const error = err as CareRequestError;
      console.warn('[CareRequestDetailScreen] Decline failed:', error);
      Alert.alert(
        t('careRequestsUi.detail.unableToDeclineTitle'),
        translateApiError(error, t, 'marketplace:careRequestsUi.detail.declineErrorFallback'),
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmWithdraw = async () => {
    if (!request) return;
    setWithdrawModalVisible(false);
    setActionLoading(true);

    try {
      const res = await withdrawCareRequest(request.id, {
        withdrawReason: selectedWithdrawReason,
        responseNotes: withdrawNotes.trim() ? withdrawNotes.trim() : null,
      });
      setRequest(res.request);
      if (onUpdated) onUpdated();
      Alert.alert(t('careRequestsUi.detail.withdrawnTitle'), t('careRequestsUi.detail.withdrawnBody'));
    } catch (err: any) {
      const error = err as CareRequestError;
      console.warn('[CareRequestDetailScreen] Withdraw failed:', error);
      Alert.alert(
        t('careRequestsUi.detail.unableToWithdrawTitle'),
        translateApiError(error, t, 'marketplace:careRequestsUi.detail.withdrawErrorFallback'),
      );
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <ScreenContainer edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={C.accent} />
          <Text style={styles.loadingText}>{t('careRequestsUi.detail.loading')}</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (error || !request) {
    return (
      <ScreenContainer edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
        <View style={styles.headerNav}>
          <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={C.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>{t('careRequestsUi.detail.fallbackHeaderTitle')}</Text>
          <View style={{ width: 38 }} />
        </View>
        <View style={styles.centerContainer}>
          <Ionicons name="alert-circle-outline" size={44} color="#EF4444" />
          <Text style={styles.errorTitle}>{t('careRequestsUi.detail.unavailableTitle')}</Text>
          <Text style={styles.errorSubtitle}>{error || t('careRequestsUi.detail.notFound')}</Text>
          <Pressable style={styles.retryBtn} onPress={loadDetail}>
            <Text style={styles.retryBtnText}>{t('common:actions.retry')}</Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  const isPending = request.status === 'PENDING';
  const isAccepted = request.status === 'ACCEPTED';
  const isDeclined = request.status === 'DECLINED';
  const isWithdrawn = request.status === 'WITHDRAWN';
  const isExpired = request.status === 'EXPIRED';

  // Format shift labels
  const shiftLabels = (request.requestedShifts || [])
    .map((s) => formatShiftLabel(s))
    .join(', ');

  // Format capability labels
  const capLabels = (request.requestedCapabilities || []).map((c) => formatCapabilityLabel(c));

  const resolvedDeclineReasonLabel = request.declineReason
    ? (t as any)(`careRequestsUi.declineReasons.${request.declineReason}.label`, {
        defaultValue: request.declineReason.replace(/_/g, ' '),
      })
    : t('careRequestsUi.detail.noneProvided');
  const resolvedWithdrawReasonLabel = request.withdrawReason
    ? (t as any)(`careRequestsUi.withdrawalReasons.${request.withdrawReason}.label`, {
        defaultValue: request.withdrawReason.replace(/_/g, ' '),
      })
    : t('careRequestsUi.detail.noneProvided');

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      {/* Top Header */}
      <View style={styles.headerNav}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={12}>
          <Ionicons name="arrow-back" size={22} color={C.textPrimary} />
        </Pressable>
        <View style={{ flex: 1, marginHorizontal: 12 }}>
          <Text style={styles.headerTitle}>{t('careRequestsUi.detail.headerTitle')}</Text>
          <Text style={styles.headerSub}>{t('careRequestsUi.detail.idPrefix', { id: request.id.slice(0, 8) })}</Text>
        </View>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Status Banner */}
        <View
          style={[
            styles.statusBanner,
            isPending && styles.statusBannerPending,
            isAccepted && styles.statusBannerAccepted,
            isDeclined && styles.statusBannerDeclined,
            isWithdrawn && styles.statusBannerWithdrawn,
            isExpired && styles.statusBannerExpired,
          ]}
        >
          <Ionicons
            name={
              isPending
                ? 'hourglass-outline'
                : isAccepted
                ? 'checkmark-circle'
                : isDeclined
                ? 'close-circle'
                : isWithdrawn
                ? 'remove-circle-outline'
                : 'alert-circle'
            }
            size={20}
            color={
              isPending
                ? '#92400E'
                : isAccepted
                ? '#065F46'
                : isDeclined
                ? '#991B1B'
                : isWithdrawn
                ? '#334155'
                : '#475569'
            }
            style={{ marginRight: 8 }}
          />
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.statusBannerTitle,
                isPending && { color: '#92400E' },
                isAccepted && { color: C.safeText },
                isDeclined && { color: C.error },
                isWithdrawn && { color: C.textPrimary },
                isExpired && { color: C.textSecondary },
              ]}
            >
              {isPending
                ? t('careRequestsUi.detail.bannerPendingTitle')
                : isAccepted
                ? t('careRequestsUi.detail.bannerAcceptedTitle')
                : isDeclined
                ? t('careRequestsUi.detail.bannerDeclinedTitle')
                : isWithdrawn
                ? t('careRequestsUi.detail.bannerWithdrawnTitle')
                : t('careRequestsUi.detail.bannerExpiredTitle')}
            </Text>
            <Text style={styles.statusBannerSub}>
              {isPending
                ? t('careRequestsUi.detail.bannerPendingSub')
                : isAccepted
                ? t('careRequestsUi.detail.bannerAcceptedSub')
                : isDeclined
                ? t('careRequestsUi.detail.bannerReasonSub', { reason: resolvedDeclineReasonLabel })
                : isWithdrawn
                ? t('careRequestsUi.detail.bannerReasonSub', { reason: resolvedWithdrawReasonLabel })
                : t('careRequestsUi.detail.bannerExpiredSub')}
            </Text>
          </View>
        </View>

        {/* SECTION 1: PARTY CONTEXT */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            {isCaregiverViewer ? t('careRequestsUi.detail.careRecipientSection') : t('careRequestsUi.detail.careProviderSection')}
          </Text>

          {isCaregiverViewer ? (
            /* Recipient (Triage Privacy Protected) */
            <View style={styles.partyRow}>
              <View style={styles.partyAvatarFallback}>
                <Ionicons name="person" size={24} color={C.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.partyName}>
                  {isAccepted && request.patient?.fullName
                    ? request.patient.fullName
                    : request.patient?.firstName || t('careRequestsUi.form.patientFallback')}
                </Text>
                <Text style={styles.partySub}>
                  {request.patient?.approximateAge != null
                    ? t('careRequestsUi.detail.approxAge', { age: request.patient.approximateAge })
                    : t('careRequestsUi.detail.ageUnspecified')}
                  {request.patient?.city ? ` · ${request.patient.city}` : ''}
                </Text>
                {isAccepted && request.patient?.phone && (
                  <View style={styles.unlockedContactRow}>
                    <Ionicons name="call" size={14} color="#059669" style={{ marginRight: 6 }} />
                    <Text style={styles.unlockedContactText}>{request.patient.phone}</Text>
                  </View>
                )}
                {!isAccepted && (
                  <Text style={styles.privateInfoTag}>
                    {t('careRequestsUi.detail.privacyLockedTag')}
                  </Text>
                )}
              </View>
            </View>
          ) : (
            /* Caregiver View */
            <View style={styles.partyRow}>
              <AuthorizedAvatarImage
                uri={request.caregiver?.photoUrl}
                accessibilityLabel={t('common:account.profilePhoto', {
                  name: request.caregiver?.name || t('careRequestsUi.list.caregiverFallback'),
                })}
                style={styles.partyAvatar}
                fallback={
                  <View style={styles.partyAvatarFallback}>
                    <Ionicons name="person" size={24} color={C.accent} />
                  </View>
                }
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.partyName}>{request.caregiver?.name || t('careRequestsUi.list.caregiverFallback')}</Text>
                <Text style={styles.partySub}>
                  {request.caregiver?.professionalRole
                    ? formatRoleLabel(request.caregiver.professionalRole)
                    : t('careRequestsUi.form.caregiverRoleFallback')}
                  {request.caregiver?.city ? ` · ${request.caregiver.city}` : ''}
                </Text>
                {isAccepted && request.caregiver?.phone && (
                  <View style={styles.unlockedContactRow}>
                    <Ionicons name="call" size={14} color="#059669" style={{ marginRight: 6 }} />
                    <Text style={styles.unlockedContactText}>{request.caregiver.phone}</Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Requester context if requested by family */}
          {request.requester && (
            <View style={styles.requesterContextBox}>
              <Text style={styles.requesterContextLabel}>{t('careRequestsUi.detail.initiatedByLabel')}</Text>
              <Text style={styles.requesterContextVal}>
                {request.requester.name} ({request.requester.relationshipType || t('careRequestsUi.form.familyFallback')})
              </Text>
            </View>
          )}
        </View>

        {/* SECTION 2: SCHEDULE & TIMING */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('careRequestsUi.detail.proposedScheduleSection')}</Text>

          <View style={styles.termRow}>
            <Text style={styles.termLabel}>{t('careRequestsUi.detail.scheduleTypeLabel')}</Text>
            <Text style={styles.termValue}>
              {(t as any)(`careRequestsUi.scheduleTypes.${request.scheduleType}`, {
                defaultValue: request.scheduleType.replace(/_/g, ' '),
              })}
            </Text>
          </View>

          <View style={styles.termRow}>
            <Text style={styles.termLabel}>{t('careRequestsUi.detail.startDateLabel')}</Text>
            <Text style={styles.termValue}>{request.startDate}</Text>
          </View>

          {request.endDate && (
            <View style={styles.termRow}>
              <Text style={styles.termLabel}>{t('careRequestsUi.detail.endDateLabel')}</Text>
              <Text style={styles.termValue}>{request.endDate}</Text>
            </View>
          )}

          {request.daysOfWeek && request.daysOfWeek.length > 0 && (
            <View style={styles.termRow}>
              <Text style={styles.termLabel}>{t('careRequestsUi.detail.daysLabel')}</Text>
              <Text style={styles.termValue}>
                {request.daysOfWeek
                  .map((d) => daysShort[d] || d)
                  .join(', ')}
              </Text>
            </View>
          )}

          {shiftLabels ? (
            <View style={styles.termRow}>
              <Text style={styles.termLabel}>{t('careRequestsUi.detail.requestedShiftsLabel')}</Text>
              <Text style={[styles.termValue, { flex: 1, textAlign: 'right' }]}>{shiftLabels}</Text>
            </View>
          ) : null}
        </View>

        {/* SECTION 3: RATE PROPOSAL */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('careRequestsUi.detail.proposedCompSection')}</Text>
          <View style={styles.termRow}>
            <Text style={styles.termLabel}>{t('careRequestsUi.detail.rateStructureLabel')}</Text>
            <Text style={styles.termValue}>
              {(t as any)(`careRequestsUi.rateTypes.${request.proposedRateType}`, {
                defaultValue: request.proposedRateType,
              })}
            </Text>
          </View>
          <View style={styles.termRow}>
            <Text style={styles.termLabel}>{t('careRequestsUi.detail.offeredAmountLabel')}</Text>
            <Text style={styles.rateHighlight}>
              {formatLocalizedCurrencyInr(request.proposedRateInr)} {request.proposedRateType === 'HOURLY' ? t('careRequestsUi.form.perHourSuffix') : t('careRequestsUi.form.perDaySuffix')}
            </Text>
          </View>
        </View>

        {/* SECTION 4: CARE NEEDS / CAPABILITIES */}
        {capLabels.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('careRequestsUi.detail.requestedDutiesSection')}</Text>
            <View style={styles.capsGrid}>
              {capLabels.map((lbl, idx) => (
                <View key={idx} style={styles.capBadge}>
                  <Ionicons name="checkmark" size={14} color={C.accent} style={{ marginRight: 4 }} />
                  <Text style={styles.capBadgeText}>{lbl}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* SECTION 5: CONTEXT & NOTES */}
        {request.careContextNotes && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('careRequestsUi.detail.requesterNotesSection')}</Text>
            <Text style={styles.notesText}>{request.careContextNotes}</Text>
          </View>
        )}

        {/* SECTION 6: DECISION NOTES (If responded) */}
        {request.responseNotes && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('careRequestsUi.detail.responseNotesSection')}</Text>
            <Text style={styles.notesText}>{request.responseNotes}</Text>
          </View>
        )}

        {/* SECTION 7: CARE CIRCLE ONBOARDING (For accepted requests) */}
        {!isCaregiverViewer && isAccepted && user?.role === 'FAMILY' && (isOwner || hasPermission('Manage Caregiver Relationships')) ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('careRequestsUi.detail.circleIntegrationSection')}</Text>
            {!circleId ? (
              <Text style={styles.notesText}>
                {t('careRequestsUi.detail.noCircleBody')}
              </Text>
            ) : hasCircleRel ? (
              <>
                <Text style={styles.notesText}>
                  {t('careRequestsUi.detail.hasCircleRelBody')}
                </Text>
                <Pressable
                  style={[styles.acceptBtn, { marginTop: 12 }]}
                  onPress={() => navigation.navigate('CareCircleManageScreen', { circleId })}
                >
                  <Text style={styles.acceptBtnText}>{t('careRequestsUi.detail.manageAssignmentsBtn')}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.notesText}>
                  {t('careRequestsUi.detail.onboardBody')}
                </Text>
                <Pressable
                  style={[styles.acceptBtn, { marginTop: 12 }, onboardingBusy && { opacity: 0.6 }]}
                  disabled={onboardingBusy}
                  onPress={async () => {
                    if (!circleId || !request.caregiverId) return;
                    setOnboardingBusy(true);
                    try {
                      await establishCaregiverRelationship(circleId, request.caregiverId, {
                        careRequestId: request.id,
                      });
                      setHasCircleRel(true);
                      Alert.alert(t('careRequestsUi.detail.onboardSuccessTitle'), t('careRequestsUi.detail.onboardSuccessBody'), [
                        { text: t('careRequestsUi.detail.laterAction'), style: 'cancel' },
                        {
                          text: t('careRequestsUi.detail.openCircleAction'),
                          onPress: () => navigation.navigate('CareCircleManageScreen', { circleId }),
                        },
                      ]);
                    } catch (e: any) {
                      Alert.alert(
                        t('careRequestsUi.detail.unableOnboardTitle'),
                        translateApiError(e, t, 'marketplace:careRequestsUi.detail.declineErrorFallback'),
                      );
                    } finally {
                      setOnboardingBusy(false);
                    }
                  }}
                >
                  {onboardingBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.acceptBtnText}>{t('careRequestsUi.detail.addToCircleBtn')}</Text>
                  )}
                </Pressable>
              </>
            )}
          </View>
        ) : null}

        {/* Spacer for bottom action bar */}
        {isPending && <View style={{ height: 100 }} />}
      </ScrollView>

      {/* FLOATING ACTION BAR FOR PENDING STATE */}
      {isPending && (
        <View style={styles.actionBar}>
          {isCaregiverViewer ? (
            /* Caregiver Actions: Accept & Decline */
            <View style={styles.cgActionRow}>
              <Pressable
                style={[styles.declineBtn, actionLoading && { opacity: 0.6 }]}
                onPress={() => setDeclineModalVisible(true)}
                disabled={actionLoading}
              >
                <Text style={styles.declineBtnText}>{t('common:actions.decline')}</Text>
              </Pressable>

              <Pressable
                style={[styles.acceptBtn, actionLoading && { opacity: 0.6 }]}
                onPress={handleAccept}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.acceptBtnText}>{t('careRequestsUi.detail.acceptProposalBtn')}</Text>
                )}
              </Pressable>
            </View>
          ) : canWithdrawRequest ? (
            /* Requester Action: Withdraw */
            <Pressable
              style={[styles.withdrawBtn, actionLoading && { opacity: 0.6 }]}
              onPress={() => setWithdrawModalVisible(true)}
              disabled={actionLoading}
            >
              {actionLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="close-circle-outline" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.withdrawBtnText}>{t('careRequestsUi.detail.withdrawRequestBtn')}</Text>
                </>
              )}
            </Pressable>
          ) : null}
        </View>
      )}

      {/* CAREGIVER DECLINE MODAL */}
      <Modal visible={declineModalVisible} animationType="slide" transparent>
        <KeyboardAwareModalContainer style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('careRequestsUi.detail.declineModalTitle')}</Text>
              <Pressable onPress={() => setDeclineModalVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={C.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              ref={declineScrollProps.scrollRef}
              onScroll={declineScrollProps.onScroll}
              scrollEventThrottle={declineScrollProps.scrollEventThrottle}
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 380 }}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.modalSub}>
                {t('careRequestsUi.detail.declineModalSub')}
              </Text>

              {DECLINE_REASON_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.id}
                  style={[
                    styles.reasonOption,
                    selectedDeclineReason === opt.id && styles.reasonOptionActive,
                  ]}
                  onPress={() => setSelectedDeclineReason(opt.id)}
                >
                  <Ionicons
                    name={
                      selectedDeclineReason === opt.id
                        ? 'radio-button-on'
                        : 'radio-button-off'
                    }
                    size={18}
                    color={selectedDeclineReason === opt.id ? C.primary : C.textMuted}
                    style={{ marginRight: 10 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reasonLabel}>
                      {(t as any)(`careRequestsUi.declineReasons.${opt.id}.label`, { defaultValue: opt.label })}
                    </Text>
                    <Text style={styles.reasonDesc}>
                      {(t as any)(`careRequestsUi.declineReasons.${opt.id}.desc`, { defaultValue: opt.description })}
                    </Text>
                  </View>
                </Pressable>
              ))}

              <Text style={[styles.inputLabel, { marginTop: 12 }]}>{t('careRequestsUi.detail.declineNoteLabel')}</Text>
              <TextInput
                style={styles.modalTextInput}
                multiline
                maxLength={500}
                value={declineNotes}
                onChangeText={setDeclineNotes}
                placeholder={t('careRequestsUi.detail.declineNotePlaceholder')}
                placeholderTextColor={C.textMuted}
              />
            </ScrollView>

            <View style={styles.modalButtonsRow}>
              <Pressable
                style={styles.modalCancelBtn}
                onPress={() => setDeclineModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>{t('common:actions.cancel')}</Text>
              </Pressable>
              <Pressable style={styles.modalConfirmDeclineBtn} onPress={handleConfirmDecline}>
                <Text style={styles.modalConfirmDeclineText}>{t('careRequestsUi.detail.confirmDeclineBtn')}</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAwareModalContainer>
      </Modal>

      {/* REQUESTER WITHDRAW MODAL */}
      <Modal visible={withdrawModalVisible} animationType="slide" transparent>
        <KeyboardAwareModalContainer style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('careRequestsUi.detail.withdrawModalTitle')}</Text>
              <Pressable onPress={() => setWithdrawModalVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={C.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              ref={withdrawScrollProps.scrollRef}
              onScroll={withdrawScrollProps.onScroll}
              scrollEventThrottle={withdrawScrollProps.scrollEventThrottle}
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 380 }}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.modalSub}>
                {t('careRequestsUi.detail.withdrawModalSub')}
              </Text>

              {WITHDRAW_REASON_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.id}
                  style={[
                    styles.reasonOption,
                    selectedWithdrawReason === opt.id && styles.reasonOptionActive,
                  ]}
                  onPress={() => setSelectedWithdrawReason(opt.id)}
                >
                  <Ionicons
                    name={
                      selectedWithdrawReason === opt.id
                        ? 'radio-button-on'
                        : 'radio-button-off'
                    }
                    size={18}
                    color={selectedWithdrawReason === opt.id ? C.primary : C.textMuted}
                    style={{ marginRight: 10 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reasonLabel}>
                      {(t as any)(`careRequestsUi.withdrawalReasons.${opt.id}.label`, { defaultValue: opt.label })}
                    </Text>
                    <Text style={styles.reasonDesc}>
                      {(t as any)(`careRequestsUi.withdrawalReasons.${opt.id}.desc`, { defaultValue: opt.description })}
                    </Text>
                  </View>
                </Pressable>
              ))}

              <Text style={[styles.inputLabel, { marginTop: 12 }]}>{t('careRequestsUi.detail.withdrawNoteLabel')}</Text>
              <TextInput
                style={styles.modalTextInput}
                multiline
                maxLength={500}
                value={withdrawNotes}
                onChangeText={setWithdrawNotes}
                placeholder={t('careRequestsUi.detail.withdrawNotePlaceholder')}
                placeholderTextColor={C.textMuted}
              />
            </ScrollView>

            <View style={styles.modalButtonsRow}>
              <Pressable
                style={styles.modalCancelBtn}
                onPress={() => setWithdrawModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>{t('common:actions.cancel')}</Text>
              </Pressable>
              <Pressable style={styles.modalConfirmWithdrawBtn} onPress={handleConfirmWithdraw}>
                <Text style={styles.modalConfirmWithdrawText}>{t('careRequestsUi.detail.withdrawRequestBtn')}</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAwareModalContainer>
      </Modal>
    </ScreenContainer>
  );
};

const makeStyles = (C:ScreenColors) => StyleSheet.create({
  screen: {
    backgroundColor: C.surfaceAlt,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    fontFamily: F.medium,
    fontSize: 14,
    color: C.textSecondary,
    marginTop: 12,
  },
  errorTitle: {
    fontFamily: F.bold,
    fontSize: 17,
    color: '#EF4444',
    marginTop: 12,
  },
  errorSubtitle: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  retryBtn: {
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: C.surfaceAlt,
    borderRadius: 10,
  },
  retryBtnText: {
    fontFamily: F.semiBold,
    fontSize: 13,
    color: C.textPrimary,
  },
  headerNav: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: C.surface,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: C.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: F.bold,
    fontSize: 16,
    color: C.textPrimary,
  },
  headerSub: {
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textSecondary,
  },
  scrollContent: {
    padding: 16,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    marginBottom: 14,
    borderWidth: 1,
  },
  statusBannerPending: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
  },
  statusBannerAccepted: {
    backgroundColor: C.safe,
    borderColor: '#6EE7B7',
  },
  statusBannerDeclined: {
    backgroundColor: C.dangerBg,
    borderColor: '#FCA5A5',
  },
  statusBannerWithdrawn: {
    backgroundColor: C.surfaceAlt,
    borderColor: '#CBD5E1',
  },
  statusBannerExpired: {
    backgroundColor: C.surfaceAlt,
    borderColor: C.borderMid,
  },
  statusBannerTitle: {
    fontFamily: F.bold,
    fontSize: 14,
  },
  statusBannerSub: {
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textSecondary,
    marginTop: 2,
  },
  card: {
    backgroundColor: C.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  sectionTitle: {
    fontFamily: F.bold,
    fontSize: 15,
    color: C.textPrimary,
    marginBottom: 12,
  },
  partyRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  partyAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    marginRight: 12,
  },
  partyAvatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  partyName: {
    fontFamily: F.bold,
    fontSize: 15,
    color: C.textPrimary,
  },
  partySub: {
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textSecondary,
    marginTop: 2,
  },
  unlockedContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.safe,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  unlockedContactText: {
    fontFamily: F.semiBold,
    fontSize: 12,
    color: C.safeText,
  },
  privateInfoTag: {
    fontFamily: F.regular,
    fontSize: 11,
    color: '#059669',
    marginTop: 4,
  },
  requesterContextBox: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.surfaceAlt,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  requesterContextLabel: {
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textMuted,
  },
  requesterContextVal: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.textSecondary,
  },
  termRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  termLabel: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textSecondary,
  },
  termValue: {
    fontFamily: F.semiBold,
    fontSize: 13,
    color: C.textPrimary,
  },
  rateHighlight: {
    fontFamily: F.bold,
    fontSize: 15,
    color: C.accent,
  },
  capsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  capBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  capBadgeText: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.accent,
  },
  notesText: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textPrimary,
    lineHeight: 18,
  },
  actionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: C.surface,
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 6,
  },
  cgActionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  declineBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  declineBtnText: {
    fontFamily: F.bold,
    fontSize: 14,
    color: '#EF4444',
  },
  acceptBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtnText: {
    fontFamily: F.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  withdrawBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#64748B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  withdrawBtnText: {
    fontFamily: F.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: C.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalTitle: {
    fontFamily: F.bold,
    fontSize: 16,
    color: C.textPrimary,
  },
  modalSub: {
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textSecondary,
    marginBottom: 12,
  },
  reasonOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 8,
  },
  reasonOptionActive: {
    borderColor: C.primary,
    backgroundColor: '#EFF6FF',
  },
  reasonLabel: {
    fontFamily: F.semiBold,
    fontSize: 13,
    color: C.textPrimary,
  },
  reasonDesc: {
    fontFamily: F.regular,
    fontSize: 11,
    color: C.textSecondary,
    marginTop: 1,
  },
  inputLabel: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.textPrimary,
    marginBottom: 6,
  },
  modalTextInput: {
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    padding: 10,
    fontSize: 12,
    fontFamily: F.regular,
    color: C.textPrimary,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  modalButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: C.surfaceAlt,
    alignItems: 'center',
  },
  modalCancelText: {
    fontFamily: F.semiBold,
    fontSize: 13,
    color: C.textSecondary,
  },
  modalConfirmDeclineBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#EF4444',
    alignItems: 'center',
  },
  modalConfirmDeclineText: {
    fontFamily: F.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  modalConfirmWithdrawBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#64748B',
    alignItems: 'center',
  },
  modalConfirmWithdrawText: {
    fontFamily: F.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
});
