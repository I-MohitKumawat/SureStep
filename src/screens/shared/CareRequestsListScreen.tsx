/**
 * SureStep — src/screens/shared/CareRequestsListScreen.tsx
 *
 * Dedicated List View for Care Requests.
 * Supports:
 *  - PATIENT / FAMILY: Outgoing care proposals (Pending & Full History)
 *  - CAREGIVER: Incoming care inquiries (Pending triage & Full History)
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { useAuth } from '../../hooks/useAuth';
import { useFamilyContext } from '../../context/FamilyContext';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import type { CareRequest } from '../../types/care.types';
import { SHIFT_OPTIONS } from '../../types/care.types';
import {
  getIncomingCareRequests,
  getOutgoingCareRequests,
} from '../../services/careRequestService';
import { getSocket } from '../../services/socketClient';
import { useAppTranslation } from '../../i18n';
import { translateApiError } from '../../i18n/errorMap';
import { formatRoleLabel, formatShiftLabel } from '../../constants/careTaxonomy';
import { formatLocalizedCurrencyInr, formatLocalizedDate } from '../../i18n/formatting';

type Props = NativeStackScreenProps<any, 'CareRequestsListScreen'>;

export const CareRequestsListScreen: React.FC<Props> = ({ route, navigation }) => {
  const { t } = useAppTranslation('marketplace');
  const C = useScreenColors();
  const styles = makeStyles(C);

  const { initialTab = 'PENDING', targetPatientId, targetPatientName } = route.params || {};
  const { user } = useAuth();
  const { isOwner, hasPermission, isLoading: isFamilyLoading } = useFamilyContext();
  const patientCareMode = usePatientCareMode();

  const isCaregiver = user?.role === 'CAREGIVER';
  const canAccessOutgoing =
    user?.role === 'FAMILY'
      ? isOwner || hasPermission('Search/Request Caregivers')
      : user?.role === 'PATIENT'
        ? patientCareMode.canFindCaregivers
        : true;

  const [activeTab, setActiveTab] = useState<'PENDING' | 'ALL'>(initialTab);
  const [requests, setRequests] = useState<CareRequest[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    if (!isCaregiver && !canAccessOutgoing) {
      if (user?.role === 'FAMILY' && isFamilyLoading) {
        setLoading(true);
        return;
      }
      setRequests([]);
      setError(
        user?.role === 'FAMILY'
          ? t('careRequestsUi.list.familyPermError')
          : t('careRequestsUi.list.patientManagedError'),
      );
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      setError(null);
      if (isCaregiver) {
        const data = await getIncomingCareRequests(activeTab);
        setRequests(data);
      } else {
        const data = await getOutgoingCareRequests(targetPatientId, activeTab);
        setRequests(data);
      }
    } catch (err: any) {
      console.warn('[CareRequestsListScreen] Error loading requests:', err);
      setError(translateApiError(err, t, 'marketplace:careRequestsUi.list.loadErrorFallback'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isCaregiver, canAccessOutgoing, user?.role, isFamilyLoading, activeTab, targetPatientId, t]);

  useEffect(() => {
    setLoading(true);
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const handleCareRequestEvent = (data: any) => {
      
      void loadRequests();
    };

    socket.on('care_request:created', handleCareRequestEvent);
    socket.on('care_request:accepted', handleCareRequestEvent);
    socket.on('care_request:declined', handleCareRequestEvent);
    socket.on('care_request:withdrawn', handleCareRequestEvent);
    socket.on('care_request:expired', handleCareRequestEvent);
    socket.on('relationship:change', handleCareRequestEvent);

    return () => {
      socket.off('care_request:created', handleCareRequestEvent);
      socket.off('care_request:accepted', handleCareRequestEvent);
      socket.off('care_request:declined', handleCareRequestEvent);
      socket.off('care_request:withdrawn', handleCareRequestEvent);
      socket.off('care_request:expired', handleCareRequestEvent);
      socket.off('relationship:change', handleCareRequestEvent);
    };
  }, [loadRequests]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadRequests();
  }, [loadRequests]);

  const handleOpenDetail = (req: CareRequest) => {
    navigation.navigate('CareRequestDetailScreen', {
      requestId: req.id,
      isCaregiverViewer: isCaregiver,
      onUpdated: loadRequests,
    });
  };

  const handleGoToDiscovery = () => {
    navigation.navigate('CareDiscoveryScreen', {
      targetPatientId,
      targetPatientName,
    });
  };

  const renderItem = ({ item }: { item: CareRequest }) => {
    const isPending = item.status === 'PENDING';
    const isAccepted = item.status === 'ACCEPTED';
    const isDeclined = item.status === 'DECLINED';
    const isWithdrawn = item.status === 'WITHDRAWN';
    const isExpired = item.status === 'EXPIRED';

    const shiftText = (item.requestedShifts || [])
      .map((s) => formatShiftLabel(s))
      .join(', ');

    return (
      <Pressable
        style={styles.requestCard}
        android_ripple={{ color: C.border }}
        onPress={() => handleOpenDetail(item)}
      >
        <View style={styles.cardHeaderRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardRecipient}>
              {isCaregiver
                ? t('careRequestsUi.list.patientLine', { name: item.patient?.firstName || t('careRequestsUi.list.patientFallback') })
                : t('careRequestsUi.list.caregiverLine', { name: item.caregiver?.name || t('careRequestsUi.list.caregiverFallback') })}
            </Text>
            <Text style={styles.cardSub}>
              {isCaregiver
                ? `${item.patient?.approximateAge ? t('careRequestsUi.list.approxAgePrefix', { age: item.patient.approximateAge }) : ''}${item.patient?.city || t('careRequestsUi.list.locationUnspecified')}`
                : item.caregiver?.professionalRole
                  ? formatRoleLabel(item.caregiver.professionalRole)
                  : t('careRequestsUi.form.caregiverRoleFallback')}
            </Text>
          </View>

          {/* Status Badge */}
          <View
            style={[
              styles.statusBadge,
              isPending && styles.statusBadgePending,
              isAccepted && styles.statusBadgeAccepted,
              isDeclined && styles.statusBadgeDeclined,
              isWithdrawn && styles.statusBadgeWithdrawn,
              isExpired && styles.statusBadgeExpired,
            ]}
          >
            <Text
              style={[
                styles.statusBadgeText,
                isPending && { color: '#92400E' },
                isAccepted && { color: C.safeText },
                isDeclined && { color: C.error },
                isWithdrawn && { color: C.textPrimary },
                isExpired && { color: C.textSecondary },
              ]}
            >
              {isCaregiver
                ? (t as any)(`requests.status.${item.status}`, { defaultValue: item.status })
                : isPending
                ? t('careRequestsUi.list.statusRequesterPending')
                : isAccepted
                ? t('careRequestsUi.list.statusRequesterAccepted')
                : isDeclined
                ? t('careRequestsUi.list.statusRequesterDeclined')
                : isWithdrawn
                ? t('careRequestsUi.list.statusRequesterWithdrawn')
                : t('careRequestsUi.list.statusRequesterExpired')}
            </Text>
          </View>
        </View>

        {/* Schedule & Terms */}
        <View style={styles.cardDetailsBox}>
          <View style={styles.detailRow}>
            <Ionicons name="calendar-outline" size={13} color={C.textSecondary} style={{ marginRight: 6 }} />
            <Text style={styles.detailText}>
              {(t as any)(`careRequestsUi.scheduleTypes.${item.scheduleType}`, { defaultValue: item.scheduleType.replace(/_/g, ' ') })} · {item.startDate}
              {item.endDate ? ` — ${item.endDate}` : ''}
            </Text>
          </View>

          {shiftText ? (
            <View style={styles.detailRow}>
              <Ionicons name="time-outline" size={13} color={C.textSecondary} style={{ marginRight: 6 }} />
              <Text style={styles.detailText} numberOfLines={1}>
                {shiftText}
              </Text>
            </View>
          ) : null}

          <View style={styles.detailRow}>
            <Ionicons name="cash-outline" size={13} color={C.textSecondary} style={{ marginRight: 6 }} />
            <Text style={styles.detailRateText}>
              {formatLocalizedCurrencyInr(item.proposedRateInr)} {item.proposedRateType === 'HOURLY' ? t('careRequestsUi.list.ratePerHr') : t('careRequestsUi.list.ratePerDay')}
            </Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          <Text style={styles.cardFooterDate}>
            {t('careRequestsUi.list.createdOn', { date: formatLocalizedDate(item.createdAt) })}
          </Text>
          <View style={styles.chevronWrap}>
            <Text style={styles.viewDetailText}>{t('careRequestsUi.list.viewDetails')}</Text>
            <Ionicons name="chevron-forward" size={14} color={C.accent} />
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      {/* Top Header with Back and Title */}
      <View style={styles.headerNav}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          android_ripple={{ color: C.border }}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('common:actions.back')}
        >
          <Ionicons name="arrow-back" size={22} color={C.textPrimary} />
          <Text style={styles.backText}>{t('common:actions.back')}</Text>
        </Pressable>

        <View style={{ flex: 1, marginHorizontal: 12 }}>
          <Text style={styles.headerTitle}>
            {isCaregiver ? t('careRequestsUi.list.caregiverTitle') : t('careRequestsUi.list.requesterTitle')}
          </Text>
        </View>
      </View>

      {/* Segmented Status Tabs (Active / Past) */}
      <View style={styles.tabsRow}>
        <Pressable
          style={[styles.tabBtn, activeTab === 'PENDING' && styles.tabBtnActive]}
          onPress={() => setActiveTab('PENDING')}
        >
          <Text style={[styles.tabText, activeTab === 'PENDING' && styles.tabTextActive]}>
            {t('careRequestsUi.list.tabPending', { count: activeTab === 'PENDING' ? String(requests.length) : '...' } as any)}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tabBtn, activeTab === 'ALL' && styles.tabBtnActive]}
          onPress={() => setActiveTab('ALL')}
        >
          <Text style={[styles.tabText, activeTab === 'ALL' && styles.tabTextActive]}>
            {t('careRequestsUi.list.tabAll')}
          </Text>
        </Pressable>
      </View>

      {/* Content */}
      {loading && !refreshing ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={C.accent} />
          <Text style={styles.loadingText}>{t('careRequestsUi.list.loading')}</Text>
        </View>
      ) : error ? (
        <View style={styles.centerContainer}>
          <Ionicons name="alert-circle-outline" size={40} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={loadRequests}>
            <Text style={styles.retryBtnText}>{t('common:actions.retry')}</Text>
          </Pressable>
        </View>
      ) : requests.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="document-text-outline" size={36} color={C.textMuted} />
          </View>
          <Text style={styles.emptyTitle}>
            {activeTab === 'PENDING' ? t('careRequestsUi.list.emptyPendingTitle') : t('careRequestsUi.list.emptyHistoryTitle')}
          </Text>
          <Text style={styles.emptySub}>
            {isCaregiver
              ? t('careRequestsUi.list.emptyCaregiverSub')
              : t('careRequestsUi.list.emptyRequesterSub')}
          </Text>
          {isCaregiver ? (
            <Pressable style={styles.discoverBtn} onPress={() => navigation.navigate('CaregiverProfileEditScreen')}>
              <Ionicons name="sparkles-outline" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.discoverBtnText}>{t('careRequestsUi.list.manageProfileBtn')}</Text>
            </Pressable>
          ) : canAccessOutgoing ? (
            <Pressable style={styles.discoverBtn} onPress={handleGoToDiscovery}>
              <Ionicons name="search" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.discoverBtnText}>{t('careRequestsUi.list.exploreDiscoveryBtn')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </ScreenContainer>
  );
};

