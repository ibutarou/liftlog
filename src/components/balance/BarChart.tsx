'use client';

import { EmptyBarIcon } from '@/components/icons/UiIcons';
import { formatNumber } from '@/lib/chartHelpers';
import type { BalanceMetric, BodyPartStatItem } from '@/types/workout';

interface BarChartProps {
  parts: ReadonlyArray<BodyPartStatItem>;
  metric: BalanceMetric;
  hasAnyWorkouts?: boolean;
}

export function BarChart({ parts, metric, hasAnyWorkouts = true }: BarChartProps) {
  const total = parts.reduce((acc, p) => acc + (metric === 'sets' ? p.sets : p.volume), 0);

  if (total === 0) {
    const hasBodyweightSetsOnly = hasAnyWorkouts && metric === 'volume' && parts.some((p) => p.sets > 0);
    const emptyTitle = !hasAnyWorkouts
      ? 'まだトレーニング記録がありません'
      : hasBodyweightSetsOnly
      ? '選択期間のボリューム記録がありません'
      : '選択期間のトレーニングデータがありません';
    const emptySub = !hasAnyWorkouts
      ? '「記録」タブからトレーニングを登録すると、部位バランスが表示されます。'
      : hasBodyweightSetsOnly
      ? '自重（0kg）の記録のみの場合は、表示数値を「セット数」に切り替えて確認できます。'
      : '期間を切り替えるか、新しいトレーニングを記録してください。';
    return (
      <div className="chart-empty">
        <div className="chart-empty-icon" aria-hidden="true">
          <EmptyBarIcon />
        </div>
        <p className="chart-empty-title">{emptyTitle}</p>
        <p className="chart-empty-sub">{emptySub}</p>
      </div>
    );
  }

  const values = parts.map((p) => (metric === 'sets' ? p.sets : p.volumeShare));
  const maxVal = Math.max(1, ...values);

  return (
    <div className="bar-chart-list">
      {parts.map((part) => {
        const val = metric === 'sets' ? part.sets : part.volumeShare;
        const pct = Math.max(0, Math.min(100, (val / maxVal) * 100));
        const isZero = part.sets === 0;
        const primaryText =
          metric === 'sets'
            ? `${part.sets} セット (${part.setsShare}%)`
            : `${part.volumeShare}% (${formatNumber(part.volume)} kg)`;

        return (
          <div key={part.id} className={`bar-row${isZero ? ' is-zero' : ''}`}>
            <div className="bar-row-header">
              <span className="bar-part-name">
                <span className="part-dot" style={{ background: part.color }} />
                {part.label}
              </span>
              <span className="bar-part-value">{primaryText}</span>
            </div>
            <div className="bar-track" aria-hidden="true">
              <div className="bar-fill" style={{ width: `${pct.toFixed(1)}%`, background: part.color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
