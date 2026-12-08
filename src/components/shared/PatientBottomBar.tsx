import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import Svg, { Circle, Path } from 'react-native-svg';
import { IconHome, IconFamily, IconCare } from '../../assets/icons/NavIcons';
import { useTheme } from '../../theme/ThemeContext';
import { useAppTranslation } from '../../i18n';
import { getIndicSafeTextStyle } from '../../i18n/typography';

const PlayCircleIcon = ({ size = 24, color = '#52605D', strokeWidth = 1.8 }: { size?: number; color?: string; strokeWidth?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={strokeWidth} />
    <Path d="M10 8l6 4-6 4V8z" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const tabs = [
  { labelKey: 'tabs.home', screen: 'HomeTab', Icon: IconHome },
  { labelKey: 'tabs.myPeople', screen: 'FamilyTab', Icon: IconFamily },
  { labelKey: 'tabs.activities', screen: 'ActivitiesTab', Icon: PlayCircleIcon },
  { labelKey: 'tabs.care', screen: 'CareTab', Icon: IconCare },
] as const;

export const PatientBottomBar: React.FC<BottomTabBarProps> = ({ state, navigation }) => {
  const insets = useSafeAreaInsets();
  const { mode, colors } = useTheme();
  const { t } = useAppTranslation('common');
  const dark = mode === 'dark';
  const accent = dark ? '#6EE7B7' : '#0E7A67';
  const activeRouteName = state.routes[state.index]?.name;

  return (
    <View style={[styles.bar, {
      backgroundColor: colors.surface,
      borderColor: colors.borderSubtle,
      paddingBottom: Math.max(insets.bottom, 10),
      paddingLeft: Math.max(insets.left, 8),
      paddingRight: Math.max(insets.right, 8),
    }]}>
      {tabs.map(tab => {
        const route = state.routes.find(item => item.name === tab.screen);
        if (!route) return null;
        const isActive = activeRouteName === tab.screen;
        const Icon = tab.Icon;
        const color = isActive ? accent : colors.textSecondary;
        const label = t(tab.labelKey);
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: isActive }}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!isActive && !event.defaultPrevented) navigation.navigate(tab.screen);
            }}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            style={styles.tab}
          >
            <View style={styles.icon}>
              <Icon size={24} color={color} strokeWidth={isActive ? 2.2 : 1.8} />
            </View>
            <Text className={isActive ? 'font-inter-semibold' : 'font-inter-medium'} style={[styles.label, { color }, getIndicSafeTextStyle(12, { latinRatio: 1.42 })]}>
              {label}
            </Text>
            <View style={[styles.indicator, { backgroundColor: isActive ? accent : 'transparent' }]} />
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'stretch', borderTopWidth: 1, paddingTop: 6 },
  tab: { flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, paddingVertical: 4, gap: 3 },
  icon: { width: 32, height: 28, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  indicator: { width: 18, height: 3, borderRadius: 2, marginTop: 1 },
});
