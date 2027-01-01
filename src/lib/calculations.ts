import { BODY_PARTS, BODY_PART_MAP } from '@/lib/constants';
import { EXERCISE_PROFILES, INDIRECT_SET_FACTOR } from '@/lib/exerciseProfiles';
import type {
  BodyPartId,
  BodyPartStatItem,
  BodyPartStatsResult,
  BuildWorkoutsFromRealtimeResult,
  CalendarBodyPartBadge,
  CalendarDayCell,
  CalendarMonthData,
  ExerciseHistoryResult,
  ExercisePeriodHistoryResult,
  PeriodValue,
  PRCheckResult,
  PreviousSessionResult,
  PreviousSessionSet,
  RealtimeSetRow,
  RealtimeSetValidationResult,
  RectLike,
  SessionHistoryEntry,
  SessionSetDetail,
  SwipeDragState,
  TabId,
  TimerState,
  TutorialPopoverPosition,
  UniqueExerciseSummary,
  ValidationResult,
  WeightSliderBounds,
  Workout,
  WorkoutRecord,
  WorkoutWithMetrics,
} from '@/types/workout';

export { generateBalanceAdvice } from '@/lib/balanceAdvice';

/**
 * Formats a Date object as local YYYY-MM-DD without UTC timezone shift.
 */
export function formatLocalDate(date: Date | number | string): string {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidDateParts(year: number, month1Based: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month1Based) || !Number.isInteger(day)) {
    return false;
  }
  if (month1Based < 1 || month1Based > 12 || day < 1 || day > 31) {
    return false;
  }
  const candidate = new Date(year, month1Based - 1, day, 0, 0, 0, 0);
  return (
    candidate.getFullYear() === year &&
    candidate.getMonth() === month1Based - 1 &&
    candidate.getDate() === day
  );
}

/**
 * Parses YYYY-MM-DD into a local midnight Date. Rejects impossible calendar dates.
 */
export function parseLocalDate(dateStr: unknown): Date {
  if (typeof dateStr !== 'string') return new Date(NaN);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return new Date(NaN);
  const year = Number(match[1]);
  const month1Based = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidDateParts(year, month1Based, day)) return new Date(NaN);
  return new Date(year, month1Based - 1, day, 0, 0, 0, 0);
}

/**
 * Returns whole calendar day difference (dateStrB - dateStrA).
 */
export function daysBetween(dateStrA: string, dateStrB: string): number {
  const a = parseLocalDate(dateStrA);
  const b = parseLocalDate(dateStrB);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return NaN;
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((b.getTime() - a.getTime()) / msPerDay);
}

/**
 * Normalizes exercise names for case-insensitive and whitespace-insensitive matching.
 */
