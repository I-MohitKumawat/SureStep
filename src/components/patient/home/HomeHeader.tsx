import React, { useState } from 'react';
import { Alert, Linking, Pressable, Text, View, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { triggerSOS } from '../../../services/geofenceService';
import { getPatientProfile } from '../../../services/userService';
import { useTheme } from '../../../theme/ThemeContext';

interface HomeHeaderProps {
  patientId: string | null;

  showSettings?: boolean;
  onSettings?: () => void;
}

export const HomeHeader: React.FC<HomeHeaderProps> = ({
  patientId, showSettings=false, onSettings,
}) => {
  const { mode } = useTheme();
  const isDark = mode === 'dark';

  const [triggering, setTriggering] = useState(false);

  const sosColor = isDark ? '#FCA5A5' : '#DC2626';

  const handleSosPress = () => {
    if (triggering) return;

    if (!patientId) {
      Alert.alert(
        'Unable to send SOS',
        'Please ensure you are signed in.'
      );
      return;
    }

    Alert.alert(
      'Emergency SOS',
      'Are you sure you want to send an emergency alert to your emergency contacts?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Send SOS',
          style: 'destructive',
          onPress: async () => {
            setTriggering(true);

            try {
              const sosResult = await triggerSOS(patientId);
              const notified = sosResult?.delivery?.emergency_notified === true;

              if (notified) {
                Alert.alert(
                  'SOS Sent',
                  'Your emergency alert has been sent.',
                );
              } else {
                try {
                  const profRes = await getPatientProfile(patientId);
                  const prof = profRes?.data?.data?.profile ?? profRes?.data?.profile ?? profRes?.data?.data;
                  const emergPhone = String(prof?.emergency_contact_phone || '').trim();
                  const emergName = String(prof?.emergency_contact_name || '').trim() || 'emergency contact';
                  const cleanTel = emergPhone.replace(/[^+\d]/g, '');
                  if (cleanTel.length >= 7) {
                    Alert.alert(
                      'No Care Circle Alert Delivered',
                      `No Care Circle emergency notification was delivered. Would you like to open your phone dialer to call ${emergName} directly?`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: `Call ${emergName}`, onPress: () => { void Linking.openURL(`tel:${cleanTel}`).catch(() => {}); } },
                      ],
                    );
                    return;
                  }
                } catch {
                  // Fall through to generic direct-dial notice
                }
                Alert.alert(
                  'No Care Circle Alert Delivered',
                  'Your SOS could not reach any Care Circle members or caregivers. Please call your emergency contact or local emergency services directly.',
                );
              }
            } catch (err: any) {
              console.warn('[HomeHeader] SOS trigger failed:', err);
              const errCode = err?.response?.data?.error?.code;
              if (errCode === 'NO_ACTIVE_CIRCLE' && patientId) {
                try {
                  const profRes = await getPatientProfile(patientId);
                  const prof = profRes?.data?.data?.profile ?? profRes?.data?.profile ?? profRes?.data?.data;
                  const emergPhone = String(prof?.emergency_contact_phone || '').trim();
                  const emergName = String(prof?.emergency_contact_name || '').trim() || 'emergency contact';
                  const cleanTel = emergPhone.replace(/[^+\d]/g, '');
                  if (cleanTel.length >= 7) {
                    Alert.alert(
                      'No Active Care Circle',
                      `Automatic circle alerts require joining a Care Circle. Would you like to call ${emergName} directly?`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: `Call ${emergName}`, onPress: () => { void Linking.openURL(`tel:${cleanTel}`).catch(() => {}); } },
                      ],
                    );
                    return;
                  }
                } catch {
                  // Fall through to generic direct-dial notice
                }
                Alert.alert(
                  'No Active Care Circle',
                  'You are not in an active Care Circle and no server alert was dispatched. Please call your emergency contact or local emergency services directly.',
                );
                return;
              }

              Alert.alert(
                'SOS Notice',
                'SOS signal could not be sent to server. Please dial emergency services directly.'
              );
            } finally {
              setTriggering(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View className="flex-row items-center justify-between gap-3 pb-4 pt-2">
      <View className="flex-1 flex-row items-center gap-3">
        <View className="h-11 w-11 rounded-[14px] items-center justify-center" style={{backgroundColor: isDark ? '#203E32' : '#0E7A67'}}>
          <Ionicons name="pulse-outline" size={27} color={isDark ? '#6EE7B7' : '#FFFFFF'}/>
        </View>
        <Text className="flex-1 font-inter-bold text-[23px] leading-[30px]" style={{color:isDark ? '#F0FDF4' : '#124C3C'}}>SureStep</Text>
      </View>
      {showSettings && onSettings ? <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={onSettings} className="h-12 w-12 rounded-[14px] border items-center justify-center" style={{borderColor:isDark?'#30453B':'#E0E8E2',backgroundColor:isDark?'#1C2422':'#FFFFFF'}}><Ionicons name="settings-outline" size={24} color={isDark?'#6EE7B7':'#0E7A67'}/></Pressable>:null}
      <Pressable onPress={handleSosPress} disabled={triggering} accessibilityRole="button" accessibilityLabel="Emergency SOS" accessibilityHint="Opens emergency alert confirmation" accessibilityState={{disabled:triggering,busy:triggering}} className="min-h-[48px] min-w-[88px] flex-row gap-2 items-center justify-center rounded-full border px-4 py-2" style={({pressed}) => ({backgroundColor:isDark ? '#381D20' : '#FEF2F2',borderColor:isDark ? '#642C30' : '#FECACA',opacity:triggering ? 0.6 : pressed ? 0.75 : 1})}>
        {triggering ? <ActivityIndicator color={sosColor}/> : <><Ionicons name="call-outline" size={20} color={sosColor}/><Text className="font-inter-bold text-base" style={{color:sosColor}}>SOS</Text></>}
      </Pressable>
    </View>
  );
};
