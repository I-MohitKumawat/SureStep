import {useRolePalette} from '../../../theme/rolePalette';

/**
 * SureStep — src/screens/auth/family-onboarding/Step4CareCircle.tsx
 * Family Onboarding Step 4: Optional Care Circle connection.
 */

import React, {
  useState,
  useRef,
  useEffect,
} from 'react';

import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';

import { OnboardingLayout } from '../../../components/onboarding/OnboardingLayout';
import { validateInviteCode } from '../../../services/familyService';
import { useAppTranslation } from '../../../i18n';
import { translateApiError } from '../../../i18n/errorMap';

interface Step4Props {
  hasInvite: boolean | null;
  inviteCode: string;
  verifiedPatientName?: string | null;

  onUpdate: (fields: {
    hasInvite?: boolean | null;
    inviteCode?: string;
    verifiedPatientName?: string | null;
  }) => void;

  onNext: () => void;
  onBack: () => void;
}

export const Step4CareCircle: React.FC<Step4Props> = ({
  hasInvite,
  inviteCode,
  verifiedPatientName,
  onUpdate,
  onNext,
  onBack,
}) => {
  const { t } = useAppTranslation(['onboarding', 'errors']);
  const stepPalette=useRolePalette('FAMILY');

  const [checking, setChecking] = useState(false);

  const [checkError, setCheckError] =
    useState<string | null>(null);

  const [inputFocused, setInputFocused] =
    useState(false);

  // Prevent outdated verification requests from
  // overwriting newer input or skipped selections.
  const requestId = useRef(0);

  useEffect(() => {
    return () => {
      requestId.current += 1;
    };
  }, []);

  const normalizedCode =
    inviteCode.trim().toUpperCase();

  const isVerified =
    hasInvite === true &&
    normalizedCode.length >= 4 &&
    Boolean(verifiedPatientName?.trim());

  const canVerify =
    !checking &&
    !isVerified &&
    normalizedCode.length >= 4;

  const isNextDisabled =
    checking ||
    (hasInvite === true && !isVerified);

  /* Clear pending verification */

  const resetVerification = () => {
    requestId.current += 1;

    setChecking(false);
    setCheckError(null);
  };

  /* Select Yes */

  const handleHasInvite = () => {
    if (hasInvite === true) return;

    resetVerification();

    onUpdate({
      hasInvite: true,
      verifiedPatientName: null,
    });
  };

  /* Select Not Yet */

  const handleNoInvite = () => {
    Keyboard.dismiss();

    resetVerification();

    onUpdate({
      hasInvite: false,
      inviteCode: '',
      verifiedPatientName: null,
    });
  };

  /* Skip optional setup */

  const handleSkip = () => {
    handleNoInvite();
    onNext();
  };

  /* Handle code input */

  const handleCodeChange = (text: string) => {
    resetVerification();

    onUpdate({
      inviteCode: text.toUpperCase(),
      verifiedPatientName: null,
    });
  };

  /* Verify invitation through the backend */

  const handleVerifyCode = async () => {
    if (checking || isVerified) return;

    const trimmed =
      inviteCode.trim().toUpperCase();

    if (trimmed.length < 4) {
      setCheckError(
        t('onboarding:familySteps.step4.errors.enterValidCode')
      );

      return;
    }

    Keyboard.dismiss();

    const currentRequest = ++requestId.current;

    setChecking(true);
    setCheckError(null);

    onUpdate({
      verifiedPatientName: null,
    });

    try {
      const res = await validateInviteCode(trimmed);

      // Ignore responses from outdated requests.
      if (currentRequest !== requestId.current) {
        return;
      }

      const data = res.data?.data || res.data;

      const patientName =
        typeof data?.patientName === 'string'
          ? data.patientName.trim()
          : '';

      if (data?.valid && patientName) {
        onUpdate({
          inviteCode: trimmed,
          verifiedPatientName: patientName,
        });
      } else {
        setCheckError(
          data?.valid
            ? t('onboarding:familySteps.step4.errors.identifyCircleFailed')
            : t('onboarding:familySteps.step4.errors.invalidOrExpired')
        );

        onUpdate({
          verifiedPatientName: null,
        });
      }

    } catch (err: any) {
      if (currentRequest !== requestId.current) {
        return;
      }

      setCheckError(translateApiError(err, t, 'errors:GENERIC'));

      onUpdate({
        verifiedPatientName: null,
      });

    } finally {
      if (currentRequest === requestId.current) {
        setChecking(false);
      }
    }
  };

  /* Continue */

  const handleContinue = () => {
    if (checking) return;

    if (hasInvite === true) {
      if (!isVerified) {
        setCheckError(
          t('onboarding:familySteps.step4.errors.verifyFirst')
        );

        return;
      }

      onNext();
      return;
    }

    // No invitation selected or explicitly skipped.
    handleSkip();
  };

  const inviteOptions = [
    {
      value: true,
      title: t('onboarding:familySteps.step4.yesHaveOne'),
      icon: 'key-outline' as const,
    },
    {
      value: false,
      title: t('onboarding:familySteps.step4.notYet'),
      icon: 'time-outline' as const,
    },
  ];

  return (
    <OnboardingLayout
      title={t('onboarding:familySteps.step4.title')}
      subtitle={t('onboarding:familySteps.step4.subtitle')}
      currentStep={4}
      totalSteps={5}
      iconName="shield-checkmark-outline"
      backgroundVariant="lavender"
      layoutVariant="minimal"
      onBack={onBack}
      onNext={handleContinue}
      isNextDisabled={isNextDisabled}
    >
      <View className="gap-[12px]">

        {/* Main white container */}

        <View
          className="rounded-[20px] border border-care-border dark:border-[#384B43] bg-white dark:bg-[#1C2422] p-[16px]"
          style={{
            shadowColor: '#54456B',
            shadowOpacity: 0.07,
            shadowOffset: {
              width: 0,
              height: 3,
            },
            shadowRadius: 8,
            elevation: 2,
          }}
        >

          {/* Section heading */}

          <View className="mb-[12px] flex-row items-center justify-between gap-[8px]">

            <Text className="flex-1 font-inter-semibold text-[14px] text-care-ink dark:text-[#F5F7F6]">
              {t('onboarding:familySteps.step4.haveCodeQuestion')}
            </Text>

            <Text className="font-inter-regular text-[12px] text-care-muted dark:text-[#B5C4BD]">
              {t('onboarding:shared.optional')}
            </Text>

          </View>

          {/* Yes / Not yet selection */}

          <View
            className="flex-row items-stretch gap-[8px]"
            accessibilityRole="radiogroup"
          >
            {inviteOptions.map((item) => {
              const selected =
                hasInvite === item.value;

              return (
                <Pressable
                  key={String(item.value)}
                  onPress={
                    item.value
                      ? handleHasInvite
                      : handleNoInvite
                  }
                  accessibilityRole="radio"
                  accessibilityLabel={item.title}
                  accessibilityState={{
                    checked: selected,
                  }}
                  className={`relative min-h-[104px] flex-1 items-center justify-center gap-[8px] rounded-[12px] border px-[10px] pb-[12px] pt-[26px] active:opacity-70 ${
                    selected
                      ? 'border-brand dark:border-[#6EE7B7] bg-care-selected dark:bg-[#203E32]'
                      : 'border-care-border dark:border-[#384B43] bg-care-canvas dark:bg-[#121816]'
                  }`}
                >

                  <View className="absolute right-[8px] top-[8px]">
                    <Ionicons
                      name={
                        selected
                          ? 'checkmark-circle'
                          : 'ellipse-outline'
                      }
                      size={17}
                      color={
                        selected
                          ? '#0E7A67'
                          : '#AAB8B2'
                      }
                    />
                  </View>

                  <Ionicons
                    name={item.icon}
                    size={28}
                    color={
                      selected
                        ? '#0E7A67'
                        : '#655481'
                    }
                  />

                  <Text
                    className={`text-center font-inter-medium text-[13px] leading-[18px] ${
                      selected
                        ? 'text-brand-dark dark:text-[#9CE2D0]'
                        : 'text-care-ink dark:text-[#F5F7F6]'
                    }`}
                  >
                    {item.title}
                  </Text>

                </Pressable>
              );
            })}
          </View>

          {/* Invitation code section */}

          {hasInvite === true && (
            <>

              <View className="my-[18px] h-px bg-care-border dark:bg-[#30453B]" />

              <Text className="mb-[8px] font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
                {t('onboarding:familySteps.step4.codeLabel')}
              </Text>

              <View className="flex-row items-stretch gap-[8px]">

                {/* Code input */}

                <View
                  className={`min-h-[50px] flex-1 flex-row items-center gap-[8px] rounded-[12px] border bg-care-canvas dark:bg-[#121816] px-[12px] ${
                    inputFocused || isVerified
                      ? 'border-brand dark:border-[#6EE7B7]'
                      : 'border-care-border dark:border-[#384B43]'
                  }`}
                >
                  <Ionicons
                    name="key-outline"
                    size={18}
                    color={
                      isVerified
                        ? '#0E7A67'
                        : '#655481'
                    }
                  />

                  <TextInput
                    className="min-h-[50px] flex-1 font-inter-semibold text-[15px] tracking-[2px] text-care-ink dark:text-[#F5F7F6]"
                    accessibilityLabel={t('onboarding:familySteps.step4.codeLabel')}
                    placeholder="ABC123"
                    placeholderTextColor={stepPalette.muted}
                    value={inviteCode}
                    onChangeText={handleCodeChange}
                    onFocus={() =>
                      setInputFocused(true)
                    }
                    onBlur={() =>
                      setInputFocused(false)
                    }
                    autoCapitalize="characters"
                    autoCorrect={false}
                    autoComplete="off"
                    maxLength={10}
                    returnKeyType="done"
                    onSubmitEditing={() => {
                      if (canVerify) {
                        handleVerifyCode();
                      }
                    }}
                  />
                </View>

                {/* Verify button */}

                <Pressable
                  onPress={handleVerifyCode}
                  disabled={!canVerify}
                  accessibilityRole="button"
                  accessibilityLabel={t('onboarding:familySteps.step4.verifyBtn')}
                  accessibilityState={{
                    disabled: !canVerify,
                    busy: checking,
                  }}
                  android_ripple={{ color: 'rgba(255,255,255,0.22)' }}
                  style={{
                    minHeight: 50,
                    minWidth: 80,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    backgroundColor: isVerified
                      ? stepPalette.soft
                      : checking || canVerify
                        ? stepPalette.primary
                        : stepPalette.dark
                          ? '#30453B'
                          : '#E5E0D8',
                    borderWidth: isVerified ? 1 : 0,
                    borderColor: isVerified ? stepPalette.accent : 'transparent',
                  }}
                >
                  {checking ? (
                    <ActivityIndicator
                      size="small"
                      color="#FFFFFF"
                    />
                  ) : isVerified ? (
                    <Ionicons
                      name="checkmark"
                      size={22}
                      color={stepPalette.dark?stepPalette.accent:'#0E7A67'}
                    />
                  ) : (
                    <Text
                      className={`font-inter-semibold text-[13px] ${
                        canVerify
                          ? 'text-white'
                          : 'text-care-muted dark:text-[#B5C4BD]'
                      }`}
                    >
                      {t('onboarding:familySteps.step4.verifyBtn')}
                    </Text>
                  )}
                </Pressable>

              </View>

              {/* Successful verification */}

              {isVerified && (
                <View
                  accessibilityLiveRegion="polite"
                  className="mt-[12px] flex-row items-center gap-[10px] rounded-[12px] border border-[#C6EBE2] dark:border-[#384B43] bg-care-selected dark:bg-[#203E32] p-[12px]"
                >
                  <View className="h-[38px] w-[38px] items-center justify-center rounded-full bg-white dark:bg-[#1C2422]">
                    <Ionicons
                      name="checkmark-circle"
                      size={25}
                      color={stepPalette.dark?stepPalette.accent:'#0E7A67'}
                    />
                  </View>

                  <View className="flex-1">
                    <Text className="font-inter-semibold text-[13px] text-brand-dark dark:text-[#9CE2D0]">
                      {t('onboarding:familySteps.step4.verifiedHeading')}
                    </Text>

                    <Text className="mt-[3px] font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
                      {t('onboarding:familySteps.step4.verifiedCircleName', { name: verifiedPatientName })}
                    </Text>
                  </View>
                </View>
              )}

              {/* Verification error */}

              {!!checkError && (
                <View
                  accessibilityLiveRegion="polite"
                  className="mt-[10px] flex-row items-start gap-[8px] rounded-[10px] bg-red-50 dark:bg-[#382222] p-[10px]"
                >
                  <Ionicons
                    name="alert-circle-outline"
                    size={18}
                    color={stepPalette.danger}
                  />

                  <Text className="flex-1 font-inter-regular text-[12px] leading-[18px] text-red-700 dark:text-[#FCA5A5]">
                    {checkError}
                  </Text>
                </View>
              )}

              {/* Short approval notice */}

              <View className="mt-[16px] flex-row items-start gap-[8px]">

                <Ionicons
                  name="shield-outline"
                  size={18}
                  color={stepPalette.dark?stepPalette.accent:'#655481'}
                />

                <Text className="flex-1 font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
                  {t('onboarding:familySteps.step4.approvalNotice')}
                </Text>

              </View>

            </>
          )}

          {/* Connecting later */}

          {hasInvite === false && (
            <View className="mt-[14px] flex-row items-center gap-[10px] rounded-[12px] bg-[#F4EFFA] dark:bg-[#30283F] p-[12px]">

              <Ionicons
                name="information-circle-outline"
                size={21}
                color={stepPalette.dark?stepPalette.accent:'#655481'}
              />

              <Text className="flex-1 font-inter-regular text-[12px] leading-[18px] text-care-muted dark:text-[#B5C4BD]">
                {t('onboarding:familySteps.step4.connectLaterNotice')}
              </Text>

            </View>
          )}

        </View>

        {/* Optional skip action */}

        <Pressable
          onPress={handleSkip}
          accessibilityRole="button"
          className="min-h-[44px] items-center justify-center active:opacity-70"
        >
          <Text className="font-inter-medium text-[13px] text-brand-dark dark:text-[#9CE2D0]">
            {t('onboarding:familySteps.step4.connectLaterBtn')}
          </Text>
        </Pressable>

      </View>
    </OnboardingLayout>
  );
};