export function normalizeExerciseName(name: unknown): string {
  if (typeof name !== 'string') return '';
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Normalizes text for kana/width/case-insensitive search (NFKC + Katakana -> Hiragana + lowercase).
 */
export function normalizeForSearch(name: unknown): string {
  if (typeof name !== 'string') return '';
  return name
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[\u30A1-\u30F6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .toLowerCase();
}

/**
 * Calculates estimated 1RM using Epley-like formula: weight * (1 + reps / 30).
 */
export function calculateOneRM(weight: number | string, reps: number | string): number {
  const w = Number(weight);
  const r = Number(reps);
  if (!Number.isFinite(w) || !Number.isFinite(r) || w <= 0 || r <= 0) {
    return 0;
  }
  return Math.round(w * (1 + r / 30) * 10) / 10;
}

/**
 * Calculates session total volume: weight * reps * sets.
 */
export function calculateVolume(
  weight: number | string,
  reps: number | string,
  sets: number | string
): number {
  const w = Number(weight);
  const r = Number(reps);
  const s = Number(sets);
  if (!Number.isFinite(w) || !Number.isFinite(r) || !Number.isFinite(s) || w <= 0 || r <= 0 || s <= 0) {
    return 0;
  }
  return Math.round(w * r * s * 10) / 10;
}

function isWorkoutLike(item: unknown): item is WorkoutRecord {
  return Boolean(item && typeof item === 'object' && !Array.isArray(item));
}

function compareOrderPaths(
  a: readonly number[] | undefined,
  b: readonly number[] | undefined
): number {
  const pathA = a ?? [];
  const pathB = b ?? [];
  const len = Math.max(pathA.length, pathB.length);
  for (let i = 0; i < len; i += 1) {
    const va = i < pathA.length ? pathA[i] : -1;
    const vb = i < pathB.length ? pathB[i] : -1;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export function sortWorkoutsChronological<T extends WorkoutRecord>(workouts: ReadonlyArray<T>): T[];
export function sortWorkoutsChronological(workouts: ReadonlyArray<unknown>): WorkoutRecord[];
export function sortWorkoutsChronological(workouts: ReadonlyArray<unknown>): WorkoutRecord[] {
  const safeList = Array.isArray(workouts) ? workouts.filter(isWorkoutLike) : [];
  return [...safeList].sort((a, b) => {
    const dateA = typeof a.date === 'string' ? a.date : '';
    const dateB = typeof b.date === 'string' ? b.date : '';
    if (dateA !== dateB) return dateA < dateB ? -1 : 1;
    const orderA = a.order;
    const orderB = b.order;
    const ca = orderA ? Number(orderA.createdAt) || 0 : Number(a.createdAt) || 0;
    const cb = orderB ? Number(orderB.createdAt) || 0 : Number(b.createdAt) || 0;
    if (ca !== cb) return ca - cb;
    const originA = orderA ? String(orderA.originId || '') : String(a.id || '');
    const originB = orderB ? String(orderB.originId || '') : String(b.id || '');
    if (originA !== originB) return originA.localeCompare(originB);
    const pathCmp = compareOrderPaths(orderA?.path, orderB?.path);
    if (pathCmp !== 0) return pathCmp;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

export function sortWorkoutsNewestFirst<T extends WorkoutRecord>(workouts: ReadonlyArray<T>): T[] {
  return sortWorkoutsChronological(workouts).reverse();
}

/**
 * Returns chronological exercise session entries (aggregated per date) enriched with 1RM, volume, and PR flags.
 */
export function getExerciseHistoryWithPR(
  workouts: ReadonlyArray<Workout>,
  exerciseName: string
): ExerciseHistoryResult {
  const key = normalizeExerciseName(exerciseName);
  if (!key) {
    return {
      entries: [],
      bestOneRM: 0,
      bestOneRMDate: null,
      bestVolume: 0,
      bestVolumeDate: null,
      latestEntry: null,
      totalSessions: 0,
    };
  }

  const filtered = sortWorkoutsChronological(workouts).filter(
    (w) => normalizeExerciseName(w.exerciseName) === key
  );

  const groupedByDate: Workout[][] = [];
  const byDateMap = new Map<string, Workout[]>();
  for (const w of filtered) {
    const dateKey = typeof w.date === 'string' ? w.date.trim() : '';
    let list = byDateMap.get(dateKey);
    if (!list) {
      list = [];
      byDateMap.set(dateKey, list);
      groupedByDate.push(list);
    }
    list.push(w);
  }

  let maxOneRM = 0;
  let maxVolume = 0;
  let bestOneRMDate: string | null = null;
  let bestVolumeDate: string | null = null;

  const entries: SessionHistoryEntry[] = groupedByDate.map((dayRecords, index) => {
    let topRecord = dayRecords[0];
    let sessionOneRM = 0;
    let sessionVolume = 0;
    let totalSets = 0;
    const memoSeen = new Set<string>();
    const memos: string[] = [];
    const setDetails: SessionSetDetail[] = [];
    const recordIds: string[] = [];

    for (const r of dayRecords) {
      const sets = Math.max(1, Math.round(Number(r.sets) || 1));
      const oneRM = calculateOneRM(r.weight, r.reps);
      const volume = calculateVolume(r.weight, r.reps, sets);

      sessionVolume = Math.round((sessionVolume + volume) * 10) / 10;
      totalSets += sets;
      recordIds.push(r.id);
      setDetails.push({
        id: r.id,
        weight: r.weight,
        reps: r.reps,
        sets,
        oneRM,
        volume,
      });

      const topOneRM = calculateOneRM(topRecord.weight, topRecord.reps);
      if (
        oneRM > topOneRM ||
        (oneRM === topOneRM &&
          (Number(r.weight) > Number(topRecord.weight) ||
            (Number(r.weight) === Number(topRecord.weight) && Number(r.reps) > Number(topRecord.reps))))
      ) {
        topRecord = r;
      }
      if (oneRM > sessionOneRM) {
        sessionOneRM = oneRM;
      }

      const m = typeof r.memo === 'string' ? r.memo.trim() : '';
      if (m && !memoSeen.has(m)) {
        memoSeen.add(m);
        memos.push(m);
      }
    }

    const isFirstRecord = index === 0;
    const isOneRMPR = index > 0 && sessionOneRM > maxOneRM && sessionOneRM > 0;
    const isVolumePR = index > 0 && sessionVolume > maxVolume && sessionVolume > 0;
    const oneRMDelta = index > 0 ? Math.round((sessionOneRM - maxOneRM) * 10) / 10 : 0;
    const volumeDelta = index > 0 ? Math.round((sessionVolume - maxVolume) * 10) / 10 : 0;

    if (sessionOneRM > maxOneRM) {
      maxOneRM = sessionOneRM;
      bestOneRMDate = topRecord.date;
    }
    if (sessionVolume > maxVolume) {
      maxVolume = sessionVolume;
      bestVolumeDate = topRecord.date;
    }

    return {
      ...topRecord,
      id: topRecord.id,
      weight: topRecord.weight,
      reps: topRecord.reps,
      sets: totalSets,
      memo: memos.join(' / '),
      oneRM: sessionOneRM,
      volume: sessionVolume,
      recordIds,
      setDetails,
      isMultiWeight: dayRecords.length > 1,
      isFirstRecord,
      isOneRMPR,
      isVolumePR,
      oneRMDelta,
      volumeDelta,
    };
  });

  return {
    entries,
    bestOneRM: maxOneRM,
    bestOneRMDate,
    bestVolume: maxVolume,
    bestVolumeDate,
    latestEntry: entries.length > 0 ? entries[entries.length - 1] : null,
    totalSessions: entries.length,
  };
}

/**
 * Computes all workout record IDs belonging to PR sessions across every exercise in a single O(N log N) pass.
 */
export function computeAllPRRecordIds(workouts: ReadonlyArray<Workout>): Set<string> {
  const prIds = new Set<string>();
  const sorted = sortWorkoutsChronological(workouts);
  if (sorted.length === 0) return prIds;

  const byExercise = new Map<string, Map<string, Workout[]>>();
  for (const w of sorted) {
    const exKey = normalizeExerciseName(w.exerciseName);
    if (!exKey) continue;
    let dateMap = byExercise.get(exKey);
    if (!dateMap) {
      dateMap = new Map<string, Workout[]>();
      byExercise.set(exKey, dateMap);
    }
    const dateKey = typeof w.date === 'string' ? w.date.trim() : '';
    let dayList = dateMap.get(dateKey);
    if (!dayList) {
      dayList = [];
      dateMap.set(dateKey, dayList);
    }
    dayList.push(w);
  }

  for (const dateMap of byExercise.values()) {
    let maxOneRM = 0;
    let maxVolume = 0;
    let sessionIndex = 0;

    for (const dayRecords of dateMap.values()) {
      let sessionOneRM = 0;
      let sessionVolume = 0;
      for (const r of dayRecords) {
        const sets = Math.max(1, Math.round(Number(r.sets) || 1));
        const oneRM = calculateOneRM(r.weight, r.reps);
        const volume = calculateVolume(r.weight, r.reps, sets);
        sessionVolume = Math.round((sessionVolume + volume) * 10) / 10;
        if (oneRM > sessionOneRM) {
          sessionOneRM = oneRM;
        }
      }

      const isOneRMPR = sessionIndex > 0 && sessionOneRM > maxOneRM && sessionOneRM > 0;
      const isVolumePR = sessionIndex > 0 && sessionVolume > maxVolume && sessionVolume > 0;
      if (isOneRMPR || isVolumePR) {
        for (const r of dayRecords) {
          prIds.add(r.id);
        }
      }

      if (sessionOneRM > maxOneRM) {
        maxOneRM = sessionOneRM;
      }
      if (sessionVolume > maxVolume) {
        maxVolume = sessionVolume;
      }
      sessionIndex += 1;
    }
  }

  return prIds;
}

/**
 * Filters exercise PR history by shared period window while tracking both period highs and all-time PRs.
 */
export function getExerciseHistoryForPeriod(
  workouts: ReadonlyArray<Workout>,
  exerciseName: string,
  period: PeriodValue = 'all',
  referenceDate?: Date | number | string
): ExercisePeriodHistoryResult {
  const allTime = getExerciseHistoryWithPR(workouts, exerciseName);
  const entries = filterWorkoutsByPeriod(allTime.entries, period, referenceDate);

  let bestOneRM = 0;
  let bestOneRMDate: string | null = null;
  let bestVolume = 0;
  let bestVolumeDate: string | null = null;

  for (const entry of entries) {
    if (entry.oneRM > bestOneRM) {
      bestOneRM = entry.oneRM;
      bestOneRMDate = entry.date;
    }
    if (entry.volume > bestVolume) {
      bestVolume = entry.volume;
      bestVolumeDate = entry.date;
    }
  }

  return {
    period: period ?? 'all',
    entries,
    bestOneRM,
    bestOneRMDate,
    bestVolume,
    bestVolumeDate,
    latestEntry: entries.length > 0 ? entries[entries.length - 1] : null,
    totalSessions: entries.length,
    allTimeBestOneRM: allTime.bestOneRM,
    allTimeBestOneRMDate: allTime.bestOneRMDate,
    allTimeBestVolume: allTime.bestVolume,
    allTimeBestVolumeDate: allTime.bestVolumeDate,
    allTimeTotalSessions: allTime.totalSessions,
  };
}

/**
 * Returns the most recent workout for the same exercise (optionally excluding an ID).
 */
export function getPreviousRecord(
  workouts: ReadonlyArray<Workout>,
  exerciseName: string,
  excludeId?: string | null
): WorkoutWithMetrics | null {
  const key = normalizeExerciseName(exerciseName);
  if (!key) return null;

  const ordered = sortWorkoutsNewestFirst(workouts);
  const match = ordered.find(
    (w) => normalizeExerciseName(w.exerciseName) === key && (!excludeId || w.id !== excludeId)
  );
  if (!match) return null;

  return {
    ...match,
    oneRM: calculateOneRM(match.weight, match.reps),
    volume: calculateVolume(match.weight, match.reps, match.sets),
  };
}

/**
 * Evaluates whether a candidate workout beats existing records for the same exercise.
 */
export function evaluateNewRecordPR(
  existingWorkouts: ReadonlyArray<Workout>,
  candidate: Partial<Workout> | null | undefined
): PRCheckResult {
  const key = normalizeExerciseName(candidate?.exerciseName);
  const oneRM = calculateOneRM(candidate?.weight ?? 0, candidate?.reps ?? 0);
  const volume = calculateVolume(candidate?.weight ?? 0, candidate?.reps ?? 0, candidate?.sets ?? 0);

  if (!key) {
    return {
      hasHistory: false,
      isOneRMPR: false,
      isVolumePR: false,
      oneRM,
      volume,
      prevBestOneRM: 0,
      prevBestVolume: 0,
      oneRMDelta: 0,
      volumeDelta: 0,
    };
  }

  const filtered = (Array.isArray(existingWorkouts) ? existingWorkouts : []).filter(
    (w) => w && typeof w === 'object' && (!candidate?.id || w.id !== candidate.id)
  );
  const history = getExerciseHistoryWithPR(filtered, candidate?.exerciseName ?? '');
  const hasHistory = history.totalSessions > 0;
  const prevBestOneRM = history.bestOneRM;
  const prevBestVolume = history.bestVolume;

  const isOneRMPR = hasHistory && oneRM > prevBestOneRM && oneRM > 0;
  const isVolumePR = hasHistory && volume > prevBestVolume && volume > 0;

  return {
    hasHistory,
    isOneRMPR,
    isVolumePR,
    oneRM,
    volume,
    prevBestOneRM,
    prevBestVolume,
    oneRMDelta: hasHistory ? Math.round((oneRM - prevBestOneRM) * 10) / 10 : 0,
    volumeDelta: hasHistory ? Math.round((volume - prevBestVolume) * 10) / 10 : 0,
  };
}

/**
 * Evaluates whether a newly completed workout session (single or multi-weight sets)
 * beats prior session records for the same exercise.
 */
export function evaluateSessionPR(
  existingWorkouts: ReadonlyArray<Workout>,
  newRecords: ReadonlyArray<Partial<Workout>>
): PRCheckResult {
  const incoming = (Array.isArray(newRecords) ? newRecords : []).filter(isWorkoutLike);
  if (incoming.length === 0) {
    return {
      hasHistory: false,
      isOneRMPR: false,
      isVolumePR: false,
      oneRM: 0,
      volume: 0,
      prevBestOneRM: 0,
      prevBestVolume: 0,
      oneRMDelta: 0,
      volumeDelta: 0,
    };
  }

  const targetDate = incoming[0].date;
  const exerciseName = incoming[0].exerciseName;
  const newIds = new Set(incoming.map((r) => r.id).filter(Boolean));
  const base = (Array.isArray(existingWorkouts) ? existingWorkouts : []).filter(
    (w) => w && typeof w === 'object' && (!w.id || !newIds.has(w.id))
  );

  const combinedHistory = getExerciseHistoryWithPR([...base, ...incoming], exerciseName);
  const targetEntry = combinedHistory.entries.find((e) => e.date === targetDate);
  const priorEntries = combinedHistory.entries.filter((e) => e.date < targetDate);
  const hasHistory = priorEntries.length > 0;
  const prevBestOneRM = hasHistory ? Math.max(...priorEntries.map((e) => e.oneRM)) : 0;
  const prevBestVolume = hasHistory ? Math.max(...priorEntries.map((e) => e.volume)) : 0;
  const oneRM = targetEntry ? targetEntry.oneRM : 0;
  const volume = targetEntry ? targetEntry.volume : 0;

  return {
    hasHistory,
    isOneRMPR: Boolean(hasHistory && oneRM > prevBestOneRM && oneRM > 0),
    isVolumePR: Boolean(hasHistory && volume > prevBestVolume && volume > 0),
    oneRM,
    volume,
    prevBestOneRM,
    prevBestVolume,
    oneRMDelta: hasHistory ? Math.round((oneRM - prevBestOneRM) * 10) / 10 : 0,
    volumeDelta: hasHistory ? Math.round((volume - prevBestVolume) * 10) / 10 : 0,
  };
}

/**
 * Lists unique exercises sorted by most recent date, then session count.
 */
export function getUniqueExercises(workouts: ReadonlyArray<Workout>): UniqueExerciseSummary[] {
  const map = new Map<string, UniqueExerciseSummary>();
  const sorted = sortWorkoutsChronological(workouts);

  for (const w of sorted) {
    const key = normalizeExerciseName(w.exerciseName);
    if (!key) continue;
    const oneRM = calculateOneRM(w.weight, w.reps);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        name: w.exerciseName.trim(),
        bodyPart: w.bodyPart,
        count: 1,
        lastDate: w.date,
        bestOneRM: oneRM,
      });
    } else {
      existing.name = w.exerciseName.trim();
      existing.bodyPart = w.bodyPart;
      existing.count += 1;
      if (w.date >= existing.lastDate) {
        existing.lastDate = w.date;
      }
      if (oneRM > existing.bestOneRM) {
        existing.bestOneRM = oneRM;
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.lastDate !== b.lastDate) return a.lastDate > b.lastDate ? -1 : 1;
    if (a.count !== b.count) return b.count - a.count;
    return a.name.localeCompare(b.name, 'ja');
  });
}

/**
 * Filters workouts by period ('all' or number of days inclusive of referenceDate).
 */
export function filterWorkoutsByPeriod<T extends { date?: unknown }>(
  workouts: ReadonlyArray<T>,
  period: PeriodValue | null | undefined,
  referenceDate?: Date | number | string
): T[] {
  const list = Array.isArray(workouts) ? workouts.filter((w): w is T => Boolean(w && typeof w === 'object')) : [];
  if (period === 'all' || period === null || period === undefined) {
    return [...list];
  }

  const days = Number(period);
  if (!Number.isFinite(days) || days <= 0) {
    return [...list];
  }

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate ?? Date.now());
  const refMidnight = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const cutoff = new Date(refMidnight);
  cutoff.setDate(cutoff.getDate() - (days - 1));
  const cutoffStr = formatLocalDate(cutoff);
  const refStr = formatLocalDate(refMidnight);

  return list.filter((w) => typeof w.date === 'string' && w.date >= cutoffStr && w.date <= refStr);
}

const exerciseProfiles = new Map(
  EXERCISE_PROFILES.flatMap((profile) =>
    [profile.name, ...profile.aliases].map((name) => [normalizeForSearch(name), profile] as const)
  )
);

export function matchExercise(w: Workout) {
  const profile = exerciseProfiles.get(normalizeForSearch(w.exerciseName));
  return profile?.primaryPart === w.bodyPart ? profile : undefined;
}

function createPartAccumulator(part: (typeof BODY_PARTS)[number]) {
  return {
    id: part.id,
    label: part.label,
    color: part.color,
    sets: 0,
    volume: 0,
    sessions: 0,
    indirectSets: 0,
    directDates: new Set<string>(),
    involvedDates: new Set<string>(),
    lastDirectDate: null as string | null,
    lastInvolvedDate: null as string | null,
  };
}

export function calculateBodyPartStats(
  workouts: ReadonlyArray<Workout>,
  period?: PeriodValue,
  referenceDate: Date | number | string = new Date()
): BodyPartStatsResult {
  const today = typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate)
    ? referenceDate : formatLocalDate(referenceDate);
  const cutoff = parseLocalDate(today);
  if (typeof period === 'number') cutoff.setDate(cutoff.getDate() - period + 1);
  const start = typeof period === 'number' ? formatLocalDate(cutoff) : '';
  const accum = new Map(BODY_PARTS.map((part) => [part.id, createPartAccumulator(part)]));
  const trainingDates = new Set<string>();
  const unclassified = new Set<string>();
  let firstDate: string | null = null;
  let totalWorkouts = 0;
  let totalSets = 0;
  let totalVolume = 0;
  let pushSets = 0;
  let pullSets = 0;
  let bodyweightSets = 0;

  for (const w of workouts) {
    const part = accum.get(w?.bodyPart);
    if (!part || !w.date || w.date > today || !(w.sets > 0)) continue;
    const sets = Number(w.sets);
    const inPeriod = w.date >= start;
    if (!firstDate || w.date < firstDate) firstDate = w.date;
    if (!part.lastDirectDate || w.date > part.lastDirectDate) part.lastDirectDate = w.date;
    if (!part.lastInvolvedDate || w.date > part.lastInvolvedDate) part.lastInvolvedDate = w.date;

    const matched = matchExercise(w);
    // Recency includes older records, while counts and distinct days only cover the selected period.
    for (const id of matched?.secondaryParts ?? []) {
      const secondary = accum.get(id)!;
      if (!secondary.lastInvolvedDate || w.date > secondary.lastInvolvedDate) secondary.lastInvolvedDate = w.date;
      if (inPeriod) {
        secondary.indirectSets += sets * INDIRECT_SET_FACTOR;
        secondary.involvedDates.add(w.date);
      }
    }
    if (!inPeriod) continue;

    trainingDates.add(w.date);
    part.directDates.add(w.date);
    part.involvedDates.add(w.date);
    part.sets += sets;
    part.sessions++;
    totalWorkouts++;
    totalSets += sets;
    const volume = calculateVolume(w.weight, w.reps, sets);
    part.volume = Math.round((part.volume + volume) * 10) / 10;
    totalVolume = Math.round((totalVolume + volume) * 10) / 10;
    if (w.weight === 0) bodyweightSets += sets;
    if (!matched) unclassified.add(w.bodyPart + '/' + normalizeForSearch(w.exerciseName));
    const pattern = matched?.movementPattern;
    if (pattern === 'horizontalPush' || pattern === 'verticalPush') pushSets += sets;
    if (pattern === 'horizontalPull' || pattern === 'verticalPull') pullSets += sets;
  }

  const historyDays = firstDate ? daysBetween(firstDate, today) + 1 : 0;
  const averagingDays = Math.max(7, typeof period === 'number' ? Math.min(period, historyDays) : historyDays);
  const parts: BodyPartStatItem[] = Array.from(accum.values(), ({ directDates, involvedDates, ...part }) => {
    const adjustedSets = part.sets + part.indirectSets;
    return {
      ...part,
      adjustedSets,
      weeklyDirectSets: part.sets * 7 / averagingDays,
      weeklyIndirectSets: part.indirectSets * 7 / averagingDays,
      weeklyAdjustedSets: adjustedSets * 7 / averagingDays,
      trainingDays: directDates.size,
      involvedDays: involvedDates.size,
      daysSinceDirect: part.lastDirectDate ? daysBetween(part.lastDirectDate, today) : null,
      daysSinceInvolved: part.lastInvolvedDate ? daysBetween(part.lastInvolvedDate, today) : null,
      setsShare: totalSets > 0 ? Math.round((part.sets / totalSets) * 1000) / 10 : 0,
      volumeShare: totalVolume > 0 ? Math.round((part.volume / totalVolume) * 1000) / 10 : 0,
    };
  });

  return {
    period, totalWorkouts, totalSets, totalVolume, parts, historyDays, averagingDays,
    trainingDays: trainingDates.size,
    bodyweightSets,
    unclassifiedExercises: unclassified.size,
    pushSets,
    pullSets,
  };
}

export function getBodyPartLabel(id: string): string {
  return id in BODY_PART_MAP ? BODY_PART_MAP[id as BodyPartId].label : id;
}

/**
 * Builds monthly calendar grid data and summary stats for a given year and 0-based monthIndex.
 */
export function buildCalendarMonthData(
  workouts: ReadonlyArray<WorkoutRecord>,
  year: number,
  monthIndex: number,
  todayDate?: Date | number | string
): CalendarMonthData {
  const refToday = todayDate instanceof Date ? todayDate : new Date(todayDate ?? Date.now());
  const todayStr = formatLocalDate(refToday);

  const byDate = new Map<
    string,
    {
      count: number;
      totalSets: number;
      totalVolume: number;
      cardioMinutes: number;
      cardioMeters: number;
      hasCardio: boolean;
      bodyPartSet: Set<BodyPartId>;
    }
  >();

  for (const w of workouts || []) {
    if (!w || typeof w.date !== 'string') continue;
    let entry = byDate.get(w.date);
    if (!entry) {
      entry = {
        count: 0,
        totalSets: 0,
        totalVolume: 0,
        cardioMinutes: 0,
        cardioMeters: 0,
        hasCardio: false,
        bodyPartSet: new Set<BodyPartId>(),
      };
      byDate.set(w.date, entry);
    }
    entry.count += 1;
    if (w.kind === 'cardio') {
      entry.hasCardio = true;
      entry.cardioMinutes += w.durationMinutes ?? 0;
      entry.cardioMeters += w.distanceMeters ?? 0;
      continue;
    }
    const sets = Math.max(0, Number(w.sets) || 0);
    const volume = calculateVolume(w.weight, w.reps, sets);
    entry.totalSets += sets;
    entry.totalVolume = Math.round((entry.totalVolume + volume) * 10) / 10;
    if (w.bodyPart && BODY_PART_MAP[w.bodyPart]) {
      entry.bodyPartSet.add(w.bodyPart);
    }
  }

  const firstOfMonth = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const lastOfMonth = new Date(year, monthIndex + 1, 0, 0, 0, 0, 0);

  const startDate = new Date(firstOfMonth);
  startDate.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());

  const endDate = new Date(lastOfMonth);
  endDate.setDate(lastOfMonth.getDate() + (6 - lastOfMonth.getDay()));

  const cells: CalendarDayCell[] = [];
  let trainedDaysCount = 0;
  let monthTotalWorkouts = 0;
  let monthTotalSets = 0;
  let monthCardioMinutes = 0;
  let monthCardioMeters = 0;

  const cursor = new Date(startDate);
  while (cursor <= endDate) {
    const dateStr = formatLocalDate(cursor);
    const inCurrentMonth = cursor.getFullYear() === year && cursor.getMonth() === monthIndex;
    const dayStats = byDate.get(dateStr);

    const count = dayStats ? dayStats.count : 0;
    const totalSets = dayStats ? dayStats.totalSets : 0;
    const totalVolume = dayStats ? dayStats.totalVolume : 0;
    const cardioMinutes = dayStats?.cardioMinutes ?? 0;
    const cardioMeters = dayStats?.cardioMeters ?? 0;
    const bodyParts: CalendarBodyPartBadge[] = dayStats
      ? BODY_PARTS.filter((bp) => dayStats.bodyPartSet.has(bp.id)).map((bp) => ({
          id: bp.id,
          label: bp.label,
          color: bp.color,
        }))
      : [];

    if (inCurrentMonth) {
      if (count > 0) trainedDaysCount += 1;
      monthTotalWorkouts += count;
      monthTotalSets += totalSets;
      monthCardioMinutes += cardioMinutes;
      monthCardioMeters += cardioMeters;
    }

    cells.push({
      dateStr,
      day: cursor.getDate(),
      inCurrentMonth,
      isToday: dateStr === todayStr,
      count,
      totalSets,
      totalVolume,
      cardioMinutes,
      cardioMeters,
      hasCardio: dayStats?.hasCardio ?? false,
      bodyParts,
    });

    cursor.setDate(cursor.getDate() + 1);
  }

  return {
    year,
    monthIndex,
    monthLabel: `${year}年${monthIndex + 1}月`,
    trainedDaysCount,
    monthTotalWorkouts,
    monthTotalSets,
    monthCardioMinutes,
    monthCardioMeters,
    cells,
  };
}

export interface EvaluateSwipeParams {
  dx: number;
  dy: number;
  durationMs?: number | null;
  currentTab: TabId;
  tabOrder?: readonly TabId[];
  stageWidth?: number;
  lockedHorizontal?: boolean;
  minDistancePx?: number;
  flickDistancePx?: number;
  flickVelocityPxPerMs?: number;
  horizontalRatio?: number;
  maxDurationMs?: number;
}

/**
 * Evaluates whether a touch gesture qualifies as a horizontal tab swipe.
 */
export function evaluateSwipeNavigation({
  dx,
  dy,
  durationMs,
  currentTab,
  tabOrder,
  stageWidth = 0,
  lockedHorizontal = false,
  minDistancePx = 42,
  flickDistancePx = 28,
  flickVelocityPxPerMs = 0.28,
  horizontalRatio = 1.2,
  maxDurationMs = 1200,
}: EvaluateSwipeParams): TabId | null {
  const order: readonly TabId[] =
    Array.isArray(tabOrder) && tabOrder.length > 0 ? tabOrder : ['record', 'growth', 'balance', 'history'];
  const currentIndex = order.indexOf(currentTab);
  if (currentIndex === -1) return null;

  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  const hasDuration = durationMs !== undefined && durationMs !== null;
  if (hasDuration && (!Number.isFinite(durationMs) || durationMs < 0)) {
    return null;
  }

  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (!lockedHorizontal && absX < absY * horizontalRatio) return null;

  const commitDistancePx =
    stageWidth > 0 ? Math.max(minDistancePx * 1.8, Math.round(stageWidth * 0.28)) : Math.max(minDistancePx * 1.8, 100);

  const isDeliberateDrag = absX >= commitDistancePx;
  const isDistanceSwipe = absX >= minDistancePx && (!hasDuration || durationMs <= maxDurationMs);
  const isFastFlick =
    hasDuration &&
    durationMs !== null &&
    durationMs > 0 &&
    durationMs <= maxDurationMs &&
    absX >= flickDistancePx &&
    absX / durationMs >= flickVelocityPxPerMs;

  if (!isDeliberateDrag && !isDistanceSwipe && !isFastFlick) {
    return null;
  }

  const nextIndex = dx < 0 ? currentIndex + 1 : currentIndex - 1;
  if (nextIndex < 0 || nextIndex >= order.length) return null;

  return order[nextIndex];
}

export interface ComputeSwipeDragParams {
  dx: number;
  dy?: number;
  currentTab: TabId;
  tabOrder?: readonly TabId[];
  stageWidth: number;
  gapPx?: number;
  edgeResistance?: number;
  maxEdgePull?: number;
}

/**
 * Computes pixel offsets for finger-following horizontal tab swipe drags.
 */
export function computeSwipeDragState({
  dx,
  currentTab,
  tabOrder,
  stageWidth,
  gapPx = 16,
  edgeResistance = 0.25,
  maxEdgePull = 48,
}: ComputeSwipeDragParams): SwipeDragState {
  const order: readonly TabId[] =
    Array.isArray(tabOrder) && tabOrder.length > 0 ? tabOrder : ['record', 'growth', 'balance', 'history'];
  const stride = Math.max(1, Number(stageWidth) || 0) + gapPx;
  const currentIndex = order.indexOf(currentTab);

  if (currentIndex === -1 || !Number.isFinite(dx) || dx === 0) {
    return {
      direction: 0,
      neighborTab: null,
      currentOffsetPx: 0,
      neighborOffsetPx: null,
      stride,
    };
  }

  const direction: -1 | 1 = dx < 0 ? -1 : 1;
  const neighborIndex = currentIndex - direction;

  if (neighborIndex >= 0 && neighborIndex < order.length) {
    const currentOffsetPx = Math.max(-stride, Math.min(stride, Math.round(dx * 10) / 10));
    const neighborOffsetPx = Math.round((currentOffsetPx + (direction < 0 ? stride : -stride)) * 10) / 10;
    return {
      direction,
      neighborTab: order[neighborIndex],
      currentOffsetPx,
      neighborOffsetPx,
      stride,
    };
  }

  const resisted = dx * edgeResistance;
  const currentOffsetPx = Math.max(-maxEdgePull, Math.min(maxEdgePull, Math.round(resisted * 10) / 10));
  return {
    direction,
    neighborTab: null,
    currentOffsetPx,
    neighborOffsetPx: null,
    stride,
  };
}

export interface TutorialPopoverParams {
  targetRect: RectLike | null | undefined;
  cardWidth: number;
  cardHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  margin?: number;
  gap?: number;
  safeTop?: number;
  safeBottom?: number;
}

/**
 * Computes viewport-clamped spotlight and popover coordinates for the onboarding walkthrough.
 */
export function computeTutorialPopoverPosition({
  targetRect,
  cardWidth,
  cardHeight,
  viewportWidth,
  viewportHeight,
  margin = 12,
  gap = 14,
  safeTop = 4,
  safeBottom = 4,
}: TutorialPopoverParams): TutorialPopoverPosition {
  const vw = Math.max(200, Number(viewportWidth) || 390);
  const vh = Math.max(200, Number(viewportHeight) || 844);
  const cw = Math.min(vw - margin * 2, Math.max(180, Number(cardWidth) || 320));
  const ch = Math.max(120, Number(cardHeight) || 200);

  const minSpotTop = Math.max(4, Math.round(safeTop));
  const maxSpotBottom = Math.max(minSpotTop + 8, Math.round(vh - Math.max(4, safeBottom)));

  const pad = 6;
  const rawLeft = (targetRect ? targetRect.left : vw / 2) - pad;
  const rawTop = (targetRect ? targetRect.top : vh / 2) - pad;
  const rawRight = (targetRect ? targetRect.right : vw / 2) + pad;
  const rawBottom = (targetRect ? targetRect.bottom : vh / 2) + pad;

  const spotLeft = Math.max(4, Math.min(vw - 8, Math.round(rawLeft)));
  const spotTop = Math.max(minSpotTop, Math.min(maxSpotBottom - 8, Math.round(rawTop)));
  const spotRight = Math.max(spotLeft + 8, Math.min(vw - 4, Math.round(rawRight)));
  const spotBottom = Math.max(spotTop + 8, Math.min(maxSpotBottom, Math.round(rawBottom)));
  const spotlight = {
    top: spotTop,
    left: spotLeft,
    width: spotRight - spotLeft,
    height: spotBottom - spotTop,
  };

  const targetCenterX = spotLeft + spotlight.width / 2;
  const maxLeft = Math.max(margin, vw - cw - margin);
  let left = Math.round(Math.max(margin, Math.min(maxLeft, targetCenterX - cw / 2)));

  const minTop = Math.max(margin, minSpotTop);
  const maxBottom = Math.max(minTop + ch, vh - Math.max(margin, Math.round(safeBottom)));

  let top: number;
  if (spotBottom + gap + ch <= maxBottom) {
    top = Math.round(spotBottom + gap);
  } else if (spotTop - gap - ch >= minTop) {
    top = Math.round(spotTop - gap - ch);
  } else if (spotRight + gap + cw <= vw - margin) {
    left = Math.round(spotRight + gap);
    top = Math.round(Math.max(minTop, Math.min(maxBottom - ch, spotTop + (spotlight.height - ch) / 2)));
  } else if (spotLeft - gap - cw >= margin) {
    left = Math.round(spotLeft - gap - cw);
    top = Math.round(Math.max(minTop, Math.min(maxBottom - ch, spotTop + (spotlight.height - ch) / 2)));
  } else {
    top = Math.round(Math.max(minTop, maxBottom - ch));
  }

  return { top, left, spotlight };
}

/**
 * Parses a strict positive integer (>= 1). Rejects decimals, scientific notation, zero, and negatives.
 */
export function parseStrictPositiveInt(rawValue: unknown): number | null {
  if (typeof rawValue === 'number') {
    return Number.isInteger(rawValue) && rawValue >= 1 ? rawValue : null;
  }
  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
}

/**
 * Validates workout form inputs strictly before saving.
 */
export function validateWorkoutInput({
  date,
  exerciseName,
  weightRaw,
  repsRaw,
  setsRaw,
}: {
  date: unknown;
  exerciseName: unknown;
  weightRaw: unknown;
  repsRaw: unknown;
  setsRaw: unknown;
}): ValidationResult {
  if (!date || typeof date !== 'string' || !date.trim()) {
    return { valid: false, field: 'date', error: '日付を入力してください。' };
  }
  const trimmedName = typeof exerciseName === 'string' ? exerciseName.trim() : '';
  if (!trimmedName) {
    return { valid: false, field: 'exerciseName', error: '種目名を入力または選択してください。' };
  }
  const weightStr = weightRaw === undefined || weightRaw === null ? '' : String(weightRaw).trim();
  const weight = weightStr !== '' && typeof weightRaw !== 'boolean' ? Number(weightStr) : NaN;
  if (!Number.isFinite(weight) || weight < 0) {
    return { valid: false, field: 'weight', error: '重量は0以上の数値を入力してください（自重は0）。' };
  }
  const reps = parseStrictPositiveInt(repsRaw);
  if (reps === null) {
    return { valid: false, field: 'reps', error: '回数は1以上の整数を入力してください。' };
  }
  const sets = parseStrictPositiveInt(setsRaw);
  if (sets === null) {
    return { valid: false, field: 'sets', error: 'セット数は1以上の整数を入力してください。' };
  }
  return {
    valid: true,
    value: {
      date: date.trim(),
      exerciseName: trimmedName,
      weight,
      reps,
      sets,
    },
  };
}

/**
 * Expands the most recent session date for an exercise into individual set objects.
 */
export function getPreviousSessionSets(
  workouts: ReadonlyArray<Workout>,
  exerciseName: string,
  throughDate?: string,
  excludeId?: string | null
): PreviousSessionResult | null {
  const key = normalizeExerciseName(exerciseName);
  if (!key) return null;

  const matching = sortWorkoutsChronological(workouts).filter(
    (w) => w.id !== excludeId && (throughDate === undefined || w.date <= throughDate) &&
      normalizeExerciseName(w.exerciseName) === key
  );
  if (matching.length === 0) return null;

  const latestDate = matching[matching.length - 1].date;
  const sessionEntries = matching.filter((w) => w.date === latestDate);
  const expandedSets: PreviousSessionSet[] = [];

  for (const entry of sessionEntries) {
    const setCount = Math.max(1, Math.min(30, Math.round(Number(entry.sets) || 1)));
    for (let i = 0; i < setCount && expandedSets.length < 30; i += 1) {
      expandedSets.push({
        weight: entry.weight,
        reps: entry.reps,
      });
    }
  }

  if (expandedSets.length === 0) return null;
  return {
    date: latestDate,
    bodyPart: sessionEntries[sessionEntries.length - 1].bodyPart,
    sets: expandedSets,
  };
}

/**
 * Validates a single realtime workout set row.
 */
export function validateRealtimeSet({
  weightRaw,
  repsRaw,
}: {
  weightRaw: unknown;
  repsRaw: unknown;
}): RealtimeSetValidationResult {
  const weightStr = weightRaw === undefined || weightRaw === null ? '' : String(weightRaw).trim();
  const weight = weightStr !== '' && typeof weightRaw !== 'boolean' ? Number(weightStr) : NaN;
  if (!Number.isFinite(weight) || weight < 0) {
    return {
      valid: false,
      field: 'weight',
      error: '完了するセットの重量は0以上の数値を入力してください（自重は0）。',
    };
  }
  const reps = parseStrictPositiveInt(repsRaw);
  if (reps === null) {
    return {
      valid: false,
      field: 'reps',
      error: '完了するセットの回数は1以上の整数を入力してください。',
    };
  }
  return { valid: true, weight, reps };
}

export function formatRealtimeSetValidationError(
  setIndex: number,
  check: Extract<RealtimeSetValidationResult, { valid: false }>
): string {
  const setNo = setIndex + 1;
  if (check.field === 'weight') {
    return `${setNo}セット目の重量は0以上の数値を入力してください（自重は0）。`;
  }
  return `${setNo}セット目の回数は1以上の整数を入力してください。`;
}

/**
 * Builds standard Workout payload records from checked realtime set rows.
 * Merges consecutive identical (weight, reps) sets to keep history/charts clean.
 */
export function buildWorkoutsFromRealtimeSets({
  date,
  bodyPart,
  exerciseName,
  sets,
  memo = '',
}: {
  date: string;
  bodyPart: BodyPartId;
  exerciseName: string;
  sets: ReadonlyArray<RealtimeSetRow>;
  memo?: string;
}): BuildWorkoutsFromRealtimeResult {
  if (!date || typeof date !== 'string' || !date.trim()) {
    return { valid: false, field: 'date', error: '日付を入力してください。' };
  }
  const trimmedName = typeof exerciseName === 'string' ? exerciseName.trim() : '';
  if (!trimmedName) {
    return { valid: false, field: 'exerciseName', error: '種目名を入力または選択してください。' };
  }

  const rows = Array.isArray(sets) ? sets : [];
  const completedEntries: Array<{ row: RealtimeSetRow; index: number }> = [];
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i] && rows[i].completed) {
      completedEntries.push({ row: rows[i], index: i });
    }
  }
  if (completedEntries.length === 0) {
    const firstUnfinishedIdx = rows.findIndex((row) => row && !row.completed);
    return {
      valid: false,
      field: 'completed',
      setIndex: firstUnfinishedIdx >= 0 ? firstUnfinishedIdx : 0,
      error: '完了チェック済みのセットがありません。1セット以上チェックしてから完了してください。',
    };
  }

  const validatedSets: PreviousSessionSet[] = [];
  for (const entry of completedEntries) {
    const check = validateRealtimeSet({
      weightRaw: entry.row.weight,
      repsRaw: entry.row.reps,
    });
    if (!check.valid) {
      return {
        valid: false,
        field: check.field,
        setIndex: entry.index,
        error: formatRealtimeSetValidationError(entry.index, check),
      };
    }
    validatedSets.push({ weight: check.weight, reps: check.reps });
  }

  const trimmedMemo = typeof memo === 'string' ? memo.trim() : '';
  const trimmedDate = date.trim();
  const records: Array<{
    date: string;
    bodyPart: BodyPartId;
    exerciseName: string;
    weight: number;
    reps: number;
    sets: number;
    memo: string;
  }> = [];
  let totalVolume = 0;
  let bestOneRM = 0;

  for (const s of validatedSets) {
    totalVolume = Math.round((totalVolume + s.weight * s.reps) * 10) / 10;
    const oneRM = calculateOneRM(s.weight, s.reps);
    if (oneRM > bestOneRM) bestOneRM = oneRM;

    const prev = records[records.length - 1];
    if (prev && prev.weight === s.weight && prev.reps === s.reps) {
      prev.sets += 1;
    } else {
      records.push({
        date: trimmedDate,
        bodyPart,
        exerciseName: trimmedName,
        weight: s.weight,
        reps: s.reps,
        sets: 1,
        memo: trimmedMemo,
      });
    }
  }

  return {
    valid: true,
    records,
    totalSets: validatedSets.length,
    totalVolume,
    bestOneRM,
  };
}

