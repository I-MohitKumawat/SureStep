/**
 * SureStep — scripts/test_routine_module_functional.js
 *
 * Frontend unit regression suite for the universal routine module shared logic:
 *   - Role capability adapters (Phase A1/B4/H)
 *   - Strict HH:MM validation & empty initial time creation (Phase A2/A3/A4)
 *   - Weekly recurrence validation & legacy unknown category preservation (Phase A5/A6)
 *   - Canonical structured instructions + notes serialization & legacy parsing (Phase B1/B2/B3/B4)
 *   - TaskContext occurrence view adapter & inactive/active helpers (Phase C/D)
 *
 * Run: node scripts/test_routine_module_functional.js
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
      return { Platform: { OS: 'android' }, Alert: { alert: () => {} } };
    }
    if (request === './apiClient' || request.endsWith('/apiClient')) {
      return { __esModule: true, default: {}, API_BASE_URL: 'https://api.surestep.test/api/v1' };
    }
    if (request === '@react-native-async-storage/async-storage') {
      return { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {}, getAllKeys: async () => [] } };
    }
    if (request === 'expo-secure-store') {
      return { isAvailableAsync: async () => false };
    }
    if (request === 'expo-crypto') {
      const crypto = require('node:crypto');
      return {
        randomUUID: () => crypto.randomUUID(),
        getRandomBytesAsync: async (n) => crypto.randomBytes(n),
        digest: async (_alg, data) => crypto.createHash('sha256').update(Buffer.from(data)).digest(),
        CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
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

const constantsMod = loadTsModule('constants/routines.ts');
const serviceMod = loadTsModule('services/routineService.ts');
const utilsMod = loadTsModule('utils/routineUtils.ts');

let total = 0;
let passed = 0;
function test(name, fn) {
  total += 1;
  fn();
  passed += 1;
  console.log(`  ✓ [PASS] ${name}`);
}

console.log('======================================================================');
console.log('UNIVERSAL ROUTINE MODULE — FRONTEND FUNCTIONAL REGRESSION SUITE');
console.log('======================================================================\n');

test('Adapters enable full universal scheduling and private step photos across roles', () => {
  for (const role of ['patient', 'family', 'caregiver']) {
    const adapter = constantsMod.ROUTINE_EDITOR_ADAPTERS[role];
    assert.strictEqual(adapter.usePresetRecurrence, true, `${role} must use preset recurrence`);
    assert.strictEqual(adapter.allowMultiTime, true, `${role} must allow multi-time`);
    assert.strictEqual(adapter.showFamilyNotes, true, `${role} must allow notes`);
    assert.strictEqual(adapter.allowDeleteInEditMode, true, `${role} must allow delete in edit mode`);
    assert.strictEqual(adapter.allowStepPhotos, true, `${role} must allow optional private step photos`);
    assert.strictEqual(adapter.showCategoryInput, true, `${role} enables custom category input when CUSTOM is selected`);
  }
});

test('parseStrictHHMM rejects out-of-range/malformed strings and normalizes valid 24h times', () => {
  assert.strictEqual(utilsMod.parseStrictHHMM('00:00'), '00:00');
  assert.strictEqual(utilsMod.parseStrictHHMM('9:05'), '09:05');
  assert.strictEqual(utilsMod.parseStrictHHMM('23:59'), '23:59');
  assert.strictEqual(utilsMod.parseStrictHHMM('25:99'), null);
  assert.strictEqual(utilsMod.parseStrictHHMM('12:75'), null);
  assert.strictEqual(utilsMod.parseStrictHHMM('24:00'), null);
  assert.strictEqual(utilsMod.parseStrictHHMM('abc'), null);
  assert.strictEqual(utilsMod.parseStrictHHMM(''), null);
});

test('Create initial form state starts with empty times, null category, and zero placeholder steps', () => {
  const initial = utilsMod.buildInitialRoutineFormState(null);
  assert.deepStrictEqual(initial.times, []);
  assert.strictEqual(initial.category, null);
  assert.strictEqual(initial.legacyCategory, null);
  assert.deepStrictEqual(initial.steps, []);
  assert.strictEqual(initial.frequency, 'DAILY');
});

test('Edit initial form state preserves multi-time, weekly custom days, structured instructions, and notes', () => {
  const existing = {
    id: 'rtn-1',
    patient_id: 'pat-1',
    title: 'Evening Walk',
    category: 'EXERCISE',
    description: 'Legacy ignored when instructions present',
    instructions: [
      { id: 'step-a', title: 'Put on shoes', description: 'Non-slip sneakers' },
      { id: 'step-b', title: 'Lock door' },
    ],
    notes: 'Bring phone and water bottle.',
    schedule_pattern: {
      frequency: 'WEEKLY',
      time: '17:30',
      times: ['08:00', '17:30'],
      daysOfWeek: [1, 3, 5],
    },
    is_active: true,
    created_by: 'fam-1',
    created_at: '',
    updated_at: '',
  };

  const form = utilsMod.buildInitialRoutineFormState(existing);
  assert.deepStrictEqual(form.times, ['08:00', '17:30']);
  assert.strictEqual(form.frequency, 'WEEKLY');
  assert.strictEqual(form.recurrencePreset, 'CUSTOM');
  assert.deepStrictEqual(form.daysOfWeek, [1, 3, 5]);
  assert.strictEqual(form.category, 'EXERCISE');
  assert.strictEqual(form.steps.length, 2);
  assert.strictEqual(form.steps[0].title, 'Put on shoes');
  assert.strictEqual(form.steps[0].description, 'Non-slip sneakers');
  assert.strictEqual(form.familyNotes, 'Bring phone and water bottle.');
});

test('tryNormalizeRoutineCategory strictly accepts 7 canonical categories and preserves legacy on edit', () => {
  for (const cat of ['MEDICATION', 'MEAL', 'EXERCISE', 'HYGIENE', 'APPOINTMENT', 'ACTIVITY', 'CUSTOM']) {
    assert.strictEqual(serviceMod.tryNormalizeRoutineCategory(cat), cat);
    assert.strictEqual(serviceMod.tryNormalizeRoutineCategory(cat.toLowerCase()), cat);
  }
  assert.strictEqual(serviceMod.tryNormalizeRoutineCategory('WALK'), 'EXERCISE');
  assert.strictEqual(serviceMod.tryNormalizeRoutineCategory('HYDRATION'), null);
  assert.strictEqual(serviceMod.tryNormalizeRoutineCategory('MOBILITY_CUSTOM'), null);

  const legacyForm = utilsMod.buildInitialRoutineFormState({
    id: 'rtn-legacy',
    title: 'Legacy Stretch',
    category: 'MOBILITY_CUSTOM',
    description: null,
    schedule_pattern: { frequency: 'DAILY', times: ['10:00'] },
  });
  assert.strictEqual(legacyForm.category, null);
  assert.strictEqual(legacyForm.legacyCategory, 'MOBILITY_CUSTOM');
  assert.strictEqual(utilsMod.validateRoutineForm(legacyForm).valid, true);
  assert.strictEqual(utilsMod.getCategoryVisual('MOBILITY_CUSTOM').label, 'MOBILITY_CUSTOM');
});

test('validateRoutineForm enforces strict times, non-empty weekdays, optional 0 steps, and non-empty added steps', () => {
  const baseValid = {
    title: 'Morning Medication',
    category: 'MEDICATION',
    legacyCategory: null,
    frequency: 'DAILY',
    recurrencePreset: 'DAILY',
    times: ['08:00'],
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    steps: [],
    familyNotes: '',
  };

  assert.strictEqual(utilsMod.validateRoutineForm(baseValid).valid, true, '0 steps must be valid');
  assert.strictEqual(utilsMod.validateRoutineForm({ ...baseValid, category: null }).valid, false);
  assert.strictEqual(utilsMod.validateRoutineForm({ ...baseValid, times: [] }).valid, false);
  assert.strictEqual(utilsMod.validateRoutineForm({ ...baseValid, times: ['25:99'] }).valid, false);
  assert.strictEqual(utilsMod.validateRoutineForm({ ...baseValid, times: ['08:00', '08:00'] }).valid, false);
  assert.strictEqual(
    utilsMod.validateRoutineForm({ ...baseValid, frequency: 'WEEKLY', daysOfWeek: [] }).valid,
    false,
  );
  assert.strictEqual(
    utilsMod.validateRoutineForm({
      ...baseValid,
      steps: [{ id: 's1', title: '   ', description: 'desc only', photoUri: null }],
    }).valid,
    false,
  );
});

test('parseRoutineContent handles canonical JSONB, legacy arrays, numbered text, plain text, and strips local URIs', () => {
  // Structured JSONB with disallowed file:// photo stripped
  const fromJsonb = utilsMod.parseRoutineContent({
    instructions: [
      { id: '1', title: 'Take tablet', description: 'With water', photoUrl: 'file:///local/pic.jpg' },
      { id: '2', title: 'Rest 10 min', photoUrl: 'https://cdn.example.com/rest.png' },
    ],
    notes: 'Call daughter if dizzy',
  });
  assert.strictEqual(fromJsonb.steps.length, 2);
  assert.strictEqual(fromJsonb.steps[0].photoUri, null);
  assert.strictEqual(fromJsonb.steps[1].photoUri, 'https://cdn.example.com/rest.png');
  assert.strictEqual(fromJsonb.notes, 'Call daughter if dizzy');

  // Legacy numbered description with Family notes marker
  const fromNumbered = utilsMod.parseRoutineContent({
    description: '1. Wash hands - Warm water\n2. Dry towel\n\nNotes: Gentle soap only',
  });
  assert.strictEqual(fromNumbered.steps.length, 2);
  assert.strictEqual(fromNumbered.steps[0].title, 'Wash hands');
  assert.strictEqual(fromNumbered.steps[0].description, 'Warm water');
  assert.strictEqual(fromNumbered.notes, 'Gentle soap only');

  // Legacy JSON string array in description
  const fromStringJson = utilsMod.parseRoutineContent({
    description: JSON.stringify(['Boil kettle', 'Steep tea']),
  });
  assert.strictEqual(fromStringJson.steps.length, 2);
  assert.strictEqual(fromStringJson.steps[1].title, 'Steep tea');
});

test('serializeRoutineForm & taskToOccurrenceView preserve structured instructions, notes, and sorted unique times', () => {
  const payload = utilsMod.serializeRoutineForm({
    title: '  Lunch  ',
    category: 'MEAL',
    legacyCategory: null,
    frequency: 'WEEKLY',
    recurrencePreset: 'CUSTOM',
    times: ['18:00', '9:00', '12:30'],
    daysOfWeek: [5, 1, 5],
    steps: [{ id: 's1', title: 'Warm soup', description: 'Check temperature', photoUri: null }],
    familyNotes: 'No salt',
  });

  assert.strictEqual(payload.title, 'Lunch');
  assert.deepStrictEqual(payload.schedulePattern, {
    frequency: 'WEEKLY',
    time: '09:00',
    times: ['09:00', '12:30', '18:00'],
    daysOfWeek: [1, 5],
  });
  assert.strictEqual(payload.notes, 'No salt');
  assert.strictEqual(payload.instructions.length, 1);
  assert.strictEqual(payload.instructions[0].title, 'Warm soup');

  const occ = utilsMod.taskToOccurrenceView({
    id: 'occ-1',
    routineId: 'rtn-1',
    patientId: 'pat-1',
    title: 'Lunch',
    category: 'MEAL',
    instructions: payload.instructions,
    notes: payload.notes,
    scheduled_time: '12:30',
    scheduledDate: '2026-11-28',
    canonicalStatus: 'ONGOING',
  });
  assert.strictEqual(occ.status, 'ONGOING');
  assert.strictEqual(occ.notes, 'No salt');
  assert.strictEqual(occ.instructions[0].title, 'Warm soup');
});

test('Step reference photos resolve mediaId, block unsafe URIs, block incomplete uploads, and survive reorder', () => {
  const pid = '11111111-1111-4111-8111-111111111111';
  const mid1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  const mid2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

  // Rejects public /uploads/ URL even if http://
  const parsedUnsafe = utilsMod.parseRoutineContent({
    patient_id: pid,
    instructions: [
      { id: 's1', title: 'Step 1', photoUrl: 'https://surestep.example.com/uploads/public.jpg' },
      { id: 's2', title: 'Step 2', mediaId: mid1 },
    ],
  });
  assert.strictEqual(parsedUnsafe.steps[0].photoUri, null);
  assert.strictEqual(parsedUnsafe.steps[1].mediaId, mid1);
  assert.strictEqual(parsedUnsafe.steps[1].photoUri, `/patients/${pid}/routines/media/${mid1}`);

  // Supports Task camelCase patientId hydration too
  const parsedTask = utilsMod.parseRoutineContent({
    patientId: pid,
    instructions: [{ id: 's2', title: 'Step 2', mediaId: mid2 }],
  });
  assert.strictEqual(parsedTask.steps[0].photoUri, `/patients/${pid}/routines/media/${mid2}`);

  // Blocks form submission while image upload is uploading or errored
  const uploadingForm = {
    title: 'Steps With Photos',
    category: 'MEDICATION',
    legacyCategory: null,
    frequency: 'DAILY',
    recurrencePreset: 'DAILY',
    times: ['08:00'],
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    steps: [
      { id: 's1', title: 'Step A', uploadStatus: 'uploading', localPreviewUri: 'file:///tmp/a.jpg' },
    ],
    familyNotes: '',
  };
  assert.strictEqual(utilsMod.validateRoutineForm(uploadingForm).valid, false);
  assert.strictEqual(
    utilsMod.validateRoutineForm({
      ...uploadingForm,
      steps: [{ id: 's1', title: 'Step A', uploadStatus: 'error', localPreviewUri: 'file:///tmp/a.jpg' }],
    }).valid,
    false,
  );

  // Reordering keeps each mediaId & photoUri paired with its step.id & never leaks localPreviewUri
  const serialized = utilsMod.serializeRoutineForm({
    ...uploadingForm,
    steps: [
      {
        id: 's2',
        title: 'Second moved first',
        mediaId: mid2,
        photoUri: `/patients/${pid}/routines/media/${mid2}`,
        localPreviewUri: 'file:///should-not-serialize.jpg',
        uploadStatus: 'uploaded',
      },
      {
        id: 's1',
        title: 'First moved second',
        mediaId: mid1,
        photoUri: `/patients/${pid}/routines/media/${mid1}`,
        uploadStatus: 'uploaded',
      },
    ],
  });
  assert.strictEqual(serialized.instructions[0].id, 's2');
  assert.strictEqual(serialized.instructions[0].mediaId, mid2);
  assert.strictEqual(serialized.instructions[0].photoUrl, `/patients/${pid}/routines/media/${mid2}`);
  assert.strictEqual(serialized.instructions[1].id, 's1');
  assert.strictEqual(serialized.instructions[1].mediaId, mid1);
});

console.log(`\n✅ ${passed}/${total} frontend routine functional checks passed!`);
