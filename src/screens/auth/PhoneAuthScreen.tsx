import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { getAuth, signInWithPhoneNumber, getIdToken, type FirebaseAuthTypes } from '@react-native-firebase/auth';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';

import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { KeyboardAwareScreenContainer, useKeyboardScrollIntoView } from '../../components/shared/KeyboardAwareContainer';
import type { AuthStackParams } from '../../types/navigation.types';
import { setFirebaseTokenResolver } from '../../services/apiClient';
import { useAppTranslation } from '../../i18n';

type Props = NativeStackScreenProps<AuthStackParams, 'PhoneAuthScreen'>;

const countries = [
  { code: '+91', flag: '🇮🇳', name: 'India' },
  { code: '+1',  flag: '🇺🇸', name: 'United States / Canada' },
  { code: '+44', flag: '🇬🇧', name: 'United Kingdom' },
];

const RESEND_COOLDOWN_SEC = 30;

function normalizeSupportedPhone(
  rawInput: string,
  countryCode: string,
): { valid: boolean; e164: string; national: string; errorKey: string } {
  const digits = rawInput.replace(/\D/g, '');
  if (countryCode === '+91') {
    let national = digits;
    if (national.length === 12 && national.startsWith('91')) national = national.slice(2);
    else if (national.length === 11 && national.startsWith('0')) national = national.slice(1);
    const valid = /^[6-9]\d{9}$/.test(national);
    return {
      valid,
      e164: `+91${national}`,
      national,
      errorKey: 'auth:phone.invalidIndia',
    };
  }
  if (countryCode === '+1') {
    let national = digits;
    if (national.length === 11 && national.startsWith('1')) national = national.slice(1);
    const valid = /^[2-9]\d{2}[2-9]\d{6}$/.test(national);
    return {
      valid,
      e164: `+1${national}`,
      national,
      errorKey: 'auth:phone.invalidUs',
    };
  }
  if (countryCode === '+44') {
    let national = digits;
    if (national.length >= 11 && national.startsWith('44')) national = national.slice(2);
    if (national.startsWith('0')) national = national.slice(1);
    const valid = /^[1-9]\d{8,9}$/.test(national);
    return {
      valid,
      e164: `+44${national}`,
      national,
      errorKey: 'auth:phone.invalidUk',
    };
  }
  return {
    valid: false,
    e164: '',
    national: digits,
    errorKey: 'auth:phone.unsupportedCountry',
  };
}

