/**
 * SureStep — src/screens/patient/PatientSelfRoutineEditorScreen.tsx
 *
 * Thin role wrapper for self-managed Patients creating/editing their own
 * routines using the universal routine module.
 */
import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Feather } from '@expo/vector-icons';
import { RoutineEditorForm } from '../../components/routines/RoutineEditorForm';
import { useAuth } from '../../context/AuthContext';
import { useRoutineEditor } from '../../hooks/useRoutineEditor';
import { useRoutinePermissions } from '../../hooks/useRoutinePermissions';
import { useTheme } from '../../theme/ThemeContext';
import type { PatientStackParams } from '../../types/navigation.types';
import { useAppTranslation } from '../../i18n';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientSelfRoutineEditorScreen'>;

export const PatientSelfRoutineEditorScreen: React.FC<Props> = ({ route, navigation }) => {
  const { user } = useAuth();
  const theme = useTheme();
  const { t } = useAppTranslation(['routines', 'common']);

  const patientId = route.params?.patientId || user?.id || '';
  const patientName = route.params?.patientName || user?.name || '';
  const mode = route.params?.mode || 'create';
  const routine = route.params?.routine;

  const perms = useRoutinePermissions(patientId);
  const canAccess = mode === 'edit' ? perms.canEditRoutine : perms.canCreateRoutine;

  const editor = useRoutineEditor({
    patientId,
    role: 'patient',
    mode,
    routine,
    canCreate: perms.canCreateRoutine,
    canEdit: perms.canEditRoutine,
    canDelete: perms.canDeleteRoutine,
    onSuccess: () => navigation.goBack(),
  });

  return (
    <SafeAreaView
      className="flex-1"
      style={{ backgroundColor: theme.colors.background }}
      edges={['top', 'left', 'right']}
    >
      <View
        className="flex-row items-center justify-between px-4 py-3 border-b"
        style={{
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.borderSubtle,
        }}
      >
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          accessibilityLabel={t('common:actions.back')}
          className="p-2 rounded-xl"
        >
          <Feather name="arrow-left" size={20} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text
          className="text-base font-bold"
          style={{ color: theme.colors.textPrimary }}
        >
          {mode === 'edit' ? t('routines:manage.editTitle') : t('routines:manage.createTitle')}
        </Text>
        <View className="w-9" />
      </View>

      {perms.permissionsLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#0E7A67" />
        </View>
      ) : !canAccess ? (
        <View className="flex-1 items-center justify-center px-6">
          <Feather name="lock" size={32} color={theme.colors.textSecondary} />
          <Text
            className="text-base font-bold text-center mt-3"
            style={{ color: theme.colors.textPrimary }}
          >
            {t('routines:editor.patientEditingUnavailableTitle')}
          </Text>
          <Text
            className="text-xs text-center mt-1.5"
            style={{ color: theme.colors.textSecondary }}
          >
            {t('routines:editor.patientManagedByCircleBody')}
          </Text>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            className="mt-5 px-5 py-2.5 rounded-xl"
            style={{ backgroundColor: '#0E7A67' }}
          >
            <Text className="text-xs font-bold text-white">{t('common:actions.goBack')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <RoutineEditorForm
          editor={editor}
          mode={mode}
          canSubmit={canAccess}
          canDelete={perms.canDeleteRoutine}
          patientName={patientName || undefined}
          submitLabel={mode === 'edit' ? t('routines:editor.saveRoutine') : t('routines:editor.createRoutine')}
        />
      )}
    </SafeAreaView>
  );
};

export default PatientSelfRoutineEditorScreen;
