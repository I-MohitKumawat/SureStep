import {useRolePalette} from '../../theme/rolePalette';
import {RCard,RText,RIcon,RButton,RTile,RRow} from '../../components/ui/RoleUI';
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
  SettingsRow,
  SettingsDivider,
  SettingsNotice,
  useSettingsPalette,
} from '../../components/patient/settings/PatientSettingsUI';

type Nav = NativeStackNavigationProp<PatientStackParams>;

export const PatientCareScreen: React.FC = () => {
  const p = useSettingsPalette();
  const rp=useRolePalette('PATIENT');
  const navigation = useNavigation<Nav>();
  const { user, refreshUser } = useAuth();
  const { canFindCaregivers } = usePatientCareMode();
  const { caregivers, loading, reloadCaregivers } = useCaregiver();

  const [family, setFamily] = useState<FamilyMemberItem[]>([]);
  const [familyLoading, setFamilyLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);
  const familyCountRef = useRef(0);
  familyCountRef.current = family.length;

  const load = useCallback(async () => {
    if (!user?.id) {
      setFamilyLoading(false);
      return;
    }
    const token = ++seq.current;
    if (familyCountRef.current === 0) setFamilyLoading(true);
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
  }, [user?.id, reloadCaregivers, refreshUser]);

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

  return (
    <SettingsPage title="Care" patientId={user?.id||null} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>void refresh()} tintColor={p.accent} colors={[p.accent]}/> }>
      {canFindCaregivers && <RCard p={rp} tint><RIcon p={rp} icon="heart-outline" size={52}/><RText p={rp} size={23} bold>Find the right support</RText><RText p={rp} muted>Explore caregiver profiles, skills and availability.</RText><RButton p={rp} icon="search-outline" label="Find a caregiver" onPress={()=>navigation.navigate('CareDiscoveryScreen',{targetPatientId:user?.id,targetPatientName:user?.name})}/></RCard>}
      {user?.id?<RCard p={rp}><RRow p={rp} title={canFindCaregivers?'My care requirements':'Care arrangements'} detail={canFindCaregivers?'Post what you need and manage your postings':'View your care arrangements'} icon="clipboard-outline" onPress={()=>navigation.navigate('CareRequirementsScreen',{patientId:user.id})}/>{canFindCaregivers?<RButton p={rp} secondary label="Post what you need" onPress={()=>navigation.navigate('CareRequirementEditorScreen',{patientId:user.id})}/>:null}</RCard>:null}
      <View className="flex-row gap-3"><RTile p={rp} title="Care requests" icon="mail-outline" onPress={()=>navigation.navigate('CareRequestsListScreen',{initialTab:'ALL',targetPatientId:user?.id,targetPatientName:user?.name})}/><RTile p={rp} title="Care Circle" icon="people-outline" onPress={()=>navigation.navigate('PatientConnectFamilyScreen')}/></View>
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
      </SettingsCard>

      <RCard p={rp}><RRow p={rp} title="My people" detail={familyLoading?'Loading connections…':error?'Connections unavailable':`${family.length} family connections`} icon="people-outline" onPress={()=>navigation.navigate('PatientTabs',{screen:'FamilyTab'})}/></RCard>
    </SettingsPage>
  );
};
