import { describe, expect, it } from 'vitest';
import {
  calculateCardioPaceSecPerKm,
  computeCardioPRRecordIds,
  formatCardioPace,
  formatCardioPaceShort,
  formatCardioSummary,
  getCardioExerciseHistoryForPeriod,
  getCardioExerciseHistoryWithPR,
  getGrowthExercises,
  isStrengthWorkout,
  matchesHistoryFilter,
  resolveLegacyCardioName,
  stepCardioValue,
  validateCardioDraft,
  type CardioDraft,
} from '@/lib/cardio';
import { buildCalendarMonthData, calculateBodyPartStats, getPreviousSessionSets } from '@/lib/calculations';
import { computeCardioYAxisScale } from '@/lib/chartHelpers';
import type { CardioWorkout, Workout } from '@/types/workout';

const draft: CardioDraft = {
  editingId: null,
  date: '2026-12-10',
  exerciseName: 'ランニング',
  minutes: '30',
  kilometers: '5.125',
  memo: ' 坂道 ',
};

const run: CardioWorkout = {
  id: 'run',
  kind: 'cardio',
  date: draft.date,
  exerciseName: 'ランニング',
  durationMinutes: 30,
  distanceMeters: 5000,
  memo: '',
  createdAt: 1,
};
const walk: CardioWorkout = {
  id: 'walk',
  kind: 'cardio',
  date: draft.date,
  exerciseName: 'ウォーキング',
  durationMinutes: 20,
  memo: '',
  createdAt: 2,
};
const strength: Workout = {
  id: 'strength',
  date: draft.date,
  bodyPart: 'legs',
  exerciseName: 'ランニング',
  weight: 30,
  reps: 8,
  sets: 3,
  memo: '',
  createdAt: 3,
};

