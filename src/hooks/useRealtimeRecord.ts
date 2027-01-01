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
  formatRealtimeSetValidationError,
  formatSliderWeight,
  getManualUnfinishedSetIndices,
  getNextSetInitialValues,
  getPreviousSessionSets,
  inheritFromPreviousSet,
  hasUnsavedWorkoutInput,
  stepSetFieldValue,
  validateRealtimeSet,
} from '@/lib/calculations';
import { formForEdit, hasEditChanges, loadEditDraft, saveEditDraft } from '@/lib/editDraft';
import { recordChanged } from '@/lib/history';
import { formatNumber } from '@/lib/chartHelpers';
import { BODY_PART_MAP, REALTIME_CONFIG } from '@/lib/constants';
import { clearRealtimeDraft, loadRealtimeDraft, saveRealtimeDraft } from '@/lib/storage';
import type {
  BodyPartId,
  ConfirmModalOptions,
  RealtimeFieldError,
  RealtimeSetRow,
  ToastOptions,
  ToastVariant,
  Workout,
  WorkoutInput,
  WorkoutSaveResult,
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

function initialSetsForExercise(workouts: ReadonlyArray<Workout>, name: string, date: string) {
  const previous = getPreviousSessionSets(workouts, name, date);
  if (!previous) return createDefaultRealtimeSets();
  return buildInitialRealtimeSets(previous, REALTIME_CONFIG.defaultSetCount).map((row) => ({
    ...row,
    isAutoPrefilled: true,
  }));
}

interface PreEditSnapshot {
  date: string;
  bodyPart: BodyPartId;
  exerciseName: string;
  memo: string;
  sets: RealtimeSetRow[];
  inWorkout: boolean;
}

export interface UseRealtimeRecordParams {
  workouts: ReadonlyArray<Workout>;
  hydrated: boolean;
  timerAutoStart: boolean;
  showToast: (message: string, variant?: boolean | ToastVariant, options?: ToastOptions) => void;
  confirmAction: (options: ConfirmModalOptions) => Promise<boolean>;
  onTimerAutoStart: () => void;
  onWorkoutCompleted: () => void;
  onAddBatch: (inputs: ReadonlyArray<WorkoutInput>) => Promise<WorkoutSaveResult>;
  onUpdateWorkout: (original: Workout, inputs: ReadonlyArray<WorkoutInput>) => Promise<WorkoutSaveResult>;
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
  const [inWorkout, setInWorkout] = useState(false);
  // Keep the search separate from the active workout until a replacement is selected.
  const [exerciseChange, setExerciseChange] = useState<{ name: string; bodyPart: BodyPartId } | null>(null);
  const sessionRef = useRef(0);
  const [original, setOriginal] = useState<Workout | null>(null);
  const editingId = original?.id ?? null;
  const [draftWarning, setDraftWarning] = useState(false);
  const edit = useMemo(() => original && ({
    original, form: { date: selectedDate, bodyPart: selectedBodyPart, exerciseName, memo, sets },
  }), [original, selectedDate, selectedBodyPart, exerciseName, memo, sets]);
  const dirty = edit !== null && hasEditChanges(edit);
  const latest = original && workouts.find(w => w.id === original.id);
  const conflict = original && recordChanged(original, latest ?? undefined)
    ? latest
      ? `別のタブで変更されました。最新の記録：${latest.date} ${latest.exerciseName} ${latest.weight}kg × ${latest.reps}回 × ${latest.sets}セット ${latest.memo}`
      : '別のタブで削除されました。入力内容を控えてから編集を終了してください。'
    : '';

  useEffect(() => {
    if (edit) setDraftWarning(!saveEditDraft(dirty ? edit : null));
  }, [edit, dirty]);

  const confirmDiscard = useCallback(async () => !dirty || confirmAction({
    title: '編集中の変更を破棄しますか？',
    message: `${original?.exerciseName}の未保存の変更が失われます。`,
    confirmLabel: '変更を破棄',
    cancelLabel: '編集に戻る',
    isDanger: true,
  }), [dirty, confirmAction, original]);
  const [realtimeError, setRealtimeError] = useState('');
  const [fieldError, setFieldError] = useState<RealtimeFieldError | null>(null);

  const inputExerciseRef = useRef<HTMLInputElement | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const preEditSnapshotRef = useRef<PreEditSnapshot | null>(null);
  const isFinishingRef = useRef(false);

  const clearRealtimeErrors = useCallback(() => {
    setRealtimeError('');
    setFieldError(null);
  }, []);

  const focusRealtimeTarget = useCallback((selector: string, explicitEl?: HTMLElement | null) => {
    if (typeof document === 'undefined') return;
    const targetEl = explicitEl ?? document.querySelector(selector);
    if (!(targetEl instanceof HTMLElement)) return;
    if (typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    targetEl.focus({ preventScroll: true });
  }, []);

  const updateSelectedDate = useCallback(
    (nextDate: string) => {
      setSelectedDate(nextDate);
      clearRealtimeErrors();
    },
    [clearRealtimeErrors]
  );

  useEffect(() => {
    setSelectedDate((current) => current || formatLocalDate(new Date()));
  }, []);

  useEffect(() => {
    if (!hydrated || draftReady) return;
    setDraftReady(true);
    const savedEdit = loadEditDraft();
    if (savedEdit) {
      const { original, form } = savedEdit;
      setOriginal(original);
      setSelectedDate(form.date);
      setSelectedBodyPart(form.bodyPart);
      setExerciseName(form.exerciseName);
      setMemo(form.memo);
      setSets(form.sets);
      return;
    }
    const savedDraft = loadRealtimeDraft();
    if (!savedDraft) return;

    if (savedDraft.date) {
      setSelectedDate(savedDraft.date);
    }
    setSelectedBodyPart(savedDraft.bodyPart);
    setExerciseName(savedDraft.exerciseName);
    setMemo(savedDraft.memo);
    if (savedDraft.exerciseName.trim()) {
      setInWorkout(true);
      const initial = initialSetsForExercise(workouts, savedDraft.exerciseName, savedDraft.date || formatLocalDate(new Date()));
      // Older drafts may contain automatic values from a later training day.
      setSets(isSetsUntouched(savedDraft.sets) ? initial : savedDraft.sets.map((row, index) =>
        row.isAutoPrefilled && !row.completed && initial[index] ? initial[index] : row
      ));
    } else {
      // Older drafts could contain sets entered before an exercise was named.
      setSets(savedDraft.sets);
    }
  }, [draftReady, hydrated, workouts]);

  const persistDraftState = useCallback(
    (
      nextBodyPart: BodyPartId,
      nextExerciseName: string,
      nextMemo: string,
      nextSets: ReadonlyArray<RealtimeSetRow>,
      currentEditingId: string | null = editingId,
      nextDate: string = selectedDate
    ) => {
      if (currentEditingId) return;
      saveRealtimeDraft({
        date: nextDate,
        bodyPart: nextBodyPart,
        exerciseName: nextExerciseName.trim(),
        memo: nextMemo,
        sets: [...nextSets],
      });
    },
    [editingId, selectedDate]
  );

  const beginExerciseChange = useCallback(() => {
    if (!inWorkout) return;
    setActiveWeightIdx(null);
    setExerciseChange({ name: '', bodyPart: selectedBodyPart });
  }, [inWorkout, selectedBodyPart]);

  const selectBodyPart = useCallback((partId: BodyPartId) => {
    if (exerciseChange) {
      setExerciseChange({ ...exerciseChange, bodyPart: partId });
      return;
    }
    if (!inWorkout) setSelectedBodyPart(partId);
  }, [exerciseChange, inWorkout]);

  const updateExerciseName = useCallback((rawName: string) => {
    if (exerciseChange) {
      setExerciseChange({ ...exerciseChange, name: rawName });
      return;
    }
    if (inWorkout) return;
    setExerciseName(rawName);
    clearRealtimeErrors();
  }, [clearRealtimeErrors, exerciseChange, inWorkout]);

  const selectPresetExercise = useCallback(
    (name: string, bodyPartOverride?: BodyPartId) => {
      const trimmed = name.trim();
      if (!trimmed || (inWorkout && !exerciseChange)) return;
      if (!selectedDate && !editingId) {
        setRealtimeError('日付を選択してください。');
        return;
      }
      const nextPart = bodyPartOverride && BODY_PART_MAP[bodyPartOverride]
        ? bodyPartOverride
        : exerciseChange?.bodyPart ?? selectedBodyPart;
      setSelectedBodyPart(nextPart);
      setExerciseName(trimmed);
      clearRealtimeErrors();
      if (editingId) return;

      sessionRef.current += 1;
      if (exerciseChange) {
        setExerciseChange(null);
        persistDraftState(nextPart, trimmed, memo, sets);
        return;
      }
      const nextSets = isSetsUntouched(sets) ? initialSetsForExercise(workouts, trimmed, selectedDate) : sets;
      setSets(nextSets);
      setInWorkout(true);
      persistDraftState(nextPart, trimmed, memo, nextSets);
    },
    [clearRealtimeErrors, editingId, exerciseChange, inWorkout, memo, persistDraftState, selectedBodyPart, selectedDate, sets, workouts]
  );

  const endWorkout = useCallback(() => {
    preEditSnapshotRef.current = null;
    sessionRef.current += 1;
    clearRealtimeDraft();
    setInWorkout(false);
    setExerciseChange(null);
    setExerciseName('');
    setMemo('');
    setSets(createDefaultRealtimeSets());
    setActiveWeightIdx(null);
    clearRealtimeErrors();
    onWorkoutCompleted();
  }, [clearRealtimeErrors, onWorkoutCompleted]);

  const leaveWorkout = useCallback(async () => {
    if (!inWorkout) return;
    if (exerciseChange) {
      setExerciseChange(null);
      return;
    }
    if (hasUnsavedWorkoutInput(sets, memo)) {
      const completed = sets.filter((row) => row.completed).length;
      const ok = await confirmAction({
        title: '種目選択に戻りますか？',
        message: `${exerciseName}（完了 ${completed}セット）の未保存の入力内容を破棄します。`,
        cancelLabel: 'トレーニングに戻る',
        confirmLabel: '破棄して戻る',
        isDanger: true,
      });
      if (!ok) return;
    }
    endWorkout();
  }, [confirmAction, endWorkout, exerciseChange, exerciseName, inWorkout, memo, sets]);

  const updateMemo = useCallback(
    (nextMemo: string) => {
      setMemo(nextMemo);
      persistDraftState(selectedBodyPart, exerciseName, nextMemo, sets);
    },
    [exerciseName, persistDraftState, selectedBodyPart, sets]
  );

  const prevSession = useMemo(
    () => getPreviousSessionSets(workouts, exerciseName, selectedDate, editingId),
    [workouts, exerciseName, selectedDate, editingId]
  );

  const copyAllPreviousField = useCallback(
    (field: 'weight' | 'reps') => {
      if (!prevSession || prevSession.sets.every((_, idx) => sets[idx]?.completed)) return;
      const nextSets = applyPreviousSessionField(sets, prevSession, field);
      setSets(nextSets);
      clearRealtimeErrors();
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
    },
    [clearRealtimeErrors, exerciseName, memo, persistDraftState, prevSession, selectedBodyPart, sets]
  );

  const copySinglePreviousField = useCallback(
    (idx: number, field: 'weight' | 'reps') => {
      if (sets[idx]?.completed) return;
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
      clearRealtimeErrors();
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
    },
    [clearRealtimeErrors, exerciseName, memo, persistDraftState, prevSession, selectedBodyPart, sets]
  );

  const inheritPrevRow = useCallback(
    (idx: number) => {
      if (sets[idx]?.completed) return;
      const nextSets = inheritFromPreviousSet(sets, idx, { onlyIfEmpty: false }).map((row, rowIdx) =>
        rowIdx === idx ? { ...row, isAutoPrefilled: false } : row
      );
      setSets(nextSets);
      clearRealtimeErrors();
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
    },
    [clearRealtimeErrors, exerciseName, memo, persistDraftState, selectedBodyPart, sets]
  );

  const updateSetField = useCallback(
    (idx: number, field: 'weight' | 'reps', value: string) => {
      const nextSets = sets.map((row, rowIdx) =>
        rowIdx === idx ? { ...row, [field]: value, isAutoPrefilled: false } : row
      );
      setSets(nextSets);
      clearRealtimeErrors();
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
    },
    [clearRealtimeErrors, exerciseName, memo, persistDraftState, selectedBodyPart, sets]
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
        clearRealtimeErrors();
        persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
        return;
      }

      const check = validateRealtimeSet({ weightRaw: row.weight, repsRaw: row.reps });
      if (!check.valid) {
        setRealtimeError(formatRealtimeSetValidationError(idx, check));
        setFieldError({ setIndex: idx, field: check.field });
        const selector =
          check.field === 'reps'
            ? `[data-rt-field="reps"][data-set-idx="${idx}"]`
            : `[data-rt-field="weight"][data-set-idx="${idx}"]`;
        focusRealtimeTarget(selector);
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
        nextSets = inheritFromPreviousSet(nextSets, idx + 1, {
          onlyIfEmpty: true,
          markAutoPrefilled: true,
        });
      }

      setSets(nextSets);
      if (activeWeightIdx === idx) {
        setActiveWeightIdx(null);
      }
      clearRealtimeErrors();
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);

      if (timerAutoStart && !editingId) {
        onTimerAutoStart();
      }
    },
    [
      activeWeightIdx,
      clearRealtimeErrors,
      editingId,
      exerciseName,
      focusRealtimeTarget,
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
    const nextIdx = sets.length;
    const nextRow = getNextSetInitialValues(sets, prevSession);
    const nextSets = [...sets, { ...nextRow, isAutoPrefilled: true }];
    setSets(nextSets);
    persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);
    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        const addedRow = document.querySelector(`.rt-set-row[data-set-idx="${nextIdx}"]`);
        if (addedRow instanceof HTMLElement && typeof addedRow.scrollIntoView === 'function') {
          addedRow.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    }
  }, [exerciseName, memo, persistDraftState, prevSession, selectedBodyPart, sets, showToast]);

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

      // An undo toast can outlive the exercise it belongs to.
      const session = sessionRef.current;
      const snapshot: RealtimeSetRow = { ...targetRow };
      const nextSets = sets.filter((_, rowIdx) => rowIdx !== idx);
      setSets(nextSets);
      setActiveWeightIdx(null);
      clearRealtimeErrors();
      persistDraftState(selectedBodyPart, exerciseName, memo, nextSets);

      if (typeof window !== 'undefined') {
        const nextFocusIdx = Math.min(idx, nextSets.length - 1);
        const wasFocusedOnRemove =
          document.activeElement instanceof HTMLElement &&
          document.activeElement.hasAttribute('data-remove-set-idx');
        requestAnimationFrame(() => {
          const targetRow = document.querySelector(`.rt-set-row[data-set-idx="${nextFocusIdx}"]`);
          if (targetRow instanceof HTMLElement && typeof targetRow.scrollIntoView === 'function') {
            targetRow.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
          if (wasFocusedOnRemove) {
            const nextBtn = document.querySelector(`[data-remove-set-idx="${nextFocusIdx}"]`);
            if (nextBtn instanceof HTMLElement && !nextBtn.hidden) {
              nextBtn.focus({ preventScroll: true });
            }
          }
        });
      }

      showToast(`${idx + 1}セット目を削除しました`, false, {
        actionLabel: '元に戻す',
        durationMs: 5500,
        onAction: () => {
          if (sessionRef.current !== session) return;
          setSets((current) => {
            if (current.length >= REALTIME_CONFIG.maxSets) return current;
            const insertAt = Math.min(idx, current.length);
            const restored = [...current];
            restored.splice(insertAt, 0, snapshot);
            persistDraftState(selectedBodyPart, exerciseName, memo, restored);
            return restored;
          });
        },
      });
    },
    [clearRealtimeErrors, confirmAction, exerciseName, memo, persistDraftState, selectedBodyPart, sets, showToast]
  );

  const resetFormToCreateMode = useCallback((nextDate?: string, nextBodyPart?: BodyPartId) => {
    preEditSnapshotRef.current = null;
    sessionRef.current += 1;
    setInWorkout(false);
    setExerciseChange(null);
    setOriginal(null);
    saveEditDraft(null);
    setDraftWarning(false);
    if (nextDate !== undefined) {
      setSelectedDate(nextDate);
    }
    clearRealtimeErrors();
    setActiveWeightIdx(null);
    setMemo('');
    setExerciseName('');
    setSelectedBodyPart(nextBodyPart && BODY_PART_MAP[nextBodyPart] ? nextBodyPart : 'chest');
    setSets(createDefaultRealtimeSets());
  }, [clearRealtimeErrors]);

  const exitEditMode = useCallback(() => {
    const snapshot = preEditSnapshotRef.current;
    preEditSnapshotRef.current = null;
    sessionRef.current += 1;
    setOriginal(null);
    saveEditDraft(null);
    setDraftWarning(false);
    setExerciseChange(null);
    clearRealtimeErrors();
    setActiveWeightIdx(null);

    if (snapshot) {
      setSelectedDate(snapshot.date || formatLocalDate(new Date()));
      setSelectedBodyPart(BODY_PART_MAP[snapshot.bodyPart] ? snapshot.bodyPart : 'chest');
      setExerciseName(snapshot.exerciseName);
      setMemo(snapshot.memo);
      setSets(snapshot.sets.length > 0 ? snapshot.sets.map((row) => ({ ...row })) : createDefaultRealtimeSets());
      setInWorkout(snapshot.inWorkout);
      return snapshot.inWorkout;
    }

    setSelectedDate(formatLocalDate(new Date()));
    setSelectedBodyPart('chest');
    setExerciseName('');
    setMemo('');
    setSets(createDefaultRealtimeSets());
    setInWorkout(false);
    return false;
  }, [clearRealtimeErrors]);

  const startEditWorkout = useCallback(
    (id: string) => {
      const target = workouts.find((w) => w.id === id);
      if (!target) return;

      if (!editingId) {
        preEditSnapshotRef.current = {
          date: selectedDate,
          bodyPart: selectedBodyPart,
          exerciseName,
          memo,
          sets: sets.map((row) => ({ ...row })),
          inWorkout,
        };
      }

      sessionRef.current += 1;
      setInWorkout(false);
      setExerciseChange(null);
      saveEditDraft(null);
      setOriginal(target);
      setSelectedDate(target.date);
      setSelectedBodyPart(target.bodyPart);
      setExerciseName(target.exerciseName);
      setMemo(target.memo);
      setSets(formForEdit(target).sets);
      setActiveWeightIdx(null);
      clearRealtimeErrors();

      onEditStarted();
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [clearRealtimeErrors, editingId, exerciseName, inWorkout, memo, onEditStarted, selectedBodyPart, selectedDate, sets, workouts]
  );

  const handleFinishWorkout = useCallback(async () => {
    if (isFinishingRef.current) return;
    clearRealtimeErrors();
    const result = buildWorkoutsFromRealtimeSets({
      date: selectedDate,
      bodyPart: selectedBodyPart,
      exerciseName,
      sets,
      memo,
    });

    if (!result.valid) {
      setRealtimeError(result.error);
      if (
        (result.field === 'weight' || result.field === 'reps' || result.field === 'completed') &&
        typeof result.setIndex === 'number'
      ) {
        setFieldError({ setIndex: result.setIndex, field: result.field });
        const selector =
          result.field === 'completed'
            ? `[data-toggle-set-idx="${result.setIndex}"]`
            : `[data-rt-field="${result.field}"][data-set-idx="${result.setIndex}"]`;
        focusRealtimeTarget(selector);
      } else if (result.field === 'date') {
        focusRealtimeTarget('#inputDate');
      } else if (result.field === 'exerciseName') {
        focusRealtimeTarget('#inputExercise', inputExerciseRef.current);
      }
      return;
    }

    const manualUnfinishedIndices = getManualUnfinishedSetIndices(sets);
    if (manualUnfinishedIndices.length > 0) {
      const labels = manualUnfinishedIndices.map((idx) => `${idx + 1}セット目`).join('・');
      isFinishingRef.current = true;
      let ok = false;
      try {
        ok = await confirmAction({
          title: '未完了のセットがあります',
          message: `手入力された未完了セット（${labels}）は保存されません。\n完了済みの ${result.totalSets}セットのみ保存しますか？`,
          cancelLabel: '入力に戻る',
          confirmLabel: `完了した${result.totalSets}セットだけ${editingId ? '更新' : '保存'}`,
          isDanger: true,
        });
      } finally {
        isFinishingRef.current = false;
      }
      if (!ok) return;
    }

    const firstRec = result.records[0];

    isFinishingRef.current = true;
    let save: WorkoutSaveResult;
    try {
      save = await (original ? onUpdateWorkout(original, result.records) : onAddBatch(result.records));
    } finally {
      isFinishingRef.current = false;
    }
    if (save.status === 'failed') {
      setRealtimeError(`${save.message} 入力内容はこの画面に残っています。`);
      return;
    }

    onExerciseSaved(firstRec.exerciseName);
    if (editingId) {
      const restoredInWorkout = exitEditMode();
      if (!restoredInWorkout) {
        onWorkoutCompleted();
      }
      if (save.status === 'saved') showToast(`${firstRec.exerciseName} の記録を更新しました`, false);
      return;
    }

    const prCheck = evaluateSessionPR(workouts, result.records);
    endWorkout();

    if (save.status === 'partial') return;
    if (prCheck.isOneRMPR || prCheck.isVolumePR) {
      const msg = prCheck.isOneRMPR
        ? `自己ベスト更新！ ${firstRec.exerciseName} (${result.totalSets}セット · 推定1RM ${formatNumber(prCheck.oneRM)}kg +${formatNumber(prCheck.oneRMDelta)}kg)`
        : `自己ベスト更新！ ${firstRec.exerciseName} (${result.totalSets}セット · 総ボリューム ${formatNumber(prCheck.volume)}kg +${formatNumber(prCheck.volumeDelta)}kg)`;
      showToast(msg, true);
    } else {
      const detail =
        result.totalVolume === 0
          ? `${result.totalSets}セット · 自重`
          : `${result.totalSets}セット · 合計${formatNumber(result.totalVolume)}kg`;
      showToast(`完了・保存しました：${firstRec.exerciseName} (${detail})`, false);
    }
  }, [
    clearRealtimeErrors,
    confirmAction,
    editingId,
    endWorkout,
    exitEditMode,
    exerciseName,
    focusRealtimeTarget,
    memo,
    onAddBatch,
    onExerciseSaved,
    onUpdateWorkout,
    original,
    onWorkoutCompleted,
    selectedBodyPart,
    selectedDate,
    sets,
    showToast,
    workouts,
  ]);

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
    draftReady,
    inWorkout,
    exerciseChange,
    beginExerciseChange,
    leaveWorkout,
    selectedDate,
    setSelectedDate: updateSelectedDate,
    selectedBodyPart,
    setSelectedBodyPart,
    exerciseName,
    memo,
    sets,
    activeWeightIdx,
    setActiveWeightIdx,
    fieldError,
    editingId,
    confirmDiscard,
    conflicted: Boolean(conflict),
    realtimeError: conflict || realtimeError || (draftWarning ? '編集中の下書きを保存できません。再読み込みせずに更新してください。' : ''),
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
    exitEditMode,
    startEditWorkout,
    handleFinishWorkout,
  };
}
