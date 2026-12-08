/**
 * SureStep — src/screens/patient/CareRequestScreen.tsx
 *
 * Care Request Submission Screen.
 * Implements the locked Care Request Final Domain Specification:
 *  - Recipient context (Self for Patient, selected Patient for Family)
 *  - Strict schedule invariant enforcement:
 *      * RECURRING: startDate, daysOfWeek, requestedShifts, endDate = null
 *      * DATE_RANGE: startDate, endDate (>= startDate), requestedShifts, daysOfWeek optional
 *      * ONE_TIME: startDate, requestedShifts, daysOfWeek = null, endDate = null
 *      * FLEXIBLE: startDate, endDate optional, daysOfWeek = null, requestedShifts nullable
 *  - Canonical capabilities (10)
 *  - Canonical shifts (9)
 *  - Proposed rate (HOURLY / DAILY in INR)
 *  - Care context notes (<= 1000 chars)
 *  - Review and submission with robust error handling
 */

import React, { useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AuthorizedAvatarImage } from '../../components/shared/AuthorizedAvatarImage';
import { KeyboardAwareScreenContainer, useKeyboardScrollIntoView } from '../../components/shared/KeyboardAwareContainer';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { useAuth } from '../../hooks/useAuth';
import { useFamilyContext } from '../../context/FamilyContext';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import type { PatientStackParams, FamilyStackParams } from '../../types/navigation.types';
import {
  SHIFT_OPTIONS,
  CAPABILITY_OPTIONS,
  type CanonicalShift,
  type CanonicalCapability,
  type CareRequestScheduleType,
  type CareRequestRateType,
  type CreateCareRequestPayload,
} from '../../types/care.types';
import {
  formatCapabilityLabel,
  formatRoleLabel,
  formatShiftLabel,
  isCanonicalCapability,
} from '../../constants/careTaxonomy';
import { createCareRequest, type CareRequestError } from '../../services/careRequestService';
import { useAppTranslation } from '../../i18n';
import { formatLocalizedCurrencyInr } from '../../i18n/formatting';

