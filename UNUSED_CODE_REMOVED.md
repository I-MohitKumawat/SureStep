# SureStep — Unused Code Removed (Phase 2)

**Branch:** `new-feature`  
**Commit SHA (Cleanup):** `88ab0e210ce4c808c4aca92062b73b92d9a716e9`  
**Recoverable Checkpoint Branch (Pre-Cleanup):** `checkpoint/pre-frontend-cleanup` (`fd17d871618627f109b6ab3b23a825482e01316c`; `main` untouched at `c948737`)  
**Uncommitted Changes at Export Time:** 6 untracked report files (`ACTIVE_SCREENS.md`, `NAVIGATION_MAP.md`, `COMPONENT_INVENTORY.md`, `UNUSED_CODE_REMOVED.md`, `UI_AUDIT.md`, `BACKEND_CONTRACTS.md`). Phase 2 cleanup itself was committed in `88ab0e210ce4c808c4aca92062b73b92d9a716e9` (`20 files changed, 14 insertions(+), 4411 deletions(-)`).

---

## 1. Confirmed Unused Files & Empty Directories Removed

| Removed Path | Classification | Exact Verification & Removal Rationale |
|---|---|---|
| `src/components/shared/CareBackground copy.tsx` | Accidental duplicate copy | 0 static imports, 0 dynamic imports, 0 string references anywhere in `src/` or `scripts/`. Exact leftover duplicate of `CareBackground.tsx`. |
| `src/screens/auth/ProfileSetupScreen.tsx` | Retired legacy onboarding screen | 0 callers; already removed from `AuthNavigator.tsx` in Batch 09 (`test_batch09_auth_onboarding.js` explicitly verifies its absence from `AuthNavigator`). Route entry `ProfileSetupScreen` also removed from `AuthStackParams`. |
| `src/screens/patient/PatientStoriesScreen.tsx` | Unimplemented placeholder stub | 16-line `"Coming soon"` placeholder; 0 navigation callers in `src/`, `NotificationContext`, or deep links. Superseded by Batch 03 Activities. |
| `src/screens/patient/PatientGamesScreen.tsx` | Pre-Batch-03 legacy screen | 0 external callers navigate to `PatientGamesScreen`; superseded by `PatientActivitiesScreen` -> `ActivityDetailScreen` -> `ActivityPlayScreen` + `src/games/*`. |
| `src/screens/patient/PatientWorkoutScreen.tsx` | Pre-Batch-03 legacy screen | 0 external callers navigate to `PatientWorkoutScreen`; superseded by `PatientActivitiesScreen` -> `src/activities/workout/*`. |
| `src/screens/patient/PatientRelaxingScreen.tsx` | Pre-Batch-03 legacy screen | 0 external callers navigate to `PatientRelaxingScreen`; superseded by `PatientActivitiesScreen` -> `src/activities/relaxing/*`. |
| `src/components/shared/AiAssistantFab.tsx` | Orphaned legacy component | Imported ONLY by the 3 removed pre-Batch-03 legacy screens (`PatientGamesScreen`, `PatientWorkoutScreen`, `PatientRelaxingScreen`). `PatientBottomBar` and active screens do not mount `AiFab`. |
| `src/screens/patient/PatientAiScreen.tsx` | Orphaned legacy mock screen | Reachable ONLY from `AiAssistantFab.tsx`; contained static hardcoded clinical Q&A text (e.g. hardcoded BPM/meds/sleep) with no backend integration or notification/deep-link callers. |
| `src/context/CognitionContext.tsx` | Unused stub provider | Explicit `// STATUS: STUB` no-op provider wrapping `PatientNavigator`; 0 `useCognition()` consumers anywhere in `src/`. Backend `/api/v1/cognition` routes are also deprecated (`410`). |
| `src/context/VoiceContext.tsx` | Unused stub provider | Explicit `// STATUS: STUB` no-op provider wrapping `PatientNavigator`; 0 `useVoice()` consumers anywhere in `src/`. |
| `src/context/FamiliarityContext.tsx` | Unused stub provider | Explicit `// STATUS: STUB` no-op provider wrapping `PatientNavigator`; 0 `useFamiliarity()` consumers anywhere in `src/`. |
| `src/screens/caregiver/CaregiverPatientAlertsScreen.tsx` | Unreachable duplicate alert screen | Registered in `CaregiverNavigator.tsx`, but 0 callers anywhere navigate to `'CaregiverPatientAlertsScreen'` (per-patient alerts live in `DashboardAlertsTab` inside `CaregiverPatientDetailScreen`, and cross-patient alerts use `CaregiverAlertFeedScreen`). |
| `src/assets/images/` *(dir)* | Empty directory | Contained 0 files. |
| `src/utils/profile/` *(dir)* | Empty directory | Contained 0 files. |

