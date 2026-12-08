import { CaregiverServicesScreen } from '../screens/marketplace/CaregiverServicesScreen';
import { CaregiverServiceEditorScreen } from '../screens/marketplace/CaregiverServiceEditorScreen';
import { CaregiverAvailabilityScreen } from '../screens/marketplace/CaregiverAvailabilityScreen';
import { CareOpportunitiesScreen } from '../screens/marketplace/CareOpportunitiesScreen';
import { CareOpportunityDetailScreen } from '../screens/marketplace/CareOpportunityDetailScreen';
import { CareActivityScreen } from '../screens/shared/CareActivityScreen';
/**
 * SureStep — src/navigation/CaregiverNavigator.tsx
 * Stack navigator for CAREGIVER role.
 * Contexts mounted INSIDE this navigator only.
 */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { CaregiverStackParams } from '../types/navigation.types';

import { PatientStateProvider } from '../context/PatientStateContext';
import { TaskProvider }         from '../context/TaskContext';

import { CaregiverDashboardScreen }       from '../screens/caregiver/CaregiverDashboardScreen';
import { CaregiverPatientDetailScreen }   from '../screens/caregiver/CaregiverPatientDetailScreen';
import { CaregiverPatientMapScreen }      from '../screens/caregiver/CaregiverPatientMapScreen';
import { CaregiverPatientLocationEditScreen } from '../screens/caregiver/CaregiverPatientLocationEditScreen';
import { SharedPatientRoutinesScreen }    from '../screens/shared/SharedPatientRoutinesScreen';
import { CaregiverRoutineEditorScreen }   from '../screens/caregiver/CaregiverRoutineEditorScreen';
import { CaregiverAlertFeedScreen }       from '../screens/caregiver/CaregiverAlertFeedScreen';
import { CaregiverProfileEditScreen }     from '../screens/caregiver/CaregiverProfileEditScreen';
import { CaregiverSettingsScreen }        from '../screens/caregiver/CaregiverSettingsScreen';
import { CaregiverCareCircleScreen }      from '../screens/caregiver/CaregiverCareCircleScreen';
import { CreateCareCircleScreen }         from '../screens/family/CreateCareCircleScreen';
import { CareCircleManageScreen }         from '../screens/family/CareCircleManageScreen';
import { CareCircleInviteScreen }         from '../screens/family/CareCircleInviteScreen';
import { CareCirclePermissionsScreen }    from '../screens/family/CareCirclePermissionsScreen';
import { PatientSafeZonesScreen }         from '../screens/family/PatientSafeZonesScreen';
import { PatientSafeZoneEditorScreen }    from '../screens/family/PatientSafeZoneEditorScreen';
import { JoinCareCircleScreen }           from '../screens/shared/JoinCareCircleScreen';
import { CareRequestDetailScreen }        from '../screens/shared/CareRequestDetailScreen';
import { CareRequestsListScreen }         from '../screens/shared/CareRequestsListScreen';
import { NotificationHistoryScreen }      from '../screens/shared/NotificationHistoryScreen';
import { NotificationSettingsScreen }     from '../screens/shared/NotificationSettingsScreen';
import { NotificationTestScreen }         from '../screens/shared/NotificationTestScreen';
import { PatientProfileScreen }           from '../screens/shared/PatientProfileScreen';

const Stack = createNativeStackNavigator<CaregiverStackParams>();

const CaregiverStack: React.FC = () => (
  <Stack.Navigator initialRouteName="CaregiverTriageScreen" screenOptions={{ headerShown: false }}>
    <Stack.Screen name="CaregiverTriageScreen"          component={CaregiverDashboardScreen} />
    <Stack.Screen name="CareRequestDetailScreen"        component={CareRequestDetailScreen} />
    <Stack.Screen name="CareRequestsListScreen"         component={CareRequestsListScreen} />
    <Stack.Screen name="CaregiverPatientDetailScreen"   component={CaregiverPatientDetailScreen} />
    <Stack.Screen name="CaregiverPatientMapScreen"      component={CaregiverPatientMapScreen} />
    <Stack.Screen name="CaregiverPatientLocationEditScreen" component={CaregiverPatientLocationEditScreen} />
    <Stack.Screen name="CaregiverPatientRoutinesScreen" component={SharedPatientRoutinesScreen} />
    <Stack.Screen name="CaregiverRoutineEditorScreen" component={CaregiverRoutineEditorScreen as any} />
    <Stack.Screen name="CaregiverAlertFeedScreen"       component={CaregiverAlertFeedScreen} />
    <Stack.Screen name="CaregiverProfileEditScreen"     component={CaregiverProfileEditScreen} />
    <Stack.Screen name="CaregiverSettingsScreen"        component={CaregiverSettingsScreen} />
    <Stack.Screen name="CaregiverCareCircleScreen"      component={CaregiverCareCircleScreen} />
    <Stack.Screen name="CreateCareCircleScreen"         component={CreateCareCircleScreen} />
    <Stack.Screen name="CareCircleManageScreen"         component={CareCircleManageScreen} />
    <Stack.Screen name="CareCircleInviteScreen"         component={CareCircleInviteScreen} />
    <Stack.Screen name="CareCirclePermissionsScreen"    component={CareCirclePermissionsScreen} />
    <Stack.Screen name="PatientSafeZonesScreen"         component={PatientSafeZonesScreen} />
    <Stack.Screen name="PatientSafeZoneEditorScreen"    component={PatientSafeZoneEditorScreen} />
    <Stack.Screen name="JoinCareCircleScreen"           component={JoinCareCircleScreen} />
    <Stack.Screen name="CaregiverServicesScreen" component={CaregiverServicesScreen} />
    <Stack.Screen name="CaregiverServiceEditorScreen" component={CaregiverServiceEditorScreen} />
    <Stack.Screen name="CaregiverAvailabilityScreen" component={CaregiverAvailabilityScreen} />
    <Stack.Screen name="CareOpportunitiesScreen" component={CareOpportunitiesScreen} />
    <Stack.Screen name="CareOpportunityDetailScreen" component={CareOpportunityDetailScreen} />
    <Stack.Screen name="CareActivityScreen" component={CareActivityScreen} />
    <Stack.Screen name="NotificationHistoryScreen"      component={NotificationHistoryScreen} />
    <Stack.Screen name="NotificationSettingsScreen"     component={NotificationSettingsScreen} />
    <Stack.Screen name="NotificationTestScreen"         component={NotificationTestScreen} />
    <Stack.Screen name="PatientProfileScreen"           component={PatientProfileScreen} />
  </Stack.Navigator>
);

export const CaregiverNavigator: React.FC = () => (
  <PatientStateProvider>
    <TaskProvider>
      <CaregiverStack />
    </TaskProvider>
  </PatientStateProvider>
);
