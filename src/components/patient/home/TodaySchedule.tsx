import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeContext';
import { ScheduleItem, type ScheduleItemData } from './ScheduleItem';
interface TodayScheduleProps {
  items: ScheduleItemData[];
  isSelfManaged: boolean;
  onManagePress: () => void;
  onItemPress: (item: ScheduleItemData) => void;
  loading?: boolean;
  error?: string | null;
}
export const TodaySchedule: React.FC<TodayScheduleProps> = ({ items, isSelfManaged, onManagePress, onItemPress, loading = false, error }) => {
  const { colors, mode } = useTheme();
  const accent = mode === 'dark' ? '#6EE7B7' : '#0E7A67';
  const activeItems = items.filter(i => i.status !== 'CANCELLED');
  const requiredItems = activeItems.filter(i => !i.rawItem?.is_optional);
  const optionalItems = activeItems.filter(i => Boolean(i.rawItem?.is_optional));
  const total = requiredItems.length;
  const done = requiredItems.filter(i => i.status === 'COMPLETED').length;
  const optionalDone = optionalItems.filter(i => i.status === 'COMPLETED').length;
  return (
    <View className="mt-5 mb-3">
      <View className="flex-row items-center justify-between gap-3 mb-3">
        <Text className="flex-1 font-inter-semibold text-[22px] leading-[29px]" style={{color: colors.textPrimary}}>Today</Text>
        <Pressable onPress={onManagePress} accessibilityRole="button" accessibilityLabel="Manage today routines" className="min-h-[44px] rounded-xl flex-row items-center justify-center gap-2 px-3" style={{backgroundColor: mode === 'dark' ? '#203E32' : '#E4F3EC', opacity: 1}}>
          <Feather name="sliders" size={15} color={accent}/><Text className="font-inter-semibold text-sm" style={{color:accent}}>{isSelfManaged ? 'Manage' : 'Manage routines'}</Text>
        </Pressable>
      </View>
      {total > 0 && <View className="mb-3 gap-2" accessibilityLabel={`${done} of ${total} required routines completed`}>
        <Text className="font-inter-medium text-[13px]" style={{color: colors.textSecondary}}>
          {done} of {total} done{optionalItems.length > 0 ? ` · ${optionalDone}/${optionalItems.length} optional` : ''}
        </Text>
        <View className="h-[6px] rounded-full overflow-hidden" style={{backgroundColor: colors.borderSubtle}}><View className="h-full rounded-full" style={{width: `${Math.round(done/total*100)}%`, backgroundColor: accent}}/></View>
      </View>}
      {total === 0 && optionalItems.length > 0 && <View className="mb-3 gap-1">
        <Text className="font-inter-medium text-[13px]" style={{color: colors.textSecondary}}>
          Optional routines: {optionalDone} of {optionalItems.length} done
        </Text>
      </View>}
      <View className="rounded-[20px] border p-2" style={{backgroundColor:colors.surface,borderColor:colors.borderSubtle}}>
        {items.length > 0 ? items.map((item,index) => <ScheduleItem key={item.id} item={item} index={index} totalCount={items.length} onPress={onItemPress}/>) : <View className="items-center px-4 py-6 gap-2">
          {loading ? <ActivityIndicator color={accent}/> : <Feather name={error ? 'alert-circle' : 'calendar'} color={colors.textSecondary} size={23}/>}
          <Text className="font-inter-regular text-sm text-center" style={{color:colors.textSecondary}}>{loading ? 'Loading your schedule…' : error ? 'Schedule unavailable' : 'Nothing scheduled for today.'}</Text>
        </View>}
      </View>
    </View>
  );
};
