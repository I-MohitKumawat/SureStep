import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { AuthorizedAvatarImage } from '../shared/AuthorizedAvatarImage';
import i18n, { useAppTranslation } from '../../i18n';
import { getIndicSafeTextStyle } from '../../i18n/typography';

type Icon = React.ComponentProps<typeof Ionicons>['name'];
export function useCirclePalette() {
  const { mode } = useTheme();
  const { user } = useAuth();
  const dark = mode === 'dark';
  const ocean = user?.role === 'CAREGIVER';
  return {
    dark, bg: dark ? '#19171F' : ocean ? '#F2F8F8' : '#F7F4FA',
    surface: dark ? '#25222D' : '#FFFFFF',
    text: dark ? '#F4F0FA' : '#292337', muted: dark ? '#C0B5CC' : '#655B70',
    border: dark ? '#423B50' : '#E5DDED',
    soft: dark ? ocean ? '#203B40' : '#382E49' : ocean ? '#D2F1F1' : '#ECE3F8',
    accent: dark ? ocean ? '#9AE1E8' : '#D5C3F3' : ocean ? '#256C78' : '#655481',
    button: ocean ? '#256C78' : '#655481', danger: dark ? '#FCA5A5' : '#B91C1C',
  };
}
export function CircleText({ children, kind = 'body' }: { children: React.ReactNode; kind?: 'title' | 'section' | 'label' | 'body' | 'caption' | 'accent' | 'danger' }) {
  const p = useCirclePalette();
  const size = kind === 'title' ? 24 : kind === 'section' ? 18 : kind === 'label' ? 15 : kind === 'caption' ? 12 : 14;
  const cls = kind === 'title' || kind === 'section' || kind === 'label' ? 'font-inter-semibold' : 'font-inter-regular';
  return <Text className={cls} style={[{ fontSize: size, color: kind === 'danger' ? p.danger : kind === 'accent' ? p.accent : kind === 'body' || kind === 'caption' ? p.muted : p.text }, getIndicSafeTextStyle(size, { latinRatio: 1.4 })]}>{children}</Text>;
}
export function CircleCard({ children }: { children: React.ReactNode }) {
  const p = useCirclePalette();
  return <View className="rounded-[20px] border p-[16px] gap-[12px]" style={{ backgroundColor: p.surface, borderColor: p.border }}>{children}</View>;
}
export function CircleButton({ label, onPress, icon, variant = 'primary', disabled = false, busy = false }: { label: string; onPress: () => void; icon?: Icon; variant?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; busy?: boolean }) {
  const p = useCirclePalette(); const color = variant === 'primary' ? '#FFFFFF' : variant === 'danger' ? p.danger : p.accent;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress} className="min-h-[48px] rounded-[13px] px-[12px] py-[12px] flex-row items-center justify-center gap-[8px] border" style={{ backgroundColor: variant === 'primary' ? p.button : variant === 'secondary' ? p.soft : p.surface, borderColor: variant === 'primary' ? p.button : p.border, opacity: disabled || busy ? 0.55 : 1 }}>{busy ? <ActivityIndicator color={color} /> : icon ? <Ionicons name={icon} size={19} color={color} /> : null}<Text className="font-inter-semibold text-[14px] text-center shrink" style={[{ color }, getIndicSafeTextStyle(14, { latinRatio: 1.45 })]}>{label}</Text></Pressable>;
}
export function CircleHeader({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack: () => void }) {
  const p = useCirclePalette(); const insets = useSafeAreaInsets();
  const { t } = useAppTranslation('common');
  return <View className="flex-row items-center gap-[12px] px-[16px] pb-[14px] border-b" style={{ paddingTop: Math.max(insets.top, 12), borderColor: p.border, backgroundColor: p.bg }}><Pressable accessibilityRole="button" accessibilityLabel={t('actions.goBack')} onPress={onBack} className="h-[48px] w-[48px] rounded-[14px] items-center justify-center border" style={{ backgroundColor: p.surface, borderColor: p.border, opacity: 1 }}><Ionicons name="chevron-back" size={24} color={p.text} /></Pressable><View className="flex-1"><CircleText kind="title">{title}</CircleText>{subtitle ? <CircleText kind="caption">{subtitle}</CircleText> : null}</View></View>;
}
export function CircleAvatar({ name, icon, uri }: { name?: string; icon?: Icon; uri?: string | null }) {
  const p = useCirclePalette();
  const fallback = (
    <View className="h-[46px] w-[46px] items-center justify-center rounded-[14px]" style={{ backgroundColor: p.soft }}>
      {icon ? (
        <Ionicons name={icon} size={23} color={p.accent} />
      ) : (
        <Text className="font-inter-semibold text-[19px]" style={{ color: p.accent }}>
          {name?.trim().charAt(0).toUpperCase() || '?'}
        </Text>
      )}
    </View>
  );
  if (!uri) return fallback;
  return (
    <View className="h-[46px] w-[46px] overflow-hidden rounded-[14px]" style={{ backgroundColor: p.soft }}>
      <AuthorizedAvatarImage
        uri={uri}
        accessibilityLabel={name}
        style={{ width: 46, height: 46, borderRadius: 14 }}
        fallback={fallback}
      />
    </View>
  );
}
export function CircleState({ message, retry, loading = false }: { message: string; retry?: () => void; loading?: boolean }) {
  const p = useCirclePalette();
  const { t } = useAppTranslation('common');
  return <CircleCard>{loading ? <ActivityIndicator color={p.accent} /> : null}<CircleText>{message}</CircleText>{retry ? <CircleButton label={t('actions.tryAgain')} onPress={retry} variant="secondary" icon="refresh-outline" /> : null}</CircleCard>;
}
export function roleLabel(role?: string) { return role === 'OWNER' ? String(i18n.t('common:roles.OWNER')) : role === 'PATIENT' ? String(i18n.t('common:roles.PATIENT')) : role === 'CAREGIVER' ? String(i18n.t('common:roles.CAREGIVER')) : role === 'MEMBER' || role === 'FAMILY' ? String(i18n.t('common:roles.FAMILY')) : role || String(i18n.t('common:roles.MEMBER')); }
