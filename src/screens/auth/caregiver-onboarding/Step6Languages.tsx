import {useRolePalette} from '../../../theme/rolePalette';

/**
 * SureStep — src/screens/auth/caregiver-onboarding/Step6Languages.tsx
 * Caregiver Onboarding Step 6: Spoken languages.
 */

import React, { useState } from 'react';

import {
  Keyboard,
  Pressable,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { OnboardingLayout } from '../../../components/onboarding/OnboardingLayout';
import { useAppTranslation } from '../../../i18n';

interface Step6Props {
  languagesSpoken: string[];

  onUpdate: (fields: {
    languagesSpoken: string[];
  }) => void;

  onNext: () => void;
  onBack: () => void;
}

interface LanguageOption {
  id: string;
  label: string;
  nativeLabel?: string;
}

const COMMON_LANGUAGES: LanguageOption[] = [
  {
    id: 'English',
    label: 'English',
  },
  {
    id: 'Hindi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
  },
  {
    id: 'Kannada',
    label: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
  },
  {
    id: 'Tamil',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
  },
  {
    id: 'Telugu',
    label: 'Telugu',
    nativeLabel: 'తెలుగు',
  },
  {
    id: 'Malayalam',
    label: 'Malayalam',
    nativeLabel: 'മലയാളം',
  },
  {
    id: 'Marathi',
    label: 'Marathi',
    nativeLabel: 'मराठी',
  },
  {
    id: 'Bengali',
    label: 'Bengali',
    nativeLabel: 'বাংলা',
  },
  {
    id: 'Gujarati',
    label: 'Gujarati',
    nativeLabel: 'ગુજરાતી',
  },
  {
    id: 'Punjabi',
    label: 'Punjabi',
    nativeLabel: 'ਪੰਜਾਬੀ',
  },
  {
    id: 'Urdu',
    label: 'Urdu',
    nativeLabel: 'اردو',
  },
  {
    id: 'Odia',
    label: 'Odia',
    nativeLabel: 'ଓଡ଼ିଆ',
  },
  {
    id: 'Assamese',
    label: 'Assamese',
    nativeLabel: 'অসমীয়া',
  },
];

/* Normalize language names for comparison */

const normalizeLanguage = (value: string) =>
  value.trim().replace(/\s+/g, ' ').toLowerCase();

/* Responsive grid helper */

const createRows = <T,>(
  items: readonly T[],
  columns: number
): T[][] => {
  const rows: T[][] = [];

  for (let i = 0; i < items.length; i += columns) {
    rows.push(items.slice(i, i + columns));
  }

  return rows;
};

export const Step6Languages: React.FC<
  Step6Props
> = ({
  languagesSpoken,
  onUpdate,
  onNext,
  onBack,
}) => {
  const { t } = useAppTranslation('onboarding');
  const stepPalette=useRolePalette('CAREGIVER');


  const [customLang, setCustomLang] =
    useState('');

  const [inputFocused, setInputFocused] =
    useState(false);

  const { width, fontScale } =
    useWindowDimensions();

  const singleColumn =
    width < 340 || fontScale > 1.3;

  const columns = singleColumn ? 1 : 2;

  const languageRows = createRows(
    COMMON_LANGUAGES,
    columns
  );

  /* Check whether a language is selected */

  const isLanguageSelected = (
    language: string
  ): boolean => {
    const normalized =
      normalizeLanguage(language);

    return languagesSpoken.some(
      (item) =>
        normalizeLanguage(item) === normalized
    );
  };

  /* Extract languages outside the common list */

  const customLanguages =
    languagesSpoken.filter(
      (language) =>
        !COMMON_LANGUAGES.some(
          (item) =>
            normalizeLanguage(item.id) ===
            normalizeLanguage(language)
        )
    );

  /* Toggle a spoken language */

  const toggleLanguage = (
    language: string
  ) => {
    const normalized =
      normalizeLanguage(language);

    const updated =
      isLanguageSelected(language)
        ? languagesSpoken.filter(
            (item) =>
              normalizeLanguage(item) !==
              normalized
          )
        : [
            ...languagesSpoken,
            language,
          ];

    onUpdate({
      languagesSpoken: updated,
    });
  };

  /* Remove a custom language */

  const removeCustomLanguage = (
    language: string
  ) => {
    onUpdate({
      languagesSpoken:
        languagesSpoken.filter(
          (item) =>
            normalizeLanguage(item) !==
            normalizeLanguage(language)
        ),
    });
  };

  /* Custom language validation */

  const trimmedCustom = customLang
    .trim()
    .replace(/\s+/g, ' ');

  const isDuplicate =
    trimmedCustom.length > 0 &&
    isLanguageSelected(trimmedCustom);

  const canAddCustom =
    trimmedCustom.length > 0 &&
    !isDuplicate;

  /* Add custom language */

  const handleAddCustom = () => {
    if (!canAddCustom) return;

    // Use the existing canonical name when
    // the language is already in the common list.
    const commonLanguage =
      COMMON_LANGUAGES.find(
        (item) =>
          normalizeLanguage(item.id) ===
          normalizeLanguage(trimmedCustom)
      );

    const language =
      commonLanguage?.id || trimmedCustom;

    onUpdate({
      languagesSpoken: [
        ...languagesSpoken,
        language,
      ],
    });

    setCustomLang('');
    Keyboard.dismiss();
  };

  /* At least one language is required */

  const isComplete =
    languagesSpoken.some(
      (item) => item.trim().length > 0
    );

  const handleContinue = () => {
    if (!isComplete) return;

    Keyboard.dismiss();
    onNext();
  };

  return (
    <OnboardingLayout
      title={t('caregiverSteps.step6.title')}
      subtitle={t('caregiverSteps.step6.subtitle')}
      currentStep={6}
      totalSteps={9}
      iconName="language-outline"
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

        {/* Section heading */}

        <View className="mb-[14px] flex-row items-center justify-between gap-[8px]">

          <Text className="flex-1 font-inter-semibold text-[14px] leading-[20px] text-care-ink dark:text-[#F5F7F6]">
            {t('caregiverSteps.step6.heading')}
          </Text>

          <Text className="font-inter-medium text-[12px] text-brand-dark dark:text-[#9CE2D0]">
            {t('shared.selectedCount', { count: languagesSpoken.length })}
          </Text>

        </View>

        {/* Common language selection */}

        <View className="gap-[8px]">

          {languageRows.map((row, rowIndex) => (

            <View
              key={rowIndex}
              className="flex-row items-stretch gap-[8px]"
            >

              {row.map((item) => {
                const selected =
                  isLanguageSelected(item.id);
                const localizedLang = t(`languageNames.${item.id}` as any, { defaultValue: item.label });

                return (
                  <Pressable
                    key={item.id}
                    onPress={() =>
                      toggleLanguage(item.id)
                    }
                    accessibilityRole="checkbox"
                    accessibilityLabel={localizedLang}
                    accessibilityState={{
                      checked: selected,
                    }}
                    className={`min-h-[64px] flex-1 flex-row items-center gap-[8px] rounded-[12px] border px-[12px] py-[10px] active:opacity-70 ${
                      selected
                        ? 'border-brand dark:border-[#6EE7B7] bg-care-selected dark:bg-[#203E32]'
                        : 'border-care-border dark:border-[#384B43] bg-care-canvas dark:bg-[#121816]'
                    }`}
                  >

                    {/* Language name */}

                    <View className="flex-1">

                      <Text
                        className={`font-inter-semibold text-[13px] leading-[19px] ${
                          selected
                            ? 'text-brand-dark dark:text-[#9CE2D0]'
                            : 'text-care-ink dark:text-[#F5F7F6]'
                        }`}
                      >
                        {localizedLang}
                      </Text>

                      {/* Native language script */}

                      {!!item.nativeLabel && (
                        <Text
                          className={`mt-[3px] text-[12px] leading-[19px] ${
                            selected
                              ? 'text-brand-dark dark:text-[#9CE2D0]'
                              : 'text-care-muted dark:text-[#B5C4BD]'
                          }`}
                        >
                          {item.nativeLabel}
                        </Text>
                      )}

                    </View>

                    {/* Selection indicator */}

                    <Ionicons
                      name={
                        selected
                          ? 'checkmark-circle'
                          : 'ellipse-outline'
                      }
                      size={19}
                      color={
                        selected
                          ? '#0E7A67'
                          : '#AAB8B2'
                      }
                    />

                  </Pressable>
                );
              })}

              {/* Align final odd option */}

              {!singleColumn && row.length === 1 && (
                <View className="flex-1" />
              )}

            </View>
          ))}

        </View>

        {/* Custom languages already added */}

        {customLanguages.length > 0 && (
          <>

            <View className="my-[16px] h-px bg-care-border dark:bg-[#30453B]" />

            <Text className="mb-[10px] font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
              {t('caregiverSteps.step6.otherLanguages')}
            </Text>

            <View className="flex-row flex-wrap gap-[8px]">

              {customLanguages.map(
                (language, index) => (

                  <Pressable
                    key={`${language}-${index}`}
                    onPress={() =>
                      removeCustomLanguage(language)
                    }
                    accessibilityRole="button"
                    accessibilityLabel={t('caregiverSteps.step6.removeLangA11y', { language })}
                    className="min-h-[44px] max-w-full flex-row items-center gap-[8px] rounded-full border border-brand dark:border-[#6EE7B7] bg-care-selected dark:bg-[#203E32] px-[12px] py-[8px] active:opacity-70"
                  >

                    <Text className="shrink font-inter-medium text-[13px] text-brand-dark dark:text-[#9CE2D0]">
                      {language}
                    </Text>

                    <Ionicons
                      name="close-circle-outline"
                      size={17}
                      color={stepPalette.dark?stepPalette.accent:'#0E7A67'}
                    />

                  </Pressable>

                )
              )}

            </View>

          </>
        )}

        {/* Divider */}

        <View className="my-[18px] h-px bg-care-border dark:bg-[#30453B]" />

        {/* Add another language */}

        <Text className="mb-[8px] font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
          {t('caregiverSteps.step6.anotherLangPrompt')}
        </Text>

        <View className="flex-row items-stretch gap-[8px]">

          {/* Custom language input */}

          <View
            className={`min-h-[48px] flex-1 flex-row items-center gap-[8px] rounded-[12px] border bg-care-canvas dark:bg-[#121816] px-[12px] ${
              inputFocused
                ? 'border-brand dark:border-[#6EE7B7]'
                : 'border-care-border dark:border-[#384B43]'
            }`}
          >

            <Ionicons
              name="language-outline"
              size={19}
              color={stepPalette.dark?stepPalette.accent:'#256C78'}
            />

            <TextInput
              className="min-h-[48px] flex-1 font-inter-regular text-[13px] text-care-ink dark:text-[#F5F7F6]"
              accessibilityLabel={t('caregiverSteps.step6.anotherLangA11y')}
              placeholder={t('caregiverSteps.step6.anotherLangPlaceholder')}
              placeholderTextColor={stepPalette.muted}
              value={customLang}
              onChangeText={setCustomLang}
              onFocus={() =>
                setInputFocused(true)
              }
              onBlur={() =>
                setInputFocused(false)
              }
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={50}
              returnKeyType="done"
              onSubmitEditing={handleAddCustom}
            />

          </View>

          {/* Add language button */}

          <Pressable
            onPress={handleAddCustom}
            disabled={!canAddCustom}
            accessibilityRole="button"
            accessibilityLabel={t('caregiverSteps.step6.addLangA11y')}
            accessibilityState={{
              disabled: !canAddCustom,
            }}
            android_ripple={{ color: 'rgba(255,255,255,0.22)' }}
            style={{
              minHeight: 48,
              width: 48,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 12,
              backgroundColor: canAddCustom ? '#0E7A67' : '#CBD5D2',
            }}
          >

            <Ionicons
              name="add"
              size={25}
              color={
                canAddCustom
                  ? '#FFFFFF'
                  : '#52605D'
              }
            />

          </Pressable>

        </View>

        {/* Duplicate language feedback */}

        {isDuplicate && (
          <View
            accessibilityLiveRegion="polite"
            className="mt-[8px] flex-row items-center gap-[6px]"
          >

            <Ionicons
              name="information-circle-outline"
              size={16}
              color={stepPalette.dark?stepPalette.accent:'#256C78'}
            />

            <Text className="flex-1 font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
              {t('caregiverSteps.step6.duplicateNotice')}
            </Text>

          </View>
        )}

      </View>

    </OnboardingLayout>
  );
};
