import { CARDIO_LEGACY_LABELS } from '@/lib/constants';
import {
  filterWorkoutsByPeriod,
  normalizeExerciseName,
  parseLocalDate,
  sortWorkoutsChronological,
} from '@/lib/calculations';
import type {
  CardioExerciseHistoryResult,
  CardioExercisePeriodHistoryResult,
  CardioSessionDetail,
  CardioSessionHistoryEntry,
  CardioWorkout,
  CardioWorkoutInput,
  ExerciseGroup,
  GrowthExerciseSummary,
  HistoryFilter,
  PeriodValue,
  Workout,
  WorkoutRecord,
} from '@/types/workout';

export const CARDIO_STEP_MINUTES = 5;
export const CARDIO_STEP_KILOMETERS = 0.5;
const CARDIO_STEP_METERS = 500;

export interface CardioDraft {
  original?: CardioWorkout;
  editingId: string | null;
  date: string;
  exerciseName: string;
  minutes: string;
  kilometers: string;
  memo: string;
}

export function resolveLegacyCardioName(activity: unknown, customName?: unknown): string {
  if (typeof customName === 'string' && customName.trim()) return customName.trim();
  if (typeof activity === 'string' && Object.hasOwn(CARDIO_LEGACY_LABELS, activity)) {
    return CARDIO_LEGACY_LABELS[activity as keyof typeof CARDIO_LEGACY_LABELS];
  }
  return '';
}

export function stepCardioValue(field: 'minutes' | 'kilometers', raw: string, direction: 1 | -1): string {
  const scale = field === 'minutes' ? 1 : 1000;
  const step = field === 'minutes' ? CARDIO_STEP_MINUTES : CARDIO_STEP_METERS;
  const trimmed = raw.trim();
  const value = trimmed ? Number(trimmed) : 0;
  const base = Number.isFinite(value) && value > 0 ? Math.round(value * scale) : 0;
  const next = base + direction * step;
  if (next <= 0) return '';
  return field === 'minutes' ? String(next) : formatCardioDistance(next);
}

export function isStrengthWorkout(workout: WorkoutRecord): workout is Workout {
  return workout.kind !== 'cardio';
}

export function isCardioWorkout(workout: WorkoutRecord): workout is CardioWorkout {
  return workout.kind === 'cardio';
}

export function matchesHistoryFilter(workout: WorkoutRecord, filter: HistoryFilter): boolean {
  if (filter === 'all') return true;
  return workout.kind === 'cardio' ? filter === 'cardio' : workout.bodyPart === filter;
}

export function formatCardioDistance(meters: number): string {
  const rounded = Math.round(meters);
  const digits = String(rounded).padStart(4, '0');
  const fractional = digits.slice(-3).replace(/0+$/, '');
  return fractional ? `${digits.slice(0, -3)}.${fractional}` : digits.slice(0, -3);
}

export function calculateCardioPaceSecPerKm(
  durationMinutes?: number,
  distanceMeters?: number
): number | null {
  if (
    typeof durationMinutes !== 'number' ||
    typeof distanceMeters !== 'number' ||
    !Number.isFinite(durationMinutes) ||
    !Number.isFinite(distanceMeters) ||
    durationMinutes <= 0 ||
    distanceMeters <= 0
  ) {
    return null;
  }
  const secPerKm = Math.round((durationMinutes * 60 * 1000) / distanceMeters);
  return Number.isFinite(secPerKm) && secPerKm >= 1 ? secPerKm : null;
}

export function formatCardioPaceShort(paceSecPerKm: number): string {
  const totalSec = Math.max(1, Math.round(paceSecPerKm));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}'${String(secs).padStart(2, '0')}"`;
}

export function formatCardioPace(paceSecPerKm: number): string {
  return `${formatCardioPaceShort(paceSecPerKm)}/km`;
}

