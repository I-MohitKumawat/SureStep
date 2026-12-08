/**
 * SureStep — scripts/test_targeted_corrections_frontend.js
 *
 * Verifies all frontend targeted corrections:
 *   1. Overdue non-medication completion vs overdue medication safety block
 *   2. Location sample reliability filtering (accuracy > 50m, stale, future, null island)
 *   3. Movement direction bearing & minimum sample/displacement thresholds
 *   4. Safe Zone boundary vs center distance semantics
 *   5. Nearest eligible consented responder selection (ignores unconsented/stale/low-accuracy)
 *   6. Patient movement trail rendering across MapLibre, Google Maps & Leaflet adapters
 *   7. Honest SOS delivery lifecycle copy in HomeHeader
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const babel = require('@babel/core');

const srcRoot = path.resolve(__dirname, '../src');

function loadTsModule(relPath, customMocks = {}, customCache = new Map()) {
  const fullPath = path.resolve(srcRoot, relPath);
  if (customCache.has(fullPath)) return customCache.get(fullPath).exports;

  const mod = new Module(fullPath);
  mod.filename = fullPath;
  mod.paths = Module._nodeModulePaths(path.dirname(fullPath));
  customCache.set(fullPath, mod);

  const source = fs.readFileSync(fullPath, 'utf8');
  const transformed = babel.transformSync(source, {
    filename: fullPath,
    presets: ['babel-preset-expo'],
    babelrc: false,
    configFile: false,
  });

  const origLoad = Module._load;
  Module._load = function (request, parent) {
    if (Object.prototype.hasOwnProperty.call(customMocks, request)) {
      return customMocks[request];
    }
    if (request === 'react-native') {
      return { Platform: { OS: 'android' }, Alert: { alert: () => {} } };
    }
    if (request === '@react-native-async-storage/async-storage') {
      return { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };
    }
    if (request.startsWith('.')) {
      const base = path.resolve(path.dirname(parent.filename), request);
      for (const ext of ['.ts', '.tsx', '.js']) {
        if (fs.existsSync(base + ext)) {
          return loadTsModule(path.relative(srcRoot, base + ext), customMocks, customCache);
        }
      }
    }
    return origLoad.apply(this, arguments);
  };

  try {
    mod._compile(transformed.code, fullPath);
  } finally {
    Module._load = origLoad;
  }
  return mod.exports;
}

(async () => {
  console.log('======================================================================');
  console.log('TARGETED CORRECTIONS — FRONTEND REGRESSION VERIFICATION');
  console.log('======================================================================\n');

  const apiMock = {
    get: async () => ({ data: { data: {} } }),
    post: async () => ({ data: { data: {} } }),
    patch: async () => ({ data: { data: {} } }),
  };

  const geo = loadTsModule('utils/geofenceUtils.ts', {
    './offlineCache': {
      OFFLINE_CACHE_TTLS: { QUEUE_MS: 86400000 },
      readEncryptedUserCache: async () => null,
      writeEncryptedUserCache: async () => {},
      removeEncryptedUserCache: async () => {},
    },
    '../services/apiClient': apiMock,
    '../services/careCircleService': { listSafeZonesForPatient: async () => [], resolveCircleIdForPatient: async () => null },
    '../services/safetyService': { listCircleSafetyAlerts: async () => [] },
    '../services/locationService': { default: { postPing: async () => {}, getCurrentLocation: async () => ({}), getTrail: async () => ({}), getMemberConsent: async () => ({}), updateMemberConsent: async () => ({}) } },
  });

  const routineUtils = loadTsModule('utils/routineUtils.ts', {
    './dateUtils': {
      formatLocalHHMM: (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
      formatLocalYYYYMMDD: (d = new Date()) => d.toISOString().slice(0, 10),
    },
  });

  // ── 1. Overdue Non-Medication vs Medication Policy ──
  assert.strictEqual(
    routineUtils.isOverdueOccurrenceCompletable({ status: 'OVERDUE', category: 'EXERCISE' }),
    true,
    'Overdue EXERCISE must remain completable',
  );
  assert.strictEqual(
    routineUtils.isOverdueOccurrenceCompletable({ status: 'OVERDUE', category: 'MEDICATION' }),
    false,
    'Overdue MEDICATION must NOT be completable',
  );

  const nowRoutine = new Date('2026-12-08T15:00:00');
  const selectedOverdue = routineUtils.selectCurrentRoutineOccurrence(
    [
      { id: 'med-over', routine_id: 'r1', category: 'MEDICATION', scheduled_date: '2026-12-08', scheduled_time: '08:00:00', status: 'OVERDUE' },
      { id: 'walk-over', routine_id: 'r2', category: 'EXERCISE', scheduled_date: '2026-12-08', scheduled_time: '09:00:00', status: 'OVERDUE' },
    ],
    nowRoutine,
  );
  assert.strictEqual(selectedOverdue.id, 'walk-over', 'Prefers completable non-medication overdue routine over medication overdue');

  const taskView = routineUtils.taskToOccurrenceView({
    id: 't-1',
    routineId: 'r-1',
    patientId: 'p-1',
    title: 'Walk',
    category: 'exercise',
    scheduled_time: '09:00',
    scheduledDate: '2026-12-08',
    status: 'done',
    canonicalStatus: 'COMPLETED',
    isLateCompletion: true,
    createdAt: '2026-12-08T00:00:00Z',
  });
  assert.strictEqual(taskView.is_late_completion, true, 'taskToOccurrenceView preserves is_late_completion');
  console.log('  ✓ [PASS] 1. Overdue routine policy & late-completion status preserved');

  // ── 2. Sample Filtering & Movement Direction ──
  const nowMs = Date.parse('2026-12-08T12:00:00Z');
  const filtered = geo.filterReliableLocationSamples(
    [
      { lat: 12.9716, lng: 77.5946, accuracy_m: 15, recorded_at: new Date(nowMs - 60_000).toISOString() },
      { lat: 12.9736, lng: 77.5946, accuracy_m: 18, recorded_at: new Date(nowMs - 10_000).toISOString() },
      { lat: 12.9900, lng: 77.6100, accuracy_m: 120, recorded_at: new Date(nowMs - 5_000).toISOString() }, // low acc
      { lat: 0, lng: 0, accuracy_m: 5, recorded_at: new Date(nowMs - 5_000).toISOString() }, // null island
      { lat: 12.9750, lng: 77.5950, accuracy_m: 10, recorded_at: new Date(nowMs + 10 * 60_000).toISOString() }, // future
      { lat: 12.9600, lng: 77.5800, accuracy_m: 10, recorded_at: new Date(nowMs - 8 * 3600_000).toISOString() }, // stale
    ],
    { nowMs },
  );
  assert.strictEqual(filtered.length, 2, 'Only valid fresh accurate non-future samples survive');

  assert.strictEqual(geo.computeMovementDirection([filtered[0]], { nowMs }), null, 'Single sample cannot fabricate movement direction');
  assert.strictEqual(
    geo.computeMovementDirection(
      [
        { latitude: 12.9716, longitude: 77.5946, accuracyM: 10, recordedAtMs: nowMs - 60_000 },
        { latitude: 12.97162, longitude: 77.59461, accuracyM: 10, recordedAtMs: nowMs - 10_000 },
      ],
      { nowMs },
    ),
    null,
    'Stationary jitter (< 10m) must return null movement direction',
  );
  const northDir = geo.computeMovementDirection(filtered, { nowMs });
  assert.ok(northDir && northDir.cardinal === 'N' && northDir.bearingDeg <= 5 || northDir.bearingDeg >= 355);
  console.log('  ✓ [PASS] 2. Location filtering & movement direction thresholds verified');

  // ── 3. Safe Zone Boundary vs Center Distance ──
  const zoneDistInside = geo.computeSafeZoneDistance(
    { latitude: 12.9716, longitude: 77.5946 },
    [{ id: 'z1', name: 'Home', center: { latitude: 12.9716, longitude: 77.5946 }, radius: 150 }],
  );
  assert.strictEqual(zoneDistInside.insideBoundary, true);
  assert.strictEqual(Math.round(zoneDistInside.distanceToCenterM), 0);
  assert.strictEqual(Math.round(zoneDistInside.distanceToBoundaryM), 150);

  const zoneDistOutside = geo.computeSafeZoneDistance(
    { latitude: 12.9740, longitude: 77.5946 },
    [{ id: 'z1', name: 'Home', center: { latitude: 12.9716, longitude: 77.5946 }, radius: 150 }],
  );
  assert.strictEqual(zoneDistOutside.insideBoundary, false);
  assert.ok(zoneDistOutside.distanceToCenterM > 200);
  assert.ok(Math.abs((zoneDistOutside.distanceToCenterM - 150) - zoneDistOutside.distanceToBoundaryM) < 1);
  console.log('  ✓ [PASS] 3. Safe Zone boundary vs center distance semantics verified');

  // ── 4. Nearest Eligible Responder ──
  const nearest = geo.findNearestEligibleResponder(
    { latitude: 12.9716, longitude: 77.5946 },
    [
      // Unconsented member closer -> must be excluded
      { id: 'm-unconsented', name: 'NoConsent', role: 'FAMILY', coords: { latitude: 12.9717, longitude: 77.5946 }, sharingEnabled: false, accuracyM: 10, recordedAt: nowMs - 10_000 },
      // Stale (>30m) caregiver closer -> must be excluded
      { id: 'm-stale', name: 'StaleCG', role: 'CAREGIVER', coords: { latitude: 12.9718, longitude: 77.5946 }, sharingEnabled: true, accuracyM: 10, recordedAt: nowMs - 40 * 60_000 },
      // Inaccurate (>50m) member closer -> must be excluded
      { id: 'm-lowacc', name: 'LowAcc', role: 'CAREGIVER', coords: { latitude: 12.9718, longitude: 77.5946 }, sharingEnabled: true, accuracyM: 95, recordedAt: nowMs - 10_000 },
      // Eligible responder
      { id: 'm-valid', name: 'ValidCG', role: 'CAREGIVER', coords: { latitude: 12.9730, longitude: 77.5946 }, sharingEnabled: true, accuracyM: 15, recordedAt: nowMs - 20_000 },
    ],
    nowMs,
  );
  assert.ok(nearest && nearest.member.id === 'm-valid', 'Selects only consented, fresh, accurate eligible responder');

  const noneEligible = geo.findNearestEligibleResponder(
    { latitude: 12.9716, longitude: 77.5946 },
    [{ id: 'm-stale', name: 'StaleCG', role: 'CAREGIVER', coords: { latitude: 12.9718, longitude: 77.5946 }, sharingEnabled: true, accuracyM: 10, recordedAt: nowMs - 40 * 60_000 }],
    nowMs,
  );
  assert.strictEqual(noneEligible, null, 'Returns null when no authorized eligible responder data exists');
  console.log('  ✓ [PASS] 4. Nearest eligible responder gatekeeping verified');

  // ── 5. Adapter Trail Rendering, Map Screen & SOS Lifecycle UI Checks ──
  const maplibreSrc = fs.readFileSync(path.resolve(srcRoot, 'components/map/MapLibreAdapter.tsx'), 'utf8');
  const gmapsSrc = fs.readFileSync(path.resolve(srcRoot, 'components/map/GoogleMapsAdapter.tsx'), 'utf8');
  const leafletSrc = fs.readFileSync(path.resolve(srcRoot, 'components/shared/LeafletMapView.tsx'), 'utf8');
  const homeHdrSrc = fs.readFileSync(path.resolve(srcRoot, 'components/patient/home/HomeHeader.tsx'), 'utf8');
  const currentCardSrc = fs.readFileSync(path.resolve(srcRoot, 'components/patient/home/CurrentRoutineCard.tsx'), 'utf8');

  assert.ok(maplibreSrc.includes('surestep-patient-trail') && maplibreSrc.includes('trailGeoJSON'), 'MapLibreAdapter renders trail GeoJSONSource');
  assert.ok(gmapsSrc.includes('<Polyline') && gmapsSrc.includes('trail.filter'), 'GoogleMapsAdapter renders Polyline trail');
  assert.ok(leafletSrc.includes('L.polyline'), 'LeafletMapView renders L.polyline trail');
  assert.ok(homeHdrSrc.includes('confirmed_delivery') && homeHdrSrc.includes('push_provider_accepted') && homeHdrSrc.includes('in_app_only'), 'HomeHeader distinguishes SOS delivery stages');
  assert.ok(!homeHdrSrc.includes("'Care Circle alert sent'"), 'HomeHeader does not flatten SOS state to ambiguous sent copy');
  assert.ok(currentCardSrc.includes('isOverdueMedication') && currentCardSrc.includes('check with your care team'), 'CurrentRoutineCard avoids encouraging late medication doses');
  console.log('  ✓ [PASS] 5. Map adapter trails, overdue card caution, and SOS UI lifecycle copy verified');

  console.log('\n✅ TARGETED CORRECTIONS FRONTEND REGRESSION SUITE PASSED');
})();
