# SureStep — Frontend UI/UX Audit (Phase 3)

This is a **diagnostic audit only** (no visual redesigns applied). Current routine screens/components, `WelcomeScreen.tsx`, and `PhoneAuthScreen.tsx` are documented as preserved baselines.

---

## 1. Executive Summary: Fragmented UI Systems Across Evolution Batches

`SureStep` currently mixes **four incompatible styling/theme approaches** side by side:
1. **Batch 01 Patient Home & Routines**: Uses NativeWind + `useTheme()` (`ThemeContext.tsx` / `tokens.ts`), *plus* direct hardcoded dark/light hexes (`#0E7A67`, `#6EE7B7`, `#FAF8F5`, `#121816`, `#FEF2F2`).
2. **Batches 02–08 Feature Kits**: Each domain owns a standalone miniature design system (`useActivityPalette`, `useMemoryPalette`, `useSettingsPalette`, `useFamilyPalette`, `useCirclePalette`, `useUpdatesPalette`) duplicating typography helpers (`FT`, `ActivityText`, `SettingsText`), card wrappers, buttons, and color tokens (`#655481` plum in Family vs `#0E7A67` teal in Patient).
3. **Caregiver & Discovery Legacy Stack**: Still relies on static light-only `src/theme/colors.ts` (`C.bg = '#F2F5F5'`, `C.surface = '#FFFFFF'`) and `StyleSheet.create(...)`, plus a partial NativeWind Ocean header on `CaregiverDashboardScreen` (`#D2F1F1`).
4. **Onboarding Screens**: Uses `OnboardingLayout.tsx` + `CareBackground.tsx` (sky-blue gradient waves, `bg-care-canvas`, hardcoded `bg-white` and `StatusBar barStyle="dark-content"`).

---

## 2. Specific Audit Findings

### 2.1 Why Patient Home Is Visually Inconsistent
- **Mixed visual hierarchy on `PatientHomeScreen.tsx`**:
  - `HomeHeader.tsx` places a `44x44` green rounded-square pulse badge (`#0E7A67`) + `"SureStep"` wordmark + red-tinted `"SOS"` pill button (`#FEF2F2` / `#381D20`).
  - Immediately below sits `PatientOrientation.tsx` (`rounded-[24px]` card with avatar, time greeting, sub-card `#E4F3EC` `"Today"` date block, and conditional `"Your memories"` chevron row).
  - `"Your routine"` is rendered as a bare `Text` heading outside any container, followed by `CurrentRoutineCard.tsx` (`rounded-[24px]` card, `#0E7A67` `"I've done this"` pill CTA), followed by `TodaySchedule.tsx` (compact white rows).
- **Hardcoded hex leakage alongside `useTheme()`**: `PatientHomeScreen` line 456 hardcodes `mode === 'dark' ? '#121816' : '#FAF8F5'` and `#0E7A67` on `RefreshControl` rather than reading `colors.background` / `colors.accent`. `HomeHeader`, `PatientOrientation`, `CurrentRoutineCard`, and `PatientBottomBar` each redefine local `dark ? '#6EE7B7' : '#0E7A67'` and `dark ? '#203E32' : '#E4F3EC'` constants.
- **Tab chrome mismatch across Patient Tabs**: `PatientBottomBar.tsx` switches between `PatientHomeScreen` (uses `HomeHeader` + `PatientOrientation`), `PatientFamilyScreen` (uses `HomeHeader` + `MemoryUI`), `PatientActivitiesScreen` (uses `ActivityUI`, no `HomeHeader`, has top-right Settings gear button), and `PatientCareScreen` (uses `PatientSettingsUI`, no `HomeHeader`).

### 2.2 Why Settings Is Accessible From Activities Instead of Home
- In `src/components/patient/home/HomeHeader.tsx` lines 11–13:
  `// Retained for backward compatibility. // Settings cog is no longer displayed.` (`showSettings?: boolean` is accepted in props and ignored).
- In `PatientHomeScreen.tsx` line 500, Settings was hidden inside an unlabeled tap on the user's **profile avatar** inside `PatientOrientation.tsx` (`accessibilityLabel="View settings and profile"`), which has no visual affordance suggesting "Settings".
- Meanwhile, `PatientActivitiesScreen.tsx` line 12 renders an explicit top-right `48x48` gear button (`Ionicons name="settings-outline"`) navigating to `PatientSettingsScreen`, and `PatientCareScreen.tsx` provides another row linking to `PatientSettingsScreen`. For a dementia patient, expecting them to go to **Activities** or know that tapping their photo opens **Settings** is counterintuitive.

