const test = require('node:test');
const assert = require('node:assert/strict');
const { STORAGE_KEYS } = require('../src/constants.js');

function createMockStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

function loadFreshStorage(mockStorage) {
  globalThis.localStorage = mockStorage;
  delete require.cache[require.resolve('../src/storage.js')];
  return require('../src/storage.js');
}

test('First-time visit seeds sample data and enables tutorial, then finishTutorialAndClearSample deletes sample permanently', () => {
  const mock = createMockStorage();
  const Storage = loadFreshStorage(mock);

  const initialWorkouts = Storage.loadWorkouts();
  assert.ok(initialWorkouts.length > 0);
  assert.equal(Storage.isUsingSampleData(), true);
  assert.equal(Storage.isTutorialCompleted(), false);
  assert.equal(Storage.shouldShowTutorial(), true);

  // Completing or skipping tutorial deletes sample workouts and marks tutorial completed
  const finished = Storage.finishTutorialAndClearSample();
  assert.equal(finished.clearedSample, true);
  assert.deepEqual(finished.workouts, []);
  assert.equal(Storage.isUsingSampleData(), false);
  assert.equal(Storage.isTutorialCompleted(), true);
  assert.equal(Storage.shouldShowTutorial(), false);

  // Reloading afterwards returns empty workouts and never re-seeds sample data or re-opens tutorial
  const reloaded = Storage.loadWorkouts();
  assert.deepEqual(reloaded, []);
  assert.equal(Storage.shouldShowTutorial(), false);
  assert.equal(Storage.isTutorialCompleted(), true);
});

test('Existing user with real workouts does not see tutorial and keeps data untouched', () => {
  const existingWorkouts = [
    {
      id: 'real_1',
      date: '2026-11-27',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      weight: 80,
      reps: 8,
      sets: 3,
      memo: '',
      createdAt: 1000,
    },
  ];
  const mock = createMockStorage({
    [STORAGE_KEYS.workouts]: JSON.stringify(existingWorkouts),
    [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false }),
  });
  const Storage = loadFreshStorage(mock);

  const loaded = Storage.loadWorkouts();
  assert.equal(loaded.length, 1);
  assert.equal(Storage.isUsingSampleData(), false);
  assert.equal(Storage.isTutorialCompleted(), true);
  assert.equal(Storage.shouldShowTutorial(), false);

  const res = Storage.finishTutorialAndClearSample();
  assert.equal(res.clearedSample, false);
  assert.equal(res.workouts.length, 1);
});

test('Preset exercise management supports load, add, duplicate rejection, full removal, and per-part reset', () => {
  const mock = createMockStorage();
  const Storage = loadFreshStorage(mock);

  let presets = Storage.loadPresets();
  assert.ok(presets.chest.includes('ベンチプレス'));
  assert.ok(presets.chest.includes('ディップス'));

  // Add new preset and verify persistence across reload
  const added = Storage.addPresetExercise(presets, 'chest', '  ペックフライ ');
  assert.equal(added.added, true);
  presets = added.presets;
  assert.ok(presets.chest.includes('ペックフライ'));

  // Reject duplicate regardless of case/whitespace
  const dup = Storage.addPresetExercise(presets, 'chest', 'ベンチプレス ');
  assert.equal(dup.added, false);
  assert.equal(dup.reason, 'duplicate');

  // Edit another part to verify per-part reset isolation
  presets = Storage.addPresetExercise(presets, 'back', 'ワンハンドロウ').presets;

  // Remove all presets in chest -> empty array must persist instead of reverting to defaults
  for (const name of [...presets.chest]) {
    presets = Storage.removePresetExercise(presets, 'chest', name);
  }
  assert.deepEqual(presets.chest, []);

  const ReloadedStorage = loadFreshStorage(mock);
  const reloadedPresets = ReloadedStorage.loadPresets();
  assert.deepEqual(reloadedPresets.chest, []);
  assert.ok(reloadedPresets.back.includes('ワンハンドロウ'));

  // Reset only chest -> chest returns to defaults, back keeps custom entry
  const resetPresets = ReloadedStorage.resetBodyPartPresets(reloadedPresets, 'chest');
  assert.ok(resetPresets.chest.includes('ベンチプレス'));
  assert.ok(!resetPresets.chest.includes('ペックフライ'));
  assert.ok(resetPresets.back.includes('ワンハンドロウ'));
});