export function formatCardioSummary(
  workout: Pick<CardioWorkout, 'durationMinutes' | 'distanceMeters'>,
  options?: { includePace?: boolean }
): string {
  const time = workout.durationMinutes === undefined ? '' : `${workout.durationMinutes}分`;
  const distance = workout.distanceMeters === undefined ? '' : `${formatCardioDistance(workout.distanceMeters)} km`;
  const base = [time, distance].filter(Boolean).join('・');
  if (!options?.includePace) return base;
  const pace = calculateCardioPaceSecPerKm(workout.durationMinutes, workout.distanceMeters);
  return pace !== null && base ? `${base}（${formatCardioPace(pace)}）` : base;
}

export function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export type CardioField = 'date' | 'exerciseName' | 'minutes' | 'kilometers';

export function validateCardioDraft(draft: CardioDraft):
  | { ok: true; input: CardioWorkoutInput }
  | { ok: false; field: CardioField; error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date) || !Number.isFinite(parseLocalDate(draft.date).getTime())) {
    return { ok: false, field: 'date', error: '日付を選択してください。' };
  }
  const exerciseName = draft.exerciseName.trim();
  if (!exerciseName) return { ok: false, field: 'exerciseName', error: '種目名を入力してください。' };

  const minutes = draft.minutes.trim();
  const durationMinutes = minutes ? Number(minutes) : undefined;
  if (minutes && (!/^\d+$/.test(minutes) || !isPositiveInteger(durationMinutes))) {
    return { ok: false, field: 'minutes', error: '時間は1分以上の整数で入力してください。' };
  }

  const kilometers = draft.kilometers.trim();
  const [whole, fractional = ''] = kilometers.split('.');
  const distanceMeters = kilometers ? Number(whole + fractional.padEnd(3, '0')) : undefined;
  if (kilometers && (!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(kilometers) || !isPositiveInteger(distanceMeters))) {
    return { ok: false, field: 'kilometers', error: '距離は0より大きい数を小数第3位までで入力してください。' };
  }
  if (durationMinutes === undefined && distanceMeters === undefined) {
    return { ok: false, field: 'minutes', error: '時間か距離を入力してください。' };
  }

  return {
    ok: true,
    input: {
      kind: 'cardio',
      date: draft.date,
      exerciseName,
      ...(durationMinutes === undefined ? {} : { durationMinutes }),
      ...(distanceMeters === undefined ? {} : { distanceMeters }),
      memo: draft.memo.trim(),
    },
  };
}

export function makeGrowthExerciseKey(kind: 'strength' | 'cardio', exerciseName: string): string {
  return `${kind}:${normalizeExerciseName(exerciseName)}`;
}

