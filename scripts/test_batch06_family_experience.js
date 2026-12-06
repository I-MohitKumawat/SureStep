/**
 * Batch 06 — Family Experience Frontend Contract & Isolation Verification Suite
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function testFamilyContextAndSafetyService() {
  const ctx = read('src/context/FamilyContext.tsx');
  assert.ok(ctx.includes('listMyCareCircles({ throwOnError: true })'), 'FamilyContext must load circles strictly');
  assert.ok(ctx.includes('listCircleMembers(currentCircle.id, { throwOnError: true })'), 'FamilyContext must load members strictly');
  assert.ok(ctx.includes('listCirclePatients(currentCircle.id, { throwOnError: true })'), 'FamilyContext must load patients strictly');
  assert.ok(!ctx.includes('(currentCircle as any).members'), 'FamilyContext must not fall back to stale embedded members');
  assert.ok(!ctx.includes('(currentCircle as any).patients'), 'FamilyContext must not fall back to stale embedded patients');
  assert.ok(ctx.includes('contextError'), 'FamilyContext must expose contextError');
  assert.ok(ctx.includes("'Manage Routines'"), 'FamilyContext owner permissions must include Manage Routines');
  assert.ok(ctx.includes("socket.emit('leave:patient', patientId)"), 'FamilyContext must emit leave:patient on cleanup');
  const relListenerMatches = ctx.match(/relationship:change/g) || [];
  assert.strictEqual(relListenerMatches.length, 1, 'FamilyContext must register relationship:change once (no duplicate listeners)');

  const safety = read('src/services/safetyService.ts');
  assert.ok(safety.includes('if (!Array.isArray(rows))'), 'listCircleSafetyAlerts must reject non-array payloads');
  assert.ok(safety.includes('sharing_enabled: false'), 'fetchPatientTelemetry must preserve sharing_enabled: false');

  console.log('  ✓ [PASS] 1. FamilyContext strict isolation, single socket listener & safetyService contracts verified');
}

function testBatch06ScreensAndNavigation() {
  const nav = read('src/navigation/FamilyNavigator.tsx');
  assert.ok(
    nav.includes('<Stack.Screen name="PatientProfileScreen" component={FamilyPatientProfileScreen} />'),
    'FamilyNavigator must route PatientProfileScreen to FamilyPatientProfileScreen',
  );

  const home = read('src/screens/family/FamilyHomeScreen.tsx');
  assert.ok(
    home.includes('contextError?<FamilyNotice title="Care Circle unavailable"') ||
      home.includes('contextError&&!activeCircle'),
    'FamilyHomeScreen must surface contextError instead of fake State A',
  );
  assert.ok(home.includes("a.status!=='RESOLVED'"), 'FamilyHomeScreen must exclude RESOLVED alerts from open alerts');
  assert.ok(home.includes("r.status!=='CANCELLED'"), 'FamilyHomeScreen must exclude CANCELLED routines from counts');

  const overview = read('src/screens/family/PatientOverviewScreen.tsx');
  assert.ok(overview.includes('sharing_enabled===false'), 'PatientOverviewScreen handles disabled location sharing explicitly');
  assert.ok(overview.includes("a.patient_id===patientId&&a.status!=='RESOLVED'"), 'PatientOverviewScreen scopes alerts to route patientId');

  const care = read('src/screens/family/FamilyCareScreen.tsx');
  assert.ok(care.includes('/relationships/my-caregivers'), 'FamilyCareScreen queries canonical caregivers endpoint');
  assert.ok(care.includes("hasPermission('Search/Request Caregivers')"), 'FamilyCareScreen gates discovery on canonical permission');
  assert.ok(!care.includes("navigate('CaregiverProfileScreen'"), 'FamilyCareScreen withholds unscoped caregiver detail navigation');

  const people = read('src/screens/family/FamilyPeopleScreen.tsx');
  assert.ok(people.includes("m.user_global_role!=='PATIENT'"), 'FamilyPeopleScreen excludes patients from permission editor navigation');
  assert.ok(people.includes('CareCircleManageScreen'), 'FamilyPeopleScreen routes approvals/removals to CareCircleManageScreen');

  const profile = read('src/screens/family/FamilyPatientProfileScreen.tsx');
  assert.ok(profile.includes('getPatientProfile(patientId)'), 'FamilyPatientProfileScreen uses GET /profiles/patient/:id');
  assert.ok(profile.includes('Read only'), 'FamilyPatientProfileScreen clearly stays read-only');
  assert.ok(!profile.includes('upsertPatientProfile') && !profile.includes('/cognition') && !profile.includes('/assessments'), 'No patient write or legacy cognition APIs in FamilyPatientProfileScreen');

  const settings = read('src/screens/family/FamilySettingsScreen.tsx');
  assert.ok(settings.includes("navigation.navigate('NotificationSettingsScreen')"), 'FamilySettingsScreen routes to canonical NotificationSettingsScreen');
  assert.ok(!settings.includes('/notifications/settings'), 'FamilySettingsScreen must not call obsolete /notifications/settings');
  assert.ok(settings.includes('whatsapp_number:whatsapp.trim()||null'), 'FamilySettingsScreen supports clearing optional whatsapp_number with null');

  const ui = read('src/components/family/FamilyUI.tsx');
  assert.ok(ui.includes('scoped=result?.key===key?result:null'), 'useFamilyRead discards late responses from previous scope keys');

  console.log('  ✓ [PASS] 2. Batch 06 screens, FamilyPatientProfile read-only policy & UI scoping verified');
}

function main() {
  console.log('======================================================================');
  console.log('BATCH 06 — FAMILY EXPERIENCE FRONTEND CONTRACT SUITE');
  console.log('======================================================================\n');
  testFamilyContextAndSafetyService();
  testBatch06ScreensAndNavigation();
  console.log('\n✅ 2/2 Batch 06 frontend contract checks passed!');
}

main();
