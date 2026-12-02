import React, { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeContext';
interface PatientOrientationProps {
  displayName: string;
  photoUrl?: string | null;
  hasNewMemories?: boolean;
  onPressProfile?: () => void;
  onPressMemories?: () => void;
}
export const PatientOrientation: React.FC<PatientOrientationProps> = ({ displayName, photoUrl, hasNewMemories = false, onPressProfile, onPressMemories }) => {
  const {colors,mode} = useTheme();
  const dark = mode === 'dark';
  const accent = dark ? '#6EE7B7' : '#0E7A67';
  const mint = dark ? '#203E32' : '#E4F3EC';
  const [imageError,setImageError] = useState(false);
  const [now,setNow] = useState(() => new Date());
  useEffect(() => {setImageError(false);},[photoUrl]);
  useEffect(() => {const timer = setInterval(() => setNow(new Date()),30000); return () => clearInterval(timer);},[]);
  const hours = now.getHours();
  const greeting = hours >= 4 && hours < 12 ? 'Good morning' : hours >= 12 && hours < 17 ? 'Good afternoon' : 'Good evening';
  const date = now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
  const initials = displayName.trim().split(/\s+/).map(p => p[0]).filter(Boolean).slice(0,2).join('').toUpperCase() || 'P';
  return (
    <View className="mb-5 rounded-[24px] border p-4 gap-4" style={{backgroundColor:colors.surface,borderColor:colors.borderSubtle}}>
      <View className="flex-row items-center gap-4">
        <Pressable onPress={onPressProfile} disabled={!onPressProfile} accessibilityRole="button" accessibilityLabel="View settings and profile" className="h-[68px] w-[68px] rounded-full border-2 p-[3px]" style={({pressed}) => ({borderColor:accent,opacity:pressed ? 0.75 : 1})}>
          <View className="flex-1 rounded-full overflow-hidden items-center justify-center" style={{backgroundColor:mint}}>
            {photoUrl && !imageError ? <Image source={{uri:photoUrl}} className="h-full w-full" resizeMode="cover" onError={() => setImageError(true)} accessibilityLabel="Profile photo"/> : <Text className="font-inter-semibold text-[24px]" style={{color:accent}}>{initials}</Text>}
          </View>
        </Pressable>
        <View className="flex-1">
          <Text className="font-inter-medium text-[14px]" style={{color:colors.textSecondary}}>{greeting}</Text>
          <Text className="font-inter-semibold text-[26px] leading-[34px] mt-1" style={{color:colors.textPrimary}}>{displayName.trim() || 'Friend'}</Text>
        </View>
      </View>
      <View className="rounded-xl flex-row items-center gap-3 p-3" style={{backgroundColor:mint}}>
        <Ionicons name="calendar-outline" size={23} color={accent}/>
        <View className="flex-1"><Text className="font-inter-regular text-[12px]" style={{color:accent}}>Today</Text><Text className="font-inter-semibold text-[17px] leading-[24px]" style={{color:colors.textPrimary}}>{date}</Text></View>
      </View>
      {hasNewMemories && onPressMemories && <Pressable accessibilityRole="button" accessibilityLabel="View your memories" onPress={onPressMemories} className="min-h-[48px] flex-row items-center gap-3 px-1" style={({pressed}) => ({opacity:pressed ? 0.75 : 1})}>
        <Ionicons name="images-outline" size={23} color={accent}/><Text className="flex-1 font-inter-medium text-[15px]" style={{color:colors.textPrimary}}>Your memories</Text><Ionicons name="chevron-forward" size={20} color={accent}/>
      </Pressable>}
    </View>
  );
};
