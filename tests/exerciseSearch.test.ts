import { describe, expect, it } from 'vitest';
import { getDefaultPresets } from '@/lib/storage';
import {
  buildExerciseOptions,
  matchesHistorySearchQuery,
  resolveTypedExerciseSubmission,
} from '@/lib/exerciseSearch';
import type { CardioWorkout, Workout, WorkoutRecord } from '@/types/workout';

const presets = getDefaultPresets();

const cardioRun: CardioWorkout = {
  id: 'c1',
  kind: 'cardio',
  date: '2027-01-01',
  exerciseName: 'ランニング',
  durationMinutes: 20,
  memo: '朝ラン',
  createdAt: 100,
};

const chestBench: Workout = {
  id: 's1',
  date: '2027-01-01',
  bodyPart: 'chest',
  exerciseName: 'ベンチプレス',
  weight: 60,
  reps: 10,
  sets: 3,
  memo: 'フォーム意識 ﾌｫｰﾑ',
  createdAt: 200,
};

describe('exercise search and submission resolution (#5)', () => {
  it('resolves unique kana/width-insensitive matches to canonical name and category even across strength/cardio', () => {
    const options = buildExerciseOptions({
      selectedBodyPart: 'chest',
      exercisePresets: presets,
      workouts: [cardioRun, chestBench],
    });

    for (const typed of ['ランニング', 'らんにんぐ', 'ﾗﾝﾆﾝｸﾞ', '  らんにんぐ  ']) {
      expect(resolveTypedExerciseSubmission(typed, 'chest', options)).toEqual({
        status: 'commit',
        name: 'ランニング',
        bodyPart: 'cardio',
        matchedExisting: true,
      });
    }

    expect(resolveTypedExerciseSubmission('べんちぷれす', 'legs', options)).toEqual({
      status: 'commit',
      name: 'ベンチプレス',
      bodyPart: 'chest',
      matchedExisting: true,
    });
  });

  it('returns ambiguous when multiple categories or body parts share the same normalized search name', () => {
    const chestRun: Workout = {
      id: 's_run',
      date: '2027-01-01',
      bodyPart: 'chest',
      exerciseName: 'ランニング',
      weight: 20,
      reps: 10,
      sets: 1,
      memo: '',
      createdAt: 150,
    };

    const crossKindOptions = buildExerciseOptions({
      selectedBodyPart: 'chest',
      exercisePresets: presets,
      workouts: [cardioRun, chestRun],
    });
    const crossKindRes = resolveTypedExerciseSubmission('らんにんぐ', 'chest', crossKindOptions);
    expect(crossKindRes.status).toBe('ambiguous');
    if (crossKindRes.status === 'ambiguous') {
      expect(crossKindRes.matches.map((m) => m.bodyPart)).toEqual(['chest', 'cardio']);
    }

    // Same name registered in two different strength body parts must not collapse into a single row
    const multiPartWorkouts: WorkoutRecord[] = [
      { id: 'w1', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ケーブルクロス', weight: 15, reps: 12, sets: 3, memo: '', createdAt: 1 },
      { id: 'w2', date: '2027-01-01', bodyPart: 'shoulders', exerciseName: 'ケーブルクロス', weight: 10, reps: 15, sets: 3, memo: '', createdAt: 2 },
    ];
    const multiPartOptions = buildExerciseOptions({
      selectedBodyPart: 'chest',
      exercisePresets: presets,
      workouts: multiPartWorkouts,
    });
    const multiPartRes = resolveTypedExerciseSubmission('けーぶるくろす', 'chest', multiPartOptions);
    expect(multiPartRes.status).toBe('ambiguous');
    if (multiPartRes.status === 'ambiguous') {
      expect(multiPartRes.matches.map((m) => m.bodyPart)).toEqual(['chest', 'shoulders']);
    }
  });

  it('does not auto-complete partial matches or unknown names and keeps current category', () => {
    const options = buildExerciseOptions({
      selectedBodyPart: 'chest',
      exercisePresets: presets,
      workouts: [cardioRun, chestBench],
    });

    expect(resolveTypedExerciseSubmission('ラン', 'chest', options)).toEqual({
      status: 'commit',
      name: 'ラン',
      bodyPart: 'chest',
      matchedExisting: false,
    });

    expect(resolveTypedExerciseSubmission('自作種目A', 'back', options)).toEqual({
      status: 'commit',
      name: '自作種目A',
      bodyPart: 'back',
      matchedExisting: false,
    });

    expect(resolveTypedExerciseSubmission('   ', 'chest', options)).toEqual({
      status: 'empty',
    });
  });

  it('respects restrictKind during editing or exercise change so strength never switches to cardio', () => {
    const strengthOnlyOptions = buildExerciseOptions({
      selectedBodyPart: 'chest',
      exercisePresets: presets,
      workouts: [cardioRun, chestBench],
      restrictKind: 'strength',
    });

    expect(strengthOnlyOptions.some((o) => o.bodyPart === 'cardio')).toBe(false);
    expect(resolveTypedExerciseSubmission('らんにんぐ', 'chest', strengthOnlyOptions)).toEqual({
      status: 'commit',
      name: 'らんにんぐ',
      bodyPart: 'chest',
      matchedExisting: false,
    });

    const cardioOnlyOptions = buildExerciseOptions({
      selectedBodyPart: 'cardio',
      exercisePresets: presets,
      workouts: [cardioRun, chestBench],
      restrictKind: 'cardio',
    });
    expect(cardioOnlyOptions.every((o) => o.bodyPart === 'cardio')).toBe(true);
    expect(resolveTypedExerciseSubmission('べんちぷれす', 'cardio', cardioOnlyOptions)).toEqual({
      status: 'commit',
      name: 'べんちぷれす',
      bodyPart: 'cardio',
      matchedExisting: false,
    });
  });

  it('matches history search queries across hiragana, katakana, half-width kana, width, and memo text', () => {
    expect(matchesHistorySearchQuery(cardioRun, '')).toBe(true);
    expect(matchesHistorySearchQuery(cardioRun, 'らんにんぐ')).toBe(true);
    expect(matchesHistorySearchQuery(cardioRun, 'ﾗﾝﾆﾝｸﾞ')).toBe(true);
    expect(matchesHistorySearchQuery(cardioRun, 'あさらん')).toBe(false); // kanji vs reading is not translated
    expect(matchesHistorySearchQuery(cardioRun, '朝らん')).toBe(true);
    expect(matchesHistorySearchQuery(chestBench, 'べんちぷれす')).toBe(true);
    expect(matchesHistorySearchQuery(chestBench, 'ふぉーむ')).toBe(true);
    expect(matchesHistorySearchQuery(chestBench, 'スクワット')).toBe(false);
  });
});
