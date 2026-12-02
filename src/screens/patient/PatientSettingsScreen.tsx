import React, { useCallback, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import { useAuth } from '../../hooks/useAuth';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import apiClient from '../../services/apiClient';
import { getLanguageDisplayName } from '../../constants/languages';
import type { PatientStackParams } from '../../types/navigation.types';
import {
  SettingsPage,
  SettingsCard,
  SettingsHeading,
  SettingsText,
  SettingsRow,
  SettingsDivider,
  SettingsAvatar,
  SettingsButton,
  SettingsNotice,
  useSettingsPalette,
} from '../../components/patient/settings/PatientSettingsUI';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientSettingsScreen'>;

export const PatientSettingsScreen: React.FC<Props> = ({ navigation }) => {
  const p = useSettingsPalette();
  const { user, logout, refreshUser } = useAuth();
  const {
    careMode,
    canManageOwnRoutines,
    canFindCaregivers,
    locationSharingEnabled,
    hasActiveCareCircle,
  } = usePatientCareMode();

  const [locationPerm, setLocationPerm] = useState<string>('Checking permission…');
  const [confirm, setConfirm] = useState<'logout' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patientId = user?.id || null;
  const name = user?.name || 'Your profile';
  const photo = (user as any)?.profile_photo_url || (user as any)?.photo_url || null;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void refreshUser();
      setLocationPerm('Checking permission…');
      Location.getForegroundPermissionsAsync()
        .then((r) => {
          if (active) {
            setLocationPerm(r.granted ? 'Device permission granted' : 'Permission not granted');
          }
        })
        .catch(() => {
          if (active) setLocationPerm('Unable to check permission');
        });
      return () => {
        active = false;
      };
    }, [refreshUser]),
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
      setError(
        e?.response?.data?.error?.message ||
          'Could not complete this request. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const modeLabel =
    careMode === 'SELF'
      ? 'Self-managed'
      : careMode === 'ASSISTED'
        ? hasActiveCareCircle
          ? 'Care Circle support'
          : 'Assisted care'
        : 'Care settings unavailable';

  const modeDetail =
    careMode === null
      ? 'Your current care capabilities could not be determined.'
      : canManageOwnRoutines && canFindCaregivers
        ? 'You manage your own routines and caregiver search.'
        : canManageOwnRoutines && !canFindCaregivers
          ? 'You manage your own routines. Caregiver discovery is handled by your care circle.'
          : !canManageOwnRoutines && canFindCaregivers
            ? 'Your care circle manages your routines. You can find caregivers and view/complete your daily routines.'
            : 'Your care network manages routines and caregivers. You can still view and complete routines.';

  const locationSubtitle =
    locationSharingEnabled === false
      ? `Sharing paused · ${locationPerm}`
      : locationSharingEnabled === true
        ? `Sharing allowed · ${locationPerm}`
        : locationPerm;

  return (
    <>
      <SettingsPage title="Settings" patientId={patientId} onBack={() => navigation.goBack()}>
        <SettingsCard>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('PatientPersonalDetailsScreen')}
            className="flex-row items-center gap-3 min-h-[64px]"
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <SettingsAvatar name={name} uri={photo} size={64} />
            <View className="flex-1 gap-1">
              <SettingsHeading>{name}</SettingsHeading>
              <SettingsText muted>Personal details</SettingsText>
            </View>
            <Text className="font-inter-medium text-[14px]" style={{ color: p.accent }}>
              View
            </Text>
          </Pressable>
        </SettingsCard>

        <SettingsHeading>My care</SettingsHeading>
        <SettingsCard>
          <SettingsText>Care management</SettingsText>
          <View className="rounded-[12px] p-3 gap-1" style={{ backgroundColor: p.tint }}>
            <Text className="font-inter-semibold text-[16px]" style={{ color: p.accent }}>
              {modeLabel}
            </Text>
            <SettingsText muted>{modeDetail}</SettingsText>
          </View>
          <SettingsRow
            title="Care Circle"
            subtitle="Connect with family or manage your choices"
            icon="people-outline"
            onPress={() => navigation.navigate('PatientConnectFamilyScreen')}
          />
          <SettingsDivider />
          <SettingsRow
            title="My care team"
            icon="heart-outline"
            onPress={() => navigation.navigate('PatientTabs', { screen: 'CareTab' })}
          />
        </SettingsCard>

        <SettingsHeading>Preferences</SettingsHeading>
        <SettingsCard>
          <SettingsRow
            title="Language"
            subtitle={getLanguageDisplayName(user?.preferred_language || (user as any)?.language)}
            icon="globe-outline"
            onPress={() => navigation.navigate('PatientLanguageScreen')}
          />
          <SettingsDivider />
          <SettingsRow
            title="Notifications"
            subtitle="Manage alert preferences"
            icon="notifications-outline"
            onPress={() => navigation.navigate('NotificationSettingsScreen')}
          />
          <SettingsDivider />
          <SettingsRow
            title="Location & privacy"
            subtitle={locationSubtitle}
            icon="location-outline"
            onPress={() => navigation.navigate('PatientLocationScreen')}
          />
        </SettingsCard>

        <SettingsHeading>Account</SettingsHeading>
        <SettingsCard>
          <SettingsRow
            title="Sign out"
            icon="log-out-outline"
            onPress={() => {
              setError(null);
              setConfirm('logout');
            }}
          />
          <SettingsDivider />
          <SettingsRow
            title="Delete account"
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
                {confirm === 'delete' ? 'Delete your account?' : 'Sign out?'}
              </SettingsHeading>
              <SettingsText muted>
                {confirm === 'delete'
                  ? 'Your account access will be removed. This cannot be undone. Existing care records may be retained according to the account deletion policy.'
                  : 'You can sign in again with your phone number.'}
              </SettingsText>
              {error && <SettingsNotice error message={error} />}
              <SettingsButton
                label={confirm === 'delete' ? 'Delete account' : 'Sign out'}
                danger={confirm === 'delete'}
                onPress={() => void execute()}
                busy={busy}
              />
              <SettingsButton
                secondary
                label="Cancel"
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
