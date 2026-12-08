import {useRolePalette} from '../../../theme/rolePalette';

/**
 * SureStep — src/screens/auth/caregiver-onboarding/Step9Review.tsx
 * Caregiver Onboarding Step 9: Expandable profile review.
 */

import React, { useState } from 'react';

import {
  Image,
  Pressable,
  Text,
  View,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';

import { OnboardingLayout } from '../../../components/onboarding/OnboardingLayout';

import {
  getLanguageDisplayName,
} from '../../../constants/languages';
import {
  formatCapabilityLabel,
  formatShiftLabel,
  formatSpecializationLabel,
} from '../../../constants/careTaxonomy';
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  useAppTranslation,
} from '../../../i18n';

import type {
  CaregiverOnboardingState,
} from './CaregiverOnboardingScreen';

interface Step9Props {
  data: CaregiverOnboardingState;

  onJumpToStep: (stepNumber: number) => void;
  onSubmit: () => void;
  onBack: () => void;
  submitting: boolean;
  submitError?: string | null;
}

type IconName = keyof typeof Ionicons.glyphMap;

const ROLE_LABELS: Record<string, string> = {
  DEMENTIA_SPECIALIST: 'Dementia Care Specialist',
  GERIATRIC_CAREGIVER: 'Geriatric Caregiver',
  NURSE_CLINICAL: 'Nursing & Clinical Assistant',
  GENERAL_CAREGIVER: 'General Home Care Aide',
  PALLIATIVE_CARE: 'Palliative & End-of-Life Care',
  COMPANION: 'Companion Caregiver',
  OTHER: 'Other Care Professional',
};

const SPECIALIZATION_LABELS: Record<string, string> = {
  alzheimers: "Alzheimer's Disease",
  vascular_dementia: 'Vascular Dementia',
  lewy_body: 'Lewy Body Dementia',
  ftd: 'Frontotemporal Dementia (FTD)',
  mci: 'Mild Cognitive Impairment (MCI)',
  parkinsons: "Parkinson's Disease",
  post_stroke: 'Post-Stroke Recovery',
};

/* Formatting helpers */

const humanize = (value: string): string =>
  value
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (letter) =>
      letter.toUpperCase()
    );

