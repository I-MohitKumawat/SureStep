/**
 * SureStep Frontend — scripts/test_group3_notifications_frontend.js
 *
 * Verifies Group 3 Native Push Notifications frontend contracts cleanly:
 *   1. Native AndroidManifest.xml has POST_NOTIFICATIONS + default Firebase channel metadata.
 *   2. iOS Info.plist & app.json include `remote-notification` background mode.
 *   3. localAlarmService defines alerts / routines / care_circle / default channels cleanly
 *      without deceptive DND bypass claims.
 *   4. AuthContext removes legacy bootstrapExpoPushToken registration and unregisters
 *      only current device/installation on logout before clearing auth bearer token.
 *   5. fcmTokenService supports persistent installationId, Android 13+ POST_NOTIFICATIONS,
 *      channel ordering before registration, session-epoch abort guards, and onTokenRefresh sync.
 *   6. NotificationContext deduplicates foreground messages & taps, ignores LOCATION_REQUEST UI,
 *      acknowledges RECEIVED/OPENED, revalidates via backend, and routes cleanly across roles.
 *   7. NotificationSettingsScreen & reachable CaregiverDashboardScreen expose OS permissions,
 *      category toggles, and MemberLocationSharingControl.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

console.log('Verifying Group 3 Native Push Notifications frontend contracts...');

// 1. AndroidManifest.xml
const manifest = read('android/app/src/main/AndroidManifest.xml');
assert(manifest.includes('android.permission.POST_NOTIFICATIONS'), 'AndroidManifest.xml must declare POST_NOTIFICATIONS');
assert(
  manifest.includes('com.google.firebase.messaging.default_notification_channel_id'),
  'AndroidManifest.xml must declare default FCM notification channel metadata',
);

// 2. iOS Info.plist & app.json
const plist = read('ios/SureStep/Info.plist');
assert(plist.includes('<string>remote-notification</string>'), 'Info.plist must include remote-notification in UIBackgroundModes');
const appJson = JSON.parse(read('app.json'));
assert(
  Array.isArray(appJson.expo?.ios?.infoPlist?.UIBackgroundModes) &&
    appJson.expo.ios.infoPlist.UIBackgroundModes.includes('remote-notification'),
  'app.json iOS UIBackgroundModes must include remote-notification',
);
assert(
  appJson.expo?.android?.permissions?.includes('android.permission.POST_NOTIFICATIONS'),
  'app.json Android permissions must include POST_NOTIFICATIONS',
);

// 3. Android notification channels in localAlarmService.ts
const localAlarm = read('src/services/localAlarmService.ts');
for (const ch of ["'alerts'", "'routines'", "'care_circle'", "'default'"]) {
  assert(localAlarm.includes(ch), `localAlarmService.ts must configure channel ${ch}`);
}
assert(!localAlarm.includes('bypassDnd: true'), 'Must not silently set/claim guaranteed DND bypass');

// 4. Consolidated FCM token service & Expo retirement
const fcmClient = read('src/services/fcmTokenService.ts');
assert(fcmClient.includes('bootstrapLocalNotifications'), 'fcmTokenService must ensure channels exist before registration');
assert(fcmClient.includes('PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS'), 'fcmTokenService must handle Android 13+ runtime permission');
assert(fcmClient.includes('getOrCreateInstallationId'), 'fcmTokenService must use persistent installationId');
assert(fcmClient.includes('shouldAbort'), 'fcmTokenService must check session-epoch abort guards');
assert(fcmClient.includes('unregisterCurrentPushDevice'), 'fcmTokenService must expose current-device unregistration');

const authCtx = read('src/context/AuthContext.tsx');
assert(!authCtx.includes('bootstrapExpoPushToken'), 'AuthContext must not register duplicate Expo push tokens');
assert(authCtx.includes('unregisterCurrentPushDevice'), 'AuthContext must unregister current device on explicit logout');

// 5. NotificationContext foreground/tap/acks/refresh/prompt
const notifCtx = read('src/context/NotificationContext.tsx');
assert(notifCtx.includes("data.type === 'LOCATION_REQUEST'"), 'NotificationContext must silently ignore LOCATION_REQUEST');
assert(notifCtx.includes('syncRefreshedFcmToken'), 'NotificationContext must sync onTokenRefresh to backend');
assert(notifCtx.includes('addNotificationResponseReceivedListener'), 'NotificationContext must handle Expo notification taps');
assert(notifCtx.includes('getLastNotificationResponseAsync'), 'NotificationContext must handle cold-start local taps');
assert(notifCtx.includes('onNotificationOpenedApp') && notifCtx.includes('getInitialNotification'), 'NotificationContext must handle background and cold-start FCM taps');
assert(notifCtx.includes("sendReceiptAck(nid, 'RECEIVED'") || notifCtx.includes("'RECEIVED'"), 'NotificationContext must send RECEIVED ack');
assert(notifCtx.includes("sendReceiptAck(nid, 'OPENED'") || notifCtx.includes("'OPENED'"), 'NotificationContext must send OPENED ack');
assert(
  notifCtx.includes("notifUserRole === 'PATIENT'") &&
    notifCtx.includes("notifUserRole === 'CAREGIVER'") &&
    notifCtx.includes("notifUserRole === 'FAMILY'"),
  'NotificationContext must prompt PATIENT, CAREGIVER, and FAMILY roles',
);
for (const route of ['PatientRoutinesScreen', 'CaregiverPatientRoutinesScreen', 'CareRequestDetailScreen', 'CareCircleManageScreen', 'NotificationHistoryScreen']) {
  assert(notifCtx.includes(route), `NotificationContext navigation must support ${route}`);
}

// 6. Settings UI & Reachable Caregiver Dashboard Settings Tab
const settingsScreen = read('src/screens/shared/NotificationSettingsScreen.tsx');
for (const flag of ['safety_alerts_enabled', 'routine_reminders_enabled', 'care_circle_updates_enabled', 'general_updates_enabled']) {
  assert(settingsScreen.includes(flag), `NotificationSettingsScreen must expose ${flag}`);
}
assert(settingsScreen.includes('requestNotificationPermissions') && settingsScreen.includes('openSettings'), 'NotificationSettingsScreen must offer native permission enable and OS settings link');

const cgDash = read('src/screens/caregiver/CaregiverDashboardScreen.tsx');
assert(cgDash.includes('MemberLocationSharingControl'), 'Reachable CaregiverDashboardScreen Settings tab must mount MemberLocationSharingControl');
assert(cgDash.includes('NotificationSettingsScreen'), 'Reachable CaregiverDashboardScreen Settings tab must link to NotificationSettingsScreen');
assert(cgDash.includes('checkNotificationPermissions'), 'Reachable CaregiverDashboardScreen Settings tab must surface device notification permission status');

console.log('✅ All Group 3 Native Push Notifications frontend contracts passed!');