---

## 2. Navigator, Type, Asset & Unused Import Cleanups

- `src/navigation/PatientNavigator.tsx`: Unmounted `<FamiliarityProvider>`, `<CognitionProvider>`, and `<VoiceProvider>` wrappers around `<TaskProvider>` + `<PatientStack>`, and removed `<Stack.Screen>` registrations for `PatientGamesScreen`, `PatientStoriesScreen`, `PatientWorkoutScreen`, `PatientRelaxingScreen`, and `PatientAiScreen`.
- `src/navigation/CaregiverNavigator.tsx`: Removed `<Stack.Screen>` registration for `CaregiverPatientAlertsScreen`.
- `src/navigation/FamilyNavigator.tsx`: Removed uncalled duplicate alias `<Stack.Screen name="CaregiverSearchScreen">` (`CareDiscoveryScreen` is the canonical registered route).
- `src/types/navigation.types.ts`: Removed retired/removed keys (`ProfileSetupScreen`, `PatientGamesScreen`, `PatientStoriesScreen`, `PatientWorkoutScreen`, `PatientRelaxingScreen`, `PatientAiScreen`, `CaregiverPatientAlertsScreen`, `CaregiverSearchScreen`) and unused `UserRoleType` import.
- `src/assets/icons/NavIcons.tsx`: Removed unused `G`/`Line` SVG imports and 22 unreferenced legacy icon exports (`IconCareTeam`, `IconPatients`, `IconSettings`, `IconGames`, `IconWorkout`, `IconRelaxing`, `IconMatchPairs`, `IconWordSearch`, `IconJigsaw`, `IconSitStep`, `IconSpinStrengthen`, `IconNeckRelief`, `IconMusicListen`, `IconMeditation`, `IconBreathing`, `IconUser`, `IconGlobe`, `IconLocationPin`, `IconSignOut`, `IconTrash`, plus `IconSearch` and `IconProfile` left unreferenced after removing pre-Batch-03 screens). Retained all 6 active icons (`IconHome`, `IconFamily`, `IconActivity`, `IconCare`, `IconDashboard`, `IconBell`).
- `src/screens/patient/PatientHomeScreen.tsx`: Removed unused `apiClient` import.
- `src/types/api.types.ts`: Removed unused `AvailabilityType` and `PaymentStatus` type imports.

---

## 3. Intentionally Preserved Code (Verified Before Keeping)

1. **Deferred Caregiver Marketplace & Requests**: Retained `CareDiscoveryScreen`, `CaregiverProfileScreen`, `CaregiverSearchView` (provides `CaregiverListing` type), `CaregiverDetailView`, `CareRequestScreen`, `CareRequestDetailScreen`, `CareRequestsListScreen`, `src/components/discovery/*`, `CaregiverContext`, and `careRequestService`.
2. **Conditionally Used Screens**: Retained `NotificationTestScreen.tsx` (reachable in `__DEV__` mode from `NotificationHistoryScreen`) and capability-gated `SharedPatientRoutinesScreen`, `PatientSelfRoutineEditorScreen`, `CareDiscoveryScreen`, `CareRequestScreen`.
3. **Active Caregiver Assessment / Care Plan Workflows**: Retained `CaregiverAssessmentScreen`, `CaregiverAssessmentViewScreen`, `assessmentService`, `carePlanService`, and `screens/shared/PatientProfileScreen` because they are actively linked from `CaregiverPatientDetailScreen` and backed by `/api/v1/assessments` and `/api/v1/care-plans`.
4. **Convenience Hooks**: Retained `src/hooks/useAuth.ts` (22 consumers), `src/hooks/useCaregiver.ts` (7 consumers), and `src/utils/apiClientImport.ts` (used by background geolocation utility `geofenceUtils.ts`).
5. **Visual Identity Preserved**: No edits were made to `WelcomeScreen.tsx`, `PhoneAuthScreen.tsx`, or any Routine UI/editor components.