export function isManualRealtimeSetInput(row: RealtimeSetRow | null | undefined): boolean {
  if (!row) return false;
  return !row.isAutoPrefilled && Boolean(String(row.weight ?? '').trim() || String(row.reps ?? '').trim());
}

export function getManualUnfinishedSetIndices(sets: ReadonlyArray<RealtimeSetRow>): number[] {
  if (!Array.isArray(sets)) return [];
  const indices: number[] = [];
  for (let i = 0; i < sets.length; i += 1) {
    const row = sets[i];
    if (row && !row.completed && isManualRealtimeSetInput(row)) {
      indices.push(i);
    }
  }
  return indices;
}

export function hasUnsavedWorkoutInput(sets: ReadonlyArray<RealtimeSetRow>, memo: string): boolean {
  return Boolean(memo.trim()) || sets.some((row) => row.completed || isManualRealtimeSetInput(row));
}

/**
 * Copies only weight or reps into unfinished rows at matching set indices.
 */
export function applyPreviousSessionField(
  sets: ReadonlyArray<RealtimeSetRow>,
  prevSession: PreviousSessionResult | null | undefined,
  field: 'weight' | 'reps'
): RealtimeSetRow[] {
  const base = Array.isArray(sets) ? sets.map((s) => ({ ...s })) : [];
  if (field !== 'weight' && field !== 'reps') return base;
  if (!prevSession || !Array.isArray(prevSession.sets) || prevSession.sets.length === 0) {
    return base;
  }

  const targetLen = Math.max(base.length, prevSession.sets.length);
  const next: RealtimeSetRow[] = Array.from({ length: targetLen }, (_, idx) =>
    base[idx] ? { ...base[idx] } : { weight: '', reps: '', completed: false }
  );

  for (let i = 0; i < prevSession.sets.length; i += 1) {
    if (next[i].completed) continue;
    const val = prevSession.sets[i][field];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      next[i][field] = String(val);
      delete next[i].isAutoPrefilled;
    }
  }
  return next;
}

