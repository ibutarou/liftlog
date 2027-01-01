import { getExerciseHistoryWithPR, normalizeExerciseName } from '@/lib/calculations';
import {
  formatCardioDistance,
  formatCardioPace,
  getCardioExerciseHistoryWithPR,
  isCardioWorkout,
  isStrengthWorkout,
} from '@/lib/cardio';
import { formatNumber } from '@/lib/chartHelpers';
import type { WorkoutRecord } from '@/types/workout';

export interface HistoryDayPRMetric {
  kind: 'volume' | 'distance' | 'duration' | 'pace';
  label: string;
  valueText: string;
  isDailyAggregate: boolean;
}

export interface HistoryDayPRInfo {
  groupKey: string;
  metrics: HistoryDayPRMetric[];
  totalRecordCount: number;
}

export interface HistoryPRDetails {
  /** Keyed by representative Workout.id that achieved the new 1RM PR on that date. */
  oneRMByRecordId: Map<string, number>;
  /** Keyed by `${kind}:${date}:${normalizedName}` for day-aggregated PRs (volume / cardio distance / duration / pace). */
  dayPRByGroupKey: Map<string, HistoryDayPRInfo>;
}

export function makeHistoryPRGroupKey(
  record: Pick<WorkoutRecord, 'kind' | 'date' | 'exerciseName'>
): string {
  const kind = record.kind === 'cardio' ? 'cardio' : 'strength';
  return `${kind}:${record.date.trim()}:${normalizeExerciseName(record.exerciseName)}`;
}

export function buildHistoryPRDetails(workouts: ReadonlyArray<WorkoutRecord>): HistoryPRDetails {
  const oneRMByRecordId = new Map<string, number>();
  const dayPRByGroupKey = new Map<string, HistoryDayPRInfo>();

  const strengthWorkouts = workouts.filter(isStrengthWorkout);
  const strengthNames = new Set<string>();
  for (const w of strengthWorkouts) {
    const key = normalizeExerciseName(w.exerciseName);
    if (key) strengthNames.add(key);
  }

  for (const exKey of strengthNames) {
    const history = getExerciseHistoryWithPR(strengthWorkouts, exKey);
    for (const entry of history.entries) {
      if (entry.isOneRMPR && entry.oneRM > 0) {
        oneRMByRecordId.set(entry.id, entry.oneRM);
      }
      if (entry.isVolumePR && entry.volume > 0) {
        const groupKey = `strength:${entry.date.trim()}:${exKey}`;
        const isMulti = entry.recordIds.length > 1;
        dayPRByGroupKey.set(groupKey, {
          groupKey,
          totalRecordCount: entry.recordIds.length,
          metrics: [
            {
              kind: 'volume',
              label: isMulti ? '当日合計 総ボリューム更新' : '総ボリューム更新',
              valueText: `${formatNumber(entry.volume)}kg`,
              isDailyAggregate: isMulti,
            },
          ],
        });
      }
    }
  }

  const cardioWorkouts = workouts.filter(isCardioWorkout);
  const cardioNames = new Set<string>();
  for (const w of cardioWorkouts) {
    const key = normalizeExerciseName(w.exerciseName);
    if (key) cardioNames.add(key);
  }

  for (const exKey of cardioNames) {
    const history = getCardioExerciseHistoryWithPR(cardioWorkouts, exKey);
    for (const entry of history.entries) {
      const metrics: HistoryDayPRMetric[] = [];
      const isMulti = entry.recordIds.length > 1;
      if (entry.isDistancePR && entry.distanceMeters !== undefined) {
        metrics.push({
          kind: 'distance',
          label: isMulti ? '当日合計 距離更新' : '距離更新',
          valueText: `${formatCardioDistance(entry.distanceMeters)} km`,
          isDailyAggregate: isMulti,
        });
      }
      if (entry.isDurationPR && entry.durationMinutes !== undefined) {
        metrics.push({
          kind: 'duration',
          label: isMulti ? '当日合計 時間更新' : '時間更新',
          valueText: `${entry.durationMinutes}分`,
          isDailyAggregate: isMulti,
        });
      }
      if (entry.isPacePR && entry.paceSecPerKm !== null) {
        metrics.push({
          kind: 'pace',
          label: 'ペース更新',
          valueText: formatCardioPace(entry.paceSecPerKm),
          isDailyAggregate: isMulti,
        });
      }
      if (metrics.length > 0) {
        const groupKey = `cardio:${entry.date.trim()}:${exKey}`;
        dayPRByGroupKey.set(groupKey, {
          groupKey,
          totalRecordCount: entry.recordIds.length,
          metrics,
        });
      }
    }
  }

  return { oneRMByRecordId, dayPRByGroupKey };
}
