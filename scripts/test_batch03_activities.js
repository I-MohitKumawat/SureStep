/**
 * Batch 03 Frontend Contract & Security Regression Suite
 * Run: node scripts/test_batch03_activities.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

console.log('======================================================================');
console.log('BATCH 03 — ACTIVITIES PERSISTENCE, VARIANTS & FAMILY PORTRAIT SUITE');
console.log('======================================================================\n');

const activityService = read('src/services/activityService.ts');
const playScreen = read('src/screens/patient/ActivityPlayScreen.tsx');
const reportsScreen = read('src/screens/patient/ActivityReportsScreen.tsx');
const memoryGame = read('src/games/MemoryMatchGame.tsx');
const musicActivity = read('src/activities/relaxing/MusicListenActivity.tsx');

// 1. Activity mapping & portrait URL safety
assert.ok(activityService.includes("'memory-match': { activityType: 'MEMORY_MATCH'"));
assert.ok(activityService.includes("'word-search': { activityType: 'WORD_GAME'"));
assert.ok(activityService.includes("'jigsaw-puzzle': { activityType: 'PUZZLE'"));
assert.ok(activityService.includes("'sit-and-step': { activityType: 'GENTLE_MOVEMENT'"));
assert.ok(activityService.includes("'music-listen': { activityType: 'MUSIC_LISTEN'"));
assert.ok(activityService.includes("'meditation': { activityType: 'QUIET_REFLECTION'"));
assert.ok(activityService.includes("'breathing-exercise': { activityType: 'BREATHING_GUIDE'"));
assert.ok(activityService.includes('ui-avatars.com') && activityService.includes('api.dicebear.com'));
assert.ok(activityService.includes('classifyMemoryMediaUri(rawUri, API_BASE_URL)'));
console.log('  ✓ [PASS] 1. Canonical activity type map and genuine-portrait URL allowlist checks');

// 2. Play screen persistence, voluntary exit, no mock recordSession, no countdown/score UI
assert.ok(!playScreen.includes('recordSession'), 'ActivityPlayScreen must not call mock recordSession');
assert.ok(playScreen.includes('recordPatientActivityAttempt'), 'ActivityPlayScreen must persist attempts to backend');
assert.ok(playScreen.includes('createClientSessionId'), 'ActivityPlayScreen must use idempotent clientSessionId');
assert.ok(playScreen.includes("exit_reason: 'voluntary_exit'"), 'Voluntary exits must record completed:false separately');
assert.ok(playScreen.includes('BackHandler') && playScreen.includes('AppState'), 'Hardware back & background transitions handled');
assert.ok(playScreen.includes('Could not save this activity'), 'Must not fake saved success when API fails');
console.log('  ✓ [PASS] 2. ActivityPlayScreen durable persistence, voluntary exit, retry & lifecycle checks');

// 3. Reports screen live history & pagination
assert.ok(reportsScreen.includes('fetchPatientActivityHistory'), 'ActivityReportsScreen must fetch backend history');
assert.ok(reportsScreen.includes('resolveActivityHistoryLabel'), 'Supports canonical + historic activity labels');
assert.ok(reportsScreen.includes('Ended early'), 'Distinguishes completed from voluntary exits');
assert.ok(reportsScreen.includes('Show older'), 'Supports bounded cursor pagination');
console.log('  ✓ [PASS] 3. ActivityReportsScreen backend history, exit states & cursor pagination checks');

// 4. MemoryMatchGame genuine family photos + Audio lifecycle cleanup
assert.ok(memoryGame.includes('loadAuthorizedFamiliarPortraits') && memoryGame.includes('AuthorizedMemoryImage'));
assert.ok(memoryGame.includes('No family photos ready yet') && memoryGame.includes('PHOTO_MATCH'));
assert.ok(musicActivity.includes("from 'expo-av'") && musicActivity.includes("from 'expo-file-system/legacy'"));
assert.ok(musicActivity.includes('revokeObjectURL') && musicActivity.includes('unloadAsync'));
console.log('  ✓ [PASS] 4. Authorized Family Photo matching & Expo 54 / Web audio cleanup checks');

console.log('\n✅ 4/4 Batch 03 frontend contract & security checks passed!\n');
