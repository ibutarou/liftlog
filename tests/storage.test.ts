import { beforeEach, describe, expect, it } from 'vitest';

import { CURRENT_SCHEMA_VERSION, STORAGE_KEYS } from '@/lib/constants';
import {
  addPresetExercise,
  addWorkoutsBatch,
  applyImportedSettings,
  applyImportedWorkouts,
  clearRealtimeDraft,
  exportWorkoutsJson,
  finishTutorialAndClearSample,
  getLastStorageError,
  getSchemaVersion,
  importWorkoutsJson,
  isTutorialCompleted,
  isUsingSampleData,
  loadPlatePrefs,
  loadPresets,
  loadRealtimeDraft,
  loadTimerPrefs,
  loadWorkouts,
  migrateStorageIfNeeded,
  onStorageError,
  parseWorkoutsJson,
  removePresetExercise,
  resetBodyPartPresets,
  sanitizeWorkout,
  savePlatePrefs,
  saveRealtimeDraft,
  saveTheme,
  saveTimerPrefs,
  saveWorkouts,
  shouldShowTutorial,
} from '@/lib/storage';
import type { StorageErrorInfo } from '@/types/workout';

function createMockStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

function setGlobalLocalStorage(storage: Storage): void {
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
}

describe('storage and JSON import/export', () => {
  beforeEach(() => {
    setGlobalLocalStorage(createMockStorage());
  });

  it('First-time visit seeds sample data and enables tutorial, then finishTutorialAndClearSample deletes sample permanently', () => {
    const initialWorkouts = loadWorkouts();
    expect(initialWorkouts.length).toBeGreaterThan(0);
    expect(isUsingSampleData()).toBe(true);
    expect(isTutorialCompleted()).toBe(false);
    expect(shouldShowTutorial()).toBe(true);

    const finished = finishTutorialAndClearSample();
    expect(finished.clearedSample).toBe(true);
    expect(finished.workouts).toEqual([]);
    expect(isUsingSampleData()).toBe(false);
    expect(isTutorialCompleted()).toBe(true);
    expect(shouldShowTutorial()).toBe(false);

    const reloaded = loadWorkouts();
    expect(reloaded).toEqual([]);
    expect(shouldShowTutorial()).toBe(false);
    expect(isTutorialCompleted()).toBe(true);
  });

  it('Existing user with real workouts does not see tutorial and keeps data untouched', () => {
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
    setGlobalLocalStorage(
      createMockStorage({
        [STORAGE_KEYS.workouts]: JSON.stringify(existingWorkouts),
        [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false }),
      })
    );

    const loaded = loadWorkouts();
    expect(loaded.length).toBe(1);
    expect(isUsingSampleData()).toBe(false);
    expect(isTutorialCompleted()).toBe(true);
    expect(shouldShowTutorial()).toBe(false);

    const res = finishTutorialAndClearSample();
    expect(res.clearedSample).toBe(false);
    expect(res.workouts.length).toBe(1);
  });

  it('Preset exercise management supports load, add, duplicate rejection, full removal, and per-part reset', () => {
    let presets = loadPresets();
    expect(presets.chest.includes('ベンチプレス')).toBe(true);
    expect(presets.chest.includes('ディップス')).toBe(true);

    const added = addPresetExercise(presets, 'chest', '  ペックフライ ');
    expect(added.added).toBe(true);
    presets = added.presets;
    expect(presets.chest.includes('ペックフライ')).toBe(true);

    const dup = addPresetExercise(presets, 'chest', 'ベンチプレス ');
    expect(dup.added).toBe(false);
    expect(dup.reason).toBe('duplicate');

    presets = addPresetExercise(presets, 'back', 'ワンハンドロウ').presets;

    for (const name of [...presets.chest]) {
      presets = removePresetExercise(presets, 'chest', name);
    }
    expect(presets.chest).toEqual([]);

    const reloadedPresets = loadPresets();
    expect(reloadedPresets.chest).toEqual([]);
    expect(reloadedPresets.back.includes('ワンハンドロウ')).toBe(true);

    const resetPresets = resetBodyPartPresets(reloadedPresets, 'chest');
    expect(resetPresets.chest.includes('ベンチプレス')).toBe(true);
    expect(resetPresets.chest.includes('ペックフライ')).toBe(false);
    expect(resetPresets.back.includes('ワンハンドロウ')).toBe(true);
  });

  it('addWorkoutsBatch, timerPrefs, and realtimeDraft persist cleanly in localStorage', () => {
    setGlobalLocalStorage(
      createMockStorage({
        [STORAGE_KEYS.workouts]: JSON.stringify([]),
        [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false, tutorialCompleted: true }),
      })
    );

    const batchRes = addWorkoutsBatch([], [
      { date: '2026-11-30', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2, memo: 'メモ' },
      { date: '2026-11-30', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 8, sets: 1, memo: 'メモ' },
    ]);
    expect(batchRes.added.length).toBe(2);
    expect(batchRes.workouts.length).toBe(2);
    expect(batchRes.workouts[1].createdAt).toBeGreaterThan(batchRes.workouts[0].createdAt);

    expect(loadTimerPrefs()).toEqual({ durationSec: 90, muted: false, autoStart: true });
    saveTimerPrefs({ durationSec: 120, muted: true, autoStart: false });
    expect(loadTimerPrefs()).toEqual({ durationSec: 120, muted: true, autoStart: false });

    expect(loadRealtimeDraft()).toBeNull();
    saveRealtimeDraft({
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      memo: '調子良い',
      sets: [{ weight: '60', reps: '10', completed: true }],
    });
    const loadedDraft = loadRealtimeDraft();
    expect(loadedDraft?.exerciseName).toBe('ベンチプレス');
    expect(loadedDraft?.sets[0].completed).toBe(true);
    clearRealtimeDraft();
    expect(loadRealtimeDraft()).toBeNull();
  });

  it('sanitizeWorkout rejects impossible calendar dates while keeping valid records intact', () => {
    expect(
      sanitizeWorkout({
        date: '2026-02-31',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        weight: 60,
        reps: 10,
        sets: 3,
      })
    ).toBeNull();
    expect(
      sanitizeWorkout({
        date: '2026-13-01',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        weight: 60,
        reps: 10,
        sets: 3,
      })
    ).toBeNull();

    const valid = sanitizeWorkout({
      date: '2026-11-30',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      weight: 60,
      reps: 10,
      sets: 3,
    });
    expect(valid?.date).toBe('2026-11-30');
    expect(valid?.weight).toBe(60);
  });

  it('parseWorkoutsJson validates syntax, structure, and required workout fields strictly', () => {
    const exported = exportWorkoutsJson([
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
    const resWrapper = parseWorkoutsJson(exported);
    expect(resWrapper.ok).toBe(true);
    if (resWrapper.ok) {
      expect(resWrapper.validCount).toBe(1);
      expect(resWrapper.skippedCount).toBe(0);
      expect(resWrapper.workouts[0].id).toBe('imp_1');
      expect(resWrapper.workouts[0].weight).toBe(82.5);
    }

    const mixed = parseWorkoutsJson(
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
    expect(mixed.ok).toBe(true);
    if (mixed.ok) {
      expect(mixed.totalCount).toBe(7);
      expect(mixed.validCount).toBe(1);
      expect(mixed.skippedCount).toBe(6);
      expect(mixed.skippedReasons.length).toBe(6);
      expect(mixed.workouts[0].exerciseName).toBe('懸垂');
    }

    expect(parseWorkoutsJson('').ok).toBe(false);
    expect(parseWorkoutsJson('{ broken json').ok).toBe(false);
    expect(parseWorkoutsJson('{"foo": "bar"}').ok).toBe(false);
    expect(parseWorkoutsJson('123').ok).toBe(false);
    expect(parseWorkoutsJson('[]').ok).toBe(false);

    const allInvalid = parseWorkoutsJson(
      JSON.stringify([
        { date: '2026-12-02', bodyPart: 'chest', exerciseName: '', weight: 60, reps: 10, sets: 3 },
        { date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 0, sets: 3 },
      ])
    );
    expect(allInvalid.ok).toBe(false);
    expect(allInvalid.validCount).toBe(0);
    expect(allInvalid.skippedCount).toBe(2);
    expect(allInvalid.skippedReasons.length).toBe(2);
  });

  it('applyImportedWorkouts supports merge, duplicate skipping, replace, and persists across reload', () => {
    const initialRecord = {
      id: 'w_existing',
      date: '2026-11-30',
      bodyPart: 'chest' as const,
      exerciseName: 'ベンチプレス',
      weight: 60,
      reps: 10,
      sets: 3,
      memo: '既存記録',
      createdAt: 1000,
    };
    setGlobalLocalStorage(
      createMockStorage({
        [STORAGE_KEYS.workouts]: JSON.stringify([initialRecord]),
        [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false, tutorialCompleted: true }),
      })
    );

    expect(() => importWorkoutsJson('{ invalid')).toThrow(/構文/);
    expect(loadWorkouts().length).toBe(1);

    const mergeRes = applyImportedWorkouts(
      loadWorkouts(),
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
    expect(mergeRes.mode).toBe('merge');
    expect(mergeRes.addedCount).toBe(1);
    expect(mergeRes.duplicateCount).toBe(1);
    expect(mergeRes.totalCount).toBe(2);

    const reloadedWorkouts = loadWorkouts();
    expect(reloadedWorkouts.length).toBe(2);
    expect(reloadedWorkouts[1].exerciseName).toBe('スクワット');

    const replaceRes = applyImportedWorkouts(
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
    expect(replaceRes.mode).toBe('replace');
    expect(replaceRes.addedCount).toBe(1);
    expect(replaceRes.totalCount).toBe(1);

    const finalWorkouts = loadWorkouts();
    expect(finalWorkouts.length).toBe(1);
    expect(finalWorkouts[0].id).toBe('w_replaced');
    expect(isUsingSampleData()).toBe(false);
  });

  it('migrateStorageIfNeeded upgrades legacy v1 storage non-destructively and idempotently', () => {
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
    setGlobalLocalStorage(
      createMockStorage({
        [STORAGE_KEYS.workouts]: JSON.stringify(legacyWorkouts),
        [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false, tutorialCompleted: true }),
        [STORAGE_KEYS.presets]: JSON.stringify({ chest: ['  ベンチプレス ', 'ベンチプレス'] }),
      })
    );

    expect(getSchemaVersion()).toBe(1);

    const loaded = loadWorkouts();
    expect(loaded.length).toBe(1);
    expect(loaded[0].weight).toBe(0);
    expect(loaded[0].exerciseName).toBe('懸垂（チンニング）');
    expect(getSchemaVersion()).toBe(CURRENT_SCHEMA_VERSION);
    expect(isTutorialCompleted()).toBe(true);

    const secondRun = migrateStorageIfNeeded();
    expect(secondRun.migrated).toBe(false);
    expect(secondRun.toVersion).toBe(CURRENT_SCHEMA_VERSION);
  });

  it('onStorageError notifies listeners on QuotaExceededError and exposes getLastStorageError', () => {
    const quotaErr = new Error('QuotaExceededError');
    quotaErr.name = 'QuotaExceededError';
    const throwingStorage = {
      length: 0,
      key: () => null,
      getItem: () => null,
      setItem: () => {
        throw quotaErr;
      },
      removeItem: () => {},
      clear: () => {},
    } as Storage;

    setGlobalLocalStorage(throwingStorage);
    const received: StorageErrorInfo[] = [];
    const unsubscribe = onStorageError((err) => received.push(err));

    saveWorkouts([{ date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3 }]);

    expect(received.length).toBe(1);
    expect(received[0].context).toBe('workouts');
    expect(received[0].message).toContain('保存容量');
    expect(getLastStorageError()?.message).toBe(received[0].message);

    unsubscribe();
    saveTheme('dark');
    expect(received.length).toBe(1);
  });

  it('exportWorkoutsJson v2 bundles presets & timerPrefs and parseWorkoutsJson / applyImportedSettings restore them alongside 0kg bodyweight', () => {
    setGlobalLocalStorage(
      createMockStorage({
        [STORAGE_KEYS.workouts]: JSON.stringify([]),
        [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false, tutorialCompleted: true }),
      })
    );

    const exportedJson = exportWorkoutsJson(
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

    const parsedObj = JSON.parse(exportedJson) as { version: number; schemaVersion: number };
    expect(parsedObj.version).toBe(2);
    expect(parsedObj.schemaVersion).toBe(2);

    const parsed = parseWorkoutsJson(exportedJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.workouts[0].weight).toBe(0);
      expect(parsed.hasSettings).toBe(true);
      expect(parsed.importedPresets?.chest?.includes('カスタム胸種目')).toBe(true);
      expect(parsed.importedTimerPrefs).toEqual({ durationSec: 120, muted: true, autoStart: false });

      const applied = applyImportedSettings({
        presets: parsed.importedPresets,
        timerPrefs: parsed.importedTimerPrefs,
      });
      expect(applied.presets?.chest.includes('カスタム胸種目')).toBe(true);
      expect(applied.timerPrefs).toEqual({ durationSec: 120, muted: true, autoStart: false });
      expect(loadPresets().chest.includes('カスタム胸種目')).toBe(true);
      expect(loadTimerPrefs()).toEqual({ durationSec: 120, muted: true, autoStart: false });
    }

    const negParse = parseWorkoutsJson(
      JSON.stringify([{ date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: -5, reps: 10, sets: 3 }])
    );
    expect(negParse.ok).toBe(false);
  });

  it('loadPlatePrefs / savePlatePrefs persist bar weight and plate configuration cleanly without touching other keys', () => {
    expect(loadPlatePrefs()).toEqual({
      barWeightKg: 20,
      enabledPlatesKg: [20, 15, 10, 5, 2.5, 1.25],
    });

    const saved = savePlatePrefs({
      barWeightKg: 0,
      enabledPlatesKg: [1.25, 25, 20, 25, 999, -5],
    });
    expect(saved).toEqual({
      barWeightKg: 0,
      enabledPlatesKg: [25, 20, 1.25],
    });
    expect(loadPlatePrefs()).toEqual({
      barWeightKg: 0,
      enabledPlatesKg: [25, 20, 1.25],
    });

    // Partial update preserves enabledPlatesKg while updating barWeightKg
    const partialSaved = savePlatePrefs({ barWeightKg: 10 });
    expect(partialSaved).toEqual({
      barWeightKg: 10,
      enabledPlatesKg: [25, 20, 1.25],
    });

    // Corrupt storage falls back safely to defaults
    setGlobalLocalStorage(
      createMockStorage({
        [STORAGE_KEYS.platePrefs]: '{corrupt-json',
      })
    );
    expect(loadPlatePrefs()).toEqual({
      barWeightKg: 20,
      enabledPlatesKg: [20, 15, 10, 5, 2.5, 1.25],
    });

    // Invalid barWeight / empty enabledPlates fallback cleanly
    setGlobalLocalStorage(
      createMockStorage({
        [STORAGE_KEYS.platePrefs]: JSON.stringify({ barWeightKg: 99, enabledPlatesKg: [] }),
      })
    );
    expect(loadPlatePrefs()).toEqual({
      barWeightKg: 20,
      enabledPlatesKg: [20, 15, 10, 5, 2.5, 1.25],
    });
  });
});
