/**
 * SureStep — src/types/navigation.types.ts
 * Route param types for all navigators.
 * Every navigation.navigate() call is type-checked against these.
 * TDD Section 10.4.
 */
import type { NavigatorScreenParams } from '@react-navigation/native';

// ─── Onboarding Intent ────────────────────────────────────────────────────────
export type OnboardingIntent =
  | 'RECEIVING_CARE'         // Option 1: "I'm receiving care myself"
  | 'SETTING_UP_CARE'        // Option 2: "I'm setting up care for someone"
  | 'SUPPORTING_AS_FAMILY'   // Option 3: "I'm supporting someone as family"
  | 'PROFESSIONAL_CAREGIVER'; // Option 4: "I'm providing professional care"

// ─── Auth Stack ───────────────────────────────────────────────────────────────
export type AuthStackParams = {
  WelcomeScreen:            undefined;
  PhoneAuthScreen:          undefined;
  RoleSelectionScreen:      undefined;
  PatientOnboardingScreen:  { intent: OnboardingIntent; returnToStep?: number };
  FamilyOnboardingScreen:   { intent?: OnboardingIntent; returnToStep?: number } | undefined;
  CaregiverOnboardingScreen: { intent?: OnboardingIntent; returnToStep?: number } | undefined;
};

import type { CaregiverListing } from './caregiverListing.types';
import type { ConnectedPerson } from '../services/relationshipService';
import type { MemoryItem } from '../services/memoryService';

// ─── Patient Tabs ─────────────────────────────────────────────────────────────
export type PatientTabParams = {
  HomeTab:       undefined;
  FamilyTab:     undefined;
  ActivitiesTab: undefined;
  CareTab:       undefined;
};

// ─── Patient Stack ────────────────────────────────────────────────────────────
export type PatientStackParams = {
  CareRequirementsScreen: { patientId?: string } | undefined;
  CareServicesDiscoveryScreen: { targetPatientId: string; targetPatientName?: string };
  CareRequirementEditorScreen: { patientId: string; requirementId?: string };
  PatientTabs:             NavigatorScreenParams<PatientTabParams> | undefined;
  PatientHomeScreen:       { initialTab?: 'Home' | 'Family' | 'Activity' | 'Search' | 'CareTeam' } | undefined;
  PatientCareScreen?:      undefined;
  PatientPersonDetailScreen: { person: ConnectedPerson };
  PatientMemoriesScreen:     { personId?: string; personName?: string } | undefined;
  PatientMemoryViewerScreen: { memory: MemoryItem; memories?: MemoryItem[]; initialIndex?: number };
  PatientRoutinesScreen:   { patientId?: string; patientName?: string; mode?: 'edit' | 'create'; routine?: any } | undefined;
  PatientSelfRoutineEditorScreen: { patientId: string; patientName: string; mode: 'create' | 'edit'; routine?: any };
  CareDiscoveryScreen:     { targetPatientId?: string; targetPatientName?: string } | undefined;
  CaregiverProfileScreen:  { caregiver?: CaregiverListing; caregiverId?: string; targetPatientId?: string; targetPatientName?: string; source?: 'TEAM' | 'DISCOVERY' };
  CareRequestScreen:       { caregiver: CaregiverListing; targetPatientId?: string; targetPatientName?: string };
  CareRequestDetailScreen: { requestId: string; onUpdated?: () => void };
  CareRequestsListScreen:  { initialTab?: 'PENDING' | 'ALL'; targetPatientId?: string; targetPatientName?: string } | undefined;
  PatientCareTeamScreen:   undefined;
  PatientActivitiesScreen: undefined;
  PatientSettingsScreen:   undefined;
  ActivityDetailScreen:    { activityId: string };
  ActivityPlayScreen:      { activityId: string };
  ActivityReportsScreen:   undefined;
  CareActivityScreen: undefined;
  NotificationHistoryScreen:   undefined;
  NotificationSettingsScreen:  undefined;
  NotificationTestScreen:      undefined;
  PatientProfileScreen:        { patientId?: string } | undefined;
  PatientPersonalDetailsScreen: undefined;
  PatientLanguageScreen:       undefined;
  PatientConnectFamilyScreen:  undefined;
  PatientLocationScreen:       undefined;
};