### 2.3 Redundant or Low-Value Components on Dashboards
- **Caregiver Dashboard (`CaregiverDashboardScreen.tsx`)**:
  - `DashboardHeader.tsx` renders an inset teal banner card (`bg-[#D2F1F1]`) on **every** tab (`Home`, `Alerts`, `Settings`) displaying `"Hello, <First>"` / `"Notifications"` / `"Settings"` + role subtitle and tapping opens `CaregiverProfileEditScreen` — duplicating `ProfileSummaryCard.tsx` already inside `DashboardSettingsTab.tsx`!
  - Top header has a Bell icon navigating to `NotificationHistoryScreen` alongside an `"Alerts"` bottom tab (`CaregiverDashboardAlertsTab`) and an additional `CaregiverAlertFeedScreen`.
  - `CareRequestsCard.tsx` is rendered identically in **both** `CaregiverDashboardHomeTab.tsx` and `CaregiverDashboardAlertsTab.tsx`.
  - `DashboardOverview.tsx` occupies prominent top real estate to show only 2 numbers (`Patients under care`, `Safety alerts`), followed immediately by `UrgentAlertBanner.tsx` repeating alert urgency!
- **Family Dashboard (`FamilyHomeScreen.tsx`, `PatientOverviewScreen.tsx`, `FamilyCareScreen.tsx`)**:
  - `FamilyHomeScreen.tsx` duplicates almost every destination shown inside `PatientOverviewScreen.tsx`: `"Safety alerts" -> View alerts`, `"Today's routines" -> View all`, `"Manage care"` rows (`Patient overview`, `Routines`, `Location & safety`, `Safe Zones`, `Find a caregiver`), and `"A little moment, together"` Memories CTA — forcing users to scan two nearly identical link hubs.
  - `FamilyPeopleScreen.tsx` and `CareCircleManageScreen.tsx` overlap heavily on Care Circle member/invite/permission entry points.

### 2.4 Excessive Text in the Family Interface
- `FamilyUI.tsx` (`FamilyPage`, `FamilyCard`, `FamilyNotice`) encourages verbose stacked explanatory copy, caveats, and long subtitles across cards:
  - Example (`FamilyHomeScreen.tsx`): `"CARE CIRCLE"` label -> Circle name -> `"Circle members"` -> `"X connected patients"` -> `"No open alerts reported"` + `"This does not confirm the patient's current safety or location."` -> `"Managing care for"` selector -> `"X of Y done"` + `"Daily routine progress"` -> `"A little moment, together"` + `"Photos and messages for <Name>."` -> `"Manage care"` card.
  - Example (`FamilyCareScreen.tsx`): `"Your account's care connections. Patient assignments are managed in Care Circle."` explanatory banner inside the team card plus `"No Circle currently listed" / "If you already joined a Circle, refresh to check your connection."`
  - Dense inline JSX formatting (single-line dense markup across several Batch 06–08 files) also increases card-to-whitespace ratio, leaving screens overly tall on mobile viewports.

### 2.5 Old / Outdated Screens Missed During Batches 01–09
The following active screens still use the pre-Batch static UI (`src/theme/colors.ts`, `StyleSheet.create`, legacy headers/badges) instead of NativeWind + `ThemeContext`:
- **Caregiver stack (nearly entire role untouched by theme/design tokens)**:
  - `CaregiverPatientDetailScreen.tsx` + `DashboardHomeTab.tsx`, `DashboardAlertsTab.tsx`, `DashboardManageTab.tsx`, `DashboardActionSection.tsx`, `dashboardStyles.ts` (`DashboardBottomBar` & top tabs mixed NativeWind + Ocean hex `#254D51`, `#D2F1F1`)
  - `CaregiverAlertFeedScreen.tsx` (static `C.`, emojis `'🆘 SOS Emergency'`)
  - `CaregiverPatientMapScreen.tsx` (108 hardcoded hexes!) & `CaregiverPatientLocationEditScreen.tsx` (44 hardcoded hexes, old Safe Zone editing model)
  - `CaregiverAssessmentViewScreen.tsx` & `CaregiverAssessmentScreen.tsx` (old 5-step card form, static `C.`, includes unstyled raw SVGs instead of shared icon kit)
  - `CaregiverCareCircleScreen.tsx` (56 hardcoded hexes)
  - `CaregiverProfileEditScreen.tsx` & `CaregiverSettingsScreen.tsx`
- **Discovery / Care Request stack (shared by Patient & Family)**:
  - `CareDiscoveryScreen.tsx`, `CaregiverProfileScreen.tsx`, `CaregiverDetailView.tsx`, `CaregiverSearchView.tsx`, `CareRequestScreen.tsx`, `CareRequestsListScreen.tsx`, `CareRequestDetailScreen.tsx` (20–60 hardcoded hexes per file, zero dark-mode support).
- **Shared Profile & Dev Tooling**:
  - `src/screens/shared/PatientProfileScreen.tsx` (1,249-line pre-Batch-06 screen still mounted for Caregivers & Patient stack, still using static `C.`, legacy assessment UI, and an editable profile modal whereas Family migrated to read-only `FamilyPatientProfileScreen`).
  - `src/screens/shared/NotificationTestScreen.tsx` (`__DEV__` only, static `C.`).

