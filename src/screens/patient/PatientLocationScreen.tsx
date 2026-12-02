import React, { useCallback, useState } from 'react';
import { AppState, Linking, Platform, RefreshControl, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useAuth } from '../../hooks/useAuth';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import { updatePatientCapabilities } from '../../services/userService';
import {
  requestBackgroundLocationPermission,
  startBackgroundLocationUpdates,
  stopBackgroundLocationUpdates,
} from '../../services/backgroundLocationService';
import { setPersistedLocationSharingConsent } from '../../utils/geofenceUtils';
import type { PatientStackParams } from '../../types/navigation.types';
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
};

export const PatientLocationScreen: React.FC<Props> = ({ navigation }) => {
  const p = useSettingsPalette();
  const { user, refreshUser } = useAuth();
  const { locationSharingEnabled, hasActiveCareCircle } = usePatientCareMode();

  const [status, setStatus] = useState<DevicePermissions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);

  const check = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [services, fg, bg] = await Promise.all([
        Location.hasServicesEnabledAsync(),
        Location.getForegroundPermissionsAsync(),
        Platform.OS === 'web'
          ? Promise.resolve(null)
          : Location.getBackgroundPermissionsAsync().catch(() => null),
      ]);
      setStatus({
        services,
        foreground: fg.granted,
        background: bg?.granted ?? null,
        canAskAgain: fg.canAskAgain,
      });
    } catch {
      setStatus(null);
      setError('Could not check your device location settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void check();
      void refreshUser();
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') {
          void check();
        }
      });
      return () => sub.remove();
    }, [check, refreshUser]),
  );

  const request = async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      await Location.requestForegroundPermissionsAsync();
      await check();
    } catch {
      setError('Location permission could not be requested.');
    } finally {
      setRequesting(false);
    }
  };

  const openSettings = () => {
    void Linking.openSettings().catch(() =>
      setError('Open your device settings to change location permissions.'),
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
        const granted = await requestBackgroundLocationPermission().catch(() => false);
        if (granted) await startBackgroundLocationUpdates().catch(() => undefined);
      } else {
        await stopBackgroundLocationUpdates().catch(() => undefined);
      }
      await refreshUser();
    } catch (e: any) {
      setConsentError(
        e?.response?.data?.error?.message ||
          'Could not update your location sharing preference. Please try again.',
      );
    } finally {
      setSavingConsent(false);
    }
  };

  return (
    <SettingsPage
      title="Location & privacy"
      subtitle="Control your device permissions and sharing consent separately."
      patientId={user?.id || null}
      onBack={() => navigation.goBack()}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => {
            void check();
            void refreshUser();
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
        <SettingsHeading>Device permissions</SettingsHeading>
        {loading ? (
          <SettingsText muted>Checking…</SettingsText>
        ) : status ? (
          <>
            <SettingsText>Location services: {status.services ? 'On' : 'Off'}</SettingsText>
            <SettingsDivider />
            <SettingsText>
              While using the app: {status.foreground ? 'Allowed' : 'Not allowed'}
            </SettingsText>
            <SettingsDivider />
            <SettingsText>
              Background location:{' '}
              {status.background === null
                ? 'Not available to check'
                : status.background
                  ? 'Allowed'
                  : 'Not allowed'}
            </SettingsText>
          </>
        ) : (
          <SettingsText muted>Location status unavailable.</SettingsText>
        )}
        {status && !status.foreground && status.canAskAgain && (
          <SettingsButton
            icon="location-outline"
            label="Allow location access"
            busy={requesting}
            onPress={() => void request()}
          />
        )}
        <SettingsButton
          secondary
          icon="settings-outline"
          label="Open device settings"
          onPress={openSettings}
        />
        {error && <SettingsNotice error message={error} />}
      </SettingsCard>

      <SettingsCard>
        <SettingsHeading>Location sharing consent</SettingsHeading>
        <SettingsText muted>
          Device permissions and sharing with your care circle are separate. Your location is only
          shared when this consent is turned on and you belong to an authorized Care Circle.
        </SettingsText>
        {locationSharingEnabled === null ? (
          <SettingsText muted>Loading sharing preference…</SettingsText>
        ) : (
          <View className="gap-2">
            <SettingsChoice
              label="Allow care circle location sharing"
              detail={
                hasActiveCareCircle
                  ? 'Authorized members and assigned caregivers can view safety location updates.'
                  : 'Will apply only when you join a Care Circle.'
              }
              selected={locationSharingEnabled === true}
              disabled={savingConsent}
              onPress={() => void setSharingConsent(true)}
            />
            <SettingsChoice
              label="Pause location sharing"
              detail="Stops sending background location updates to the server."
              selected={locationSharingEnabled === false}
              disabled={savingConsent}
              onPress={() => void setSharingConsent(false)}
            />
          </View>
        )}
        {consentError && <SettingsNotice error message={consentError} />}
        <SettingsButton
          secondary
          label="View Care Circle"
          onPress={() => navigation.navigate('PatientConnectFamilyScreen')}
        />
      </SettingsCard>
    </SettingsPage>
  );
};
