/**
 * SureStep — src/navigation/RoleNavigator.tsx
 * Reads auth status and mounts the correct role-scoped navigator tree.
 * TDD Section 3.3.
 *
 * Replaces the monolithic RootNavigator. A patient can NEVER navigate to
 * a caregiver screen because those routes do not exist in their navigator.
 */
import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, Text, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AuthMark, useAuthPalette } from '../components/auth/AuthUI';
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
    offlineAvailable,
    retryAuth,
    enterOfflineMode,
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
    const action = (label: string, onPress: () => void, primary = false) => <Pressable accessibilityRole="button" accessibilityState={{disabled:isRetrying}} disabled={isRetrying} onPress={onPress} className="min-h-[54px] rounded-[14px] items-center justify-center px-4 py-3 border" style={{backgroundColor:primary?'#0E7A67':p.surface,borderColor:primary?'#0E7A67':p.border,opacity:isRetrying?0.6:1}}><Text className="font-inter-semibold text-base text-center" style={{color:primary?'#FFFFFF':p.ink}}>{label}</Text></Pressable>;
    return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}><ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:24}}><View className="w-full max-w-[440px] self-center rounded-[22px] border p-6 gap-4" style={{backgroundColor:p.surface,borderColor:p.border}}><AuthMark icon={networkError?'cloud-offline-outline':'shield-checkmark-outline'}/><Text accessibilityRole="header" className="font-inter-semibold text-[24px]" style={{color:p.ink}}>{networkError?'Unable to connect':'Connecting to SureStep'}</Text><Text className="font-inter-regular text-base" style={{color:p.muted}}>{networkError?(offlineAvailable?'Continue with saved information or try connecting again.':'Connect to the internet to load your account. No eligible offline session is available.'):loadDuration>=5?'Connecting to your account server…':'Checking your session…'}</Text>{networkError?<>{offlineAvailable && action('Use offline',()=>void enterOfflineMode(),true)}{action(isRetrying?'Retrying…':'Retry connection',()=>void retryAuth(),!offlineAvailable)}{action('Sign out / switch account',logout)}</>:<ActivityIndicator color={p.accent} size="large"/>}</View></ScrollView></SafeAreaView>;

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
