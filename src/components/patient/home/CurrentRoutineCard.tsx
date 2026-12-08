import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeContext';
import type { RoutineInstruction } from '../../../services/routineService';
import { formatTimeDisplay, parseRoutineContent } from '../../../utils/routineUtils';
import { AuthorizedRoutineImage } from '../../routines/AuthorizedRoutineImage';
import { useAppTranslation } from '../../../i18n';
import { getIndicSafeTextStyle } from '../../../i18n/typography';

export interface RoutineOccurrence {
  id: string;
  routine_id: string;
  patient_id: string;
  scheduled_date: string;
  scheduled_time: string;
  status: 'SCHEDULED' | 'ONGOING' | 'COMPLETED' | 'OVERDUE' | 'CANCELLED';
  title: string;
  category: string;
  category_label?: string | null;
  linked_activity_id?: string | null;
  is_optional?: boolean;
  schedule_timezone?: string;
  description?: string | null;
  instructions?: RoutineInstruction[] | null;
  notes?: string | null;
  photo_url?: string | null;
  instructions_md?: string | null;
  completed_by?: string | null;
  signed_off_at?: string | null;
  is_late_completion?: boolean;
}

interface CurrentRoutineCardProps {
  occurrence: RoutineOccurrence | null;
  onComplete: (occurrenceId: string) => Promise<void>;
  onViewInstructions: (occurrence: RoutineOccurrence) => void;
  isSubmitting?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const categories: Record<string, { label: string; icon: IconName }> = {
  MEDICATION: { label: 'Medication', icon: 'medkit-outline' },
  MEAL: { label: 'Meals', icon: 'restaurant-outline' },
  EXERCISE: { label: 'Exercise', icon: 'walk-outline' },
  HYGIENE: { label: 'Personal care', icon: 'water-outline' },
  APPOINTMENT: { label: 'Appointment', icon: 'calendar-outline' },
  ACTIVITY: { label: 'Activity', icon: 'game-controller-outline' },
  CUSTOM: { label: 'Custom', icon: 'pricetag-outline' },
};

export const CurrentRoutineCard: React.FC<CurrentRoutineCardProps> = ({
  occurrence, onComplete, onViewInstructions, isSubmitting = false,
  loading = false, error, onRetry,
}) => {
  const { mode, colors } = useTheme();
  const { t } = useAppTranslation(['routines', 'patient', 'common']);
  const dark = mode === 'dark';
  const accent = dark ? '#6EE7B7' : '#0E7A67';
  const mint = dark ? '#203E32' : '#E4F3EC';
  const soft = dark ? '#16201E' : '#F5F8F6';
  const parsed = occurrence ? parseRoutineContent(occurrence) : null;
  const steps = parsed?.steps ?? [];
  const photo = occurrence?.photo_url || steps.find(s => s.photoUri)?.photoUri;
  const hasInstructions = steps.length > 0 || !!parsed?.notes || !!photo;
  const baseVisual = categories[occurrence?.category ?? ''] ?? { label: 'Routine', icon: 'calendar-outline' as IconName };
  const categoryKeyMap: Record<string, string> = {
    MEDICATION: 'MEDICATION',
    MEAL: 'MEALS',
    EXERCISE: 'EXERCISE',
    HYGIENE: 'HYGIENE',
    APPOINTMENT: 'APPOINTMENTS',
    ACTIVITY: 'THERAPY',
    CUSTOM: 'GENERAL',
  };
  const localizedCatLabel =
    occurrence?.category === 'CUSTOM' && occurrence?.category_label?.trim()
      ? occurrence.category_label.trim()
      : t(`routines:categories.${categoryKeyMap[occurrence?.category ?? ''] ?? 'GENERAL'}`);
  const visual = { ...baseVisual, label: localizedCatLabel };
  const isOverdue = occurrence?.status === 'OVERDUE';
  const isOverdueMedication = isOverdue && occurrence?.category === 'MEDICATION';
  const eligible =
    occurrence?.status === 'SCHEDULED' ||
    occurrence?.status === 'ONGOING' ||
    (isOverdue && !isOverdueMedication);
  const completed = occurrence?.status === 'COMPLETED';
  const statusLabel = isOverdue
    ? t('routines:statuses.OVERDUE')
    : occurrence?.status === 'CANCELLED'
      ? t('routines:statuses.SKIPPED')
      : completed
        ? (occurrence?.is_late_completion ? t('routines:statuses.COMPLETED_LATE') : t('routines:statuses.COMPLETED'))
        : occurrence?.status === 'ONGOING'
          ? t('routines:statuses.DUE')
          : t('routines:statuses.UPCOMING');
  const statusColor = isOverdue ? (dark ? '#FCD34D' : '#92400E') : occurrence?.status === 'CANCELLED' ? colors.textSecondary : accent;
  return (
    <View className="rounded-[24px] border p-4" style={{ backgroundColor: colors.surface, borderColor: colors.borderSubtle }}>
      {!occurrence ? (
        <View className="items-center py-5 gap-3">
          <View className="h-14 w-14 rounded-2xl items-center justify-center" style={{ backgroundColor: mint }}>
            {loading ? <ActivityIndicator color={accent} /> : <Feather name={error ? 'alert-circle' : 'calendar'} color={accent} size={26} />}
          </View>
          <Text className="font-inter-semibold text-lg text-center" style={[{ color: colors.textPrimary }, getIndicSafeTextStyle(18, { latinRatio: 1.4 })]}>
            {loading ? t('common:loading') : error ? t('patient:home.loadRoutinesError') : t('patient:home.noRoutineNow')}
          </Text>
          {!loading && <Text className="font-inter-regular text-sm text-center" style={[{ color: colors.textSecondary }, getIndicSafeTextStyle(14, { latinRatio: 1.48 })]}>
            {error ? t('common:actions.tryAgain') : t('patient:home.enjoyCalm')}
          </Text>}
          {!loading && error && onRetry && <Pressable accessibilityRole="button" onPress={onRetry} className="min-h-[48px] rounded-xl px-6 justify-center" style={{backgroundColor: mint, opacity: 1}}>
            <Text className="font-inter-semibold text-base" style={[{color: accent}, getIndicSafeTextStyle(16)]}>{t('common:actions.tryAgain')}</Text>
          </Pressable>}
        </View>
      ) : (
        <>
          <View className="flex-row items-start gap-3">
            <View className="h-14 w-14 rounded-2xl items-center justify-center" style={{ backgroundColor: mint }}>
              <Ionicons name={visual.icon} size={29} color={accent} />
            </View>
            <View className="flex-1">
              <Text className="font-inter-medium text-[13px]" style={[{ color: accent }, getIndicSafeTextStyle(13)]}>
                {visual.label}{occurrence.is_optional ? ` · ${t('routines:frequencies.CUSTOM')}` : ''}
              </Text>
              <Text className="font-inter-semibold text-[22px] mt-1" style={[{ color: colors.textPrimary }, getIndicSafeTextStyle(22, { latinRatio: 1.35 })]}>{occurrence.title}</Text>
              <View className="flex-row flex-wrap items-center gap-2 mt-2">
                <Feather name="clock" size={15} color={colors.textSecondary} />
                <Text className="font-inter-medium text-sm" style={[{ color: colors.textSecondary }, getIndicSafeTextStyle(14)]}>{formatTimeDisplay(occurrence.scheduled_time)}</Text>
                <Text className="font-inter-medium text-[12px]" style={[{ color: statusColor }, getIndicSafeTextStyle(12)]}>{statusLabel}</Text>
              </View>
            </View>
          </View>
          {!!photo && <View className="mt-4 rounded-xl overflow-hidden" style={{ backgroundColor: soft }}>
            <AuthorizedRoutineImage uri={photo} className="w-full" style={{ aspectRatio: 2 }} resizeMode="contain" accessibilityLabel={occurrence.title} />
          </View>}
          {hasInstructions && <Pressable onPress={() => onViewInstructions(occurrence)} accessibilityRole="button" accessibilityLabel={t('patient:home.viewInstructions')} className="mt-4 min-h-[56px] rounded-xl flex-row items-center gap-3 p-3" style={{ backgroundColor: soft, opacity: 1 }}>
            <Feather name="book-open" size={23} color={accent} />
            <View className="flex-1">
              <Text className="font-inter-medium text-base" style={[{ color: colors.textPrimary }, getIndicSafeTextStyle(16)]}>{t('patient:home.viewInstructions')}</Text>
              {steps.length > 0 && <Text className="font-inter-regular text-[13px] mt-1" style={[{ color: colors.textSecondary }, getIndicSafeTextStyle(13)]}>{steps.length}</Text>}
            </View>
            <Feather name="chevron-right" size={20} color={colors.textSecondary} />
          </Pressable>}
          {isOverdueMedication && <View className="mt-4 rounded-xl p-3 flex-row items-center gap-2" style={{ backgroundColor: dark ? '#382D1C' : '#FFFBEB' }}>
            <Feather name="alert-circle" size={18} color={dark ? '#FCD34D' : '#B45309'} />
            <Text className="flex-1 font-inter-medium text-sm" style={[{ color: dark ? '#FCD34D' : '#92400E' }, getIndicSafeTextStyle(14, { latinRatio: 1.5 })]}>{t('routines:patientCard.medicationOverdueNotice')}</Text>
          </View>}
          {eligible && <Pressable onPress={() => { if (!isSubmitting) void onComplete(occurrence.id); }} disabled={isSubmitting} accessibilityRole="button" accessibilityLabel={t('patient:home.iveDoneThis')} accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }} className="mt-4 rounded-full flex-row items-center justify-center gap-3 px-4 py-4" style={{ minHeight: 58, width: '100%', backgroundColor: '#0E7A67', opacity: isSubmitting ? 0.65 : 1 }}>
            {isSubmitting ? <ActivityIndicator color="#FFFFFF" /> : <Feather name="check-circle" size={23} color="#FFFFFF" />}
            <Text className="font-inter-semibold text-[18px] text-white text-center shrink" style={getIndicSafeTextStyle(18, { latinRatio: 1.38 })}>{isSubmitting ? t('common:actions.saving') : isOverdue ? t('routines:patientCard.nonMedicationOverdueAction') : t('patient:home.iveDoneThis')}</Text>
          </Pressable>}
          {completed && <View className="mt-4">
            <View className="rounded-xl min-h-[52px] flex-row items-center justify-center gap-2 p-3" style={{backgroundColor: mint}}>
              <Feather name="check-circle" size={22} color={accent}/><Text className="font-inter-semibold text-base" style={[{color:accent}, getIndicSafeTextStyle(16)]}>{occurrence.is_late_completion ? t('routines:statuses.COMPLETED_LATE') : t('routines:statuses.COMPLETED')}</Text>
            </View>
          </View>}
        </>
      )}
    </View>
  );
};