describe('cardio entries', () => {
  it('resolves legacy activity names for backward compatibility', () => {
    expect(resolveLegacyCardioName('run')).toBe('ランニング');
    expect(resolveLegacyCardioName('bike')).toBe('バイク');
    expect(resolveLegacyCardioName('other', ' 水泳 ')).toBe('水泳');
    expect(resolveLegacyCardioName('other', '')).toBe('');
  });

  it('steps in 5 minutes and 0.5 kilometers, preserving meter precision and allowing a blank field', () => {
    expect(stepCardioValue('kilometers', '', 1)).toBe('0.5');
    expect(stepCardioValue('kilometers', '5.125', 1)).toBe('5.625');
    expect(stepCardioValue('kilometers', '1.2', -1)).toBe('0.7');
    expect(stepCardioValue('kilometers', '0.5', -1)).toBe('');
    expect(stepCardioValue('minutes', '', 1)).toBe('5');
    expect(stepCardioValue('minutes', '12', 1)).toBe('17');
    expect(stepCardioValue('minutes', '5', -1)).toBe('');
  });

  it('converts kilometers to meters, computes pace, and preserves an unmeasured distance', () => {
    expect(validateCardioDraft(draft)).toMatchObject({
      ok: true,
      input: { exerciseName: 'ランニング', durationMinutes: 30, distanceMeters: 5125, memo: '坂道' },
    });
    expect(validateCardioDraft({ ...draft, kilometers: '' })).toMatchObject({
      ok: true,
      input: { durationMinutes: 30 },
    });
    expect(validateCardioDraft({ ...draft, kilometers: '' }).ok && !('distanceMeters' in (validateCardioDraft({ ...draft, kilometers: '' }) as { ok: true; input: object }).input)).toBe(true);
    expect(calculateCardioPaceSecPerKm(30, 5000)).toBe(360);
    expect(formatCardioPace(360)).toBe(`6'00"/km`);
    expect(formatCardioPaceShort(325)).toBe(`5'25"`);
    expect(formatCardioSummary(walk)).toBe('20分');
    expect(formatCardioSummary(run)).toBe('30分・5 km');
    expect(formatCardioSummary(run, { includePace: true })).toBe(`30分・5 km（6'00"/km）`);
    expect(validateCardioDraft({ ...draft, exerciseName: '  水泳  ' })).toMatchObject({
      ok: true,
      input: { exerciseName: '水泳' },
    });
  });

  it('allows distance alone and requires at least one measurement', () => {
    const distanceOnly = validateCardioDraft({ ...draft, minutes: '' });
    expect(distanceOnly).toMatchObject({
      ok: true,
      input: { distanceMeters: 5125 },
    });
    expect(formatCardioSummary({ distanceMeters: 5125 })).toBe('5.125 km');
    expect(validateCardioDraft({ ...draft, minutes: '', kilometers: '' })).toMatchObject({
      ok: false,
      field: 'minutes',
      error: '時間か距離を入力してください。',
    });
  });

  it.each(['0', '-1', '1.5', '1e2', 'Infinity'])('rejects invalid duration %j', (minutes) => {
    expect(validateCardioDraft({ ...draft, minutes })).toMatchObject({ ok: false, field: 'minutes' });
  });

  it.each(['0', '-1', '0.0001', '1e2', 'Infinity'])('rejects invalid distance %j', (kilometers) => {
    expect(validateCardioDraft({ ...draft, kilometers })).toMatchObject({ ok: false, field: 'kilometers' });
  });

  it('requires an exercise name and an actual date', () => {
    expect(validateCardioDraft({ ...draft, exerciseName: '  ' })).toMatchObject({ ok: false, field: 'exerciseName' });
    expect(validateCardioDraft({ ...draft, date: '2026-02-31' })).toMatchObject({ ok: false, field: 'date' });
  });

  it('counts cardio-only and mixed days once and aggregates both monthly time and distance', () => {
    const mixed = [run, walk, strength];
    const cardioOnly = mixed.filter((record) => matchesHistoryFilter(record, 'cardio'));
    expect(cardioOnly).toEqual([run, walk]);
    expect(mixed.filter((record) => matchesHistoryFilter(record, 'legs'))).toEqual([strength]);
    expect(buildCalendarMonthData(cardioOnly, 2026, 11)).toMatchObject({
      trainedDaysCount: 1,
      monthTotalWorkouts: 2,
      monthTotalSets: 0,
      monthCardioMinutes: 50,
      monthCardioMeters: 5000,
    });
    expect(buildCalendarMonthData(mixed, 2026, 11)).toMatchObject({
      trainedDaysCount: 1,
      monthTotalWorkouts: 3,
      monthTotalSets: 3,
      monthCardioMinutes: 50,
      monthCardioMeters: 5000,
    });
  });

  it('keeps earlier cardio and same-name cardio out of strength metrics and previous sets', () => {
    const strengthHistory = [{ ...run, date: '2026-11-12' }, run, strength].filter(isStrengthWorkout);
    const date = new Date(2026, 11, 15);
    expect(calculateBodyPartStats(strengthHistory, 'all', date)).toEqual(calculateBodyPartStats([strength], 'all', date));
    expect(getPreviousSessionSets(strengthHistory, run.exerciseName)?.sets).toEqual([
      { weight: 30, reps: 8 },
      { weight: 30, reps: 8 },
      { weight: 30, reps: 8 },
    ]);
  });

  it('marks a distance-only day as cardio and tracks monthly distance alongside time', () => {
    const distanceOnly: CardioWorkout = { ...run, id: 'distance', date: '2026-12-11', durationMinutes: undefined };
    const calendar = buildCalendarMonthData([walk, distanceOnly], 2026, 11);
    expect(calendar).toMatchObject({ trainedDaysCount: 2, monthCardioMinutes: 20, monthCardioMeters: 5000 });
    expect(calendar.cells.find((cell) => cell.dateStr === distanceOnly.date)).toMatchObject({
      count: 1,
      cardioMinutes: 0,
      cardioMeters: 5000,
      hasCardio: true,
    });
  });
});

