
/**
 * SureStep — src/screens/auth/patient-onboarding/PatientOnboardingScreen.tsx
 * Master orchestrator for the 9-group adaptive Patient Onboarding experience.
 */

import React, { useState, useCallback } from 'react';
import { BackHandler } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { useAuth } from '../../../context/AuthContext';
import { getActiveAppLocale, useAppTranslation } from '../../../i18n';
import { translateApiError } from '../../../i18n/errorMap';
import { provisionUser } from '../../../services/authService';
import {
  updateMe,
  updatePatientProfile,
  uploadProfilePhoto,
} from '../../../services/userService';

import { DEFAULT_LANGUAGE_CODE, resolveLanguageCode } from '../../../constants/languages';
import type { AuthStackParams } from '../../../types/navigation.types';
import type { PatientMedicationItem } from '../../../types/api.types';

import { Step1AboutPatient } from './Step1AboutPatient';
import { Step2Communication } from './Step2Communication';
import { Step3LivingSituation } from './Step3LivingSituation';
import { Step4HealthStatus } from './Step4HealthStatus';
import { Step5Medications } from './Step5Medications';
import { Step6CareNeeds } from './Step6CareNeeds';
import { Step7SafetyConcerns } from './Step7SafetyConcerns';
import { Step8EmergencyContact } from './Step8EmergencyContact';
import { Step9Review } from './Step9Review';

type Props = NativeStackScreenProps<
  AuthStackParams,
  'PatientOnboardingScreen'
>;

export interface PatientOnboardingState {
  name: string;
  dob: string;
  gender: string;
  photoUri?: string;
  primaryLanguage: string;
  additionalLanguages: string[];
  communicationPreferences: string[];
  city: string;
  livingArrangement: string;
  diagnosisStatus: string;
  dementiaType: string;
  stage: string;
  otherConditions: string[];
  takesMedication: boolean | null;
  medications: PatientMedicationItem[];
  careNeeds: string[];
  safetyConcerns: string[];
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;
}

