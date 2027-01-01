'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addPresetExercise,
  applyImportedSettings,
  finishTutorialAndClearSample,
  getDefaultPresets,
  loadPresets,
  readWorkoutHistory,
  onStorageError,
  removePresetExercise,
  resetBodyPartPresets,
  shouldShowTutorial,
} from '@/lib/storage';
import { changeHistory, withHistoryLock, type ChangeResult } from '@/lib/history';
import { STORAGE_KEYS } from '@/lib/constants';
import type {
  ApplyImportedSettingsResult,
  ExerciseGroup,
  ExercisePresetsMap,
  ImportMode,
  ParseWorkoutsResult,
  ToastVariant,
  WorkoutRecord,
  CardioWorkoutInput,
  WorkoutInput,
} from '@/types/workout';

type ShowToastFn = (message: string, variant?: boolean | ToastVariant) => void;

export function useWorkouts(showToast: ShowToastFn) {
  const [hydrated, setHydrated] = useState(false);
  const [workouts, setWorkouts] = useState<WorkoutRecord[]>([]);
  const [exercisePresets, setExercisePresets] = useState<ExercisePresetsMap>(() => getDefaultPresets());
  const [usingSampleData, setUsingSampleData] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const busy = useRef(false);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async (initial = false) => {
    try {
      const history = await withHistoryLock(() => readWorkoutHistory(initial));
      setHistoryError(history.error ?? '');
      if (!history.error) {
        setWorkouts(history.workouts);
        setUsingSampleData(history.isSample);
        if (initial) setTutorialOpen(history.isSample && shouldShowTutorial());
        else if (!history.isSample) setTutorialOpen(false);
      }
      return history.error ? null : history.workouts;
    } catch {
      setHistoryError('履歴を開けません。もう一度お試しください。');
      return null;
    }
  }, []);

  useEffect(() => {
    setExercisePresets(loadPresets());
    void refresh(true).then(() => {
      setHydrated(true);
      if (!navigator.locks) showToast('同時保存に対応していません。1つのタブで記録してください。', 'error');
    });
    const sync = (event: StorageEvent) => {
      if (!event.key || event.key === STORAGE_KEYS.workouts || event.key === STORAGE_KEYS.meta) void refresh();
    };
    window.addEventListener('storage', sync);
    const unsubscribe = onStorageError((err) => showToast(err.message, 'error'));
    return () => {
      unsubscribe();
      window.removeEventListener('storage', sync);
    };
  }, [refresh, showToast]);

  const commit = useCallback(async (change: Parameters<typeof changeHistory>[0]): Promise<ChangeResult> => {
    const failed = (message: string): ChangeResult => ({ workouts, save: { status: 'failed', message } });
    if (!hydrated || historyError || busy.current) return failed('履歴を確認中です。');
    busy.current = true;
    setSaving(true);
    try {
      const result = await changeHistory(change);
      if (result.readError) setHistoryError(result.readError);
      else setWorkouts(result.workouts);
      // The record form shows failed saves inline and retains the input.
      if (result.save.status === 'failed' && change.type !== 'add' && change.type !== 'edit') {
        showToast(result.save.message, 'error');
      }
      return result;
    } catch {
      const message = '履歴の更新に失敗しました。最新の記録を確認してください。';
      showToast(message, 'error');
      return failed(message);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [hydrated, historyError, showToast, workouts]);

  const addBatch = async (inputs: ReadonlyArray<WorkoutInput | CardioWorkoutInput>) =>
    (await commit({ type: 'add', inputs })).save;

  const editWorkout = async (original: WorkoutRecord, inputs: ReadonlyArray<WorkoutInput | CardioWorkoutInput>) =>
    (await commit({ type: 'edit', original, inputs })).save;

  const removeWorkout = async (original: WorkoutRecord) =>
    (await commit({ type: 'delete', original })).save.status !== 'failed';

  const clearAll = async () =>
    (await commit({ type: 'clear', expected: workouts })).save.status !== 'failed';

  const completeTutorial = useCallback(async () => {
    try {
      const result = await withHistoryLock(finishTutorialAndClearSample);
      if (result.error) {
        showToast(result.error, 'error');
        return null;
      }
      setWorkouts(result.workouts);
      setTutorialOpen(false);
      setUsingSampleData(false);
      return result;
    } catch {
      showToast('案内を終了できませんでした。再度お試しください。', 'error');
      return null;
    }
  }, [showToast]);

  const addPreset = useCallback(
    (bodyPart: ExerciseGroup, name: string) => {
      const result = addPresetExercise(exercisePresets, bodyPart, name);
      if (result.added) {
        setExercisePresets(result.presets);
      }
      return result;
    },
    [exercisePresets]
  );

  const removePreset = useCallback(
    (bodyPart: ExerciseGroup, name: string) => {
      const next = removePresetExercise(exercisePresets, bodyPart, name);
      setExercisePresets(next);
      return next;
    },
    [exercisePresets]
  );

  const resetPresets = useCallback(
    (bodyPart: ExerciseGroup) => {
      const next = resetBodyPartPresets(exercisePresets, bodyPart);
      setExercisePresets(next);
      return next;
    },
    [exercisePresets]
  );

  const runImport = useCallback(
    async (parsed: Extract<ParseWorkoutsResult, { ok: true }>, mode: ImportMode, includeSettings: boolean,
      expected: WorkoutRecord[]) => {
      const { imported: importResult } = await commit(mode === 'replace'
        ? { type: 'replace', incoming: parsed.workouts, expected }
        : { type: 'merge', incoming: parsed.workouts });
      if (!importResult || importResult.save.status === 'failed') return null;

      let appliedSettings: ApplyImportedSettingsResult | null = null;
      if (parsed.hasSettings && includeSettings) {
        appliedSettings = applyImportedSettings({
          presets: parsed.importedPresets,
          timerPrefs: parsed.importedTimerPrefs,
        });
        if (appliedSettings.presets) {
          setExercisePresets(appliedSettings.presets);
        }
      }

      return { importResult, appliedSettings };
    },
    [commit]
  );

  return {
    hydrated,
    refresh,
    saving,
    historyError,
    workouts,
    exercisePresets,
    usingSampleData,
    tutorialOpen,
    setTutorialOpen,
    addBatch,
    editWorkout,
    removeWorkout,
    clearAll,
    completeTutorial,
    addPreset,
    removePreset,
    resetPresets,
    runImport,
  };
}