/**
 * Builds initial realtime set rows pre-filled with real values from the previous session
 * (or inheriting the preceding set when the previous session had fewer sets).
 */
export function buildInitialRealtimeSets(
  prevSession: PreviousSessionResult | null | undefined,
  defaultCount = 3
): RealtimeSetRow[] {
  const count = Math.max(1, Math.round(Number(defaultCount) || 3));
  if (!prevSession || !Array.isArray(prevSession.sets) || prevSession.sets.length === 0) {
    return Array.from({ length: count }, () => ({
      weight: '',
      reps: '',
      completed: false,
    }));
  }

  const targetLen = Math.max(count, prevSession.sets.length);
  const rows: RealtimeSetRow[] = [];
  for (let i = 0; i < targetLen; i += 1) {
    const refSet = prevSession.sets[i];
    if (refSet) {
      rows.push({
        weight: String(refSet.weight),
        reps: String(refSet.reps),
        completed: false,
      });
    } else if (rows.length > 0) {
      rows.push({
        weight: rows[rows.length - 1].weight,
        reps: rows[rows.length - 1].reps,
        completed: false,
      });
    } else {
      rows.push({ weight: '', reps: '', completed: false });
    }
  }
  return rows;
}

/**
 * Computes initial values when appending a new set row, matching same-index previous set first,
 * then falling back to the immediately preceding row.
 */
