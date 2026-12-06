import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeContext';

export type ScheduleItemType = 'ROUTINE' | 'ACTIVITY';
export interface ScheduleItemData {
  id: string;
  type: ScheduleItemType;
  title: string;
  timeStr: string;
  status: 'SCHEDULED' | 'ONGOING' | 'COMPLETED' | 'OVERDUE' | 'CANCELLED';
  isActive?: boolean;
  rawItem: any;
}
interface ScheduleItemProps {
  item: ScheduleItemData;
  index: number;
  totalCount: number;
  onPress: (item: ScheduleItemData) => void;
}
export const ScheduleItem: React.FC<ScheduleItemProps> = ({ item, index, totalCount, onPress }) => {
  const { colors, mode } = useTheme();
  const dark = mode === 'dark';
  const accent = dark ? '#6EE7B7' : '#0E7A67';
  const active = !!item.isActive && (item.status === 'SCHEDULED' || item.status === 'ONGOING');
  const label = item.status === 'COMPLETED' ? 'Done' : item.status === 'OVERDUE' ? 'Overdue' : item.status === 'CANCELLED' ? 'Cancelled' : item.status === 'ONGOING' ? 'In progress' : 'Scheduled';
  const icon = item.status === 'COMPLETED' ? 'check-circle' : item.status === 'OVERDUE' ? 'alert-circle' : item.status === 'CANCELLED' ? 'x-circle' : item.type === 'ACTIVITY' ? 'play-circle' : 'clock';
  const tone = item.status === 'OVERDUE' ? (dark ? '#FCD34D' : '#92400E') : active || item.status === 'COMPLETED' ? accent : colors.textSecondary;
  return (
    <View style={{ borderBottomWidth: index < totalCount - 1 ? 1 : 0, borderBottomColor: colors.borderSubtle }}>
      <Pressable onPress={() => onPress(item)} accessibilityRole="button" accessibilityLabel={`${item.title}, ${item.timeStr}, ${label}`} className="min-h-[76px] flex-row items-center gap-3 rounded-xl px-3 py-3" style={{ backgroundColor: active ? (dark ? '#203E32' : '#E4F3EC') : 'transparent', opacity: 1 }}>
        <View className="h-10 w-10 rounded-xl items-center justify-center" style={{backgroundColor: dark ? '#263630' : '#F0F4F1'}}><Feather name={icon} size={21} color={tone}/></View>
        <View className="flex-1">
          <Text className="font-inter-semibold text-[16px] leading-[23px]" style={{color:colors.textPrimary}}>{item.title}</Text>
          <View className="flex-row flex-wrap items-center gap-2 mt-1">
            <Text className="font-inter-medium text-[13px]" style={{color:colors.textSecondary}}>{item.timeStr}</Text>
            <Text className="font-inter-medium text-[12px]" style={{color:tone}}>{label}{item.rawItem?.is_optional ? ' · Optional' : ''}</Text>
          </View>
        </View>
        <Feather name="chevron-right" size={20} color={colors.textSecondary}/>
      </Pressable>
    </View>
  );
};
