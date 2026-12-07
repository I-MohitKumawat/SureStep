/**
 * Batch 07 — Safety & Location Frontend Security & Contract Verification Suite
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function testSafetyServiceMergeAndGating() {
  const safety = read('src/services/safetyService.ts');
  assert.ok(safety.includes('location_access_allowed?: boolean;'), 'SafetyAlert must expose location_access_allowed');
  assert.ok(
    safety.includes('location_access_allowed: row.location_access_allowed === true'),
    'normalizeAlert must normalize explicit location_access_allowed boolean',
  );
  assert.ok(
    safety.includes('lat: row.location_access_allowed === true ? (row.trigger_lat ?? row.lat ?? null) : null'),
    'normalizeAlert must withhold unauthorized lat coordinates',
  );
  assert.ok(
    safety.includes('lng: row.location_access_allowed === true ? (row.trigger_lng ?? row.lng ?? null) : null'),
    'normalizeAlert must withhold unauthorized lng coordinates',
  );
  assert.ok(safety.includes('sharing_enabled?: boolean;'), 'Batch 06 PatientTelemetry.sharing_enabled preserved');
  assert.ok(safety.includes('sharing_enabled: false'), 'Batch 06 sharing_enabled: false handling preserved');

  console.log('  ✓ [PASS] 1. safetyService Batch 06+07 merge and fail-closed coordinate gating verified');
}

function testLeafletMapViewSecurityAndFallback() {
  const map = read('src/components/shared/LeafletMapView.tsx');
  assert.ok(map.includes('LEAFLET_CSS_INTEGRITY') && map.includes('integrity="${LEAFLET_CSS_INTEGRITY}"'), 'Leaflet CSS SRI required');
  assert.ok(map.includes('LEAFLET_JS_INTEGRITY') && map.includes('integrity="${LEAFLET_JS_INTEGRITY}"'), 'Leaflet JS SRI required');
  assert.ok(map.includes('Content-Security-Policy'), 'WebView HTML must include CSP');
  assert.ok(map.includes('function esc(val)'), 'LeafletMapView must HTML-escape interpolated strings');
  assert.ok(map.includes('function safeJson('), 'LeafletMapView must escape JSON payloads inside <script>');
  assert.ok(map.includes('MapFallback'), 'LeafletMapView must render MapFallback on invalid coords or load failure');
  assert.ok(map.includes("originWhitelist={['about:blank', 'data:']}"), 'WebView originWhitelist must be restricted');
  assert.ok(map.includes('onShouldStartLoadWithRequest'), 'WebView must block external navigations');
  assert.ok(map.includes('geolocationEnabled={false}'), 'WebView geolocation must be disabled');
  assert.ok(
    map.includes('draggablePin &&') && map.includes('isValidCoord(data.latitude, data.longitude)'),
    'WebView onMessage must require draggablePin and finite coordinates',
  );
  assert.ok(read('src/components/shared/MapErrorBoundary.tsx').includes('Map unavailable'));
  assert.ok(read('src/components/shared/MapFallback.tsx').includes('No coordinates are available'));

  console.log('  ✓ [PASS] 2. LeafletMapView SRI/CSP, XSS escaping, navigation restriction & MapFallback verified');
}

function testAccountScopedLocationConsent() {
  const geo = read('src/utils/geofenceUtils.ts');
  assert.ok(geo.includes('@surestep:active_location_user_id'), 'Persisted consent must track active user ID');
  assert.ok(geo.includes('@surestep:location_sharing_enabled:'), 'Persisted consent must be account-scoped');
  assert.ok(geo.includes("return val === 'true';") && geo.includes('catch {\n    return false;'), 'Persisted consent must fail closed');
  assert.ok(geo.includes('clearPersistedLocationSharingContext'), 'Logout cleanup helper must exist');

  const auth = read('src/context/AuthContext.tsx');
  assert.ok(auth.includes('setPersistedLocationSharingConsent(sharingEnabled, resolvedUser.id)'), 'AuthContext must scope consent to resolved patient ID');
  assert.ok(auth.includes('clearPersistedLocationSharingContext()'), 'AuthContext logout must clear active consent context');

  const patientLoc = read('src/screens/patient/PatientLocationScreen.tsx');
  assert.ok(patientLoc.includes('setPersistedLocationSharingConsent(enabled, user?.id)'), 'PatientLocationScreen must pass user.id');

  console.log('  ✓ [PASS] 3. Account-scoped fail-closed location consent verified');
}

function testBatch07SafetyScreensAndSafeZones() {
  const safetyUI = read('src/components/safety/SafetyUI.tsx');
  assert.ok(!safetyUI.includes('12.9716') && !safetyUI.includes('77.5946'), 'SafetyUI must have no hardcoded fallback coords');

  const alertDetail = read('src/screens/family/AlertDetailScreen.tsx');
  assert.ok(alertDetail.includes('a.location_access_allowed===true&&validCoords(a.lat,a.lng)'), 'AlertDetailScreen gates coords on location_access_allowed');
  assert.ok(alertDetail.includes("kind==='resolve'&&!owner") && alertDetail.includes('Resolution is owner-only'), 'AlertDetailScreen enforces owner-only resolution');
  assert.ok(alertDetail.includes('getSocket()') && alertDetail.includes("'alert:resolved'"), 'AlertDetailScreen refreshes on authorized socket events');

  const patientSafety = read('src/screens/family/PatientSafetyScreen.tsx');
  const liveSafety = read('src/components/safety/PatientLiveSafetyScreen.tsx');
  const liveLayout = read('src/components/safety/LiveSafetyMapLayout.tsx');
  assert.ok(
    patientSafety.includes('PatientLiveSafetyScreen') && patientSafety.includes('role="FAMILY"'),
    'PatientSafetyScreen delegates to shared PatientLiveSafetyScreen for FAMILY role',
  );
  assert.ok(
    liveSafety.includes('getSocket()') && liveSafety.includes("'state:change'"),
    'PatientLiveSafetyScreen refreshes on authorized socket events',
  );
  assert.ok(
    liveLayout.includes('No incidents reported. This does not confirm patient safety.'),
    'LiveSafetyMapLayout avoids false reassurance when no incidents are reported',
  );

  const safeZones = read('src/screens/family/PatientSafeZonesScreen.tsx');
  assert.ok(safeZones.includes('attachPatientToSafeZone') && safeZones.includes('detachPatientFromSafeZone'), 'PatientSafeZonesScreen supports owner attach/detach');
  assert.ok(!safeZones.includes('12.9716') && !safeZones.includes('77.5946'), 'PatientSafeZonesScreen has no hardcoded fallback coords');

  const editor = read('src/screens/family/PatientSafeZoneEditorScreen.tsx');
  assert.ok(editor.includes('radius===existingZone.radiusM'), 'PatientSafeZoneEditorScreen allows editing legacy out-of-range radius without clamping');
  assert.ok(!editor.includes('12.9716') && !editor.includes('77.5946'), 'PatientSafeZoneEditorScreen has no hardcoded fallback coords');

  console.log('  ✓ [PASS] 4. Batch 07 safety screens, Safe Zone attach/detach, legacy radius & no hardcoded coords verified');
}

function main() {
  console.log('======================================================================');
  console.log('BATCH 07 — SAFETY & LOCATION FRONTEND CONTRACT SUITE');
  console.log('======================================================================\n');
  testSafetyServiceMergeAndGating();
  testLeafletMapViewSecurityAndFallback();
  testAccountScopedLocationConsent();
  testBatch07SafetyScreensAndSafeZones();
  console.log('\n======================================================================');
  console.log('BATCH 07 FRONTEND CONTRACT SUITE PASSED: 4 / 4 groups');
  console.log('======================================================================');
}

main();
