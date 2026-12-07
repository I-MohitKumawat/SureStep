import 'react-native-gesture-handler';
import './global.css';
import React from 'react';
import messaging from '@react-native-firebase/messaging';
import * as Location from 'expo-location';

// Register background task at module-load time
import './src/utils/locationTask';
import { getPersistedLocationSharingConsent, writeLocationPing } from './src/utils/geofenceUtils';
import { getBatteryPercentage, getNetworkStatus } from './src/utils/deviceTelemetry';

import AppShell from './src/AppShell';

// Register background message handler for FCM (must be defined at top level)
messaging().setBackgroundMessageHandler(async (remoteMessage) => {
  console.log('[FCM Background] Received remote message:', remoteMessage);

  if (remoteMessage.data?.type === 'LOCATION_REQUEST') {
    const patientId = typeof remoteMessage.data?.patientId === 'string' ? remoteMessage.data.patientId : undefined;
    if (!patientId) return;
    if (!(await getPersistedLocationSharingConsent(patientId))) return;

    try {
      const [servicesEnabled, perm] = await Promise.all([
        Location.hasServicesEnabledAsync().catch(() => false),
        Location.getForegroundPermissionsAsync().catch(() => ({ granted: false })),
      ]);
      if (servicesEnabled && perm.granted) {
        const [loc, batteryPct, networkStatus] = await Promise.all([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          getBatteryPercentage(),
          getNetworkStatus(),
        ]);

        await writeLocationPing({
          patientId,
          coords: { latitude: loc.coords.latitude, longitude: loc.coords.longitude },
          accuracyM: loc.coords.accuracy ?? undefined,
          speedKmh:
            loc.coords.speed != null && loc.coords.speed >= 0
              ? loc.coords.speed * 3.6
              : undefined,
          heading:
            loc.coords.heading != null && loc.coords.heading >= 0
              ? loc.coords.heading
              : undefined,
          batteryPct,
          networkStatus,
          recordedAt: loc.timestamp,
          source: 'background',
        });
        console.log('[FCM Background] Location ping successfully uploaded');
      } else {
        console.warn('[FCM Background] Location services or foreground permission unavailable');
      }
    } catch (err) {
      console.warn('[FCM Background] Failed to fetch/upload location:', err);
    }
  }
});

export default function App() {
  return <AppShell />;
}