const formatDate = (
  value: string,
  locale: string,
  fallback: string,
): string => {
  if (!value) return fallback;

  const date = new Date(`${value}T12:00:00`);

  if (isNaN(date.getTime())) return value;

  return formatLocalizedDate(date, locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const formatYears = (
  value: number | null,
  t: (k: string, opts?: any) => string,
): string => {
  if (value === null) {
    return t('shared.notSpecified');
  }

  return t('caregiverSteps.step3.presetYear', { count: value });
};

const formatRate = (
  value: string,
  unit: string,
  locale: string,
  t: (k: string, opts?: any) => string,
): string => {
  const trimmed = value.trim();

  if (!trimmed) return t('caregiverSteps.step9.negotiable');

  if (
    !/^\d+(\.\d{1,2})?$/.test(trimmed) ||
    !Number.isFinite(Number(trimmed)) ||
    Number(trimmed) <= 0
  ) {
    return t('caregiverSteps.step9.invalidAmount');
  }

  const formatted = formatLocalizedNumber(Number(trimmed), locale, {
    maximumFractionDigits: 2,
  });

  return `₹${formatted}/${unit}`;
};

/* Reusable detail row */

interface DetailRowProps {
  label: string;
  value: string;
}

const DetailRow: React.FC<
  DetailRowProps
> = ({
  label,
  value,
}) => {
  const { t } = useAppTranslation('onboarding');
  return (
  <View className="flex-row items-start justify-between gap-[12px] py-[5px]">

    <Text className="flex-1 font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
      {label}
    </Text>

    <Text className="flex-1 text-right font-inter-medium text-[13px] leading-[19px] text-care-ink dark:text-[#F5F7F6]">
      {value || t('shared.notProvided')}
    </Text>

  </View>
  );
};

/* Reusable text label */

const DetailHeading: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => (
  <Text className="mb-[8px] font-inter-semibold text-[13px] leading-[19px] text-care-ink dark:text-[#F5F7F6]">
    {children}
  </Text>
);

/* Reusable selected items list */

interface SelectionListProps {
  items: string[];
  emptyText?: string;
  icon?: IconName;
}

const SelectionList: React.FC<
  SelectionListProps
> = ({
  items,
  emptyText,
  icon = 'checkmark-circle-outline',
}) => {
  const { t } = useAppTranslation('onboarding');
  const stepPalette=useRolePalette('CAREGIVER');


  if (items.length === 0) {
    return (
      <Text className="font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
        {emptyText ?? t('shared.noneSelected')}
      </Text>
    );
  }

  return (
    <View className="gap-[10px]">

      {items.map((item, index) => (

        <View
          key={`${item}-${index}`}
          className="flex-row items-start gap-[8px]"
        >

          <Ionicons
            name={icon}
            size={18}
            color={stepPalette.dark?stepPalette.accent:'#0E7A67'}
          />

          <Text className="flex-1 font-inter-regular text-[13px] leading-[19px] text-care-ink dark:text-[#F5F7F6]">
            {item}
          </Text>

        </View>

      ))}

    </View>
  );
};

/* Reusable expandable section */

interface ReviewSectionProps {
  title: string;
  summary: string;
  icon: IconName;
  expanded: boolean;
  disabled?: boolean;
  showDivider?: boolean;
  onToggle: () => void;
  onEdit: () => void;
  children: React.ReactNode;
}

const ReviewSection: React.FC<
  ReviewSectionProps
> = ({
  title,
  summary,
  icon,
  expanded,
  disabled = false,
  showDivider = true,
  onToggle,
  onEdit,
  children,
}) => {
  const { t } = useAppTranslation('onboarding');
  const palette = useRolePalette('CAREGIVER');
  return (
  <View>

    {/* Section header */}

    <View className="min-h-[76px] flex-row items-center gap-[8px] py-[12px]">

      {/* Expandable section button */}

      <Pressable
        onPress={onToggle}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${summary}`}
        accessibilityState={{
          expanded,
          disabled,
        }}
        className="min-h-[48px] flex-1 flex-row items-center gap-[10px] active:opacity-70"
      >

        {/* Section icon */}

        <View className="h-[40px] w-[40px] items-center justify-center rounded-[12px] bg-[#E1F2F4] dark:bg-[#203D43]">

          <Ionicons
            name={icon}
            size={21}
            color={palette.accent}
          />

        </View>

        {/* Section information */}

        <View className="flex-1">

          <Text className="font-inter-semibold text-[13px] leading-[19px] text-care-ink dark:text-[#F5F7F6]">
            {title}
          </Text>

          <Text
            numberOfLines={expanded ? undefined : 2}
            className="mt-[3px] font-inter-regular text-[12px] leading-[17px] text-care-muted dark:text-[#B5C4BD]"
          >
            {summary}
          </Text>

        </View>

        <Ionicons
          name={
            expanded
              ? 'chevron-up'
              : 'chevron-down'
          }
          size={15}
          color={palette.muted}
        />

      </Pressable>

      {/* Edit button */}

      <Pressable
        onPress={onEdit}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={t('caregiverSteps.step5.editItemA11y', { name: title })}
        accessibilityState={{ disabled }}
        className={`min-h-[44px] flex-row items-center justify-center gap-[4px] rounded-[10px] bg-care-selected dark:bg-[#203E32] px-[10px] active:opacity-70 ${
          disabled ? 'opacity-50' : ''
        }`}
      >

        <Ionicons
          name="pencil-outline"
          size={13}
          color={palette.dark ? '#6EE7B7' : '#0E7A67'}
        />

        <Text className="font-inter-semibold text-[12px] text-brand-dark dark:text-[#9CE2D0]">
          {t('shared.edit')}
        </Text>

      </Pressable>

    </View>

    {/* Expanded details */}

    {expanded && (
      <View className="mb-[12px] rounded-[12px] border border-care-border dark:border-[#384B43] bg-care-canvas dark:bg-[#121816] p-[12px]">
        {children}
      </View>
    )}

    {showDivider && (
      <View className="h-px bg-care-border dark:bg-[#30453B]" />
    )}

  </View>
  );
};

/* Main caregiver review screen */

export const Step9Review: React.FC<
  Step9Props
> = ({
  data,
  onJumpToStep,
  onSubmit,
  onBack,
  submitting,
  submitError,
}) => {
  const { t, i18n } = useAppTranslation(['onboarding', 'marketplace']);
  const stepPalette=useRolePalette('CAREGIVER');


  const [expandedSections, setExpandedSections] =
    useState<number[]>([]);

  /* Expand and collapse sections */

  const toggleSection = (
    stepNumber: number
  ) => {
    if (submitting) return;

    setExpandedSections((previous) =>
      previous.includes(stepNumber)
        ? previous.filter(
            (item) => item !== stepNumber
          )
        : [...previous, stepNumber]
    );
  };

  /* Edit onboarding information */

  const handleEdit = (
    stepNumber: number
  ) => {
    if (submitting) return;

    onJumpToStep(stepNumber);
  };

  const sectionProps = (
    stepNumber: number
  ) => ({
    expanded:
      expandedSections.includes(stepNumber),

    disabled: submitting,

    onToggle: () =>
      toggleSection(stepNumber),

    onEdit: () =>
      handleEdit(stepNumber),
  });

  /* Formatted profile values */

  const roleLabel = data.professionalRole
    ? t(`onboarding:caregiverSteps.step2.roles.${data.professionalRole}.title` as any, {
        defaultValue: ROLE_LABELS[data.professionalRole] || humanize(data.professionalRole),
      })
    : t('onboarding:shared.notSelected');

  const languageLabel =
    data.language
      ? t(`onboarding:languageNames.${getLanguageDisplayName(data.language)}` as any, {
          defaultValue: getLanguageDisplayName(data.language) || data.language,
        })
      : t('onboarding:shared.notSelected');

  const totalExperience =
    formatYears(data.yearsExperience, t);

  const dementiaExperience =
    formatYears(data.dementiaExperienceYears, t);

  const serviceArea =
    data.serviceCity.trim() ||
    data.city.trim() ||
    t('onboarding:shared.notSpecified');

  const radiusLabel =
    data.serviceRadiusKm !== null
      ? `${data.serviceRadiusKm} ${t('onboarding:caregiverSteps.step7.kmUnit')}`
      : t('onboarding:shared.notSpecified');

  const capacityLabel =
    data.maxPatients !== null
      ? t('onboarding:caregiverSteps.step9.summaries.patientCapacity', { count: data.maxPatients })
      : t('onboarding:shared.notSpecified');

  const hourlyRateLabel =
    formatRate(data.hourlyRate, t('onboarding:caregiverSteps.step9.perHrUnit'), i18n.language, t);

  const dailyRateLabel =
    formatRate(data.dailyRate, t('onboarding:caregiverSteps.step9.perDayUnit'), i18n.language, t);

  const visibilityLabel = t('onboarding:caregiverSteps.step9.privateProfile');

  /* Summary values */

  const personalSummary =
    [data.name, data.city]
      .filter(Boolean)
      .join(' · ') || t('onboarding:shared.notProvided');

  const experienceSummary =
    data.dementiaExperienceYears === null
      ? t('onboarding:caregiverSteps.step9.summaries.expTotalWithNone', { total: totalExperience })
      : t('onboarding:caregiverSteps.step9.summaries.expTotalWithDementia', {
          total: totalExperience,
          dementia: dementiaExperience,
        });

  const capabilitySummary =
    `${t('onboarding:caregiverSteps.step9.summaries.skillCount', {
      count: data.careCapabilities.length,
    })} · ${t('onboarding:caregiverSteps.step9.summaries.specCount', {
      count: data.specializations.length,
    })}`;

  const qualificationSummary =
    data.qualifications.length > 0
      ? t('onboarding:caregiverSteps.step9.summaries.credAdded', { count: data.qualifications.length })
      : t('onboarding:caregiverSteps.step9.summaries.credNoneOptional');

  const languageSummary =
    data.languagesSpoken.length > 0
      ? data.languagesSpoken
          .map((lang) => t(`onboarding:languageNames.${lang}` as any, { defaultValue: lang }))
          .join(', ')
      : t('onboarding:shared.noneSelected');

  const availabilitySummary =
    [serviceArea, radiusLabel]
      .filter(Boolean)
      .join(' · ');

  const pricingSummary =
    `${data.hourlyRate.trim()
      ? hourlyRateLabel
      : data.dailyRate.trim()
        ? dailyRateLabel
        : t('onboarding:caregiverSteps.step9.negotiableRates')
    } · ${visibilityLabel}`;

  /* Submission */

  const handleSubmit = () => {
    if (submitting) return;

    onSubmit();
  };

  return (
    <OnboardingLayout
      title={t('onboarding:caregiverSteps.step9.title')}
      subtitle={t('onboarding:caregiverSteps.step9.subtitle')}
      currentStep={9}
      totalSteps={9}
      iconName="checkmark-done-circle-outline"
      backgroundVariant="ocean"
      layoutVariant="minimal"
      onBack={() => {
        if (!submitting) onBack();
      }}
      onNext={handleSubmit}
      nextLabel={t('onboarding:caregiverSteps.step9.completeProfile')}
      isNextLoading={submitting}
      isNextDisabled={submitting}
    >

      <View className="gap-[12px]">

        {/* Submission error banner */}

        {!!submitError && (
          <View
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            className="flex-row items-start gap-[10px] rounded-[12px] border border-red-200 dark:border-[#642C30] bg-red-50 dark:bg-[#382222] p-[12px]"
          >

            <Ionicons
              name="alert-circle-outline"
              size={22}
              color={stepPalette.danger}
            />

            <View className="flex-1">

              <Text className="font-inter-semibold text-[13px] text-red-700 dark:text-[#FCA5A5]">
                {t('onboarding:shared.unableCompleteSetup')}
              </Text>

              <Text className="mt-[4px] font-inter-regular text-[12px] leading-[18px] text-red-700 dark:text-[#FCA5A5]">
                {submitError}
              </Text>

            </View>

          </View>
        )}

        {/* Main review container */}

        <View
          className="rounded-[20px] border border-care-border dark:border-[#384B43] bg-white dark:bg-[#1C2422] p-[12px]"
          style={{
            shadowColor: '#254D51',
            shadowOpacity: 0.08,
            shadowOffset: {
              width: 0,
              height: 3,
            },
            shadowRadius: 8,
            elevation: 2,
          }}
        >

          {/* 1. Personal details */}

          <ReviewSection
            {...sectionProps(1)}
            title={t('onboarding:caregiverSteps.step9.sections.personal')}
            summary={personalSummary}
            icon="person-outline"
          >

            {!!data.photoUri && (
              <View className="mb-[12px] items-center">

                <Image
                  source={{
                    uri: data.photoUri,
                  }}
                  accessibilityLabel={t('onboarding:caregiverSteps.step9.selectedPhotoA11y')}
                  className="h-[72px] w-[72px] rounded-full"
                />

              </View>
            )}

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.fullLegalName')}
              value={data.name}
            />

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.dob')}
              value={formatDate(data.dob, i18n.language, t('onboarding:shared.notProvided'))}
            />

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.gender')}
              value={
                data.gender
                  ? t(`onboarding:genderOptions.${data.gender}` as any, { defaultValue: data.gender })
                  : ''
              }
            />

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.baseCity')}
              value={data.city}
            />

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.primaryLang')}
              value={languageLabel}
            />

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.profilePhoto')}
              value={
                data.photoUri
                  ? t('onboarding:shared.selected')
                  : t('onboarding:shared.notAdded')
              }
            />

          </ReviewSection>

          {/* 2. Professional role */}

          <ReviewSection
            {...sectionProps(2)}
            title={t('onboarding:caregiverSteps.step9.sections.role')}
            summary={roleLabel}
            icon="briefcase-outline"
          >

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.primaryRole')}
              value={roleLabel}
            />

          </ReviewSection>

          {/* 3. Experience and training */}

          <ReviewSection
            {...sectionProps(3)}
            title={t('onboarding:caregiverSteps.step9.sections.experience')}
            summary={experienceSummary}
            icon="medal-outline"
          >

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.totalExp')}
              value={totalExperience}
            />

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.dementiaExp')}
              value={dementiaExperience}
            />

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.formalTraining')}
              value={
                data.hasDementiaTraining === null
                  ? t('onboarding:shared.notSpecified')
                  : data.hasDementiaTraining
                    ? t('onboarding:caregiverSteps.step9.summaries.yesSelfReported')
                    : t('onboarding:shared.no')
              }
            />

            {data.yearsExperience !== null &&
              data.dementiaExperienceYears !== null &&
              data.dementiaExperienceYears >
                data.yearsExperience && (

                <View className="mt-[10px] flex-row items-start gap-[8px] rounded-[10px] bg-red-50 dark:bg-[#382222] p-[10px]">

                  <Ionicons
                    name="alert-circle-outline"
                    size={18}
                    color={stepPalette.danger}
                  />

                  <Text className="flex-1 font-inter-regular text-[12px] leading-[18px] text-red-700 dark:text-[#FCA5A5]">
                    {t('onboarding:caregiverSteps.step9.summaries.dementiaExceedsTotal')}
                  </Text>

                </View>

              )}

          </ReviewSection>

          {/* 4. Care capabilities */}

          <ReviewSection
            {...sectionProps(4)}
            title={t('onboarding:caregiverSteps.step9.sections.capabilities')}
            summary={capabilitySummary}
            icon="fitness-outline"
          >

            <DetailHeading>
              {t('onboarding:caregiverSteps.step9.labels.careSkills')}
            </DetailHeading>

            <SelectionList
              items={
                data.careCapabilities.map(
                  formatCapabilityLabel
                )
              }
            />

            <View className="my-[14px] h-px bg-care-border dark:bg-[#30453B]" />

            <DetailHeading>
              {t('onboarding:caregiverSteps.step9.labels.specializations')}
            </DetailHeading>

            <SelectionList
              items={
                data.specializations.map(
                  formatSpecializationLabel
                )
              }
              emptyText={t('onboarding:caregiverSteps.step9.summaries.noSpecializations')}
              icon="ribbon-outline"
            />

          </ReviewSection>

          {/* 5. Qualifications */}

          <ReviewSection
            {...sectionProps(5)}
            title={t('onboarding:caregiverSteps.step9.sections.qualifications')}
            summary={qualificationSummary}
            icon="school-outline"
          >

            {data.qualifications.length > 0 ? (

              <View className="gap-[10px]">

                {data.qualifications.map(
                  (qualification) => (

                    <View
                      key={qualification.id}
                      className="rounded-[12px] border border-care-border dark:border-[#384B43] bg-white dark:bg-[#1C2422] p-[12px]"
                    >

                      <View className="flex-row items-start gap-[10px]">

                        <View className="h-[36px] w-[36px] items-center justify-center rounded-[10px] bg-[#E1F2F4] dark:bg-[#203D43]">

                          <Ionicons
                            name="ribbon-outline"
                            size={21}
                            color={stepPalette.dark?stepPalette.accent:'#256C78'}
                          />

                        </View>

                        <View className="flex-1">

                          <Text className="font-inter-semibold text-[13px] leading-[19px] text-care-ink dark:text-[#F5F7F6]">
                            {qualification.name}
                          </Text>

                          <Text className="mt-[3px] font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
                            {qualification.issuer}
                            {qualification.year
                              ? ` · ${qualification.year}`
                              : ''}
                          </Text>

                          <Text className="mt-[5px] font-inter-medium text-[11px] text-[#256C78] dark:text-[#9BE2E4]">
                            {t('onboarding:caregiverSteps.step5.selfReportedBadge')}
                          </Text>

                        </View>

                      </View>

                      {!!qualification.description && (
                        <Text className="mt-[10px] font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
                          {qualification.description}
                        </Text>
                      )}

                    </View>

                  )
                )}

              </View>

            ) : (

              <Text className="font-inter-regular text-[13px] leading-[19px] text-care-muted dark:text-[#B5C4BD]">
                {t('onboarding:caregiverSteps.step9.summaries.noQualificationsOptional')}
              </Text>

            )}

          </ReviewSection>

          {/* 6. Spoken languages */}

          <ReviewSection
            {...sectionProps(6)}
            title={t('onboarding:caregiverSteps.step9.sections.languages')}
            summary={languageSummary}
            icon="language-outline"
          >

            {data.languagesSpoken.length > 0 ? (

              <View className="flex-row flex-wrap gap-[8px]">

                {data.languagesSpoken.map(
                  (language, index) => (

                    <View
                      key={`${language}-${index}`}
                      className="max-w-full flex-row items-center gap-[6px] rounded-full border border-[#C6EBE2] dark:border-[#384B43] bg-care-selected dark:bg-[#203E32] px-[10px] py-[8px]"
                    >

                      <Ionicons
                        name="checkmark"
                        size={14}
                        color={stepPalette.dark?stepPalette.accent:'#0E7A67'}
                      />

                      <Text className="shrink font-inter-medium text-[12px] text-brand-dark dark:text-[#9CE2D0]">
                        {t(`onboarding:languageNames.${language}` as any, { defaultValue: language })}
                      </Text>

                    </View>

                  )
                )}

              </View>

            ) : (

              <Text className="font-inter-regular text-[13px] text-care-muted dark:text-[#B5C4BD]">
                {t('onboarding:caregiverSteps.step9.summaries.noLanguages')}
              </Text>

            )}

          </ReviewSection>

          {/* 7. Availability and service area */}

          <ReviewSection
            {...sectionProps(7)}
            title={t('onboarding:caregiverSteps.step9.sections.availability')}
            summary={availabilitySummary}
            icon="map-outline"
          >

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.serviceArea')}
              value={serviceArea}
            />

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.travelRadius')}
              value={radiusLabel}
            />

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.maxPatients')}
              value={capacityLabel}
            />

            <View className="my-[14px] h-px bg-care-border dark:bg-[#30453B]" />

            <DetailHeading>
              {t('onboarding:caregiverSteps.step9.labels.acceptedShifts')}
            </DetailHeading>

            <SelectionList
              items={
                data.availabilityTypes.map(
                  formatShiftLabel
                )
              }
              icon="time-outline"
            />

          </ReviewSection>

          {/* 8. Pricing, bio and visibility */}

          <ReviewSection
            {...sectionProps(8)}
            title={t('onboarding:caregiverSteps.step9.sections.pricing')}
            summary={pricingSummary}
            icon="wallet-outline"
            showDivider={false}
          >

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.hourlyRate')}
              value={hourlyRateLabel}
            />

            <DetailRow
              label={t('onboarding:caregiverSteps.step9.labels.dailyRate')}
              value={dailyRateLabel}
            />

            <View className="my-[14px] h-px bg-care-border dark:bg-[#30453B]" />

            <DetailHeading>
              {t('onboarding:caregiverSteps.step9.labels.bio')}
            </DetailHeading>

            <Text className="font-inter-regular text-[13px] leading-[20px] text-care-muted dark:text-[#B5C4BD]">
              {data.bio.trim() || t('onboarding:shared.notAdded')}
            </Text>

            <View className="my-[14px] h-px bg-care-border dark:bg-[#30453B]" />

            <DetailHeading>
              {t('onboarding:caregiverSteps.step9.labels.visibility')}
            </DetailHeading>

            <View className="rounded-[12px] border p-[12px] border-care-border dark:border-[#384B43] bg-white dark:bg-[#1C2422]">
              <View className="flex-row items-center gap-[10px]">
                <Ionicons name="lock-closed-outline" size={23} color="#256C78" />
                <Text className="flex-1 font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">{visibilityLabel}</Text>
              </View>
              <Text className="mt-[8px] font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">{t('onboarding:caregiverSteps.step9.summaries.staysPrivateBody')}</Text>
            </View>

          </ReviewSection>

        </View>

        {/* Self-reported profile notice */}

        <View className="flex-row items-start gap-[8px] px-[4px] py-[6px]">

          <Ionicons
            name="shield-checkmark-outline"
            size={20}
            color={stepPalette.dark?stepPalette.accent:'#256C78'}
          />

          <Text className="flex-1 font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
            {t('onboarding:caregiverSteps.step9.summaries.selfReportedFooter')}
          </Text>

        </View>

      </View>

    </OnboardingLayout>
  );
};
