import { describe, expect, it } from 'vitest';
import { buildHistoryPRDetails, makeHistoryPRGroupKey } from '@/lib/prDetails';
import type { CardioWorkout, Workout, WorkoutRecord } from '@/types/workout';

describe('history PR details (#9)', () => {
  it('marks only the representative 1RM record on a multi-set day when volume does not beat prior best', () => {
    const workouts: Workout[] = [
      // 12/31: 1RM = 80kg, volume = 1,800kg
      { id: 'd0', date: '2026-12-31', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3, memo: '', createdAt: 1 },
      // 1/1: 1RM = 96kg (PR via d3), total volume = 600 + 560 + 480 = 1,640kg (NOT PR)
      { id: 'd1', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 1, memo: '', createdAt: 2 },
      { id: 'd2', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 70, reps: 8, sets: 1, memo: '', createdAt: 3 },
      { id: 'd3', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 80, reps: 6, sets: 1, memo: '', createdAt: 4 },
    ];

    const details = buildHistoryPRDetails(workouts);
    expect(details.oneRMByRecordId.get('d3')).toBe(96);
    expect(details.oneRMByRecordId.has('d1')).toBe(false);
    expect(details.oneRMByRecordId.has('d2')).toBe(false);
    expect(details.oneRMByRecordId.has('d0')).toBe(false);
    expect(details.dayPRByGroupKey.size).toBe(0);
  });

  it('records day-level volume PR once with aggregate metadata and separates single vs multi-record labels', () => {
    const workouts: Workout[] = [
      { id: 'v1', date: '2026-12-30', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2, memo: '', createdAt: 1 },
      // 12/31: single record volume PR (1,800 > 1,200), same 1RM (80 -> tie, no 1RM PR)
      { id: 'v2', date: '2026-12-31', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3, memo: '', createdAt: 2 },
      // 1/1: multi-record volume PR (2,400 > 1,800), same 1RM
      { id: 'v3', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2, memo: '', createdAt: 3 },
      { id: 'v4', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2, memo: '', createdAt: 4 },
    ];

    const details = buildHistoryPRDetails(workouts);
    expect(details.oneRMByRecordId.size).toBe(0);

    const singleDay = details.dayPRByGroupKey.get(makeHistoryPRGroupKey(workouts[1]));
    expect(singleDay).toMatchObject({
      totalRecordCount: 1,
      metrics: [{ kind: 'volume', label: '総ボリューム更新', valueText: '1,800kg', isDailyAggregate: false }],
    });

    const multiDay = details.dayPRByGroupKey.get(makeHistoryPRGroupKey(workouts[2]));
    expect(multiDay).toMatchObject({
      totalRecordCount: 2,
      metrics: [{ kind: 'volume', label: '当日合計 総ボリューム更新', valueText: '2,400kg', isDailyAggregate: true }],
    });
  });

  it('tracks cardio distance, duration, and paired pace PRs per day without duplicating across records', () => {
    const workouts: WorkoutRecord[] = [
      // 12/31: 4km, 24min -> 6'00"/km
      { id: 'c0', kind: 'cardio', date: '2026-12-31', exerciseName: 'ランニング', distanceMeters: 4000, durationMinutes: 24, memo: '', createdAt: 1 },
      // 1/1: 3km 15min (5'00"/km) + 2km only -> total 5km (PR), 15min (not PR), paired pace 5'00"/km (PR)
      { id: 'c1', kind: 'cardio', date: '2027-01-01', exerciseName: 'ランニング', distanceMeters: 3000, durationMinutes: 15, memo: '', createdAt: 2 },
      { id: 'c2', kind: 'cardio', date: '2027-01-01', exerciseName: 'ランニング', distanceMeters: 2000, memo: '', createdAt: 3 },
      // 1/2: 5km 25min -> ties distance (5km), updates duration (25 > 24), ties pace (5'00"/km -> not PR)
      { id: 'c3', kind: 'cardio', date: '2027-01-02', exerciseName: 'ランニング', distanceMeters: 5000, durationMinutes: 25, memo: '', createdAt: 4 },
    ];

    const details = buildHistoryPRDetails(workouts);
    const day1 = details.dayPRByGroupKey.get(makeHistoryPRGroupKey(workouts[1]));
    expect(day1).toEqual({
      groupKey: 'cardio:2027-01-01:ランニング',
      totalRecordCount: 2,
      metrics: [
        { kind: 'distance', label: '当日合計 距離更新', valueText: '5 km', isDailyAggregate: true },
        { kind: 'pace', label: 'ペース更新', valueText: `5'00"/km`, isDailyAggregate: true },
      ],
    });

    const day2 = details.dayPRByGroupKey.get(makeHistoryPRGroupKey(workouts[3]));
    expect(day2).toEqual({
      groupKey: 'cardio:2027-01-02:ランニング',
      totalRecordCount: 1,
      metrics: [
        { kind: 'duration', label: '時間更新', valueText: '25分', isDailyAggregate: false },
      ],
    });
  });

  it('breaks same-day 1RM ties by higher weight then higher reps', () => {
    const workouts: Workout[] = [
      { id: 'base', date: '2026-12-31', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 50, reps: 10, sets: 1, memo: '', createdAt: 1 },
      // 60 * (1 + 15/30) = 90kg vs 75 * (1 + 6/30) = 90kg -> 75kg wins
      { id: 't1', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 15, sets: 1, memo: '', createdAt: 2 },
      { id: 't2', date: '2027-01-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 75, reps: 6, sets: 1, memo: '', createdAt: 3 },
    ];
    const details = buildHistoryPRDetails(workouts);
    expect(details.oneRMByRecordId.get('t2')).toBe(90);
    expect(details.oneRMByRecordId.has('t1')).toBe(false);
  });

  it('never assigns PRs to bodyweight-only 0kg workouts or first-time cardio records', () => {
    const workouts: WorkoutRecord[] = [
      { id: 'bw1', date: '2026-12-31', bodyPart: 'back', exerciseName: '懸垂', weight: 0, reps: 10, sets: 3, memo: '', createdAt: 1 },
      { id: 'bw2', date: '2027-01-01', bodyPart: 'back', exerciseName: '懸垂', weight: 0, reps: 15, sets: 3, memo: '', createdAt: 2 },
      { id: 'c1', kind: 'cardio', date: '2027-01-01', exerciseName: 'バイク', durationMinutes: 30, memo: '', createdAt: 3 } as CardioWorkout,
    ];
    const details = buildHistoryPRDetails(workouts);
    expect(details.oneRMByRecordId.size).toBe(0);
    expect(details.dayPRByGroupKey.size).toBe(0);
  });
});
