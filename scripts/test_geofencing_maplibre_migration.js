/**
 * SureStep — scripts/test_geofencing_maplibre_migration.js
 *
 * Verification suite for Task B (Location reliability) & Task C (MapLibre /
 * provider-independent mapping infrastructure).
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const babel = require('@babel/core');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const BACKEND_ROOT = path.resolve(ROOT, '../surestep-backend');

function read(relPath, base = ROOT) {
  return fs.readFileSync(path.join(base, relPath), 'utf8');
}

// ─── Headless Loader for TypeScript Modules ─────────────────────────────────
function loadTs(relPath, customMocks = {}) {
  const fullPath = path.resolve(SRC, relPath);
  const cache = new Map();

  function compile(filePath) {
    if (cache.has(filePath)) return cache.get(filePath).exports;
    const mod = new Module(filePath);
    mod.filename = filePath;
    mod.paths = Module._nodeModulePaths(path.dirname(filePath));
    cache.set(filePath, mod);

    const source = fs.readFileSync(filePath, 'utf8');
    const transformed = babel.transformSync(source, {
      filename: filePath,
      presets: ['babel-preset-expo'],
      babelrc: false,
      configFile: false,
    });

    const origLoad = Module._load;
    Module._load = function (request, parent, isMain) {
      if (customMocks[request]) return customMocks[request];
      if (request.startsWith('.')) {
        const resolved = path.resolve(path.dirname(parent.filename), request);
        if (resolved.startsWith(SRC)) {
          for (const ext of ['', '.ts', '.tsx', '.js']) {
            const candidate = resolved + ext;
            if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
              if (candidate.endsWith('.json')) {
                return JSON.parse(fs.readFileSync(candidate, 'utf8'));
              }
              return compile(candidate);
            }
          }
        }
      }
      return origLoad.apply(this, arguments);
    };

    try {
      mod._compile(transformed.code, filePath);
    } finally {
      Module._load = origLoad;
    }
    return mod.exports;
  }

  return compile(fullPath);
}

async function testTaskBBehavioral() {
  console.log('1. Testing Task B (Location reliability, consent serialization, single tracker, cold-launch warning)...');
  const storage = new Map();
  const postedPings = [];
  const startedTasks = [];
  const stoppedTasks = [];
  const unregisteredTasks = [];
  const registeredTasks = new Set(['surestep-bg-location', 'SURESTEP_BACKGROUND_LOCATION']);
  let activeLocationServices = true;
  let fgGranted = true;
  let bgGranted = true;
  let currentWatchSub = null;
  let watcherCount = 0;

  const secureStorage = new Map();
  const nodeCrypto = require('node:crypto');

  const mocks = {
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        getItem: async (k) => (storage.has(k) ? storage.get(k) : null),
        setItem: async (k, v) => { storage.set(k, String(v)); },
        removeItem: async (k) => { storage.delete(k); },
        multiRemove: async (keys) => { keys.forEach((k) => storage.delete(k)); },
        getAllKeys: async () => Array.from(storage.keys()),
      },
    },
    'expo-secure-store': {
      WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
      isAvailableAsync: async () => true,
      getItemAsync: async (k) => (secureStorage.has(k) ? secureStorage.get(k) : null),
      setItemAsync: async (k, v) => { secureStorage.set(k, String(v)); },
      deleteItemAsync: async (k) => { secureStorage.delete(k); },
    },
    'expo-crypto': {
      randomUUID: () => nodeCrypto.randomUUID(),
      getRandomBytesAsync: async (n) => new Uint8Array(nodeCrypto.randomBytes(n)),
      digest: async (_alg, data) => nodeCrypto.createHash('sha256').update(Buffer.from(data)).digest(),
      CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    },
    'react-native': {
      Platform: { OS: 'android' },
      Alert: { alert: () => {} },
      Linking: { openURL: async () => {} },
      NativeModules: {},
    },
    'expo-battery': {
      getBatteryLevelAsync: async () => 0.84,
      isBatteryOptimizationEnabledAsync: async () => false,
    },
    '@react-native-community/netinfo': {
      __esModule: true,
      default: {
        fetch: async () => ({ isConnected: true, type: 'wifi', details: {} }),
      },
    },
    'expo-task-manager': {
      defineTask: () => {},
      isTaskRegisteredAsync: async (name) => registeredTasks.has(name),
      unregisterTaskAsync: async (name) => {
        unregisteredTasks.push(name);
        registeredTasks.delete(name);
      },
    },
    'expo-location': {
      Accuracy: { Balanced: 3, BestForNavigation: 6 },
      hasServicesEnabledAsync: async () => activeLocationServices,
      getForegroundPermissionsAsync: async () => ({ granted: fgGranted, canAskAgain: true }),
      getBackgroundPermissionsAsync: async () => ({ granted: bgGranted, canAskAgain: true }),
      requestForegroundPermissionsAsync: async () => ({ status: fgGranted ? 'granted' : 'denied' }),
      requestBackgroundPermissionsAsync: async () => ({ status: bgGranted ? 'granted' : 'denied' }),
      getCurrentPositionAsync: async () => ({
        coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 9, speed: 1.5, heading: 90 },
        timestamp: 1733550000000,
      }),
      getLastKnownPositionAsync: async () => null,
      watchPositionAsync: async (_opts, _cb) => {
        watcherCount += 1;
        currentWatchSub = { remove: () => { currentWatchSub = null; } };
        return currentWatchSub;
      },
      hasStartedLocationUpdatesAsync: async (name) => startedTasks.includes(name),
      startLocationUpdatesAsync: async (name) => {
        if (!startedTasks.includes(name)) startedTasks.push(name);
      },
      stopLocationUpdatesAsync: async (name) => {
        stoppedTasks.push(name);
        const idx = startedTasks.indexOf(name);
        if (idx >= 0) startedTasks.splice(idx, 1);
      },
    },
    '@maplibre/maplibre-react-native': {},
  };

  // Intercept axios apiClient / locationService
  const geo = loadTs('utils/geofenceUtils.ts', {
    ...mocks,
    '../services/locationService': {
      __esModule: true,
      default: { postPing: async (p) => postedPings.push(p) },
    },
    './apiClientImport': { __esModule: true, default: { post: async () => ({}) } },
  });

  // Serialized consent writes never race
  await Promise.all([
    geo.setPersistedLocationSharingConsent(true, 'patient-1'),
    geo.setPersistedLocationSharingConsent(false, 'patient-1'),
    geo.setPersistedLocationSharingConsent(true, 'patient-1'),
  ]);
  assert.strictEqual(await geo.getPersistedLocationSharingConsent('patient-1'), true);
  assert.strictEqual(await geo.getPersistedLocationSharingConsent('patient-2'), false);

  // Accurate GPS fix timestamp preserved (not replaced by Date.now())
  await geo.writeLocationPing({
    patientId: 'patient-1',
    coords: { latitude: 12.9716, longitude: 77.5946 },
    accuracyM: 8,
    speedKmh: 5.4,
    batteryPct: 84,
    networkStatus: 'Excellent',
    recordedAt: 1733550000000,
    source: 'foreground',
  });
  assert.strictEqual(postedPings.length, 1);
  assert.strictEqual(postedPings[0].recorded_at, new Date(1733550000000).toISOString());
  assert.strictEqual(postedPings[0].accuracy_m, 8);
  assert.strictEqual(postedPings[0].battery_pct, 84);

  const taskMod = loadTs('utils/locationTask.ts', {
    ...mocks,
    './geofenceUtils': geo,
  });

  // Reconcile starts single authoritative tracker, cleans legacy SURESTEP_BACKGROUND_LOCATION, sends immediate ping
  postedPings.length = 0;
  const res1 = await taskMod.reconcilePatientLocationTracking({
    patientId: 'patient-1',
    sharingEnabled: true,
    requestPermissions: false,
    sendImmediate: true,
  });
  assert.strictEqual(res1.foregroundWatching, true);
  assert.strictEqual(res1.backgroundTracking, true);
  assert.strictEqual(res1.immediatePingSent, true);
  assert.strictEqual(watcherCount, 1);
  assert.deepStrictEqual(startedTasks, ['surestep-bg-location']);
  assert.ok(unregisteredTasks.includes('SURESTEP_BACKGROUND_LOCATION'), 'Legacy task must be unregistered');
  assert.strictEqual(postedPings.length, 1);
  assert.strictEqual(postedPings[0].recorded_at, new Date(1733550000000).toISOString());

  // Re-reconciling does not duplicate foreground watcher
  await taskMod.reconcilePatientLocationTracking({
    patientId: 'patient-1',
    sharingEnabled: true,
    requestPermissions: false,
    sendImmediate: false,
  });
  assert.strictEqual(watcherCount, 1, 'Watcher must stay singleton');

  // Revoking consent stops all tracking cleanly
  const stopRes = await taskMod.reconcilePatientLocationTracking({
    patientId: 'patient-1',
    sharingEnabled: false,
  });
  assert.strictEqual(stopRes.trackingActive, false);
  assert.strictEqual(startedTasks.length, 0);
  assert.strictEqual(currentWatchSub, null);

  // Availability distinguishes missing background permission while sharing enabled & warns once per cold launch
  bgGranted = false;
  const warn1 = await taskMod.checkLaunchLocationAvailabilityWarning(true);
  assert.ok(warn1 && warn1.missingRequirements.includes('BACKGROUND_DENIED'));
  assert.strictEqual(warn1.servicesEnabled, true);
  assert.strictEqual(warn1.foregroundGranted, true);
  assert.strictEqual(warn1.backgroundGranted, false);

  // Second check in same launch must NOT repeat warning
  const warn2 = await taskMod.checkLaunchLocationAvailabilityWarning(true);
  assert.strictEqual(warn2, null, 'Launch warning must only trigger once per cold launch');

  console.log('  ✓ [PASS] 1. Location lifecycle, timestamps, legacy cleanup & single cold-launch warning verified');
}

function testTaskBStaticWiring() {
  console.log('2. Testing Task B static contracts across AuthContext, screens, and backend socket emits...');
  const auth = read('src/context/AuthContext.tsx');
  assert.ok(auth.includes('await setPersistedLocationSharingConsent(sharingEnabled, resolvedUser.id)'), 'AuthContext must await consent before setting authenticated status');
  assert.ok(auth.includes('stopAllPatientLocationTracking()'), 'AuthContext must stop tracking cleanly');

  const locScreen = read('src/screens/patient/PatientLocationScreen.tsx');
  assert.ok(locScreen.includes('await refreshUser(true)'), 'PatientLocationScreen must bypass 2.5s coalesce on explicit consent change');
  assert.ok(locScreen.includes('sendImmediate: true'), 'PatientLocationScreen must send immediate ping on consent enable');
  assert.ok(locScreen.includes("s === 'active'"), 'PatientLocationScreen must recheck permissions returning from Settings');

  const homeScreen = read('src/screens/patient/PatientHomeScreen.tsx');
  assert.ok(homeScreen.includes('checkLaunchLocationAvailabilityWarning'), 'PatientHomeScreen integrates cold-launch availability warning');
  assert.ok(homeScreen.includes("nextState === 'active'"), 'PatientHomeScreen rechecks tracking on AppState resume');

  const trackingCtx = read('src/context/PatientTrackingContext.tsx');
  assert.ok(trackingCtx.includes("'patient:capabilities_updated'"), 'PatientTrackingContext subscribes to patient:capabilities_updated');
  assert.ok(
    trackingCtx.includes('clearTrackingState();\n    if (!authUserId || !activePatientId)'),
    'PatientTrackingContext clears previous patient state synchronously on patient switch',
  );
  assert.ok(
    !trackingCtx.includes('last_ping_at ?? data.computed_at') &&
      !trackingCtx.includes('last_ping_at || fetchedState?.computed_at'),
    'PatientTrackingContext must never replace last_ping_at with computed_at',
  );
  assert.ok(
    trackingCtx.includes('location_access_allowed') && trackingCtx.includes('freshness_tier'),
    'PatientTrackingContext must preserve consent & freshness fields across socket updates',
  );

  const overview = read('src/screens/family/PatientOverviewScreen.tsx');
  const safety = read('src/screens/family/PatientSafetyScreen.tsx');
  const liveSafety = read('src/components/safety/PatientLiveSafetyScreen.tsx');
  const liveLayout = read('src/components/safety/LiveSafetyMapLayout.tsx');
  const safeZones = read('src/screens/family/PatientSafeZonesScreen.tsx');
  assert.ok(overview.includes("'patient:capabilities_updated'"), 'PatientOverviewScreen subscribes to consent updates');
  assert.ok(safety.includes('PatientLiveSafetyScreen'), 'PatientSafetyScreen delegates to shared PatientLiveSafetyScreen');
  assert.ok(
    liveSafety.includes("'patient:capabilities_updated'") &&
      liveSafety.includes('`${user.id}:${props.role}:${props.circleId??\'\'}:${props.patientId}`'),
    'PatientLiveSafetyScreen subscribes to consent updates and keys by authenticated account and patient',
  );
  assert.ok(safeZones.includes("'patient:capabilities_updated'"), 'PatientSafeZonesScreen subscribes to consent updates');

  const familyUi = read('src/components/family/FamilyUI.tsx');
  assert.ok(
    familyUi.includes('prev&&prev.key===key?prev:null'),
    'useFamilyRead must preserve same-key data on refresh instead of wiping to null',
  );

  const usersSvc = read('modules/users/users.service.ts', BACKEND_ROOT);
  const awarenessSvc = read('modules/awareness/awareness.service.ts', BACKEND_ROOT);
  const locCtrl = read('modules/location/location.controller.ts', BACKEND_ROOT);
  assert.ok(
    usersSvc.includes('io.to(`user:${userId}`).emit(\'patient:capabilities_updated\'') &&
      usersSvc.includes('io.to(`patient:${userId}`).emit(\'patient:capabilities_updated\''),
    'Backend must broadcast patient:capabilities_updated to both user:<id> and patient:<id>',
  );
  assert.ok(
    awarenessSvc.includes('location_sharing_enabled: true') &&
      awarenessSvc.includes('location_access_allowed:') &&
      awarenessSvc.includes('freshness_tier:'),
    'awareness state:change must include consent & freshness metadata',
  );
  assert.ok(
    locCtrl.includes('freshness_tier:') && locCtrl.includes('location_freshness:'),
    'location current controller must return freshness & sharing_enabled fields',
  );
  console.log('  ✓ [PASS] 2. Backend room broadcast, coalesce bypass & Family/Caregiver listeners verified');
}

function testTaskCMapProviderArchitecture() {
  console.log('3. Testing Task C (MapLibre default, Google adapter fallback, configurable styles, India geo polygon, sanitized URLs)...');
  const prevProvider = process.env.EXPO_PUBLIC_MAP_PROVIDER;
  const prevStyle = process.env.EXPO_PUBLIC_MAP_STYLE_URL;
  const prevRaster = process.env.EXPO_PUBLIC_MAP_RASTER_TILE_URL;
  const prevGoogleKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  const prevFbKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  const prevDisable = process.env.EXPO_PUBLIC_DISABLE_NATIVE_MAPS;

  try {
    delete process.env.EXPO_PUBLIC_MAP_PROVIDER;
    delete process.env.EXPO_PUBLIC_MAP_STYLE_URL;
    delete process.env.EXPO_PUBLIC_MAP_RASTER_TILE_URL;
    delete process.env.EXPO_PUBLIC_DISABLE_NATIVE_MAPS;
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY = '';
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY = '';

    const mapCfg = loadTs('utils/mapConfig.ts', {
      'react-native': { Platform: { OS: 'android' }, Alert: { alert: () => {} }, Linking: { openURL: async () => {} } },
      '@maplibre/maplibre-react-native': {},
    });

    assert.strictEqual(mapCfg.resolveMapProvider(), 'maplibre', 'Default provider must be MapLibre');
    assert.strictEqual(mapCfg.isNativeMapDisabled(), false, 'MapLibre must NOT be disabled when Google Maps API key is missing');

    // Restricted OSM public tile server rejection
    assert.strictEqual(mapCfg.isRestrictedPublicOsmTileUrl('https://tile.openstreetmap.org/{z}/{x}/{y}.png'), true);
    assert.strictEqual(mapCfg.isOfflineTileDownloadAllowed('https://tile.openstreetmap.org/{z}/{x}/{y}.png'), false);

    process.env.EXPO_PUBLIC_MAP_STYLE_URL = 'https://tile.openstreetmap.org/style.json';
    assert.strictEqual(
      mapCfg.resolveMapLibreStyle(false),
      mapCfg.DEFAULT_MAPLIBRE_LIGHT_STYLE_URL,
      'Must reject restricted public OSM tile host in style config',
    );

    process.env.EXPO_PUBLIC_MAP_STYLE_URL = 'https://tiles.example.in/styles/surestep.json';
    assert.strictEqual(
      mapCfg.resolveMapLibreStyle(false),
      'https://tiles.example.in/styles/surestep.json',
      'Must accept configured HTTPS custom map style URL',
    );
    delete process.env.EXPO_PUBLIC_MAP_STYLE_URL;

    // Provider switch to Google only when valid API key is present
    assert.strictEqual(mapCfg.resolveMapProvider('google'), 'maplibre', 'Google adapter falls back to MapLibre when Android key missing');
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY = 'valid-test-key-xyz';
    assert.strictEqual(mapCfg.resolveMapProvider('google'), 'google', 'Google adapter selectable when key configured');

    // Attribution retains OpenStreetMap
    assert.ok(mapCfg.getMapAttributionText().includes('OpenStreetMap'));

    // Geodesic polygon circle for Bengaluru (250m)
    const ring = mapCfg.createCirclePolygonGeoJSON({ latitude: 12.9716, longitude: 77.5946 }, 250, 32);
    assert.strictEqual(ring.length, 33);
    assert.deepStrictEqual(ring[0], ring[32], 'Polygon ring must be closed');

    // External map URL sends ONLY coordinates (no patient name/medical info/IDs)
    const dirUrl = mapCfg.buildExternalMapUrl({ latitude: 12.9716123, longitude: 77.5946456 }, 'directions');
    assert.strictEqual(dirUrl, 'https://www.google.com/maps/dir/?api=1&destination=12.971612,77.594646');
    const viewUrl = mapCfg.buildExternalMapUrl({ latitude: 28.6139, longitude: 77.209 }, 'view');
    assert.strictEqual(viewUrl, 'https://www.google.com/maps/search/?api=1&query=28.613900,77.209000');
  } finally {
    process.env.EXPO_PUBLIC_MAP_PROVIDER = prevProvider;
    process.env.EXPO_PUBLIC_MAP_STYLE_URL = prevStyle;
    process.env.EXPO_PUBLIC_MAP_RASTER_TILE_URL = prevRaster;
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY = prevGoogleKey;
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY = prevFbKey;
    process.env.EXPO_PUBLIC_DISABLE_NATIVE_MAPS = prevDisable;
  }

  // Native build / Expo config / Podfile / active screen migration verification
  const pkg = JSON.parse(read('package.json'));
  const appJson = JSON.parse(read('app.json'));
  const podfile = read('ios/Podfile');
  const gradleProps = read('android/gradle.properties');
  assert.ok(pkg.dependencies['@maplibre/maplibre-react-native'], 'MapLibre package installed');
  assert.strictEqual(pkg.dependencies['react-native'], '0.81.5', 'React Native version preserved');
  assert.strictEqual(pkg.dependencies.expo, '~54.0.34', 'Expo SDK 54 preserved');
  assert.ok(appJson.expo.plugins.includes('@maplibre/maplibre-react-native'), 'MapLibre plugin registered in app.json');
  assert.ok(podfile.includes('$MLRN.post_install(installer)'), 'Podfile includes MapLibre post_install hook');
  assert.ok(gradleProps.includes('newArchEnabled=true'), 'Android New Architecture enabled');

  const publicMapView = read('src/components/shared/SureStepMapView.tsx');
  assert.ok(
    publicMapView.includes('MapLibreAdapter') && publicMapView.includes('GoogleMapsAdapter'),
    'Public SureStepMapView.tsx must wire MapLibre and Google Maps adapters',
  );

  const mapLibreAdapter = read('src/components/map/MapLibreAdapter.tsx');
  assert.ok(
    mapLibreAdapter.includes('lastCameraResetKeyRef') && !mapLibreAdapter.includes('didMountCameraRef'),
    'MapLibreAdapter must not reset camera on routine telemetry center ticks',
  );

  const cgMap = read('src/screens/caregiver/CaregiverPatientMapScreen.tsx');
  const liveSafety = read('src/components/safety/PatientLiveSafetyScreen.tsx');
  const liveLayout = read('src/components/safety/LiveSafetyMapLayout.tsx');
  assert.ok(
    cgMap.includes('PatientLiveSafetyScreen') && cgMap.includes('role="CAREGIVER"'),
    'CaregiverPatientMapScreen must delegate to shared PatientLiveSafetyScreen',
  );
  assert.ok(
    liveLayout.includes('cameraResetKey={cameraRevision}') && liveLayout.includes('SureStepMapView'),
    'LiveSafetyMapLayout must update camera without remounting on telemetry or center clicks',
  );
  assert.ok(
    !liveLayout.includes('Math.sin') && !liveLayout.includes('Math.cos') && !liveSafety.includes('Math.sin') && !liveSafety.includes('Math.cos'),
    'Shared live safety map must not fabricate Care Circle coordinates',
  );

  for (const screenRel of [
    'src/components/safety/LiveSafetyMapLayout.tsx',
    'src/screens/caregiver/CaregiverPatientLocationEditScreen.tsx',
    'src/screens/family/PatientSafeZonesScreen.tsx',
    'src/screens/family/PatientSafeZoneEditorScreen.tsx',
    'src/components/safety/SafetyUI.tsx',
  ]) {
    const src = read(screenRel);
    assert.ok(src.includes('SureStepMapView'), `${screenRel} must render SureStepMapView`);
    assert.ok(!src.includes('LeafletMapView'), `${screenRel} must not hardcode LeafletMapView`);
  }

  const leaflet = read('src/components/shared/LeafletMapView.tsx');
  assert.ok(!leaflet.includes('tile.openstreetmap.org'), 'Leaflet fallback must not hardcode public tile.openstreetmap.org');

  console.log('  ✓ [PASS] 3. MapLibre default, Google adapter, OSM policy guard & active screens verified');
}

(async () => {
  try {
    await testTaskBBehavioral();
    testTaskBStaticWiring();
    testTaskCMapProviderArchitecture();
    console.log('\n✅ ALL GEOFENCING & MAPLIBRE MIGRATION CHECKS PASSED!');
  } catch (err) {
    console.error('❌ Verification failed:', err);
    process.exit(1);
  }
})();
