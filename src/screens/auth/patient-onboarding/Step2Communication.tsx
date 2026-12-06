import {useRolePalette} from '../../../theme/rolePalette';

/**
 * SureStep — src/screens/auth/patient-onboarding/Step2Communication.tsx
 * Step 2: Primary language, additional languages, and communication preferences.
 */

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { OnboardingLayout } from '../../../components/onboarding/OnboardingLayout';
import {
  CORE_SUPPORTED_LANGUAGES,
  getLanguageDisplayName,
  resolveLanguageCode,
} from '../../../constants/languages';
import type { OnboardingIntent } from '../../../types/navigation.types';

interface Step2Props {
  intent: OnboardingIntent;
  primaryLanguage: string;
  additionalLanguages: string[];
  communicationPreferences: string[];
  onUpdate: (fields: {
    primaryLanguage?: string;
    additionalLanguages?: string[];
    communicationPreferences?: string[];
  }) => void;
  onNext: () => void;
  onBack: () => void;
}

const ADDITIONAL_LANG_OPTIONS = [
  'English',
  'Hindi',
  'Kannada',
  'Tamil',
  'Telugu',
  'Malayalam',
  'Bengali',
  'Marathi',
  'Gujarati',
  'Urdu',
];

const PREFERENCE_OPTIONS: {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    id: 'simple_text',
    label: 'Simple text',
    icon: 'document-text-outline',
  },
  {
    id: 'voice_prompts',
    label: 'Voice & audio prompts',
    icon: 'mic-outline',
  },
  {
    id: 'visual_icons',
    label: 'Visual icons & photos',
    icon: 'images-outline',
  },
  {
    id: 'large_text',
    label: 'Large high-contrast font',
    icon: 'text-outline',
  },
];

