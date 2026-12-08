import React, { useState } from 'react';
import { Alert, StatusBar, Text, TouchableOpacity, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { LanguagePickerModal } from '../../components/ui/LanguagePickerModal';
import type { AuthStackParams } from '../../types/navigation.types';
import { useAuth } from '../../context/AuthContext';
import { setGuestAppLocale, useAppTranslation } from '../../i18n';
import { getAppLocaleOption, isIndicLocale } from '../../i18n/config';
import { getIndicSafeTextStyle } from '../../i18n/typography';

type Props = NativeStackScreenProps<AuthStackParams, 'WelcomeScreen'>;

export const WelcomeScreen: React.FC<Props> = ({ navigation }) => {
  const { status, firebaseUser, user, logout, appLocale } = useAuth();
  const { t } = useAppTranslation(['auth', 'common']);
  const [langModalOpen, setLangModalOpen] = useState(false);
  const activeOption = getAppLocaleOption(appLocale);
  const indic = isIndicLocale(appLocale);

  // Mid-onboarding: Firebase session exists but DB profile not yet created
  const isOnboarding = status === 'no_role' || status === 'no_profile';

  // Resume the actual role without altering the original welcome presentation.
  const handleContinue = () => {
    if (status === 'no_role') { navigation.navigate('RoleSelectionScreen'); return; }
    switch (user?.role) {
      case 'PATIENT': navigation.navigate('PatientOnboardingScreen', { intent: 'RECEIVING_CARE' }); return;
      case 'FAMILY': navigation.navigate('FamilyOnboardingScreen', { intent: 'SUPPORTING_AS_FAMILY' }); return;
      case 'CAREGIVER': navigation.navigate('CaregiverOnboardingScreen', { intent: 'PROFESSIONAL_CAREGIVER' }); return;
      default: Alert.alert(t('common:errors.GENERIC', { defaultValue: t('auth:welcome.subtitle') }), t('common:account.unableToConnect'));
    }
  };

  return (
    <ScreenContainer
      edges={['top', 'bottom', 'left', 'right']}
      style={{"flex":1,"backgroundColor":"transparent"}}
    >
      {(theme) => (
        <>
          <StatusBar barStyle="dark-content" />
          {/* SKY BACKGROUND */}
          <LinearGradient
            colors={['#57CFF2', '#BFEFFF', theme.colors.background]}
            locations={[0, 0.45, 1]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={{"position":"absolute","top":0,"left":0,"right":0,"height":250}}
          />

          {/* CONTENT */}
          <View className="flex-1 justify-between">
            {/* LOGO AREA */}
            <View className="items-center pt-[80px]">
              {/* PIN SHAPE */}
              <View className="items-center mb-[35px]">
                {/* Outer PIN */}
                <View className="w-[210px] h-[210px] rounded-[105px] bg-[#45C8EE] items-center justify-center" style={{"shadowColor":"#000","shadowOpacity":0.12,"shadowOffset":{"width":0,"height":14},"shadowRadius":24,"elevation":12}}>
                  {/* Inner Dark */}
                  <View className="w-[165px] h-[165px] rounded-[82.5px] bg-care-plum items-center justify-center">
                    {/* FACE */}
                    <View className="w-[96px] h-[96px] rounded-[48px] bg-white items-center justify-center">
                      <View className="flex-row gap-[18px] mb-[12px]">
                        <View className="w-[10px] h-[10px] rounded-[5px] bg-care-plum" />
                        <View className="w-[10px] h-[10px] rounded-[5px] bg-care-plum" />
                      </View>
                      <View className="w-[40px] h-[20px] border-[6px] border-t-[0px] border-care-plum rounded-bl-[24px] rounded-br-[24px]" />
                    </View>
                  </View>
                </View>
                {/* PIN DOT */}
                <View className="w-[28px] h-[28px] rounded-[14px] bg-[#45C8EE] mt-[10px]" style={{"shadowColor":"#000","shadowOpacity":0.1,"shadowOffset":{"width":0,"height":6},"shadowRadius":10,"elevation":5}} />
              </View>

              <Text className={`font-inter-extrabold text-[28px] text-care-plum ${indic ? '' : 'tracking-[9px]'}`}>SURESTEP</Text>
              <Text
                className="font-inter-medium text-[14px] text-care-plum text-center mt-[6px] px-6"
                style={getIndicSafeTextStyle(14, { latinRatio: 1.4 })}
              >
                {t('auth:welcome.tagline')}
              </Text>
            </View>

            {/* BOTTOM SECTION */}
            <View className="relative px-[28px] pb-[36px] pt-[44px] items-center w-[100%]">
              {/* SLANTED SURFACE */}
              <View className="absolute top-[0px] left-[-30px] right-[-30px] bottom-[-80px] bg-brand-light rounded-tl-[60px] rounded-tr-[60px]" style={{"transform":[{"rotate":"-6deg"}]}} pointerEvents="none" />

              {isOnboarding ? (
                // Mid-onboarding: user is Firebase-authenticated but hasn't finished DB setup
                <View className="w-[100%] items-center z-[10]">
                  <TouchableOpacity
                    activeOpacity={0.88}
                    onPress={handleContinue}
                    className="w-[100%] min-h-[58px] py-[12px] px-[16px] rounded-[29px] bg-brand items-center justify-center mb-[16px]" style={{"shadowColor":"#0A5D50","shadowOpacity":0.28,"shadowOffset":{"width":0,"height":6},"shadowRadius":12,"elevation":6}}
                  >
                    <Text
                      className={`font-inter-bold text-[18px] text-white text-center ${indic ? '' : 'tracking-[1.2px]'}`}
                      style={getIndicSafeTextStyle(18, { latinRatio: 1.35 })}
                    >
                      {t('common:actions.continue')}{' '}
                      <Text className="font-inter-extrabold">{firebaseUser?.phoneNumber ?? ''}</Text>
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity activeOpacity={0.7} onPress={() => logout()} className="mt-[8px] py-[10px] px-[16px] z-[10]">
                    <Text className="font-inter-bold text-[14px] text-brand underline" style={getIndicSafeTextStyle(14)}>
                      {t('common:actions.signOutSwitch')}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                // Unified Sign In entry point
                <View className="w-[100%] items-center z-[10]">
                  <TouchableOpacity
                    activeOpacity={0.88}
                    onPress={() => navigation.navigate('PhoneAuthScreen')}
                    className="w-[100%] min-h-[58px] py-[12px] px-[16px] rounded-[29px] bg-brand items-center justify-center mb-[14px]" style={{"shadowColor":"#0A5D50","shadowOpacity":0.28,"shadowOffset":{"width":0,"height":6},"shadowRadius":12,"elevation":6}}
                  >
                    <Text
                      className={`font-inter-bold text-[18px] text-white text-center ${indic ? '' : 'tracking-[1.2px]'}`}
                      style={getIndicSafeTextStyle(18, { latinRatio: 1.35 })}
                    >
                      {t('auth:welcome.alreadyRegistered')}
                    </Text>
                  </TouchableOpacity>
                  <Text
                    className="font-inter-medium text-[14px] text-[#084C41] text-center mb-[14px]"
                    style={getIndicSafeTextStyle(14, { latinRatio: 1.45 })}
                  >
                    {t('auth:welcome.subtitle')}
                  </Text>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setLangModalOpen(true)}
                    className="flex-row items-center gap-[8px] rounded-full bg-white px-[16px] py-[10px] border border-[#C6E5DD]"
                    accessibilityRole="button"
                    accessibilityLabel={t('auth:welcome.languageButton', { label: activeOption.nativeLabel })}
                  >
                    <Ionicons name="language-outline" size={18} color="#0A5D50" />
                    <Text
                      className="font-inter-semibold text-[14px] text-[#0A5D50]"
                      style={getIndicSafeTextStyle(14, { latinRatio: 1.45 })}
                    >
                      {t('auth:welcome.languageButton', { label: activeOption.nativeLabel })}
                    </Text>
                    <Ionicons name="chevron-down" size={16} color="#0A5D50" />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
          <LanguagePickerModal
            visible={langModalOpen}
            currentLocale={appLocale}
            onSelect={(loc) => setGuestAppLocale(loc)}
            onClose={() => setLangModalOpen(false)}
          />
        </>
      )}
    </ScreenContainer>
  );
};
