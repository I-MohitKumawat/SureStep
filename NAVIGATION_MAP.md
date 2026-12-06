# SureStep — Navigation Architecture Map (Phase 1)

**Branch:** `new-feature`  
**Commit SHA:** `88ab0e210ce4c808c4aca92062b73b92d9a716e9`  
**Checkpoint Branch (Pre-Cleanup):** `checkpoint/pre-frontend-cleanup` (`fd17d871618627f109b6ab3b23a825482e01316c`)  
**Uncommitted Changes:** Untracked handoff reports (`ACTIVE_SCREENS.md`, `NAVIGATION_MAP.md`, `COMPONENT_INVENTORY.md`, `UNUSED_CODE_REMOVED.md`, `UI_AUDIT.md`, `BACKEND_CONTRACTS.md`)

---

## 1. Root & Provider Boot Flow

1. `App.tsx`
   - Imports `react-native-gesture-handler`, `./global.css`, `./src/utils/locationTask` (registers `surestep-bg-location` task at module load), and sets `messaging().setBackgroundMessageHandler(...)` (handles silent `LOCATION_REQUEST` push ONLY when `getPersistedLocationSharingConsent(patientId)` is `true`).
   - Renders `<AppShell />`.
2. `src/AppShell.tsx`
   - Blocks render on `useInterFonts()` (`Inter_400Regular`–`Inter_800ExtraBold`) to avoid FOUT.
   - Provider nesting (outermost -> innermost):
     `GestureHandlerRootView` -> `ThemeProvider` -> `AuthProvider` -> `PatientTrackingProvider` -> `AlertProvider` -> `CaregiverProvider` -> `NotificationProvider` -> `SafeAreaProvider` -> `<NavigationContainer ref={navigationRef}><RoleNavigator /></NavigationContainer>` + global `<NotificationBanner />`.
3. `src/navigation/RoleNavigator.tsx`
   - Reads `{ status, user, activeRole, networkError, isRetrying }` from `AuthContext`:
     - `status === 'loading'` -> Connecting / Retry error card (`Try again`, `Sign out / switch account`).
     - `status === 'unauthenticated' | 'no_role' | 'no_profile'` -> `<AuthNavigator />`.
     - `status === 'authenticated'` -> resolves `activeRole !== 'NEW_USER' ? activeRole : user?.role`:
       - `'PATIENT'` -> `<PatientNavigator />` (wraps `<TaskProvider>`)
       - `'CAREGIVER'` -> `<CaregiverNavigator />` (wraps `<PatientStateProvider><TaskProvider>`)
       - `'FAMILY'` -> `<FamilyNavigator />` (wraps `<PatientStateProvider><TaskProvider><FamilyProvider>`)
       - fallback -> `<AuthNavigator />`

---

## 2. Role Navigators

### 2.1 `AuthNavigator` (`src/navigation/AuthNavigator.tsx`)
Dynamic `key={isOnboarding ? 'onboarding' : 'authentication'}` splits pre-auth vs post-OTP onboarding:
- **Authentication tree (`!isOnboarding`)**:
  - `WelcomeScreen` (initial) -> `PhoneAuthScreen`
  - Also mounts `PatientOnboardingScreen`, `FamilyOnboardingScreen`, `CaregiverOnboardingScreen`
- **Onboarding tree (`status === 'no_role' | 'no_profile'`)**:
  - `RoleSelectionScreen` (initial if `no_role`)
  - `PatientOnboardingScreen` (`intent: 'RECEIVING_CARE'` | `'SETTING_UP_CARE'`, Steps 1–9 + `MedicationModal`)
  - `FamilyOnboardingScreen` (`intent: 'SUPPORTING_AS_FAMILY'`, Steps 1–5)
  - `CaregiverOnboardingScreen` (`intent: 'PROFESSIONAL_CAREGIVER'`, Steps 1–9 + Qualification Modal)
  - `WelcomeScreen` (resume / sign out)

### 2.2 `PatientNavigator` (`src/navigation/PatientNavigator.tsx`)
- **Primary Tabs (`PatientTabs` via `PatientBottomBar`)**:
  - `HomeTab` -> `PatientHomeScreen`
  - `FamilyTab` -> `PatientFamilyScreen`
  - `ActivitiesTab` -> `PatientActivitiesScreen`
  - `CareTab` -> `PatientCareScreen`
- **Conditional Capability-Gated Routes (`usePatientCareMode()`)**:
  - `canManageOwnRoutines === true`: mounts `PatientRoutinesScreen` (`SharedPatientRoutinesScreen`), `PatientSelfRoutineEditorScreen`
  - `canFindCaregivers === true`: mounts `CareDiscoveryScreen`, `CareRequestScreen`
- **Always-Mounted Patient Stack Screens**:
  - Home/Orientation & Routines: `PatientHomeScreen` (with `TaskInstructionsModal`), `PatientSettingsScreen` (tapped from `PatientOrientation` avatar, `PatientActivitiesScreen` gear, or `PatientCareScreen`)
  - Activities (Batch 03): `ActivityDetailScreen` -> `ActivityPlayScreen` (with completion modal), `ActivityReportsScreen`
  - People & Memories: `PatientPersonDetailScreen` -> `PatientMemoriesScreen` -> `PatientMemoryViewerScreen`
  - Care & Team: `CaregiverProfileScreen` (`CaregiverDetailView`), `CareRequestsListScreen` -> `CareRequestDetailScreen`, `PatientCareTeamScreen`
  - Settings & Circle Connection: `PatientPersonalDetailsScreen`, `PatientLanguageScreen`, `PatientConnectFamilyScreen` (uses `RetainedCapabilitiesFields` + join approval workflow), `PatientLocationScreen`, `PatientProfileScreen` *(legacy shared alias)*
  - Notifications: `NotificationHistoryScreen`, `NotificationSettingsScreen`, `NotificationTestScreen` (`__DEV__` entry only)

