import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { getCaregiverProfile } from '../../services/userService';
import { mapCaregiverRow } from '../../services/relationshipService';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { CaregiverDetailView } from './CaregiverDetailView';
import { useCaregiver } from '../../hooks/useCaregiver';
import { useAuth } from '../../hooks/useAuth';
import { useFamilyContext } from '../../context/FamilyContext';
import {
  fetchCaregiverDiscoveryProfile,
  type CaregiverListing,
} from '../../services/relationshipService';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { F } from '../../theme/fonts';
import { ReportListing } from '../marketplace/CareOpportunityDetailScreen';
import type { PatientStackParams, FamilyStackParams } from '../../types/navigation.types';
import { useAppTranslation } from '../../i18n';

type Props =
  | NativeStackScreenProps<PatientStackParams, 'CaregiverProfileScreen'>
  | NativeStackScreenProps<FamilyStackParams, 'CaregiverProfileScreen'>;

export const CaregiverProfileScreen: React.FC<Props> = ({ route, navigation }) => {
  const C = useScreenColors();
  const styles = makeStyles(C);
  const { t } = useAppTranslation(['marketplace', 'common']);

  const { user } = useAuth();
  const { patient: familyPatient, patients, isOwner, hasPermission, contextError } = useFamilyContext();
  const patientMode=usePatientCareMode();
  const isFamilyUser = user?.role === 'FAMILY';

  const initialCaregiver = route.params?.caregiver;
  const caregiverId = initialCaregiver?.id || route.params?.caregiverId;
  const routeTargetPatientId = route.params?.targetPatientId;
  const routeTargetPatientName = route.params?.targetPatientName;

  const targetPatientId = isFamilyUser ? (routeTargetPatientId?patients.find(p=>p.id===routeTargetPatientId)?.id:familyPatient?.id) : user?.role==='PATIENT'?user.id:undefined;
  const targetPatientName = routeTargetPatientName || (isFamilyUser ? familyPatient?.name : (user?.role === 'PATIENT' ? (user?.name || 'yourself') : undefined));

  const { caregivers } = useCaregiver();

  const [caregiver, setCaregiver] = useState<CaregiverListing | null>(null);
  const [loading, setLoading] = useState(Boolean(caregiverId));
  const [error, setError] = useState<string | null>(null);

  // Authoritative detailed profile fetch
  const source=route.params?.source??'DISCOVERY';
  const canRequest=Boolean(targetPatientId)&&(isFamilyUser?!contextError&&(isOwner||hasPermission('Search/Request Caregivers')):user?.role==='PATIENT'&&patientMode.canFindCaregivers);
  useFocusEffect(useCallback(() => {
    let active = true;
    setCaregiver(null);setError(null);setLoading(true);

    if (!caregiverId || !targetPatientId) {
      setLoading(false);setError('No caregiver specified.');
      return;
    }

    const loadProfile = async () => {
      try {
        let profile: CaregiverListing|null;
        if(source==='TEAM'){
          // The server independently verifies an active shared Circle or discovery authorization.
          const response=await getCaregiverProfile(caregiverId);
          const row=response.data?.data?.profile??response.data?.data;
          if(!row)throw new Error('Profile unavailable');
          profile=mapCaregiverRow(row);
        }else{
          if(!canRequest)throw new Error('Caregiver discovery is unavailable.');
          profile=await fetchCaregiverDiscoveryProfile(caregiverId,targetPatientId);
        }
        if (!profile) throw new Error('Profile unavailable');
        if (active) {
          setCaregiver((prev: CaregiverListing | null) => ({
            ...(prev || {}),
            ...profile,
          }));
        }
      } catch (err: any) {
        console.warn('[CaregiverProfileScreen] Failed to fetch authoritative profile:', err);
        if (active) {
          setCaregiver(null);
          setError(t('marketplace:discoveryScreen.loadProfileError'));
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadProfile();

    return () => {
      active = false;
    };
  }, [caregiverId, targetPatientId, source, canRequest, user?.id, t]));

  // Determine current relationship status if any
  const matchedCaregiver = caregiverId ? caregivers.find((c) => c.id === caregiverId) : null;
  const linkStatus = matchedCaregiver
    ? matchedCaregiver.status || null
    : caregiver?.status || null;

  const handleBack = () => {
    navigation.goBack();
  };

  const handleConfirm = (c: CaregiverListing) => {
    if(!canRequest)return;
    (navigation as any).navigate('CareRequestScreen', {
      caregiver: c,
      targetPatientId,
      targetPatientName,
    });
  };

  if (loading && !caregiver) {
    return (
      <ScreenContainer edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={C.accent} />
          <Text style={styles.loadingText}>{t('marketplace:discoveryScreen.loadingProfile')}</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (error && !caregiver) {
    return (
      <ScreenContainer edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
        <View style={styles.centerContainer}>
          <Ionicons name="alert-circle-outline" size={44} color="#EF4444" />
          <Text style={styles.errorTitle}>{t('marketplace:discoveryScreen.profileUnavailableTitle')}</Text>
          <Text style={styles.errorSubtitle}>{error}</Text>
          <Pressable style={styles.backButton} onPress={handleBack}>
            <Text style={styles.backButtonText}>{t('common:actions.goBack')}</Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  if (!caregiver) {
    return null;
  }

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      <View style={styles.container}>
        <CaregiverDetailView
          caregiver={caregiver}
          linkStatus={linkStatus}
          targetPatientId={targetPatientId}
          targetPatientName={targetPatientName}
          onBack={handleBack}
          onConfirm={handleConfirm}
          canRequest={canRequest}
          reportControl={source==='DISCOVERY'&&caregiverId?<ReportListing targetType="CAREGIVER_PROFILE" targetId={caregiverId}/>:null}
        />
      </View>
    </ScreenContainer>
  );
};

const makeStyles = (C:ScreenColors) => StyleSheet.create({
  screen: {
    backgroundColor: C.surfaceAlt,
  },
  container: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  loadingText: {
    fontFamily: F.medium,
    fontSize: 14,
    color: C.textSecondary,
    marginTop: 12,
  },
  errorTitle: {
    fontFamily: F.bold,
    fontSize: 17,
    color: '#EF4444',
    marginTop: 12,
  },
  errorSubtitle: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  backButton: {
    marginTop: 18,
    backgroundColor: C.surfaceAlt,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  backButtonText: {
    fontFamily: F.semiBold,
    fontSize: 13,
    color: C.textPrimary,
  },
});