export const PhoneAuthScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useAppTranslation(['auth', 'common']);
  const [selectedCountry, setSelectedCountry] = useState(countries[0]);
  const [countryModalVisible, setCountryModalVisible] = useState(false);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp,         setOtp]         = useState('');
  const [codeSent,    setCodeSent]    = useState(false);
  const [showErrors,  setShowErrors]  = useState(false);
  const [loading,     setLoading]     = useState(false);
  const [authError,   setAuthError]   = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Confirmation result + concurrency & unmount guards
  const confirmationRef = useRef<FirebaseAuthTypes.ConfirmationResult | null>(null);
  const requestLockRef = useRef(false);
  const mountedRef = useRef(true);
  const attemptSeqRef = useRef(0);

  // Focus states for input styling
  const [isPhoneFocused, setIsPhoneFocused] = useState(false);
  const [isOtpFocused,   setIsOtpFocused]   = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      attemptSeqRef.current += 1;
      confirmationRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const phoneNorm = normalizeSupportedPhone(phoneNumber, selectedCountry.code);

  const handleSendCode = async (isResend = false) => {
    if (requestLockRef.current || loading) return;
    if (isResend && resendCooldown > 0) return;

    setAuthError(null);
    if (!phoneNorm.valid) {
      setShowErrors(true);
      return;
    }

    requestLockRef.current = true;
    const seq = ++attemptSeqRef.current;
    setLoading(true);
    const formattedPhone = phoneNorm.e164;

    try {
      // Firebase Native Phone Auth — sends SMS with OTP.
      const confirmation = await signInWithPhoneNumber(getAuth(), formattedPhone);
      if (!mountedRef.current || seq !== attemptSeqRef.current) return;
      confirmationRef.current = confirmation;
      setOtp('');
      setCodeSent(true);
      setShowErrors(false);
      setResendCooldown(RESEND_COOLDOWN_SEC);
    } catch (err: any) {
      if (!mountedRef.current || seq !== attemptSeqRef.current) return;
      // Do not log raw authentication payloads.
      let userMsg = t('auth:phone.errSendFailed');
      if (err?.code === 'auth/invalid-phone-number') {
        userMsg = t('auth:phone.errInvalidPhoneFmt');
      } else if (err?.code === 'auth/too-many-requests') {
        userMsg = t('auth:phone.errTooMany');
      } else if (err?.code === 'auth/network-request-failed') {
        userMsg = t('auth:phone.errNetworkSend');
      }
      setAuthError(userMsg);
    } finally {
      requestLockRef.current = false;
      if (mountedRef.current && seq === attemptSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleVerifyCode = async () => {
    if (requestLockRef.current || loading) return;
    setAuthError(null);
    const otpValid = /^\d{6}$/.test(otp);
    if (!otpValid) {
      setShowErrors(true);
      return;
    }

    if (!confirmationRef.current) {
      setAuthError(t('auth:phone.errSessionExpired'));
      return;
    }

    requestLockRef.current = true;
    const seq = ++attemptSeqRef.current;
    setLoading(true);

    let verifySucceeded = false;
    try {
      // Step 1: Confirm OTP — creates the Firebase session
      const credential = await confirmationRef.current.confirm(otp);
      if (!mountedRef.current || seq !== attemptSeqRef.current) return;
      const fbUser = credential?.user;

      if (!fbUser) {
        setAuthError(t('auth:phone.errVerifyFailed'));
        return;
      }

      // Step 2: Wire up fresh token resolver for the verified Firebase session
      setFirebaseTokenResolver(() => getIdToken(fbUser));
      verifySucceeded = true;
    } catch (err: any) {
      if (!mountedRef.current || seq !== attemptSeqRef.current) return;
      // Do not log raw authentication payloads.
      let userMsg = t('auth:phone.errInvalidCode');
      if (err?.code === 'auth/invalid-verification-code') {
        userMsg = t('auth:phone.errIncorrectCode');
      } else if (err?.code === 'auth/code-expired' || err?.code === 'auth/session-expired') {
        userMsg = t('auth:phone.errCodeExpired');
      } else if (err?.code === 'auth/too-many-requests') {
        userMsg = t('auth:phone.errTooManyVerify');
      } else if (err?.code === 'auth/network-request-failed') {
        userMsg = t('auth:phone.errNetworkVerify');
      }
      setAuthError(userMsg);
    } finally {
      requestLockRef.current = false;
      if (mountedRef.current && !verifySucceeded && seq === attemptSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const phoneInvalid = showErrors && !phoneNorm.valid;
  const otpInvalid   = showErrors && !/^\d{6}$/.test(otp);
  const isPhoneReady = phoneNorm.valid && !loading;
  const isOtpReady   = /^\d{6}$/.test(otp) && !loading;

  const invalidatePendingConfirmation = () => {
    attemptSeqRef.current += 1;
    confirmationRef.current = null;
    setOtp('');
    setCodeSent(false);
    setResendCooldown(0);
    setAuthError(null);
  };

  const handleBack = useCallback(() => {
    if (requestLockRef.current || loading) return;
    if (codeSent) {
      invalidatePendingConfirmation();
    } else {
      if (navigation.canGoBack()) {
        navigation.goBack();
      } else {
        navigation.navigate('WelcomeScreen');
      }
    }
  }, [codeSent, loading, navigation]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (requestLockRef.current || loading) {
          return true;
        }
        if (codeSent) {
          invalidatePendingConfirmation();
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [codeSent, loading]),
  );

  const scrollProps = useKeyboardScrollIntoView();

  return (
    <ScreenContainer edges={['top', 'left', 'right']} style={[{"flex":1}, { paddingHorizontal: 0, paddingVertical: 0 }]}>
      {(theme) => {
        const isDark = theme.mode === 'dark';
        const accent = isDark ? '#6EE7B7' : theme.colors.accent;
        const errorColor = isDark ? '#FCA5A5' : theme.colors.error;
        const disabledBg = isDark ? '#30403A' : '#E5E0D8';
        const disabledInk = isDark ? '#A5B4AC' : '#68766F';
        return (
          <KeyboardAwareScreenContainer applyBottomSafeArea>
            <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
            {/* SKY BACKGROUND (rendered outside ScrollView) */}
            <LinearGradient
              colors={isDark ? ['#23414B', '#1C3436', theme.colors.background] : ['#57CFF2', '#BFEFFF', theme.colors.background]}
              locations={[0, 0.45, 1]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={{"position":"absolute","top":0,"left":0,"right":0,"height":250}}
            />

            <ScrollView
              ref={scrollProps.scrollRef}
              onScroll={scrollProps.onScroll}
              scrollEventThrottle={scrollProps.scrollEventThrottle}
              contentContainerClassName="grow pb-[24px] justify-between" contentContainerStyle={{
                  paddingHorizontal: theme.spacing.lg,
                  paddingTop: theme.spacing.md,
                }}
              keyboardShouldPersistTaps="handled"
            >

              {/* TOP HEADER / BACK BUTTON */}
              <View className="h-[40px] justify-center mb-[20px]">
                <TouchableOpacity onPress={handleBack} disabled={loading} accessibilityRole="button" accessibilityLabel="Back" className="w-[44px] h-[44px] rounded-[22px] justify-center items-center" activeOpacity={0.7}>
                  <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M19 12H5M5 12L12 19M5 12L12 5"
                      stroke={theme.colors.textSecondary}
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                </TouchableOpacity>
              </View>

              {/* LOGO AREA */}
              <View className="items-center mb-[24px]">
                <View className="w-[64px] h-[64px] rounded-[32px] border-[1.5px]" style={[{"shadowColor":"#000","shadowOpacity":0.1,"shadowRadius":5,"elevation":2}, {
                    borderColor: theme.colors.borderSubtle,
                    backgroundColor: theme.colors.surface
                  }]} >
                  <View className="flex-1 items-center justify-center">
                    <Ionicons name={codeSent ? "shield-checkmark-outline" : "phone-portrait-outline"} size={28} color={accent} />
                  </View>
                </View>
              </View>

              {/* TEXT HEADER */}
              <Text className="font-inter-bold text-[24px] leading-[32px] text-center mb-[6px]" style={{ color: theme.colors.textPrimary }}>
                {codeSent ? t('auth:phone.otpTitle') : t('auth:phone.signInTitle')}
              </Text>
              <Text className="font-inter-regular text-[14px] leading-[21px] text-center mb-[36px]" style={{ color: theme.colors.textSecondary }}>
                {codeSent
                  ? t('auth:phone.otpSentSubtitle', { code: selectedCountry.code, phone: phoneNumber })
                  : t('auth:phone.signInSubtitle')}
              </Text>

              {/* FORM AREA */}
              <View className="flex-1 w-[100%]">

                {/* THE FORM BUBBLE CARD */}
                <View className="rounded-[20px] border-[1px] p-[20px] w-[100%] mb-[20px]" style={[{"shadowColor":"#000","shadowOpacity":0.04,"shadowRadius":10,"elevation":2}, {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.borderSubtle,
                  }]}>
                  {!codeSent ? (
                    <>
                      {/* PHONE INPUT ROW WITH COUNTRY PICKER */}
                      <View className="flex-row gap-[10px] w-[100%] mb-[6px]">
                        {/* COUNTRY CODE PICKER */}
                        <Pressable
                          className="flex-row items-center justify-center h-[54px] rounded-[12px] border-[1px] px-[12px] gap-[4px]" style={{
                              borderColor: theme.colors.borderSubtle,
                              backgroundColor: theme.colors.background
                            }}
                          onPress={() => setCountryModalVisible(true)}
                          disabled={loading}
                          accessibilityRole="button"
                          accessibilityLabel={t('auth:phone.countryCodeA11y', { name: selectedCountry.name, code: selectedCountry.code })}
                        >
                          <Text className="font-inter-regular text-[18px]">{selectedCountry.flag}</Text>
                          <Text className="text-[15px] font-inter-medium" style={{ color: theme.colors.textPrimary }}>{selectedCountry.code}</Text>
                          <Text className="font-inter-regular text-[12px] ml-[2px]" style={{ color: theme.colors.textSecondary }}>▼</Text>
                        </Pressable>

                        {/* PHONE INPUT WRAPPER */}
                        <View className="flex-1 h-[54px] rounded-[12px] border-[1px] px-[14px] justify-center relative" style={[{
                            borderColor: phoneInvalid ? errorColor : isPhoneFocused ? accent : theme.colors.borderSubtle,
                          backgroundColor: theme.colors.background
                        }]}>
                          <Text className="absolute top-[-9px] left-[10px] px-[6px] font-inter-medium text-[12px] z-[2]" style={{
                              color: theme.colors.textSecondary,
                              backgroundColor: theme.colors.surface
                            }}>
                            {t('auth:phone.phoneLabel')}
                          </Text>
                          <TextInput
                            className="h-[100%] font-inter-medium text-[15px] p-[0px]" style={{ color: theme.colors.textPrimary }}
                            placeholder={t('auth:phone.phoneLabel')}
                            placeholderTextColor={theme.colors.textSecondary}
                            keyboardType="phone-pad"
                            editable={!loading}
                            accessibilityLabel={t('auth:phone.phoneLabel')}
                            autoComplete="tel-national"
                            maxLength={14}
                            value={phoneNumber}
                            onFocus={() => setIsPhoneFocused(true)}
                            onBlur={() => setIsPhoneFocused(false)}
                            onChangeText={(txt) => {
                              setPhoneNumber(txt);
                              setAuthError(null);
                              if (confirmationRef.current) invalidatePendingConfirmation();
                            }}
                          />
                        </View>
                      </View>
                      {phoneInvalid && <Text className="font-inter-regular text-[12px] mb-[12px] ml-[4px]" style={{ color: errorColor }}>{t(phoneNorm.errorKey as any)}</Text>}

                      {authError ? (
                        <View className="my-[12px] rounded-[12px] border-[1px] px-[14px] py-[10px] flex-row items-start gap-[6px]" style={{
                            backgroundColor: isDark ? '#2D1E1E' : '#FEE2E2',
                            borderColor: errorColor
                          }}>
                          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" style={{ marginRight: 6 }}>
                            <Path
                              d="M12 9v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                              stroke={errorColor}
                              strokeWidth={2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </Svg>
                          <Text className="flex-1 font-inter-medium text-[13px] leading-[19px]" style={{ color: errorColor }}>{authError}</Text>
                        </View>
                      ) : null}

                      <TouchableOpacity
                        className="mt-[18px] h-[52px] rounded-[14px] bg-brand items-center justify-center flex-row gap-[6px]" style={[{"shadowColor":"#0E7A67","shadowOpacity":0.22,"shadowOffset":{"width":0,"height":4},"shadowRadius":8,"elevation":3}, !isPhoneReady && {"backgroundColor":disabledBg,"shadowOpacity":0,"elevation":0}]}
                        onPress={() => void handleSendCode()}
                        accessibilityRole="button"
                        disabled={!isPhoneReady || loading}
                        activeOpacity={0.88}
                      >
                        {loading ? (
                          <ActivityIndicator color="#FFFFFF" />
                        ) : (
                          <>
                            <Text className="font-inter-bold text-[16px] text-white" style={!isPhoneReady && {"color":disabledInk}}>{t('auth:phone.sendCodeButton')}</Text>
                            <Text className="font-inter-medium text-[16px] text-white leading-[18px]" style={!isPhoneReady && {"color":disabledInk}}>▸</Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </>
                  ) : (
                    <>
                      <View className="h-[54px] rounded-[12px] border-[1px] px-[14px] justify-center relative mb-[6px]" style={[{
                          borderColor: otpInvalid ? errorColor : isOtpFocused ? accent : theme.colors.borderSubtle,
                          backgroundColor: theme.colors.background
                        }]}>
                        <Text className="absolute top-[-9px] left-[10px] px-[6px] font-inter-medium text-[12px] z-[2]" style={{
                            color: theme.colors.textSecondary,
                            backgroundColor: theme.colors.surface
                          }}>
                          {t('auth:phone.otpLabel')}
                        </Text>
                        <TextInput
                          className="h-[100%] font-inter-medium text-[15px] p-[0px]" style={{ color: theme.colors.textPrimary }}
                          placeholder={t('auth:phone.otpPlaceholder')}
                          placeholderTextColor={theme.colors.textSecondary}
                          keyboardType="number-pad"
                          editable={!loading}
                          accessibilityLabel={t('auth:phone.otpLabel')}
                          textContentType="oneTimeCode"
                          autoComplete="sms-otp"
                          maxLength={6}
                          value={otp}
                          onFocus={() => setIsOtpFocused(true)}
                          onBlur={() => setIsOtpFocused(false)}
                          onChangeText={(txt) => { setOtp(txt); setAuthError(null); }}
                          autoFocus
                        />
                      </View>
                      {otpInvalid && <Text className="font-inter-regular text-[12px] mb-[12px] ml-[4px]" style={{ color: errorColor }}>{t('auth:phone.errOtpSixDigits')}</Text>}

                      {authError ? (
                        <View className="my-[12px] rounded-[12px] border-[1px] px-[14px] py-[10px] flex-row items-start gap-[6px]" style={{
                            backgroundColor: isDark ? '#2D1E1E' : '#FEE2E2',
                            borderColor: errorColor
                          }}>
                          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" style={{ marginRight: 6 }}>
                            <Path
                              d="M12 9v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                              stroke={errorColor}
                              strokeWidth={2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </Svg>
                          <Text className="flex-1 font-inter-medium text-[13px] leading-[19px]" style={{ color: errorColor }}>{authError}</Text>
                        </View>
                      ) : null}

                      <TouchableOpacity
                        className="mt-[18px] h-[52px] rounded-[14px] bg-brand items-center justify-center flex-row gap-[6px]" style={[{"shadowColor":"#0E7A67","shadowOpacity":0.22,"shadowOffset":{"width":0,"height":4},"shadowRadius":8,"elevation":3}, !isOtpReady && {"backgroundColor":disabledBg,"shadowOpacity":0,"elevation":0}]}
                        onPress={() => void handleVerifyCode()}
                        accessibilityRole="button"
                        disabled={!isOtpReady || loading}
                        activeOpacity={0.88}
                      >
                        {loading ? (
                          <ActivityIndicator color="#FFFFFF" />
                        ) : (
                          <>
                            <Text className="font-inter-bold text-[16px] text-white" style={!isOtpReady && {"color":disabledInk}}>{t('auth:phone.verifyButton')}</Text>
                            <Text className="font-inter-medium text-[16px] text-white leading-[18px]" style={!isOtpReady && {"color":disabledInk}}>▸</Text>
                          </>
                        )}
                      </TouchableOpacity>

                      {/* RESEND / CHANGE NUMBER SECONDARY ACTIONS */}
                      <View className="flex-row flex-wrap items-center justify-center mt-[18px] gap-[12px]">
                        <TouchableOpacity
                          onPress={() => void handleSendCode(true)}
                          disabled={loading || resendCooldown > 0}
                          className="py-[8px] px-[8px] min-h-[44px] justify-center"
                          activeOpacity={0.7}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text className="font-inter-semibold text-[14px]" style={{ color: resendCooldown > 0 ? disabledInk : accent }}>
                            {resendCooldown > 0 ? t('auth:phone.resendWithCooldown', { seconds: resendCooldown }) : t('auth:phone.resendCode')}
                          </Text>
                        </TouchableOpacity>
                        <Text className="font-inter-regular text-[14px]" style={{ color: theme.colors.borderSubtle }}>•</Text>
                        <TouchableOpacity
                          onPress={handleBack}
                          disabled={loading}
                          className="py-[8px] px-[8px] min-h-[44px] justify-center"
                          activeOpacity={0.7}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text className="font-inter-medium text-[14px]" style={{ color: theme.colors.textSecondary }}>{t('auth:phone.changeNumberShort')}</Text>
                        </TouchableOpacity>
                      </View>
                    </>
                  )}
                </View>

                {/* TERMS */}
                {!codeSent && (
                  <Text className="font-inter-medium text-[12px] text-center" style={{ color: theme.colors.textSecondary, marginTop: 24 }}>
                    {t('auth:phone.accountInfo')}{"\n"}
                    <Text className="font-inter-medium" style={{ color: accent }}>{t('auth:phone.termsLink')}</Text>
                    {t('auth:phone.andWord')}
                    <Text className="font-inter-medium" style={{ color: accent }}>{t('auth:phone.privacyLink')}</Text>
                  </Text>
                )}
              </View>

              {/* FOOTER */}
              <View className="flex-row justify-between items-center mt-[40px] border-t-[1px] pt-[20px]" style={{ borderTopColor: theme.colors.borderSubtle }}>
                <Text className="text-[11px] font-inter-regular" style={{ color: theme.colors.textSecondary }}>
                  {t('auth:phone.securedBy')} <Text className="font-inter-bold" style={{ color: theme.colors.textPrimary }}>Firebase</Text>
                </Text>
                <View className="flex-row gap-[12px]">
                  <Text className="text-[11px] font-inter-medium" style={{ color: theme.colors.textSecondary }}>{t('auth:phone.help')}</Text>
                  <Text className="text-[11px] font-inter-medium" style={{ color: theme.colors.textSecondary }}>{t('auth:phone.privacy')}</Text>
                  <Text className="text-[11px] font-inter-medium" style={{ color: theme.colors.textSecondary }}>{t('auth:phone.terms')}</Text>
                </View>
              </View>

              {/* COUNTRY SELECTOR MODAL */}
              <Modal
                visible={countryModalVisible}
                transparent
                animationType="slide"
                onRequestClose={() => setCountryModalVisible(false)}
              >
                <View className="flex-1 justify-end">
                  <Pressable className="absolute top-[0px] left-[0px] right-[0px] bottom-[0px] bg-[rgba(0,0,0,0.4)]" onPress={() => setCountryModalVisible(false)} />
                  <View className="rounded-tl-[16px] rounded-tr-[16px] pt-[16px] px-[20px] pb-[40px] max-h-[40%]" style={{ backgroundColor: theme.colors.surface }}>
                    <View className="pb-[12px] border-b-[1px] mb-[8px]" style={{ borderBottomColor: theme.colors.borderSubtle }}>
                      <Text className="font-inter-bold text-[16px] text-center" style={{ color: theme.colors.textPrimary }}>{t('auth:phone.selectCountryTitle')}</Text>
                    </View>
                    <FlatList
                      data={countries}
                      keyExtractor={(item) => item.code}
                      renderItem={({ item }) => (
                        <TouchableOpacity
                          className="flex-row items-center py-[14px] border-b-[0.5px]" style={{ borderBottomColor: theme.colors.borderSubtle }}
                          activeOpacity={0.7}
                          onPress={() => {
                            if (item.code !== selectedCountry.code) {
                              setSelectedCountry(item);
                              if (confirmationRef.current || codeSent) {
                                invalidatePendingConfirmation();
                              }
                            }
                            setCountryModalVisible(false);
                          }}
                        >
                          <Text className="font-inter-regular text-[20px] mr-[12px]">{item.flag}</Text>
                          <Text className="flex-1 font-inter-medium text-[15px]" style={{ color: theme.colors.textPrimary }}>{item.name}</Text>
                          <Text className="font-inter-bold text-[15px]" style={{ color: theme.colors.textSecondary }}>{item.code}</Text>
                        </TouchableOpacity>
                      )}
                    />
                  </View>
                </View>
              </Modal>

            </ScrollView>
          </KeyboardAwareScreenContainer>
        );
      }}
    </ScreenContainer>
  );
};
