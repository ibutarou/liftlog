'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  addPresetExercise,
  addWorkoutsBatch,
  applyImportedSettings,
  applyImportedWorkouts,
  clearWorkouts,
  deleteWorkout,
  finishTutorialAndClearSample,
  getDefaultPresets,
  loadPresets,
  readWorkoutHistory,
  onStorageError,
  removePresetExercise,
  resetBodyPartPresets,
  shouldShowTutorial,
  updateWorkout,
} from '@/lib/storage';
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
  WorkoutSaveResult,
} from '@/types/workout';

type ShowToastFn = (message: string, variant?: boolean | ToastVariant) => void;

export function useWorkouts(showToast: ShowToastFn) {
  const [hydrated, setHydrated] = useState(false);
  const [workouts, setWorkouts] = useState<WorkoutRecord[]>([]);
  const [exercisePresets, setExercisePresets] = useState<ExercisePresetsMap>(() => getDefaultPresets());
  const [usingSampleData, setUsingSampleData] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [historyError, setHistoryError] = useState('');

  useEffect(() => {
    const history = readWorkoutHistory();
    setWorkouts(history.workouts);
    setExercisePresets(loadPresets());
    setUsingSampleData(history.isSample);
    setTutorialOpen(history.isSample && shouldShowTutorial());
    setHistoryError(history.error ?? '');
    if (history.error) showToast(history.error, 'error');
    setHydrated(true);

    return onStorageError((err) => showToast(err.message, 'error'));
  }, [showToast]);

  const applySave = useCallback((result: { workouts: WorkoutRecord[]; save: WorkoutSaveResult }) => {
    if (result.save.status !== 'failed') {
      setWorkouts(result.workouts);
      setUsingSampleData(false);
    }
    return result.save;
  }, []);

  // Never use the empty placeholder from a failed initial read as the basis for a write.
  const getHistoryForWrite = useCallback(() => {
    if (hydrated && !historyError) return workouts;
    const history = readWorkoutHistory(false);
    if (history.error || history.isSample) {
      showToast(history.error || 'サンプルを読み込むにはページを再読み込みしてください。', 'error');
      return null;
    }
    setHistoryError('');
    setWorkouts(history.workouts);
    return history.workouts;
  }, [historyError, hydrated, showToast, workouts]);

  const addBatch = useCallback(
    (inputs: ReadonlyArray<WorkoutInput | CardioWorkoutInput>): WorkoutSaveResult => {
      const current = getHistoryForWrite();
      if (!current) return { status: 'failed', message: '履歴を読み込めないため保存できません。' };
      return applySave(addWorkoutsBatch(current, inputs));
    },
    [applySave, getHistoryForWrite]
  );

  const editWorkout = useCallback(
    (id: string, inputs: ReadonlyArray<WorkoutInput | CardioWorkoutInput>): WorkoutSaveResult => {
      const [first, ...remaining] = inputs;
      if (!first || historyError || !hydrated) return { status: 'failed', message: '編集対象を確認してください。' };
      return applySave(updateWorkout(workouts, id, first, remaining));
    },
    [applySave, historyError, hydrated, workouts]
  );

  const removeWorkout = useCallback(
    (id: string) => {
      if (historyError || !hydrated) return false;
      return applySave(deleteWorkout(workouts, id)).status !== 'failed';
    },
    [applySave, historyError, hydrated, workouts]
  );

  const clearAll = useCallback(() => {
    if (historyError || !hydrated) return false;
    return applySave({ workouts: [], save: clearWorkouts() }).status !== 'failed';
  }, [applySave, historyError, hydrated]);

  const completeTutorial = useCallback(() => {
    const result = finishTutorialAndClearSample();
    if (result.error) {
      showToast(result.error, 'error');
      return result;
    }
    setWorkouts(result.workouts);
    setTutorialOpen(false);
    setUsingSampleData(false);
    return result;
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
    (parsed: Extract<ParseWorkoutsResult, { ok: true }>, mode: ImportMode, includeSettings: boolean) => {
      const current = getHistoryForWrite();
      if (!current) return null;
      if (mode === 'replace' && current.length !== workouts.length) {
        showToast('履歴を再取得しました。現在の記録数を確認してから、もう一度読み込んでください。', 'error');
        return null;
      }
      const importResult = applyImportedWorkouts(current, parsed.workouts, mode);
      if (applySave(importResult).status === 'failed') return null;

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
    [applySave, getHistoryForWrite, showToast, workouts.length]
  );

  return {
    hydrated,
    historyError,
    workouts,
    exercisePresets,
    usingSampleData,
    tutorialOpen,
    setWorkouts,
    setExercisePresets,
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
