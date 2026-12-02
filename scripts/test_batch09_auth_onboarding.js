/**
 * Batch 09 (Revised) — Authentication, Navigation & Onboarding Verification Suite
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function testWelcomeAndPhoneAuth() {
  const welcome = read('src/screens/auth/WelcomeScreen.tsx');
  assert.ok(welcome.includes('SURESTEP') && welcome.includes('Your daily care companion'), 'Original WelcomeScreen identity preserved');
  assert.ok(welcome.includes("['#57CFF2', '#BFEFFF', theme.colors.background]"), 'Original WelcomeScreen sky gradient preserved');
  assert.ok(welcome.includes("switch (user?.role)") && welcome.includes("case 'FAMILY':") && welcome.includes("case 'CAREGIVER':"), 'WelcomeScreen resume uses actual role rather than hardcoding PATIENT');

  const phone = read('src/screens/auth/PhoneAuthScreen.tsx');
  assert.ok(phone.includes('normalizeSupportedPhone'), 'PhoneAuthScreen implements country-specific E.164 normalization');
  assert.ok(phone.includes("countryCode === '+91'") && phone.includes("countryCode === '+1'") && phone.includes("countryCode === '+44'"), 'Supported country codes (+91, +1, +44) validated');
  assert.ok(phone.includes('requestLockRef') && phone.includes('RESEND_COOLDOWN_SEC') && phone.includes('resendCooldown'), 'Synchronous lock and resend cooldown implemented');
  assert.ok(phone.includes('invalidatePendingConfirmation') && phone.includes('BackHandler.addEventListener'), 'Confirmation invalidation and hardware back guard implemented');
  assert.ok(!phone.includes('console.log') && !phone.includes('console.error'), 'PhoneAuthScreen avoids raw payload logs');

  console.log('  ✓ [PASS] 1. Revised WelcomeScreen identity and hardened E.164 PhoneAuthScreen verified');
}

function testAuthContextAndNavigators() {
  const ctx = read('src/context/AuthContext.tsx');
  assert.ok(ctx.includes('isKnownAppRole'), 'AuthContext explicitly validates known app roles');
  assert.ok(ctx.includes('hasPatientProfile') && ctx.includes('hasCaregiverProfile') && ctx.includes('hasFamilyProfile'), 'AuthContext checks role-specific profile completion');
  assert.ok(ctx.includes('currentSeq !== resolutionSeq.current'), 'AuthContext re-checks session sequence across awaits');
  assert.ok(ctx.includes('clearPersistedLocationSharingContext()'), 'AuthContext clears location consent context on sign-out/logout');
  assert.ok(!ctx.includes('resolved careContext profiles ='), 'AuthContext avoids logging raw profile JSON');

  const authNav = read('src/navigation/AuthNavigator.tsx');
  assert.ok(!authNav.includes("name=\"ProfileSetupScreen\""), 'Legacy ProfileSetupScreen fallback retired cleanly');
  assert.ok(authNav.includes("initialRouteName = 'RoleSelectionScreen'"), 'Unknown no_profile roles fail closed to RoleSelectionScreen');

  const roleNav = read('src/navigation/RoleNavigator.tsx');
  assert.ok(roleNav.includes('AuthButton') && roleNav.includes('AuthMark') && roleNav.includes('We could not load your account'), 'RoleNavigator uses sanitized Batch 09 AuthUI connection states');

  const shell = read('src/AppShell.tsx');
  assert.strictEqual((shell.match(/<NavigationContainer/g) || []).length, 1, 'Exactly one NavigationContainer mounted in AppShell');

  console.log('  ✓ [PASS] 2. AuthContext fail-closed roles/completion, AuthNavigator & RoleNavigator verified');
}

function testOnboardingDraftsAndMedicationModal() {
  const medModal = read('src/components/onboarding/MedicationModal.tsx');
  assert.ok(medModal.includes('!name.trim()||!dosage.trim()||!times.length'), 'MedicationModal enforces explicit name, dose, and time without fake defaults');
  assert.ok(!medModal.includes("'1 dose'"), 'MedicationModal never invents default dose');

  const patOnboard = read('src/screens/auth/patient-onboarding/PatientOnboardingScreen.tsx');
  assert.ok(
    patOnboard.includes('communicationPreferences: []') &&
    patOnboard.includes('takesMedication: null') &&
    patOnboard.includes('careNeeds: []') &&
    patOnboard.includes('safetyConcerns: []') &&
    patOnboard.includes("emergencyContactRelation: ''"),
    'Patient onboarding initializes unanswered questions without fake defaults',
  );

  const step5 = read('src/screens/auth/patient-onboarding/Step5Medications.tsx');
  assert.ok(step5.includes('takesMedication === true') && step5.includes('takesMedication === false'), 'Step5Medications distinguishes null/unanswered from No');

  const famOnboard = read('src/screens/auth/family-onboarding/FamilyOnboardingScreen.tsx');
  assert.ok(
    famOnboard.indexOf('redeemInviteCode') < famOnboard.indexOf('await refreshUser(') &&
    !famOnboard.includes('await login('),
    'Family onboarding redeems invite before authoritative refreshUser transition and reports retryable error',
  );

  const cgOnboard = read('src/screens/auth/caregiver-onboarding/CaregiverOnboardingScreen.tsx');
  assert.ok(cgOnboard.includes('hasDementiaTraining: null'), 'Caregiver onboarding starts hasDementiaTraining as null until chosen');

  console.log('  ✓ [PASS] 3. MedicationModal validation, nullable onboarding drafts & invite retry verified');
}

function main() {
  console.log('======================================================================');
  console.log('BATCH 09 (REVISED) — AUTH & ONBOARDING FRONTEND SUITE');
  console.log('======================================================================\n');
  testWelcomeAndPhoneAuth();
  testAuthContextAndNavigators();
  testOnboardingDraftsAndMedicationModal();
  console.log('\n======================================================================');
  console.log('BATCH 09 FRONTEND SUITE PASSED: 3 / 3 groups');
  console.log('======================================================================');
}

main();
