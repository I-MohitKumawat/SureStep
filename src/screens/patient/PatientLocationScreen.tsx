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
      setError('Could not check your device location settings.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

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
        {status && !status.services && (
          <SettingsNotice
            message="Device location services are turned off. Turn on Location in device settings if you want to share your location."
          />
        )}
        {status && !status.foreground && status.canAskAgain && (
          <SettingsButton
            icon="location-outline"
            label="Allow location access"
            busy={requesting}
            onPress={() => void request()}
          />
        )}
        {status && status.foreground && status.background === false && (
          <>
            <SettingsNotice
              message="Background location is not allowed. Choose Always / Allow all the time so safety updates work when the app is closed."
            />
            {status.canAskBackgroundAgain !== false && (
              <SettingsButton
                icon="navigate-outline"
                label="Allow background location"
                busy={requesting}
                onPress={() => void request()}
              />
            )}
          </>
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
