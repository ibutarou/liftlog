'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyPreviousSessionField,
  buildInitialRealtimeSets,
  buildWorkoutsFromRealtimeSets,
  calculateOneRM,
  calculateVolume,
  evaluateSessionPR,
  formatLocalDate,
  formatSliderWeight,
  getNextSetInitialValues,
  getPreviousSessionSets,
  inheritFromPreviousSet,
  normalizeExerciseName,
  stepSetFieldValue,
  validateRealtimeSet,
} from '@/lib/calculations';
import { formatNumber } from '@/lib/chartHelpers';
import { BODY_PART_MAP, REALTIME_CONFIG } from '@/lib/constants';
import { clearRealtimeDraft, getLastStorageError, loadRealtimeDraft, saveRealtimeDraft } from '@/lib/storage';
import type {
  BodyPartId,
  ConfirmModalOptions,
  RealtimeSetRow,
  ToastOptions,
  ToastVariant,
  Workout,
  WorkoutInput,
} from '@/types/workout';

function createDefaultRealtimeSets(): RealtimeSetRow[] {
  return Array.from({ length: REALTIME_CONFIG.defaultSetCount }, () => ({
    weight: '',
    reps: '',
    completed: false,
  }));
}

function isSetsUntouched(sets: ReadonlyArray<RealtimeSetRow>): boolean {
  return sets.every((row) => !row.completed && !String(row.weight ?? '').trim() && !String(row.reps ?? '').trim());
}

function isSetsAutoPrefillReplaceable(
  sets: ReadonlyArray<RealtimeSetRow>,
  prefilledForExercise: string
): boolean {
  return Boolean(prefilledForExercise) && sets.every((row) => !row.completed && Boolean(row.isAutoPrefilled));
}

export interface UseRealtimeRecordParams {
  workouts: ReadonlyArray<Workout>;
  hydrated: boolean;
  timerAutoStart: boolean;
  showToast: (message: string, variant?: boolean | ToastVariant, options?: ToastOptions) => void;
  confirmAction: (options: ConfirmModalOptions) => Promise<boolean>;
  onTimerAutoStart: () => void;
  onWorkoutCompleted: () => void;
  onAddBatch: (inputs: ReadonlyArray<WorkoutInput>) => { workouts: Workout[]; added: Workout[] };
  onUpdateWorkout: (id: string, input: Partial<WorkoutInput>) => { workouts: Workout[]; updated: Workout | null };
  onEditStarted: () => void;
  onExerciseSaved: (exerciseName: string) => void;
}