export function getNextSetInitialValues(
  currentSets: ReadonlyArray<RealtimeSetRow>,
  prevSession: PreviousSessionResult | null | undefined
): RealtimeSetRow {
  const list = Array.isArray(currentSets) ? currentSets : [];
  const nextIdx = list.length;
  const prevRef =
    prevSession && Array.isArray(prevSession.sets) && prevSession.sets[nextIdx]
      ? prevSession.sets[nextIdx]
      : null;

  if (prevRef) {
    return {
      weight: String(prevRef.weight),
      reps: String(prevRef.reps),
      completed: false,
    };
  }

  if (nextIdx > 0) {
    const prevRow = list[nextIdx - 1];
    const w = prevRow && prevRow.weight !== undefined && prevRow.weight !== null ? String(prevRow.weight).trim() : '';
    const r = prevRow && prevRow.reps !== undefined && prevRow.reps !== null ? String(prevRow.reps).trim() : '';
    if (w !== '' || r !== '') {
      return {
        weight: w,
        reps: r,
        completed: false,
      };
    }
  }

  return { weight: '', reps: '', completed: false };
}

export function getUnsavedSetNumbers(sets: readonly RealtimeSetRow[]): number[] {
  return getManualUnfinishedSetIndices(sets).map(index => index + 1);
}