### 2.3 `FamilyNavigator` (`src/navigation/FamilyNavigator.tsx`)
- Gated on `FamilyContext.isLoading` spinner; **no blocking Care Circle gate** (all 4 Circle states enter `FamilyTabs`).
- **Primary Tabs (`FamilyTabs` via `FamilyBottomBar`)**:
  - `FamilyHomeTab` -> `FamilyHomeScreen`
  - `FamilyPeopleTab` -> `FamilyPeopleScreen`
  - `FamilyAlertsTab` -> `FamilyAlertsScreen`
  - `FamilyCareTab` -> `FamilyCareScreen`
- **Family Stack Screens**:
  - Care Circle Management: `CreateCareCircleScreen`, `JoinCareCircleScreen`, `CareCircleManageScreen`, `CareCircleInviteScreen`, `CareCirclePermissionsScreen`
  - Patient Sub-Flow: `PatientOverviewScreen`, `PatientProfileScreen` (`FamilyPatientProfileScreen`, strictly read-only), `PatientRoutinesScreen` -> `PatientRoutineEditorScreen`, `PatientSafetyScreen` -> `PatientSafeZonesScreen` -> `PatientSafeZoneEditorScreen`, `PatientMemoriesScreen` -> `PatientMemoryViewerScreen`
  - Safety & Alerts: `AlertDetailScreen`
  - Caregiver Marketplace/Requests: `CareDiscoveryScreen`, `CaregiverProfileScreen`, `CareRequestScreen`, `CareRequestsListScreen` -> `CareRequestDetailScreen`
  - Account & Notifications: `FamilySettingsScreen`, `NotificationHistoryScreen`, `NotificationSettingsScreen`, `NotificationTestScreen` (`__DEV__` entry only)

### 3.4 `CaregiverNavigator` (`src/navigation/CaregiverNavigator.tsx`)
Single native stack rooted at `CaregiverTriageScreen` (`CaregiverDashboardScreen`), which manages 3 internal tabs via `DashboardBottomBar` (`Home` -> `CaregiverDashboardHomeTab`, `Alerts` -> `CaregiverDashboardAlertsTab`, `Settings` -> `DashboardSettingsTab`):
- Patient Workspace: `CaregiverPatientDetailScreen` (internal tabs: `DashboardHomeTab`, `DashboardAlertsTab`, `DashboardManageTab` + `TaskInstructionsModal` + resignation modal)
- Routines: `CaregiverPatientRoutinesScreen` (`SharedPatientRoutinesScreen`), `CaregiverRoutineEditorScreen`
- Safety & Map: `CaregiverPatientMapScreen`, `CaregiverPatientLocationEditScreen`, `CaregiverAlertFeedScreen`
- Assessments & Legacy Profile: `CaregiverAssessmentViewScreen`, `CaregiverAssessmentScreen`, `PatientProfileScreen` (`src/screens/shared/PatientProfileScreen.tsx`)
- Care Circle & Requests: `CaregiverCareCircleScreen`, `JoinCareCircleScreen`, `CareRequestsListScreen` -> `CareRequestDetailScreen`
- Profile & Notifications: `CaregiverProfileEditScreen`, `CaregiverSettingsScreen`, `NotificationHistoryScreen`, `NotificationSettingsScreen`, `NotificationTestScreen` (`__DEV__` entry only)

---

## 3. Notification Navigation & Deep Links

### 3.1 `NotificationContext.navigateSafely(...)` (`src/context/NotificationContext.tsx`)
Revalidates notification access via `fetchNotificationById(id)` (checking server `content_access_allowed`) before foreground banner navigation or notification tap routing (retries up to 12x every 250ms until `navigationRef.isReady()`):
- `currentRole === 'PATIENT'` -> `'PatientHomeScreen'`
- `contentAccessAllowed && currentRole === 'FAMILY' && isUrgent && valid UUIDs` -> `'AlertDetailScreen'` (`{ alertId, circleId, patientId }`)
- `contentAccessAllowed && currentRole === 'CAREGIVER' && isUrgent` -> `'CaregiverAlertFeedScreen'`
- Default / redacted (`!contentAccessAllowed`) -> `'NotificationHistoryScreen'`

Note: In `NotificationHistoryScreen.tsx`, `ACTIVITY` items also dispatch role-appropriate destinations (e.g., `AlertDetailScreen`, `CaregiverAlertFeedScreen`, `PatientOverviewScreen`, `PatientHomeScreen`), and urgent/revoked items enforce `content_access_allowed`.

### 3.2 Deep Links (`app.json`)
- `expo.scheme` is declared as `"surestep"` in `app.json` (`com.anonymous.surestep` on Android/iOS).
- `<NavigationContainer ref={navigationRef}>` in `src/AppShell.tsx` does **not** currently pass a `linking` configuration prop, so OS-level URL routing maps only to app launch while notification taps route through Expo Notifications / `@react-native-firebase/messaging` + `NotificationContext.navigateSafely`.
