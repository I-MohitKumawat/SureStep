import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { AuthorizedAvatarImage } from '../../components/shared/AuthorizedAvatarImage';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import {
  formatCapabilityLabel,
  formatRoleLabel,
  formatShiftLabel,
  formatSpecializationLabel,
} from '../../constants/careTaxonomy';
import type { CaregiverListing } from '../../types/caregiverListing.types';
import { useAppTranslation } from '../../i18n';
import { formatLocalizedCurrencyInr } from '../../i18n/formatting';
import { getIndicSafeTextStyle } from '../../i18n/typography';

interface Props {
  caregiver: CaregiverListing;
  linkStatus: string | null;
  targetPatientId?: string;
  targetPatientName?: string;
  onBack: () => void;
  onConfirm: (c: CaregiverListing) => void;
  reportControl?: React.ReactNode;
  canRequest?: boolean;
}

export const CaregiverDetailView: React.FC<Props> = ({
  caregiver,
  linkStatus,
  targetPatientName,
  onBack,
  onConfirm,
  reportControl,
  canRequest=true,
}) => {
  const C=useScreenColors();
  const styles=makeStyles(C);
  const { t } = useAppTranslation(['marketplace', 'common']);
  const yearsExp =
    caregiver.yearsOfExperience ??
    caregiver.years_experience ??
    0;

  const dementiaExp =
    caregiver.dementiaExperienceYears ??
    caregiver.dementia_experience_years ??
    0;

  const hasTraining = Boolean(
    caregiver.hasDementiaTraining ?? caregiver.has_dementia_training,
  );


  const photoUrl = caregiver.photoUrl || caregiver.profile_photo_url;
  const roleTitle = formatRoleLabel(
    caregiver.professionalRole ||
      caregiver.professional_role ||
      caregiver.specialty,
  );

  const bio = caregiver.fullBio || caregiver.bio || caregiver.about_me || '';

  // Pricing
  const hourlyRate = caregiver.hourlyRateInr ?? (caregiver.hourly_rate ? Number(caregiver.hourly_rate) : null);
  const dailyRate = caregiver.dailyRateInr ?? (caregiver.daily_rate ? Number(caregiver.daily_rate) : null);

  // Lists
  const capabilities = caregiver.careCapabilities || caregiver.care_capabilities || [];
  const specializations = caregiver.specializations || [];
  const languages = caregiver.languagesSpoken || caregiver.languages_spoken || [];
  const availability = caregiver.availabilityTypes || caregiver.availability_types || [];
  const qualifications = caregiver.qualifications || [];
  const city = caregiver.serviceCity || caregiver.service_city || caregiver.location;
  const radius = caregiver.serviceRadiusKm ?? caregiver.service_radius_km;

  const isLinked =
    linkStatus === 'ACTIVE' ||
    linkStatus === 'NOTICE_PERIOD';

  const isPending = linkStatus === 'PENDING' || linkStatus === 'REQUESTED';

  const ctaLabel = targetPatientName
    ? t('marketplace:detail.requestCareFor', { name: targetPatientName })
    : t('marketplace:detail.requestCare');

  return (
    <View style={styles.root}>
      {/* Top Header with Back, Title, and Persistent SOS */}
      <View style={styles.headerNav}>
        <Pressable onPress={onBack} style={styles.backBtn} hitSlop={14} accessibilityRole="button" accessibilityLabel={t('common:actions.back')}>
          <Ionicons name="arrow-back" size={22} color={C.textPrimary} />
          <Text style={styles.backText}>{t('common:actions.back')}</Text>
        </Pressable>
        <Text style={styles.headerTitle}>{t('marketplace:detail.headerTitle')}</Text>
<View style={{width:52}}/>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroAvatarWrap}>
            <AuthorizedAvatarImage
              uri={photoUrl}
              accessibilityLabel={t('common:account.profilePhoto', { name: caregiver.name })}
              style={styles.heroAvatar}
              fallback={
                <View style={styles.heroAvatarFallback}>
                  <Feather name="user" size={44} color={C.textMuted} />
                </View>
              }
            />
          </View>

          <Text style={styles.heroName}>{caregiver.name}</Text>
          <Text style={styles.heroRole}>{roleTitle}</Text>
          {city ? (
            <View style={styles.heroLocationRow}>
              <Ionicons name="location-outline" size={14} color={C.primary} style={{ marginRight: 4 }} />
              <Text style={styles.heroLocationText}>{city}</Text>
            </View>
          ) : null}

          {/* Experience Highlights */}
          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatItem}>
              <Feather name="clock" size={15} color={C.primary} style={{ marginRight: 6 }} />
              <Text style={styles.heroStatText}>
                {t('marketplace:detail.totalExpLine', { count: yearsExp })}
              </Text>
            </View>
            {dementiaExp > 0 && (
              <View style={styles.heroStatItem}>
                <MaterialCommunityIcons name="brain" size={16} color={C.primary} style={{ marginRight: 6 }} />
                <Text style={styles.heroStatText}>
                  {t('marketplace:detail.dementiaExpLine', { count: dementiaExp })}
                </Text>
              </View>
            )}
          </View>

          {/* Languages */}
          {languages.length > 0 && (
            <View style={styles.heroLangRow}>
              <Ionicons name="chatbubble-ellipses-outline" size={14} color={C.textSecondary} style={{ marginRight: 6 }} />
              <Text style={styles.heroLangText}>
                {t('marketplace:discovery.speaksLanguages', { languages: languages.join(', ') })}
              </Text>
            </View>
          )}
        </View>

        {/* Pricing & Service Ribbon */}
        <View style={styles.pricingRibbon}>
          <View style={styles.pricingCard}>
            <Text style={styles.pricingLabel}>{t('marketplace:detail.hourlyRateCap')}</Text>
            <Text style={styles.pricingValue}>
              {hourlyRate != null && hourlyRate > 0 ? formatLocalizedCurrencyInr(Math.round(hourlyRate)) : t('marketplace:detail.notListed')}
            </Text>
            <Text style={styles.pricingSub}>{t('marketplace:detail.perHour')}</Text>
          </View>

          <View style={styles.pricingDivider} />

          <View style={styles.pricingCard}>
            <Text style={styles.pricingLabel}>{t('marketplace:detail.dailyRateCap')}</Text>
            <Text style={styles.pricingValue}>
              {dailyRate != null && dailyRate > 0 ? formatLocalizedCurrencyInr(Math.round(dailyRate)) : t('marketplace:detail.notListed')}
            </Text>
            <Text style={styles.pricingSub}>{t('marketplace:detail.perDay')}</Text>
          </View>

          <View style={styles.pricingDivider} />

          <View style={styles.pricingCard}>
            <Text style={styles.pricingLabel}>{t('marketplace:detail.serviceAreaCap')}</Text>
            <Text style={styles.pricingValue} numberOfLines={2}>
              {city || t('marketplace:detail.notListed')}
            </Text>
            <Text style={styles.pricingSub}>{radius != null ? t('marketplace:detail.kmRadiusLabel', { km: radius }) : t('marketplace:detail.radiusNotListed')}</Text>
          </View>
        </View>

        {/* Care Capabilities Section */}
        {capabilities.length > 0 && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <MaterialCommunityIcons name="hand-heart" size={20} color={C.primary} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>{t('marketplace:detail.careCapabilitiesHeading')}</Text>
            </View>
            <View style={styles.capabilitiesList}>
              {capabilities.map((cap, idx) => (
                <View key={`cap-${idx}`} style={styles.capabilityItem}>
                  <View style={styles.capabilityDot} />
                  <Text style={styles.capabilityText}>{formatCapabilityLabel(cap)}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Condition Specializations Section */}
        {specializations.length > 0 && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <MaterialCommunityIcons name="medical-bag" size={20} color={C.primary} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>{t('marketplace:detail.specializationsHeading')}</Text>
            </View>
            <View style={styles.tagsWrap}>
              {specializations.map((spec, idx) => (
                <View key={`spec-${idx}`} style={styles.specChip}>
                  <Text style={styles.specChipText}>{formatSpecializationLabel(spec)}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* About Me & Care Philosophy */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Feather name="info" size={18} color={C.primary} style={{ marginRight: 8 }} />
            <Text style={styles.sectionTitle}>{t('marketplace:detail.aboutCareHeading')}</Text>
          </View>
          <Text style={styles.bioText}>
            {bio ? bio : t('marketplace:detail.noBioProvided')}
          </Text>
        </View>

        {/* Qualifications & Training */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Feather name="book-open" size={18} color={C.primary} style={{ marginRight: 8 }} />
            <Text style={styles.sectionTitle}>{t('marketplace:detail.qualificationsHeading')}</Text>
          </View>

          {hasTraining && (
            <View style={styles.qualificationItem}>
              <View style={styles.qualIconWrap}>
                <Feather name="book-open" size={16} color={C.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.qualName}>{t('marketplace:detail.dementiaTrainingTitle')}</Text>
                <Text style={styles.qualIssuer}>{t('marketplace:detail.reportedByCaregiver')}</Text>
              </View>
            </View>
          )}

          {qualifications.length > 0 ? (
            qualifications.map((qual, idx) => {
              const name = typeof qual === 'string' ? qual : qual.name;
              const issuer = typeof qual === 'object' ? qual.issuer : null;
              const year = typeof qual === 'object' ? qual.year : null;

              return (
                <View key={`qual-${idx}`} style={styles.qualificationItem}>
                  <View style={styles.qualIconWrap}>
                    <Feather name="book-open" size={16} color={C.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.qualName}>{name}</Text>
                    {(issuer || year) && (
                      <Text style={styles.qualIssuer}>
                        {[issuer, year].filter(Boolean).join(' · ')}
                      </Text>
                    )}
                  </View>
                </View>
              );
            })
          ) : !hasTraining ? (
            <Text style={styles.emptyNote}>
              {t('marketplace:detail.noCertsListed')}
            </Text>
          ) : null}
        </View>

        {/* Working Shifts & Availability */}
        {availability.length > 0 && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Feather name="calendar" size={18} color={C.primary} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>{t('marketplace:detail.acceptedShiftsHeading')}</Text>
            </View>
            <View style={styles.tagsWrap}>
              {availability.map((shift, idx) => (
                <View key={`shift-${idx}`} style={styles.shiftBadge}>
                  <Feather name="clock" size={13} color="#0E7A67" style={{ marginRight: 6 }} />
                  <Text style={styles.shiftBadgeText}>{formatShiftLabel(shift)}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Operating Coverage Area */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Feather name="map-pin" size={18} color={C.primary} style={{ marginRight: 8 }} />
            <Text style={styles.sectionTitle}>{t('marketplace:detail.operatingAreaHeading')}</Text>
          </View>
          <Text style={styles.areaText}>
            {t('marketplace:detail.servingAcrossPrefix')}
            <Text style={{ fontFamily: F.bold, color: C.textPrimary }}>
              {city || t('marketplace:detail.unspecifiedArea')}
            </Text>{radius != null ? t('marketplace:detail.withinKmSuffix', { km: radius }) : t('marketplace:detail.radiusUnspecifiedSuffix')}
          </Text>
        </View>

        {reportControl}

        {/* Spacer for bottom floating bar */}
        <View style={{ height: 120 }} />
      </ScrollView>

      {/* Floating CTA Bottom Bar */}
      <View style={styles.floatingBar}>
        <View style={styles.privacyReassurance}>
          <Feather name="lock" size={12} color="#059669" style={{ marginRight: 4 }} />
          <Text style={styles.privacyText}>
            {t('marketplace:detail.privacyNote')}
          </Text>
        </View>

        {isLinked ? (
          <View style={styles.activeLinkedBanner}>
            <Ionicons name="checkmark-circle" size={18} color="#065F46" style={{ marginRight: 6 }} />
            <Text style={styles.activeLinkedText}>{t('marketplace:detail.inCareTeamBanner')}</Text>
          </View>
        ) : isPending ? (
          <View style={styles.pendingBanner}>
            <Ionicons name="time-outline" size={18} color="#92400E" style={{ marginRight: 6 }} />
            <Text style={styles.pendingText}>{t('marketplace:detail.pendingRequestBanner')}</Text>
          </View>
        ) : canRequest ? (
          <Pressable
            style={styles.ctaBtn}
            android_ripple={{ color: 'rgba(255,255,255,0.22)' }}
            onPress={() => onConfirm(caregiver)}
          >
            <Text style={styles.ctaBtnText}>{ctaLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

const makeStyles = (C:ScreenColors) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: C.bg,
  },
  headerNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: C.surface,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backText: {
    fontFamily: F.medium,
    fontSize: 15,
    color: C.textPrimary,
  },
  headerTitle: {
    fontFamily: F.bold,
    fontSize: 18,
    color: C.textPrimary,
  },
  sosPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE8E7',
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  sosText: {
    fontFamily: F.bold,
    fontSize: 13,
    color: '#DC2626',
  },
  heroLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  heroLocationText: {
    fontFamily: F.medium,
    fontSize: 13,
    color: C.primary,
  },
  scroll: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },
  heroCard: {
    backgroundColor: C.surface,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 14,
  },
  heroAvatarWrap: {
    position: 'relative',
    marginBottom: 12,
  },
  heroAvatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 3,
    borderColor: C.border,
  },
  heroAvatarFallback: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: C.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.border,
  },
  heroName: {
    fontFamily: F.bold,
    fontSize: 20,
    color: C.textPrimary,
    textAlign: 'center',
  },
  heroRole: {
    fontFamily: F.semiBold,
    fontSize: 14,
    color: C.primary,
    marginTop: 3,
    textAlign: 'center',
  },
  heroRatingWrap: {
    marginTop: 10,
  },
  heroRatingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  heroRatingScore: {
    fontFamily: F.bold,
    fontSize: 13,
    color: '#92400E',
    marginRight: 4,
  },
  heroRatingReviews: {
    fontFamily: F.regular,
    fontSize: 12,
    color: '#B45309',
  },
  heroNewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  heroNewBadgeText: {
    fontFamily: F.semiBold,
    fontSize: 12,
    color: C.textSecondary,
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    marginTop: 14,
    gap: 12,
  },
  heroStatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  heroStatText: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.textPrimary,
  },
  heroLangRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  heroLangText: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textSecondary,
  },
  pricingRibbon: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 14,
    alignItems: 'center',
  },
  pricingCard: {
    flex: 1,
    alignItems: 'center',
  },
  pricingDivider: {
    width: 1,
    height: 36,
    backgroundColor: '#E2E8F0',
  },
  pricingLabel: {
    fontFamily: F.bold,
    fontSize: 10,
    color: C.textSecondary,
    textAlign: 'center',
    ...getIndicSafeTextStyle(10, { latinRatio: 1.4 }),
  },
  pricingValue: {
    fontFamily: F.bold,
    fontSize: 15,
    color: C.textPrimary,
    marginTop: 3,
    textAlign: 'center',
    ...getIndicSafeTextStyle(15, { latinRatio: 1.35 }),
  },
  pricingSub: {
    fontFamily: F.regular,
    fontSize: 11,
    color: C.textMuted,
    marginTop: 1,
  },
  sectionCard: {
    backgroundColor: C.surface,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontFamily: F.bold,
    fontSize: 15,
    color: C.textPrimary,
  },
  capabilitiesList: {
    gap: 8,
  },
  capabilityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.bg,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  capabilityDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: C.primary,
    marginRight: 10,
  },
  capabilityText: {
    fontFamily: F.medium,
    fontSize: 13,
    color: C.textPrimary,
    flex: 1,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  specChip: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  specChipText: {
    fontFamily: F.medium,
    fontSize: 12,
    color: '#1D4ED8',
  },
  bioText: {
    fontFamily: F.regular,
    fontSize: 14,
    color: C.textPrimary,
    lineHeight: 22,
  },
  qualificationItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.bg,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 8,
  },
  qualIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  qualName: {
    fontFamily: F.semiBold,
    fontSize: 13,
    color: C.textPrimary,
  },
  qualIssuer: {
    fontFamily: F.regular,
    fontSize: 11,
    color: C.textSecondary,
    marginTop: 2,
  },
  emptyNote: {
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textSecondary,
    fontStyle: 'italic',
  },
  shiftBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  shiftBadgeText: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.accent,
  },
  areaText: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textSecondary,
    lineHeight: 20,
  },
  reviewsEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
  },
  reviewsEmptyTitle: {
    fontFamily: F.bold,
    fontSize: 14,
    color: C.textPrimary,
    marginTop: 8,
  },
  reviewsEmptySub: {
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 17,
  },
  reviewsSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    padding: 14,
    borderRadius: 12,
  },
  reviewsBigScore: {
    fontFamily: F.bold,
    fontSize: 28,
    color: '#92400E',
  },
  reviewsCountText: {
    fontFamily: F.bold,
    fontSize: 13,
    color: '#92400E',
  },
  reviewsHonestSub: {
    fontFamily: F.regular,
    fontSize: 11,
    color: '#B45309',
    marginTop: 2,
  },
  floatingBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: C.surface,
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 8,
  },
  privacyReassurance: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  privacyText: {
    fontFamily: F.regular,
    fontSize: 11,
    color: '#059669',
  },
  ctaBtn: {
    backgroundColor: C.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaBtnPressed: {
    backgroundColor: C.primaryDark,
  },
  ctaBtnText: {
    fontFamily: F.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  activeLinkedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D1FAE5',
    paddingVertical: 12,
    borderRadius: 14,
  },
  activeLinkedText: {
    fontFamily: F.bold,
    fontSize: 14,
    color: '#065F46',
  },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF3C7',
    paddingVertical: 12,
    borderRadius: 14,
  },
  pendingText: {
    fontFamily: F.bold,
    fontSize: 14,
    color: '#92400E',
  },
});
