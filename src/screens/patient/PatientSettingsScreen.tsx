import {AccountPhoto,AppearanceControl} from '../../components/ui/AccountControls';
import {useRolePalette} from '../../theme/rolePalette';
import React, { useCallback, useState } from 'react';
import { Modal, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import { useAuth } from '../../hooks/useAuth';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import apiClient from '../../services/apiClient';
import { useAppTranslation } from '../../i18n';
import { getAppLocaleOption } from '../../i18n/config';
import { translateApiError } from '../../i18n/errorMap';
import type { PatientStackParams } from '../../types/navigation.types';
import {
  SettingsPage,
  SettingsCard,
  SettingsHeading,
  SettingsText,
  SettingsRow,
  SettingsDivider,
  SettingsButton,
  SettingsNotice,
  useSettingsPalette,
} from '../../components/patient/settings/PatientSettingsUI';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientSettingsScreen'>;

export const PatientSettingsScreen: React.FC<Props> = ({ navigation }) => {
  const p = useSettingsPalette();
  const rolePalette = useRolePalette('PATIENT');
  const { user, logout, refreshUser, appLocale } = useAuth();
  const { t } = useAppTranslation(['patient', 'common', 'careCircle', 'safety', 'notifications', 'errors']);
  const {
    careMode,
    canManageOwnRoutines,
    canFindCaregivers,
    locationSharingEnabled,
    hasActiveCareCircle,
  } = usePatientCareMode();

  const [locationPerm, setLocationPerm] = useState<string>(() => t('common:loading'));
  const [confirm, setConfirm] = useState<'logout' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patientId = user?.id || null;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void refreshUser();
      setLocationPerm(t('common:loading'));
      Location.getForegroundPermissionsAsync()
        .then((r) => {
          if (active) {
            setLocationPerm(
              r.granted
                ? t('caregiver:dashboard.pushGranted', { defaultValue: 'Granted' })
                : t('safety:permissions.foregroundTitle'),
            );
          }
        })
        .catch(() => {
          if (active) setLocationPerm(t('errors:GENERIC'));
        });
      return () => {
        active = false;
      };
    }, [refreshUser, t]),
  );

  const execute = async () => {
    if (busy || !confirm) return;
    setBusy(true);
    setError(null);
    try {
      if (confirm === 'delete') {
        await apiClient.delete('/users/me');
      }
      await logout();
      setConfirm(null);
    } catch (e: any) {
      setError(translateApiError(e, t));
    } finally {
      setBusy(false);
    }
  };

  const modeLabel =
    careMode === 'SELF'
      ? t('careCircle:permissions.items.selfManagedMode')
      : careMode === 'ASSISTED'
        ? hasActiveCareCircle
          ? t('careCircle:manage.title')
          : t('careCircle:permissions.items.assistedMode')
        : t('patient:settings.careCircle');

  const modeDetail =
    careMode === null
      ? t('errors:GENERIC')
      : canManageOwnRoutines && canFindCaregivers
        ? t('careCircle:permissions.items.selfManagedMode')
        : t('careCircle:permissions.items.assistedMode');

  const locationSubtitle =
    locationSharingEnabled === false
      ? `${t('safety:locationConsent.disabledLabel')} · ${locationPerm}`
      : locationSharingEnabled === true
        ? `${t('safety:locationConsent.enabledLabel')} · ${locationPerm}`
        : locationPerm;

  const activeLocaleOption = getAppLocaleOption(appLocale);

  return (
    <>
      <SettingsPage title={t('patient:settings.title')} subtitle={t('patient:settings.subtitle')} patientId={patientId} onBack={() => navigation.goBack()}>
        <AccountPhoto p={rolePalette}/>
        <SettingsCard>
          <SettingsRow title={t('patient:settings.personalDetails')} subtitle={t('patient:settings.personalDetailsDesc')} icon="person-outline" onPress={()=>navigation.navigate('PatientPersonalDetailsScreen')}/>
          <SettingsDivider/>
          <SettingsRow title={t('common:actions.signOut')} icon="log-out-outline" onPress={()=>{setError(null);setConfirm('logout');}}/>
        </SettingsCard>
        <AppearanceControl p={rolePalette}/>

        <SettingsHeading>{t('patient:care.title')}</SettingsHeading>
        <SettingsCard>
          <SettingsText>{t('patient:settings.careCircleDesc')}</SettingsText>
          <View className="rounded-[12px] p-3 gap-1" style={{ backgroundColor: p.tint }}>
            <Text className="font-inter-semibold text-[16px]" style={{ color: p.accent }}>
              {modeLabel}
            </Text>
            <SettingsText muted>{modeDetail}</SettingsText>
          </View>
          <SettingsRow
            title={t('patient:settings.careCircle')}
            subtitle={t('patient:settings.careCircleDesc')}
            icon="people-outline"
            onPress={() => navigation.navigate('PatientConnectFamilyScreen')}
          />
          <SettingsDivider />
          <SettingsRow
            title={t('patient:people.careTeam')}
            icon="heart-outline"
            onPress={() => navigation.navigate('PatientTabs', { screen: 'CareTab' })}
          />
        </SettingsCard>

        <SettingsHeading>{t('patient:settings.title')}</SettingsHeading>
        <SettingsCard>
          <SettingsRow
            title={t('patient:settings.appLanguage')}
            subtitle={`${activeLocaleOption.nativeLabel} (${activeLocaleOption.englishLabel})`}
            icon="globe-outline"
            onPress={() => navigation.navigate('PatientLanguageScreen')}
          />
          <SettingsDivider />
          <SettingsRow
            title={t('patient:settings.notifications')}
            subtitle={t('notifications:settings.title')}
            icon="notifications-outline"
            onPress={() => navigation.navigate('NotificationSettingsScreen')}
          />
          <SettingsDivider />
          <SettingsRow
            title={t('patient:settings.locationSharing')}
            subtitle={locationSubtitle}
            icon="location-outline"
            onPress={() => navigation.navigate('PatientLocationScreen')}
          />
        </SettingsCard>

        <SettingsHeading>{t('common:account.deleteAccountTitle')}</SettingsHeading>
        <SettingsCard>
          <SettingsRow
            title={t('common:account.deleteAccountTitle')}
            danger
            icon="trash-outline"
            onPress={() => {
              setError(null);
              setConfirm('delete');
            }}
          />
        </SettingsCard>
      </SettingsPage>

      <Modal
        transparent
        visible={confirm !== null}
        animationType="fade"
        onRequestClose={() => {
          if (!busy) setConfirm(null);
        }}
      >
        <View
          className="flex-1 items-center justify-center px-5"
          style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
        >
          <View accessibilityViewIsModal className="w-full max-w-[420px]">
            <SettingsCard>
              <SettingsHeading>
                {confirm === 'delete' ? t('common:account.deleteAccountTitle') : t('common:account.signOutConfirmTitle')}
              </SettingsHeading>
              <SettingsText muted>
                {confirm === 'delete'
                  ? t('common:dates.discardMsg')
                  : t('common:account.signOutConfirmMsg')}
              </SettingsText>
              {error && <SettingsNotice error message={error} />}
              <SettingsButton
                label={confirm === 'delete' ? t('common:account.deleteAccountTitle') : t('common:actions.signOut')}
                danger={confirm === 'delete'}
                onPress={() => void execute()}
                busy={busy}
              />
              <SettingsButton
                secondary
                label={t('common:actions.cancel')}
                disabled={busy}
                onPress={() => setConfirm(null)}
              />
            </SettingsCard>
          </View>
        </View>
      </Modal>
    </>
  );
};
