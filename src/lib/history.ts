import { STORAGE_KEYS } from '@/lib/constants';
import {
  addWorkoutsBatch, applyImportedWorkouts, clearWorkouts, deleteWorkout,
  readWorkoutHistory, sanitizeWorkout, updateWorkout,
} from '@/lib/storage';
import type {
  ApplyImportedWorkoutsResult, CardioWorkoutInput, WorkoutInput, WorkoutRecord, WorkoutSaveResult,
} from '@/types/workout';

// Every writer (including initial migration and recovery) uses the same origin-wide lock.
// The fallback still re-reads synchronously, but cannot serialize simultaneous writes.
export async function withHistoryLock<T>(operation: () => T): Promise<T> {
  if (!globalThis.navigator?.locks) return operation();
  return navigator.locks.request(STORAGE_KEYS.workouts, async () => operation());
}

type Input = WorkoutInput | CardioWorkoutInput;
type Change =
  | { type: 'add'; inputs: readonly Input[] }
  | { type: 'edit'; original: WorkoutRecord; inputs: readonly Input[] }
  | { type: 'delete'; original: WorkoutRecord }
  | { type: 'clear'; expected: readonly WorkoutRecord[] }
  | { type: 'merge'; incoming: readonly WorkoutRecord[] }
  | { type: 'replace'; incoming: readonly WorkoutRecord[]; expected: readonly WorkoutRecord[] };

export function recordChanged(original: WorkoutRecord, current?: WorkoutRecord) {
  return !current || JSON.stringify(sanitizeWorkout(original)) !== JSON.stringify(sanitizeWorkout(current));
}

export interface ChangeResult {
  workouts: WorkoutRecord[];
  save: WorkoutSaveResult;
  readError?: string;
  imported?: ApplyImportedWorkoutsResult;
}

export function changeHistory(change: Change): Promise<ChangeResult> {
  return withHistoryLock((): ChangeResult => {
    const { workouts, error, isSample } = readWorkoutHistory(false);
    const fail = (message: string): ChangeResult => ({
      workouts, save: { status: 'failed', message }, readError: error ?? undefined,
    });
    if (error) return fail(error);
    if (isSample) return fail('サンプル表示中です。案内を終了してから保存してください。');
    if ('original' in change) {
      const matches = workouts.filter((record) => record.id === change.original.id);
      if (matches.length !== 1 || recordChanged(change.original, matches[0])) {
        return fail('別のタブで記録が変更または削除されました。最新の履歴を確認してください。');
      }
    }
    if ('expected' in change && (change.expected.length !== workouts.length ||
        change.expected.some((entry, i) => recordChanged(entry, workouts[i])))) {
      return fail('確認中に履歴が変わりました。最新の内容を確認してからやり直してください。');
    }
    switch (change.type) {
      case 'add':
        return addWorkoutsBatch(workouts, change.inputs);
      case 'edit': {
        const [first, ...rest] = change.inputs;
        if (!first) return fail('編集内容を確認してください。');
        return updateWorkout(workouts, change.original.id, first, rest);
      }
      case 'delete':
        return deleteWorkout(workouts, change.original.id);
      case 'clear': {
        const save = clearWorkouts();
        return { workouts: save.status === 'failed' ? workouts : [], save };
      }
      case 'merge':
      case 'replace': {
        const imported = applyImportedWorkouts(workouts, change.incoming, change.type);
        return { workouts: imported.workouts, save: imported.save, imported };
      }
    }
  });
}
