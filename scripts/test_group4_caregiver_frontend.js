/**
 * SureStep — scripts/test_group4_caregiver_frontend.js
 * Static & contract regression checks for Group 4 Caregiver Functionality UI & state.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function run() {
  console.log('======================================================================');
  console.log('GROUP 4 — CAREGIVER FUNCTIONALITY FRONTEND REGRESSION SUITE');
  console.log('======================================================================');

  // 1. Caregiver onboarding keeps private default & lets user choose post-save path
  const onboarding = read('src/screens/auth/caregiver-onboarding/CaregiverOnboardingScreen.tsx');
  assert.match(onboarding, /directory_visible_consent:\s*false/);
  assert.match(onboarding, /Set up professional listing/);
  assert.match(onboarding, /Continue privately/);
  console.log('  ✓ [PASS] 1. Caregiver onboarding defaults directory consent OFF with explicit post-onboarding choice');

  // 2. Profile editor readiness checklist & bio min counter
  const profEdit = read('src/screens/caregiver/CaregiverProfileEditScreen.tsx');
  assert.match(profEdit, /aboutMe\.trim\(\)\.length/);
  assert.match(profEdit, /Directory readiness/i);
  assert.match(profEdit, /useFocusEffect/);
  assert.match(profEdit, /dirtyRef/);
  console.log('  ✓ [PASS] 2. CaregiverProfileEditScreen includes readiness checklist, live bio counter, and dirty-safe focus refresh');

  // 3. Dashboard multi-circle & workspace states
  const dashHook = read('src/hooks/useCaregiverDashboard.ts');
  const dashUi = read('src/screens/caregiver/CaregiverDashboardScreen.tsx');
  assert.match(dashHook, /listMyCareCircles/);
  assert.match(dashHook, /listMyPendingJoinRequests/);
  assert.match(dashHook, /PENDING_JOIN/);
  assert.match(dashHook, /AWAITING_ASSIGNMENT/);
  assert.match(dashUi, /consumePostOnboardingRoute/);
  assert.match(dashUi, /Create a Care Circle/);
  assert.match(dashUi, /selectedCircleId/);
  console.log('  ✓ [PASS] 3. CaregiverDashboard supports multi-circle selection and distinct workspace states');

  // 4. Shared Circle routes in CaregiverNavigator & PatientSafeZones ownership check
  const cgNav = read('src/navigation/CaregiverNavigator.tsx');
  for (const route of [
    'CreateCareCircleScreen',
    'CareCircleManageScreen',
    'CareCircleInviteScreen',
    'CareCirclePermissionsScreen',
    'PatientSafeZonesScreen',
    'PatientSafeZoneEditorScreen',
  ]) {
    assert.ok(cgNav.includes(route), `CaregiverNavigator missing ${route}`);
  }
  const szScreen = read('src/screens/family/PatientSafeZonesScreen.tsx');
  const szEditor = read('src/screens/family/PatientSafeZoneEditorScreen.tsx');
  assert.match(szScreen, /getCareCircleDetails/);
  assert.match(szEditor, /getCareCircleDetails/);
  console.log('  ✓ [PASS] 4. CaregiverNavigator registers shared Care Circle & Safe Zone screens with owner resolution');

  // 5. CareCircleManageScreen relationship, assignment, agreement & transfer UI
  const manage = read('src/screens/family/CareCircleManageScreen.tsx');
  assert.match(manage, /establishCaregiverRelationship/);
  assert.match(manage, /assignCaregiverToPatient/);
  assert.match(manage, /revokeCaregiverAssignment/);
  assert.match(manage, /proposeOwnerCareAgreement/);
  assert.match(manage, /transferCircleOwnership/);
  assert.match(manage, /clinical_access_allowed/);
  console.log('  ✓ [PASS] 5. CareCircleManageScreen exposes relationships, explicit assignment picker, owner agreements & transfer');

  // 6. Patient agreement & capability UI + NotificationContext routing
  const patConn = read('src/screens/patient/PatientConnectFamilyScreen.tsx');
  assert.match(patConn, /approveOwnerCareAssignment/);
  assert.match(patConn, /respondOwnerCareAgreement/);
  assert.match(patConn, /revokeOwnerCareAgreement/);
  assert.match(patConn, /respondCapabilityChangeRequest/);

  const notif = read('src/context/NotificationContext.tsx');
  assert.match(notif, /AGREEMENT/);
  assert.match(notif, /CareCircleManageScreen/);
  assert.match(notif, /CaregiverCareCircleScreen/);

  const reqDetail = read('src/screens/shared/CareRequestDetailScreen.tsx');
  assert.match(reqDetail, /establishCaregiverRelationship/);
  assert.match(reqDetail, /Add to Care Circle/);

  console.log('  ✓ [PASS] 6. Patient agreements, Care Request onboarding & notification routing verified');
  console.log('\n✅ GROUP 4 FRONTEND CONTRACT SUITE PASSED');
}

run();
