import React from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useDashboardStyles } from './dashboardStyles';
import { normalizeCallablePhone } from '../../../utils/caregiverDashboardUtils';
import { openPhoneDialer } from '../../../utils/emergencyUtils';

interface DashboardActionSectionProps {
  patientName: string;
  patientPhone: string;
  onNavigateGeofenceMap: () => void;
}

export const DashboardActionSection: React.FC<DashboardActionSectionProps> = ({
  patientName,
  patientPhone,
  onNavigateGeofenceMap,
}) => {
  const { styles } = useDashboardStyles();

  const sanitizedPhone = normalizeCallablePhone(patientPhone);
  const hasValidPhone = sanitizedPhone !== null;

  const handleCall = async () => {
    const res = await openPhoneDialer(sanitizedPhone);
    if (!res.ok) {
      if (res.reason === 'invalid') {
        Alert.alert(
          'Phone Unavailable',
          `No valid phone number is available for ${patientName}.`
        );
      } else {
        Alert.alert(
          'Unable to Call',
          `Could not open the phone dialer. Patient number: ${res.phone || sanitizedPhone}.`
        );
      }
    }
  };

  const handleEmergency = () => {
    Alert.alert(
      'Emergency Assistance',
      hasValidPhone
        ? `Contact ${patientName} (${sanitizedPhone}) immediately or call local emergency services if there is an active emergency.`
        : 'Call local emergency services immediately if there is an active emergency, and coordinate with the Care Circle.'
    );
  };

  return (
    <View style={styles.actionContainer}>
      {/* View reported location Button */}
      <Pressable
        style={[
          styles.bottomActionBtn,
          styles.bottomActionBtnBlue,
        ]}
        android_ripple={{ color: 'rgba(255,255,255,0.22)' }}
        onPress={onNavigateGeofenceMap}
      >
        <Feather name="map-pin" size={24} color="#FFFFFF" style={styles.bottomActionIcon} />
        <Text style={[styles.bottomActionText, styles.bottomActionTextBlue]}>View reported location</Text>
      </Pressable>

      {/* Call Patient Button */}
      <Pressable
        style={[
          styles.bottomActionBtn,
          styles.bottomActionBtnGray,
          !hasValidPhone && { opacity: 0.5 },
        ]}
        android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
        onPress={handleCall}
      >
        <Feather name="phone" size={24} color="#1A1C1E" style={styles.bottomActionIcon} />
        <Text style={[styles.bottomActionText, styles.bottomActionTextGray]}>Call {patientName}</Text>
      </Pressable>

      {/* Emergency Button */}
      <Pressable
        style={[
          styles.bottomActionBtn,
          styles.bottomActionBtnPink,
        ]}
        android_ripple={{ color: 'rgba(220,38,38,0.12)' }}
        onPress={handleEmergency}
      >
        <Feather name="alert-triangle" size={24} color="#DC2626" style={styles.bottomActionIcon} />
        <Text style={[styles.bottomActionText, styles.bottomActionTextPink]}>Emergency</Text>
      </Pressable>
    </View>
  );
};
