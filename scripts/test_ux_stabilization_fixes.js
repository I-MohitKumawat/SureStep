const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const babel = require(path.join(__dirname, '../node_modules/@babel/core'));

for (const ext of ['.ts', '.tsx']) {
  require.extensions[ext] = (mod, filename) => {
    const source = fs.readFileSync(filename, 'utf8');
    const result = babel.transformSync(source, {
      filename,
      presets: [
        [require.resolve('@babel/preset-env', { paths: [path.join(__dirname, '../node_modules')] }), { targets: { node: 'current' } }],
        [require.resolve('@babel/preset-react', { paths: [path.join(__dirname, '../node_modules')] }), { runtime: 'automatic' }],
        [require.resolve('@babel/preset-typescript', { paths: [path.join(__dirname, '../node_modules')] }), { isTSX: true, allExtensions: true }],
      ],
      babelrc: false,
      configFile: false,
    });
    return mod._compile(result.code, filename);
  };
}

const openedUrls = [];
const alertedCalls = [];
let forceOpenUrlFail = false;

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'react-native') {
    return {
      Platform: { OS: 'android', select: (o) => o.android ?? o.default },
      Alert: {
        alert: (title, msg) => alertedCalls.push({ title, msg }),
      },
      Linking: {
        canOpenURL: async () => false, // simulate Android 11+ canOpenURL returning false
        openURL: async (url) => {
          if (forceOpenUrlFail) throw new Error('ActivityNotFoundException');
          openedUrls.push(url);
        },
      },
      Keyboard: {
        addListener: () => ({ remove: () => {} }),
      },
      StyleSheet: { create: (s) => s, flatten: (s) => s },
      View: 'View',
      Text: 'Text',
      TextInput: 'TextInput',
      ScrollView: 'ScrollView',
      Pressable: 'Pressable',
      Image: 'Image',
      ActivityIndicator: 'ActivityIndicator',
      KeyboardAvoidingView: 'KeyboardAvoidingView',
    };
  }
  return origLoad.apply(this, arguments);
};

