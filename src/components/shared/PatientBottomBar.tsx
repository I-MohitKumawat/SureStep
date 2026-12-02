import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import Svg, { Circle, Path } from 'react-native-svg';
import { IconHome, IconFamily, IconCare } from '../../assets/icons/NavIcons';
import { useTheme } from '../../theme/ThemeContext';

const PlayCircleIcon = ({ size = 24, color = '#52605D', strokeWidth = 1.8 }: { size?: number; color?: string; strokeWidth?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={strokeWidth} />
    <Path d="M10 8l6 4-6 4V8z" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const PatientBottomBar: React.FC<BottomTabBarProps> = ({ state, navigation }) => {
  const insets = useSafeAreaInsets();
  const { mode, colors } = useTheme();

  const tabs = [
    { name: 'Home', screen: 'HomeTab', Icon: IconHome },
    { name: 'My People', screen: 'FamilyTab', Icon: IconFamily },
    { name: 'Activities', screen: 'ActivitiesTab', Icon: PlayCircleIcon },
    { name: 'Care', screen: 'CareTab', Icon: IconCare },
  ] as const;

  const activeRouteName = state.routes[state.index]?.name;

  return (
    <View className="border-t px-2" style={{backgroundColor:colors.surface,borderColor:colors.borderSubtle,paddingBottom:Math.max(insets.bottom,10),paddingTop:8}}>
      <View className="flex-row items-stretch justify-around">
        {tabs.map(tab => {
          const isActive = activeRouteName === tab.screen;
          const Icon = tab.Icon;
          const color = isActive ? (mode === 'dark' ? '#6EE7B7' : '#0E7A67') : colors.textSecondary;
          return <Pressable key={tab.screen} onPress={() => {if (!isActive) navigation.navigate(tab.screen);}} accessibilityRole="tab" accessibilityLabel={tab.name} accessibilityState={{selected:isActive}} className="flex-1 items-center justify-center px-1 py-1 min-h-[58px]" style={({pressed}) => ({opacity:pressed ? 0.75 : 1})}>
            <View className="h-[34px] w-[52px] rounded-full items-center justify-center" style={{backgroundColor:isActive ? (mode === 'dark' ? '#203E32' : '#E4F3EC') : 'transparent'}}><Icon size={24} color={color} strokeWidth={isActive ? 2.2 : 1.8}/></View>
            <Text className="mt-1 text-center font-inter-medium text-[12px] leading-[17px]" style={{color}}>{tab.name}</Text>
          </Pressable>;
        })}
      </View>
    </View>
  );
};
