/**
 * SureStep — scripts/test_targeted_patient_fixes.js
 *
 * Verifies Task B frontend logic without device/emulator:
 *  - Country-aware emergency dialing & phone sanitization (India 112, US 911, UK 999, AU 000)
 *  - Encrypted account-scoped offline cache (SecureStore key + HMAC integrity + TTL + purge on logout/switch/revocation + web fail-closed)
 *  - Offline routine completion & undo queue (FIFO replay, clientOpId, 4xx drop, 401/403 revocation purge)
 *  - Custom & Activity routine categories, optional vs required progress rules, early confirmation timezone + medication non-suppression
 *  - Static integration checks for HomeHeader, RoleNavigator, AuthContext, PatientHomeScreen, PatientFamilyScreen, PatientConnectFamilyScreen
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Module = require('node:module');
const crypto = require('node:crypto');
const babel = require('@babel/core');

const root = path.resolve(__dirname, '..');
const srcRoot = path.join(root, 'src');
const cache = new Map();

const memAsyncStorage = new Map();
const memSecureStore = new Map();
let secureStoreAvailable = true;

function loadTsModule(relPath) {
  const fullPath = path.resolve(srcRoot, relPath);
  if (cache.has(fullPath)) return cache.get(fullPath).exports;

  const mod = new Module(fullPath);
  mod.filename = fullPath;
  mod.paths = Module._nodeModulePaths(path.dirname(fullPath));
  cache.set(fullPath, mod);

  const source = fs.readFileSync(fullPath, 'utf8');
  const transformed = babel.transformSync(source, {
    filename: fullPath,
    presets: ['babel-preset-expo'],
    babelrc: false,
    configFile: false,
  });

  const origLoad = Module._load;
  Module._load = function (request, parent) {
    if (request === 'react-native') {
      return { Platform: { OS: 'android' }, Alert: { alert: () => {} } };
    }
    if (request === './apiClient' || request.endsWith('/apiClient')) {
      return { __esModule: true, default: {}, API_BASE_URL: 'https://api.surestep.test/api/v1' };
    }
    if (request === '@react-native-async-storage/async-storage') {
      return {
        __esModule: true,
        default: {
          getItem: async (k) => (memAsyncStorage.has(k) ? memAsyncStorage.get(k) : null),
          setItem: async (k, v) => { memAsyncStorage.set(k, v); },
          removeItem: async (k) => { memAsyncStorage.delete(k); },
          getAllKeys: async () => Array.from(memAsyncStorage.keys()),
        },
      };
    }
    if (request === 'expo-secure-store') {
      return {
        WHEN_UNLOCKED_THIS_DEVICE_ONLY: 4,
        isAvailableAsync: async () => secureStoreAvailable,
        getItemAsync: async (k) => (memSecureStore.has(k) ? memSecureStore.get(k) : null),
        setItemAsync: async (k, v) => { memSecureStore.set(k, v); },
        deleteItemAsync: async (k) => { memSecureStore.delete(k); },
      };
    }
    if (request === 'expo-crypto') {
      return {
        CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
        randomUUID: () => crypto.randomUUID(),
        getRandomBytesAsync: async (len) => new Uint8Array(crypto.randomBytes(len)),
        digest: async (_alg, data) => new Uint8Array(crypto.createHash('sha256').update(Buffer.from(data)).digest()),
      };
    }
    if (request.startsWith('.')) {
      const base = path.resolve(path.dirname(parent.filename), request);
      for (const ext of ['.ts', '.tsx', '.js']) {
        if (fs.existsSync(base + ext)) {
          return loadTsModule(path.relative(srcRoot, base + ext));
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

const emergencyUtils = loadTsModule('utils/emergencyUtils.ts');
const offlineCache = loadTsModule('utils/offlineCache.ts');
const offlineQueue = loadTsModule('utils/offlineRoutineQueue.ts');
const routineUtils = loadTsModule('utils/routineUtils.ts');

(async () => {
  // 1. Country-aware emergency dialing
  assert.deepStrictEqual(
    emergencyUtils.resolveCountryEmergencyNumber({ userPhone: '+919876543210' }),
    { countryCode: 'IN', emergencyNumber: '112' },
  );
  assert.deepStrictEqual(
    emergencyUtils.resolveCountryEmergencyNumber({ timeZone: 'Asia/Kolkata' }),
    { countryCode: 'IN', emergencyNumber: '112' },
  );
  assert.deepStrictEqual(
    emergencyUtils.resolveCountryEmergencyNumber({ userPhone: '+14155551234', timeZone: 'America/Los_Angeles' }),
    { countryCode: 'US', emergencyNumber: '911' },
  );
  assert.deepStrictEqual(
    emergencyUtils.resolveCountryEmergencyNumber({ userPhone: '+447911123456' }),
    { countryCode: 'GB', emergencyNumber: '999' },
  );
  assert.equal(emergencyUtils.sanitizeDialablePhone(' +91 98765-43210 '), '+919876543210');
  assert.equal(emergencyUtils.sanitizeDialablePhone('123'), null);
  console.log('✓ [PASS] 1. Country-aware offline emergency number & contact sanitization');

  // 2. Account-scoped encrypted offline cache: encryption, tamper rejection, expiry, purge
  const userA = '11111111-1111-4111-8111-11111111111a';
  const userB = '22222222-2222-4222-8222-22222222222b';
  const t0 = 1_700_000_000_000;

  const wrote = await offlineCache.writeEncryptedUserCache(userA, 'routines:2026-12-07', [{ id: 'occ-1', secretTitle: 'Take Donepezil' }], 48 * 3600 * 1000, t0);
  assert.equal(wrote, true);

  // Ciphertext in AsyncStorage must NOT contain plaintext string
  const rawStored = Array.from(memAsyncStorage.values()).join('\n');
  assert.ok(!rawStored.includes('Take Donepezil'), 'Stored offline payload must be encrypted');

  // Wrong account cannot read User A cache
  const crossUser = await offlineCache.readEncryptedUserCache(userB, 'routines:2026-12-07', { now: t0 + 1000 });
  assert.equal(crossUser, null);

  // Authorized user reads & gets stale indicator when past threshold
  const freshRead = await offlineCache.readEncryptedUserCache(userA, 'routines:2026-12-07', { staleAfterMs: 60_000, now: t0 + 10_000 });
  assert.equal(freshRead.value[0].secretTitle, 'Take Donepezil');
  assert.equal(freshRead.isStale, false);
  const staleRead = await offlineCache.readEncryptedUserCache(userA, 'routines:2026-12-07', { staleAfterMs: 60_000, now: t0 + 120_000 });
  assert.equal(staleRead.isStale, true);

  // Expired cache purges itself and returns null
  const expiredRead = await offlineCache.readEncryptedUserCache(userA, 'routines:2026-12-07', { now: t0 + 49 * 3600 * 1000 });
  assert.equal(expiredRead, null);

  // Tampered Poly1305 AEAD ciphertext/tag fails closed and wipes ciphertext
  await offlineCache.writeEncryptedUserCache(userA, 'people', [{ name: 'Asha' }], 60_000, t0);
  const envKey = Array.from(memAsyncStorage.keys()).find((k) => k.includes('people'));
  const tampered = JSON.parse(memAsyncStorage.get(envKey));
  assert.equal(tampered.alg, 'XCHACHA20-POLY1305');
  tampered.cipherHex = 'f0'.repeat(Math.max(16, Math.floor(tampered.cipherHex.length / 2)));
  memAsyncStorage.set(envKey, JSON.stringify(tampered));
  assert.equal(await offlineCache.readEncryptedUserCache(userA, 'people', { now: t0 + 100 }), null);
  assert.equal(memAsyncStorage.has(envKey), false);

  // Offline eligibility for previously authenticated PATIENT only, 7d limit, purged on logout
  await offlineCache.saveOfflineAuthSnapshot({
    firebaseUid: 'fb-pat-1',
    user: { id: userA, phone: '+919876543210', name: 'Ramesh', role: 'PATIENT' },
    careContext: { relationships: [], profiles: { hasPatientProfile: true, hasCaregiverProfile: false, hasFamilyProfile: false, hasActiveCareCircle: false, canManageOwnRoutines: true } },
    emergencyContact: { emergency_contact_name: 'Meera', emergency_contact_phone: '+919811112222', emergency_contact_relation: 'Daughter', updatedAt: new Date(t0).toISOString() },
    verifiedAt: t0,
  }, t0);
  assert.ok(await offlineCache.getEligibleOfflineAuthSnapshot('fb-pat-1', t0 + 2 * 24 * 3600 * 1000));
  assert.equal(await offlineCache.getEligibleOfflineAuthSnapshot('fb-pat-1', t0 + 8 * 24 * 3600 * 1000), null);

  // Local preference update must NOT extend offline auth snapshot verifiedAt / expiresAt
  await offlineCache.saveOfflineAuthSnapshot({
    firebaseUid: 'fb-pat-1',
    user: { id: userA, phone: '+919876543210', name: 'Ramesh', role: 'PATIENT' },
    careContext: { relationships: [], profiles: { hasPatientProfile: true, hasCaregiverProfile: false, hasFamilyProfile: false } },
    verifiedAt: t0,
  }, t0);
  const prefDay = t0 + 5 * 24 * 3600 * 1000;
  const prefUpdated = await offlineCache.updateOfflineAuthSnapshotFields(
    'fb-pat-1',
    userA,
    (prev) => ({
      ...prev,
      user: { ...prev.user, suppress_early_routine_confirmation: true },
      careContext: { ...prev.careContext, preferences: { suppressEarlyRoutineConfirmation: true } },
    }),
    prefDay,
  );
  assert.equal(prefUpdated, true);
  const snapAfterPref = await offlineCache.getEligibleOfflineAuthSnapshot('fb-pat-1', prefDay + 1000);
  assert.equal(snapAfterPref.verifiedAt, t0);
  assert.equal(snapAfterPref.expiresAt, t0 + offlineCache.OFFLINE_CACHE_TTLS.AUTH_SESSION_MS);
  assert.equal(snapAfterPref.careContext.preferences.suppressEarlyRoutineConfirmation, true);
  assert.equal(await offlineCache.getEligibleOfflineAuthSnapshot('fb-pat-1', t0 + 8 * 24 * 3600 * 1000), null);

  // Session epoch fencing blocks stale async cache writes after logout or account switch
  const epA = offlineCache.setOfflineCacheActiveUser(userA);
  offlineCache.setOfflineCacheActiveUser(null); // logout happened mid-flight
  const staleAfterLogout = await offlineCache.writeEncryptedUserCache(userA, 'stale_write', { secret: 1 }, 60_000, t0, { sessionEpoch: epA });
  assert.equal(staleAfterLogout, false);
  const epB = offlineCache.setOfflineCacheActiveUser(userB); // switched to B before A wrote
  const crossUserWrite = await offlineCache.writeEncryptedUserCache(userA, 'cross_write', { secret: 1 }, 60_000, t0, { sessionEpoch: epB });
  assert.equal(crossUserWrite, false);
  offlineCache.resetOfflineCacheSessionFenceForTest();

  await offlineCache.saveOfflineAuthSnapshot({
    firebaseUid: 'fb-pat-2',
    user: { id: userB, phone: '+919876543211', name: 'Sita', role: 'PATIENT' },
    careContext: { relationships: [], profiles: { hasPatientProfile: true, hasCaregiverProfile: false, hasFamilyProfile: false } },
    verifiedAt: t0,
  }, t0);
  await offlineCache.purgeOfflineCacheForUser(userB, 'fb-pat-2');
  assert.equal(await offlineCache.getEligibleOfflineAuthSnapshot('fb-pat-2', t0 + 1000), null);

  // Fail closed when SecureStore unavailable (e.g., Web)
  secureStoreAvailable = false;
  assert.equal(await offlineCache.writeEncryptedUserCache(userA, 'web_secret', { x: 1 }, 60_000, t0), false);
  secureStoreAvailable = true;
  console.log('✓ [PASS] 2. Account-scoped XChaCha20-Poly1305 AEAD cache, expiry immutability & session fence');

  // 3. Offline routine completion & undo queue reconciliation
  await offlineQueue.clearOfflineRoutineQueue(userA);
  const enq1 = await offlineQueue.enqueueOfflineRoutineOperation({
    userId: userA,
    patientId: userA,
    routineId: 'r1',
    occurrenceId: 'occ-1',
    title: 'Morning Walk',
    scheduledDate: '2026-12-07',
    opType: 'COMPLETE',
    notes: 'Completed offline',
  }, t0);
  const enq2 = await offlineQueue.enqueueOfflineRoutineOperation({
    userId: userA,
    patientId: userA,
    routineId: 'r1',
    occurrenceId: 'occ-1',
    title: 'Morning Walk',
    scheduledDate: '2026-12-07',
    opType: 'UNDO',
    reason: 'Wrong tap',
  }, t0 + 1000);
  assert.equal(enq1.ok, true);
  assert.equal(enq2.ok, true);
  assert.ok(enq1.operation.clientOpId && enq2.operation.clientOpId && enq1.operation.clientOpId !== enq2.operation.clientOpId);

  const executed = [];
  const recOk = await offlineQueue.reconcileOfflineRoutineQueue(userA, {
    signOff: async (id, notes, cid) => { executed.push({ type: 'COMPLETE', id, notes, cid }); },
    undo: async (id, reason, cid) => { executed.push({ type: 'UNDO', id, reason, cid }); },
  }, t0 + 2000);
  assert.deepStrictEqual(recOk, {
    syncedCount: 2,
    droppedCount: 0,
    remainingCount: 0,
    authRevoked: false,
    rejectedOperations: [],
    storageWriteFailed: false,
  });
  assert.deepStrictEqual(executed.map((e) => e.type), ['COMPLETE', 'UNDO']);
  assert.equal((await offlineQueue.readOfflineRoutineQueue(userA)).length, 0);

  // Storage failure during enqueue never fakes success
  secureStoreAvailable = false;
  const failedStorage = await offlineQueue.enqueueOfflineRoutineOperation({
    userId: userA, patientId: userA, routineId: 'r1', occurrenceId: 'occ-fail', scheduledDate: '2026-12-07', opType: 'COMPLETE',
  }, t0 + 2100);
  assert.equal(failedStorage.ok, false);
  assert.equal(failedStorage.code, 'STORAGE_FAILED');
  secureStoreAvailable = true;

  // Concurrent enqueues and replay never drop operations; capacity rejects loudly at 100
  const parallel = [];
  for (let i = 0; i < 10; i++) {
    parallel.push(offlineQueue.enqueueOfflineRoutineOperation({
      userId: userA, patientId: userA, routineId: 'r1', occurrenceId: `occ-par-${i}`, scheduledDate: '2026-12-07', opType: 'COMPLETE',
    }, t0 + 2200 + i));
  }
  const parallelResults = await Promise.all(parallel);
  assert.ok(parallelResults.every((r) => r.ok));
  assert.equal((await offlineQueue.readOfflineRoutineQueue(userA, t0 + 2300)).length, 10);

  // Concurrent enqueue WHILE replay is in flight must survive differential commit
  let midReplayResolve;
  const midReplayStarted = new Promise((r) => { midReplayResolve = r; });
  const replayPromise = offlineQueue.reconcileOfflineRoutineQueue(userA, {
    signOff: async (id) => {
      if (id === 'occ-par-0') {
        midReplayResolve();
        await new Promise((r) => setTimeout(r, 30));
      }
      if (id === 'occ-par-1') {
        const err = new Error('Occurrence expired');
        err.response = { status: 400, data: { error: { message: 'Already overdue' } } };
        throw err;
      }
    },
    undo: async () => {},
  }, t0 + 2400);
  await midReplayStarted;
  const addedDuringReplay = await offlineQueue.enqueueOfflineRoutineOperation({
    userId: userA, patientId: userA, routineId: 'r1', occurrenceId: 'occ-concurrent', title: 'Tea Time', scheduledDate: '2026-12-07', opType: 'COMPLETE',
  }, t0 + 2450);
  assert.equal(addedDuringReplay.ok, true);
  const replayOut = await replayPromise;
  assert.equal(replayOut.syncedCount, 9);
  assert.equal(replayOut.droppedCount, 1);
  assert.equal(replayOut.rejectedOperations.length, 1);
  assert.equal(replayOut.rejectedOperations[0].reason, 'Already overdue');
  const postReplayQueue = await offlineQueue.readOfflineRoutineQueue(userA, t0 + 2500);
  assert.deepStrictEqual(postReplayQueue.map((q) => q.occurrenceId), ['occ-concurrent']);
  await offlineQueue.clearOfflineRoutineQueue(userA);

  // Queue capacity of 100 never silently truncates older entries
  for (let i = 0; i < 100; i++) {
    const res = await offlineQueue.enqueueOfflineRoutineOperation({
      userId: userA, patientId: userA, routineId: 'r1', occurrenceId: `cap-${i}`, scheduledDate: '2026-12-07', opType: 'COMPLETE',
    }, t0 + 2600);
    assert.equal(res.ok, true);
  }
  const overCap = await offlineQueue.enqueueOfflineRoutineOperation({
    userId: userA, patientId: userA, routineId: 'r1', occurrenceId: 'cap-100', scheduledDate: '2026-12-07', opType: 'COMPLETE',
  }, t0 + 2700);
  assert.equal(overCap.ok, false);
  assert.equal(overCap.code, 'QUEUE_FULL');
  assert.equal((await offlineQueue.readOfflineRoutineQueue(userA, t0 + 2700))[0].occurrenceId, 'cap-0');
  await offlineQueue.clearOfflineRoutineQueue(userA);

  // 401/403 during reconciliation clears queue & reports authRevoked=true
  await offlineQueue.enqueueOfflineRoutineOperation({
    userId: userA, patientId: userA, routineId: 'r1', occurrenceId: 'occ-2', scheduledDate: '2026-12-07', opType: 'COMPLETE',
  }, t0 + 3000);
  const recRevoked = await offlineQueue.reconcileOfflineRoutineQueue(userA, {
    signOff: async () => { const err = new Error('Revoked'); err.response = { status: 403 }; throw err; },
    undo: async () => {},
  }, t0 + 4000);
  assert.equal(recRevoked.authRevoked, true);
  assert.equal((await offlineQueue.readOfflineRoutineQueue(userA)).length, 0);
  console.log('✓ [PASS] 3. Offline routine queue lock, differential FIFO replay, capacity & rejection feedback');

  // 4. Custom & Activity categories, Medication required guard, Early completion timezone logic
  const invalidCustom = routineUtils.validateRoutineForm({
    title: 'Drink water', category: 'CUSTOM', categoryLabel: 'A', linkedActivityId: null, isOptional: false, scheduleTimezone: 'Asia/Kolkata',
    legacyCategory: null, frequency: 'DAILY', recurrencePreset: 'DAILY', times: ['09:00'], daysOfWeek: [0,1,2,3,4,5,6], steps: [], familyNotes: '',
  });
  assert.equal(invalidCustom.valid, false);
  const validCustom = routineUtils.validateRoutineForm({
    title: 'Drink water', category: 'CUSTOM', categoryLabel: 'Hydration', linkedActivityId: null, isOptional: true, scheduleTimezone: 'Asia/Kolkata',
    legacyCategory: null, frequency: 'DAILY', recurrencePreset: 'DAILY', times: ['09:00'], daysOfWeek: [0,1,2,3,4,5,6], steps: [], familyNotes: '',
  });
  assert.equal(validCustom.valid, true);

  const invalidAct = routineUtils.validateRoutineForm({
    title: 'Brain game', category: 'ACTIVITY', categoryLabel: '', linkedActivityId: 'unknown-game', isOptional: true, scheduleTimezone: 'Asia/Kolkata',
    legacyCategory: null, frequency: 'DAILY', recurrencePreset: 'DAILY', times: ['16:00'], daysOfWeek: [0,1,2,3,4,5,6], steps: [], familyNotes: '',
  });
  assert.equal(invalidAct.valid, false);
  const validAct = routineUtils.validateRoutineForm({
    title: 'Brain game', category: 'ACTIVITY', categoryLabel: '', linkedActivityId: 'memory-match', isOptional: true, scheduleTimezone: 'Asia/Kolkata',
    legacyCategory: null, frequency: 'DAILY', recurrencePreset: 'DAILY', times: ['16:00'], daysOfWeek: [0,1,2,3,4,5,6], steps: [], familyNotes: '',
  });
  assert.equal(validAct.valid, true);

  const optionalMed = routineUtils.validateRoutineForm({
    title: 'Morning tablet', category: 'MEDICATION', categoryLabel: '', linkedActivityId: null, isOptional: true, scheduleTimezone: 'Asia/Kolkata',
    legacyCategory: null, frequency: 'DAILY', recurrencePreset: 'DAILY', times: ['08:00'], daysOfWeek: [0,1,2,3,4,5,6], steps: [], familyNotes: '',
  });
  assert.equal(optionalMed.valid, false);

  // 04:00 UTC is 09:30 Asia/Kolkata -> 10:00 IST is early, 09:00 IST is not early
  const sampleNow = new Date('2026-12-07T04:00:00.000Z');
  assert.equal(routineUtils.isEarlyOccurrenceCompletion({
    scheduled_date: '2026-12-07', scheduled_time: '10:00:00', schedule_timezone: 'Asia/Kolkata', status: 'SCHEDULED',
  }, sampleNow), true);
  assert.equal(routineUtils.isEarlyOccurrenceCompletion({
    scheduled_date: '2026-12-07', scheduled_time: '09:00:00', schedule_timezone: 'Asia/Kolkata', status: 'SCHEDULED',
  }, sampleNow), false);
  console.log('✓ [PASS] 4. Custom & Activity validation, optional guard & timezone early-completion check');

  // 5. Static safety checks on screens/contexts (no UI redesign, Care/Activities preserved)
  const homeHeader = fs.readFileSync(path.join(srcRoot, 'components/patient/home/HomeHeader.tsx'), 'utf8');
  const roleNav = fs.readFileSync(path.join(srcRoot, 'navigation/RoleNavigator.tsx'), 'utf8');
  const authCtx = fs.readFileSync(path.join(srcRoot, 'context/AuthContext.tsx'), 'utf8');
  const connectFamily = fs.readFileSync(path.join(srcRoot, 'screens/patient/PatientConnectFamilyScreen.tsx'), 'utf8');
  const patHome = fs.readFileSync(path.join(srcRoot, 'screens/patient/PatientHomeScreen.tsx'), 'utf8');
  const routineConfirm = fs.readFileSync(path.join(srcRoot, 'utils/routineConfirmation.ts'), 'utf8');
  const todaySched = fs.readFileSync(path.join(srcRoot, 'components/patient/home/TodaySchedule.tsx'), 'utf8');
  const apiClientSrc = fs.readFileSync(path.join(srcRoot, 'services/apiClient.ts'), 'utf8');

  assert.ok(homeHeader.includes('resolveCountryEmergencyNumber'));
  assert.ok(homeHeader.includes('hasActiveCareCircle') && homeHeader.includes('emergency_notified === true'));
  assert.ok(roleNav.includes('Use offline') && roleNav.includes('Retry'));
  assert.ok(authCtx.includes('REVOKED_FIREBASE_CODES') && authCtx.includes('purgeOfflineCacheForUser'));
  assert.ok(authCtx.includes('updateOfflineAuthSnapshotFields') && authCtx.includes('setOfflineCacheActiveUser'));
  assert.ok(connectFamily.includes('isOfflineMode') && connectFamily.includes('requires an active internet connection'));
  assert.ok(!patHome.includes('locationSharingEnabled === false') && patHome.includes('locationSharingEnabled !== true'));
  assert.ok(patHome.includes('syncConflicts') && patHome.includes('Finished early?'));
  assert.ok(!apiClientSrc.includes('timeout: 45_000'));
  assert.ok(routineConfirm.includes("category || '').toUpperCase() === 'MEDICATION'") && routineConfirm.includes('!isMedication && onSuppressFutureNonMedication'));
  assert.ok(todaySched.includes('!i.rawItem?.is_optional'));
  console.log('✓ [PASS] 5. UI integration & restriction invariants verified');

  console.log('\n✅ TARGETED PATIENT FIXES FRONTEND VERIFICATION PASSED (5/5 GROUPS)');
})().catch((e) => {
  console.error('❌ VERIFICATION FAILED:', e);
  process.exit(1);
});