const makeStyles = (C:ScreenColors) => StyleSheet.create({
  screen: {
    backgroundColor: C.surfaceAlt,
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
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: C.surfaceAlt,
    gap: 4,
  },
  backText: {
    fontFamily: F.medium,
    fontSize: 14,
    color: C.textPrimary,
  },
  sosPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.dangerBg,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  sosText: {
    fontFamily: F.bold,
    fontSize: 12,
    color: C.error,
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
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    paddingHorizontal: 16,
  },
  tabBtn: {
    paddingVertical: 12,
    marginRight: 20,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: {
    borderBottomColor: C.primary,
  },
  tabText: {
    fontFamily: F.medium,
    fontSize: 13,
    color: C.textSecondary,
  },
  tabTextActive: {
    fontFamily: F.bold,
    color: C.accent,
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
  errorText: {
    fontFamily: F.regular,
    fontSize: 13,
    color: '#EF4444',
    textAlign: 'center',
    marginTop: 8,
  },
  retryBtn: {
    marginTop: 14,
    backgroundColor: C.surfaceAlt,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retryBtnText: {
    fontFamily: F.semiBold,
    fontSize: 12,
    color: C.textPrimary,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: C.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontFamily: F.bold,
    fontSize: 16,
    color: C.textPrimary,
    marginBottom: 6,
  },
  emptySub: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  discoverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  discoverBtnText: {
    fontFamily: F.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  requestCard: {
    backgroundColor: C.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: C.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  requestCardPressed: {
    backgroundColor: C.surfaceAlt,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  cardRecipient: {
    fontFamily: F.bold,
    fontSize: 15,
    color: C.textPrimary,
  },
  cardSub: {
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textSecondary,
    marginTop: 2,
  },
  statusBadge: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  statusBadgePending: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
  },
  statusBadgeAccepted: {
    backgroundColor: C.safe,
    borderColor: '#6EE7B7',
  },
  statusBadgeDeclined: {
    backgroundColor: C.dangerBg,
    borderColor: '#FCA5A5',
  },
  statusBadgeWithdrawn: {
    backgroundColor: C.surfaceAlt,
    borderColor: '#CBD5E1',
  },
  statusBadgeExpired: {
    backgroundColor: C.surfaceAlt,
    borderColor: C.borderMid,
  },
  statusBadgeText: {
    fontFamily: F.bold,
    fontSize: 11,
  },
  cardDetailsBox: {
    backgroundColor: C.surfaceAlt,
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 3,
  },
  detailText: {
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textPrimary,
    flex: 1,
  },
  detailRateText: {
    fontFamily: F.semiBold,
    fontSize: 12,
    color: C.accent,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: C.surfaceAlt,
  },
  cardFooterDate: {
    fontFamily: F.regular,
    fontSize: 11,
    color: C.textMuted,
  },
  chevronWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  viewDetailText: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.accent,
    marginRight: 2,
  },
});
