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
  getLastStorageError,
  isUsingSampleData,
  loadPresets,
  loadWorkouts,
  onStorageError,
  removePresetExercise,
  resetBodyPartPresets,
  shouldShowTutorial,
  updateWorkout,
} from '@/lib/storage';
import type {
  ApplyImportedWorkoutsResult,
  BodyPartId,
  ExercisePresetsMap,
  ImportMode,
  ParseWorkoutsResult,
  TimerPrefs,
  ToastVariant,
  Workout,
  WorkoutInput,
} from '@/types/workout';

type ShowToastFn = (message: string, variant?: boolean | ToastVariant) => void;

export function useWorkouts(showToast: ShowToastFn) {
  const [hydrated, setHydrated] = useState(false);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [exercisePresets, setExercisePresets] = useState<ExercisePresetsMap>(() => getDefaultPresets());
  const [usingSampleData, setUsingSampleData] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);

  useEffect(() => {
    const loadedWorkouts = loadWorkouts();
    const loadedPresets = loadPresets();
    setWorkouts(loadedWorkouts);
    setExercisePresets(loadedPresets);
    setUsingSampleData(isUsingSampleData());
    setTutorialOpen(shouldShowTutorial());
    setHydrated(true);

    const unsubscribe = onStorageError((err) => {
      showToast(err.message, 'error');
    });
    return unsubscribe;
  }, [showToast]);

  const syncSampleBadge = useCallback(() => {
    setUsingSampleData(isUsingSampleData());
  }, []);

  const addBatch = useCallback(
    (inputs: ReadonlyArray<WorkoutInput>) => {
      const res = addWorkoutsBatch(workouts, inputs);
      setWorkouts(res.workouts);
      syncSampleBadge();
      return res;
    },
    [workouts, syncSampleBadge]
  );

  const editWorkout = useCallback(
    (id: string, input: Partial<WorkoutInput>) => {
      const res = updateWorkout(workouts, id, input);
      setWorkouts(res.workouts);
      syncSampleBadge();
      return res;
    },
    [workouts, syncSampleBadge]
  );

  const removeWorkout = useCallback(
    (id: string) => {
      const next = deleteWorkout(workouts, id);
      setWorkouts(next);
      syncSampleBadge();
      return next;
    },
    [workouts, syncSampleBadge]
  );

  const clearAll = useCallback(() => {
    const next = clearWorkouts();
    setWorkouts(next);
    syncSampleBadge();
    return next;
  }, [syncSampleBadge]);

  const completeTutorial = useCallback(() => {
    const result = finishTutorialAndClearSample();
    setWorkouts(result.workouts);
    setTutorialOpen(false);
    syncSampleBadge();
    return result;
  }, [syncSampleBadge]);

  const addPreset = useCallback(
    (bodyPart: BodyPartId, name: string) => {
      const result = addPresetExercise(exercisePresets, bodyPart, name);
      if (result.added) {
        setExercisePresets(result.presets);
      }
      return result;
    },
    [exercisePresets]
  );

  const removePreset = useCallback(
    (bodyPart: BodyPartId, name: string) => {
      const next = removePresetExercise(exercisePresets, bodyPart, name);
      setExercisePresets(next);
      return next;
    },
    [exercisePresets]
  );

  const resetPresets = useCallback(
    (bodyPart: BodyPartId) => {
      const next = resetBodyPartPresets(exercisePresets, bodyPart);
      setExercisePresets(next);
      return next;
    },
    [exercisePresets]
  );

  const runImport = useCallback(
    (
      parsed: Extract<ParseWorkoutsResult, { ok: true }>,
      mode: ImportMode,
      includeSettings: boolean
    ): {
      importResult: ApplyImportedWorkoutsResult;
      appliedSettings: { presets: ExercisePresetsMap | null; timerPrefs: TimerPrefs | null } | null;
      saveError: ReturnType<typeof getLastStorageError>;
    } => {
      const importResult = applyImportedWorkouts(workouts, parsed.workouts, mode);
      setWorkouts(importResult.workouts);
      syncSampleBadge();

      let appliedSettings: { presets: ExercisePresetsMap | null; timerPrefs: TimerPrefs | null } | null = null;
      if (parsed.hasSettings && includeSettings) {
        appliedSettings = applyImportedSettings({
          presets: parsed.importedPresets,
          timerPrefs: parsed.importedTimerPrefs,
        });
        if (appliedSettings.presets) {
          setExercisePresets(appliedSettings.presets);
        }
      }

      return {
        importResult,
        appliedSettings,
        saveError: getLastStorageError(),
      };
    },
    [workouts, syncSampleBadge]
  );

  return {
    hydrated,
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