export function useRealtimeRecord({
  workouts,
  hydrated,
  timerAutoStart,
  showToast,
  confirmAction,
  onTimerAutoStart,
  onWorkoutCompleted,
  onAddBatch,
  onUpdateWorkout,
  onEditStarted,
  onExerciseSaved,
}: UseRealtimeRecordParams) {
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedBodyPart, setSelectedBodyPart] = useState<BodyPartId>('chest');
  const [exerciseName, setExerciseName] = useState('');
  const [memo, setMemo] = useState('');
  const [sets, setSets] = useState<RealtimeSetRow[]>(createDefaultRealtimeSets);
  const [activeWeightIdx, setActiveWeightIdx] = useState<number | null>(null);
  const [prefilledForExercise, setPrefilledForExercise] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [realtimeError, setRealtimeError] = useState('');

  const inputExerciseRef = useRef<HTMLInputElement | null>(null);
  const draftAppliedRef = useRef(false);

  useEffect(() => {
    setSelectedDate(formatLocalDate(new Date()));
  }, []);

  useEffect(() => {
    if (!hydrated || draftAppliedRef.current) return;
    draftAppliedRef.current = true;
    const savedDraft = loadRealtimeDraft();
    if (!savedDraft) return;

    setSelectedBodyPart(savedDraft.bodyPart);
    setExerciseName(savedDraft.exerciseName);
    setMemo(savedDraft.memo);
    const baseSets = savedDraft.sets.length > 0 ? savedDraft.sets : createDefaultRealtimeSets();
    if (savedDraft.exerciseName.trim() && isSetsUntouched(baseSets)) {
      const prev = getPreviousSessionSets(workouts, savedDraft.exerciseName.trim());
      if (prev) {
        setSets(
          buildInitialRealtimeSets(prev, REALTIME_CONFIG.defaultSetCount).map((row) => ({
            ...row,
            isAutoPrefilled: true,
          }))
        );
        setPrefilledForExercise(normalizeExerciseName(savedDraft.exerciseName));
        return;
      }
    }
    setSets(baseSets);
  }, [hydrated, workouts]);

  const persistDraftState = useCallback(
    (
      nextBodyPart: BodyPartId,
      nextExerciseName: string,
      nextMemo: string,
      nextSets: ReadonlyArray<RealtimeSetRow>,
      currentEditingId: string | null = editingId
    ) => {
      if (currentEditingId) return;
      saveRealtimeDraft({
        bodyPart: nextBodyPart,
        exerciseName: nextExerciseName.trim(),
        memo: nextMemo,
        sets: [...nextSets],
      });
    },
    [editingId]
  );

  const computeNextSetsForExercise = useCallback(
    (
      nextExercise: string,
      currentSets: ReadonlyArray<RealtimeSetRow>,
      currentPrefilled: string,
      currentEditingId: string | null
    ): { sets: RealtimeSetRow[]; prefilledForExercise: string } => {
      if (currentEditingId) {
        return { sets: [...currentSets], prefilledForExercise: currentPrefilled };
      }
      const trimmed = nextExercise.trim();
      if (!trimmed) {
        if (isSetsAutoPrefillReplaceable(currentSets, currentPrefilled)) {
          return { sets: createDefaultRealtimeSets(), prefilledForExercise: '' };
        }
        return { sets: [...currentSets], prefilledForExercise: currentPrefilled };
      }
      if (!isSetsUntouched(currentSets) && !isSetsAutoPrefillReplaceable(currentSets, currentPrefilled)) {
        return { sets: [...currentSets], prefilledForExercise: currentPrefilled };
      }
      const prevSession = getPreviousSessionSets(workouts, trimmed);
      if (prevSession) {
        return {
          sets: buildInitialRealtimeSets(prevSession, REALTIME_CONFIG.defaultSetCount).map((row) => ({
            ...row,
            isAutoPrefilled: true,
          })),
          prefilledForExercise: normalizeExerciseName(trimmed),
        };
      }
      if (isSetsAutoPrefillReplaceable(currentSets, currentPrefilled)) {
        return { sets: createDefaultRealtimeSets(), prefilledForExercise: '' };
      }
      return { sets: [...currentSets], prefilledForExercise: currentPrefilled };
    },
    [workouts]
  );

  const selectBodyPart = useCallback(
    (partId: BodyPartId) => {
      setSelectedBodyPart(partId);
      persistDraftState(partId, exerciseName, memo, sets);
    },
    [exerciseName, memo, persistDraftState, sets]
  );

  const updateExerciseName = useCallback(
    (rawName: string) => {
      setExerciseName(rawName);
      setRealtimeError('');
      const nextPrefill = computeNextSetsForExercise(rawName, sets, prefilledForExercise, editingId);
      setSets(nextPrefill.sets);
      setPrefilledForExercise(nextPrefill.prefilledForExercise);
      persistDraftState(selectedBodyPart, rawName, memo, nextPrefill.sets);
    },
    [computeNextSetsForExercise, editingId, memo, persistDraftState, prefilledForExercise, selectedBodyPart, sets]
  );

  const selectPresetExercise = useCallback(
    (name: string, bodyPartOverride?: BodyPartId) => {
      const nextPart =
        bodyPartOverride && BODY_PART_MAP[bodyPartOverride] ? bodyPartOverride : selectedBodyPart;
      if (nextPart !== selectedBodyPart) {
        setSelectedBodyPart(nextPart);
      }
      setExerciseName(name);
      setRealtimeError('');
      const nextPrefill = computeNextSetsForExercise(name, sets, prefilledForExercise, editingId);
      setSets(nextPrefill.sets);
      setPrefilledForExercise(nextPrefill.prefilledForExercise);
      persistDraftState(nextPart, name, memo, nextPrefill.sets);
    },
    [computeNextSetsForExercise, editingId, memo, persistDraftState, prefilledForExercise, selectedBodyPart, sets]
  );

  const updateMemo = useCallback(
    (nextMemo: string) => {
      setMemo(nextMemo);
      persistDraftState(selectedBodyPart, exerciseName, nextMemo, sets);
    },
    [exerciseName, persistDraftState, selectedBodyPart, sets]
  );

  const copyAllPreviousField = useCallback(
    (field: 'weight' | 'reps') => {
      const prevSession = getPreviousSessionSets(workouts, exerciseName.trim());
      if (!prevSession) return;
      const nextSets = applyPreviousSessionField(sets, prevSession, field);
      setSets(nextSets);
      setPrefilledForExercise('');
      setRealtimeError('');
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
    },
    [exerciseName, memo, persistDraftState, selectedBodyPart, sets, workouts]
  );

  const copySinglePreviousField = useCallback(
    (idx: number, field: 'weight' | 'reps') => {
      const prevSession = getPreviousSessionSets(workouts, exerciseName.trim());
      if (!prevSession || !prevSession.sets[idx]) return;
      const nextSets = sets.map((row, rowIdx) => {
        if (rowIdx !== idx) return row;
        return {
          ...row,
          [field]: String(prevSession.sets[idx][field]),
          isAutoPrefilled: false,
        };
      });
      setSets(nextSets);
      setPrefilledForExercise('');
      setRealtimeError('');
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
    },
    [exerciseName, memo, persistDraftState, selectedBodyPart, sets, workouts]
  );

  const inheritPrevRow = useCallback(
    (idx: number) => {
      const nextSets = inheritFromPreviousSet(sets, idx, { onlyIfEmpty: false }).map((row, rowIdx) =>
        rowIdx === idx ? { ...row, isAutoPrefilled: false } : row
      );
      setSets(nextSets);
      setPrefilledForExercise('');
      setRealtimeError('');
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
    },
    [exerciseName, memo, persistDraftState, selectedBodyPart, sets]
  );

  const updateSetField = useCallback(
    (idx: number, field: 'weight' | 'reps', value: string) => {
      const nextSets = sets.map((row, rowIdx) =>
        rowIdx === idx ? { ...row, [field]: value, isAutoPrefilled: false } : row
      );
      setSets(nextSets);
      setPrefilledForExercise('');
      setRealtimeError('');
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
    },
    [exerciseName, memo, persistDraftState, selectedBodyPart, sets]
  );

  const stepSetField = useCallback(
    (idx: number, field: 'weight' | 'reps', delta: number) => {
      const row = sets[idx];
      if (!row) return;
      const nextVal = stepSetFieldValue(row[field], field, delta);
      updateSetField(idx, field, nextVal);
    },
    [sets, updateSetField]
  );

  const setZeroWeight = useCallback(
    (idx: number) => {
      updateSetField(idx, 'weight', '0.0');
    },
    [updateSetField]
  );

  const applySliderWeight = useCallback(
    (idx: number, sliderRawValue: string) => {
      const formatted = formatSliderWeight(sliderRawValue);
      updateSetField(idx, 'weight', formatted);
    },
    [updateSetField]
  );

  const toggleSetCompleted = useCallback(
    (idx: number) => {
      const row = sets[idx];
      if (!row) return;

      if (row.completed) {
        const nextSets = sets.map((r, rowIdx) => (rowIdx === idx ? { ...r, completed: false } : r));
        setSets(nextSets);
        setRealtimeError('');
        persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
        return;
      }

      const check = validateRealtimeSet({ weightRaw: row.weight, repsRaw: row.reps });
      if (!check.valid) {
        setRealtimeError(check.error);
        const selector =
          check.field === 'reps'
            ? `[data-rt-field="reps"][data-set-idx="${idx}"]`
            : `[data-rt-field="weight"][data-set-idx="${idx}"]`;
        const targetEl = document.querySelector(selector);
        if (targetEl instanceof HTMLElement) {
          targetEl.focus();
        }
        return;
      }

      let nextSets = sets.map((r, rowIdx) =>
        rowIdx === idx
          ? {
              ...r,
              weight: String(check.weight),
              reps: String(check.reps),
              completed: true,
              isAutoPrefilled: false,
            }
          : { ...r }
      );
      if (idx + 1 < nextSets.length && !nextSets[idx + 1].completed) {
        nextSets = inheritFromPreviousSet(nextSets, idx + 1, { onlyIfEmpty: true });
      }

      setSets(nextSets);
      setPrefilledForExercise('');
      if (activeWeightIdx === idx) {
        setActiveWeightIdx(null);
      }
      setRealtimeError('');
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);

      if (timerAutoStart && !editingId) {
        onTimerAutoStart();
      }
    },
    [
      activeWeightIdx,
      editingId,
      exerciseName,
      memo,
      onTimerAutoStart,
      persistDraftState,
      selectedBodyPart,
      sets,
      timerAutoStart,
    ]
  );

  const addSetRow = useCallback(() => {
    if (sets.length >= REALTIME_CONFIG.maxSets) {
      showToast(`1種目あたり最大${REALTIME_CONFIG.maxSets}セットまで追加できます`, false);
      return;
    }
    const prevSession = getPreviousSessionSets(workouts, exerciseName.trim());
    const nextRow = getNextSetInitialValues(sets, prevSession);
    const nextSets = [...sets, nextRow];
    setSets(nextSets);
    setPrefilledForExercise('');
    persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
  }, [exerciseName, memo, persistDraftState, selectedBodyPart, sets, showToast, workouts]);

  const removeSetRow = useCallback(
    async (idx: number) => {
      if (sets.length <= 1 || idx < 0 || idx >= sets.length) return;
      const targetRow = sets[idx];
      if (targetRow.completed) {
        const ok = await confirmAction({
          title: '完了済みセットを削除',
          message: `${idx + 1}セット目は完了済みです。削除しますか？`,
          confirmLabel: '削除する',
          isDanger: true,
        });
        if (!ok) return;
      }

      const snapshot: RealtimeSetRow = { ...targetRow };
      const nextSets = sets.filter((_, rowIdx) => rowIdx !== idx);
      setSets(nextSets);
      setPrefilledForExercise('');
      setActiveWeightIdx(null);
      setRealtimeError('');
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);

      showToast(`${idx + 1}セット目を削除しました`, false, {
        actionLabel: '元に戻す',
        durationMs: 5500,
        onAction: () => {
          setSets((current) => {
            if (current.length >= REALTIME_CONFIG.maxSets) return current;
            const insertAt = Math.min(idx, current.length);
            const restored = [...current];
            restored.splice(insertAt, 0, snapshot);
            persistDraftState(selectedBodyPart, exerciseName, memo, restored);
            return restored;
          });
          setPrefilledForExercise('');
        },
      });
    },
    [confirmAction, exerciseName, memo, persistDraftState, selectedBodyPart, sets, showToast]
  );

  const resetFormToCreateMode = useCallback(
    (preserveInputs = false) => {
      setEditingId(null);
      setRealtimeError('');
      setActiveWeightIdx(null);

      if (!preserveInputs) {
        setMemo('');
        setSelectedBodyPart('chest');
        const nextSets = createDefaultRealtimeSets();
        setSets(nextSets);
        setPrefilledForExercise('');
        const nextPrefill = computeNextSetsForExercise(exerciseName, nextSets, '', null);
        setSets(nextPrefill.sets);
        setPrefilledForExercise(nextPrefill.prefilledForExercise);
      }
    },
    [computeNextSetsForExercise, exerciseName]
  );

  const startEditWorkout = useCallback(
    (id: string) => {
      const target = workouts.find((w) => w.id === id);
      if (!target) return;

      setEditingId(target.id);
      setSelectedDate(target.date);
      setSelectedBodyPart(BODY_PART_MAP[target.bodyPart] ? target.bodyPart : 'chest');
      setExerciseName(target.exerciseName);
      setMemo(target.memo || '');

      const count = Math.max(1, Math.min(REALTIME_CONFIG.maxSets, Math.round(Number(target.sets) || 1)));
      const editSets: RealtimeSetRow[] = Array.from({ length: count }, () => ({
        weight: String(target.weight),
        reps: String(target.reps),
        completed: true,
      }));
      setSets(editSets);
      setPrefilledForExercise('');
      setActiveWeightIdx(null);
      setRealtimeError('');

      onEditStarted();
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [onEditStarted, workouts]
  );

  const handleFinishWorkout = useCallback(() => {
    setRealtimeError('');
    const result = buildWorkoutsFromRealtimeSets({
      date: selectedDate,
      bodyPart: selectedBodyPart,
      exerciseName,
      sets,
      memo,
    });

    if (!result.valid) {
      setRealtimeError(result.error);
      if (!exerciseName.trim() && inputExerciseRef.current) {
        inputExerciseRef.current.focus();
      }
      return;
    }

    const firstRec = result.records[0];

    if (editingId) {
      let currentWorkouts = onUpdateWorkout(editingId, firstRec).workouts;
      if (result.records.length > 1) {
        currentWorkouts = onAddBatch(result.records.slice(1)).workouts;
      }
      onExerciseSaved(firstRec.exerciseName);
      const saveError = getLastStorageError();
      if (!saveError) {
        setEditingId(null);
        setActiveWeightIdx(null);
        setRealtimeError('');
        setMemo('');
        setSelectedBodyPart('chest');
        const nextSets = createDefaultRealtimeSets();
        setSets(nextSets);
        setPrefilledForExercise('');
        onWorkoutCompleted();
        showToast(`${firstRec.exerciseName} の記録を更新しました`, false);
      }
      void currentWorkouts;
      return;
    }

    const prCheck = evaluateSessionPR(workouts, result.records);
    onAddBatch(result.records);
    onExerciseSaved(firstRec.exerciseName);

    const saveError = getLastStorageError();
    if (!saveError) {
      clearRealtimeDraft();
      setMemo('');
      setActiveWeightIdx(null);
      const freshSets = createDefaultRealtimeSets();
      const prevSession = getPreviousSessionSets([...workouts], exerciseName.trim());
      if (prevSession) {
        setSets(
          buildInitialRealtimeSets(prevSession, REALTIME_CONFIG.defaultSetCount).map((row) => ({
            ...row,
            isAutoPrefilled: true,
          }))
        );
        setPrefilledForExercise(normalizeExerciseName(exerciseName));
      } else {
        setSets(freshSets);
        setPrefilledForExercise('');
      }
      onWorkoutCompleted();

      if (prCheck.isOneRMPR || prCheck.isVolumePR) {
        const msg = prCheck.isOneRMPR
          ? `自己ベスト更新！ ${firstRec.exerciseName} (${result.totalSets}セット · 推定1RM ${formatNumber(prCheck.oneRM)}kg +${formatNumber(prCheck.oneRMDelta)}kg)`
          : `自己ベスト更新！ ${firstRec.exerciseName} (${result.totalSets}セット · 総ボリューム ${formatNumber(prCheck.volume)}kg +${formatNumber(prCheck.volumeDelta)}kg)`;
        showToast(msg, true);
      } else {
        showToast(
          `完了・保存しました：${firstRec.exerciseName} (${result.totalSets}セット · 合計${formatNumber(result.totalVolume)}kg)`,
          false
        );
      }
    }
  }, [
    editingId,
    exerciseName,
    memo,
    onAddBatch,
    onExerciseSaved,
    onUpdateWorkout,
    onWorkoutCompleted,
    selectedBodyPart,
    selectedDate,
    sets,
    showToast,
    workouts,
  ]);

  const prevSession = useMemo(() => {
    const trimmed = exerciseName.trim();
    return trimmed ? getPreviousSessionSets(workouts, trimmed) : null;
  }, [exerciseName, workouts]);

  const progressStats = useMemo(() => {
    let completedCount = 0;
    let completedVolume = 0;
    let bestOneRM = 0;
    for (const row of sets) {
      if (!row.completed) continue;
      completedCount += 1;
      const w = Number(row.weight);
      const r = Number(row.reps);
      if (Number.isFinite(w) && Number.isFinite(r) && r > 0 && w >= 0) {
        completedVolume = Math.round((completedVolume + calculateVolume(w, r, 1)) * 10) / 10;
        const rm = calculateOneRM(w, r);
        if (rm > bestOneRM) bestOneRM = rm;
      }
    }
    return {
      completedCount,
      totalCount: sets.length,
      completedVolume,
      bestOneRM,
    };
  }, [sets]);

  return {
    selectedDate,
    setSelectedDate,
    selectedBodyPart,
    setSelectedBodyPart,
    exerciseName,
    setExerciseName,
    memo,
    sets,
    activeWeightIdx,
    setActiveWeightIdx,
    editingId,
    realtimeError,
    setRealtimeError,
    prevSession,
    progressStats,
    inputExerciseRef,
    selectBodyPart,
    updateExerciseName,
    selectPresetExercise,
    updateMemo,
    copyAllPreviousField,
    copySinglePreviousField,
    inheritPrevRow,
    updateSetField,
    stepSetField,
    setZeroWeight,
    applySliderWeight,
    toggleSetCompleted,
    addSetRow,
    removeSetRow,
    resetFormToCreateMode,
    startEditWorkout,
    handleFinishWorkout,
  };
}
