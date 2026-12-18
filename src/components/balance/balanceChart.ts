import { formatNumber, formatWeekly } from '@/lib/chartHelpers';
import type { BalanceMetric, BodyPartStatItem } from '@/types/workout';

export const METRIC_LABELS = {
  weeklyAdjusted: '週平均換算',
  sets: '直接セット',
  volume: 'ボリューム',
} satisfies Record<BalanceMetric, string>;

export function buildBalanceChart(parts: BodyPartStatItem[], metric: BalanceMetric) {
  const points = parts.map((part) => {
    if (metric === 'weeklyAdjusted') {
      const value = part.weeklyAdjustedSets;
      const label = `${formatWeekly(value)} set/週`;
      return { part, value, label, detail: label };
    }
    if (metric === 'sets') {
      const label = `${part.sets} set`;
      return { part, value: part.sets, label, detail: `${label}（${part.setsShare}%）` };
    }
    const label = `${part.volumeShare}%`;
    return { part, value: part.volume, label, detail: `${label}（${formatNumber(part.volume)} kg）` };
  });
  const peak = Math.max(0, ...points.map((point) => point.value));
  const max = metric === 'weeklyAdjusted' ? Math.max(10, Math.ceil(peak / 5) * 5) : peak;
  return { points, max, metric, empty: peak === 0 };
}

export type BalanceChart = ReturnType<typeof buildBalanceChart>;
