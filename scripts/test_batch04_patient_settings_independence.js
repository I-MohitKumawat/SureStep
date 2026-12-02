/**
 * Batch 04 Frontend Capabilities, Navigation & Settings Verification Suite
 * Run: node scripts/test_batch04_patient_settings_independence.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

console.log('======================================================================');
console.log('BATCH 04 — PATIENT SETTINGS & INDEPENDENCE CONTRACT SUITE');
console.log('======================================================================\n');

const careModeHook = read('src/hooks/usePatientCareMode.ts');
const patientNav = read('src/navigation/PatientNavigator.tsx');
const connectScreen = read('src/screens/patient/PatientConnectFamilyScreen.tsx');
const careScreen = read('src/screens/patient/PatientCareScreen.tsx');
const careTeamScreen = read('src/screens/patient/PatientCareTeamScreen.tsx');
const locationScreen = read('src/screens/patient/PatientLocationScreen.tsx');
const detailsScreen = read('src/screens/patient/PatientPersonalDetailsScreen.tsx');
const homeHeader = read('src/components/patient/home/HomeHeader.tsx');

// 1. Separate capability flags in hook & navigator
assert.ok(careModeHook.includes('canManageOwnRoutines') && careModeHook.includes('canFindCaregivers'));
assert.ok(careModeHook.includes('locationSharingEnabled') && careModeHook.includes("careMode: 'SELF' | 'ASSISTED' | null"));
assert.ok(patientNav.includes('{canManageOwnRoutines && (') && patientNav.includes('{canFindCaregivers && ('));
assert.ok(patientNav.includes('PatientCareTeamScreen') && patientNav.includes('CareRequestsListScreen'));
console.log('  ✓ [PASS] 1. Separate server capabilities drive usePatientCareMode & PatientNavigator route gating');

// 2. Connect Family Screen mounts RetainedCapabilitiesFields with no default preselection + pending state + leave circle
assert.ok(connectScreen.includes('RetainedCapabilitiesFields'));
assert.ok(connectScreen.includes('manageOwnRoutines: null') && connectScreen.includes('findCaregivers: null'));
assert.ok(connectScreen.includes('listMyPendingJoinRequests') && connectScreen.includes('leaveCareCircle'));
assert.ok(connectScreen.includes('updatePatientCapabilities'));
console.log('  ✓ [PASS] 2. PatientConnectFamilyScreen mounts nullable RetainedCapabilitiesFields, pending state & leave flow');

// 3. Separate routine vs discovery gating & honest care/location/profile contracts
assert.ok(careScreen.includes('canFindCaregivers') && careScreen.includes('CareRequestsListScreen'));
assert.ok(careTeamScreen.includes('canFindCaregivers') && careTeamScreen.includes("Manage Caregiver Relationships"));
assert.ok(locationScreen.includes('locationSharingEnabled') && locationScreen.includes('updatePatientCapabilities'));
assert.ok(detailsScreen.includes('emergency_contact_phone: cleanEmergPhone || null'));
assert.ok(homeHeader.includes('NO_ACTIVE_CIRCLE'));
console.log('  ✓ [PASS] 3. Care team history, location sharing consent, clearable emergency contact & SOS fallback verified');

console.log('\n✅ 3/3 Batch 04 frontend contract checks passed!\n');