type Props =
  | NativeStackScreenProps<PatientStackParams, 'CareRequestScreen'>
  | NativeStackScreenProps<FamilyStackParams, 'CareRequestScreen'>;

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const CareRequestScreen: React.FC<Props> = ({ route, navigation }) => {
  const { t } = useAppTranslation('marketplace');
  const C = useScreenColors();
  const styles = makeStyles(C);
  const daysShort = (t('routines:editor.daysShort', { returnObjects: true }) as string[]) || [];

  const { caregiver, targetPatientId, targetPatientName } = route.params;
  const { user } = useAuth();
  const { patient: familyPatient, isOwner, hasPermission } = useFamilyContext();
  const patientCareMode = usePatientCareMode();

  const isFamilyUser = user?.role === 'FAMILY';
  const canSendCareRequest = isFamilyUser
    ? isOwner || hasPermission('Search/Request Caregivers')
    : user?.role === 'PATIENT'
      ? patientCareMode.canFindCaregivers
      : false;

  // Invariant: Patient identity resolution
  // For self-managed PATIENT role: explicitly use authenticated patient's ID.
  // For FAMILY role: require selected patient ID from validated route params or family context.
  // NEVER fallback to user.id when user is FAMILY.
  let resolvedPatientId: string | null = null;
  let resolvedPatientName: string = '';

  if (user?.role === 'PATIENT') {
    resolvedPatientId = user.id;
    resolvedPatientName = user.name || t('careRequestsUi.form.youFallback');
  } else if (user?.role === 'FAMILY') {
    resolvedPatientId = targetPatientId || familyPatient?.id || null;
    resolvedPatientName = targetPatientName || familyPatient?.name || t('careRequestsUi.form.patientFallback');
  }

  // ── State ──────────────────────────────────────────────────────────────────
  const [scheduleType, setScheduleType] = useState<CareRequestScheduleType>('RECURRING');

  // Dates
  const tomorrowStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  }, []);

  const nextMonthStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 31);
    return d.toISOString().split('T')[0];
  }, []);

  const [startDate, setStartDate] = useState<string>(tomorrowStr);
  const [endDate, setEndDate] = useState<string>(nextMonthStr);

  // Days of week (for RECURRING and DATE_RANGE)
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);

  // Shifts
  const [selectedShifts, setSelectedShifts] = useState<CanonicalShift[]>(['DAY_SHIFT']);

  // Capabilities
  const initialCanonicalCaps = (caregiver.careCapabilities || caregiver.care_capabilities || []).filter(isCanonicalCapability);
  const [selectedCaps, setSelectedCaps] = useState<CanonicalCapability[]>(
    initialCanonicalCaps.length > 0 ? [initialCanonicalCaps[0]] : ['hygiene_bathing'],
  );

  // Rate
  const initialRate = caregiver.hourlyRateInr || 400;
  const [rateType, setRateType] = useState<CareRequestRateType>('HOURLY');
  const [rateAmount, setRateAmount] = useState<string>(String(initialRate));

  // Context Notes
  const [notes, setNotes] = useState<string>('');

  // UI state
  const [submitting, setSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // ── Handlers ───────────────────────────────────────────────────────────────

  const toggleDay = (dayNum: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(dayNum) ? prev.filter((d) => d !== dayNum) : [...prev, dayNum].sort(),
    );
  };

  const toggleShift = (shiftId: CanonicalShift) => {
    setSelectedShifts((prev) =>
      prev.includes(shiftId) ? prev.filter((s) => s !== shiftId) : [...prev, shiftId],
    );
  };

  const toggleCap = (capId: CanonicalCapability) => {
    setSelectedCaps((prev) =>
      prev.includes(capId) ? prev.filter((c) => c !== capId) : [...prev, capId],
    );
  };

  const validate = (): boolean => {
    const errors: Record<string, string> = {};

    if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      errors.startDate = t('careRequestsUi.form.startDateError');
    }

    if (scheduleType === 'DATE_RANGE') {
      if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        errors.endDate = t('careRequestsUi.form.endDateRequiredError');
      } else if (endDate < startDate) {
        errors.endDate = t('careRequestsUi.form.endDateOrderError');
      }
    }

    if (scheduleType === 'RECURRING') {
      if (daysOfWeek.length === 0) {
        errors.daysOfWeek = t('careRequestsUi.form.daysRequiredError');
      }
      if (selectedShifts.length === 0) {
        errors.shifts = t('careRequestsUi.form.shiftsRecurringError');
      }
    }

    if (scheduleType === 'DATE_RANGE' || scheduleType === 'ONE_TIME') {
      if (selectedShifts.length === 0) {
        errors.shifts = t('careRequestsUi.form.shiftsRequiredError');
      }
    }

    const parsedRate = parseFloat(rateAmount);
    if (isNaN(parsedRate) || parsedRate <= 0) {
      errors.rate = t('careRequestsUi.form.rateError');
    }

    if (notes.length > 1000) {
      errors.notes = t('careRequestsUi.form.notesLengthError');
    }

    if (!resolvedPatientId) {
      errors.patient = isFamilyUser
        ? t('careRequestsUi.form.patientRequiredFamilyError')
        : t('careRequestsUi.form.patientUnresolvedError');
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async () => {
    if (!canSendCareRequest) {
      Alert.alert(
        t('careRequestsUi.form.permRequiredTitle'),
        isFamilyUser
          ? t('careRequestsUi.form.permRequiredFamilyBody')
          : t('careRequestsUi.form.permRequiredPatientBody'),
      );
      return;
    }
    if (!resolvedPatientId) {
      Alert.alert(
        t('careRequestsUi.form.missingPatientTitle'),
        isFamilyUser
          ? t('careRequestsUi.form.missingPatientFamilyBody')
          : t('careRequestsUi.form.missingPatientSelfBody'),
      );
      return;
    }

    if (!validate()) {
      Alert.alert(t('careRequestsUi.form.validationErrorTitle'), t('careRequestsUi.form.validationErrorBody'));
      return;
    }

    // Build payload respecting strict schedule invariants
    const payload: CreateCareRequestPayload = {
      patientId: resolvedPatientId,
      caregiverId: caregiver.id,
      scheduleType,
      startDate,
      endDate: scheduleType === 'DATE_RANGE' || (scheduleType === 'FLEXIBLE' && endDate) ? endDate : null,
      daysOfWeek: scheduleType === 'RECURRING' || (scheduleType === 'DATE_RANGE' && daysOfWeek.length > 0) ? daysOfWeek : null,
      requestedShifts: scheduleType === 'FLEXIBLE' && selectedShifts.length === 0 ? null : selectedShifts,
      requestedCapabilities: selectedCaps,
      proposedRateType: rateType,
      proposedRateInr: parseFloat(rateAmount),
      careContextNotes: notes.trim() ? notes.trim() : null,
    };

    setSubmitting(true);
    try {
      const createdRequest = await createCareRequest(payload);
      Alert.alert(
        t('careRequestsUi.form.sentTitle'),
        t('careRequestsUi.form.sentBody', { name: caregiver.name }),
        [
          {
            text: t('careRequestsUi.form.viewRequestsBtn'),
            onPress: () => {
              (navigation as any).navigate('CareRequestsListScreen', {
                initialTab: 'PENDING',
                targetPatientId: resolvedPatientId,
              });
            },
          },
        ],
      );
    } catch (err: any) {
      const error = err as CareRequestError;
      console.warn('[CareRequestScreen] Submission failed:', error);

      let title = t('careRequestsUi.form.submitErrorTitle');
      let msg = error.message;

      if (error.code === 'DUPLICATE_REQUEST_PENDING') {
        title = t('careRequestsUi.form.dupPendingTitle');
        msg = t('careRequestsUi.form.dupPendingBody', { name: caregiver.name });
      } else if (error.code === 'ACTIVE_RELATIONSHIP_EXISTS') {
        title = t('careRequestsUi.form.alreadyConnectedTitle');
        msg = t('careRequestsUi.form.alreadyConnectedBody', { name: caregiver.name });
      } else if (error.code === 'DISCOVERY_MANAGED_BY_FAMILY') {
        title = t('careRequestsUi.form.managedByFamilyTitle');
        msg = t('careRequestsUi.form.managedByFamilyBody');
      } else if (error.statusCode === 409 && error.code === 'CAREGIVER_CAPACITY_EXCEEDED') {
        title = t('careRequestsUi.form.capacityFullTitle');
        msg = t('careRequestsUi.form.capacityFullBody', { name: caregiver.name });
      }

      Alert.alert(title, msg);
    } finally {
      setSubmitting(false);
    }
  };

  const scrollProps = useKeyboardScrollIntoView();

  return (
    <ScreenContainer edges={['top', 'left', 'right']} style={styles.screen}>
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
          <Text style={styles.headerTitle}>{t('careRequestsUi.form.title')}</Text>
        </View>
      </View>

      <KeyboardAwareScreenContainer applyBottomSafeArea>
        <ScrollView
          ref={scrollProps.scrollRef}
          onScroll={scrollProps.onScroll}
          scrollEventThrottle={scrollProps.scrollEventThrottle}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Selected Caregiver Compact Summary */}
          <View style={styles.caregiverSummaryCard}>
            <AuthorizedAvatarImage
              uri={caregiver.photoUrl || caregiver.profile_photo_url}
              style={styles.cgAvatarImg}
              accessibilityLabel={t('common:account.profilePhoto', { name: caregiver.name })}
              fallback={
                <View style={styles.cgAvatarFallback}>
                  <Ionicons name="person" size={24} color={C.accent} />
                </View>
              }
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.cgNameText}>{caregiver.name}</Text>
              <Text style={styles.cgRoleText}>
                {(caregiver.professionalRole || caregiver.professional_role)
                  ? formatRoleLabel(caregiver.professionalRole || caregiver.professional_role)
                  : t('careRequestsUi.form.caregiverRoleFallback')} · {caregiver.serviceCity || caregiver.location || t('careRequestsUi.form.cityFallback')}
              </Text>
            </View>
          </View>
          {/* SECTION A: CARE RECIPIENT */}
          <View style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="person-circle-outline" size={20} color={C.accent} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>{t('careRequestsUi.form.careRecipientTitle')}</Text>
            </View>

            <View style={styles.recipientBox}>
              <View style={styles.recipientAvatarCircle}>
                <Ionicons name="person" size={20} color={C.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.recipientName}>
                  {resolvedPatientName || (isFamilyUser ? t('careRequestsUi.form.noPatientSelected') : t('careRequestsUi.form.youFallback'))}
                </Text>
                <Text style={styles.recipientContext}>
                  {isFamilyUser
                    ? (resolvedPatientId
                        ? t('careRequestsUi.form.arrangedByFamily', { name: user?.name || t('careRequestsUi.form.familyFallback') })
                        : t('careRequestsUi.form.selectPatientHint'))
                    : t('careRequestsUi.form.requestingSelfHint')}
                </Text>
              </View>
            </View>

            {!resolvedPatientId && (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle" size={18} color="#DC2626" style={{ marginRight: 8 }} />
                <Text style={styles.errorBannerText}>
                  {isFamilyUser
                    ? t('careRequestsUi.form.missingPatientBannerFamily')
                    : t('careRequestsUi.form.missingPatientBannerSelf')}
                </Text>
              </View>
            )}

            <View style={styles.privacyNoteBox}>
              <Ionicons name="shield-outline" size={14} color="#059669" style={{ marginRight: 6, marginTop: 1 }} />
              <Text style={styles.privacyNoteText}>
                {t('careRequestsUi.form.privacyNote')}
              </Text>
            </View>
          </View>

          {/* SECTION B: SCHEDULE */}
          <View style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="calendar-outline" size={20} color={C.accent} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>{t('careRequestsUi.form.scheduleTermsTitle')}</Text>
            </View>

            {/* Schedule Type Selector */}
            <Text style={styles.inputLabel}>{t('careRequestsUi.form.scheduleTypeLabel')}</Text>
            <View style={styles.segmentedRow}>
              {(['RECURRING', 'DATE_RANGE', 'ONE_TIME', 'FLEXIBLE'] as const).map((sType) => (
                <Pressable
                  key={sType}
                  style={[
                    styles.segmentBtn,
                    scheduleType === sType && styles.segmentBtnActive,
                  ]}
                  onPress={() => setScheduleType(sType)}
                >
                  <Text
                    style={[
                      styles.segmentBtnText,
                      scheduleType === sType && styles.segmentBtnTextActive,
                    ]}
                  >
                    {(t as any)(`careRequestsUi.scheduleTypes.${sType}`)}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Dates */}
            <View style={styles.dateInputsRow}>
              <View style={{ flex: 1, marginRight: scheduleType === 'DATE_RANGE' || scheduleType === 'FLEXIBLE' ? 8 : 0 }}>
                <Text style={styles.inputLabel}>{t('careRequestsUi.form.startDateLabel')}</Text>
                <TextInput
                  style={[styles.textInput, formErrors.startDate && styles.textInputError]}
                  value={startDate}
                  onChangeText={setStartDate}
                  placeholder="2026-10-01"
                  placeholderTextColor={C.textMuted}
                />
                {formErrors.startDate && <Text style={styles.errorSubText}>{formErrors.startDate}</Text>}
              </View>

              {(scheduleType === 'DATE_RANGE' || scheduleType === 'FLEXIBLE') && (
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={styles.inputLabel}>
                    {scheduleType === 'DATE_RANGE' ? t('careRequestsUi.form.endDateRequiredLabel') : t('careRequestsUi.form.endDateOptionalLabel')}
                  </Text>
                  <TextInput
                    style={[styles.textInput, formErrors.endDate && styles.textInputError]}
                    value={endDate}
                    onChangeText={setEndDate}
                    placeholder="2026-10-31"
                    placeholderTextColor={C.textMuted}
                  />
                  {formErrors.endDate && <Text style={styles.errorSubText}>{formErrors.endDate}</Text>}
                </View>
              )}
            </View>

            {/* Days of Week (for RECURRING or DATE_RANGE) */}
            {(scheduleType === 'RECURRING' || scheduleType === 'DATE_RANGE') && (
              <View style={{ marginTop: 14 }}>
                <Text style={styles.inputLabel}>
                  {scheduleType === 'RECURRING' ? t('careRequestsUi.form.daysRequiredLabel') : t('careRequestsUi.form.daysOptionalLabel')}
                </Text>
                <View style={styles.daysRow}>
                  {DAY_ORDER.map((dayNum) => {
                    const isSelected = daysOfWeek.includes(dayNum);
                    return (
                      <Pressable
                        key={dayNum}
                        style={[styles.dayChip, isSelected && styles.dayChipActive]}
                        onPress={() => toggleDay(dayNum)}
                      >
                        <Text style={[styles.dayChipText, isSelected && styles.dayChipTextActive]}>
                          {daysShort[dayNum] || dayNum}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {formErrors.daysOfWeek && <Text style={styles.errorSubText}>{formErrors.daysOfWeek}</Text>}
              </View>
            )}

            {/* Requested Shifts */}
            <View style={{ marginTop: 14 }}>
              <Text style={styles.inputLabel}>
                {scheduleType === 'FLEXIBLE' ? t('careRequestsUi.form.shiftsOptionalLabel') : t('careRequestsUi.form.shiftsRequiredLabel')}
              </Text>
              <View style={styles.chipsWrap}>
                {SHIFT_OPTIONS.map((shift) => {
                  const isSelected = selectedShifts.includes(shift.id);
                  return (
                    <Pressable
                      key={shift.id}
                      style={[styles.shiftChip, isSelected && styles.shiftChipActive]}
                      onPress={() => toggleShift(shift.id)}
                    >
                      <Ionicons
                        name={shift.icon}
                        size={14}
                        color={isSelected ? '#FFFFFF' : C.textSecondary}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={[styles.shiftChipText, isSelected && styles.shiftChipTextActive]}>
                        {formatShiftLabel(shift.id)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {formErrors.shifts && <Text style={styles.errorSubText}>{formErrors.shifts}</Text>}
            </View>
          </View>

          {/* SECTION C: CARE NEEDS */}
          <View style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="medkit-outline" size={20} color={C.accent} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>{t('careRequestsUi.form.careNeedsTitle')}</Text>
            </View>
            <Text style={styles.cardSub}>{t('careRequestsUi.form.careNeedsSub')}</Text>

            <View style={styles.chipsWrap}>
              {CAPABILITY_OPTIONS.map((cap) => {
                const isSelected = selectedCaps.includes(cap.id);
                return (
                  <Pressable
                    key={cap.id}
                    style={[styles.capChip, isSelected && styles.capChipActive]}
                    onPress={() => toggleCap(cap.id)}
                  >
                    <Ionicons
                      name={cap.icon}
                      size={14}
                      color={isSelected ? '#FFFFFF' : C.primary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.capChipText, isSelected && styles.capChipTextActive]}>
                      {formatCapabilityLabel(cap.id)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* SECTION D: RATE PROPOSAL */}
          <View style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="cash-outline" size={20} color={C.accent} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>{t('careRequestsUi.form.proposedRateTitle')}</Text>
            </View>

            <View style={styles.rateTypeRow}>
              <Pressable
                style={[styles.rateTypeBtn, rateType === 'HOURLY' && styles.rateTypeBtnActive]}
                onPress={() => setRateType('HOURLY')}
              >
                <Text style={[styles.rateTypeBtnText, rateType === 'HOURLY' && styles.rateTypeBtnTextActive]}>
                  {t('careRequestsUi.rateTypes.HOURLY')}
                </Text>
              </Pressable>
              <Pressable
                style={[styles.rateTypeBtn, rateType === 'DAILY' && styles.rateTypeBtnActive]}
                onPress={() => setRateType('DAILY')}
              >
                <Text style={[styles.rateTypeBtnText, rateType === 'DAILY' && styles.rateTypeBtnTextActive]}>
                  {t('careRequestsUi.rateTypes.DAILY')}
                </Text>
              </Pressable>
            </View>

            <View style={styles.rateInputRow}>
              <Text style={styles.currencyPrefix}>₹</Text>
              <TextInput
                style={[styles.rateInput, formErrors.rate && styles.textInputError]}
                keyboardType="numeric"
                value={rateAmount}
                onChangeText={setRateAmount}
                placeholder="400"
                placeholderTextColor={C.textMuted}
              />
              <Text style={styles.rateUnitSuffix}>
                {rateType === 'HOURLY' ? t('careRequestsUi.form.perHourSuffix') : t('careRequestsUi.form.perDaySuffix')}
              </Text>
            </View>
            {formErrors.rate && <Text style={styles.errorSubText}>{formErrors.rate}</Text>}
          </View>

          {/* SECTION E: CONTEXT NOTES */}
          <View style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="document-text-outline" size={20} color={C.accent} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>{t('careRequestsUi.form.contextNotesTitle')}</Text>
            </View>
            <Text style={styles.cardSub}>
              {t('careRequestsUi.form.contextNotesSub')}
            </Text>

            <TextInput
              style={styles.notesInput}
              multiline
              numberOfLines={4}
              maxLength={1000}
              value={notes}
              onChangeText={setNotes}
              placeholder={t('careRequestsUi.form.contextNotesPlaceholder')}
              placeholderTextColor={C.textMuted}
            />
            <View style={styles.notesCounterWrap}>
              <Text style={styles.notesCounterText}>{t('careRequestsUi.form.notesCount', { count: notes.length })}</Text>
            </View>
          </View>

          {/* SECTION F: REVIEW & SUBMIT */}
          <View style={styles.summaryCard}>
            <Text style={styles.summaryTitle}>{t('careRequestsUi.form.proposalSummaryTitle')}</Text>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{t('careRequestsUi.form.caregiverLabel')}</Text>
              <Text style={styles.summaryVal}>{caregiver.name}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{t('careRequestsUi.form.recipientLabel')}</Text>
              <Text style={styles.summaryVal}>
                {resolvedPatientName || (isFamilyUser ? t('careRequestsUi.form.patientFallback') : t('careRequestsUi.form.youFallback'))}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{t('careRequestsUi.form.scheduleLabel')}</Text>
              <Text style={styles.summaryVal}>
                {scheduleType === 'RECURRING'
                  ? t('careRequestsUi.form.weeklyRecurringLabel')
                  : scheduleType === 'DATE_RANGE'
                  ? t('careRequestsUi.form.dateRangeSpan', { start: startDate, end: endDate })
                  : scheduleType === 'ONE_TIME'
                  ? t('careRequestsUi.form.oneTimeOn', { date: startDate })
                  : t('careRequestsUi.scheduleTypes.FLEXIBLE')}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{t('careRequestsUi.form.proposedRateLabel')}</Text>
              <Text style={styles.summaryVal}>
                {formatLocalizedCurrencyInr(Number(rateAmount) || 0)} {rateType === 'HOURLY' ? t('careRequestsUi.list.ratePerHr') : t('careRequestsUi.list.ratePerDay')}
              </Text>
            </View>

            <View style={styles.expiryNotice}>
              <Ionicons name="time-outline" size={14} color="#B45309" style={{ marginRight: 6 }} />
              <Text style={styles.expiryNoticeText}>
                {t('careRequestsUi.form.expiryNotice')}
              </Text>
            </View>

            <Pressable
              style={[
                styles.submitBtn,
                (submitting || !resolvedPatientId || !canSendCareRequest) && { opacity: 0.6 },
              ]}
              android_ripple={{ color: 'rgba(255,255,255,0.22)' }}
              onPress={handleSubmit}
              disabled={submitting || !resolvedPatientId || !canSendCareRequest}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.submitBtnText}>{t('careRequestsUi.form.sendRequestBtn')}</Text>
              )}
            </Pressable>

            <Text style={styles.requestReassuranceText}>
              {t('careRequestsUi.form.sendReassurance')}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAwareScreenContainer>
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
    color: C.error,
  },
  caregiverSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surface,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: C.border,
    gap: 12,
  },
  cgAvatarImg: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.border,
  },
  cgAvatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E6F4F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cgNameText: {
    fontFamily: F.bold,
    fontSize: 16,
    color: C.textPrimary,
  },
  cgRoleText: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textSecondary,
    marginTop: 2,
  },
  requestReassuranceText: {
    fontFamily: F.regular,
    fontSize: 12,
    lineHeight: 17,
    color: C.textSecondary,
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 10,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: C.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: F.bold,
    fontSize: 15,
    color: C.textPrimary,
  },
  cardSub: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textSecondary,
    marginBottom: 12,
  },
  recipientBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surfaceAlt,
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
  },
  recipientAvatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  recipientName: {
    fontFamily: F.semiBold,
    fontSize: 14,
    color: C.textPrimary,
  },
  recipientContext: {
    fontFamily: F.regular,
    fontSize: 12,
    color: C.textSecondary,
    marginTop: 2,
  },
  privacyNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: C.safe,
    padding: 10,
    borderRadius: 10,
  },
  privacyNoteText: {
    fontFamily: F.regular,
    fontSize: 11,
    color: C.safeText,
    flex: 1,
    lineHeight: 16,
  },
  inputLabel: {
    fontFamily: F.medium,
    fontSize: 13,
    color: C.textPrimary,
    marginBottom: 6,
  },
  segmentedRow: {
    flexDirection: 'row',
    backgroundColor: C.surfaceAlt,
    borderRadius: 10,
    padding: 3,
    marginBottom: 14,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  segmentBtnActive: {
    backgroundColor: C.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentBtnText: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.textSecondary,
  },
  segmentBtnTextActive: {
    fontFamily: F.bold,
    color: C.accent,
  },
  dateInputsRow: {
    flexDirection: 'row',
  },
  textInput: {
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontFamily: F.regular,
    color: C.textPrimary,
  },
  textInputError: {
    borderColor: '#EF4444',
    backgroundColor: C.dangerBg,
  },
  errorSubText: {
    fontFamily: F.regular,
    fontSize: 11,
    color: '#EF4444',
    marginTop: 4,
  },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dayChip: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  dayChipActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  dayChipText: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.textSecondary,
  },
  dayChipTextActive: {
    color: '#FFFFFF',
    fontFamily: F.bold,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  shiftChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surfaceAlt,
  },
  shiftChipActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  shiftChipText: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.textPrimary,
  },
  shiftChipTextActive: {
    color: '#FFFFFF',
    fontFamily: F.bold,
  },
  capChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  capChipActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  capChipText: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.textPrimary,
  },
  capChipTextActive: {
    color: '#FFFFFF',
    fontFamily: F.bold,
  },
  rateTypeRow: {
    flexDirection: 'row',
    marginBottom: 12,
    gap: 10,
  },
  rateTypeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    backgroundColor: C.surfaceAlt,
  },
  rateTypeBtnActive: {
    backgroundColor: '#EFF6FF',
    borderColor: C.primary,
  },
  rateTypeBtnText: {
    fontFamily: F.medium,
    fontSize: 13,
    color: C.textSecondary,
  },
  rateTypeBtnTextActive: {
    color: C.accent,
    fontFamily: F.bold,
  },
  rateInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  currencyPrefix: {
    fontFamily: F.bold,
    fontSize: 16,
    color: C.textPrimary,
    marginRight: 6,
  },
  rateInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: F.semiBold,
    color: C.textPrimary,
  },
  rateUnitSuffix: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textSecondary,
    marginLeft: 6,
  },
  notesInput: {
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 13,
    fontFamily: F.regular,
    color: C.textPrimary,
    textAlignVertical: 'top',
    minHeight: 80,
  },
  notesCounterWrap: {
    alignItems: 'flex-end',
    marginTop: 4,
  },
  notesCounterText: {
    fontFamily: F.regular,
    fontSize: 11,
    color: C.textMuted,
  },
  summaryCard: {
    backgroundColor: C.surface,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: C.border,
    marginTop: 4,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  summaryTitle: {
    fontFamily: F.bold,
    fontSize: 15,
    color: C.textPrimary,
    marginBottom: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  summaryLabel: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textSecondary,
  },
  summaryVal: {
    fontFamily: F.semiBold,
    fontSize: 13,
    color: C.textPrimary,
  },
  expiryNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    padding: 10,
    borderRadius: 8,
    marginTop: 14,
    marginBottom: 16,
  },
  expiryNoticeText: {
    fontFamily: F.regular,
    fontSize: 11,
    color: '#92400E',
    flex: 1,
  },
  submitBtn: {
    backgroundColor: C.primary,
    borderRadius: 12,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnPressed: {
    backgroundColor: C.primaryDark,
  },
  submitBtnText: {
    fontFamily: F.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.dangerBg,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 8,
    marginTop: 10,
    marginBottom: 6,
    padding: 10,
  },
  errorBannerText: {
    flex: 1,
    fontFamily: F.medium,
    fontSize: 12,
    color: C.error,
  },
});
