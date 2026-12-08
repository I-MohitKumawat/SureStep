import React from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import type { RoutineInstruction } from '../../services/routineService';
import { formatTimeDisplay, parseRoutineContent } from '../../utils/routineUtils';
import { AuthorizedRoutineImage } from '../routines/AuthorizedRoutineImage';
import { useAppTranslation } from '../../i18n';
import { getIndicSafeTextStyle } from '../../i18n/typography';

export interface TaskInstructionData {
  id?: string;
  patientId?: string;
  patient_id?: string;
  title: string;
  time?: string;
  scheduled_time?: string;
  instructionsMd?: string | null;
  instructions_md?: string | null;
  instructions?: RoutineInstruction[] | null;
  notes?: string | null;
  description?: string | null;
  photo_url?: string | null;
}

type Props = {
  visible: boolean;
  task: TaskInstructionData | null;
  onClose: () => void;
};

export const TaskInstructionsModal: React.FC<Props> = ({visible,task,onClose}) => {
  const {mode,colors} = useTheme();
  const { t } = useAppTranslation(['routines', 'common']);
  const insets = useSafeAreaInsets();
  const dark = mode === 'dark';
  const accent = dark ? '#6EE7B7' : '#0E7A67';
  const mint = dark ? '#203E32' : '#E4F3EC';
  const soft = dark ? '#16201E' : '#F5F8F6';
  if (!task) return null;
  const parsed = parseRoutineContent(task);
  const steps = parsed.steps;
  const time = task.time || (task.scheduled_time ? formatTimeDisplay(task.scheduled_time) : '');
  const overallPhoto = task.photo_url && !steps.some(s => s.photoUri === task.photo_url) ? task.photo_url : null;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 justify-end" style={{backgroundColor:'rgba(0,0,0,0.48)'}}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common:actions.close')} className="flex-1"/>
        <View accessibilityViewIsModal className="rounded-t-[28px]" style={{backgroundColor:colors.surface,height:'86%',paddingBottom:Math.max(insets.bottom,12)}}>
          <View className="items-center pt-3"><View className="h-1 w-10 rounded-full" style={{backgroundColor:colors.borderSubtle}}/></View>
          <View className="flex-row items-start gap-3 px-5 pt-4 pb-3">
            <View className="flex-1">
              <Text className="font-inter-medium text-[13px]" style={[{color:accent}, getIndicSafeTextStyle(13)]}>{t('routines:patientCard.instructionsTitle')}</Text>
              <Text className="font-inter-semibold text-[23px] mt-1" style={[{color:colors.textPrimary}, getIndicSafeTextStyle(23, {latinRatio:1.35})]}>{task.title}</Text>
              {!!time && <Text className="font-inter-medium text-sm mt-2" style={[{color:colors.textSecondary}, getIndicSafeTextStyle(14)]}>{time}</Text>}
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common:actions.close')} android_ripple={{color:soft}} className="h-[44px] w-[44px] items-center justify-center rounded-xl" style={{backgroundColor:soft}}><Feather name="x" size={24} color={colors.textPrimary}/></Pressable>
          </View>
          <ScrollView className="flex-1" contentContainerStyle={{paddingHorizontal:20,paddingVertical:12,paddingBottom:20}}>
            {!!overallPhoto && <AuthorizedRoutineImage uri={overallPhoto} className="w-full rounded-xl mb-4" style={{aspectRatio:16/10}} resizeMode="contain" accessibilityLabel={task.title}/>}
            {steps.length > 0 && <Text className="font-inter-medium text-[14px] mb-3" style={[{color:colors.textSecondary}, getIndicSafeTextStyle(14)]}>{steps.length}</Text>}
            {steps.map((step,index) => <View key={`${index}-${step.id}`} className="rounded-[16px] border p-4 mb-3 gap-3" style={{backgroundColor:soft,borderColor:colors.borderSubtle}}>
              <View className="flex-row items-start gap-3">
                <View className="h-9 w-9 rounded-[11px] items-center justify-center" style={{backgroundColor:mint}}><Text className="font-inter-semibold text-base" style={{color:accent}}>{index+1}</Text></View>
                <View className="flex-1 gap-1"><Text className="font-inter-semibold text-[18px]" style={[{color:colors.textPrimary}, getIndicSafeTextStyle(18, {latinRatio:1.4})]}>{step.title}</Text>{!!step.description && <Text className="font-inter-regular text-[16px]" style={[{color:colors.textSecondary}, getIndicSafeTextStyle(16, {latinRatio:1.48})]}>{step.description}</Text>}</View>
              </View>
              {!!step.photoUri && <AuthorizedRoutineImage uri={step.photoUri} className="w-full rounded-xl" style={{aspectRatio:16/10}} resizeMode="contain" accessibilityLabel={step.title}/>}
            </View>)}
            {!!parsed.notes && <View className="rounded-xl p-4 gap-2" style={{backgroundColor:mint}}><Text className="font-inter-semibold text-base" style={[{color:accent}, getIndicSafeTextStyle(16)]}>{t('routines:patientCard.notes')}</Text><Text className="font-inter-regular text-[16px]" style={[{color:colors.textPrimary}, getIndicSafeTextStyle(16, {latinRatio:1.48})]}>{parsed.notes}</Text></View>}
            {!steps.length && !parsed.notes && !overallPhoto && <Text className="font-inter-regular text-base text-center py-8" style={[{color:colors.textSecondary}, getIndicSafeTextStyle(16)]}>{t('routines:manage.fieldInstructions')}</Text>}
          </ScrollView>
          <View className="border-t px-5 pt-3" style={{borderColor:colors.borderSubtle}}><Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common:actions.gotIt')} android_ripple={{color:'rgba(255,255,255,0.22)'}} className="min-h-[54px] rounded-full items-center justify-center px-4" style={{backgroundColor:'#0E7A67'}}><Text className="font-inter-semibold text-[17px] text-white" style={[{color:'#FFFFFF'}, getIndicSafeTextStyle(17)]}>{t('common:actions.gotIt')}</Text></Pressable></View>
        </View>
      </View>
    </Modal>
  );
};