export function getGrowthExercises(workouts: ReadonlyArray<WorkoutRecord>): GrowthExerciseSummary[] {
  const map = new Map<
    string,
    {
      summary: GrowthExerciseSummary;
      dates: Set<string>;
      groups: Set<ExerciseGroup>;
    }
  >();
  const sorted = sortWorkoutsChronological(workouts);

  for (const w of sorted) {
    const trimmed = w.exerciseName.trim();
    const norm = normalizeExerciseName(trimmed);
    if (!norm) continue;
    const kind = w.kind === 'cardio' ? 'cardio' : 'strength';
    const group: ExerciseGroup = w.kind === 'cardio' ? 'cardio' : w.bodyPart;
    const dateKey = w.date.trim();
    const key = `${kind}:${norm}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        summary: {
          key,
          kind,
          name: trimmed,
          group,
          count: 1,
          sessionDays: 1,
          recordCount: 1,
          hasMultipleGroups: false,
          lastDate: w.date,
        },
        dates: new Set<string>([dateKey]),
        groups: new Set<ExerciseGroup>([group]),
      });
    } else {
      existing.dates.add(dateKey);
      existing.groups.add(group);
      existing.summary.name = trimmed;
      existing.summary.group = group;
      existing.summary.sessionDays = existing.dates.size;
      existing.summary.count = existing.dates.size;
      existing.summary.recordCount += 1;
      existing.summary.hasMultipleGroups = existing.groups.size > 1;
      if (w.date >= existing.summary.lastDate) {
        existing.summary.lastDate = w.date;
      }
    }
  }

  return Array.from(map.values())
    .map((entry) => entry.summary)
    .sort((a, b) => {
      if (a.lastDate !== b.lastDate) return a.lastDate > b.lastDate ? -1 : 1;
      if (a.sessionDays !== b.sessionDays) return b.sessionDays - a.sessionDays;
      if (a.recordCount !== b.recordCount) return b.recordCount - a.recordCount;
      return a.name.localeCompare(b.name, 'ja');
    });
}

export function getCardioExerciseHistoryWithPR(
  workouts: ReadonlyArray<CardioWorkout>,
  exerciseName: string
): CardioExerciseHistoryResult {
  const key = normalizeExerciseName(exerciseName);
  if (!key) {
    return {
      entries: [],
      bestDistanceMeters: null,
      bestDistanceDate: null,
      bestDurationMinutes: null,
      bestDurationDate: null,
      bestPaceSecPerKm: null,
      bestPaceDate: null,
      latestEntry: null,
      totalSessions: 0,
    };
  }

  const filtered = sortWorkoutsChronological(workouts).filter(
    (w) => w.kind === 'cardio' && normalizeExerciseName(w.exerciseName) === key
  );

  const groupedByDate: CardioWorkout[][] = [];
  const byDateMap = new Map<string, CardioWorkout[]>();
  for (const w of filtered) {
    const dateKey = w.date.trim();
    let list = byDateMap.get(dateKey);
    if (!list) {
      list = [];
      byDateMap.set(dateKey, list);
      groupedByDate.push(list);
    }
    list.push(w);
  }

  let maxDistance: number | null = null;
  let bestDistanceDate: string | null = null;
  let maxDuration: number | null = null;
  let bestDurationDate: string | null = null;
  let fastestPace: number | null = null;
  let bestPaceDate: string | null = null;

  const entries: CardioSessionHistoryEntry[] = groupedByDate.map((dayRecords, index) => {
    let totalDuration = 0;
    let hasDuration = false;
    let totalDistance = 0;
    let hasDistance = false;
    let pairedDuration = 0;
    let pairedDistance = 0;
    const memoSeen = new Set<string>();
    const memos: string[] = [];
    const recordIds: string[] = [];
    const details: CardioSessionDetail[] = [];

    for (const r of dayRecords) {
      recordIds.push(r.id);
      if (r.durationMinutes !== undefined) {
        totalDuration += r.durationMinutes;
        hasDuration = true;
      }
      if (r.distanceMeters !== undefined) {
        totalDistance += r.distanceMeters;
        hasDistance = true;
      }
      if (r.durationMinutes !== undefined && r.distanceMeters !== undefined) {
        pairedDuration += r.durationMinutes;
        pairedDistance += r.distanceMeters;
      }
      details.push({
        id: r.id,
        durationMinutes: r.durationMinutes,
        distanceMeters: r.distanceMeters,
        paceSecPerKm: calculateCardioPaceSecPerKm(r.durationMinutes, r.distanceMeters),
      });
      const m = r.memo.trim();
      if (m && !memoSeen.has(m)) {
        memoSeen.add(m);
        memos.push(m);
      }
    }

    const durationMinutes = hasDuration ? totalDuration : undefined;
    const distanceMeters = hasDistance ? totalDistance : undefined;
    const distanceKm = distanceMeters === undefined ? null : Math.round(distanceMeters) / 1000;
    const paceSecPerKm =
      pairedDuration > 0 && pairedDistance > 0
        ? calculateCardioPaceSecPerKm(pairedDuration, pairedDistance)
        : null;

    const isFirstRecord = index === 0;
    const isDistancePR =
      distanceMeters !== undefined && maxDistance !== null && distanceMeters > maxDistance;
    const isDurationPR =
      durationMinutes !== undefined && maxDuration !== null && durationMinutes > maxDuration;
    const isPacePR =
      paceSecPerKm !== null && fastestPace !== null && paceSecPerKm < fastestPace;

    const primary = dayRecords[0];
    if (distanceMeters !== undefined && (maxDistance === null || distanceMeters > maxDistance)) {
      maxDistance = distanceMeters;
      bestDistanceDate = primary.date;
    }
    if (durationMinutes !== undefined && (maxDuration === null || durationMinutes > maxDuration)) {
      maxDuration = durationMinutes;
      bestDurationDate = primary.date;
    }
    if (paceSecPerKm !== null && (fastestPace === null || paceSecPerKm < fastestPace)) {
      fastestPace = paceSecPerKm;
      bestPaceDate = primary.date;
    }

    return {
      id: primary.id,
      date: primary.date,
      exerciseName: primary.exerciseName,
      memo: memos.join(' / '),
      durationMinutes,
      distanceMeters,
      distanceKm,
      paceSecPerKm,
      recordIds,
      details,
      isMultiRecord: dayRecords.length > 1,
      isFirstRecord,
      isDistancePR,
      isDurationPR,
      isPacePR,
    };
  });

  return {
    entries,
    bestDistanceMeters: maxDistance,
    bestDistanceDate,
    bestDurationMinutes: maxDuration,
    bestDurationDate,
    bestPaceSecPerKm: fastestPace,
    bestPaceDate,
    latestEntry: entries.length > 0 ? entries[entries.length - 1] : null,
    totalSessions: entries.length,
  };
}

export function getCardioExerciseHistoryForPeriod(
  workouts: ReadonlyArray<CardioWorkout>,
  exerciseName: string,
  period: PeriodValue = 'all',
  referenceDate?: Date | number | string
): CardioExercisePeriodHistoryResult {
  const allTime = getCardioExerciseHistoryWithPR(workouts, exerciseName);
  const entries = filterWorkoutsByPeriod(allTime.entries, period, referenceDate);

  let bestDistanceMeters: number | null = null;
  let bestDistanceDate: string | null = null;
  let bestDurationMinutes: number | null = null;
  let bestDurationDate: string | null = null;
  let bestPaceSecPerKm: number | null = null;
  let bestPaceDate: string | null = null;

  for (const entry of entries) {
    if (
      entry.distanceMeters !== undefined &&
      (bestDistanceMeters === null || entry.distanceMeters > bestDistanceMeters)
    ) {
      bestDistanceMeters = entry.distanceMeters;
      bestDistanceDate = entry.date;
    }
    if (
      entry.durationMinutes !== undefined &&
      (bestDurationMinutes === null || entry.durationMinutes > bestDurationMinutes)
    ) {
      bestDurationMinutes = entry.durationMinutes;
      bestDurationDate = entry.date;
    }
    if (
      entry.paceSecPerKm !== null &&
      (bestPaceSecPerKm === null || entry.paceSecPerKm < bestPaceSecPerKm)
    ) {
      bestPaceSecPerKm = entry.paceSecPerKm;
      bestPaceDate = entry.date;
    }
  }

  return {
    period: period ?? 'all',
    entries,
    bestDistanceMeters,
    bestDistanceDate,
    bestDurationMinutes,
    bestDurationDate,
    bestPaceSecPerKm,
    bestPaceDate,
    latestEntry: entries.length > 0 ? entries[entries.length - 1] : null,
    totalSessions: entries.length,
    allTimeBestDistanceMeters: allTime.bestDistanceMeters,
    allTimeBestDistanceDate: allTime.bestDistanceDate,
    allTimeBestDurationMinutes: allTime.bestDurationMinutes,
    allTimeBestDurationDate: allTime.bestDurationDate,
    allTimeBestPaceSecPerKm: allTime.bestPaceSecPerKm,
    allTimeBestPaceDate: allTime.bestPaceDate,
    allTimeTotalSessions: allTime.totalSessions,
  };
}

export function computeCardioPRRecordIds(workouts: ReadonlyArray<CardioWorkout>): Set<string> {
  const prIds = new Set<string>();
  const names = new Set<string>();
  for (const w of workouts) {
    if (w.kind !== 'cardio') continue;
    const key = normalizeExerciseName(w.exerciseName);
    if (key) names.add(key);
  }
  for (const key of names) {
    const history = getCardioExerciseHistoryWithPR(workouts, key);
    for (const entry of history.entries) {
      if (entry.isDistancePR || entry.isDurationPR || entry.isPacePR) {
        for (const id of entry.recordIds) prIds.add(id);
      }
    }
  }
  return prIds;
}