export const PatientOnboardingScreen: React.FC<Props> = ({
  route,
  navigation,
}) => {
  const {
    intent = 'RECEIVING_CARE',
    returnToStep,
  } = route.params || {};

  const { firebaseUser, user, status, refreshUser } = useAuth();
  const { t } = useAppTranslation(['onboarding', 'errors']);

  const [currentStep, setCurrentStep] = useState<number>(
    returnToStep || 1
  );

  const [returnToReview, setReturnToReview] =
    useState<boolean>(false);

  const [submitting, setSubmitting] =
    useState<boolean>(false);

  const [submitError, setSubmitError] =
    useState<string | null>(null);

  const [state, setState] = useState<PatientOnboardingState>({
    name: '',
    dob: '',
    gender: '',
    photoUri: undefined,
    primaryLanguage: DEFAULT_LANGUAGE_CODE,
    additionalLanguages: [],
    communicationPreferences: [],
    city: '',
    livingArrangement: '',
    diagnosisStatus: '',
    dementiaType: '',
    stage: '',
    otherConditions: [],
    takesMedication: null,
    medications: [],
    careNeeds: [],
    safetyConcerns: [],
    emergencyContactName: '',
    emergencyContactRelation: '',
    emergencyContactPhone: '',
  });

  const updateState = (
    fields: Partial<PatientOnboardingState>
  ) => {
    setState((prev) => ({
      ...prev,
      ...fields,
    }));
  };

  /* ──────────────────────────────────────────
     NEXT STEP
  ────────────────────────────────────────── */

  const handleNext = () => {
    if (submitting) return;

    if (returnToReview) {
      setCurrentStep(9);
      setReturnToReview(false);
      return;
    }

    if (currentStep < 9) {
      setCurrentStep((step) => Math.min(9, step + 1));
    }
  };

  /* ──────────────────────────────────────────
     PREVIOUS STEP
  ────────────────────────────────────────── */

  const handleBack = useCallback(() => {
    // Prevent accidental exit during submission.
    if (submitting) return;

    // Return to review if editing an existing step.
    if (returnToReview) {
      setCurrentStep(9);
      setReturnToReview(false);
      return;
    }

    // Navigate to the previous onboarding step.
    if (currentStep > 1) {
      setCurrentStep((step) => Math.max(1, step - 1));
      return;
    }

    // Exit onboarding only when currently on Step 1.
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.replace('RoleSelectionScreen');
    }
  }, [
    currentStep,
    returnToReview,
    submitting,
    navigation,
  ]);

  /* ──────────────────────────────────────────
     ANDROID HARDWARE / SYSTEM BACK BUTTON
  ────────────────────────────────────────── */

  useFocusEffect(
    useCallback(() => {
      const onHardwareBackPress = () => {
        // Block back navigation during profile submission.
        if (submitting) {
          return true;
        }

        // Use onboarding navigation instead of
        // React Navigation's default back action.
        handleBack();

        // Prevent Android from exiting this screen.
        return true;
      };

      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        onHardwareBackPress
      );

      // Remove listener when onboarding loses focus.
      return () => {
        subscription.remove();
      };
    }, [handleBack, submitting])
  );

  /* ──────────────────────────────────────────
     EDIT FROM REVIEW
  ────────────────────────────────────────── */

  const handleJumpToStep = (stepNumber: number) => {
    if (submitting) return;

    setReturnToReview(true);
    setCurrentStep(stepNumber);
  };

  /* ──────────────────────────────────────────
     FINAL PROFILE SUBMISSION
  ────────────────────────────────────────── */

  const handleFinalSubmit = async () => {
    if (submitting) return;
    if (status === 'no_profile' && user?.role && user.role !== 'PATIENT') {
      setSubmitError(t('onboarding:common.roleMismatchError'));
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const phone = firebaseUser?.phoneNumber || '';

      // 1. Provision account as PATIENT.

      console.log(
        '[PATIENT_ONBOARDING] Provisioning patient account, intent:',
        intent
      );

      const preferredLanguage = resolveLanguageCode(state.primaryLanguage);

      const provRes = await provisionUser({
        name: state.name.trim(),
        role: 'PATIENT',
        phone: phone || undefined,
        preferred_language: preferredLanguage,
        app_locale: getActiveAppLocale(),
      });

      const provisionedUser = provRes.data?.data?.user;

      if (!provisionedUser?.id) {
        throw new Error(
          t('onboarding:common.accountCreationFailed')
        );
      }

      // 2. Upload profile photo if provided.

      let remotePhotoUrl: string | undefined = undefined;

      if (state.photoUri) {
        try {
          remotePhotoUrl = await uploadProfilePhoto(
            state.photoUri
          );
        } catch (photoErr) {
          console.warn(
            '[PATIENT_ONBOARDING] Photo upload non-fatal notice:',
            photoErr
          );
        }
      }

      // 3. Update core user fields.

      await updateMe({
        name: state.name.trim(),
        date_of_birth: state.dob || undefined,
        gender: state.gender || undefined,
        city: state.city.trim() || undefined,
        preferred_language: preferredLanguage,
        photo_url: remotePhotoUrl || undefined,
      });

      // 4. Update rich patient profile fields.

      const diagnosisValue =
        state.diagnosisStatus === 'NO_DEMENTIA'
          ? null
          : state.dementiaType ||
            state.diagnosisStatus ||
            null;

      await updatePatientProfile({
        emergency_contact_name:
          state.emergencyContactName.trim() || null,

        emergency_contact_phone:
          state.emergencyContactPhone.trim() || null,

        emergency_contact_relation:
          state.emergencyContactRelation.trim() || null,

        diagnosis: diagnosisValue,
        diagnosis_date: null,

        severity_level: state.stage || null,

        living_arrangement:
          state.livingArrangement || null,

        care_needs: state.careNeeds,

        safety_concerns: state.safetyConcerns,

        communication_preferences:
          state.communicationPreferences,

        additional_languages: state.additionalLanguages,

        other_conditions: state.otherConditions,

        onboarding_source:
          intent === 'RECEIVING_CARE' ? 'SELF' : 'FAMILY',

        takes_medication: state.takesMedication,

        medications: state.medications,

        known_triggers: [],
        comfort_items: [],
        favourite_songs: [],
      });

      console.log(
        '[PATIENT_ONBOARDING] Patient profile successfully saved'
      );

      // 5. Refresh user context from authoritative backend before transitioning.

      const sessionResult = await refreshUser();
      if (sessionResult.status !== 'authenticated') {
        throw new Error(
          sessionResult.error ||
            t('onboarding:common.onboardingIncompleteError')
        );
      }

      console.log(
        '[PATIENT_ONBOARDING] Onboarding successfully completed'
      );
    } catch (err: any) {
      console.error(
        '[PATIENT_ONBOARDING] Submission error:',
        err
      );

      setSubmitError(translateApiError(err, t, 'onboarding:common.onboardingSubmitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  /* ──────────────────────────────────────────
     ONBOARDING SCREENS
  ────────────────────────────────────────── */

  switch (currentStep) {
    case 1:
      return (
        <Step1AboutPatient
          intent={intent}
          name={state.name}
          dob={state.dob}
          gender={state.gender}
          photoUri={state.photoUri}
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 2:
      return (
        <Step2Communication
          intent={intent}
          primaryLanguage={state.primaryLanguage}
          additionalLanguages={state.additionalLanguages}
          communicationPreferences={
            state.communicationPreferences
          }
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 3:
      return (
        <Step3LivingSituation
          intent={intent}
          city={state.city}
          livingArrangement={state.livingArrangement}
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 4:
      return (
        <Step4HealthStatus
          intent={intent}
          diagnosisStatus={state.diagnosisStatus}
          dementiaType={state.dementiaType}
          stage={state.stage}
          otherConditions={state.otherConditions}
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 5:
      return (
        <Step5Medications
          intent={intent}
          takesMedication={state.takesMedication}
          medications={state.medications}
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 6:
      return (
        <Step6CareNeeds
          intent={intent}
          careNeeds={state.careNeeds}
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 7:
      return (
        <Step7SafetyConcerns
          intent={intent}
          safetyConcerns={state.safetyConcerns}
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 8:
      return (
        <Step8EmergencyContact
          intent={intent}
          emergencyContactName={
            state.emergencyContactName
          }
          emergencyContactRelation={
            state.emergencyContactRelation
          }
          emergencyContactPhone={
            state.emergencyContactPhone
          }
          onUpdate={updateState}
          onNext={handleNext}
          onBack={handleBack}
        />
      );

    case 9:
    default:
      return (
        <Step9Review
          intent={intent}
          data={state}
          onJumpToStep={handleJumpToStep}
          onSubmit={handleFinalSubmit}
          onBack={handleBack}
          submitting={submitting}
          submitError={submitError}
        />
      );
  }
};
