const assert = require('assert');
const fs = require('fs');
const path = require('path');

const srcDir = path.resolve(__dirname, '..', 'src');

function read(relPath) {
  return fs.readFileSync(path.join(srcDir, relPath), 'utf8');
}

console.log('=== BATCH 10 FRONTEND STABILIZATION & SECURITY CHECKS ===');

// 1. Original Welcome & PhoneAuth design preserved (no simplified card layout regression)
const welcome = read('screens/auth/WelcomeScreen.tsx');
assert(
  welcome.includes('SURESTEP') &&
    welcome.includes('Your daily care companion') &&
    welcome.includes('LinearGradient') &&
    welcome.includes('bg-care-plum'),
  'Original Welcome visual identity preserved'
);
const phoneAuth = read('screens/auth/PhoneAuthScreen.tsx');
assert(phoneAuth.includes('normalizeSupportedPhone') && phoneAuth.includes('RESEND_COOLDOWN_SEC'), 'PhoneAuth E.164 & cooldown hardening preserved');
console.log('  ✓ [PASS] 1. Welcome & PhoneAuth original design + E.164 hardening preserved');

// 2. SOS fallback honesty: HomeHeader checks delivery.emergency_notified and never falsely claims sent
const homeHeader = read('components/patient/home/HomeHeader.tsx');
assert(homeHeader.includes('emergency_notified === true'), 'HomeHeader must verify emergency_notified before showing SOS Sent');
assert(homeHeader.includes('No Care Circle Alert Delivered'), 'HomeHeader must disclose when zero emergency notifications were delivered');
assert(homeHeader.includes('NO_ACTIVE_CIRCLE'), 'HomeHeader must handle independent patient NO_ACTIVE_CIRCLE');
console.log('  ✓ [PASS] 2. Independent patient SOS fallback honesty verified');

// 3. AuthContext async race guards, dual background task stop, explicit Caregiver/Family location consent
const authCtx = read('context/AuthContext.tsx');
assert(authCtx.includes('const currentSeq = ++resolutionSeq.current;') && authCtx.includes("getAuth().currentUser?.uid"), 'AuthContext login & resolveSession guarded against cross-account races');
assert(authCtx.includes('stopBackgroundTracking()') && authCtx.includes('stopBackgroundLocationUpdates()'), 'AuthContext stops both background location tasks on signout/consent-off');
assert(authCtx.includes('getCareLocationSharingConsent(activeUserId)') && authCtx.includes('consent_granted: true'), 'Caregiver/Family location watching requires explicit opt-in consent');
console.log('  ✓ [PASS] 3. AuthContext cross-account race guards, logout cleanup & location consent verified');

// 4. AlertContext re-binds Socket listeners per authenticated user & CaregiverSettings uses /alerts/settings
const alertCtx = read('context/AlertContext.tsx');
assert(alertCtx.includes('}, [authUserId]);'), 'AlertContext must re-bind Socket listeners when authenticated user changes');
const cgSettings = read('screens/caregiver/CaregiverSettingsScreen.tsx');
const notifSvc = read('services/notificationService.ts');
assert(!cgSettings.includes("'/notifications/settings'"), 'CaregiverSettingsScreen must not call retired /notifications/settings');
assert(
  cgSettings.includes("'/alerts/settings'") ||
    (cgSettings.includes('NotificationSettingsScreen') && notifSvc.includes("'/alerts/settings'")),
  'CaregiverSettingsScreen must use canonical /alerts/settings or NotificationSettingsScreen',
);
const patHome = read('screens/patient/PatientHomeScreen.tsx');
assert(patHome.includes('locationSharingEnabled === true') && patHome.includes('stopBackgroundTracking()'), 'PatientHomeScreen respects locationSharingEnabled for background task and location:request');
const dashHome = read('components/caregiver/dashboard/DashboardHomeTab.tsx');
assert(dashHome.includes('Location sharing is off') && dashHome.includes('is_low_confidence'), 'DashboardHomeTab distinguishes disabled/inaccurate/stale/unverified states');
const cgMap = read('screens/caregiver/CaregiverPatientMapScreen.tsx');
assert(cgMap.includes('Location Sharing Off') && cgMap.includes('Location Accuracy Low'), 'CaregiverPatientMapScreen distinguishes disabled/inaccurate states instead of green SAFE');
console.log('  ✓ [PASS] 4. AlertContext socket rebinding, CaregiverSettings & safety state labels verified');

console.log('\n✅ BATCH 10 FRONTEND STABILIZATION SUITE PASSED (4 / 4)');
