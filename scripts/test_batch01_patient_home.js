/**
 * SureStep — scripts/test_batch01_patient_home.js
 *
 * Regression & security verification suite for Batch 01 (Patient Home & Navigation):
 *   1. Local calendar date & 24h time helpers (timezone / midnight rollover)
 *   2. selectCurrentRoutineOccurrence ordering, time awareness, selection & CANCELLED exclusion
 *   3. Media URI origin & path validation (blocks credential leakage to foreign hosts)
 *   4. Static & contract checks on Batch 01 overlay components
 *
 * Run: node scripts/test_batch01_patient_home.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const babel = require('@babel/core');

const srcRoot = path.resolve(__dirname, '../src');
const cache = new Map();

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
  Module._load = function (request, parent, isMain) {
    if (request === 'react-native') {
      return { Platform: { OS: 'android' } };
    }
    if (request === './apiClient' || request.endsWith('/apiClient')) {
      return { __esModule: true, default: {} };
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

const dateUtils = loadTsModule('utils/dateUtils.ts');
const mediaUri = loadTsModule('utils/routineMediaUri.ts');
const routineUtils = loadTsModule('utils/routineUtils.ts');

let passed = 0;
let total = 0;
function test(name, fn) {
  total += 1;
  fn();
  passed += 1;
  console.log(`  ✓ [PASS] ${name}`);
}

console.log('======================================================================');
console.log('BATCH 01 — PATIENT HOME, SELECTION, TIMEZONE & MEDIA SECURITY SUITE');
console.log('======================================================================\n');

test('formatLocalYYYYMMDD uses local calendar date rather than UTC date', () => {
  // Construct local date 2026-12-02 01:30 in local TZ (which in IST is still Dec 1 UTC)
  const localMidnightPast = new Date(2026, 11, 2, 1, 30, 0);
  assert.strictEqual(dateUtils.formatLocalYYYYMMDD(localMidnightPast), '2026-12-02');
  assert.strictEqual(dateUtils.formatLocalHHMM(localMidnightPast), '01:30');
});

test('selectCurrentRoutineOccurrence sorts chronologically, prioritizes ONGOING/arrived SCHEDULED, and skips CANCELLED', () => {
  const nowMorning = new Date(2026, 11, 2, 9, 15, 0); // 09:15 local

  // Unsorted input with CANCELLED trailing item
  const mixed = [
    { id: 'c', scheduled_time: '20:00', status: 'CANCELLED' },
    { id: 'b', scheduled_time: '13:00', status: 'SCHEDULED' },
    { id: 'a', scheduled_time: '08:00', status: 'COMPLETED' },
  ];
  assert.strictEqual(routineUtils.selectCurrentRoutineOccurrence(mixed, nowMorning).id, 'b');

  // If all remaining items are completed or cancelled, never pick CANCELLED
  const donePlusCancelled = [
    { id: 'd1', scheduled_time: '08:00', status: 'COMPLETED' },
    { id: 'c1', scheduled_time: '20:00', status: 'CANCELLED' },
  ];
  assert.strictEqual(routineUtils.selectCurrentRoutineOccurrence(donePlusCancelled, nowMorning).id, 'd1');

  // Only cancelled -> returns null
  assert.strictEqual(
    routineUtils.selectCurrentRoutineOccurrence([{ id: 'c1', scheduled_time: '10:00', status: 'CANCELLED' }], nowMorning),
    null,
  );

  // ONGOING beats OVERDUE and future SCHEDULED
  const withOngoing = [
    { id: 'ov', scheduled_time: '07:00', status: 'OVERDUE' },
    { id: 'sc', scheduled_time: '14:00', status: 'SCHEDULED' },
    { id: 'on', scheduled_time: '09:00', status: 'ONGOING' },
  ];
  assert.strictEqual(routineUtils.selectCurrentRoutineOccurrence(withOngoing, nowMorning).id, 'on');

  // Explicit user selection overrides default unless CANCELLED
  assert.strictEqual(routineUtils.selectCurrentRoutineOccurrence(withOngoing, nowMorning, 'sc').id, 'sc');
  assert.strictEqual(routineUtils.selectCurrentRoutineOccurrence(donePlusCancelled, nowMorning, 'c1').id, 'd1');
});

test('classifyRoutineImageUri & isTrustedApiRequestTarget enforce exact trusted API origin and media path', () => {
  const apiBase = 'https://surestep-backend-1.onrender.com/api/v1';
  const pid = '11111111-1111-4111-8111-111111111111';
  const mid = '22222222-2222-4222-8222-222222222222';

  // Relative valid routine media path -> trusted + requiresAuth
  const relMedia = mediaUri.classifyRoutineImageUri(`/patients/${pid}/routines/media/${mid}`, apiBase);
  assert.strictEqual(relMedia.kind, 'authorized-media');
  assert.strictEqual(relMedia.requiresAuth, true);
  assert.strictEqual(
    relMedia.resolvedUrl,
    `https://surestep-backend-1.onrender.com/api/v1/patients/${pid}/routines/media/${mid}`,
  );

  // Full valid same-origin media URL -> trusted + requiresAuth
  const absMedia = mediaUri.classifyRoutineImageUri(
    `https://surestep-backend-1.onrender.com/api/v1/patients/${pid}/routines/media/${mid}`,
    apiBase,
  );
  assert.strictEqual(absMedia.kind, 'authorized-media');
  assert.strictEqual(absMedia.requiresAuth, true);

  // External host trying to spoof `/routines/media/` substring -> NEVER requiresAuth
  const spoofedExternal = mediaUri.classifyRoutineImageUri(
    `https://evil.example.com/api/v1/patients/${pid}/routines/media/${mid}`,
    apiBase,
  );
  assert.strictEqual(spoofedExternal.requiresAuth, false);
  assert.strictEqual(spoofedExternal.kind, 'public-external');

  // Downgraded http:// or protocol-relative //evil.com or embedded credentials -> blocked/no-auth
  const httpDowngrade = mediaUri.classifyRoutineImageUri(
    `http://surestep-backend-1.onrender.com/api/v1/patients/${pid}/routines/media/${mid}`,
    apiBase,
  );
  assert.strictEqual(httpDowngrade.requiresAuth, false);

  const protoRel = mediaUri.classifyRoutineImageUri(`//evil.com/patients/${pid}/routines/media/${mid}`, apiBase);
  assert.strictEqual(protoRel.kind, 'blocked');
  assert.strictEqual(protoRel.requiresAuth, false);

  const userInfoSpoof = mediaUri.classifyRoutineImageUri(
    `https://surestep-backend-1.onrender.com@evil.com/patients/${pid}/routines/media/${mid}`,
    apiBase,
  );
  assert.strictEqual(userInfoSpoof.kind, 'blocked');
  assert.strictEqual(userInfoSpoof.requiresAuth, false);

  // Legacy /uploads/ path -> blocked
  const legacyUpload = mediaUri.classifyRoutineImageUri('/uploads/pic.jpg', apiBase);
  assert.strictEqual(legacyUpload.kind, 'blocked');
  assert.strictEqual(legacyUpload.requiresAuth, false);

  // Local draft URIs -> local & never require auth
  for (const draft of [
    'file:///tmp/photo.jpg',
    'content://media/external/images/media/42',
    'ph://1234',
    'assets-library://asset/asset.JPG?id=1',
    'blob:http://localhost:8081/uuid',
  ]) {
    const res = mediaUri.classifyRoutineImageUri(draft, apiBase);
    assert.strictEqual(res.kind, 'local', `Expected local for ${draft}`);
    assert.strictEqual(res.requiresAuth, false, `Expected requiresAuth=false for ${draft}`);
  }

  // apiClient trusted request guard
  assert.strictEqual(mediaUri.isTrustedApiRequestTarget('/patients/1/routines', apiBase, apiBase), true);
  assert.strictEqual(mediaUri.isTrustedApiRequestTarget('https://evil.com/steal', apiBase, apiBase), false);
  assert.strictEqual(mediaUri.isTrustedApiRequestTarget('//evil.com/steal', apiBase, apiBase), false);
});

test('Batch 01 Patient Home UI contracts remove Ask for Help and enforce single completion CTA', () => {
  const cardSrc = fs.readFileSync(path.resolve(srcRoot, 'components/patient/home/CurrentRoutineCard.tsx'), 'utf8');
  const homeSrc = fs.readFileSync(path.resolve(srcRoot, 'screens/patient/PatientHomeScreen.tsx'), 'utf8');
  const authImgSrc = fs.readFileSync(path.resolve(srcRoot, 'components/routines/AuthorizedRoutineImage.tsx'), 'utf8');

  assert.ok(!cardSrc.includes('Ask for Help'), 'Misleading Ask for Help label must not exist');
  assert.ok(cardSrc.includes("I've done this"), "Full-width I've done this button must exist");
  assert.ok(cardSrc.includes('View instructions'), 'Conditional View instructions button must exist');
  assert.ok(homeSrc.includes('onViewInstructions={handleViewInstructions}'), 'PatientHomeScreen must wire onViewInstructions');
  assert.ok(homeSrc.includes('useTasks()'), 'PatientHomeScreen must use authoritative TaskContext');
  assert.ok(homeSrc.includes('submittingIdRef'), 'PatientHomeScreen must have synchronous duplicate-tap guard');
  assert.ok(!homeSrc.includes('new Date().toISOString().split'), 'PatientHomeScreen must not compute todayStr from UTC toISOString');
  assert.ok(authImgSrc.includes('classifyRoutineImageUri'), 'AuthorizedRoutineImage must validate origin/path strictly');
  assert.ok(authImgSrc.includes('onImageErrorRef'), 'AuthorizedRoutineImage must stabilize callback ref');
});

console.log(`\n✅ ${passed}/${total} Batch 01 patient home & security checks passed!`);
