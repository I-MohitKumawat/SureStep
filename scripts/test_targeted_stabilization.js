/**
 * SureStep — scripts/test_targeted_stabilization.js
 *
 * End-to-end frontend verification & refresh-loop measurement for:
 *   B.1: PatientPersonalDetailsScreen load dependency stability & draft preservation
 *   B.2: Routine selection & progression (9 AM Med, 10 AM Act, 9 PM Dinner @ 2 PM)
 *   B.3: Offline completion/undo queue timestamp preservation (clientCompletedAt / clientOccurredAt)
 *   B.4: Home Undo removal, Manage Routines confirmed Undo, assisted Patient access
 *   B.5: Cross-device authenticated profile photos across Patient, Family, Care Circle & Caregiver views
 *   B.6: Care Circle unique user ID owner deduplication (fetchMyFamily & listCircleMembers)
 *   B.7: SOS delivery disclosure when 0 external recipients are notified
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const babel = require('@babel/core');

const srcRoot = path.resolve(__dirname, '../src');
const cache = new Map();

function loadTsModuleWithMocks(relPath, customMocks = {}, customCache = cache) {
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
  Module._load = function (request, parent, isMain) {
    if (Object.prototype.hasOwnProperty.call(customMocks, request)) {
      return customMocks[request];
    }
    if (request === 'react-native') {
      return {
        Platform: { OS: 'android' },
        Alert: { alert: () => {} },
        ActivityIndicator: 'ActivityIndicator',
        TextInput: 'TextInput',
        View: 'View',
        Text: 'Text',
        Pressable: 'Pressable',
      };
    }
    if (request.startsWith('.')) {
      const base = path.resolve(path.dirname(parent.filename), request);
      const resolvedKey = path.relative(srcRoot, base);
      for (const [k, v] of Object.entries(customMocks)) {
        if (k.startsWith('@rel:') && resolvedKey === k.slice(5)) {
          return v;
        }
      }
      for (const ext of ['.ts', '.tsx', '.js']) {
        if (fs.existsSync(base + ext)) {
          return loadTsModuleWithMocks(path.relative(srcRoot, base + ext), customMocks, customCache);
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
  console.log('TARGETED PATIENT & GEOFENCING STABILIZATION FRONTEND VERIFICATION');
  console.log('======================================================================\n');

  // ── B.1: Live hook simulation & refresh-loop measurement on PatientPersonalDetailsScreen ──
  {
    let hookStates = [];
    let hookRefs = [];
    let hookCallbacks = [];
    let hookEffects = [];
    let stateIdx = 0;
    let refIdx = 0;
    let cbIdx = 0;
    let effIdx = 0;

    let offlineEmergState = null;
    let profileFetchCount = 0;
    const asyncTasks = [];

    const depsChanged = (prevDeps, nextDeps) => {
      if (!prevDeps || !nextDeps) return true;
      if (prevDeps.length !== nextDeps.length) return true;
      for (let i = 0; i < prevDeps.length; i++) {
        if (!Object.is(prevDeps[i], nextDeps[i])) return true;
      }
      return false;
    };

    const reactShim = {
      __esModule: true,
      default: { createElement: (...args) => ({ args }) },
      createElement: (...args) => ({ args }),
      Fragment: 'Fragment',
      useState: (init) => {
        const idx = stateIdx++;
        if (!(idx in hookStates)) {
          hookStates[idx] = typeof init === 'function' ? init() : init;
        }
        const setState = (updater) => {
          hookStates[idx] = typeof updater === 'function' ? updater(hookStates[idx]) : updater;
        };
        return [hookStates[idx], setState];
      },
      useRef: (init) => {
        const idx = refIdx++;
        if (!(idx in hookRefs)) {
          hookRefs[idx] = { current: init };
        }
        return hookRefs[idx];
      },
      useCallback: (fn, deps) => {
        const idx = cbIdx++;
        const prev = hookCallbacks[idx];
        if (!prev || depsChanged(prev.deps, deps)) {
          hookCallbacks[idx] = { fn, deps };
        }
        return hookCallbacks[idx].fn;
      },
      useEffect: (fn, deps) => {
        const idx = effIdx++;
        const prev = hookEffects[idx];
        if (!prev || depsChanged(prev.deps, deps)) {
          hookEffects[idx] = { fn, deps, pendingRun: true };
        }
      },
    };
    reactShim.default.useState = reactShim.useState;
    reactShim.default.useRef = reactShim.useRef;
    reactShim.default.useCallback = reactShim.useCallback;
    reactShim.default.useEffect = reactShim.useEffect;

    const jsxRuntimeShim = {
      Fragment: 'Fragment',
      jsx: (type, props) => ({ type, props }),
      jsxs: (type, props) => ({ type, props }),
      jsxDEV: (type, props) => ({ type, props }),
    };

    const screenMod = loadTsModuleWithMocks(
      'screens/patient/PatientPersonalDetailsScreen.tsx',
      {
        react: reactShim,
        'react/jsx-runtime': jsxRuntimeShim,
        'react/jsx-dev-runtime': jsxRuntimeShim,
        '@react-navigation/native': { useNavigation: () => ({ goBack: () => {} }) },
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '@rel:hooks/useAuth': {
          useAuth: () => ({
            user: {
              id: 'pat-1',
              name: 'Asha Devi',
              city: 'Pune',
              preferred_language: 'en',
              photo_url: '/api/v1/media/profile-photos/11111111-1111-4111-8111-111111111111',
            },
            isOfflineMode: false,
            offlineEmergencyContact: offlineEmergState,
            cacheEmergencyContactSnapshot: async (snap) => {
              // Simulate AuthContext setting a brand-new object ref on every call
              offlineEmergState = { ...snap, updatedAt: new Date().toISOString() };
            },
            refreshUser: async () => {},
          }),
        },
        '@rel:services/userService': {
          getPatientProfile: async () => {
            profileFetchCount += 1;
            return {
              data: {
                profile: {
                  name: 'Asha Devi',
                  date_of_birth: '1950-05-10',
                  gender: 'Female',
                  preferred_language: 'en',
                  city: 'Pune',
                  living_arrangement: 'with_family',
                  care_needs: ['medication'],
                  safety_concerns: ['none'],
                  emergency_contact_name: 'Ravi',
                  emergency_contact_phone: '9876543210',
                  emergency_contact_relation: 'Son',
                },
              },
            };
          },
          updatePatientProfile: async () => ({}),
        },
        '@rel:components/patient/settings/PatientSettingsUI': {
          SettingsAvatar: () => null,
          SettingsButton: () => null,
          SettingsCard: () => null,
          SettingsChoice: () => null,
          SettingsDivider: () => null,
          SettingsHeading: () => null,
          SettingsNotice: () => null,
          SettingsPage: (props) => props,
          SettingsText: () => null,
          useSettingsPalette: () => ({
            text: '#000', muted: '#666', border: '#ccc', soft: '#eee', accent: '#0E7A67',
          }),
        },
      },
      new Map(),
    );

    const renderTick = async () => {
      stateIdx = 0;
      refIdx = 0;
      cbIdx = 0;
      effIdx = 0;
      const tree = screenMod.PatientPersonalDetailsScreen({ navigation: { goBack: () => {} } });
      for (const eff of hookEffects) {
        if (eff && eff.pendingRun) {
          eff.pendingRun = false;
          if (typeof eff.cleanup === 'function') eff.cleanup();
          eff.cleanup = eff.fn();
        }
      }
      await Promise.resolve();
      await Promise.resolve();
      return tree;
    };

    // Simulate 10 render cycles after initial mount
    for (let i = 0; i < 10; i++) {
      await renderTick();
    }
    assert.strictEqual(
      profileFetchCount,
      1,
      `Expected getPatientProfile to run once cleanly without looping, got ${profileFetchCount}`,
    );

    // Enter edit mode (hookStates[2] = editing, hookStates[0] = form, hookStates[1] = saved)
    hookStates[2] = true; // editing = true
    hookStates[0] = { ...hookStates[0], city: 'Mumbai (Unsaved Draft)' };
    for (let i = 0; i < 5; i++) {
      await renderTick();
    }
    assert.strictEqual(hookStates[2], true, 'Editing state must remain true across re-renders');
    assert.strictEqual(hookStates[0].city, 'Mumbai (Unsaved Draft)', 'Unsaved form draft must never be overwritten');

    console.log('  ✓ [PASS] B.1 Refresh-loop measurement: getPatientProfile=1 over 10 render ticks & unsaved draft preserved');
  }

  // ── B.2: Medication 9 AM + Activity 10 AM + Dinner 9 PM @ 2 PM ───────────────
  {
    const routineUtils = loadTsModuleWithMocks(
      'utils/routineUtils.ts',
      {
        '@rel:services/apiClient': { __esModule: true, default: {} },
      },
      new Map(),
    );

    const twoPm = new Date(2026, 11, 7, 14, 0, 0); // 14:00 local
    const today = '2026-12-07';

    // Before Medication is completed: Med 9 AM (ongoing/overdue) & Act 10 AM (overdue at 14:00)
    // After Medication is completed: Activity 10 AM MUST appear as OVERDUE and Dinner 9 PM MUST be next upcoming
    const agendaAfterMedCompleted = [
      { id: 'occ-med', routine_id: 'rtn-med', scheduled_date: today, scheduled_time: '09:00:00', status: 'COMPLETED' },
      { id: 'occ-act', routine_id: 'rtn-act', scheduled_date: today, scheduled_time: '10:00:00', status: 'ONGOING' },
      { id: 'occ-din', routine_id: 'rtn-din', scheduled_date: today, scheduled_time: '21:00:00', status: 'SCHEDULED' },
    ];

    const actEffectiveStatus = routineUtils.resolveEffectiveOccurrenceStatus(
      agendaAfterMedCompleted[1],
      twoPm,
      agendaAfterMedCompleted,
    );
    assert.strictEqual(actEffectiveStatus, 'OVERDUE', '10:00 AM Activity at 2:00 PM must evaluate to OVERDUE');

    const selectedNext = routineUtils.selectCurrentRoutineOccurrence(agendaAfterMedCompleted, twoPm, null);
    assert.strictEqual(selectedNext?.id, 'occ-din', 'After 9 AM Med completion at 2 PM, 9 PM Dinner must be selected as next upcoming routine');

    // PatientHomeScreen must clear selectedOccurrenceId on completion so completed tasks don't remain pinned
    const patHomeSrc = fs.readFileSync(path.join(srcRoot, 'screens/patient/PatientHomeScreen.tsx'), 'utf8');
    assert.ok(
      !patHomeSrc.includes('setSelectedOccurrenceId(occurrenceId);'),
      'PatientHomeScreen must not pin completed occurrenceId into selectedOccurrenceId',
    );
    assert.ok(
      patHomeSrc.includes('resolveEffectiveOccurrenceStatus'),
      'PatientHomeScreen must resolve effective overdue status against current clock',
    );
    console.log('  ✓ [PASS] B.2 Routine progression (9 AM Med, 10 AM Act -> OVERDUE, 9 PM Dinner active @ 2 PM)');
  }

  // ── B.3: Offline completion sync preserves original queuedAt timestamp ───────
  {
    const memStore = new Map();
    const offlineQueueMod = loadTsModuleWithMocks(
      'utils/offlineRoutineQueue.ts',
      {
        'expo-crypto': { randomUUID: () => 'uuid-op-1' },
        '@rel:utils/offlineCache': {
          OFFLINE_CACHE_TTLS: { QUEUE_MS: 86400000 },
          getOfflineCacheSessionState: () => ({ activeUserId: 'pat-1', epoch: 1, fenced: true }),
          readEncryptedUserCache: async (u, s) => {
            const val = memStore.get(`${u}:${s}`);
            return val ? { value: val, cachedAt: Date.now() } : null;
          },
          writeEncryptedUserCache: async (u, s, val) => {
            memStore.set(`${u}:${s}`, val);
            return true;
          },
          removeEncryptedUserCache: async (u, s) => {
            memStore.delete(`${u}:${s}`);
          },
        },
      },
      new Map(),
    );

    const queuedAtMs = Date.parse('2026-12-07T03:45:00.000Z'); // 09:15 IST
    await offlineQueueMod.enqueueOfflineRoutineOperation(
      {
        clientOpId: 'op-med-1',
        userId: 'pat-1',
        patientId: 'pat-1',
        routineId: 'rtn-med',
        occurrenceId: 'occ-med',
        title: 'Medication',
        scheduledDate: '2026-12-07',
        opType: 'COMPLETE',
        notes: 'Taken offline',
      },
      queuedAtMs,
    );

    const capturedCalls = [];
    const syncOutcome = await offlineQueueMod.reconcileOfflineRoutineQueue(
      'pat-1',
      {
        signOff: async (occurrenceId, notes, clientOpId, clientCompletedAt) => {
          capturedCalls.push({ type: 'COMPLETE', occurrenceId, notes, clientOpId, clientCompletedAt });
        },
        undo: async (occurrenceId, reason, clientOpId, clientOccurredAt) => {
          capturedCalls.push({ type: 'UNDO', occurrenceId, reason, clientOpId, clientOccurredAt });
        },
      },
      queuedAtMs + 4 * 3600 * 1000,
    );

    assert.strictEqual(syncOutcome.syncedCount, 1);
    assert.strictEqual(capturedCalls.length, 1);
    assert.strictEqual(capturedCalls[0].clientCompletedAt, new Date(queuedAtMs).toISOString());
    console.log('  ✓ [PASS] B.3 Offline queue preserves original completion timestamp (clientCompletedAt)');
  }

  // ── B.4: Home Undo removed, Confirmed Undo retained in Manage Routines incl. assisted Patients ──
  {
    const curCardSrc = fs.readFileSync(path.join(srcRoot, 'components/patient/home/CurrentRoutineCard.tsx'), 'utf8');
    const patHomeSrc = fs.readFileSync(path.join(srcRoot, 'screens/patient/PatientHomeScreen.tsx'), 'utf8');
    const patNavSrc = fs.readFileSync(path.join(srcRoot, 'navigation/PatientNavigator.tsx'), 'utf8');
    const todaySchedSrc = fs.readFileSync(path.join(srcRoot, 'components/patient/home/TodaySchedule.tsx'), 'utf8');
    const sharedRoutinesSrc = fs.readFileSync(path.join(srcRoot, 'screens/shared/SharedPatientRoutinesScreen.tsx'), 'utf8');
    const dashManageSrc = fs.readFileSync(path.join(srcRoot, 'components/caregiver/dashboard/DashboardManageTab.tsx'), 'utf8');

    assert.ok(!curCardSrc.includes('Undo completion') && !curCardSrc.includes('onUndo'), 'CurrentRoutineCard must not expose Undo');
    assert.ok(!patHomeSrc.includes('handleRoutineUndo') && !patHomeSrc.includes('onUndo='), 'PatientHomeScreen must not pass Undo to Home card');
    assert.ok(!todaySchedSrc.includes('{isSelfManaged &&'), 'TodaySchedule Manage button must be accessible to assisted patients too');
    assert.ok(
      patNavSrc.includes('<Stack.Screen name="PatientRoutinesScreen"') &&
      !/\{canManageOwnRoutines\s*&&\s*\([\s\S]*?PatientRoutinesScreen/.test(patNavSrc),
      'PatientRoutinesScreen must be reachable unconditionally while editor remains gated on canManageOwnRoutines',
    );
    assert.ok(
      /\{canManageOwnRoutines\s*&&\s*\([\s\S]*?PatientSelfRoutineEditorScreen/.test(patNavSrc),
      'PatientSelfRoutineEditorScreen must remain gated on canManageOwnRoutines',
    );
    assert.ok(
      sharedRoutinesSrc.includes("Alert.alert") && sharedRoutinesSrc.includes("'Undo completion?'"),
      'SharedPatientRoutinesScreen must require explicit confirmation dialog before undo',
    );
    assert.ok(
      dashManageSrc.includes("Alert.alert") && dashManageSrc.includes("'Undo completion?'"),
      'DashboardManageTab must require explicit confirmation dialog before undo',
    );
    console.log('  ✓ [PASS] B.4 Home Undo removed; confirmed Undo retained in Manage Routines for self & assisted patients');
  }

  // ── B.5 & B.6: Authenticated cross-device photos & Care Circle owner deduplication ──
  {
    const settingsUiSrc = fs.readFileSync(path.join(srcRoot, 'components/patient/settings/PatientSettingsUI.tsx'), 'utf8');
    const memoryUiSrc = fs.readFileSync(path.join(srcRoot, 'components/memories/MemoryUI.tsx'), 'utf8');
    const cgDetailSrc = fs.readFileSync(path.join(srcRoot, 'screens/patient/CaregiverDetailView.tsx'), 'utf8');
    const crDetailSrc = fs.readFileSync(path.join(srcRoot, 'screens/shared/CareRequestDetailScreen.tsx'), 'utf8');
    const manageSrc = fs.readFileSync(path.join(srcRoot, 'screens/family/CareCircleManageScreen.tsx'), 'utf8');

    assert.ok(settingsUiSrc.includes('<AuthorizedAvatarImage'), 'SettingsAvatar must use AuthorizedAvatarImage');
    assert.ok(memoryUiSrc.includes('<AuthorizedAvatarImage'), 'MemoryUI Avatar must use AuthorizedAvatarImage');
    assert.ok(cgDetailSrc.includes('<AuthorizedAvatarImage'), 'CaregiverDetailView must use AuthorizedAvatarImage');
    assert.ok(crDetailSrc.includes('<AuthorizedAvatarImage'), 'CareRequestDetailScreen must use AuthorizedAvatarImage');
    assert.ok(manageSrc.includes('<CircleAvatar name={pt.name} uri={pt.photo_url}') && manageSrc.includes('<CircleAvatar name={m.name} uri={m.photo_url}'), 'CareCircleManageScreen must pass member & patient photo_url to CircleAvatar');

    // Runtime dedup verification on fetchMyFamily & listCircleMembers
    const relSvc = loadTsModuleWithMocks(
      'services/relationshipService.ts',
      {
        '@rel:services/apiClient': {
          __esModule: true,
          default: {
            get: async () => ({
              data: {
                data: {
                  family: [
                    { id: 'owner-1', name: 'Priya', relationship_type: 'CIRCLE_MEMBER', photo_url: null, status: 'CONFIRMED', confirmed_at: '2026-01-01' },
                    { id: 'owner-1', name: 'Priya', relationship_type: 'OWNER', photo_url: '/api/v1/media/profile-photos/11111111-1111-4111-8111-111111111111', status: 'CONFIRMED', confirmed_at: '2026-01-01' },
                    { id: 'fam-2', name: 'Rohan', relationship_type: 'SON', photo_url: null, status: 'CONFIRMED', confirmed_at: '2026-01-02' },
                  ],
                },
              },
            }),
          },
        },
      },
      new Map(),
    );
    const dedupedFam = await relSvc.fetchMyFamily();
    assert.strictEqual(dedupedFam.length, 2, 'fetchMyFamily must deduplicate duplicate owner entries by unique user id');
    assert.strictEqual(dedupedFam.find((f) => f.id === 'owner-1')?.relationship_type, 'OWNER');

    const ccSvc = loadTsModuleWithMocks(
      'services/careCircleService.ts',
      {
        '@rel:services/apiClient': {
          __esModule: true,
          default: {
            get: async () => ({
              data: {
                data: [
                  { id: 'm1', user_id: 'owner-1', name: 'Priya', role_in_circle: 'MEMBER', is_owner: false },
                  { id: 'm2', user_id: 'owner-1', name: 'Priya', role_in_circle: 'OWNER', is_owner: true },
                  { id: 'm3', user_id: 'fam-2', name: 'Rohan', role_in_circle: 'MEMBER', is_owner: false },
                ],
              },
            }),
          },
        },
      },
      new Map(),
    );
    const dedupedMembers = await ccSvc.listCircleMembers('circle-1');
    assert.strictEqual(dedupedMembers.length, 2, 'listCircleMembers must deduplicate members by unique user_id');
    assert.strictEqual(dedupedMembers.find((m) => m.user_id === 'owner-1')?.is_owner, true);

    console.log('  ✓ [PASS] B.5 & B.6 Cross-device AuthorizedAvatarImage wiring & Care Circle owner deduplication');
  }

  // ── B.7: SOS delivery disclosure when 0 recipients notified ──────────────────
  {
    const homeHdrSrc = fs.readFileSync(path.join(srcRoot, 'components/patient/home/HomeHeader.tsx'), 'utf8');
    assert.ok(homeHdrSrc.includes('response?.delivery?.emergency_notified === true'), 'HomeHeader must only mark SOS sent when emergency_notified === true');
    assert.ok(homeHdrSrc.includes('Alert delivery not confirmed'), 'HomeHeader must clearly disclose unconfirmed delivery when 0 recipients notified');
    console.log('  ✓ [PASS] B.7 SOS delivery disclosure contract verified');
  }

  // ── C.Live: LiveSafetyMapLayout, PatientLiveSafetyScreen & PatientTrackingContext reconciliation ──
  {
    let hookStates = [];
    let hookRefs = [];
    let hookCallbacks = [];
    let hookEffects = [];
    let hookMemos = [];
    let stateIdx = 0;
    let refIdx = 0;
    let cbIdx = 0;
    let effIdx = 0;
    let memoIdx = 0;

    const resetHooks = () => {
      hookStates = [];
      hookRefs = [];
      hookCallbacks = [];
      hookEffects = [];
      hookMemos = [];
    };

    const depsChanged = (prevDeps, nextDeps) => {
      if (!prevDeps || !nextDeps) return true;
      if (prevDeps.length !== nextDeps.length) return true;
      for (let i = 0; i < prevDeps.length; i++) {
        if (!Object.is(prevDeps[i], nextDeps[i])) return true;
      }
      return false;
    };

    const socketHandlers = new Map();
    const fakeSocket = {
      emit: () => {},
      on: (evt, fn) => {
        if (!socketHandlers.has(evt)) socketHandlers.set(evt, new Set());
        socketHandlers.get(evt).add(fn);
      },
      off: (evt, fn) => {
        socketHandlers.get(evt)?.delete(fn);
      },
    };

    let activeAuthUser = { id: 'fam-owner-1', role: 'FAMILY', name: 'Priya' };
    let rejectAlerts = false;
    let telemetryFetchCount = 0;
    let circlesFetchCount = 0;
    let alertsFetchCount = 0;
    let zonesFetchCount = 0;
    const trackingSyncCalls = [];
    const trackingSkipSetCalls = [];
    const respondCalls = [];
    const resolveCalls = [];

    const trackingCtxValue = {
      activePatientId: 'pat-1',
      setActivePatientId: (id, opts) => trackingSkipSetCalls.push({ id, opts }),
      setLiveSafetyConsumer: () => {},
      syncFromSafetySnapshot: (pid, patch) => trackingSyncCalls.push({ pid, patch }),
    };

    const reactShim = {
      __esModule: true,
      default: { createElement: (type, props, ...children) => ({ type, props, children }) },
      createElement: (type, props, ...children) => ({ type, props, children }),
      createContext: () => ({ Provider: 'Provider' }),
      useContext: () => trackingCtxValue,
      Fragment: 'Fragment',
      useState: (init) => {
        const idx = stateIdx++;
        if (!(idx in hookStates)) {
          hookStates[idx] = typeof init === 'function' ? init() : init;
        }
        return [
          hookStates[idx],
          (u) => {
            hookStates[idx] = typeof u === 'function' ? u(hookStates[idx]) : u;
          },
        ];
      },
      useRef: (init) => {
        const idx = refIdx++;
        if (!(idx in hookRefs)) hookRefs[idx] = { current: init };
        return hookRefs[idx];
      },
      useCallback: (fn, deps) => {
        const idx = cbIdx++;
        if (!hookCallbacks[idx] || depsChanged(hookCallbacks[idx].deps, deps)) {
          hookCallbacks[idx] = { fn, deps };
        }
        return hookCallbacks[idx].fn;
      },
      useEffect: (fn, deps) => {
        const idx = effIdx++;
        if (!hookEffects[idx] || depsChanged(hookEffects[idx].deps, deps)) {
          hookEffects[idx] = { fn, deps, pendingRun: true };
        }
      },
      useMemo: (fn, deps) => {
        const idx = memoIdx++;
        if (!hookMemos[idx] || depsChanged(hookMemos[idx].deps, deps)) {
          hookMemos[idx] = { val: fn(), deps };
        }
        return hookMemos[idx].val;
      },
    };
    const jsxShim = {
      Fragment: 'Fragment',
      jsx: (type, props, key) => {
        if (typeof type === 'function' && props && 'report' in props && 'owner' in props) {
          capturedLayoutProps.push(props);
        }
        return { type, props, key };
      },
      jsxs: (type, props, key) => ({ type, props, key }),
      jsxDEV: (type, props, key) => {
        if (typeof type === 'function' && props && 'report' in props && 'owner' in props) {
          capturedLayoutProps.push(props);
        }
        return { type, props, key };
      },
    };

    const capturedLayoutProps = [];
    const fakePatientTelemetry = {
      patient_id: 'pat-1',
      latitude: 12.9716,
      longitude: 77.5946,
      sharing_enabled: true,
      location_access_allowed: true,
      freshness_tier: 'CURRENT',
      location_freshness: 'CURRENT',
      is_low_confidence: false,
      safety_verified: true,
      safety_state: 'SAFE',
      safety_observation_status: 'CONFIRMED_IN_ZONE',
      current_zone_name: 'Home',
      accuracy_meters: 12,
      speed_kmh: 1.8,
      battery_pct: 84,
      last_ping_at: new Date(Date.now() - 30_000).toISOString(),
    };

    const mocks = {
      react: reactShim,
      'react/jsx-runtime': jsxShim,
      'react/jsx-dev-runtime': jsxShim,
      '@react-navigation/native': {
        useFocusEffect: (cb) => reactShim.useEffect(cb, [cb]),
      },
      '@expo/vector-icons': { Feather: 'Feather' },
      '@rel:context/AuthContext': {
        useAuth: () => ({ status: 'authenticated', user: activeAuthUser }),
      },
      '@rel:context/PatientTrackingContext': {
        PatientTrackingContext: { _fake: true },
      },
      '@rel:components/shared/ScreenContainer': {
        ScreenContainer: (p) => p,
      },
      '@rel:theme/useScreenColors': {
        useScreenColors: () => ({
          bg: '#fff', surface: '#fff', surfaceAlt: '#f5f5f5', border: '#ddd', borderMid: '#ccc',
          textPrimary: '#111', textSecondary: '#555', accent: '#0E7A67', error: '#B91C1C',
          primary: '#0E7A67', primaryLight: '#E4F3EC', safeText: '#065F46', dangerBg: '#FEF2F2', dark: false,
        }),
      },
      '@rel:theme/fonts': { F: { bold: 'Bold', semiBold: 'Semi', medium: 'Med', regular: 'Reg' } },
      '@rel:services/careCircleService': {
        listMyCareCircles: async () => {
          circlesFetchCount += 1;
          return [
            {
              id: 'circle-1',
              owner_id: 'fam-owner-1',
              patients: [{ id: 'pat-1', name: 'Asha', photo_url: null, phone: '9876543210' }],
            },
          ];
        },
      },
      '@rel:services/safetyService': {
        fetchPatientTelemetry: async () => {
          telemetryFetchCount += 1;
          return fakePatientTelemetry;
        },
        listCircleSafetyAlerts: async () => {
          alertsFetchCount += 1;
          if (rejectAlerts) throw new Error('Network error');
          return [
            {
              id: 'alert-1',
              patient_id: 'pat-1',
              alert_type: 'ZONE_BREACH',
              status: 'TRIGGERED',
              zone_id: 'zone-1',
              zone_name: 'Home',
              created_at: new Date(Date.now() - 90_000).toISOString(),
              responders: [],
            },
          ];
        },
        respondToAlert: async (id, notes) => {
          respondCalls.push({ id, notes });
        },
        resolveAlert: async (id, notes) => {
          resolveCalls.push({ id, notes });
        },
      },
      '@rel:services/geofenceService': {
        requestLocationRefresh: async () => {},
      },
      '@rel:services/socketClient': {
        getSocket: () => fakeSocket,
      },
      '@rel:components/safety/SafetyUI': {
        readZones: async () => {
          zonesFetchCount += 1;
          return [
            {
              id: 'zone-1',
              name: 'Home',
              center_lat: 12.9716,
              center_lng: 77.5946,
              radius_meters: 150,
              is_active: true,
              boundary_type: 'soft',
              monitored_patients: [{ patient_id: 'pat-1' }],
            },
          ];
        },
        validCoords: (lat, lng) => typeof lat === 'number' && typeof lng === 'number',
      },
      '@rel:services/locationService': {
        __esModule: true,
        default: {
          getCareCircleMap: async () => ({ data: { data: { caregivers: [], familyMembers: [] } } }),
          getTrail: async () => ({ data: { data: { pings: [] } } }),
        },
      },
      '@rel:utils/geofenceUtils': {
        fetchReliableLocationTrail: async () => [],
        isValidSampleCoords: (lat, lng) => typeof lat === 'number' && typeof lng === 'number',
        MAX_RELIABLE_ACCURACY_M: 50,
      },
      '@rel:components/safety/LiveSafetyMapLayout': {
        LiveSafetyMapLayout: (props) => {
          capturedLayoutProps.push(props);
          return props;
        },
      },
    };

    const liveScreenMod = loadTsModuleWithMocks('components/safety/PatientLiveSafetyScreen.tsx', mocks, new Map());

    const runEffects = async () => {
      for (const eff of hookEffects) {
        if (eff && eff.pendingRun) {
          eff.pendingRun = false;
          if (typeof eff.cleanup === 'function') eff.cleanup();
          eff.cleanup = eff.fn();
        }
      }
      await new Promise((r) => setTimeout(r, 25));
    };

    const renderLiveScreen = async (props) => {
      stateIdx = 0; refIdx = 0; cbIdx = 0; effIdx = 0; memoIdx = 0;
      const outer = liveScreenMod.PatientLiveSafetyScreen(props);
      assert.ok(outer && outer.props, 'PatientLiveSafetyScreen must mount ScopedPatientLiveSafetyScreen');
      const scopeKey = outer.key ?? outer.props.key;
      const scopedEl = outer.type(outer.props);
      await runEffects();
      stateIdx = 0; refIdx = 0; cbIdx = 0; effIdx = 0; memoIdx = 0;
      outer.type(outer.props);
      return { scopeKey, scopedEl };
    };

    // 1) Mount as Family Owner over 6 render cycles -> zero duplicate fetches or refresh loop
    const famRes1 = await renderLiveScreen({
      role: 'FAMILY',
      patientId: 'pat-1',
      circleId: 'circle-1',
      onBack: () => {},
      onZones: () => {},
      onCircle: () => {},
    });
    for (let i = 0; i < 6; i++) {
      await renderLiveScreen({
        role: 'FAMILY',
        patientId: 'pat-1',
        circleId: 'circle-1',
        onBack: () => {},
        onZones: () => {},
        onCircle: () => {},
      });
    }
    assert.strictEqual(famRes1.scopeKey, 'fam-owner-1:FAMILY:circle-1:pat-1');
    assert.strictEqual(circlesFetchCount, 1, 'listMyCareCircles must run once across stable renders');
    assert.strictEqual(telemetryFetchCount, 1, 'fetchPatientTelemetry must run once across stable renders');
    assert.strictEqual(alertsFetchCount, 1, 'listCircleSafetyAlerts must run once across stable renders');
    assert.strictEqual(zonesFetchCount, 1, 'readZones must run once across stable renders');
    assert.strictEqual(trackingSkipSetCalls[0].opts?.skipFetch, true, 'PatientTrackingContext auto-fetch must be suppressed while PatientLiveSafetyScreen owns the fetch');
    assert.ok(trackingSyncCalls.some((c) => c.pid === 'pat-1' && c.patch?.telemetry?.speed_kmh === 1.8), 'Verified snapshot syncs back into PatientTrackingContext');

    const ownerLayoutProps = capturedLayoutProps[capturedLayoutProps.length - 1];
    assert.strictEqual(ownerLayoutProps.owner, true, 'Verified Circle Owner gets owner=true');
    assert.ok(typeof ownerLayoutProps.onResolve === 'function', 'Verified Circle Owner receives onResolve');
    assert.strictEqual(ownerLayoutProps.report.speed, 1.8, 'Speed telemetry propagated');

    // 2) Consent revocation socket event immediately clears coordinates in BOTH snapshot & PatientTrackingContext
    for (const fn of socketHandlers.get('patient:capabilities_updated') || []) {
      fn({ patientId: 'pat-1', locationSharingEnabled: false });
    }
    stateIdx = 0; refIdx = 0; cbIdx = 0; effIdx = 0; memoIdx = 0;
    const outerAfterRevoke = liveScreenMod.PatientLiveSafetyScreen({
      role: 'FAMILY',
      patientId: 'pat-1',
      circleId: 'circle-1',
      onBack: () => {},
      onZones: () => {},
      onCircle: () => {},
    });
    outerAfterRevoke.type(outerAfterRevoke.props);
    const revokedLayout = capturedLayoutProps[capturedLayoutProps.length - 1];
    assert.strictEqual(revokedLayout.report.coords, null, 'Location coordinates cleared immediately upon consent revocation');
    assert.ok(trackingSyncCalls.some((c) => c.patch?.clearLocation === true), 'PatientTrackingContext cleared synchronously on consent revocation');

    // 3) Role/Account switch as Caregiver: key changes, owner/resolve removed, respond works, alert fetch failure sets alerts=null
    resetHooks();
    socketHandlers.clear();
    capturedLayoutProps.length = 0;
    activeAuthUser = { id: 'cg-user-1', role: 'CAREGIVER', name: 'Neha' };
    rejectAlerts = true;
    const cgRes = await renderLiveScreen({
      role: 'CAREGIVER',
      patientId: 'pat-1',
      onBack: () => {},
      onZones: () => {},
      onCircle: () => {},
    });
    assert.strictEqual(cgRes.scopeKey, 'cg-user-1:CAREGIVER::pat-1');
    const cgLayout = capturedLayoutProps[capturedLayoutProps.length - 1];
    assert.strictEqual(cgLayout.owner, false, 'Caregiver must never receive owner=true');
    assert.strictEqual(cgLayout.onResolve, undefined, 'Caregiver must never receive onResolve handler');
    assert.strictEqual(cgLayout.alerts, null, 'Rejected alert read must keep alerts=null instead of false safe state');
    assert.ok(cgLayout.error && cgLayout.error.includes('Some safety information could not be loaded'), 'Unavailable alert fetch discloses error');

    // 4) Confirm PatientSafetyScreen & CaregiverPatientMapScreen wrappers & unverified trails/members stay gated
    const cgWrapper = fs.readFileSync(path.join(srcRoot, 'screens/caregiver/CaregiverPatientMapScreen.tsx'), 'utf8');
    const famWrapper = fs.readFileSync(path.join(srcRoot, 'screens/family/PatientSafetyScreen.tsx'), 'utf8');
    assert.ok(cgWrapper.includes('PatientLiveSafetyScreen') && famWrapper.includes('PatientLiveSafetyScreen'));
    assert.ok(!capturedLayoutProps[0].members, 'Unverified Care Circle member pins are intentionally disabled until backend consent/freshness exists');

    console.log('  ✓ [PASS] C.Live PatientLiveSafetyScreen + PatientTrackingContext reconciliation, consent wipe, role gating & 0 duplicate fetches verified');
  }

  console.log('\n✅ ALL TARGETED STABILIZATION & LIVE GEOFENCING CHECKS PASSED!');
})().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
