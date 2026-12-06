# SureStep — Component, Context, Hook & Service Inventory

**Branch:** `new-feature`  
**Commit SHA:** `88ab0e210ce4c808c4aca92062b73b92d9a716e9`  
**Checkpoint Branch (Pre-Cleanup):** `checkpoint/pre-frontend-cleanup` (`fd17d871618627f109b6ab3b23a825482e01316c`)  
**Uncommitted Changes:** Untracked handoff reports (`ACTIVE_SCREENS.md`, `NAVIGATION_MAP.md`, `COMPONENT_INVENTORY.md`, `UNUSED_CODE_REMOVED.md`, `UI_AUDIT.md`, `BACKEND_CONTRACTS.md`)

---

## 1. Domain UI Kits & Shared Components

### 1.1 Feature UI Kits (Theme-aware NativeWind / Palette hooks)
| File | Consumers | Purpose |
|---|---|---|
| `src/components/activities/ActivityUI.tsx` | 11 files (`PatientActivitiesScreen`, `ActivityDetailScreen`, `ActivityPlayScreen`, `ActivityReportsScreen`, `src/activities/*`, `src/games/*`) | `useActivityPalette`, `ActivityText`, `ActivityPanel`, `ActivityButton`, `ActivitySymbol`, copy map |
| `src/components/auth/AuthUI.tsx` | `RoleNavigator`, `MedicationModal` | `useAuthPalette`, `AuthMark`, `AuthButton` |
| `src/components/care-circle/CircleUI.tsx` | `CareCircleManageScreen`, `CareCircleInviteScreen`, `CareCirclePermissionsScreen`, `JoinCareCircleScreen` | Care Circle dark/light palette, list rows, buttons, badges |
| `src/components/care-circle/CreateCareCircleForm.tsx` | `CreateCareCircleScreen` | Circle creation form |
| `src/components/family/FamilyUI.tsx` | 13 files (`FamilyNavigator`, `SafetyUI`, `FamilyBottomBar`, all modern Family screens) | `useFamilyPalette`, `FamilyPage`, `FamilyCard`, `FT`, `FamilyButton`, `FamilyRow`, `FamilyLoading`, `FamilyNotice`, `PatientChoice`, `useFamilyRead`, `useFamilyFocusRefresh` |
| `src/components/memories/MemoryUI.tsx` | 5 files (`PatientFamilyScreen`, `PatientMemoriesScreen`, `PatientPersonDetailScreen`, `family/PatientMemoriesScreen`, `PatientMemoryViewerScreen`) | Memory cards, upload helpers, URI validation via `routineMediaUri` |
| `src/components/memories/AuthorizedMemoryMedia.tsx` | `MemoryUI`, `MemoryMatchGame`, `family/PatientMemoriesScreen`, `PatientMemoryViewerScreen` | Authenticated Bearer media fetcher (`resolveMemoryMediaUri` + local cache / error states) |
| `src/components/notifications/UpdatesUI.tsx` | `NotificationBanner`, `FamilyAlertsScreen`, `NotificationHistoryScreen`, `NotificationSettingsScreen` | `useUpdatesPalette`, update rows, unread counters, switches |
| `src/components/patient/settings/PatientSettingsUI.tsx` | 7 patient settings/care screens | `useSettingsPalette`, `RetainedCapabilitiesFields`, `SettingsPage`, `SettingsCard`, `SettingsRow`, `SettingsButton`, `SettingsNotice` |
| `src/components/safety/SafetyUI.tsx` | `AlertDetailScreen`, `PatientSafeZonesScreen`, `PatientSafeZoneEditorScreen`, `PatientSafetyScreen` | Safe Zone / alert helpers (`readZones`) & shared safety formatting |

### 1.2 Patient Home & Instructions (`src/components/patient/`)
| Component | Consumers | Purpose |
|---|---|---|
| `src/components/patient/home/HomeHeader.tsx` | `PatientHomeScreen`, `PatientFamilyScreen`, `PatientMemoriesScreen`, `PatientPersonDetailScreen`, `PatientSettingsUI` | Brand badge + Emergency SOS pill (checks `delivery.emergency_notified` + direct call fallback) |
| `src/components/patient/home/PatientOrientation.tsx` | `PatientHomeScreen` | Avatar (tap -> Settings), time-of-day greeting, today's date pill, unread memories shortcut |
| `src/components/patient/home/CurrentRoutineCard.tsx` | `PatientHomeScreen` | Active routine card, `AuthorizedRoutineImage`, view instructions, `"I've done this"` CTA |
| `src/components/patient/home/TodaySchedule.tsx` | `PatientHomeScreen` | Today's chronological schedule wrapper + Manage link (`isSelfManaged`) |
| `src/components/patient/home/ScheduleItem.tsx` | `TodaySchedule`, `PatientHomeScreen` | Individual schedule row |
| `src/components/patient/TaskInstructionsModal.tsx` | `PatientHomeScreen`, `CaregiverPatientDetailScreen`, `DashboardManageTab` | Step-by-step instructions & reference media modal |