test('addWorkoutsBatch, timerPrefs, and realtimeDraft persist cleanly in localStorage', () => {
  const mock = createMockStorage({
    [STORAGE_KEYS.workouts]: JSON.stringify([]),
    [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false, tutorialCompleted: true }),
  });
  const Storage = loadFreshStorage(mock);

  // Batch append preserves order and saves in existing workout format
  const batchRes = Storage.addWorkoutsBatch([], [
    { date: '2026-11-30', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2, memo: 'メモ' },
    { date: '2026-11-30', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 8, sets: 1, memo: 'メモ' },
  ]);
  assert.equal(batchRes.added.length, 2);
  assert.equal(batchRes.workouts.length, 2);
  assert.ok(batchRes.workouts[1].createdAt > batchRes.workouts[0].createdAt);

  // Timer prefs roundtrip with clamping
  assert.deepEqual(Storage.loadTimerPrefs(), { durationSec: 90, muted: false, autoStart: true });
  Storage.saveTimerPrefs({ durationSec: 120, muted: true, autoStart: false });
  assert.deepEqual(Storage.loadTimerPrefs(), { durationSec: 120, muted: true, autoStart: false });

  // Realtime draft roundtrip + clear
  assert.equal(Storage.loadRealtimeDraft(), null);
  Storage.saveRealtimeDraft({
    bodyPart: 'chest',
    exerciseName: 'ベンチプレス',
    memo: '調子良い',
    sets: [{ weight: '60', reps: '10', completed: true }],
  });
  const loadedDraft = Storage.loadRealtimeDraft();
  assert.equal(loadedDraft.exerciseName, 'ベンチプレス');
  assert.equal(loadedDraft.sets[0].completed, true);
  Storage.clearRealtimeDraft();
  assert.equal(Storage.loadRealtimeDraft(), null);
});

test('sanitizeWorkout rejects impossible calendar dates while keeping valid records intact', () => {
  const mock = createMockStorage();
  const Storage = loadFreshStorage(mock);

  assert.equal(
    Storage.sanitizeWorkout({
      date: '2026-02-31',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      weight: 60,
      reps: 10,
      sets: 3,
    }),
    null
  );
  assert.equal(
    Storage.sanitizeWorkout({
      date: '2026-13-01',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      weight: 60,
      reps: 10,
      sets: 3,
    }),
    null
  );

  const valid = Storage.sanitizeWorkout({
    date: '2026-11-30',
    bodyPart: 'chest',
    exerciseName: 'ベンチプレス',
    weight: 60,
    reps: 10,
    sets: 3,
  });
  assert.equal(valid.date, '2026-11-30');
  assert.equal(valid.weight, 60);
});

test('parseWorkoutsJson validates syntax, structure, and required workout fields strictly', () => {
  const mock = createMockStorage();
  const Storage = loadFreshStorage(mock);

  // Valid exported wrapper object
  const exported = Storage.exportWorkoutsJson([
    {
      id: 'imp_1',
      date: '2026-12-01',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      weight: 82.5,
      reps: 8,
      sets: 3,
      memo: 'フォーム安定',
      createdAt: 1700000000000,
    },
  ]);
  const resWrapper = Storage.parseWorkoutsJson(exported);
  assert.equal(resWrapper.ok, true);
  assert.equal(resWrapper.validCount, 1);
  assert.equal(resWrapper.skippedCount, 0);
  assert.equal(resWrapper.workouts[0].id, 'imp_1');
  assert.equal(resWrapper.workouts[0].weight, 82.5);

  // Valid plain array with partial invalid entries (skipped with reasons)
  const mixed = Storage.parseWorkoutsJson(
    JSON.stringify([
      {
        date: '2026-12-02',
        bodyPart: 'back',
        exerciseName: '懸垂',
        weight: 65,
        reps: 10,
        sets: 3,
      },
      { date: '2026-02-31', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3 },
      { date: '2026-12-02', bodyPart: 'unknown', exerciseName: '種目', weight: 60, reps: 10, sets: 3 },
      { date: '2026-12-02', bodyPart: 'legs', exerciseName: 'スクワット', weight: 100, reps: 1.5, sets: 3 },
      { date: '2026-12-02', bodyPart: 'legs', exerciseName: 'スクワット', weight: -10, reps: 8, sets: 3 },
      { date: '2026-12-02', bodyPart: 'arms', exerciseName: 'カール', weight: true, reps: 10, sets: 2 },
      null,
    ])
  );
  assert.equal(mixed.ok, true);
  assert.equal(mixed.totalCount, 7);
  assert.equal(mixed.validCount, 1);
  assert.equal(mixed.skippedCount, 6);
  assert.equal(mixed.skippedReasons.length, 6);
  assert.equal(mixed.workouts[0].exerciseName, '懸垂');

  // Empty / malformed syntax / unexpected structure / empty array / all invalid
  assert.equal(Storage.parseWorkoutsJson('').ok, false);
  assert.equal(Storage.parseWorkoutsJson('{ broken json').ok, false);
  assert.equal(Storage.parseWorkoutsJson('{"foo": "bar"}').ok, false);
  assert.equal(Storage.parseWorkoutsJson('123').ok, false);
  assert.equal(Storage.parseWorkoutsJson('[]').ok, false);

  const allInvalid = Storage.parseWorkoutsJson(
    JSON.stringify([
      { date: '2026-12-02', bodyPart: 'chest', exerciseName: '', weight: 60, reps: 10, sets: 3 },
      { date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 0, sets: 3 },
    ])
  );
  assert.equal(allInvalid.ok, false);
  assert.equal(allInvalid.validCount, 0);
  assert.equal(allInvalid.skippedCount, 2);
  assert.equal(allInvalid.skippedReasons.length, 2);
});

