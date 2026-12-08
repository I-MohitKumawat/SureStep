
/**
 * SureStep — src/screens/auth/caregiver-onboarding/CaregiverOnboardingScreen.tsx
 * Master orchestrator for the 9-stage professional caregiver onboarding.
 */

import React, {
  useState,
  useCallback,
} from 'react';

import { BackHandler, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RButton, RCard, RIcon, RText } from '../../../components/ui/RoleUI';
import { useRolePalette } from '../../../theme/rolePalette';

import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack';

import { useAuth } from '../../../context/AuthContext';
import { getActiveAppLocale } from '../../../i18n';

import {
  provisionUser,
} from '../../../services/authService';

import {
  updateMe,
  uploadProfilePhoto,
  updateCaregiverProfile,
} from '../../../services/userService';

import type {
  AuthStackParams,
} from '../../../types/navigation.types';

import type {
  CaregiverQualificationItem,
} from '../../../types/api.types';

import {
  DEFAULT_LANGUAGE_CODE,
  resolveLanguageCode,
} from '../../../constants/languages';

import { Step1AboutCaregiver } from './Step1AboutCaregiver';
import { Step2ProfessionalRole } from './Step2ProfessionalRole';
import { Step3ExperienceSkills } from './Step3ExperienceSkills';
import { Step4Capabilities } from './Step4Capabilities';
import { Step5Qualifications } from './Step5Qualifications';
import { Step6Languages } from './Step6Languages';
import { Step7AvailabilityArea } from './Step7AvailabilityArea';
import { Step8PricingBio } from './Step8PricingBio';
import { Step9Review } from './Step9Review';
import { useAppTranslation } from '../../../i18n';
import { translateApiError } from '../../../i18n/errorMap';

type Props = NativeStackScreenProps<
  AuthStackParams,
  'CaregiverOnboardingScreen'
>;

export interface CaregiverOnboardingState {
  name: string;
  dob: string;
  gender: string;
  language: string;
  city: string;
  photoUri?: string;

  professionalRole: string;

  yearsExperience: number | null;
  dementiaExperienceYears: number | null;
  hasDementiaTraining: boolean | null;

  careCapabilities: string[];
  specializations: string[];

  qualifications: CaregiverQualificationItem[];

  languagesSpoken: string[];

  availabilityTypes: string[];

  serviceCity: string;
  serviceRadiusKm: number | null;
  maxPatients: number | null;

  hourlyRate: string;
  dailyRate: string;
  bio: string;

  isDiscoverable: boolean;
}

export const CaregiverOnboardingScreen: React.FC<
  Props
