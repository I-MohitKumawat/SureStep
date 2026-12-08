import {useRolePalette} from '../../../theme/rolePalette';

/**
 * SureStep — src/screens/auth/caregiver-onboarding/Step8PricingBio.tsx
 * Caregiver Onboarding Step 8: Pricing, bio and profile visibility.
 */

import React, { useState } from 'react';

import {
  Keyboard,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { OnboardingLayout } from '../../../components/onboarding/OnboardingLayout';
import { useAppTranslation } from '../../../i18n';

interface Step8Props {
  hourlyRate: string;
  dailyRate: string;
  bio: string;
  isDiscoverable: boolean;

  onUpdate: (fields: {
    hourlyRate?: string;
    dailyRate?: string;
    bio?: string;
    isDiscoverable?: boolean;
  }) => void;

  onNext: () => void;
  onBack: () => void;
}

const MAX_BIO_LENGTH = 500;

type IconName = keyof typeof Ionicons.glyphMap;

/* Validate optional monetary values */

const isValidRate = (value: string): boolean => {
  const trimmed = value.trim();

  // Empty pricing is allowed.
  if (!trimmed) return true;

  // Allow positive numbers with up to two decimal places.
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return false;
  }

  const amount = Number(trimmed);

  return (
    Number.isFinite(amount) &&
    amount > 0 && amount <= 100000
  );
};

/* Reusable section heading */

interface SectionHeadingProps {
  title: string;
  icon: IconName;
  optional?: boolean;
}

const SectionHeading: React.FC<
  SectionHeadingProps
> = ({
  title,
  icon,
  optional = false,
}) => {
  const { t } = useAppTranslation('onboarding');
  const palette = useRolePalette('CAREGIVER');
  return (
  <View className="mb-[12px] flex-row items-center gap-[10px]">

    <View className="h-[38px] w-[38px] items-center justify-center rounded-[10px] bg-[#E1F2F4] dark:bg-[#203D43]">

      <Ionicons
        name={icon}
        size={21}
        color={palette.accent}
      />

    </View>

    <Text className="flex-1 font-inter-semibold text-[14px] leading-[20px] text-care-ink dark:text-[#F5F7F6]">
      {title}
    </Text>

    {optional && (
      <Text className="font-inter-regular text-[12px] text-care-muted dark:text-[#B5C4BD]">
        {t('shared.optional')}
      </Text>
    )}

  </View>
  );
};

/* Reusable pricing input */

interface RateFieldProps {
  label: string;
  unit: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}

const RateField: React.FC<
  RateFieldProps
> = ({
  label,
  unit,
  placeholder,
  value,
  onChange,
}) => {
  const { t } = useAppTranslation('onboarding');
  const stepPalette=useRolePalette('CAREGIVER');


  const [focused, setFocused] =
    useState(false);

  const invalid =
    !isValidRate(value);

  const handleChange = (
    text: string
  ) => {

    // Permit intermediate decimal input,
    // while rejecting multiple decimal points
    // and non-numeric characters.

    if (/^\d*(\.\d{0,2})?$/.test(text)) {
      onChange(text);
    }
  };

  const handleBlur = () => {
    setFocused(false);

    // Normalize a valid trailing decimal.
    // For example, "250." becomes "250".

    if (/^\d+\.$/.test(value)) {
      onChange(value.slice(0, -1));
    }

    // Normalize amounts such as ".50" to "0.50".

    else if (/^\.\d{1,2}$/.test(value)) {
      onChange(`0${value}`);
    }
  };

  return (
    <View className="flex-1">

      <Text className="mb-[6px] font-inter-medium text-[13px] text-care-ink dark:text-[#F5F7F6]">
        {label}
      </Text>

      <View
        className={`min-h-[52px] flex-row items-center gap-[8px] rounded-[12px] border bg-care-canvas dark:bg-[#121816] px-[12px] ${
          invalid && !focused
            ? 'border-red-400'
            : focused
              ? 'border-brand dark:border-[#6EE7B7]'
              : 'border-care-border dark:border-[#384B43]'
        }`}
      >

        <Text className="font-inter-semibold text-[18px] text-brand dark:text-[#9CE2D0]">
          ₹
        </Text>

        <TextInput
          className="min-h-[52px] flex-1 font-inter-medium text-[16px] text-care-ink dark:text-[#F5F7F6]"
          accessibilityLabel={label}
          placeholder={placeholder}
          placeholderTextColor={stepPalette.muted}
          keyboardType="decimal-pad"
          value={value}
          onChangeText={handleChange}
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          maxLength={12}
          returnKeyType="done"
        />

      </View>

      <Text className="mt-[6px] font-inter-regular text-[11px] text-care-muted dark:text-[#B5C4BD]">
        {unit}
      </Text>

      {invalid && !focused && (
        <Text
          accessibilityLiveRegion="polite"
          className="mt-[4px] font-inter-regular text-[11px] leading-[16px] text-red-600 dark:text-[#FCA5A5]"
        >
          {t('caregiverSteps.step8.validAmountError')}
        </Text>
      )}

    </View>
  );
};

/* Main onboarding screen */

export const Step8PricingBio: React.FC<
  Step8Props