/**
 * Inherits weight and reps from the immediately preceding set (idx - 1 -> idx).
 */
export function inheritFromPreviousSet(
  sets: ReadonlyArray<RealtimeSetRow>,
  targetIdx: number,
  { onlyIfEmpty = false, markAutoPrefilled = false }: { onlyIfEmpty?: boolean; markAutoPrefilled?: boolean } = {}
): RealtimeSetRow[] {
  if (!Array.isArray(sets)) return [];
  const next = sets.map((s) => ({ ...s }));
  if (targetIdx < 1 || targetIdx >= next.length || next[targetIdx].completed) return next;

  const prev = next[targetIdx - 1];
  const curr = next[targetIdx];
  const prevWeight = prev && prev.weight !== undefined && prev.weight !== null ? String(prev.weight).trim() : '';
  const prevReps = prev && prev.reps !== undefined && prev.reps !== null ? String(prev.reps).trim() : '';
  const currWeight = curr && curr.weight !== undefined && curr.weight !== null ? String(curr.weight).trim() : '';
  const currReps = curr && curr.reps !== undefined && curr.reps !== null ? String(curr.reps).trim() : '';
  const wasCompletelyEmpty = currWeight === '' && currReps === '';
  let changed = false;

  if (prevWeight !== '' && (!onlyIfEmpty || currWeight === '')) {
    curr.weight = prevWeight;
    changed = true;
  }
  if (prevReps !== '' && (!onlyIfEmpty || currReps === '')) {
    curr.reps = prevReps;
    changed = true;
  }
  if ((onlyIfEmpty || markAutoPrefilled) && wasCompletelyEmpty && changed) {
    curr.isAutoPrefilled = true;
  }
  return next;
}

