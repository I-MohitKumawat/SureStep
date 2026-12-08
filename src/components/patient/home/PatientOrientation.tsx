import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { AuthorizedAvatarImage } from '../../shared/AuthorizedAvatarImage';
import { useAppTranslation } from '../../../i18n';
import { formatLocalizedWeekdayDate } from '../../../i18n/formatting';
import { getIndicSafeTextStyle } from '../../../i18n/typography';
interface PatientOrientationProps {
  displayName: string;
  photoUrl?: string | null;
  hasNewMemories?: boolean;
  onPressMemories?: () => void;
}
export const PatientOrientation: React.FC<PatientOrientationProps> = ({ displayName, photoUrl, hasNewMemories = false, onPressMemories }) => {
  const {colors,mode} = useTheme();
  const { appLocale } = useAuth();
  const { t } = useAppTranslation(['patient', 'common']);
  const dark = mode === 'dark';
  const accent = dark ? '#6EE7B7' : '#0E7A67';
  const mint = dark ? '#203E32' : '#E4F3EC';
  const [now,setNow] = useState(() => new Date());
  useEffect(() => {const timer = setInterval(() => setNow(new Date()),30000); return () => clearInterval(timer);},[]);
  const hours = now.getHours();
  const greeting = hours >= 4 && hours < 12 ? t('patient:home.greetingMorning') : hours >= 12 && hours < 17 ? t('patient:home.greetingAfternoon') : t('patient:home.greetingEvening');
  const date = formatLocalizedWeekdayDate(now, appLocale);
  const initials = displayName.trim().split(/\s+/).map(p => p[0]).filter(Boolean).slice(0,2).join('').toUpperCase() || 'P';
  return (
    <View className="mb-5 gap-3">
      <View className="flex-row items-center gap-3">
        <View className="h-[64px] w-[64px] rounded-full overflow-hidden items-center justify-center" style={{backgroundColor:mint}}>
          <AuthorizedAvatarImage uri={photoUrl} className="h-full w-full" accessibilityLabel={t('common:account.profilePhoto', { name: displayName })} fallback={<Text className="font-inter-semibold text-[24px]" style={{color:accent}}>{initials}</Text>}/>
        </View>
        <View className="flex-1 gap-1"><Text className="font-inter-medium text-[14px]" style={[{color:colors.textSecondary}, getIndicSafeTextStyle(14)]}>{greeting}</Text><Text className="font-inter-bold text-[25px]" style={[{color:colors.textPrimary}, getIndicSafeTextStyle(25, { latinRatio: 1.32 })]}>{displayName.trim()||t('patient:home.fallbackName')}</Text></View>
      </View>
      <View className="flex-row items-center gap-2 rounded-[16px] px-4 py-3" style={{backgroundColor:mint}}><Ionicons name="calendar-outline" size={23} color={accent}/><Text className="flex-1 font-inter-semibold text-[17px]" style={[{color:colors.textPrimary}, getIndicSafeTextStyle(17, { latinRatio: 1.4 })]}>{date}</Text></View>
      {hasNewMemories&&onPressMemories?<Pressable onPress={onPressMemories} accessibilityRole="button" className="min-h-[48px] flex-row items-center gap-3 px-2"><Ionicons name="images-outline" size={23} color={accent}/><Text className="flex-1 font-inter-medium text-[15px]" style={[{color:colors.textPrimary}, getIndicSafeTextStyle(15)]}>{t('patient:home.newMemories')}</Text><Ionicons name="chevron-forward" size={20} color={accent}/></Pressable>:null}
    </View>
  );
};
