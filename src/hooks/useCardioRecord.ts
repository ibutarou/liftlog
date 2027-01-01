'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatCardioDistance,
  formatCardioSummary,
  validateCardioDraft,
  type CardioDraft,
  type CardioField,
} from '@/lib/cardio';
import { normalizeExerciseName, sortWorkoutsNewestFirst } from '@/lib/calculations';
import { recordChanged } from '@/lib/history';
import { loadCardioDraft, saveCardioDraft } from '@/lib/storage';
import type {
  CardioWorkout,
  CardioWorkoutInput,
  ConfirmModalOptions,
  WorkoutRecord,
  WorkoutSaveResult,
} from '@/types/workout';

function draftForRecord(workout: CardioWorkout): CardioDraft {
  return {
    original: workout,
    editingId: workout.id,
    date: workout.date,
    exerciseName: workout.exerciseName,
    minutes: workout.durationMinutes === undefined ? '' : String(workout.durationMinutes),
    kilometers: workout.distanceMeters === undefined ? '' : formatCardioDistance(workout.distanceMeters),
    memo: workout.memo,
  };
}

interface CardioRecordOptions {
  hydrated: boolean;
  workouts: ReadonlyArray<WorkoutRecord>;
  confirmAction: (options: ConfirmModalOptions) => Promise<boolean>;
  onSave: (input: CardioWorkoutInput, original: CardioWorkout | null) => Promise<WorkoutSaveResult>;
  onSaved: (date: string, exerciseName: string, message: string, status: 'saved' | 'partial') => void;
}

export function useCardioRecord({ hydrated, workouts, confirmAction, onSave, onSaved }: CardioRecordOptions) {
  const [query, setQuery] = useState('');
  const [changing, setChanging] = useState(false);
  const [draft, setDraft] = useState<CardioDraft | null>(null);
  const [error, setError] = useState<{ message: string; field?: CardioField } | null>(null);
  const hydratedRef = useRef(false);
  const initialDraft = useRef<CardioDraft | null>(null);

  useEffect(() => {
    if (!hydrated || hydratedRef.current) return;
    hydratedRef.current = true;
    const saved = loadCardioDraft();
    if (!saved) return;
    if (saved.editingId) {
      const original = saved.original ?? workouts.find((workout) => workout.id === saved.editingId);
      if (original?.kind !== 'cardio') {
        saveCardioDraft(null);
        return;
      }
      saved.original = original;
      initialDraft.current = draftForRecord(original);
    }
    // Older drafts could be saved before an exercise was selected.
    setChanging(!saved.exerciseName.trim());
    setDraft(saved);
  }, [hydrated, workouts]);

  const exerciseName = draft ? draft.exerciseName.trim() : '';
  const date = draft?.date;
  const editingId = draft?.editingId;
  const previous = useMemo(() => {
    if (!date || !exerciseName) return null;
    const key = normalizeExerciseName(exerciseName);
    return sortWorkoutsNewestFirst(
      workouts.filter(
        (w): w is CardioWorkout =>
          w.kind === 'cardio' &&
          w.id !== editingId &&
          w.date <= date &&
          normalizeExerciseName(w.exerciseName) === key
      )
    )[0] ?? null;
  }, [date, editingId, exerciseName, workouts]);

  function update(patch: Partial<CardioDraft>) {
    if (!draft) return;
    const next = { ...draft, ...patch };
    setError(null);
    setDraft(next);
    saveCardioDraft(next);
  }

  function open(next: CardioDraft) {
    initialDraft.current = next;
    setError(null);
    setQuery('');
    setChanging(false);
    setDraft(next);
    saveCardioDraft(next);
  }

  function selectExercise(name: string, selectedDate: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (draft) {
      update({ exerciseName: trimmed, date: draft.date || selectedDate });
      setQuery('');
      setChanging(false);
      return;
    }
    if (!selectedDate) {
      setError({ message: '日付を選択してください。', field: 'date' });
      return;
    }
    open({
      editingId: null,
      date: selectedDate,
      exerciseName: trimmed,
      minutes: '',
      kilometers: '',
      memo: '',
    });
  }

  function copyPrevious() {
    if (!draft || !previous) return;
    update({
      kilometers: previous.distanceMeters === undefined ? '' : formatCardioDistance(previous.distanceMeters),
      minutes: previous.durationMinutes === undefined ? '' : String(previous.durationMinutes),
    });
  }

  function reset() {
    initialDraft.current = null;
    setError(null);
    setQuery('');
    setChanging(false);
    setDraft(null);
    saveCardioDraft(null);
  }

  async function cancel() {
    if (!draft) return;
    if (changing && exerciseName) {
      setChanging(false);
      setQuery('');
      return;
    }
    const initial = initialDraft.current;
    const changed =
      !initial ||
      (Object.keys(draft) as Array<keyof CardioDraft>).some((key) => draft[key] !== initial[key]);
    if (
      changed &&
      !(await confirmAction({
        title: '種目選択に戻りますか？',
        message: '保存していない有酸素運動の入力内容を破棄します。',
        cancelLabel: '入力に戻る',
        confirmLabel: '破棄して戻る',
        isDanger: true,
      }))
    ) {
      return;
    }
    reset();
  }

  function validatedInput() {
    if (!draft) return null;
    const validation = validateCardioDraft(draft);
    if (validation.ok) return validation.input;
    setError({ field: validation.field, message: validation.error });
    const id =
      validation.field === 'date'
        ? 'inputDate'
        : validation.field === 'exerciseName'
        ? 'inputExercise'
        : `cardio-${validation.field}`;
    requestAnimationFrame(() => document.getElementById(id)?.focus());
    return null;
  }

  async function save() {
    if (!draft || changing) return;
    const input = validatedInput();
    if (!input) return;
    const result = await onSave(input, draft.original ?? null);
    if (result.status === 'failed') {
      setError({ message: `${result.message} 入力内容はこの画面に残っています。` });
      return;
    }

    const wasEditing = Boolean(draft.editingId);
    reset();
    const message = `${input.exerciseName}（${formatCardioSummary(input, { includePace: true })}）を${wasEditing ? '更新' : '保存'}しました`;
    onSaved(input.date, input.exerciseName, message, result.status);
  }

  const latest = editingId ? workouts.find(w => w.id === editingId) : undefined;
  const conflicted = Boolean(draft?.original && recordChanged(draft.original, latest));
  const conflictMessage = latest?.kind === 'cardio'
    ? `別のタブで変更されました。最新の記録：${latest.date} ${latest.exerciseName} ${formatCardioSummary(latest)} ${latest.memo}`
    : '別のタブで削除されました。入力内容を控えてから編集を終了してください。';

  return {
    conflicted,
    query,
    setQuery,
    exerciseName,
    previous,
    draft,
    error: conflicted ? { message: conflictMessage, field: undefined } : error,
    clearError: () => setError(null),
    changing,
    beginChange: () => {
      setQuery('');
      setChanging(true);
    },
    selectExercise,
    copyPrevious,
    edit: (workout: CardioWorkout) => open(draftForRecord(workout)),
    update,
    reset,
    cancel,
    save,
  };
}
