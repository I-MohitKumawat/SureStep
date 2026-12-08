/**
 * SureStep — CaregiverAlertFeedScreen
 *
 * Cross-patient alert feed for a caregiver, backed by the canonical
 * Care Circle safety-alert API. Responding never resolves an alert; resolution
 * is Circle Owner-only.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CaregiverStackParams } from '../../types/navigation.types';
import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import {
  listMySafetyAlerts,
  respondToAlert,
  type SafetyAlert,
} from '../../services/safetyService';
import { getSocket } from '../../services/socketClient';
import { useAuth } from '../../context/AuthContext';
import { useAppTranslation } from '../../i18n';
import { formatLocalizedRelativeTime } from '../../i18n/formatting';
import { translateApiError } from '../../i18n/errorMap';

type Props = NativeStackScreenProps<CaregiverStackParams, 'CaregiverAlertFeedScreen'>;

const ALERT_CONFIG: Record<string, { icon: string; labelKey: string; color: string; bg: string }> = {
  SOS_MANUAL:   { icon: 'warning-outline',    labelKey: 'alertFeed.sosLabel', color: '#DC2626', bg: '#FEF2F2' },
  ZONE_BREACH:  { icon: 'log-out-outline',    labelKey: 'alertFeed.zoneBreachLabel',   color: '#EF4444', bg: '#FEF2F2' },
};

const DEFAULT_ALERT_CFG = { icon: 'information-circle-outline', labelKey: 'alertFeed.defaultAlertLabel', color: '#6B7280', bg: '#F9FAFB' };

const SEVERITY_COLOR: Record<string, string> = {
  CRITICAL: '#DC2626',
  WARNING:  '#D97706',
  INFO:     '#3B82F6',
};

export const CaregiverAlertFeedScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useAppTranslation('caregiver');
  const C = useScreenColors('CAREGIVER');
  const styles = makeStyles(C);

  const { user, status } = useAuth();

  const [alerts, setAlerts] = useState<SafetyAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchSeqRef = React.useRef(0);

  const load = useCallback(async () => {
    if (status !== 'authenticated' || !user?.id) {
      setAlerts([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const seq = ++fetchSeqRef.current;
    setLoadError(null);
    try {
      const rows = await listMySafetyAlerts();
      if (seq !== fetchSeqRef.current) return;
      setAlerts(rows);
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      const httpStatus = err?.response?.status;
      if (httpStatus === 401 || httpStatus === 403) {
        setAlerts([]);
      }
      setLoadError(translateApiError(err, t, 'caregiver:alertFeed.loadErrorFallback'));
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [status, user?.id]);

  useEffect(() => {
    fetchSeqRef.current++;
    setAlerts([]);
    setLoadError(null);
    void load();
  }, [load]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onNewOrUpdated = (data: any) => {
      if (data?.alert) void load();
    };
    const onResponse = () => { void load(); };
    const onResolved = () => { void load(); };
    const onAccessChange = () => {
      fetchSeqRef.current++;
      void load();
    };

    socket.on('sos:triggered', onNewOrUpdated);
    socket.on('alert:new', onNewOrUpdated);
    socket.on('alert:updated', onNewOrUpdated);
    socket.on('alert:response', onResponse);
    socket.on('alert:resolved', onResolved);
    socket.on('relationship:change', onAccessChange);
    socket.on('circle:member_removed', onAccessChange);
    socket.on('circle:terminated', onAccessChange);
    return () => {
      socket.off('sos:triggered', onNewOrUpdated);
      socket.off('alert:new', onNewOrUpdated);
      socket.off('alert:updated', onNewOrUpdated);
      socket.off('alert:response', onResponse);
      socket.off('alert:resolved', onResolved);
      socket.off('relationship:change', onAccessChange);
      socket.off('circle:member_removed', onAccessChange);
      socket.off('circle:terminated', onAccessChange);
    };
  }, [load]);

  const handleRespond = async (alert: SafetyAlert) => {
    setRespondingId(alert.id);
    try {
      await respondToAlert(alert.id);
      await load();
    } finally {
      setRespondingId(null);
    }
  };

  const goToMap = (alert: SafetyAlert) => {
    if (alert.patient_id && alert.patient_name) {
      navigation.navigate('CaregiverPatientMapScreen', {
        patientId: alert.patient_id,
        patientName: alert.patient_name,
      });
    }
  };

  const renderItem = ({ item }: { item: SafetyAlert }) => {
    const cfg = ALERT_CONFIG[item.alert_type] ?? DEFAULT_ALERT_CFG;
    const sevClr = SEVERITY_COLOR[item.severity] ?? '#6B7280';
    const isSOS = item.alert_type === 'SOS_MANUAL';
    const isResolved = item.status === 'RESOLVED';
    const latestResponder = item.responders?.[item.responders.length - 1];

    return (
      <Pressable
        onPress={() => goToMap(item)}
        style={[
          styles.card,
          isSOS && styles.cardSOS,
          isResolved && styles.cardAcked,
        ]}
        android_ripple={{ color: C.border }}
      >
        <View style={[styles.severityBar, { backgroundColor: sevClr }]} />

        <View style={[styles.iconWrap, { backgroundColor: cfg.bg }]}>
          <Ionicons name={cfg.icon as any} size={22} color={cfg.color} />
        </View>

        <View style={styles.content}>
          <View style={styles.rowBetween}>
            <Text style={[styles.patientName, isSOS && { color: C.error }]}>
              {item.patient_name ?? t('alertFeed.patientFallback')}
            </Text>
            <Text style={styles.timeText}>{formatLocalizedRelativeTime(item.created_at)}</Text>
          </View>

          <Text style={styles.alertType}>{(t as any)(cfg.labelKey)}</Text>

          {item.zone_name && (
            <Text style={styles.meta}>{item.zone_name}</Text>
          )}

          {isResolved ? (
            <View style={styles.ackedRow}>
              <Ionicons name="checkmark-circle" size={13} color="#10B981" />
              <Text style={styles.ackedText}>{t('alertFeed.resolved')}</Text>
            </View>
          ) : latestResponder ? (
            <View style={styles.ackedRow}>
              <Ionicons name="time-outline" size={13} color="#D97706" />
              <Text style={[styles.ackedText, { color: '#D97706' }]}>
                {t('alertFeed.responding', { name: latestResponder.responder_name })}
              </Text>
            </View>
          ) : (
            <Pressable
              onPress={(e) => { e.stopPropagation(); void handleRespond(item); }}
              disabled={respondingId === item.id}
              style={styles.ackBtn}
              android_ripple={{ color: 'rgba(37,99,235,0.12)' }}
            >
              {respondingId === item.id
                ? <ActivityIndicator size="small" color="#2563EB" />
                : <Text style={styles.ackBtnText}>{t('alertFeed.imResponding')}</Text>}
            </Pressable>
          )}
        </View>

        <Ionicons name="chevron-forward" size={16} color="#D1D5DB" />
      </Pressable>
    );
  };

  const openCount = alerts.filter((a) => a.status !== 'RESOLVED').length;

  return (
    <ScreenContainer edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          android_ripple={{ color: C.border }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="arrow-back" size={24} color="#1F2937" />
        </Pressable>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t('alertFeed.title')}</Text>
          {openCount > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadText}>{t('alertFeed.openBadge', { count: openCount })}</Text>
            </View>
          )}
        </View>

        <Pressable
          onPress={() => { setRefreshing(true); void load(); }}
          style={styles.refreshBtn}
          android_ripple={{ color: C.border }}
        >
          <Ionicons name="refresh" size={20} color="#2563EB" />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.loadingText}>{t('alertFeed.loading')}</Text>
        </View>
      ) : loadError && alerts.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="warning-outline" size={36} color="#DC2626" style={{ marginBottom: 10 }} />
          <Text style={styles.emptyTitle}>{t('alertFeed.unavailableTitle')}</Text>
          <Text style={styles.emptySub}>
            {t('alertFeed.unavailableBody')}
          </Text>
        </View>
      ) : alerts.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyEmoji}>🔔</Text>
          <Text style={styles.emptyTitle}>{t('alertFeed.emptyTitle')}</Text>
          <Text style={styles.emptySub}>
            {t('alertFeed.emptyBody')}
          </Text>
        </View>
      ) : (
        <FlatList
          data={alerts}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); void load(); }}
              tintColor="#2563EB"
            />
          }
        />
      )}
    </ScreenContainer>
  );
};

// ─── Styles ──────────────────────────────────────────────────────────────────
const makeStyles = (C:ScreenColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.surfaceAlt },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surface,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.surfaceAlt,
    gap: 8,
  },
  backBtn:   { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  refreshBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 },
  headerTitle: { fontFamily: F.bold, fontSize: 17, color: C.textPrimary },
  unreadBadge: { backgroundColor: '#EF4444', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  unreadText:  { fontFamily: F.bold, fontSize: 11, color: '#FFFFFF' },

  list: { padding: 16, gap: 10, paddingBottom: 40 },

  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surface,
    borderRadius: 20,
    padding: 14,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 1,
    borderWidth: 1,
    borderColor: C.surfaceAlt,
    overflow: 'hidden',
  },
  cardSOS:   { borderColor: '#FCA5A5', backgroundColor: '#FFF5F5' },
  cardAcked: { opacity: 0.65 },

  severityBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },

  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginLeft: 4,
  },

  content: { flex: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  patientName: { fontFamily: F.bold, fontSize: 14, color: C.textPrimary },
  timeText:    { fontFamily: F.regular, fontSize: 11, color: C.textMuted },
  alertType:   { fontFamily: F.medium, fontSize: 12, color: C.textBody, marginBottom: 4 },
  meta:        { fontFamily: F.regular, fontSize: 11, color: C.textMuted, marginBottom: 6 },

  ackBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  ackBtnText: { fontFamily: F.bold, fontSize: 11, color: '#2563EB' },

  ackedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ackedText: { fontFamily: F.medium, fontSize: 11, color: '#10B981' },

  center:      { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  loadingText: { fontFamily: F.medium, fontSize: 14, color: C.textSecondary, marginTop: 12 },
  emptyEmoji:  { fontSize: 40, marginBottom: 12 },
  emptyTitle:  { fontFamily: F.bold, fontSize: 18, color: C.textPrimary, marginBottom: 8 },
  emptySub:    { fontFamily: F.regular, fontSize: 14, color: C.textSecondary, textAlign: 'center' },
});