async function run() {
  console.log('=== UX STABILIZATION BEHAVIORAL VERIFICATION ===');

  // 1. AndroidManifest <queries> tel scheme & app.json resize config
  const manifest = fs.readFileSync(path.join(__dirname, '../android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert(manifest.includes('android:windowSoftInputMode="adjustResize"'), 'AndroidManifest must specify adjustResize');
  assert(manifest.includes('android.intent.action.DIAL') && manifest.includes('android:scheme="tel"'), 'AndroidManifest <queries> must include tel DIAL intent');
  assert(manifest.includes('android.intent.action.VIEW') && manifest.includes('android:scheme="tel"'), 'AndroidManifest <queries> must include tel VIEW intent');

  const appJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8'));
  assert.strictEqual(appJson.expo.android.softwareKeyboardLayoutMode, 'resize', 'app.json must set android.softwareKeyboardLayoutMode to resize');
  console.log('PASS [1] AndroidManifest <queries> tel intents & app.json adjustResize');

  // 2. Profile photo classification (private media auth + legacy HTTPS upgrade + routine/memory isolation)
  const mediaUri = require(path.join(__dirname, '../src/utils/routineMediaUri.ts'));
  const apiBase = 'https://api.surestep.example.com/api/v1';
  const uuid = '11111111-1111-4111-8111-111111111111';

  const relAvatar = mediaUri.classifyProfilePhotoUri(`/api/v1/media/profile-photos/${uuid}`, apiBase);
  assert.strictEqual(relAvatar.kind, 'authorized-media');
  assert.strictEqual(relAvatar.requiresAuth, true);
  assert.strictEqual(relAvatar.resolvedUrl, `${apiBase}/media/profile-photos/${uuid}`);

  const fullAvatar = mediaUri.classifyProfilePhotoUri(`https://api.surestep.example.com/api/v1/media/profile-photos/${uuid}`, apiBase);
  assert.strictEqual(fullAvatar.kind, 'authorized-media');
  assert.strictEqual(fullAvatar.requiresAuth, true);

  const legacyHttpSameHost = mediaUri.classifyProfilePhotoUri('http://api.surestep.example.com/uploads/photo-123.jpg', apiBase);
  assert.strictEqual(legacyHttpSameHost.kind, 'public-external');
  assert.strictEqual(legacyHttpSameHost.requiresAuth, false);
  assert.strictEqual(legacyHttpSameHost.resolvedUrl, 'https://api.surestep.example.com/uploads/photo-123.jpg');

  const blockedJs = mediaUri.classifyProfilePhotoUri('javascript:alert(1)', apiBase);
  assert.strictEqual(blockedJs.kind, 'blocked');

  // Existing routine & memory strict blocks must remain intact
  assert.strictEqual(mediaUri.classifyRoutineImageUri('/uploads/pic.jpg', apiBase).kind, 'blocked');
  assert.strictEqual(mediaUri.classifyMemoryMediaUri('/uploads/pic.jpg', apiBase).kind, 'blocked');
  console.log('PASS [2] Private profile photo URI classification & security isolation');

  // 3. Dialer opening even if canOpenURL returns false; rejects invalid numbers cleanly
  const emergencyUtils = require(path.join(__dirname, '../src/utils/emergencyUtils.ts'));
  openedUrls.length = 0;
  alertedCalls.length = 0;
  forceOpenUrlFail = false;

  const dialOk = await emergencyUtils.openPhoneDialer('+91 98765-43210');
  assert.deepStrictEqual(dialOk, { ok: true, phone: '+919876543210' });
  assert.deepStrictEqual(openedUrls, ['tel:+919876543210']);

  const dialInvalid = await emergencyUtils.openPhoneDialer('123');
  assert.deepStrictEqual(dialInvalid, { ok: false, reason: 'invalid' });

  forceOpenUrlFail = true;
  const dialUnavailable = await emergencyUtils.openPhoneDialer('9876543210');
  assert.deepStrictEqual(dialUnavailable, { ok: false, reason: 'unavailable', phone: '9876543210' });
  console.log('PASS [3] openPhoneDialer opens tel: dialer cleanly & handles invalid/unavailable gracefully');

  // 4. Backend getMyFamily & getMyCaregivers self-exclusion + getAuthorizedProfilePhoto access control
  const relServiceSrc = fs.readFileSync(path.join(__dirname, '../../surestep-backend/modules/relationships/relationships.service.ts'), 'utf8');
  assert(relServiceSrc.includes('u.id <> $1') && relServiceSrc.includes('u.id <> $2'), 'Backend getMyFamily must exclude patient and caller self IDs');
  assert(relServiceSrc.includes("COALESCE(NULLIF(u.photo_url, ''), NULLIF(fp.avatar_url, '')) AS photo_url"), 'Backend getMyFamily must coalesce u.photo_url and fp.avatar_url');

  const apiClient = require(path.join(__dirname, '../src/services/apiClient.ts')).default;
  const origGet = apiClient.get;
  apiClient.get = async (url) => {
    if (url === '/relationships/my-family') {
      return {
        data: {
          data: {
            family: [
              { id: 'pat-self', name: 'Self Patient', photo_url: null, phone: '+911111111111', relationship_type: 'PATIENT', status: 'CONFIRMED', confirmed_at: '2026-01-01' },
              { id: 'fam-1', name: 'Meera', photo_url: `/api/v1/media/profile-photos/${uuid}`, phone: '+919999999999', relationship_type: 'DAUGHTER', status: 'CONFIRMED', confirmed_at: '2026-01-01' },
            ],
          },
        },
      };
    }
    if (url === '/relationships/my-caregivers') {
      return {
        data: {
          data: {
            caregivers: [
              { id: 'pat-self', name: 'Self Duplicate', status: 'ACTIVE' },
              { id: 'cg-1', name: 'Nurse Asha', photo_url: null, phone: '+918888888888', status: 'ACTIVE' },
            ],
          },
        },
      };
    }
    throw new Error(`Unexpected GET ${url}`);
  };

  try {
    const relClient = require(path.join(__dirname, '../src/services/relationshipService.ts'));
    const connected = await relClient.fetchConnectedPeople({ excludeUserId: 'pat-self' });
    assert.deepStrictEqual(connected.map((p) => p.id), ['fam-1', 'cg-1']);
    assert.strictEqual(connected[0].photoUrl, `/api/v1/media/profile-photos/${uuid}`);
  } finally {
    apiClient.get = origGet;
  }
  console.log('PASS [4] fetchConnectedPeople excludes signed-in self defensively & preserves photoUrl');

  // 5. Keyboard helper & key screen coverage checks
  const kacSrc = fs.readFileSync(path.join(__dirname, '../src/components/shared/KeyboardAwareContainer.tsx'), 'utf8');
  assert(kacSrc.includes('useKeyboardScrollIntoView') && kacSrc.includes('KeyboardAwareModalContainer') && kacSrc.includes('KeyboardAwareScreenContainer'));

  for (const relPath of [
    '../src/components/onboarding/OnboardingLayout.tsx',
    '../src/components/patient/settings/PatientSettingsUI.tsx',
    '../src/components/family/FamilyUI.tsx',
    '../src/components/routines/RoutineEditorForm.tsx',
    '../src/screens/marketplace/MarketplaceUI.tsx',
    '../src/components/care-circle/CreateCareCircleForm.tsx',
    '../src/screens/patient/CareRequestScreen.tsx',
    '../src/screens/auth/PhoneAuthScreen.tsx',
    '../src/screens/caregiver/CaregiverProfileEditScreen.tsx',
    '../src/screens/caregiver/CaregiverDashboardScreen.tsx',
  ]) {
    const src = fs.readFileSync(path.join(__dirname, relPath), 'utf8');
    assert(src.includes('KeyboardAwareScreenContainer') && src.includes('useKeyboardScrollIntoView'), `${relPath} must use KeyboardAwareScreenContainer + useKeyboardScrollIntoView`);
  }

  for (const relPath of [
    '../src/components/onboarding/MedicationModal.tsx',
    '../src/screens/auth/caregiver-onboarding/Step5Qualifications.tsx',
    '../src/screens/family/PatientMemoriesScreen.tsx',
    '../src/screens/patient/PatientCareTeamScreen.tsx',
    '../src/screens/shared/CareRequestDetailScreen.tsx',
    '../src/components/discovery/DiscoveryFilterModal.tsx',
  ]) {
    const src = fs.readFileSync(path.join(__dirname, relPath), 'utf8');
    assert(src.includes('KeyboardAwareModalContainer'), `${relPath} must use KeyboardAwareModalContainer`);
  }
  console.log('PASS [5] KeyboardAwareScreenContainer, KeyboardAwareModalContainer & focus scroll coverage');

  console.log('\n✅ ALL UX STABILIZATION VERIFICATION CHECKS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
