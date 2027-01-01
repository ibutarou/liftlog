import { REALTIME_CONFIG, BODY_PART_MAP } from '@/lib/constants';
import { sanitizeWorkout } from '@/lib/storage';
import type { RealtimeDraft, Workout } from '@/types/workout';

const key = 'liftlog_strength_edit_v1';
export type EditForm = RealtimeDraft & { date: string };
export type EditDraft = { original: Workout; form: EditForm };

export function formForEdit(record: Workout): EditForm {
  const { date, bodyPart, exerciseName, memo, weight, reps, sets } = record;
  return {
    date, bodyPart, exerciseName, memo,
    sets: Array.from({ length: Math.min(REALTIME_CONFIG.maxSets, sets) }, () => ({
      weight: String(weight), reps: String(reps), completed: true,
    })),
  };
}

export function hasEditChanges({ original, form }: EditDraft): boolean {
  const initial = formForEdit(original);
  return initial.date !== form.date || initial.bodyPart !== form.bodyPart ||
    initial.exerciseName !== form.exerciseName || initial.memo !== form.memo ||
    initial.sets.length !== form.sets.length || form.sets.some((row, index) =>
      row.weight !== initial.sets[index].weight || row.reps !== initial.sets[index].reps || !row.completed);
}

export function loadEditDraft(): EditDraft | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const { original, form } = JSON.parse(raw);
    const record = sanitizeWorkout(original);
    if (!record || record.kind === 'cardio' || !original.id || !form ||
        !['date', 'memo', 'exerciseName'].every(k => typeof form[k] === 'string') ||
        !Object.hasOwn(BODY_PART_MAP, form.bodyPart) ||
        !Array.isArray(form.sets) || !form.sets.length || form.sets.length > REALTIME_CONFIG.maxSets ||
        !form.sets.every((row: unknown) => row && typeof row === 'object' &&
          'weight' in row && typeof row.weight === 'string' && 'reps' in row && typeof row.reps === 'string' &&
          'completed' in row && typeof row.completed === 'boolean')) return null;
    return { original: record, form };
  } catch {
    return null;
  }
}

export function saveEditDraft(draft: EditDraft | null): boolean {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
