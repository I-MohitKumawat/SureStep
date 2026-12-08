
/**
 * SureStep — RoleSelectionScreen.tsx
 * Minimal onboarding intent selection.
 */

import React, { useState, useCallback } from 'react';
import { BackHandler, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { OnboardingLayout } from '../../components/onboarding/OnboardingLayout';
import { OptionCard } from '../../components/onboarding/OptionCard';

import { useAuth } from '../../context/AuthContext';
import { useAppTranslation } from '../../i18n';

import type {
  AuthStackParams,
  OnboardingIntent,
} from '../../types/navigation.types';

type Props = NativeStackScreenProps<
  AuthStackParams,
  'RoleSelectionScreen'
>;

interface IntentOption {
  id: OnboardingIntent;
  labelKey: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const INTENT_OPTIONS: IntentOption[] = [
  {
    id: 'RECEIVING_CARE',
    labelKey: 'auth:role.patientTitle',
    icon: 'heart-outline',
  },
  {
    id: 'SETTING_UP_CARE',
    labelKey: 'auth:role.familyTitle',
    icon: 'shield-checkmark-outline',
  },
  {
    id: 'SUPPORTING_AS_FAMILY',
    labelKey: 'auth:role.familyDesc',
    icon: 'people-outline',
  },
  {
    id: 'PROFESSIONAL_CAREGIVER',
    labelKey: 'auth:role.caregiverTitle',
    icon: 'medkit-outline',
  },
];

export const RoleSelectionScreen: React.FC<Props> = ({
  navigation,
}) => {
  const { firebaseUser } = useAuth();
  const { t } = useAppTranslation(['auth', 'common']);

  const [selectedIntent, setSelectedIntent] =
    useState<OnboardingIntent | null>(null);

  const phoneDisplay = firebaseUser?.phoneNumber ?? '';

  const handleContinue = () => {
    if (!selectedIntent) return;

    switch (selectedIntent) {
      case 'RECEIVING_CARE':
        navigation.navigate('PatientOnboardingScreen', {
          intent: 'RECEIVING_CARE',
        });
        break;

      case 'SETTING_UP_CARE':
        navigation.navigate('PatientOnboardingScreen', {
          intent: 'SETTING_UP_CARE',
        });
        break;

      case 'SUPPORTING_AS_FAMILY':
        navigation.navigate('FamilyOnboardingScreen', {
          intent: 'SUPPORTING_AS_FAMILY',
        });
        break;

      case 'PROFESSIONAL_CAREGIVER':
        navigation.navigate('CaregiverOnboardingScreen', {
          intent: 'PROFESSIONAL_CAREGIVER',
        });
        break;
    }
  };

  const handleBack = useCallback(() => {
  const stack = navigation.getState();

  const previousRoute =
    stack.routes[stack.index - 1];

  if (previousRoute?.name === 'WelcomeScreen') {
    navigation.goBack();
    return;
  }

  navigation.reset({
    index: 0,
    routes: [
      { name: 'WelcomeScreen' },
    ],
  });
}, [navigation]);

useFocusEffect(
  useCallback(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        handleBack();
        return true;
      }
    );

    return () => subscription.remove();
  }, [handleBack])
);

  return (
    <OnboardingLayout
      title={t('auth:role.title')}
      currentStep={1}
      totalSteps={4}
      iconName="heart-outline"
      iconColor="#007D6C"
      iconBg="#E6F4F1"
      onBack={handleBack}
      onNext={handleContinue}
      nextLabel={t('auth:role.continueAs')}
      isNextDisabled={!selectedIntent}
      headerRight={
        phoneDisplay ? (
          <Text
            className="font-inter-regular text-[12px] text-care-muted dark:text-[#B5C4BD]"
          >
            {phoneDisplay}
          </Text>
        ) : undefined
      }
    >
      <View
        accessibilityRole="radiogroup"
        className="w-full"
      >
        {INTENT_OPTIONS.map((option) => (
          <OptionCard
            key={option.id}
            title={t(option.labelKey)}
            icon={option.icon}
            selected={selectedIntent === option.id}
            onPress={() =>
              setSelectedIntent(option.id)
            }
          />
        ))}
      </View>
    </OnboardingLayout>
  );
};

export default RoleSelectionScreen;
