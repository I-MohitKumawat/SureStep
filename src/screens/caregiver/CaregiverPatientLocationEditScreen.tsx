import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SureStepMapView } from '../../components/shared/SureStepMapView';
import { useFocusEffect } from '@react-navigation/native';
import { Feather, Ionicons, FontAwesome5 } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { MapErrorBoundary } from '../../components/shared/MapErrorBoundary';
import { MapFallback } from '../../components/shared/MapFallback';
import { validMapCoordinate } from '../../utils/externalMapNavigation';
import { fetchPatientTelemetry } from '../../services/safetyService';
import { locationCoords } from '../../components/safety/SafetyUI';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CaregiverStackParams } from '../../types/navigation.types';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import {
  fetchPatientGeofences,
  type GeofenceZone,
  type Coords,
} from '../../utils/geofenceUtils';
import { useAppTranslation } from '../../i18n';

type Props = NativeStackScreenProps<CaregiverStackParams, 'CaregiverPatientLocationEditScreen'>;

// Helper to determine theme colors and icons based on zone labels
const getZoneTheme = (label: string) => {
  const normalized = label.toLowerCase();
  if (normalized.includes('home')) {
    return {
      primary: '#2563EB', // Blue
      bg: '#EFF6FF',
      icon: 'home',
      iconType: 'feather',
      circleFill: 'rgba(37, 99, 235, 0.08)',
      circleStroke: 'rgba(37, 99, 235, 0.4)',
    };
  } else if (
    normalized.includes('clinic') ||
    normalized.includes('hospital') ||
    normalized.includes('medical') ||
    normalized.includes('pharmacy') ||
    normalized.includes('doctor')
  ) {
    return {
      primary: '#10B981', // Green
      bg: '#ECFDF5',
      icon: 'medical-outline',
      iconType: 'ionicons',
      circleFill: 'rgba(16, 185, 129, 0.08)',
      circleStroke: 'rgba(16, 185, 129, 0.4)',
    };
  } else if (
    normalized.includes('temple') ||
    normalized.includes('church') ||
    normalized.includes('mosque') ||
    normalized.includes('shrine')
  ) {
    return {
      primary: '#8B5CF6', // Purple
      bg: '#F5F3FF',
      icon: 'place-of-worship',
      iconType: 'fontawesome',
      circleFill: 'rgba(139, 92, 246, 0.08)',
      circleStroke: 'rgba(139, 92, 246, 0.4)',
    };
  } else {
    return {
      primary: '#F59E0B', // Amber / Orange
      bg: '#FFFBEB',
      icon: 'map-pin',
      iconType: 'feather',
      circleFill: 'rgba(245, 158, 11, 0.08)',
      circleStroke: 'rgba(245, 158, 11, 0.4)',
    };
  }
};

export const CaregiverPatientLocationEditScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t } = useAppTranslation('caregiver');
  const C = useScreenColors('CAREGIVER');
  const styles = makeStyles(C);

  const { patientId, patientName } = route.params;

  const [zones, setZones] = useState<GeofenceZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [patientCoords, setPatientCoords] = useState<Coords | null>(null);

  // Reload zones when screen comes back into focus (and clear previous patient synchronously)
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setPatientCoords(null);
      setZones([]);

      const loadData = async () => {
        try {
          const list = await fetchPatientGeofences(patientId);
          const location = await fetchPatientTelemetry(patientId);
          if (active) {
            setZones(list);
            setPatientCoords(locationCoords(location));
          }
        } catch (err) {
          console.warn('Failed to load geofences in Safe Places screen:', err);
        } finally {
          if (active) setLoading(false);
        }
      };

      void loadData();

      return () => {
        active = false;
      };
    }, [patientId])
  );

  const mapCenter = patientCoords ?? zones.find(z=>validMapCoordinate(z.center))?.center ?? null;

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      {/* Header Bar */}
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          android_ripple={{ color: '#E5E7EB' }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="arrow-back" size={24} color={C.textPrimary} />
        </Pressable>
      </View>


      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Title Section */}
        <View style={styles.titleSection}>
          <Text style={styles.mainTitle}>{t('locationEdit.title')}</Text>
          <Text style={styles.subTitle}>{t('locationEdit.subtitle')}</Text>
          {!loading&&!patientCoords?<Text style={styles.subTitle}>{t('locationEdit.locationUnavailable')}</Text>:null}
        </View>

        {/* Map Preview Card */}
        {loading ? (
          <View style={styles.mapCardPlaceholder}>
            <ActivityIndicator size="small" color={C.accent} />
          </View>
        ) : (
          <View style={styles.mapCard}>
            {!mapCenter ? (
              <MapFallback />
            ) : (
              <MapErrorBoundary>
                <SureStepMapView
                  key={patientId}
                  center={mapCenter}
                  zoom={15}
                  zones={zones.filter(z=>z.isActive&&validMapCoordinate(z.center)&&z.radiusM>0).map((z) => ({
                    id: z.id,
                    name: z.label,
                    center: z.center,
                    radius: z.radiusM,
                    boundaryType: z.boundaryType,
                  }))}
                  members={patientCoords?[{id:'patient',name:patientName||t('locationEdit.patientFallback'),role:'PATIENT',coords:patientCoords,status:t('locationEdit.reportedLocation'),subLabel:t('locationEdit.reportedLocation')}]:[]}
                  fallbackPatientName={patientName || t('locationEdit.patientFallback')}
                  style={styles.map}
                />
              </MapErrorBoundary>
            )}


            {/* Map Legend overlay */}
            {zones.length > 0 && (
              <View style={styles.legendContainer}>
                {zones.slice(0, 3).map(z => {
                  const theme = getZoneTheme(z.label);
                  return (
                    <View key={z.id} style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: theme.primary }]} />
                      <Text style={styles.legendText} numberOfLines={1}>
                        {z.label.split(' ')[0]}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* Section Heading */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('locationEdit.trustedPlaces')}</Text>
          <Text style={styles.placesCount}>{t('locationEdit.placesCount', { count: zones.length })}</Text>
        </View>

        {/* Places Card List */}
        {zones.length === 0 && !loading ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{t('locationEdit.emptyPlaces')}</Text>
          </View>
        ) : (
          zones.map(z => {
            const theme = getZoneTheme(z.label);

            return (
              <View key={z.id} style={styles.placeCard}>
                {/* Card Top Row — read-only; Safe Zone CRUD is Owner-only */}
                <View style={styles.cardHeaderPressable}>
                  <View style={[styles.iconContainer, { backgroundColor: theme.bg }]}>
                    {theme.iconType === 'feather' && (
                      <Feather name={theme.icon as any} size={20} color={theme.primary} />
                    )}
                    {theme.iconType === 'ionicons' && (
                      <Ionicons name={theme.icon as any} size={20} color={theme.primary} />
                    )}
                    {theme.iconType === 'fontawesome' && (
                      <FontAwesome5 name={theme.icon as any} size={18} color={theme.primary} />
                    )}
                  </View>

                  <View style={styles.metaContainer}>
                    <Text style={styles.placeName}>{z.label}</Text>
                    <Text style={styles.placeRadius}>{t('locationEdit.radiusMeters', { meters: z.radiusM })}</Text>
                  </View>
                </View>
              </View>
            );
          })
        )}

        <View style={styles.ownerNote}>
          <Ionicons name="information-circle-outline" size={16} color="#6B7280" />
          <Text style={styles.ownerNoteText}>
            {t('locationEdit.ownerOnlyNote')}
          </Text>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
};

// ─── Styles matching the "Safe Places" UI ───────────────────────────────────
const makeStyles = (C:ScreenColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
    backgroundColor: C.surface,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 48,
  },
  titleSection: {
    marginTop: 8,
    marginBottom: 20,
  },
  mainTitle: {
    fontFamily: F.bold,
    fontSize: 28,
    color: C.textPrimary,
  },
  subTitle: {
    fontFamily: F.medium,
    fontSize: 14,
    color: C.textMuted,
    marginTop: 2,
  },
  mapCard: {
    height: 320,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: C.surfaceAlt,
    position: 'relative',
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 3,
    marginBottom: 28,
  },
  mapCardPlaceholder: {
    height: 320,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surfaceAlt,
    borderRadius: 24,
    marginBottom: 28,
  },
  map: {
    ...StyleSheet.absoluteFillObject,
  },
  legendContainer: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    backgroundColor: C.surface,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  legendText: {
    fontFamily: F.bold,
    fontSize: 11,
    color: C.textBody,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  sectionTitle: {
    fontFamily: F.bold,
    fontSize: 18,
    color: C.textPrimary,
  },
  placesCount: {
    fontFamily: F.medium,
    fontSize: 13,
    color: C.textMuted,
  },
  placeCard: {
    backgroundColor: C.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.surfaceAlt,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 16,
    marginBottom: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.03,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeaderPressable: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaContainer: {
    flex: 1,
    marginLeft: 14,
  },
  placeName: {
    fontFamily: F.bold,
    fontSize: 16,
    color: C.textPrimary,
  },
  placeRadius: {
    fontFamily: F.medium,
    fontSize: 13,
    color: C.textMuted,
    marginTop: 2,
  },
  emptyCard: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surfaceAlt,
    borderRadius: 24,
    marginBottom: 20,
  },
  emptyText: {
    fontFamily: F.medium,
    fontSize: 14,
    color: C.textMuted,
  },
  ownerNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
    paddingHorizontal: 4,
  },
  ownerNoteText: {
    flex: 1,
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textSecondary,
    lineHeight: 17,
  },
});