describe('cardio growth analytics', () => {
  const runs: CardioWorkout[] = [
    { id: 'r1', kind: 'cardio', date: '2026-12-01', exerciseName: 'ランニング', durationMinutes: 30, distanceMeters: 5000, memo: '朝ラン', createdAt: 1 },
    { id: 'r2', kind: 'cardio', date: '2026-12-05', exerciseName: 'ランニング', durationMinutes: 40, distanceMeters: 8000, memo: 'ペース走', createdAt: 2 },
    { id: 'r3', kind: 'cardio', date: '2026-12-10', exerciseName: 'ランニング', durationMinutes: 20, distanceMeters: 4000, memo: '前半', createdAt: 3 },
    { id: 'r4', kind: 'cardio', date: '2026-12-10', exerciseName: 'ランニング', durationMinutes: 15, distanceMeters: 3000, memo: '後半', createdAt: 4 },
  ];

  it('lists both strength and cardio exercises without colliding on identical names', () => {
    const list = getGrowthExercises([run, strength, walk]);
    expect(list.map((item) => item.key)).toEqual(['cardio:ウォーキング', 'cardio:ランニング', 'strength:ランニング']);
  });

  it('tracks unique sessionDays separately from recordCount and detects multiple strength body parts (#8)', () => {
    const multiRecords: Array<Workout | CardioWorkout> = [
      { id: 'b1', date: '2026-12-05', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2, memo: '', createdAt: 1 },
      { id: 'b2', date: '2026-12-20', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 8, sets: 3, memo: '', createdAt: 2 },
      { id: 'b3', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 1, memo: '', createdAt: 3 },
      { id: 'b4', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 10, sets: 1, memo: '', createdAt: 4 },
      { id: 'b5', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 80, reps: 8, sets: 1, memo: '', createdAt: 5 },
      { id: 'm1', date: '2026-12-10', bodyPart: 'chest', exerciseName: 'ディップス', weight: 0, reps: 10, sets: 3, memo: '', createdAt: 6 },
      { id: 'm2', date: '2026-12-15', bodyPart: 'arms', exerciseName: 'ディップス', weight: 0, reps: 12, sets: 3, memo: '', createdAt: 7 },
      { id: 'c1', kind: 'cardio', date: '2027-01-01', exerciseName: 'ランニング', distanceMeters: 5000, memo: '', createdAt: 8 },
      { id: 'c2', kind: 'cardio', date: '2027-01-01', exerciseName: 'ランニング', durationMinutes: 30, memo: '', createdAt: 9 },
    ];

    const summaries = getGrowthExercises(multiRecords);
    const bench = summaries.find((s) => s.key === 'strength:ベンチプレス');
    expect(bench).toMatchObject({
      sessionDays: 3,
      count: 3,
      recordCount: 5,
      hasMultipleGroups: false,
      group: 'chest',
    });

    const dips = summaries.find((s) => s.key === 'strength:ディップス');
    expect(dips).toMatchObject({
      sessionDays: 2,
      count: 2,
      recordCount: 2,
      hasMultipleGroups: true,
      group: 'arms',
    });

    const runSummary = summaries.find((s) => s.key === 'cardio:ランニング');
    expect(runSummary).toMatchObject({
      sessionDays: 1,
      count: 1,
      recordCount: 2,
      hasMultipleGroups: false,
      group: 'cardio',
    });
  });

  it('aggregates same-day cardio sessions and tracks distance, duration, and pace PRs', () => {
    const history = getCardioExerciseHistoryWithPR(runs, 'ランニング');
    expect(history.totalSessions).toBe(3);
    expect(history.bestDistanceMeters).toBe(8000);
    expect(history.bestDurationMinutes).toBe(40);
    expect(history.bestPaceSecPerKm).toBe(300); // 40 min / 8 km = 5'00"/km
    expect(history.entries[0]).toMatchObject({ isFirstRecord: true, isDistancePR: false, isDurationPR: false, isPacePR: false });
    expect(history.entries[1]).toMatchObject({ isDistancePR: true, isDurationPR: true, isPacePR: true });
    // Day 3: 7km in 35min = 5'00"/km (ties pace, not strictly faster)
    expect(history.entries[2]).toMatchObject({
      distanceMeters: 7000,
      durationMinutes: 35,
      paceSecPerKm: 300,
      isMultiRecord: true,
      isDistancePR: false,
      isDurationPR: false,
      isPacePR: false,
    });
    expect(computeCardioPRRecordIds(runs)).toEqual(new Set(['r2']));
  });

  it('computes paired pace safely when distance-only and time-only records exist on the same day', () => {
    const mixedDay: CardioWorkout[] = [
      { id: 'm1', kind: 'cardio', date: '2026-12-01', exerciseName: 'ランニング', durationMinutes: 30, memo: '', createdAt: 1 },
      { id: 'm2', kind: 'cardio', date: '2026-12-01', exerciseName: 'ランニング', distanceMeters: 5000, memo: '', createdAt: 2 },
    ];
    const history = getCardioExerciseHistoryWithPR(mixedDay, 'ランニング');
    expect(history.entries[0]).toMatchObject({
      durationMinutes: 30,
      distanceMeters: 5000,
      paceSecPerKm: null,
    });
  });

  it('filters cardio history by period while keeping all-time PR stats', () => {
    const period = getCardioExerciseHistoryForPeriod(runs, 'ランニング', 7, new Date(2026, 11, 10));
    expect(period.totalSessions).toBe(2);
    expect(period.bestDistanceMeters).toBe(8000);
    expect(period.allTimeTotalSessions).toBe(3);
  });

  it('produces clean Y-axis ticks for distance, duration, and pace', () => {
    const paceScale = computeCardioYAxisScale([300, 360], 'pace');
    expect(paceScale.ticks.every((t) => t % 15 === 0)).toBe(true);
    expect(paceScale.min).toBeLessThanOrEqual(300);
    expect(paceScale.max).toBeGreaterThanOrEqual(360);

    const distScale = computeCardioYAxisScale([3.5, 5.0], 'distance');
    expect(distScale.min).toBeLessThanOrEqual(3.5);
    expect(distScale.max).toBeGreaterThanOrEqual(5.0);
  });
});
