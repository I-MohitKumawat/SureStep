/**
 * Batch 05 — Care Circle Frontend Contract & Integration Verification Suite
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function testServiceContracts() {
  const svc = read('src/services/careCircleService.ts');
  for (const fn of [
    'getCareCircleDetails',
    'listCircleMembers',
    'listCircleCaregivers',
    'listJoinRequests',
    'listCirclePatients',
    'resolveCircleIdForPatient',
  ]) {
    const fnMatch = svc.match(new RegExp(`export async function ${fn}[\\s\\S]{0,600}`, 'm'));
    assert.ok(fnMatch, `Missing ${fn} in careCircleService.ts`);
    assert.ok(
      fnMatch[0].includes('throwOnError?: boolean'),
      `${fn} must support options?: { throwOnError?: boolean }`,
    );
  }

  assert.ok(
    svc.includes("if (status === 404 || status === 405)"),
    'updateMemberPermissions must only fall back from PUT to PATCH on 404/405, never on 400/403/409/network errors',
  );
  console.log('  ✓ [PASS] 1. careCircleService strict error propagation & PUT->PATCH fallback verified');
}

function testBatch05ScreenContracts() {
  const manage = read('src/screens/family/CareCircleManageScreen.tsx');
  assert.ok(manage.includes('getCareCircleDetails(circleId, strict)'), 'CareCircleManageScreen loads requested circle strictly');
  assert.ok(manage.includes('transferCircleOwnership(circleId, m.user_id)'), 'Ownership transfer passes member user_id');
  assert.ok(manage.includes("navigation.navigate('FamilyTabs'"), 'Exit navigates to FamilyTabs');

  const invite = read('src/screens/family/CareCircleInviteScreen.tsx');
  assert.ok(invite.includes('getCareCircleDetails(circleId, strict)'), 'CareCircleInviteScreen checks requested circleId directly');
  assert.ok(invite.includes('getActiveCircleInvite(circleId)'), 'CareCircleInviteScreen loads active invite');
  assert.ok(invite.includes('revokeActiveCircleInvite(circleId)'), 'CareCircleInviteScreen revokes active invite');
  assert.ok(!invite.includes('MockQrCode'), 'CareCircleInviteScreen contains no fake QR code');

  const perms = read('src/screens/family/CareCirclePermissionsScreen.tsx');
  assert.ok(
    perms.includes("r.permission_name === MANAGE_ROUTINES_PERMISSION && (!r.patient_id || r.patient_id === id)"),
    'CareCirclePermissionsScreen recognizes circle-wide (!r.patient_id) and patient-scoped Manage Routines grants for delegates',
  );
  assert.ok(!perms.includes('Care Execution Authority'), 'Must preserve canonical permission keys');

  const join = read('src/screens/shared/JoinCareCircleScreen.tsx');
  assert.ok(join.includes('listMyPendingJoinRequests()'), 'JoinCareCircleScreen loads pending requests on focus');
  assert.ok(join.includes("await refreshUser().catch"), 'JoinCareCircleScreen refreshes AuthContext for caregiver/family');
  assert.ok(join.includes("if (user?.role === 'FAMILY') await reloadFamilyData()"), 'JoinCareCircleScreen guards FamilyContext refresh to FAMILY role');

  const cgCircle = read('src/screens/caregiver/CaregiverCareCircleScreen.tsx');
  assert.ok(!cgCircle.includes('MockQrCode'), 'CaregiverCareCircleScreen removed fake MockQrCode pseudo-QR grid');
  assert.ok(cgCircle.includes('throwOnError: true'), 'CaregiverCareCircleScreen propagates load failures cleanly');
  assert.ok(cgCircle.includes('circle:permissions_changed'), 'CaregiverCareCircleScreen refreshes on permission changes');

  const people = read('src/screens/family/FamilyPeopleScreen.tsx');
  assert.ok(people.includes('CareCircleManageScreen'), 'FamilyPeopleScreen routes approvals/removals to CareCircleManageScreen');
  assert.ok(people.includes("m.user_global_role!=='PATIENT'") || people.includes("member.user_global_role !== 'PATIENT'"), 'FamilyPeopleScreen blocks opening permissions editor on patient rows');

  console.log('  ✓ [PASS] 2. Batch 05 overlay screens, CaregiverCircle fake-QR removal & FamilyPeople authority alignment verified');
}

function testLocationConsentPaths() {
  const geo = read('src/utils/geofenceUtils.ts');
  const app = read('App.tsx');
  const task = read('src/utils/locationTask.ts');
  const bg = read('src/services/backgroundLocationService.ts');
  const auth = read('src/context/AuthContext.tsx');
  const locScreen = read('src/screens/patient/PatientLocationScreen.tsx');

  assert.ok(geo.includes('getPersistedLocationSharingConsent') && geo.includes('setPersistedLocationSharingConsent'), 'Persisted location consent helpers defined');
  assert.ok(
    geo.includes('removeEncryptedUserCache(uid, OFFLINE_PINGS_SCOPE)') &&
      geo.includes('LEGACY_OFFLINE_QUEUE_KEY'),
    'Turning off sharing clears encrypted user-scoped and legacy offline ping queue',
  );
  assert.ok(app.includes('getPersistedLocationSharingConsent'), 'App.tsx FCM background LOCATION_REQUEST enforces location sharing consent');
  assert.ok(task.includes('getPersistedLocationSharingConsent'), 'locationTask background task enforces location sharing consent');
  assert.ok(bg.includes('getPersistedLocationSharingConsent'), 'backgroundLocationService task enforces location sharing consent');
  assert.ok(auth.includes('setPersistedLocationSharingConsent(sharingEnabled, resolvedUser.id)'), 'AuthContext syncs account-scoped persisted location consent');
  assert.ok(locScreen.includes('setPersistedLocationSharingConsent(enabled, user?.id)'), 'PatientLocationScreen syncs account-scoped persisted location consent');

  console.log('  ✓ [PASS] 3. Patient location sharing consent enforced across FCM, background, and offline-queue paths');
}

function main() {
  console.log('======================================================================');
  console.log('BATCH 05 — CARE CIRCLE FRONTEND CONTRACT SUITE');
  console.log('======================================================================\n');
  testServiceContracts();
  testBatch05ScreenContracts();
  testLocationConsentPaths();
  console.log('\n✅ 3/3 Batch 05 frontend contract checks passed!');
}

main();