> = ({
  hourlyRate,
  dailyRate,
  bio,
  onUpdate,
  onNext,
  onBack,
}) => {
  const { t } = useAppTranslation('onboarding');
  const stepPalette=useRolePalette('CAREGIVER');


  const [bioFocused, setBioFocused] =
    useState(false);

  const { width, fontScale } =
    useWindowDimensions();

  const singleColumn =
    width < 360 || fontScale > 1.3;

  /* Validation */

  const areRatesValid =
    isValidRate(hourlyRate) &&
    isValidRate(dailyRate);

  const isBioValid =
    bio.length <= MAX_BIO_LENGTH;

  const isComplete =
    areRatesValid && isBioValid;

  /* Continue to review */

  const handleContinue = () => {
    if (!isComplete) return;

    Keyboard.dismiss();
    onNext();
  };

  return (
    <OnboardingLayout
      title={t('caregiverSteps.step8.title')}
      subtitle={t('caregiverSteps.step8.subtitle')}
      currentStep={8}
      totalSteps={9}
      iconName="person-circle-outline"
      backgroundVariant="ocean"
      layoutVariant="minimal"
      onBack={onBack}
      onNext={handleContinue}
      isNextDisabled={!isComplete}
    >

      {/* Main white container */}

      <View
        className="rounded-[20px] border border-care-border dark:border-[#384B43] bg-white dark:bg-[#1C2422] p-[16px]"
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

        {/* 1. Expected rates */}

        <SectionHeading
          title={t('caregiverSteps.step8.expectedRatesLabel')}
          icon="wallet-outline"
          optional
        />

        <View
          className={`gap-[10px] ${
            singleColumn
              ? 'flex-col'
              : 'flex-row items-start'
          }`}
        >

          {/* Hourly pricing */}

          <RateField
            label={t('caregiverSteps.step8.hourlyRateLabel')}
            unit={t('caregiverSteps.step8.perHour')}
            placeholder="250"
            value={hourlyRate}
            onChange={(value) =>
              onUpdate({
                hourlyRate: value,
              })
            }
          />

          {/* Daily pricing */}

          <RateField
            label={t('caregiverSteps.step8.dailyRateLabel')}
            unit={t('caregiverSteps.step8.perDay')}
            placeholder="1800"
            value={dailyRate}
            onChange={(value) =>
              onUpdate({
                dailyRate: value,
              })
            }
          />

        </View>

        <View className="mt-[12px] flex-row items-start gap-[7px]">

          <Ionicons
            name="information-circle-outline"
            size={17}
            color={stepPalette.dark?stepPalette.accent:'#256C78'}
          />

          <Text className="flex-1 font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
            {t('caregiverSteps.step8.ratesBlankNote')}
          </Text>

        </View>

        <View className="my-[18px] h-px bg-care-border dark:bg-[#30453B]" />

        {/* 2. Professional bio */}

        <SectionHeading
          title={t('caregiverSteps.step8.bioLabel')}
          icon="document-text-outline"
          optional
        />

        <TextInput
          className={`min-h-[120px] rounded-[12px] border bg-care-canvas dark:bg-[#121816] px-[12px] py-[12px] font-inter-regular text-[13px] leading-[20px] text-care-ink dark:text-[#F5F7F6] ${
            !isBioValid
              ? 'border-red-400'
              : bioFocused
                ? 'border-brand dark:border-[#6EE7B7]'
                : 'border-care-border dark:border-[#384B43]'
          }`}
          accessibilityLabel={t('caregiverSteps.step8.bioLabel')}
          placeholder={t('caregiverSteps.step8.bioPlaceholder')}
          placeholderTextColor={stepPalette.muted}
          multiline
          numberOfLines={5}
          textAlignVertical="top"
          value={bio}
          onChangeText={(value) =>
            onUpdate({
              bio: value,
            })
          }
          onFocus={() =>
            setBioFocused(true)
          }
          onBlur={() =>
            setBioFocused(false)
          }
          maxLength={MAX_BIO_LENGTH}
          autoCapitalize="sentences"
        />

        {/* Character counter */}

        <View className="mt-[6px] flex-row items-center justify-end">

          <Text
            className={`font-inter-medium text-[11px] ${
              !isBioValid
                ? 'text-red-600 dark:text-[#FCA5A5]'
                : bio.length >= MAX_BIO_LENGTH
                  ? 'text-brand-dark dark:text-[#9CE2D0]'
                  : 'text-care-muted dark:text-[#B5C4BD]'
            }`}
          >
            {bio.length}/{MAX_BIO_LENGTH}
          </Text>

        </View>

        <View className="my-[18px] h-px bg-care-border dark:bg-[#30453B]" />

        <SectionHeading title={t('caregiverSteps.step8.visibilityHeading')} icon="shield-checkmark-outline" />
        <View className="rounded-xl border border-care-border dark:border-[#384B43] bg-care-canvas dark:bg-[#121816] p-3 gap-2">
          <Text className="font-inter-semibold text-[14px] text-care-ink dark:text-[#F5F7F6]">{t('caregiverSteps.step8.visibilityTitle')}</Text>
          <Text className="font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">{t('caregiverSteps.step8.visibilityBody')}</Text>
        </View>

      </View>

    </OnboardingLayout>
  );
};