> = ({
  route,
  navigation,
}) => {

  const { returnToStep } = route.params || {};

  const {
    firebaseUser,
    user,
    status,
    refreshUser,
    setPostOnboardingRoute,
  } = useAuth();
  const palette = useRolePalette('CAREGIVER');
  const { t } = useAppTranslation(['onboarding', 'errors']);

  const [onboardingCompleteChoice, setOnboardingCompleteChoice] = useState(false);
  const [finishingRoute, setFinishingRoute] = useState<'PRIVATE' | 'LISTING' | null>(null);

  const [currentStep, setCurrentStep] =
    useState<number>(
      Math.min(
        9,
        Math.max(1, returnToStep || 1)
      )
    );

  const [returnToReview, setReturnToReview] =
    useState<boolean>(false);

  const [submitting, setSubmitting] =
    useState<boolean>(false);

  const [submitError, setSubmitError] =
    useState<string | null>(null);

  /* Initial caregiver information */

  const [state, setState] =
    useState<CaregiverOnboardingState>({
      name: '',
      dob: '',
      gender: '',
      language: DEFAULT_LANGUAGE_CODE,
      city: '',
      photoUri: undefined,

      // No assumed professional role.
      professionalRole: '',

      yearsExperience: null,
      dementiaExperienceYears: null,
      hasDementiaTraining: null,

      // Caregiver must select their own skills.
      careCapabilities: [],
      specializations: [],

      qualifications: [],

      languagesSpoken: [],

      availabilityTypes: [],

      serviceCity: '',
      serviceRadiusKm: null,
      maxPatients: null,

      hourlyRate: '',
      dailyRate: '',
      bio: '',

      // Discoverability must be enabled explicitly.
      isDiscoverable: false,
    });

  /* Update onboarding state */

  const updateState = (
    fields: Partial<CaregiverOnboardingState>
  ) => {
    setState((previous) => ({
      ...previous,
      ...fields,
    }));
  };

  /* Next onboarding step */

  const handleNext = () => {
    if (submitting) return;

    if (returnToReview) {
      setCurrentStep(9);
      setReturnToReview(false);
      return;
    }

    if (currentStep < 9) {
      setCurrentStep((step) =>
        Math.min(9, step + 1)
      );
    }
  };

  /* Previous onboarding step */

  const handleBack = useCallback(() => {
    if (submitting) return;

    // Return to review when editing.
    if (returnToReview) {
      setCurrentStep(9);
      setReturnToReview(false);
      return;
    }

    // Move to the previous internal step.
    if (currentStep > 1) {
      setCurrentStep((step) =>
        Math.max(1, step - 1)
      );

      return;
    }

    // Check the existing navigation history.
    const stack = navigation.getState();

    const previousRoute =
      stack.routes[stack.index - 1];

    if (
      previousRoute?.name === 'RoleSelectionScreen'
    ) {
      navigation.goBack();
      return;
    }

    // Handle resumed onboarding or an unexpected stack.
    navigation.reset({
      index: 0,
      routes: [
        {
          name: 'RoleSelectionScreen',
        },
      ],
    });

  }, [
    currentStep,
    returnToReview,
    submitting,
    navigation,
  ]);

  /* Android hardware back button */

  useFocusEffect(
    useCallback(() => {
      const subscription =
        BackHandler.addEventListener(
          'hardwareBackPress',
          () => {
            handleBack();
            return true;
          }
        );

      return () => {
        subscription.remove();
      };
    }, [handleBack])
  );

  /* Edit a previous step */

  const handleJumpToStep = (
    stepNumber: number
  ) => {
    if (submitting) return;

    setReturnToReview(true);

    setCurrentStep(
      Math.min(
        8,
        Math.max(1, stepNumber)
      )
    );
  };

  /* Final profile submission */

  const handleFinalSubmit = async () => {
    if (submitting) return;
    if (status === 'no_profile' && user?.role && user.role !== 'CAREGIVER') {
      setSubmitError(t('onboarding:common.roleMismatchError'));
      return;
    }

    // Prevent saving an unspecified professional role.
    if (!state.professionalRole.trim()) {
      setSubmitError(
        t('onboarding:caregiver.selectRoleBeforeSubmit')
      );

      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const phone =
        firebaseUser?.phoneNumber || '';

      const preferredLanguage =
        resolveLanguageCode(state.language);

      /* 1. Provision account */

      console.log(
        '[CAREGIVER_ONBOARDING] Provisioning caregiver account'
      );

      const provRes = await provisionUser({
        name: state.name.trim(),
        role: 'CAREGIVER',
        phone: phone || undefined,
        preferred_language: preferredLanguage,
        app_locale: getActiveAppLocale(),
      });

      const provisionedUser =
        provRes.data?.data?.user;

      if (!provisionedUser?.id) {
        throw new Error(
          'Caregiver account creation failed. Please try again.'
        );
      }

      /* 2. Upload optional profile photo */

      let remotePhotoUrl:
        | string
        | undefined = undefined;

      if (state.photoUri) {
        try {
          remotePhotoUrl =
            await uploadProfilePhoto(
              state.photoUri
            );
        } catch (photoErr) {
          console.warn(
            '[CAREGIVER_ONBOARDING] Photo upload non-fatal notice:',
            photoErr
          );
        }
      }

      /* 3. Update core user information */

      await updateMe({
        name: state.name.trim(),

        date_of_birth:
          state.dob || undefined,

        gender:
          state.gender || undefined,

        city:
          state.city.trim() || undefined,

        preferred_language:
          preferredLanguage,

        photo_url:
          remotePhotoUrl || undefined,
      });

      /* 4. Update professional caregiver profile */

      await updateCaregiverProfile({
        professional_role:
          state.professionalRole,

        years_of_experience:
          state.yearsExperience ?? 0,

        dementia_experience_years:
          state.dementiaExperienceYears ?? 0,

        has_dementia_training:
          state.hasDementiaTraining === true,

        care_capabilities:
          state.careCapabilities,

        specializations:
          state.specializations,

        qualifications:
          state.qualifications.map(q=>({title:q.name,issuer:q.issuer||undefined,year:q.year?Number(q.year):undefined})),

        languages_spoken:
          state.languagesSpoken,

        availability_types:
          state.availabilityTypes,

        service_city:
          state.serviceCity.trim() ||
          state.city.trim() ||
          null,

        service_radius_km:
          state.serviceRadiusKm ?? 10,

        max_patients:
          state.maxPatients ?? 1,

        hourly_rate:
          state.hourlyRate
            ? parseFloat(state.hourlyRate)
            : null,

        daily_rate:
          state.dailyRate
            ? parseFloat(state.dailyRate)
            : null,

        bio:
          state.bio.trim() || null,

        directory_visible_consent: false,
      });

      console.log(
        '[CAREGIVER_ONBOARDING] Caregiver profile saved privately; showing optional listing entry'
      );

      setOnboardingCompleteChoice(true);

    } catch (err: any) {
      console.error(
        '[CAREGIVER_ONBOARDING] Submission error:',
        err
      );

      setSubmitError(translateApiError(err, t, 'onboarding:caregiver.caregiverSubmitFailed'));

    } finally {
      setSubmitting(false);
    }
  };

  const completePostOnboarding = async (choice: 'PRIVATE' | 'LISTING') => {
    if (finishingRoute) return;
    setFinishingRoute(choice);
    setSubmitError(null);
    try {
      setPostOnboardingRoute(choice === 'LISTING' ? 'CaregiverProfileEditScreen' : null);
      const sessionResult = await refreshUser(true);
      if (sessionResult.status !== 'authenticated') {
        setPostOnboardingRoute(null);
        throw new Error(
          sessionResult.error ||
            t('onboarding:caregiver.sessionRefreshFailed')
        );
      }
    } catch (err: any) {
      setSubmitError(translateApiError(err, t, 'onboarding:caregiver.enterWorkspaceFailed'));
    } finally {
      setFinishingRoute(null);
    }
  };

  if (onboardingCompleteChoice) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: palette.bg, justifyContent: 'center', padding: 20 }}>
        <RCard p={palette} tint style={{ gap: 14 }}>
          <RIcon p={palette} icon="checkmark-circle-outline" size={56} />
          <RText p={palette} bold size={24}>{t('onboarding:caregiver.postSavePrivateTitle')}</RText>
          <RText p={palette} muted>
            {t('onboarding:caregiver.postSaveDesc')}
          </RText>
          <RText p={palette} muted size={13}>
            {t('onboarding:caregiver.postSaveListingNote')}
          </RText>
          {submitError ? <Text style={{ color: palette.danger, fontSize: 13 }}>{submitError}</Text> : null}
          <RButton
            p={palette}
            label={t('onboarding:caregiver.setupListing')}
            icon="storefront-outline"
            busy={finishingRoute === 'LISTING'}
            onPress={() => {
              if (finishingRoute === null) void completePostOnboarding('LISTING');
            }}
          />
          <RButton
            p={palette}
            secondary
            label={t('onboarding:caregiver.continuePrivately')}
            icon="people-outline"
            busy={finishingRoute === 'PRIVATE'}
            onPress={() => {
              if (finishingRoute === null) void completePostOnboarding('PRIVATE');
            }}
          />
        </RCard>
      </SafeAreaView>
    );
  }

  /* Render onboarding steps */

  switch (currentStep) {

    case 1:
      return (
        <Step1AboutCaregiver
          name={state.name}
          dob={state.dob}
          gender={state.gender}
          language={state.language}
          city={state.city}
          photoUri={state.photoUri}
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 2:
      return (
        <Step2ProfessionalRole
          role={state.professionalRole}
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 3:
      return (
        <Step3ExperienceSkills
          yearsExperience={
            state.yearsExperience
          }
          dementiaExperienceYears={
            state.dementiaExperienceYears
          }
          hasDementiaTraining={
            state.hasDementiaTraining
          }
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 4:
      return (
        <Step4Capabilities
          careCapabilities={
            state.careCapabilities
          }
          specializations={
            state.specializations
          }
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 5:
      return (
        <Step5Qualifications
          qualifications={
            state.qualifications
          }
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 6:
      return (
        <Step6Languages
          languagesSpoken={
            state.languagesSpoken
          }
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 7:
      return (
        <Step7AvailabilityArea
          availabilityTypes={
            state.availabilityTypes
          }
          serviceCity={
            state.serviceCity
          }
          serviceRadiusKm={
            state.serviceRadiusKm
          }
          maxPatients={
            state.maxPatients
          }
          baseCity={state.city}
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 8:
      return (
        <Step8PricingBio
          hourlyRate={
            state.hourlyRate
          }
          dailyRate={
            state.dailyRate
          }
          bio={state.bio}
          isDiscoverable={
            state.isDiscoverable
          }
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 9:
      return (
        <Step9Review
          data={state}
          onJumpToStep={
            handleJumpToStep
          }
          onSubmit={
            handleFinalSubmit
          }
          onBack={handleBack}
          submitting={submitting}
          submitError={submitError}
        />
      );

    default:
      return null;
  }
};