export const Step2Communication: React.FC<Step2Props> = ({
  intent,
  primaryLanguage,
  additionalLanguages,
  communicationPreferences,
  onUpdate,
  onNext,
  onBack,
}) => {
  const stepPalette=useRolePalette('PATIENT');

  const isSelf = intent === 'RECEIVING_CARE';

  const selectPrimaryLanguage = (languageCode: string) => {
    const primaryDisplayName = getLanguageDisplayName(languageCode);
    onUpdate({
      primaryLanguage: resolveLanguageCode(languageCode),
      additionalLanguages: additionalLanguages.filter(
        (item) => item !== languageCode && item !== primaryDisplayName
      ),
    });
  };

  const toggleAdditionalLanguage = (language: string) => {
    onUpdate({
      additionalLanguages: additionalLanguages.includes(language)
        ? additionalLanguages.filter((item) => item !== language)
        : [...additionalLanguages, language],
    });
  };

  const togglePreference = (id: string) => {
    onUpdate({
      communicationPreferences: communicationPreferences.includes(id)
        ? communicationPreferences.filter((item) => item !== id)
        : [...communicationPreferences, id],
    });
  };

  return (
    <OnboardingLayout
      title="Language & Understanding"
      currentStep={2}
      iconName="chatbubble-ellipses-outline"
      backgroundVariant="mint"
      onBack={onBack}
      onNext={onNext}
      isNextDisabled={!primaryLanguage}
    >
      <View
        className="rounded-[20px] border border-care-border dark:border-[#384B43] bg-white dark:bg-[#1C2422] p-[16px]"
        style={{
          shadowColor: '#244A42',
          shadowOpacity: 0.08,
          shadowOffset: { width: 0, height: 3 },
          shadowRadius: 8,
          elevation: 2,
        }}
      >
        {/* Primary Language */}

        <Text className="mb-[4px] font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
          Primary language *
        </Text>

        <Text className="mb-[12px] font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
          {isSelf
            ? 'Choose your preferred language'
            : 'Choose their preferred language'}
        </Text>

        <View
          className="gap-[8px]"
          accessibilityRole="radiogroup"
        >
          {[
            CORE_SUPPORTED_LANGUAGES.slice(0, 2),
            CORE_SUPPORTED_LANGUAGES.slice(2, 4),
            CORE_SUPPORTED_LANGUAGES.slice(4, 6),
          ].map((row, index) => (
            <View
              key={index}
              className="flex-row gap-[8px]"
            >
              {row.map((language) => {
                const selected =
                  resolveLanguageCode(primaryLanguage) === language.code;

                return (
                  <Pressable
                    key={language.code}
                    onPress={() =>
                      selectPrimaryLanguage(language.code)
                    }
                    accessibilityRole="radio"
                    accessibilityLabel={language.name}
                    accessibilityState={{ checked: selected }}
                    className={`min-h-[64px] flex-1 flex-row items-center gap-[6px] rounded-[12px] border px-[12px] py-[10px] active:opacity-70 ${
                      selected
                        ? 'border-brand dark:border-[#6EE7B7] bg-care-selected dark:bg-[#203E32]'
                        : 'border-care-border dark:border-[#384B43] bg-care-canvas dark:bg-[#121816]'
                    }`}
                  >
                    <View className="flex-1">
                      <Text
                        className={`font-inter-medium text-[14px] ${
                          selected
                            ? 'text-brand-dark dark:text-[#9CE2D0]'
                            : 'text-care-ink dark:text-[#F5F7F6]'
                        }`}
                      >
                        {language.nativeName}
                      </Text>

                      <Text className="mt-[3px] font-inter-regular text-[11px] text-care-muted dark:text-[#B5C4BD]">
                        {language.name}
                      </Text>
                    </View>

                    {selected && (
                      <Ionicons
                        name="checkmark"
                        size={17}
                        color={stepPalette.dark?stepPalette.accent:'#0E7A67'}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        {/* Divider */}

        <View className="my-[16px] h-px bg-care-border dark:bg-[#30453B]" />

        {/* Additional Languages */}

        <Text className="mb-[4px] font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
          Other languages
        </Text>

        <Text className="mb-[12px] font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
          Optional · Select all that apply
        </Text>

        <View className="flex-row flex-wrap gap-[8px]">
          {ADDITIONAL_LANG_OPTIONS.filter(
            (language) =>
              language !== primaryLanguage &&
              language !== getLanguageDisplayName(primaryLanguage)
          ).map((language) => {
            const selected =
              additionalLanguages.includes(language);

            return (
              <Pressable
                key={language}
                onPress={() =>
                  toggleAdditionalLanguage(language)
                }
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                className={`min-h-[44px] flex-row items-center justify-center gap-[5px] rounded-[10px] border px-[12px] py-[8px] active:opacity-70 ${
                  selected
                    ? 'border-brand dark:border-[#6EE7B7] bg-care-selected dark:bg-[#203E32]'
                    : 'border-care-border dark:border-[#384B43] bg-white dark:bg-[#1C2422]'
                }`}
              >
                {selected && (
                  <Ionicons
                    name="checkmark"
                    size={14}
                    color={stepPalette.dark?stepPalette.accent:'#0E7A67'}
                  />
                )}

                <Text
                  className={`font-inter-medium text-[13px] ${
                    selected
                      ? 'text-brand-dark dark:text-[#9CE2D0]'
                      : 'text-care-ink dark:text-[#F5F7F6]'
                  }`}
                >
                  {language}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Divider */}

        <View className="my-[16px] h-px bg-care-border dark:bg-[#30453B]" />

        {/* Communication Preferences */}

        <Text className="mb-[4px] font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
          Comfort & formatting
        </Text>

        <Text className="mb-[12px] font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
          Choose what makes understanding easier
        </Text>

        <View className="gap-[8px]">
          {PREFERENCE_OPTIONS.map((preference) => {
            const selected =
              communicationPreferences.includes(preference.id);

            return (
              <Pressable
                key={preference.id}
                onPress={() => togglePreference(preference.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                className={`min-h-[48px] flex-row items-center gap-[10px] rounded-[12px] border px-[12px] py-[10px] active:opacity-70 ${
                  selected
                    ? 'border-brand dark:border-[#6EE7B7] bg-care-selected dark:bg-[#203E32]'
                    : 'border-care-border dark:border-[#384B43] bg-care-canvas dark:bg-[#121816]'
                }`}
              >
                <Ionicons
                  name={preference.icon}
                  size={19}
                  color={selected ? (stepPalette.dark ? stepPalette.accent : '#0E7A67') : stepPalette.muted}
                />

                <Text
                  className={`flex-1 font-inter-medium text-[13px] ${
                    selected
                      ? 'text-brand-dark dark:text-[#9CE2D0]'
                      : 'text-care-ink dark:text-[#F5F7F6]'
                  }`}
                >
                  {preference.label}
                </Text>

                <View
                  className={`h-[19px] w-[19px] items-center justify-center rounded-[5px] border ${
                    selected
                      ? 'border-brand dark:border-[#6EE7B7] bg-brand'
                      : 'border-care-border dark:border-[#384B43] bg-white dark:bg-[#1C2422]'
                  }`}
                >
                  {selected && (
                    <Ionicons
                      name="checkmark"
                      size={13}
                      color="#FFFFFF"
                    />
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </OnboardingLayout>
  );
};
