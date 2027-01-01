import { formatNumber, formatWeekly } from '@/lib/chartHelpers';
import type { BalanceMetric, BodyPartStatItem } from '@/types/workout';

export const METRIC_LABELS = {
  weeklyAdjusted: '週平均換算',
  sets: '直接セット',
  volume: 'ボリューム',
} satisfies Record<BalanceMetric, string>;

export const METRIC_UNIT_LABELS = {
  weeklyAdjusted: '週平均換算（set/週）',
  sets: '直接セット（set / 割合）',
  volume: 'ボリューム（割合 / kg）',
} satisfies Record<BalanceMetric, string>;

export interface BreakdownRowDisplay {
  primary: string;
  secondary: string;
  isDimmed: boolean;
}

export function buildBreakdownDisplay(
  part: BodyPartStatItem,
  metric: BalanceMetric,
  totals: { totalSets: number; totalVolume: number }
): BreakdownRowDisplay {
  if (metric === 'weeklyAdjusted') {
    return {
      primary: `${formatWeekly(part.weeklyAdjustedSets)} set/週`,
      secondary: `直接 ${formatWeekly(part.weeklyDirectSets)} ＋ 補助 ${formatWeekly(part.weeklyIndirectSets)}`,
      isDimmed: part.adjustedSets === 0,
    };
  }
  if (metric === 'sets') {
    const secondary =
      part.sets === 0 && part.indirectSets > 0
        ? `補助のみ（補助 ${formatNumber(part.indirectSets)} set）`
        : part.indirectSets > 0
        ? `補助 ${formatNumber(part.indirectSets)} set`
        : part.sets > 0
        ? '直接記録のみ'
        : '記録なし';
    return {
      primary: `${part.sets} set（${part.setsShare}%）`,
      secondary,
      isDimmed: part.sets === 0 && part.indirectSets === 0,
    };
  }
  if (totals.totalVolume === 0 && totals.totalSets > 0) {
    const secondary =
      part.sets > 0
        ? `自重のみ（直接 ${part.sets} set・総重量0kg）`
        : part.indirectSets > 0
        ? `補助のみ（補助 ${formatNumber(part.indirectSets)} set）`
        : '自重のみ（総重量0kg）';
    return {
      primary: '—',
      secondary,
      isDimmed: part.adjustedSets === 0,
    };
  }
  const secondary =
    part.volume === 0 && part.indirectSets > 0
      ? `補助のみ（補助 ${formatNumber(part.indirectSets)} set）`
      : part.sets > 0
      ? `直接 ${part.sets} set`
      : '記録なし';
  return {
    primary: `${part.volumeShare}%（${formatNumber(part.volume)} kg）`,
    secondary,
    isDimmed: part.volume === 0 && part.adjustedSets === 0,
  };
}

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
