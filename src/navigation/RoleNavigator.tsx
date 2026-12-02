/**
 * SureStep — src/navigation/RoleNavigator.tsx
 * Reads auth status and mounts the correct role-scoped navigator tree.
 * TDD Section 3.3.
 *
 * Replaces the monolithic RootNavigator. A patient can NEVER navigate to
 * a caregiver screen because those routes do not exist in their navigator.
 */
import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AuthButton, AuthMark, useAuthPalette } from '../components/auth/AuthUI';
import { useAuth } from '../context/AuthContext';
import { AuthNavigator }      from './AuthNavigator';
import { PatientNavigator }   from './PatientNavigator';
import { CaregiverNavigator } from './CaregiverNavigator';
import { FamilyNavigator }    from './FamilyNavigator';


export const RoleNavigator: React.FC = () => {
  const p = useAuthPalette();
  const {
    status,
    user,
    activeRole,
    networkError,
    isRetrying,
    retryAuth,
    logout,
  } = useAuth();

  const [loadDuration, setLoadDuration] = useState(0);

  useEffect(() => {
    if (status !== 'loading' || networkError) {
      setLoadDuration(0);
      return;
    }
    const interval = setInterval(() => {
      setLoadDuration((d) => d + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [status, networkError]);

  if (status === 'loading') {
    return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}><ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:24}}><View className="w-full max-w-[440px] self-center rounded-[22px] border p-[24px] gap-[16px]" style={{backgroundColor:p.surface,borderColor:p.border}}><AuthMark icon={networkError?'cloud-offline-outline':'shield-checkmark-outline'}/><Text className="font-inter-semibold text-[24px] leading-[32px]" style={{color:p.ink}}>{networkError?'Unable to connect':'Connecting to SureStep'}</Text><Text className="font-inter-regular text-[15px] leading-[23px]" style={{color:p.muted}}>{networkError?'We could not load your account. Check your connection and try again.':loadDuration>=5?'Connecting to your account server…':'Checking your session…'}</Text>{networkError?<><AuthButton label={isRetrying?'Retrying…':'Try again'} busy={isRetrying} onPress={()=>void retryAuth()}/><AuthButton secondary label="Sign out / switch account" disabled={isRetrying} onPress={logout}/></>:<ActivityIndicator color={p.accent} size="large"/>}</View></ScrollView></SafeAreaView>;
  }

  if (status === 'unauthenticated' || status === 'no_role' || status === 'no_profile') {
    return <AuthNavigator />;
  }

  // status === 'authenticated': resolve role from backend domain context first, fallback to user.role
  const resolvedRole = (activeRole && activeRole !== 'NEW_USER' ? activeRole : user?.role);
  console.log(`[RoleNavigator] Mounting navigator for resolvedRole: "${resolvedRole}", status: "${status}"`);

  switch (resolvedRole) {
    case 'PATIENT':   return <PatientNavigator />;
    case 'CAREGIVER': return <CaregiverNavigator />;
    case 'FAMILY':    return <FamilyNavigator />;
    default:          return <AuthNavigator />;
  }
};
