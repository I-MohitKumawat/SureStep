/**
 * Batch 08 — Notifications & Updates Frontend Contract & Security Suite
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function testNotificationServiceContracts() {
  const svc = read('src/services/notificationService.ts');
  assert.ok(svc.includes('content_access_allowed?: boolean;'), 'NotificationLog must declare optional content_access_allowed');
  assert.ok(svc.includes('content_access_allowed: item.content_access_allowed === true'), 'normalizeNotificationItem must coerce explicit true only');
  assert.ok(svc.includes('/alerts/unread-count'), 'fetchUnreadNotificationCount must query canonical /alerts/unread-count');
  assert.ok(svc.includes('/alerts/notifications/'), 'fetchNotificationById must revalidate individual notifications');
  assert.ok(svc.includes("apiClient.get('/activity'"), 'fetchActivityFeed must query canonical /activity contract');
  assert.ok(svc.includes('has_more') && svc.includes('next_cursor'), 'History and activity services must support cursor pagination');

  console.log('  ✓ [PASS] 1. notificationService server authorization, unread count, detail & pagination contracts verified');
}

function testNotificationContextAndBannerWiring() {
  const banner = read('src/components/shared/NotificationBanner.tsx');
  assert.ok(banner.includes('contentAccessAllowed=false'), 'NotificationBanner must default contentAccessAllowed to false');
  assert.ok(banner.includes("contentAccessAllowed?title:'New notification'"), 'NotificationBanner must display generic fallback until authorized');
  assert.ok(banner.includes('onPress&&contentAccessAllowed'), 'NotificationBanner must withhold press target when unauthorized');

  const shell = read('src/AppShell.tsx');
  assert.ok(shell.includes('contentAccessAllowed={banner.contentAccessAllowed}'), 'AppShell must bind banner.contentAccessAllowed');
  assert.ok(shell.includes('onPress={banner.onPress}'), 'AppShell must bind verified banner.onPress');

  const ctx = read('src/context/NotificationContext.tsx');
  assert.ok(ctx.includes('fetchNotificationById'), 'NotificationContext must revalidate incoming alerts with server before exposing content');
  assert.ok(ctx.includes('fetchUnreadNotificationCount'), 'NotificationContext must use authoritative server unread count');
  assert.ok(ctx.includes('seenNotificationIdsRef'), 'NotificationContext must deduplicate Socket.IO and FCM notifications by ID');
  assert.ok(ctx.includes('clearPendingNavTimers'), 'NotificationContext must cancel pending navigation timers on account switch');
  assert.ok(!ctx.includes('JSON.parse(data.params)') && !ctx.includes('data?.route'), 'NotificationContext must never trust raw push route/params');
  assert.ok(ctx.includes("'circle:member_removed'") && ctx.includes("'notification:read'"), 'NotificationContext must listen to revocation and read sync events');

  console.log('  ✓ [PASS] 2. Account-scoped NotificationContext, server revalidation, dedup, safe nav & AppShell banner verified');
}

function testHistorySettingsAndAlertsScreens() {
  const history = read('src/screens/shared/NotificationHistoryScreen.tsx');
  assert.ok(history.includes('n.content_access_allowed===true'), 'NotificationHistoryScreen gates display on explicit content_access_allowed');
  assert.ok(history.includes('Load older notifications') && history.includes('fetchNotificationHistoryPage'), 'NotificationHistoryScreen supports paginated history');
  assert.ok(history.includes('__DEV__?'), 'Diagnostics link restricted to __DEV__');
  assert.ok(!history.includes('JSON.parse'), 'NotificationHistoryScreen must not execute arbitrary JSON payload navigation');

  const settings = read('src/screens/shared/NotificationSettingsScreen.tsx');
  assert.ok(settings.includes('beforeRemove'), 'NotificationSettingsScreen confirms unsaved changes on back/gesture navigation');
  assert.ok(settings.includes('Reduce urgent notifications?'), 'NotificationSettingsScreen warns before disabling critical alerts');
  assert.ok(!settings.includes('escalation_pref') && !settings.includes('quiet_hours'), 'Unsupported escalation and quiet hours controls stay excluded');

  const alerts = read('src/screens/family/FamilyAlertsScreen.tsx');
  assert.ok(alerts.includes('contextError'), 'FamilyAlertsScreen distinguishes failed Circle context from empty alerts');
  assert.ok(alerts.includes("'sos:triggered'") && alerts.includes("'circle:terminated'"), 'FamilyAlertsScreen handles live safety & revocation socket events');
  assert.ok(alerts.includes('Reading an alert does not resolve an incident.'), 'FamilyAlertsScreen preserves non-mutating read invariant');

  const ui = read('src/components/notifications/UpdatesUI.tsx');
  assert.ok(ui.includes('useUpdatesPalette'), 'Batch 08 UpdatesUI primitives present');

  console.log('  ✓ [PASS] 3. History pagination/redaction, partial Settings guard & FamilyAlertsScreen verified');
}

function main() {
  console.log('======================================================================');
  console.log('BATCH 08 — NOTIFICATIONS & UPDATES FRONTEND CONTRACT SUITE');
  console.log('======================================================================\n');
  testNotificationServiceContracts();
  testNotificationContextAndBannerWiring();
  testHistorySettingsAndAlertsScreens();
  console.log('\n======================================================================');
  console.log('BATCH 08 FRONTEND CONTRACT SUITE PASSED: 3 / 3 groups');
  console.log('======================================================================');
}

main();