### 2.6 Hardcoded Light-Theme Colors & Ignored System / Dark Theme in Onboarding
- **Hardcoded light-theme screens**: Every file listed in Section 2.5 uses `src/theme/colors.ts` (`#F2F5F5`, `#FFFFFF`, `#F9FAFB`) or raw hex values (`#254D51`, `#D2F1F1`, `#FAF8F5`) and fails to respond to `ThemeContext` dark mode.
- **Onboarding ignores system/dark theme**:
  - `src/components/onboarding/OnboardingLayout.tsx` hardcodes `className="flex-1 bg-care-canvas"`, `<StatusBar barStyle="dark-content" />`, `bg-white`, `#254D51`, and light sky `CareBackground` SVGs with zero `useTheme()` integration.
  - All 23 onboarding step files (`RoleSelectionScreen`, `patient-onboarding/Step1`–`Step9`, `family-onboarding/Step1`–`Step5`, `caregiver-onboarding/Step1`–`Step9`), `OptionCard.tsx`, `MultiSelectChips.tsx`, and `MedicationModal.tsx` hardcode light surface hexes (`#FFFFFF`, `#FAF8F5`, `#161E1C`).
  - *(Note: `WelcomeScreen.tsx` and `PhoneAuthScreen.tsx` keep their intentional light sky-blue / dark plum brand designs as requested.)*

### 2.7 Inconsistent Cards, Buttons, Inputs, Headers, Icons, Typography & Spacing
- **Cards**: Border radii vary from `rounded-[14px]` / `rounded-[16px]` (`DashboardCard`, `RoutineCard`) to `rounded-[20px]` (`FamilyCard`, `DashboardHeader`) to `rounded-[24px]` (`PatientOrientation`, `CurrentRoutineCard`, `AuthUI`).
- **Buttons**: `ActivityButton`, `FamilyButton`, `AuthButton`, `SettingsButton`, `CircleUI` button, `CurrentRoutineCard` custom `Pressable` pill (`rounded-full min-h-[58px]`), and Caregiver `StyleSheet` touchables all define different heights (`44px`, `48px`, `50px`, `52px`, `58px`), radii (`12px`–`full`), and disabled opacities.
- **Headers**: Mix of custom bare `<View>` + back arrow (`Caregiver*`, `CareDiscovery*`), `HomeHeader` (brand + SOS pill), `ActivityText` header (with gear), `FamilyPage` (`24px` title + `FamilyIconButton` `46x46`), and `ScreenContainer` edge padding inconsistencies (some callers zero `paddingHorizontal: 0`, others keep `16px`).
- **Icons**: Mix of custom SVGs (`NavIcons.tsx`), `Ionicons`, `Feather`, inline `react-native-svg` `<Path>`s (`CaregiverAssessmentScreen`, `PatientBottomBar`), and emoji glyphs (`CaregiverAlertFeedScreen` `'🆘'`, `CareRequestScreen`).
- **Typography & Spacing**: `Inter_*` font families are used across modern batches, but Caregiver (`CARD_CLASS`), Discovery, and Onboarding use different type ramps (e.g. `11px` labels in `DashboardOverview`, `12px`–`26px` in `FamilyUI`, `23px`/`26px` large print on Patient Home) and inconsistent horizontal padding (`16px` vs `20px` vs `24px`).

### 2.8 Missing Loading, Empty & Error States
- `ActivityDetailScreen.tsx`: Static catalog lookup, no fallback error state if an invalid `activityId` param is passed (only relies on screen caller).
- `RoleSelectionScreen.tsx` & Onboarding steps (`Step1`–`Step8`): No loading/retry boundary if Firebase session/network degrades mid-step until final Review submission.
- `CreateCareCircleScreen.tsx` & `PatientSafeZoneEditorScreen.tsx`: Handle submit errors inline, but lack initial loading guard if `FamilyContext` / circle context is still hydrating outside stack guard.
- `CaregiverPatientDetailScreen.tsx` + `CaregiverProfileEditScreen.tsx` + `CaregiverAssessmentScreen.tsx`: Alert-popup-driven error handling (`Alert.alert`) rather than persistent inline retry banners (`ErrorState`).
- `PatientCareScreen.tsx` & `PatientSettingsScreen.tsx`: Rely on `SettingsNotice` / partial inline spinners without a unified skeleton/loading + retry error banner pattern.
- `CaregiverPatientMapScreen.tsx` / `CaregiverPatientLocationEditScreen.tsx`: Show loading spinner, but lack a structured empty-state card when WebView tiles fail or patient location sharing is toggled off (`MapFallback` only handles native/disabled map flag, while disabled sharing needs clearer empty-state UI parity).