### 1.3 Universal Routines (`src/components/routines/`)
Used consistently across Patient (self-managed), Family, and Caregiver stacks:
- `RoutineEditorForm.tsx` -> `RoutineDetailsFields.tsx`, `RoutineCategorySelector.tsx`, `RoutineScheduleFields.tsx`, `RoutineRecurrenceSelector.tsx`, `RoutineInstructionsField.tsx`, `RoutineStepCard.tsx`
- `RoutineList.tsx` -> `RoutineCard.tsx`
- `RoutineOccurrenceCard.tsx`
- `AuthorizedRoutineImage.tsx`

### 1.4 Caregiver Dashboard & Legacy Shared UI (`src/components/caregiver/dashboard/`, `alerts/`, `ui/`)
- **Top-level Caregiver Dashboard (`CaregiverDashboardScreen`)**: `DashboardHeader`, `DashboardBottomBar`, `CaregiverDashboardHomeTab`, `CaregiverDashboardAlertsTab`, `DashboardSettingsTab`, `DashboardOverview`, `UrgentAlertBanner`, `CareRequestsCard`, `PatientCard`, `PatientSearchBar`, `PatientAlertCard`, `ProfileSummaryCard`
- **Shared primitives (`src/components/ui/`)**: `ActionRow`, `Avatar`, `EmptyState`, `ErrorState`, `IconTile`, `LoadingState`, `SectionHeading` (used ONLY by top-level `CaregiverDashboard` components)
- **Caregiver Patient Detail (`CaregiverPatientDetailScreen`)**: `DashboardHomeTab`, `DashboardAlertsTab`, `DashboardManageTab`, `DashboardActionSection`, `dashboardStyles.ts` *(legacy `StyleSheet` file separate from NativeWind top-level dashboard!)*
- **Alerts (`src/components/alerts/`)**: `AlertCard.tsx`, `StatusProgression.tsx` (used ONLY by `DashboardAlertsTab`)

### 1.5 Discovery, Onboarding & Shared Infrastructure
- **Discovery (Marketplace)**: `CaregiverCard.tsx`, `DiscoveryFilterModal.tsx` (consumed by `CareDiscoveryScreen`)
- **Onboarding**: `OnboardingLayout.tsx`, `OptionCard.tsx`, `MultiSelectChips.tsx`, `MedicationModal.tsx`, `CareBackground.tsx`
- **Shared (`src/components/shared/`)**:
  - Navigation/Chrome: `ScreenContainer.tsx` (27 consumers), `PatientBottomBar.tsx`, `FamilyBottomBar.tsx`, `NotificationBanner.tsx`, `RoutineCapsule.tsx`
  - Maps: `LeafletMapView.tsx` (hardened SRI/CSP WebView HTML), `MapErrorBoundary.tsx`, `MapFallback.tsx`, `MemberMarkerContent.tsx`
- **Note on Marketplace Supporting Modules Preserved**: `CaregiverSearchView.tsx` exports `CaregiverListing` (consumed by 6 files including `navigation.types.ts`, `CaregiverCard.tsx`, `relationshipService.ts`, `CaregiverContext.tsx`, `CaregiverDetailView.tsx`, `PatientCareTeamScreen.tsx`) and is retained as part of the deferred caregiver marketplace feature set.

---

## 2. Interactive Activities & Games (`src/activities/`, `src/games/`)

Consumed by `PatientActivitiesScreen`, `ActivityDetailScreen`, `ActivityPlayScreen`:
- `src/activities/activityData.ts` (canonical activity catalog & type map)
- Relaxing: `GratitudeActivity.tsx`, `MusicListenActivity.tsx`, `NatureSoundsActivity.tsx` (`expo-av` Web/Android/iOS cleanup)
- Workout: `ChairMarchExercise.tsx`, `ArmCirclesExercise.tsx`, `NeckRollsExercise.tsx`
- Games: `src/games/gameProps.ts`, `MemoryMatchGame.tsx` (uses `AuthorizedMemoryMedia` for genuine family portraits), `PicturePuzzleGame.tsx`, `WordFinderGame.tsx`