// ─── Caregiver Stack ──────────────────────────────────────────────────────────
export type CaregiverStackParams = {
  CaregiverServicesScreen: undefined;
  CaregiverServiceEditorScreen: { serviceId?: string };
  CaregiverAvailabilityScreen: undefined;
  CareOpportunitiesScreen: undefined;
  CareOpportunityDetailScreen: { requirementId: string };
  CaregiverTriageScreen:          undefined;
  CareRequestDetailScreen:        { requestId: string; isCaregiverViewer?: boolean; onUpdated?: () => void };
  CareRequestsListScreen:         { initialTab?: 'PENDING' | 'ALL' } | undefined;
  CaregiverPatientDetailScreen:   { patientId: string; patientName: string; refresh?: boolean; initialTab?: 'Home' | 'Alerts' | 'Manage' };
  CaregiverPatientMapScreen:      { patientId: string; patientName?: string };
  CaregiverPatientLocationEditScreen: { patientId: string; patientName?: string };
  CaregiverPatientRoutinesScreen: { patientId: string; patientName: string };
  CaregiverRoutineEditorScreen:   { patientId: string; patientName?: string; mode: 'create' | 'edit'; routine?: any };
  CaregiverAlertFeedScreen:       undefined;
  CaregiverProfileEditScreen:     undefined;
  CaregiverSettingsScreen:        undefined;
  CaregiverCareCircleScreen:      { circleId?: string; patientId?: string; patientName?: string };
  CreateCareCircleScreen:         undefined;
  CareCircleManageScreen:         { circleId: string };
  CareCircleInviteScreen:         { circleId: string };
  CareCirclePermissionsScreen:    { circleId: string; memberId: string; memberName: string };
  PatientSafeZonesScreen:         { circleId: string; patientId: string; patientName?: string };
  PatientSafeZoneEditorScreen:    { circleId: string; patientId: string; patientName?: string; existingZone?: { id: string; label: string; center: { latitude: number; longitude: number }; radiusM: number; boundaryType?: 'soft' | 'hard' } | null };
  JoinCareCircleScreen?:          undefined;
  CareActivityScreen: undefined;
  NotificationHistoryScreen:      undefined;
  NotificationSettingsScreen:     undefined;
  NotificationTestScreen:         undefined;
  PatientProfileScreen:           { patientId: string };
};

// ─── Family Stack ─────────────────────────────────────────────────────────────
export type FamilyTabParams = {
  FamilyHomeTab:   undefined;
  FamilyPeopleTab: undefined;
  FamilyAlertsTab: undefined;
  FamilyCareTab:   undefined;
};

export type FamilyStackParams = {
  CareRequirementsScreen: { patientId: string };
  CareServicesDiscoveryScreen: { targetPatientId: string; targetPatientName?: string };
  CareRequirementEditorScreen: { patientId: string; requirementId?: string };
  FamilyTabs:                  NavigatorScreenParams<FamilyTabParams> | undefined;
  FamilyHomeScreen:            undefined;
  FamilyPeopleScreen:          undefined;
  FamilyAlertsScreen:          undefined;
  FamilyCareScreen:            undefined;
  FamilySettingsScreen:        undefined;

  // Patient Sub-Flow
  PatientOverviewScreen:       { patientId: string; patientName?: string; initialTab?: 'Overview' | 'Routines' | 'Safety' | 'People' | 'Memories' };
  PatientRoutinesScreen:       { patientId: string; patientName?: string };
  PatientRoutineEditorScreen:  { patientId: string; patientName?: string; mode: 'create' | 'edit'; routine?: any };
  PatientSafetyScreen:         { patientId: string; patientName?: string };
  PatientSafeZonesScreen:      { circleId: string; patientId: string; patientName?: string };
  PatientSafeZoneEditorScreen: {
    circleId:     string;
    patientId:    string;
    patientName?: string;
    existingZone?: {
      id:       string;
      label:    string;
      center:   { latitude: number; longitude: number };
      radiusM:  number;
      boundaryType?: 'soft' | 'hard';
    } | null;
  };
  PatientMemoriesScreen:       { patientId: string; patientName?: string };
  PatientMemoryViewerScreen:   { memory: any; memories?: any[]; initialIndex?: number };

  // Circle Management Sub-Flow
  CreateCareCircleScreen:      undefined;
  JoinCareCircleScreen:        undefined;
  CareCircleManageScreen:      { circleId: string };
  CareCircleInviteScreen:      { circleId: string };
  CareCirclePermissionsScreen: { circleId: string; memberId: string; memberName: string };

  // Incident & Alert Sub-Flow
  AlertDetailScreen:           { alertId: string; circleId?: string; patientId?: string };

  // Caregiver Sub-Flow
  CareDiscoveryScreen:         { targetPatientId?: string; targetPatientName?: string } | undefined;
  CaregiverProfileScreen:      { caregiver?: CaregiverListing; caregiverId?: string; targetPatientId?: string; targetPatientName?: string; source?: 'TEAM' | 'DISCOVERY' };
  CareRequestScreen:           { caregiver: CaregiverListing; targetPatientId?: string; targetPatientName?: string };
  CareRequestDetailScreen:     { requestId: string; onUpdated?: () => void };
  CareRequestsListScreen:      { initialTab?: 'PENDING' | 'ALL'; targetPatientId?: string; targetPatientName?: string } | undefined;

  // Shared Notifications & Profile
  CareActivityScreen: undefined;
  NotificationHistoryScreen:   undefined;
  NotificationSettingsScreen:  undefined;
  NotificationTestScreen:      undefined;
  PatientProfileScreen:        { patientId: string };
};
