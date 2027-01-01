import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildWorkoutsFromRealtimeSets,
  getExerciseHistoryWithPR,
  getPreviousSessionSets,
  hasUnsavedWorkoutInput,
} from '@/lib/calculations';
import { formForEdit, hasEditChanges, loadEditDraft, saveEditDraft } from '@/lib/editDraft';
import { changeHistory, recordChanged } from '@/lib/history';
import { inspectRecovery, parseRecoveryFile, recoverHistory } from '@/lib/historyRecovery';
import { isStrengthWorkout } from '@/lib/cardio';
import { CURRENT_SCHEMA_VERSION, STORAGE_KEYS } from '@/lib/constants';
import {
  addPresetExercise,
  addWorkoutsBatch,
  applyImportedSettings,
  applyImportedWorkouts,
  clearRealtimeDraft,
  clearWorkouts,
  deleteWorkout,
  exportWorkoutsJson,
  finishTutorialAndClearSample,
  getLastStorageError,
  getSchemaVersion,
  importWorkoutsJson,
  isTutorialCompleted,
  isUsingSampleData,
  loadCardioDraft,
  loadPlatePrefs,
  loadPresets,
  loadRealtimeDraft,
  loadTimerPrefs,
  loadWorkouts,
  migrateStorageIfNeeded,
  onStorageError,
  parseWorkoutsJson,
  readWorkoutHistory,
  removePresetExercise,
  resetBodyPartPresets,
  sanitizeWorkout,
  saveCardioDraft,
  savePlatePrefs,
  saveRealtimeDraft,
  saveTheme,
  saveTimerPrefs,
  saveWorkouts,
  shouldShowTutorial,
  updateWorkout,
} from '@/lib/storage';
import type { CardioWorkoutInput, StorageErrorInfo } from '@/types/workout';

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
    vi.stubGlobal('sessionStorage', createMockStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const cardio: CardioWorkoutInput = {
    kind: 'cardio', exerciseName: 'ランニング', date: '2026-12-10',
    durationMinutes: 30, distanceMeters: 5000, memo: '坂道',
  };
  const legacyStrength = {
    id: 'old', date: cardio.date, bodyPart: 'legs' as const, exerciseName: 'スクワット',
    weight: 50, reps: 8, sets: 3, memo: '', createdAt: 1000,
  };

  describe('history changes from different tabs', () => {
    it('appends to current history and preserves unrelated edits and additions', async () => {
      const [first, second] = await Promise.all([
        changeHistory({ type: 'add', inputs: [legacyStrength] }),
        changeHistory({ type: 'add', inputs: [cardio] }),
      ]);
      expect(first.save.status).toBe('saved');
      expect(second.save.status).toBe('saved');
      const original = loadWorkouts().find(isStrengthWorkout)!;
      expect(loadWorkouts()).toHaveLength(2);
      await changeHistory({ type: 'add', inputs: [cardio] });
      const updated = await changeHistory({ type: 'edit', original, inputs: [{ ...original, weight: 80 }] });
      expect(updated.workouts).toHaveLength(3);
      expect(loadWorkouts().find(isStrengthWorkout)?.weight).toBe(80);
    });

    it('blocks stale edits, deletions, clears and replacements even at the same record count', async () => {
      const { workouts: expected } = await changeHistory({ type: 'add', inputs: [cardio] });
      const original = expected[0];
      await changeHistory({ type: 'edit', original, inputs: [{ ...cardio, memo: '別タブ' }] });
      for (const action of [
        { type: 'edit', original, inputs: [cardio] },
        { type: 'delete', original },
        { type: 'clear', expected },
        { type: 'replace', expected, incoming: [] },
      ] as const) {
        const result = await changeHistory(action);
        expect(result.save.status).toBe('failed');
        expect(result.workouts[0].memo).toBe('別タブ');
      }
      const current = loadWorkouts();
      expect((await changeHistory({ type: 'delete', original: current[0] })).save.status).toBe('saved');
      expect((await changeHistory({ type: 'edit', original, inputs: [cardio] })).save.status).toBe('failed');
      expect(loadWorkouts()).toEqual([]);
    });

    it('keeps legacy IDs stable when comparing a freshly read history', async () => {
      const legacy = { ...legacyStrength, id: undefined, createdAt: undefined };
      localStorage.setItem(STORAGE_KEYS.workouts, JSON.stringify([legacy]));
      const original = loadWorkouts()[0];
      expect(original.id).toBeTruthy();
      expect(original.createdAt).toBe(0);
      const result = await changeHistory({ type: 'edit', original, inputs: [{ ...legacy, weight: 55 }] });
      expect(result.save.status).toBe('saved');
      expect(loadWorkouts()).toMatchObject([{ id: original.id, weight: 55 }]);
    });

    it('keeps the baseline for a cardio edit across reloads', async () => {
      const { workouts } = await changeHistory({ type: 'add', inputs: [cardio] });
      const original = workouts[0];
      if (original.kind !== 'cardio') throw new Error();
      saveCardioDraft({ original, editingId: original.id, exerciseName: original.exerciseName,
        date: original.date, minutes: '55', kilometers: '', memo: '' });
      await changeHistory({ type: 'edit', original, inputs: [{ ...cardio, durationMinutes: 45 }] });
      const restored = loadCardioDraft()!;
      expect(restored.original).toEqual(original);
      const result = await changeHistory({ type: 'edit', original: restored.original!, inputs: [cardio] });
      expect(result.save.status).toBe('failed');
      expect(loadWorkouts()).toMatchObject([{ durationMinutes: 45 }]);
    });

    it('leaves unreadable history intact and returns the read error', async () => {
      localStorage.setItem(STORAGE_KEYS.workouts, '{');
      const result = await changeHistory({ type: 'add', inputs: [cardio] });
      expect(result.readError).toBeTruthy();
      expect(localStorage.getItem(STORAGE_KEYS.workouts)).toBe('{');
    });
  });

  describe('strength edit drafts', () => {
    it('detects only actual changes and keeps the original separate from draft input', () => {
      const original = sanitizeWorkout(legacyStrength)!;
      if (!isStrengthWorkout(original)) throw new Error();
      const form = formForEdit(original);
      const draft = { original, form };
      expect(hasEditChanges(draft)).toBe(false);
      form.sets[0].reps = '9';
      expect(hasEditChanges(draft)).toBe(true);
      expect(saveEditDraft(draft)).toBe(true);
      expect(loadEditDraft()).toEqual(draft);
      expect(loadEditDraft()?.original.reps).toBe(8);
      form.sets[0].reps = '8';
      expect(hasEditChanges(draft)).toBe(false);
      form.date = '';
      expect(hasEditChanges(draft)).toBe(true);
      saveEditDraft(null);
      expect(loadEditDraft()).toBeNull();
      expect(localStorage.length).toBe(0);
    });

    it('reports a blocked session store', () => {
      const original = sanitizeWorkout(legacyStrength)!;
      if (!isStrengthWorkout(original)) throw new Error();
      vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => { throw new Error(); });
      expect(saveEditDraft({ original, form: formForEdit(original) })).toBe(false);
    });
  });

  describe('recovery', () => {
    it('distinguishes normal empty history and denied reads from damage', () => {
      saveWorkouts([]);
      expect(inspectRecovery()).toBeNull();
      vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error(); });
      expect(inspectRecovery()).toBeNull();
      expect(readWorkoutHistory().error).toBeTruthy();
    });

    it('refuses incomplete backups and duplicate IDs, while normal import can skip rows', () => {
      const partial = JSON.stringify([legacyStrength, {}]);
      expect(parseWorkoutsJson(partial)).toMatchObject({ ok: true, skippedCount: 1 });
      expect(() => parseRecoveryFile(partial)).toThrow();
      expect(() => parseRecoveryFile(JSON.stringify([legacyStrength, legacyStrength]))).toThrow();
      expect(() => parseRecoveryFile('[]')).toThrow();
    });

    it('repairs metadata only and verifies an exact copy of the raw original', async () => {
      const raw = JSON.stringify([legacyStrength], null, 2);
      localStorage.setItem(STORAGE_KEYS.workouts, raw);
      localStorage.setItem(STORAGE_KEYS.meta, '{');
      const source = inspectRecovery()!;
      expect(source.issue).toBe('metadata');
      await recoverHistory(source);
      expect(localStorage.getItem(STORAGE_KEYS.workouts)).toBe(raw);
      expect(JSON.parse(sessionStorage.getItem(sessionStorage.key(0)!)!)).toEqual(source.raw);
      expect(readWorkoutHistory().workouts).toEqual([legacyStrength]);
    });

    it('prevents replacement if the source changes or the backup cannot be verified', async () => {
      localStorage.setItem(STORAGE_KEYS.workouts, '{');
      const source = inspectRecovery()!;
      const backup = parseRecoveryFile(JSON.stringify([legacyStrength]));
      const mismatch = vi.spyOn(sessionStorage, 'getItem').mockReturnValue(null);
      await expect(recoverHistory(source, backup)).rejects.toThrow('退避');
      expect(localStorage.getItem(STORAGE_KEYS.workouts)).toBe('{');
      mismatch.mockRestore();
      saveWorkouts([]);
      await expect(recoverHistory(source, backup)).rejects.toThrow('保存内容');
      expect(loadWorkouts()).toEqual([]);
    });

    it('preserves a mixed history if metadata fails and retries only the metadata repair', async () => {
      localStorage.setItem(STORAGE_KEYS.workouts, 'broken');
      localStorage.setItem(STORAGE_KEYS.meta, 'invalid');
      const backup = parseRecoveryFile(JSON.stringify([legacyStrength, cardio]));
      const originalWrite = localStorage.setItem.bind(localStorage);
      const writes = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
        if (key === STORAGE_KEYS.meta) throw new Error();
        originalWrite(key, value);
      });
      await expect(recoverHistory(inspectRecovery()!, backup)).rejects.toThrow('管理情報');
      writes.mockRestore();
      const partial = inspectRecovery()!;
      expect(partial.issue).toBe('metadata');
      await recoverHistory(partial);
      expect(localStorage.getItem(STORAGE_KEYS.workouts)).toBe(partial.raw.workouts);
      expect(loadWorkouts()).toEqual(backup.workouts);
    });
  });

  it('loads a v2 record and round-trips mixed v3 history with merge and replace', () => {
    localStorage.setItem(STORAGE_KEYS.meta, JSON.stringify({ initialized: true, schemaVersion: 2 }));
    localStorage.setItem(STORAGE_KEYS.workouts, JSON.stringify([legacyStrength]));
    const legacy = readWorkoutHistory();
    expect(legacy.workouts).toEqual([legacyStrength]);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.workouts) ?? '')).toEqual([legacyStrength]);

    const added = addWorkoutsBatch(legacy.workouts, [cardio, {
      ...cardio, exerciseName: 'ウォーキング', durationMinutes: 20, distanceMeters: undefined,
    }]);
    expect(added.save.status).toBe('saved');
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.workouts) ?? '');
    expect(stored[0].kind).toBe('strength');
    expect(stored[2]).not.toHaveProperty('distanceMeters');

    const parsed = parseWorkoutsJson(exportWorkoutsJson(loadWorkouts()));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.workouts).toEqual(added.workouts);
    expect(applyImportedWorkouts(loadWorkouts(), parsed.workouts).duplicateCount).toBe(3);
    expect(applyImportedWorkouts([], parsed.workouts, 'replace').workouts).toEqual(added.workouts);
  });

  it('edits cardio in place and keeps drafts and history through failed writes', () => {
    const { workouts, added } = addWorkoutsBatch([], [cardio]);
    const id = added[0].id;
    const draft = {
      editingId: id, date: cardio.date, exerciseName: cardio.exerciseName,
      minutes: '31', kilometers: '', memo: '編集',
    };
    saveCardioDraft(draft);
    const setItem = localStorage.setItem.bind(localStorage);
    const writes = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === STORAGE_KEYS.workouts) throw new Error('Storage unavailable');
      setItem(key, value);
    });
    const edit = { ...cardio, durationMinutes: 31, distanceMeters: undefined, memo: '編集' };
    expect(updateWorkout(workouts, id, edit).save.status).toBe('failed');
    expect(loadCardioDraft()).toEqual(draft);
    expect(loadWorkouts()).toEqual(workouts);
    writes.mockRestore();

    const updated = updateWorkout(workouts, id, edit);
    expect(updated.updated).toMatchObject({ id, createdAt: added[0].createdAt, durationMinutes: 31, memo: '編集' });
    expect(updated.updated).not.toHaveProperty('distanceMeters');
    expect(updateWorkout(updated.workouts, id, { weight: 30 }).save.status).toBe('failed');
    expect(deleteWorkout(updated.workouts, id).workouts).toEqual([]);
  });

  it('can clear time on edit and round-trip the distance-only record without a duration', () => {
    const { workouts, added } = addWorkoutsBatch([], [cardio]);
    const id = added[0].id;
    const edit = { ...cardio, durationMinutes: undefined };
    const updated = updateWorkout(workouts, id, edit);
    expect(updated.save.status).toBe('saved');
    expect(loadWorkouts()[0]).toMatchObject({ id, distanceMeters: 5000 });
    expect(loadWorkouts()[0]).not.toHaveProperty('durationMinutes');
    expect(parseWorkoutsJson(exportWorkoutsJson(loadWorkouts()))).toMatchObject({ ok: true, workouts: updated.workouts });
    expect(addWorkoutsBatch(updated.workouts, [edit]).save.status).toBe('saved');
    expect(addWorkoutsBatch([], [{ ...edit, distanceMeters: undefined }]).save.status).toBe('failed');
  });

  it('rejects unknown kinds and invalid cardio in stored history', () => {
    for (const invalid of [{ ...legacyStrength, kind: 'unknown' }, { ...cardio, durationMinutes: 0 }, { ...cardio, distanceMeters: -5 }]) {
      const raw = JSON.stringify([legacyStrength, invalid]);
      localStorage.setItem(STORAGE_KEYS.workouts, raw);
      expect(readWorkoutHistory(false).error).toBeTruthy();
      expect(localStorage.getItem(STORAGE_KEYS.workouts)).toBe(raw);
      expect(parseWorkoutsJson(raw)).toMatchObject({ ok: true, validCount: 1, skippedCount: 1 });
    }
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

  it('migrates legacy cardio records and drafts containing activity fields cleanly', () => {
    const legacyCardioJson = JSON.stringify([
      { id: 'c_old', kind: 'cardio', activity: 'run', exerciseName: 'ランニング', date: '2026-12-10', durationMinutes: 30, distanceMeters: 5000, memo: '', createdAt: 10 },
      { id: 'c_old_noname', kind: 'cardio', activity: 'bike', date: '2026-12-11', durationMinutes: 25, memo: '', createdAt: 11 },
    ]);
    const parsed = parseWorkoutsJson(legacyCardioJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.workouts[0]).toMatchObject({ id: 'c_old', kind: 'cardio', exerciseName: 'ランニング', durationMinutes: 30, distanceMeters: 5000 });
      expect(parsed.workouts[0]).not.toHaveProperty('activity');
      expect(parsed.workouts[1]).toMatchObject({ id: 'c_old_noname', kind: 'cardio', exerciseName: 'バイク', durationMinutes: 25 });
    }

    localStorage.setItem(STORAGE_KEYS.cardioDraft, JSON.stringify({
      editingId: null,
      date: '2026-12-10',
      activity: 'other',
      customName: '水泳',
      minutes: '20',
      kilometers: '',
      memo: '',
      completed: true,
    }));
    expect(loadCardioDraft()).toEqual({
      editingId: null,
      date: '2026-12-10',
      exerciseName: '水泳',
      minutes: '20',
      kilometers: '',
      memo: '',
    });
  });

  it('keeps cardio shortcuts independent from strength presets', () => {
    localStorage.setItem(STORAGE_KEYS.presets, JSON.stringify({ chest: ['胸種目'] }));
    const old = loadPresets();
    expect(old.cardio).toEqual(['ウォーキング', 'ランニング', 'バイク']);
    const next = addPresetExercise(old, 'cardio', '水泳').presets;
    expect(loadPresets().cardio).toContain('水泳');
    expect(next.chest).toEqual(['胸種目']);
    const parsed = parseWorkoutsJson(exportWorkoutsJson([{ ...legacyStrength, bodyPart: 'legs' }], { presets: next }));
    expect(parsed).toMatchObject({ ok: true, importedPresets: { cardio: next.cardio } });
    expect(resetBodyPartPresets(next, 'cardio')).toEqual(old);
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

  describe('editing a workout that splits into multiple records', () => {
    const original = {
      id: 'original', createdAt: 100, date: '2026-11-30', bodyPart: 'chest',
      exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3, memo: 'メモ',
    } as const;
    const other = { ...original, id: 'other', createdAt: 101, weight: 50 };

    it.each([
      { rows: [[60, 10], [60, 10], [65, 8]], volume: 1720, records: 2 },
      { rows: [[60, 10], [60, 8], [60, 10]], volume: 1680, records: 3 },
      { rows: [[65, 8], [65, 8], [65, 8]], volume: 1560, records: 1 },
      { rows: [[60, 10], [60, 10], [60, 10], [65, 8]], volume: 2320, records: 2 },
    ])('persists $volume kg in $records record(s) with a single history write', ({ rows, volume, records }) => {
      const built = buildWorkoutsFromRealtimeSets({
        ...original,
        sets: rows.map(([weight, reps]) => ({ weight: String(weight), reps: String(reps), completed: true })),
      });
      if (!built.valid) throw new Error(built.error);
      const [first, ...remaining] = built.records;
      const writes = vi.spyOn(localStorage, 'setItem');
      const result = updateWorkout([original, other], original.id, first, remaining);
      expect(writes.mock.calls.filter(([key]) => key === STORAGE_KEYS.workouts)).toHaveLength(1);

      const saved = loadWorkouts();
      expect(saved).toEqual(result.workouts);
      expect(saved).toContainEqual(other);
      expect(new Set(saved.map((w) => w.id)).size).toBe(saved.length);
      const edited = saved.filter(isStrengthWorkout).filter((w) => w.id !== other.id);
      expect(edited).toHaveLength(records);
      expect(edited[0]).toEqual(
        records > 1
          ? { ...original, ...first, order: { createdAt: original.createdAt, originId: original.id, path: [0] } }
          : { ...original, ...first }
      );
      expect(edited).toMatchObject(built.records);
      expect(edited.reduce((sum, w) => sum + w.sets, 0)).toBe(rows.length);
      expect(edited.reduce((sum, w) => sum + w.weight * w.reps * w.sets, 0)).toBe(volume);
    });

    it('leaves history untouched when the target is missing or a split record is invalid', () => {
      const history = [original, other];
      saveWorkouts(history);
      const writes = vi.spyOn(localStorage, 'setItem');
      const first = { ...original, sets: 2 };
      expect(updateWorkout(history, 'missing', first, [original]).updated).toBeNull();
      expect(updateWorkout(history, original.id, first, [{ ...original, reps: 0 }]).updated).toBeNull();
      expect(writes).not.toHaveBeenCalled();
      expect(loadWorkouts()).toEqual(history);
    });

    it('preserves set order across split edits, re-splits, same createdAt, JSON export/import/merge, and recovery without mutating siblings', async () => {
      const firstRec = {
        id: 'bp_1', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス',
        weight: 60, reps: 10, sets: 2, memo: '', createdAt: 1000,
      } as const;
      const laterRec = {
        id: 'bp_2', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス',
        weight: 80, reps: 8, sets: 1, memo: '', createdAt: 2000,
      } as const;

      // Split firstRec (60x10x2) into 60x10x1 and 65x10x1 while laterRec (80x8x1) follows
      const edit1 = updateWorkout([firstRec, laterRec], firstRec.id,
        { ...firstRec, weight: 60, reps: 10, sets: 1 },
        [{ date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 10, sets: 1, memo: '' }]
      );
      expect(edit1.save.status).toBe('saved');

      // Sibling record must remain untouched so concurrent edits on laterRec do not false-conflict
      const savedLater = edit1.workouts.find((w) => w.id === laterRec.id);
      expect(recordChanged(laterRec, savedLater)).toBe(false);

      const readSetOrder = (list: ReturnType<typeof loadWorkouts>) =>
        getPreviousSessionSets(list.filter(isStrengthWorkout), 'ベンチプレス', '2027-01-02')?.sets;

      expect(readSetOrder(edit1.workouts)).toEqual([
        { weight: 60, reps: 10 },
        { weight: 65, reps: 10 },
        { weight: 80, reps: 8 },
      ]);
      expect(readSetOrder(loadWorkouts())).toEqual([
        { weight: 60, reps: 10 },
        { weight: 65, reps: 10 },
        { weight: 80, reps: 8 },
      ]);

      // Growth setDetails must follow the exact execution order
      const growthDay = getExerciseHistoryWithPR(loadWorkouts().filter(isStrengthWorkout), 'ベンチプレス').entries[0];
      expect(growthDay.setDetails.map((d) => [d.weight, d.reps, d.sets])).toEqual([
        [60, 10, 1],
        [65, 10, 1],
        [80, 8, 1],
      ]);

      // Re-edit the split middle record into two sets (62.5 and 67.5)
      const splitMid = edit1.workouts.find((w) => isStrengthWorkout(w) && w.weight === 65)!;
      const edit2 = updateWorkout(edit1.workouts, splitMid.id,
        { date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 62.5, reps: 10, sets: 1, memo: '' },
        [{ date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 67.5, reps: 9, sets: 1, memo: '' }]
      );
      expect(readSetOrder(edit2.workouts)).toEqual([
        { weight: 60, reps: 10 },
        { weight: 62.5, reps: 10 },
        { weight: 67.5, reps: 9 },
        { weight: 80, reps: 8 },
      ]);

      // Export JSON -> restore into an empty environment (replace)
      const exported = exportWorkoutsJson(edit2.workouts);
      const parsed = parseWorkoutsJson(exported);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) throw new Error(parsed.error);
      setGlobalLocalStorage(createMockStorage({
        [STORAGE_KEYS.workouts]: JSON.stringify([]),
        [STORAGE_KEYS.meta]: JSON.stringify({ initialized: true, isSample: false, tutorialCompleted: true }),
      }));
      const replaced = applyImportedWorkouts([], parsed.workouts, 'replace');
      expect(replaced.save.status).toBe('saved');
      expect(readSetOrder(loadWorkouts())).toEqual([
        { weight: 60, reps: 10 },
        { weight: 62.5, reps: 10 },
        { weight: 67.5, reps: 9 },
        { weight: 80, reps: 8 },
      ]);

      // Merge import with duplicate IDs preserves order
      const partialExisting = replaced.workouts.filter((w) => w.id === firstRec.id || w.id === laterRec.id);
      const merged = applyImportedWorkouts(partialExisting, parsed.workouts, 'merge');
      expect(merged.duplicateCount).toBe(2);
      expect(readSetOrder(merged.workouts)).toEqual([
        { weight: 60, reps: 10 },
        { weight: 62.5, reps: 10 },
        { weight: 67.5, reps: 9 },
        { weight: 80, reps: 8 },
      ]);

      // Recovery from corrupt localStorage restores exact order
      const sessionStore = new Map<string, string>();
      vi.stubGlobal('sessionStorage', {
        getItem: (k: string) => sessionStore.get(k) ?? null,
        setItem: (k: string, v: string) => { sessionStore.set(k, v); },
        removeItem: (k: string) => { sessionStore.delete(k); },
      });
      localStorage.setItem(STORAGE_KEYS.workouts, '{broken');
      const damaged = inspectRecovery();
      expect(damaged?.issue).toBe('history');
      await recoverHistory(damaged!, parseRecoveryFile(exported));
      expect(readSetOrder(loadWorkouts())).toEqual([
        { weight: 60, reps: 10 },
        { weight: 62.5, reps: 10 },
        { weight: 67.5, reps: 9 },
        { weight: 80, reps: 8 },
      ]);
    });

    it('preserves split order when two existing records share the exact same createdAt and rejects malformed order fields', () => {
      const a = {
        id: 'a_rec', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス',
        weight: 60, reps: 10, sets: 2, memo: '', createdAt: 1000,
      } as const;
      const b = {
        id: 'b_rec', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス',
        weight: 80, reps: 8, sets: 1, memo: '', createdAt: 1000,
      } as const;
      const res = updateWorkout([a, b], a.id,
        { ...a, sets: 1 },
        [{ date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 10, sets: 1, memo: '' }]
      );
      expect(getPreviousSessionSets(res.workouts.filter(isStrengthWorkout), 'ベンチプレス', '2027-01-02')?.sets).toEqual([
        { weight: 60, reps: 10 },
        { weight: 65, reps: 10 },
        { weight: 80, reps: 8 },
      ]);

      // Malformed order is rejected by sanitizeWorkout and parseWorkoutsJson
      expect(sanitizeWorkout({ ...a, order: { createdAt: 1000, originId: 'a', path: [] } })).toBeNull();
      expect(sanitizeWorkout({ ...a, order: { createdAt: 1000, originId: 'a', path: [-1] } })).toBeNull();
      expect(sanitizeWorkout({ ...a, order: { createdAt: 'bad', originId: 'a', path: [0] } })).toBeNull();
      expect(sanitizeWorkout({ ...a, order: 'invalid' })).toBeNull();

      const badImport = parseWorkoutsJson(JSON.stringify([
        { ...a, order: { createdAt: 1000, originId: '', path: [0] } },
      ]));
      expect(badImport.ok).toBe(false);
    });
  });

  it('preserves automatic set values separately from manual draft entries', () => {
    const manual = { weight: '25', reps: '8', completed: false };
    const sets = [manual, { ...manual, isAutoPrefilled: true }];
    saveRealtimeDraft({ sets });
    expect(loadRealtimeDraft()?.sets).toEqual(sets);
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

  describe('realtimeDraft date and isAutoPrefilled persistence', () => {
    it('persists and restores valid date and isAutoPrefilled flags accurately across reload', () => {
      saveRealtimeDraft({
        date: '2026-12-10',
        bodyPart: 'legs',
        exerciseName: 'スクワット',
        memo: '深さ意識',
        sets: [
          { weight: '80', reps: '8', completed: true, isAutoPrefilled: false },
          { weight: '80', reps: '8', completed: false, isAutoPrefilled: true },
          { weight: '85', reps: '6', completed: false },
        ],
      });

      const loaded = loadRealtimeDraft();
      expect(loaded).toEqual({
        date: '2026-12-10',
        bodyPart: 'legs',
        exerciseName: 'スクワット',
        memo: '深さ意識',
        sets: [
          { weight: '80', reps: '8', completed: true },
          { weight: '80', reps: '8', completed: false, isAutoPrefilled: true },
          { weight: '85', reps: '6', completed: false },
        ],
      });

      // Auto-prefilled-only draft stays non-dirty after round-trip (H-05 / C-02 alignment).
      saveRealtimeDraft({
        date: '2026-12-10',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        memo: '',
        sets: [
          { weight: '60', reps: '10', completed: false, isAutoPrefilled: true },
          { weight: '60', reps: '10', completed: false, isAutoPrefilled: true },
        ],
      });
      const autoOnly = loadRealtimeDraft();
      expect(autoOnly?.date).toBe('2026-12-10');
      expect(hasUnsavedWorkoutInput(autoOnly!.sets, autoOnly!.memo)).toBe(false);

      // Manual edit in one row stays protected after round-trip while other rows keep isAutoPrefilled.
      saveRealtimeDraft({
        date: '2026-12-10',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        memo: '',
        sets: [
          { weight: '62.5', reps: '10', completed: false, isAutoPrefilled: false },
          { weight: '60', reps: '10', completed: false, isAutoPrefilled: true },
        ],
      });
      const mixed = loadRealtimeDraft();
      expect(mixed?.sets[0].isAutoPrefilled).toBeUndefined();
      expect(mixed?.sets[1].isAutoPrefilled).toBe(true);
      expect(hasUnsavedWorkoutInput(mixed!.sets, mixed!.memo)).toBe(true);
    });

    it('keeps backward compatibility with legacy drafts and ignores invalid dates or malformed flags safely', () => {
      // Legacy draft without date or isAutoPrefilled
      setGlobalLocalStorage(
        createMockStorage({
          [STORAGE_KEYS.realtimeDraft]: JSON.stringify({
            bodyPart: 'back',
            exerciseName: 'デッドリフト',
            memo: '旧形式',
            sets: [{ weight: '100', reps: '5', completed: false }],
          }),
        })
      );
      const legacy = loadRealtimeDraft();
      expect(legacy).toEqual({
        bodyPart: 'back',
        exerciseName: 'デッドリフト',
        memo: '旧形式',
        sets: [{ weight: '100', reps: '5', completed: false }],
      });
      expect(legacy?.date).toBeUndefined();
      // Legacy rows without isAutoPrefilled default to manual (safe side for discard protection).
      expect(hasUnsavedWorkoutInput(legacy!.sets, legacy!.memo)).toBe(true);

      // Corrupt date & non-boolean isAutoPrefilled are sanitized without losing sets
      for (const badDate of ['2026-02-31', '2026-13-01', 'invalid-date', '', 12345]) {
        setGlobalLocalStorage(
          createMockStorage({
            [STORAGE_KEYS.realtimeDraft]: JSON.stringify({
              date: badDate,
              bodyPart: 'chest',
              exerciseName: 'ベンチプレス',
              memo: '',
              sets: [{ weight: '60', reps: '10', completed: false, isAutoPrefilled: 'true' }],
            }),
          })
        );
        const sanitized = loadRealtimeDraft();
        expect(sanitized?.date).toBeUndefined();
        expect(sanitized?.exerciseName).toBe('ベンチプレス');
        expect(sanitized?.sets[0].isAutoPrefilled).toBeUndefined();
      }

      // saveRealtimeDraft also strips invalid dates before persisting
      saveRealtimeDraft({
        date: '2026-02-31',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        memo: '',
        sets: [{ weight: '60', reps: '10', completed: false }],
      });
      expect(loadRealtimeDraft()?.date).toBeUndefined();

      // Malformed top-level JSON structures return null safely
      for (const badRaw of ['[]', '{broken', JSON.stringify({ sets: [] })]) {
        setGlobalLocalStorage(createMockStorage({ [STORAGE_KEYS.realtimeDraft]: badRaw }));
        expect(loadRealtimeDraft()).toBeNull();
      }
    });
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
    expect(valid).toHaveProperty('weight', 60);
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
      expect(resWrapper.workouts.filter(isStrengthWorkout)[0].weight).toBe(82.5);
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
    expect(loaded[0]).toHaveProperty('weight', 0);
    expect(loaded[0].exerciseName).toBe('懸垂（チンニング）');
    expect(getSchemaVersion()).toBe(CURRENT_SCHEMA_VERSION);
    expect(isTutorialCompleted()).toBe(true);

    const secondRun = migrateStorageIfNeeded();
    expect(secondRun.migrated).toBe(false);
    expect(secondRun.toVersion).toBe(CURRENT_SCHEMA_VERSION);
  });

  describe('workout persistence failures', () => {
    const original = {
      id: 'first', date: '2026-11-30', bodyPart: 'chest', exerciseName: 'ベンチプレス',
      weight: 60, reps: 10, sets: 1, memo: '', createdAt: 100,
    } as const;
    const history = [original];
    const incoming = { ...original, id: 'next', weight: 65 };

    function blockWrites(key: string) {
      const write = localStorage.setItem.bind(localStorage);
      return vi.spyOn(localStorage, 'setItem').mockImplementation((target, value) => {
        if (target === key) throw new DOMException('full', 'QuotaExceededError');
        write(target, value);
      });
    }

    it('reports denied storage access and recovers the original history before appending', () => {
      saveWorkouts(history);
      const backing = localStorage;
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get() { throw new DOMException('blocked', 'SecurityError'); },
      });
      expect(readWorkoutHistory()).toMatchObject({ workouts: [], isSample: false, error: expect.any(String) });
      expect(addWorkoutsBatch(history, [incoming]).save.status).toBe('failed');
      expect(updateWorkout(history, original.id, incoming).save.status).toBe('failed');
      setGlobalLocalStorage(backing);
      const recovered = readWorkoutHistory(false);
      expect(recovered.workouts).toEqual(history);
      expect(addWorkoutsBatch(recovered.workouts, [incoming]).save.status).toBe('saved');
      expect(loadWorkouts().filter(isStrengthWorkout).map((item) => item.weight)).toEqual([60, 65]);
    });

    it('does not seed or overwrite history when reads fail or the history is invalid', () => {
      const write = vi.spyOn(localStorage, 'setItem');
      const read = vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
      expect(readWorkoutHistory().error).toBeTruthy();
      expect(write).not.toHaveBeenCalled();
      read.mockRestore();
      localStorage.setItem(STORAGE_KEYS.workouts, '{');
      expect(readWorkoutHistory().error).toBeTruthy();
      expect(localStorage.getItem(STORAGE_KEYS.workouts)).toBe('{');
    });

    it('keeps saved data on quota errors for add, edit, delete, clear and both import modes', () => {
      saveWorkouts(history);
      const blocked = blockWrites(STORAGE_KEYS.workouts);
      const unchanged = { save: { status: 'failed', message: expect.stringContaining('保存容量') }, workouts: history };
      expect(addWorkoutsBatch(history, [incoming])).toMatchObject({ ...unchanged, added: [] });
      expect(updateWorkout(history, original.id, incoming, [incoming])).toMatchObject({ ...unchanged, updated: null });
      expect(deleteWorkout(history, original.id)).toMatchObject(unchanged);
      expect(clearWorkouts().status).toBe('failed');
      for (const mode of ['merge', 'replace'] as const) {
        expect(applyImportedWorkouts(history, [incoming], mode)).toMatchObject({ ...unchanged, addedCount: 0 });
      }
      expect(loadWorkouts()).toEqual(history);
      blocked.mockRestore();
      expect(addWorkoutsBatch(history, [incoming]).save.status).toBe('saved');
      expect(loadWorkouts()).toHaveLength(2);
      expect(deleteWorkout(loadWorkouts(), original.id).save.status).toBe('saved');
      expect(loadWorkouts()).toHaveLength(1);
      expect(clearWorkouts().status).toBe('saved');
      expect(loadWorkouts()).toEqual([]);
    });

    it('returns committed history with a warning when only metadata fails', () => {
      saveWorkouts(history);
      blockWrites(STORAGE_KEYS.meta);
      const result = addWorkoutsBatch(history, [incoming]);
      expect(result.save).toMatchObject({ status: 'partial', message: expect.stringContaining('履歴は保存') });
      expect(result.added).toHaveLength(1);
      expect(loadWorkouts()).toEqual(result.workouts);
      expect(loadWorkouts()).toHaveLength(2);
    });

    it('never stores unmarked samples or clears real records under stale sample metadata', () => {
      const blocked = blockWrites(STORAGE_KEYS.meta);
      expect(readWorkoutHistory().error).toBeTruthy();
      expect(localStorage.getItem(STORAGE_KEYS.workouts)).toBeNull();
      blocked.mockRestore();
      expect(readWorkoutHistory().isSample).toBe(true);
      blockWrites(STORAGE_KEYS.meta);
      expect(applyImportedWorkouts([], history, 'replace').save.status).toBe('partial');
      expect(readWorkoutHistory().isSample).toBe(false);
      expect(finishTutorialAndClearSample().clearedSample).toBe(false);
      expect(loadWorkouts()).toEqual(history);
    });

    it('only reports the imported settings that were persisted', () => {
      saveWorkouts(history);
      blockWrites(STORAGE_KEYS.presets);
      const timerPrefs = { durationSec: 120, muted: true, autoStart: false };
      const applied = applyImportedSettings({ presets: { chest: ['テスト'] }, timerPrefs });
      expect(applied).toEqual({ presets: null, timerPrefs });
      expect(loadTimerPrefs()).toEqual(timerPrefs);
      expect(localStorage.getItem(STORAGE_KEYS.presets)).toBeNull();
      expect(loadWorkouts()).toEqual(history);
    });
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

  it('exportWorkoutsJson bundles presets & timerPrefs and parseWorkoutsJson / applyImportedSettings restore them alongside 0kg bodyweight', () => {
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
    expect(parsedObj.schemaVersion).toBe(3);

    const parsed = parseWorkoutsJson(exportedJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.workouts.filter(isStrengthWorkout)[0].weight).toBe(0);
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