test('applyImportedWorkouts supports merge, duplicate skipping, replace, and persists across reload', () => {
  const initialRecord = {
    id: 'w_existing',
    date: '2026-11-30',
    bodyPart: 'chest',
    exerciseName: 'ベンチプレス',
    weight: 60,
    reps: 10,
    sets: 3,
    memo: '既存記録',
    createdAt: 1000,
  };
  const mock = createMockStorage({
    [STORAGE_KEYS.workouts]: JSON.stringify([initialRecord]),
    [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false, tutorialCompleted: true }),
  });
  const Storage = loadFreshStorage(mock);

  // Failed importWorkoutsJson throws and leaves existing localStorage data untouched
  assert.throws(() => Storage.importWorkoutsJson('{ invalid'), /構文/);
  assert.equal(Storage.loadWorkouts().length, 1);

  // Merge mode appends new records, skips duplicate IDs, and persists across reload
  const mergeRes = Storage.applyImportedWorkouts(
    Storage.loadWorkouts(),
    [
      { ...initialRecord },
      {
        id: 'w_new_1',
        date: '2026-12-01',
        bodyPart: 'legs',
        exerciseName: 'スクワット',
        weight: 100,
        reps: 8,
        sets: 4,
        memo: '',
        createdAt: 2000,
      },
    ],
    'merge'
  );
  assert.equal(mergeRes.mode, 'merge');
  assert.equal(mergeRes.addedCount, 1);
  assert.equal(mergeRes.duplicateCount, 1);
  assert.equal(mergeRes.totalCount, 2);

  const ReloadedAfterMerge = loadFreshStorage(mock);
  const reloadedWorkouts = ReloadedAfterMerge.loadWorkouts();
  assert.equal(reloadedWorkouts.length, 2);
  assert.equal(reloadedWorkouts[1].exerciseName, 'スクワット');

  // Replace mode overwrites existing workouts cleanly and persists across reload
  const replaceRes = ReloadedAfterMerge.applyImportedWorkouts(
    reloadedWorkouts,
    [
      {
        id: 'w_replaced',
        date: '2026-12-02',
        bodyPart: 'back',
        exerciseName: 'デッドリフト',
        weight: 120,
        reps: 5,
        sets: 3,
        memo: '置換後',
        createdAt: 3000,
      },
    ],
    'replace'
  );
  assert.equal(replaceRes.mode, 'replace');
  assert.equal(replaceRes.addedCount, 1);
  assert.equal(replaceRes.totalCount, 1);

  const ReloadedAfterReplace = loadFreshStorage(mock);
  const finalWorkouts = ReloadedAfterReplace.loadWorkouts();
  assert.equal(finalWorkouts.length, 1);
  assert.equal(finalWorkouts[0].id, 'w_replaced');
  assert.equal(ReloadedAfterReplace.isUsingSampleData(), false);
});

