import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../../hooks/useAuth';
import { useCaregiver } from '../../hooks/useCaregiver';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import { fetchMyFamily, type FamilyMemberItem } from '../../services/relationshipService';
import type { PatientStackParams } from '../../types/navigation.types';
import {
  SettingsPage,
  SettingsCard,
  SettingsHeading,
  SettingsText,
  SettingsAvatar,
  SettingsButton,
  SettingsRow,
  SettingsDivider,
  SettingsNotice,
  useSettingsPalette,
} from '../../components/patient/settings/PatientSettingsUI';

type Nav = NativeStackNavigationProp<PatientStackParams>;

export const PatientCareScreen: React.FC = () => {
  const p = useSettingsPalette();
  const navigation = useNavigation<Nav>();
  const { user, refreshUser } = useAuth();
  const { careMode, canFindCaregivers, canManageOwnRoutines } = usePatientCareMode();
  const { caregivers, loading, reloadCaregivers } = useCaregiver();

  const [family, setFamily] = useState<FamilyMemberItem[]>([]);
  const [familyLoading, setFamilyLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const token = ++seq.current;
    setFamilyLoading(true);
    setError(null);
    try {
      const [list] = await Promise.all([
        fetchMyFamily({ throwOnError: true }),
        reloadCaregivers(true),
        refreshUser(),
      ]);
      if (token === seq.current) setFamily(list);
    } catch {
      if (token === seq.current) setError('Could not refresh your care connections.');
    } finally {
      if (token === seq.current) setFamilyLoading(false);
    }
  }, [reloadCaregivers, refreshUser]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        seq.current++;
      };
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const active = caregivers.filter((c) =>
    ['ACTIVE', 'CONFIRMED', 'NOTICE_PERIOD'].includes((c.status || '').toUpperCase()),
  );

  const heroTitle =
    careMode === 'SELF'
      ? 'Manage your own care'
      : careMode === 'ASSISTED'
        ? 'Care with support'
        : 'Your care settings';

  const heroDescription =
    careMode === null
      ? 'Your care permissions are not available right now.'
      : canFindCaregivers
        ? canManageOwnRoutines
          ? 'You manage your own routines, can find caregivers, or connect with a care circle.'
          : 'Your care circle manages your routines, and you can find caregivers independently.'
        : 'View the people supporting you and continue your daily routines.';

  return (
    <SettingsPage
      title="My care"
      subtitle="Your care team and support options."
      patientId={user?.id || null}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          tintColor={p.accent}
          colors={[p.accent]}
        />
      }
    >
      <SettingsCard style={{ backgroundColor: p.tint, borderColor: p.tint }}>
        <SettingsHeading>{heroTitle}</SettingsHeading>
        <SettingsText muted>{heroDescription}</SettingsText>
        {canFindCaregivers && (
          <SettingsButton
            label="Find a caregiver"
            icon="search-outline"
            onPress={() =>
              navigation.navigate('CareDiscoveryScreen', {
                targetPatientId: user?.id,
                targetPatientName: user?.name,
              })
            }
          />
        )}
        <SettingsButton
          secondary
          label="View Care Circle"
          icon="people-outline"
          onPress={() => navigation.navigate('PatientConnectFamilyScreen')}
        />
      </SettingsCard>

      {error && <SettingsNotice error message={error} />}

      <SettingsHeading>Care team</SettingsHeading>
      <SettingsCard>
        {loading && active.length === 0 ? (
          <ActivityIndicator color={p.accent} />
        ) : active.length === 0 ? (
          <SettingsText muted>No active caregivers are currently listed.</SettingsText>
        ) : (
          active.map((c) => (
            <View className="flex-row items-center gap-3" key={c.id}>
              <SettingsAvatar name={c.name} uri={c.photoUrl || c.profile_photo_url} />
              <View className="flex-1 gap-1">
                <SettingsText>{c.name}</SettingsText>
                <SettingsText muted>{c.professional_role || c.specialty || 'Caregiver'}</SettingsText>
                {c.status === 'NOTICE_PERIOD' && (
                  <SettingsText muted>Departure notice active</SettingsText>
                )}
              </View>
            </View>
          ))
        )}
        <SettingsDivider />
        <SettingsRow
          title="My care team & history"
          icon="people-outline"
          onPress={() => navigation.navigate('PatientCareTeamScreen')}
        />
        <SettingsDivider />
        <SettingsRow
          title="Care requests"
          subtitle="Track your requests"
          icon="mail-outline"
          onPress={() =>
            navigation.navigate('CareRequestsListScreen', {
              initialTab: 'ALL',
              targetPatientId: user?.id,
              targetPatientName: user?.name,
            })
          }
        />
      </SettingsCard>

      <SettingsHeading>Family connections</SettingsHeading>
      <SettingsCard>
        {familyLoading && family.length === 0 ? (
          <ActivityIndicator color={p.accent} />
        ) : family.length === 0 ? (
          <SettingsText muted>
            {error ? 'Family connections unavailable.' : 'No family connections are currently listed.'}
          </SettingsText>
        ) : (
          family.map((f) => (
            <View key={f.id} className="flex-row items-center gap-3">
              <SettingsAvatar name={f.name} uri={f.photo_url} />
              <View className="flex-1">
                <SettingsText>{f.name}</SettingsText>
                <SettingsText muted>
                  {f.relationship_type?.replace(/_/g, ' ') || 'Family'}
                </SettingsText>
              </View>
            </View>
          ))
        )}
        <SettingsButton
          secondary
          label="My people"
          onPress={() => navigation.navigate('PatientTabs', { screen: 'FamilyTab' })}
        />
      </SettingsCard>

      <SettingsButton
        secondary
        icon="settings-outline"
        label="Settings"
        onPress={() => navigation.navigate('PatientSettingsScreen')}
      />
    </SettingsPage>
  );
};
