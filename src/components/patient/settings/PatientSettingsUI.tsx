import React, { type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View, type ViewStyle, type StyleProp } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AuthorizedAvatarImage } from '../../shared/AuthorizedAvatarImage';
import { ScreenContainer } from '../../shared/ScreenContainer';
import { useTheme } from '../../../theme/ThemeContext';
import { HomeHeader } from '../home/HomeHeader';

export type SettingsIcon = React.ComponentProps<typeof Ionicons>['name'];
export function useSettingsPalette() {
  const dark = useTheme().mode === 'dark';
  return { dark, bg: dark ? '#121816' : '#FAF8F5', surface: dark ? '#1C2422' : '#FFFFFF', soft: dark ? '#16201E' : '#F5F8F6', border: dark ? '#30453B' : '#E0E8E2', text: dark ? '#F5F7F6' : '#161E1C', muted: dark ? '#A6BDB2' : '#52605D', accent: dark ? '#6EE7B7' : '#0E7A67', tint: dark ? '#203E32' : '#E4F3EC', danger: dark ? '#FCA5A5' : '#B91C1C', dangerBg: dark ? '#382222' : '#FEF2F2' };
}
export function SettingsPage({ title, subtitle, patientId, onBack, children, refreshControl, footer }: { title: string; subtitle?: string; patientId: string | null; onBack?: () => void; children: ReactNode; refreshControl?: React.ReactElement<any>; footer?: ReactNode }) {
  const p = useSettingsPalette();
  return <ScreenContainer edges={['top', 'left', 'right', 'bottom']} style={{ backgroundColor: p.bg, paddingHorizontal: 0, paddingVertical: 0 }}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView style={{flex:1}} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} refreshControl={refreshControl} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
      <HomeHeader patientId={patientId} showSettings={false} />
      {onBack && <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} className="self-start min-h-[44px] flex-row items-center gap-1 mb-2" android_ripple={{ color: p.border }}><Ionicons name="chevron-back" size={23} color={p.accent} /><Text className="font-inter-medium text-[14px]" style={{ color: p.accent }}>Back</Text></Pressable>}
      <Text accessibilityRole="header" className="font-inter-semibold text-[27px] leading-[35px]" style={{ color: p.text }}>{title}</Text>
      {!!subtitle && <Text className="font-inter-regular text-[14px] leading-[21px] mt-1" style={{ color: p.muted }}>{subtitle}</Text>}
      <View className="gap-4 mt-5">{children}</View>
    </ScrollView>{footer && <View className="px-4 py-3 border-t" style={{ backgroundColor: p.surface, borderColor: p.border }}>{footer}</View>}
    </KeyboardAvoidingView>
  </ScreenContainer>;
}
export function SettingsCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) { const p = useSettingsPalette(); return <View className="rounded-[20px] border p-4 gap-3" style={[{ backgroundColor: p.surface, borderColor: p.border }, style]}>{children}</View>; }
export function SettingsHeading({ children }: { children: ReactNode }) { const p = useSettingsPalette(); return <Text accessibilityRole="header" className="font-inter-semibold text-[18px] leading-[25px]" style={{ color: p.text }}>{children}</Text>; }
export function SettingsText({ children, muted = false }: { children: ReactNode; muted?: boolean }) { const p = useSettingsPalette(); return <Text className="font-inter-regular text-[14px] leading-[22px]" style={{ color: muted ? p.muted : p.text }}>{children}</Text>; }
export function SettingsButton({ label, onPress, icon, secondary = false, danger = false, busy = false, disabled = false }: { label: string; onPress: () => void; icon?: SettingsIcon; secondary?: boolean; danger?: boolean; busy?: boolean; disabled?: boolean }) { const p = useSettingsPalette(); const color = secondary ? (danger ? p.danger : p.accent) : '#FFFFFF'; return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress} className="min-h-[52px] rounded-[14px] flex-row items-center justify-center gap-2 px-4 py-3" style={{ backgroundColor: secondary ? (danger ? p.dangerBg : p.tint) : danger ? '#B91C1C' : '#0E7A67', opacity: disabled || busy ? 0.55 : 1 }} android_ripple={{ color: secondary ? p.border : 'rgba(255,255,255,0.18)' }}>{busy ? <ActivityIndicator color={color} /> : icon ? <Ionicons name={icon} size={21} color={color} /> : null}<Text className="font-inter-semibold text-[15px] leading-[22px] text-center shrink" style={{ color }}>{busy ? 'Please wait…' : label}</Text></Pressable>; }
export function SettingsRow({ title, subtitle, icon, onPress, danger = false }: { title: string; subtitle?: string; icon: SettingsIcon; onPress: () => void; danger?: boolean }) { const p = useSettingsPalette(); return <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[64px] flex-row items-center gap-3 py-2" android_ripple={{ color: p.border }}><View className="w-[44px] h-[44px] rounded-[13px] items-center justify-center" style={{ backgroundColor: danger ? p.dangerBg : p.tint }}><Ionicons name={icon} size={22} color={danger ? p.danger : p.accent} /></View><View className="flex-1 gap-1"><Text className="font-inter-medium text-[15px] leading-[21px]" style={{ color: danger ? p.danger : p.text }}>{title}</Text>{!!subtitle && <Text className="font-inter-regular text-[13px] leading-[19px]" style={{ color: p.muted }}>{subtitle}</Text>}</View><Ionicons name="chevron-forward" size={20} color={p.muted} /></Pressable>; }
export function SettingsDivider() { const p = useSettingsPalette(); return <View style={{ height: 1, backgroundColor: p.border }} />; }
export function SettingsNotice({ message, error = false }: { message: string; error?: boolean }) { const p = useSettingsPalette(); return <View className="rounded-[12px] p-3 flex-row items-start gap-2" style={{ backgroundColor: error ? p.dangerBg : p.tint }}><Ionicons name={error ? 'alert-circle-outline' : 'information-circle-outline'} size={20} color={error ? p.danger : p.accent} /><Text accessibilityRole={error ? 'alert' : undefined} className="flex-1 font-inter-regular text-[13px] leading-[20px]" style={{ color: error ? p.danger : p.text }}>{message}</Text></View>; }
export function SettingsChoice({ label, detail, selected, onPress, multiple = false, disabled = false }: { label: string; detail?: string; selected: boolean; onPress: () => void; multiple?: boolean; disabled?: boolean }) { const p = useSettingsPalette(); return <Pressable accessibilityRole={multiple ? 'checkbox' : 'radio'} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress} className="min-h-[50px] flex-row items-center gap-3 rounded-[12px] border px-3 py-3" style={{ backgroundColor: selected ? p.tint : p.soft, borderColor: selected ? p.accent : p.border, opacity: disabled ? 0.6 : 1 }} android_ripple={{ color: p.border }}><View className="flex-1 gap-1"><Text className="font-inter-medium text-[14px] leading-[21px]" style={{ color: p.text }}>{label}</Text>{!!detail && <Text className="font-inter-regular text-[13px] leading-[19px]" style={{ color: p.muted }}>{detail}</Text>}</View><Ionicons name={multiple ? (selected ? 'checkbox' : 'square-outline') : (selected ? 'radio-button-on' : 'radio-button-off')} size={22} color={selected ? p.accent : p.muted} /></Pressable>; }
export function SettingsAvatar({ name, uri, size = 50 }: { name: string; uri?: string | null; size?: number }) {
  const p = useSettingsPalette();
  const initials = name.trim().split(/\s+/).slice(0, 2).map(s => s[0] || '').join('').toUpperCase() || '?';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: p.tint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <AuthorizedAvatarImage
        uri={uri}
        accessibilityLabel={`${name} profile photo`}
        style={{ width: size, height: size }}
        fallback={<Text className="font-inter-semibold text-[19px]" style={{ color: p.accent }}>{initials}</Text>}
      />
    </View>
  );
}