test('migrateStorageIfNeeded upgrades legacy v1 storage non-destructively and idempotently', () => {
  const { CURRENT_SCHEMA_VERSION } = require('../src/constants.js');
  const legacyWorkouts = [
    {
      id: 'legacy_1',
      date: '2026-11-01',
      bodyPart: 'back',
      exerciseName: ' 懸垂（チンニング） ',
      weight: 0,
      reps: 10,
      sets: 3,
      memo: '',
      createdAt: 500,
    },
  ];
  const mock = createMockStorage({
    [STORAGE_KEYS.workouts]: JSON.stringify(legacyWorkouts),
    // Legacy v1 meta without schemaVersion
    [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false, tutorialCompleted: true }),
    [STORAGE_KEYS.presets]: JSON.stringify({ chest: ['  ベンチプレス ', 'ベンチプレス'] }),
  });

  const Storage = loadFreshStorage(mock);
  assert.equal(Storage.getSchemaVersion(), 1);

  const loaded = Storage.loadWorkouts();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].weight, 0);
  assert.equal(loaded[0].exerciseName, '懸垂（チンニング）');
  assert.equal(Storage.getSchemaVersion(), CURRENT_SCHEMA_VERSION);
  assert.equal(Storage.isTutorialCompleted(), true);

  // Subsequent migration check is an idempotent no-op
  const secondRun = Storage.migrateStorageIfNeeded();
  assert.equal(secondRun.migrated, false);
  assert.equal(secondRun.toVersion, CURRENT_SCHEMA_VERSION);
});

test('onStorageError notifies listeners on QuotaExceededError and exposes getLastStorageError', () => {
  const quotaErr = new Error('QuotaExceededError');
  quotaErr.name = 'QuotaExceededError';
  const throwingStorage = {
    getItem() {
      return null;
    },
    setItem() {
      throw quotaErr;
    },
    removeItem() {},
  };

  const Storage = loadFreshStorage(throwingStorage);
  const received = [];
  const unsubscribe = Storage.onStorageError((err) => received.push(err));

  Storage.saveWorkouts([
    { date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3 },
  ]);

  assert.equal(received.length, 1);
  assert.equal(received[0].context, 'workouts');
  assert.ok(received[0].message.includes('保存容量'));
  assert.equal(Storage.getLastStorageError().message, received[0].message);

  unsubscribe();
  Storage.saveTheme('dark');
  assert.equal(received.length, 1); // unsubscribed cleanly
});

test('exportWorkoutsJson v2 bundles presets & timerPrefs and parseWorkoutsJson / applyImportedSettings restore them alongside 0kg bodyweight', () => {
  const mock = createMockStorage({
    [STORAGE_KEYS.workouts]: JSON.stringify([]),
    [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false, tutorialCompleted: true }),
  });
  const Storage = loadFreshStorage(mock);

  const exportedJson = Storage.exportWorkoutsJson(
    [
      {
        id: 'bw_1',
        date: '2026-12-02',
        bodyPart: 'back',
        exerciseName: '懸垂（チンニング）',
        weight: 0,
        reps: 10,
        sets: 3,
        memo: '自重トレ',
        createdAt: 100,
      },
    ],
    {
      presets: { chest: ['ベンチプレス', 'カスタム胸種目'] },
      timerPrefs: { durationSec: 120, muted: true, autoStart: false },
    }
  );

  const parsedObj = JSON.parse(exportedJson);
  assert.equal(parsedObj.version, 2);
  assert.equal(parsedObj.schemaVersion, 2);

  const parsed = Storage.parseWorkoutsJson(exportedJson);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.workouts[0].weight, 0);
  assert.equal(parsed.hasSettings, true);
  assert.ok(parsed.importedPresets.chest.includes('カスタム胸種目'));
  assert.deepEqual(parsed.importedTimerPrefs, { durationSec: 120, muted: true, autoStart: false });

  const applied = Storage.applyImportedSettings({
    presets: parsed.importedPresets,
    timerPrefs: parsed.importedTimerPrefs,
  });
  assert.ok(applied.presets.chest.includes('カスタム胸種目'));
  assert.deepEqual(applied.timerPrefs, { durationSec: 120, muted: true, autoStart: false });
  assert.ok(Storage.loadPresets().chest.includes('カスタム胸種目'));
  assert.deepEqual(Storage.loadTimerPrefs(), { durationSec: 120, muted: true, autoStart: false });

  // Negative weights are still rejected cleanly
  const negParse = Storage.parseWorkoutsJson(
    JSON.stringify([{ date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: -5, reps: 10, sets: 3 }])
  );
  assert.equal(negParse.ok, false);
});