/**
 * Formats weight values with consistent decimal places for slider readouts to avoid digit jitter.
 */
export function formatSliderWeight(rawValue: unknown): string {
  if (rawValue === '' || rawValue === null || rawValue === undefined || typeof rawValue === 'boolean') {
    return '0.0';
  }
  const num = Number(rawValue);
  if (!Number.isFinite(num) || num <= 0) {
    return '0.0';
  }
  const rounded = Math.round(num * 100) / 100;
  if (Math.abs(rounded * 10 - Math.round(rounded * 10)) < 1e-9) {
    return rounded.toFixed(1);
  }
  return rounded.toFixed(2);
}

/**
 * Formats a numeric weight for UI display ('自重' when 0kg, else '<n>kg').
 */
export function formatWeightDisplay(
  weight: number | string,
  formatNumberFn?: (n: number | string) => string
): string {
  const num = Number(weight);
  if (Number.isFinite(num) && num === 0) {
    return '自重';
  }
  const formatted = typeof formatNumberFn === 'function' ? formatNumberFn(weight) : String(weight);
  return `${formatted}kg`;
}

/**
 * Adjusts weight or reps field value cleanly via +/- delta with field-specific bounds.
 */
export function stepSetFieldValue(rawValue: unknown, field: 'weight' | 'reps', delta: number): string {
  const rawStr = rawValue === undefined || rawValue === null ? '' : String(rawValue).trim();
  const numeric = rawStr !== '' ? Number(rawStr) : NaN;
  const base = Number.isFinite(numeric) ? numeric : 0;

  if (field === 'weight') {
    const next = Math.max(0, Math.round((base + (Number(delta) || 0)) * 10) / 10);
    return String(next);
  }

  if (field === 'reps') {
    const next = Math.max(1, Math.round(base) + Math.round(Number(delta) || 0));
    return String(next);
  }

  return rawStr;
}