// Presentation-only contract for the future server-backed capability settings.
// No default selection and no persistence or authorization claims.
export type RetainedCapabilities = { manageOwnRoutines: boolean | null; findCaregivers: boolean | null };
export function RetainedCapabilitiesFields({ value, onChange, disabled = false }: { value: RetainedCapabilities; onChange: (value: RetainedCapabilities) => void; disabled?: boolean }) {
  return <View className="gap-4"><SettingsCard><SettingsHeading>Manage my routines</SettingsHeading><SettingsChoice label="I'll manage my routines" selected={value.manageOwnRoutines === true} disabled={disabled} onPress={() => onChange({ ...value, manageOwnRoutines: true })} /><SettingsChoice label="Let my care circle manage them" selected={value.manageOwnRoutines === false} disabled={disabled} onPress={() => onChange({ ...value, manageOwnRoutines: false })} /></SettingsCard><SettingsCard><SettingsHeading>Find caregivers</SettingsHeading><SettingsChoice label="I want to find caregivers" selected={value.findCaregivers === true} disabled={disabled} onPress={() => onChange({ ...value, findCaregivers: true })} /><SettingsChoice label="Let my care circle handle this" selected={value.findCaregivers === false} disabled={disabled} onPress={() => onChange({ ...value, findCaregivers: false })} /></SettingsCard><SettingsText muted>You can still view and complete your daily routines.</SettingsText></View>;
}
