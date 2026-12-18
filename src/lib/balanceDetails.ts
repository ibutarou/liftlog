import { calculateBodyPartStats, filterWorkoutsByPeriod, formatLocalDate, matchExercise, normalizeForSearch, parseLocalDate } from './calculations';
import { BODY_PARTS } from './constants';
import { INDIRECT_SET_FACTOR } from './exerciseProfiles';
import type { BodyPartId, PeriodValue, Workout } from '@/types/workout';

export const movements = {
  horizontalPush: '水平プッシュ', verticalPush: '垂直プッシュ',
  horizontalPull: '水平プル', verticalPull: '垂直プル',
  kneeDominant: '膝主体', hipHinge: 'ヒップヒンジ',
  isolation: '単関節運動', core: '体幹運動', unknown: '未分類',
};

export function balanceDetails(workouts: readonly Workout[], period: PeriodValue, today: string) {
  const date = parseLocalDate(today);
  const history = workouts.filter(w => w.date <= today && w.sets > 0);
  const current = filterWorkoutsByPeriod(history, period, date);
  const exercises = new Map<string, { name: string; sets: number; part: BodyPartId; movement: keyof typeof movements; secondary: readonly BodyPartId[] }>();
  for (const w of current) {
    const profile = matchExercise(w);
    const name = profile?.name ?? w.exerciseName;
    const key = w.bodyPart + '/' + normalizeForSearch(name);
    const entry = exercises.get(key);
    if (entry) entry.sets += w.sets;
    else exercises.set(key, { name, sets: w.sets, part: w.bodyPart, movement: profile?.movementPattern ?? 'unknown', secondary: profile?.secondaryParts ?? [] });
  }
  const rows = [...exercises.values()].sort((a,b) => b.sets - a.sets);
  const groups = Object.entries(movements).map(([key, label]) => {
    const items = rows.filter(row => row.movement === key);
    return { key, label, items, sets: items.reduce((sum, row) => sum + row.sets, 0) };
  });
  function contributions(id: BodyPartId) {
    return rows.filter(row => row.part === id || row.secondary.includes(id))
      .map(row => ({ ...row, adjusted: row.sets * (row.part === id ? 1 : INDIRECT_SET_FACTOR) }))
      .sort((a,b) => b.adjusted - a.adjusted);
  }
  function candidates(id: BodyPartId) {
    const past = history.filter(w => w.bodyPart === id).sort((a,b) => b.date.localeCompare(a.date));
    const names = new Map<string,string>();
    for (const w of past) {
      const key = normalizeForSearch(matchExercise(w)?.name ?? w.exerciseName);
      if (!names.has(key)) names.set(key, w.exerciseName);
      if (names.size === 3) break;
    }
    for (const name of BODY_PARTS.find(p => p.id === id)!.presets) {
      if (!names.has(normalizeForSearch(name))) names.set(normalizeForSearch(name), name);
    }
    return [...names.values()].slice(0,3);
  }
  let previous = null;
  if (period !== 'all') {
    date.setDate(date.getDate() - period);
    const stats = calculateBodyPartStats(history, period, formatLocalDate(date));
    if (stats.historyDays >= period) previous = stats;
  }
  return { groups, contributions, candidates, previous };
}
