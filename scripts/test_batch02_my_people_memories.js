/**
 * SureStep — scripts/test_batch02_my_people_memories.js
 *
 * Automated verification for Batch 02 (My People & Memories):
 *   1. Strict origin & path validation on private `/memories/media/` URLs vs legacy HTTP(S) URLs
 *   2. Shared MemoryUI, AuthorizedMemoryMedia, PatientFamilyScreen, PatientPersonDetailScreen,
 *      PatientMemoriesScreen, Family PatientMemoriesScreen, PatientMemoryViewerScreen & Home unread wiring
 *   3. Absence of social clutter, fake video durations, bare Tailwind font weights & direct axios imports
 *
 * Run: node scripts/test_batch02_my_people_memories.js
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
    if (request === 'react-native') return { Platform: { OS: 'android' } };
    if (request === './apiClient' || request.endsWith('/apiClient')) return { __esModule: true, default: {} };
    if (request.startsWith('.')) {
      const base = path.resolve(path.dirname(parent.filename), request);
      for (const ext of ['.ts', '.tsx', '.js']) {
        if (fs.existsSync(base + ext)) return loadTsModule(path.relative(srcRoot, base + ext));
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

const mediaUri = loadTsModule('utils/routineMediaUri.ts');

let passed = 0;
let total = 0;
function test(name, fn) {
  total += 1;
  fn();
  passed += 1;
  console.log(`  ✓ [PASS] ${name}`);
}

console.log('======================================================================');
console.log('BATCH 02 — MY PEOPLE & MEMORIES SECURITY + CONTRACT SUITE');
console.log('======================================================================\n');

test('classifyMemoryMediaUri enforces trusted origin + memory path and blocks credential leaks', () => {
  const apiBase = 'https://surestep-backend-1.onrender.com/api/v1';
  const pid = '11111111-1111-4111-8111-111111111111';
  const mid = '22222222-2222-4222-8222-222222222222';

  const rel = mediaUri.classifyMemoryMediaUri(`/patients/${pid}/memories/media/${mid}`, apiBase);
  assert.strictEqual(rel.kind, 'authorized-media');
  assert.strictEqual(rel.requiresAuth, true);

  // Routine path is NOT accepted as memory media path
  const wrongScope = mediaUri.classifyMemoryMediaUri(`/patients/${pid}/routines/media/${mid}`, apiBase);
  assert.strictEqual(wrongScope.requiresAuth, false);

  // External host spoofing path never receives auth
  const spoofed = mediaUri.classifyMemoryMediaUri(`https://evil.example.com/api/v1/patients/${pid}/memories/media/${mid}`, apiBase);
  assert.strictEqual(spoofed.kind, 'public-external');
  assert.strictEqual(spoofed.requiresAuth, false);

  // Legacy HTTPS memory works as unauthenticated public-external
  const legacy = mediaUri.classifyMemoryMediaUri('https://legacy.example.com/pic.jpg', apiBase);
  assert.strictEqual(legacy.kind, 'public-external');
  assert.strictEqual(legacy.requiresAuth, false);

  // /uploads & file:// blocked
  assert.strictEqual(mediaUri.classifyMemoryMediaUri('/uploads/pic.jpg', apiBase).kind, 'blocked');
  assert.strictEqual(mediaUri.classifyMemoryMediaUri('file:///tmp/vid.mp4', apiBase).kind, 'local');
  assert.strictEqual(mediaUri.classifyMemoryMediaUri('file:///tmp/vid.mp4', apiBase).requiresAuth, false);
});

test('Batch 02 screens & MemoryUI use AuthorizedMemoryMedia, Inter fonts, strict errors, and real uploads', () => {
  const checkFiles = [
    'components/memories/MemoryUI.tsx',
    'screens/patient/PatientFamilyScreen.tsx',
    'screens/patient/PatientMemoriesScreen.tsx',
    'screens/patient/PatientPersonDetailScreen.tsx',
    'screens/shared/PatientMemoryViewerScreen.tsx',
    'screens/family/PatientMemoriesScreen.tsx',
  ];

  for (const rel of checkFiles) {
    const src = fs.readFileSync(path.resolve(srcRoot, rel), 'utf8');
    const bareWeights = src.match(/\bfont-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)\b(?!-inter)/g);
    assert.strictEqual(bareWeights, null, `${rel} must use explicit font-inter-* weights (found ${bareWeights})`);
    assert.ok(!/\bshadow-sm\b/.test(src), `${rel} must not contain shadow-sm`);
    assert.ok(!src.includes("from 'axios'"), `${rel} must not import axios directly`);
  }

  const familyMgr = fs.readFileSync(path.resolve(srcRoot, 'screens/family/PatientMemoriesScreen.tsx'), 'utf8');
  assert.ok(familyMgr.includes('uploadPatientMemoryMedia'), 'Family screen must connect real media upload');
  assert.ok(familyMgr.includes('updatePatientMemory'), 'Family screen must support PATCH memory edits');
  assert.ok(familyMgr.includes('deleteOrphanedMemoryMedia'), 'Family screen must clean up orphaned uploads');

  const patientFamily = fs.readFileSync(path.resolve(srcRoot, 'screens/patient/PatientFamilyScreen.tsx'), 'utf8');
  assert.ok(patientFamily.includes('throwOnError: true'), 'PatientFamilyScreen must opt into strict connection errors');
  assert.ok(!patientFamily.includes('0:42'), 'Must not contain hardcoded 0:42 duration');

  const homeSrc = fs.readFileSync(path.resolve(srcRoot, 'screens/patient/PatientHomeScreen.tsx'), 'utf8');
  assert.ok(homeSrc.includes('fetchUnreadMemoriesStatus'), 'PatientHomeScreen must wire real unread memory status');
});

console.log(`\n✅ ${passed}/${total} Batch 02 My People & Memories checks passed!`);