---

## 3. State Providers & Hooks

### 3.1 Context Providers (`src/context/`)
| Context | Mount Scope | Consumers | Role / Notes |
|---|---|---|---|
| `AuthContext.tsx` | `AppShell` | 46+ files | Firebase session, `/auth/provision`, `/users/me`, `activeRole`, `resolutionSeq` race guard, location & FCM lifecycle |
| `NotificationContext.tsx` | `AppShell` | `AppShell`, notification screens | Deduplicated Socket/FCM banner, server `/alerts/unread-count`, safe allowlisted navigation |
| `AlertContext.tsx` | `AppShell` | `CaregiverPatientDetailScreen`, `DashboardAlertsTab` | Account-rebound (`[authUserId]`) Socket alert listeners |
| `PatientTrackingContext.tsx` | `AppShell` | `PatientHomeScreen`, `CaregiverPatientDetailScreen`, `CaregiverPatientMapScreen` | Foreground location refresh/geofence state sync |
| `CaregiverContext.tsx` | `AppShell` | `useCaregiver` (7 files) | Assigned caregiver / patient care team state + socket updates |
| `TaskContext.tsx` | Role navigators | 8 files (`PatientHome`, `SharedPatientRoutines`, `DashboardHomeTab`, etc.) | Canonical routine definitions & daily occurrence completions |
| `PatientStateContext.tsx` | `CaregiverNavigator`, `FamilyNavigator` | Multi-patient awareness polling (`/awareness/my-patients`) |
| `FamilyContext.tsx` | `FamilyNavigator` | 20 files | Active Care Circle, patients list, owner/delegated permissions, real-time revocation resets |

### 3.2 Custom Hooks (`src/hooks/`)
- `useAuth.ts` (re-export of `AuthContext.useAuth`)
- `useCaregiver.ts` (re-export of `CaregiverContext.useCaregiver`)
- `usePatientCareMode.ts` (7 consumers — separates `care_mode`, `can_manage_own_routines`, `can_find_caregivers`, `location_sharing_enabled`, `has_active_care_circle`)
- `useCaregiverDashboard.ts` (`CaregiverDashboardScreen`)
- `useRoutineDefinitions.ts`, `useRoutineEditor.ts`, `useRoutinePermissions.ts` (Universal routine CRUD & Circle permissions)

---

## 4. Services, Theme, Utils & Assets

- **Services (`src/services/`)**: `apiClient.ts`, `authService.ts`, `userService.ts`, `routineService.ts`, `activityService.ts`, `memoryService.ts`, `careCircleService.ts`, `relationshipService.ts`, `careRequestService.ts`, `safetyService.ts`, `geofenceService.ts`, `locationService.ts`, `backgroundLocationService.ts`, `notificationService.ts`, `fcmTokenService.ts`, `expoPushService.ts`, `localAlarmService.ts`, `familyService.ts`, `assessmentService.ts`, `carePlanService.ts`, `socketClient.ts`.
- **Theme (`src/theme/`)**:
  - `ThemeContext.tsx` + `tokens.ts` (`lightColors`/`darkColors`, spacing, radius, font sizes, shadows)
  - `colors.ts` (`C`, `patientC`, `caregiverC`, `familyC` — light-only legacy palette still used by Caregiver & Discovery screens)
  - `fonts.ts` (`@expo-google-fonts/inter` `Inter_400Regular`–`Inter_800ExtraBold` + `F`)
- **Assets**: `src/assets/icons/NavIcons.tsx` (trimmed to 6 active icons: `IconHome`, `IconFamily`, `IconActivity`, `IconCare`, `IconDashboard`, `IconBell`). Empty `src/assets/images/` removed.
- **Constants & Utils**: `constants/caregiverDashboard.ts`, `constants/languages.ts`, `constants/routines.ts`; `utils/apiClientImport.ts`, `utils/caregiverDashboardUtils.ts`, `utils/dateUtils.ts`, `utils/deviceTelemetry.ts`, `utils/geofenceUtils.ts`, `utils/locationTask.ts`, `utils/mapConfig.ts`, `utils/routineMediaUri.ts`, `utils/routineUtils.ts`.
