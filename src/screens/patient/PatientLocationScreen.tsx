import React, { useCallback, useRef, useState } from 'react';
import { AppState, Linking, RefreshControl, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../hooks/useAuth';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import { updatePatientCapabilities } from '../../services/userService';
import {
  getLocationAvailabilityStatus,
  reconcilePatientLocationTracking,
  requestAuthoritativeLocationPermissions,
  type LocationAvailabilityStatus,
} from '../../utils/locationTask';
import { setPersistedLocationSharingConsent } from '../../utils/geofenceUtils';
import type { PatientStackParams } from '../../types/navigation.types';
import { useAppTranslation } from '../../i18n';
import { translateApiError } from '../../i18n/errorMap';
import {
  SettingsPage,
  SettingsCard,
  SettingsHeading,
  SettingsText,
  SettingsChoice,
  SettingsButton,
  SettingsNotice,
  SettingsDivider,
  useSettingsPalette,
} from '../../components/patient/settings/PatientSettingsUI';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientLocationScreen'>;
type DevicePermissions = {
  services: boolean;
  foreground: boolean;
  background: boolean | null;
  canAskAgain: boolean;
  canAskBackgroundAgain: boolean | null;
};

export const PatientLocationScreen: React.FC<Props> = ({ navigation }) => {
  const p = useSettingsPalette();
  const { t } = useAppTranslation(['patient', 'safety', 'careCircle', 'common', 'errors']);
  const { user, refreshUser } = useAuth();
  const { locationSharingEnabled, hasActiveCareCircle } = usePatientCareMode();

  const [status, setStatus] = useState<DevicePermissions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);
  const sharingRef = useRef(locationSharingEnabled);
  sharingRef.current = locationSharingEnabled;

  const toDevicePermissions = (avail: LocationAvailabilityStatus): DevicePermissions => ({
    services: avail.servicesEnabled,
    foreground: avail.foregroundGranted,
    background: avail.backgroundGranted,
    canAskAgain: avail.canAskForegroundAgain,
    canAskBackgroundAgain: avail.canAskBackgroundAgain,
  });

  const check = useCallback(async (reconcileAfterReturn = false) => {
    setLoading(true);
    setError(null);
    try {
      const avail = await getLocationAvailabilityStatus(sharingRef.current);
      setStatus(toDevicePermissions(avail));
      if (reconcileAfterReturn && user?.id && sharingRef.current === true) {
        await reconcilePatientLocationTracking({
          patientId: user.id,
          sharingEnabled: true,
          requestPermissions: false,
          sendImmediate: true,
        }).catch(() => undefined);
      }
    } catch {
      setStatus(null);
      setError(t('errors:GENERIC'));
    } finally {
      setLoading(false);
    }
  }, [user?.id, t]);

  useFocusEffect(
    useCallback(() => {
      void check(false);
      void refreshUser();
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') {
          void check(true);
          void refreshUser(true);
        }
      });
      return () => sub.remove();
    }, [check, refreshUser]),
  );

  const request = async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      const perms = await requestAuthoritativeLocationPermissions();
      await check(perms.foregroundGranted);
    } catch {
      setError(t('safety:permissions.foregroundTitle'));
    } finally {
      setRequesting(false);
    }
  };

  const openSettings = () => {
    void Linking.openSettings().catch(() =>
      setError(t('common:actions.openSettings')),
    );
  };

  const setSharingConsent = async (enabled: boolean) => {
    if (savingConsent || locationSharingEnabled === enabled) return;
    setSavingConsent(true);
    setConsentError(null);
    try {
      await updatePatientCapabilities({ location_sharing_enabled: enabled });
      await setPersistedLocationSharingConsent(enabled, user?.id);
      if (enabled) {
        await reconcilePatientLocationTracking({
          patientId: user?.id ?? null,
          sharingEnabled: true,
          requestPermissions: true,
          sendImmediate: true,
        });
        await check(false);
      } else {
        await reconcilePatientLocationTracking({
          patientId: user?.id ?? null,
          sharingEnabled: false,
        });
      }
      // Bypass SESSION_COALESCE_MS so authoritative careContext reflects the explicit toggle immediately
      await refreshUser(true);
    } catch (e: any) {
      setConsentError(translateApiError(e, t));
    } finally {
      setSavingConsent(false);
    }
  };

  return (
    <SettingsPage
      title={t('patient:settings.locationSharing')}
      subtitle={t('patient:settings.privacyNote')}
      patientId={user?.id || null}
      onBack={() => navigation.goBack()}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => {
            void check(true);
            void refreshUser(true);
          }}
          tintColor={p.accent}
          colors={[p.accent]}
        />
      }
    >
      <SettingsCard>
        <View
          className="h-[56px] w-[56px] items-center justify-center rounded-[16px]"
          style={{ backgroundColor: p.tint }}
        >
          <Ionicons name="location-outline" size={29} color={p.accent} />
        </View>
        <SettingsHeading>{t('safety:permissions.foregroundTitle')}</SettingsHeading>
        {loading ? (
          <SettingsText muted>{t('common:loading')}</SettingsText>
        ) : status ? (
          <>
            <SettingsText>GPS: {status.services ? t('common:actions.enable') : t('safety:locationConsent.disabledLabel')}</SettingsText>
            <SettingsDivider />
            <SettingsText>
              {t('safety:permissions.foregroundTitle')}: {status.foreground ? t('common:actions.done') : t('safety:permissions.foregroundTitle')}
            </SettingsText>
            <SettingsDivider />
            <SettingsText>
              {t('safety:permissions.backgroundTitle')}:{' '}
              {status.background === null
                ? t('common:account.timeUnavailable')
                : status.background
                  ? t('common:actions.done')
                  : t('safety:permissions.backgroundTitle')}
            </SettingsText>
          </>
        ) : (
          <SettingsText muted>{t('safety:liveMap.noReliableLocation')}</SettingsText>
        )}
        {status && !status.services && (
          <SettingsNotice
            message={t('safety:permissions.foregroundBody')}
          />
        )}
        {status && !status.foreground && status.canAskAgain && (
          <SettingsButton
            icon="location-outline"
            label={t('common:actions.enable')}
            busy={requesting}
            onPress={() => void request()}
          />
        )}
        {status && status.foreground && status.background === false && (
          <>
            <SettingsNotice
              message={t('safety:permissions.backgroundBody')}
            />
            {status.canAskBackgroundAgain !== false && (
              <SettingsButton
                icon="navigate-outline"
                label={t('common:actions.enable')}
                busy={requesting}
                onPress={() => void request()}
              />
            )}
          </>
        )}
        <SettingsButton
          secondary
          icon="settings-outline"
          label={t('common:actions.openSettings')}
          onPress={openSettings}
        />
        {error && <SettingsNotice error message={error} />}
      </SettingsCard>

      <SettingsCard>
        <SettingsHeading>{t('safety:locationConsent.title')}</SettingsHeading>
        <SettingsText muted>
          {t('safety:locationConsent.description')}
        </SettingsText>
        {locationSharingEnabled === null ? (
          <SettingsText muted>{t('common:loading')}</SettingsText>
        ) : (
          <View className="gap-2">
            <SettingsChoice
              label={t('safety:locationConsent.enableAction')}
              detail={t('safety:locationConsent.enabledLabel')}
              selected={locationSharingEnabled === true}
              disabled={savingConsent}
              onPress={() => void setSharingConsent(true)}
            />
            <SettingsChoice
              label={t('safety:locationConsent.disableAction')}
              detail={t('safety:locationConsent.revokeNotice')}
              selected={locationSharingEnabled === false}
              disabled={savingConsent}
              onPress={() => void setSharingConsent(false)}
            />
          </View>
        )}
        {consentError && <SettingsNotice error message={consentError} />}
        <SettingsButton
          secondary
          label={t('careCircle:manage.title')}
          onPress={() => navigation.navigate('PatientConnectFamilyScreen')}
        />
      </SettingsCard>
    </SettingsPage>
  );
};