/**
 * Computes slider min/max/step/value bounds adapted to the current weight.
 */
export function computeWeightSliderBounds(currentWeight: unknown): WeightSliderBounds {
  const num = Number(currentWeight);
  const val = Number.isFinite(num) && num > 0 ? num : 0;
  const max = Math.max(150, Math.ceil((val + 25) / 25) * 25);
  const step = val > 0 && Math.abs(val / 2.5 - Math.round(val / 2.5)) > 1e-6 ? 0.5 : 2.5;
  return {
    min: 0,
    max,
    step,
    value: Math.min(max, Math.max(0, val)),
  };
}

/**
 * Formats whole seconds into MM:SS string.
 */
export function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Computes remaining milliseconds for background-safe timestamp-based countdown.
 */
export function computeTimerRemainingMs(
  timerState: Pick<TimerState, 'status' | 'endTimestamp' | 'remainingMs'> | null | undefined,
  nowMs: number
): number {
  if (!timerState) return 0;
  if (timerState.status === 'running' && typeof timerState.endTimestamp === 'number' && Number.isFinite(timerState.endTimestamp)) {
    return Math.max(0, timerState.endTimestamp - nowMs);
  }
  return Math.max(0, Number(timerState.remainingMs) || 0);
}

/**
 * Applies +/- second adjustment cleanly across running, paused, idle, and finished states.
 */
export function adjustTimerState(timerState: TimerState, deltaSec: number, nowMs: number): TimerState {
  const deltaMs = (Number(deltaSec) || 0) * 1000;

  if (timerState.status === 'running' && typeof timerState.endTimestamp === 'number' && Number.isFinite(timerState.endTimestamp)) {
    const nextRem = Math.max(0, Math.min(3600000, timerState.endTimestamp - nowMs + deltaMs));
    const nextDurSec = Math.max(timerState.durationSec || 15, Math.ceil(nextRem / 1000));
    return {
      ...timerState,
      durationSec: nextDurSec,
      endTimestamp: nowMs + nextRem,
      remainingMs: nextRem,
    };
  }

  if (timerState.status === 'paused') {
    const nextRem = Math.max(5000, Math.min(3600000, (Number(timerState.remainingMs) || 0) + deltaMs));
    const nextDurSec = Math.max(timerState.durationSec || 15, Math.ceil(nextRem / 1000));
    return {
      ...timerState,
      durationSec: nextDurSec,
      remainingMs: nextRem,
    };
  }

  const nextDurSec = Math.max(15, Math.min(3600, Math.round((Number(timerState.durationSec) || 90) + (Number(deltaSec) || 0))));
  return {
    ...timerState,
    status: 'idle',
    durationSec: nextDurSec,
    remainingMs: nextDurSec * 1000,
    endTimestamp: null,
  };
}
