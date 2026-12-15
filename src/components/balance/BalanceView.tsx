'use client';

import { useMemo } from 'react';
import { BarChart } from '@/components/balance/BarChart';
import { RadarChart } from '@/components/balance/RadarChart';
import { calculateBodyPartStats, generateBalanceAdvice } from '@/lib/calculations';
import { formatNumber } from '@/lib/chartHelpers';
import { PERIOD_OPTIONS } from '@/lib/constants';
import type { BalanceChartType, BalanceMetric, PeriodValue, Workout } from '@/types/workout';

interface BalanceViewProps {
  isActive: boolean;
  viewRef: (el: HTMLElement | null) => void;
  workouts: ReadonlyArray<Workout>;
  balancePeriod: PeriodValue;
  onChangeBalancePeriod: (period: PeriodValue) => void;
  balanceChartType: BalanceChartType;
  onChangeBalanceChartType: (chartType: BalanceChartType) => void;
  balanceMetric: BalanceMetric;
  onChangeBalanceMetric: (metric: BalanceMetric) => void;
}

export function BalanceView({
  isActive,
  viewRef,
  workouts,
  balancePeriod,
  onChangeBalancePeriod,
  balanceChartType,
  onChangeBalanceChartType,
  balanceMetric,
  onChangeBalanceMetric,
}: BalanceViewProps) {
  const stats = useMemo(() => calculateBodyPartStats(workouts, balancePeriod, new Date()), [balancePeriod, workouts]);
  const adviceList = useMemo(() => generateBalanceAdvice(stats), [stats]);
  const trainedParts = stats.parts.filter((p) => p.sets > 0).length;

  return (
    <section
      id="view-balance"
      ref={viewRef}
      className={`view-section${isActive ? ' is-active' : ''}`}
      aria-labelledby="balance-heading"
      hidden={!isActive}
    >
      <div className="card">
        <div className="section-toolbar">
          <div>
            <h1 id="balance-heading" className="card-title">
              部位バランス分析
            </h1>
            <p className="card-subtitle">期間ごとのセット数・ボリューム割合から部位の偏りを把握します。</p>
          </div>
          <div id="periodFilterGroup" className="segmented-control" role="group" aria-label="集計期間を選択">
            {PERIOD_OPTIONS.map((opt) => {
              const active = String(opt.value) === String(balancePeriod);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  className={`segment-btn${active ? ' is-active' : ''}`}
                  data-period={opt.value}
                  aria-pressed={active}
                  onClick={() => onChangeBalancePeriod(opt.value)}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div id="balanceSummaryStrip" className="balance-summary-strip">
          <div className="mini-stat">
            <div className="mini-stat-label">期間内総セット数</div>
            <div className="mini-stat-value">{stats.totalSets} セット</div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">期間内総ボリューム</div>
            <div className="mini-stat-value">{formatNumber(stats.totalVolume)} kg</div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">トレーニング部位数</div>
            <div className="mini-stat-value">{trainedParts} / 6 部位</div>
          </div>
        </div>

        <div className="advice-section">
          <h2 className="card-title-sm">バランスアドバイス</h2>
          <div id="balanceAdviceList" className="advice-grid">
            {adviceList.map((item, idx) => (
              <div key={idx} className={`advice-card is-${item.level}`}>
                <div className="advice-title">{item.title}</div>
                <p className="advice-body">{item.message}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="balance-grid">
        <div className="card">
          <div className="card-header-row wrap-gap">
            <h2 className="card-title-sm">部位別チャート</h2>
            <div className="chart-controls-pair">
              <div className="segmented-control-sm" role="group" aria-label="グラフ形式">
                <button
                  type="button"
                  className={`segment-btn${balanceChartType === 'radar' ? ' is-active' : ''}`}
                  data-balance-chart="radar"
                  aria-pressed={balanceChartType === 'radar'}
                  onClick={() => onChangeBalanceChartType('radar')}
                >
                  レーダー
                </button>
                <button
                  type="button"
                  className={`segment-btn${balanceChartType === 'bar' ? ' is-active' : ''}`}
                  data-balance-chart="bar"
                  aria-pressed={balanceChartType === 'bar'}
                  onClick={() => onChangeBalanceChartType('bar')}
                >
                  棒グラフ
                </button>
              </div>
              <div className="segmented-control-sm" role="group" aria-label="表示数値">
                <button
                  type="button"
                  className={`segment-btn${balanceMetric === 'sets' ? ' is-active' : ''}`}
                  data-balance-metric="sets"
                  aria-pressed={balanceMetric === 'sets'}
                  onClick={() => onChangeBalanceMetric('sets')}
                >
                  セット数
                </button>
                <button
                  type="button"
                  className={`segment-btn${balanceMetric === 'volume' ? ' is-active' : ''}`}
                  data-balance-metric="volume"
                  aria-pressed={balanceMetric === 'volume'}
                  onClick={() => onChangeBalanceMetric('volume')}
                >
                  ボリューム割合
                </button>
              </div>
            </div>
          </div>
          <div id="balanceChartContainer" className="chart-container">
            {balanceChartType === 'radar' ? (
              <RadarChart parts={stats.parts} metric={balanceMetric} hasAnyWorkouts={workouts.length > 0} />
            ) : (
              <BarChart parts={stats.parts} metric={balanceMetric} hasAnyWorkouts={workouts.length > 0} />
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header-row">
            <h2 className="card-title-sm">部位別内訳（6部位）</h2>
          </div>
          <div id="balanceBreakdownTable" className="breakdown-list">
            {stats.parts.map((p) => {
              const isZero = p.sets === 0;
              return (
                <div key={p.id} className={`breakdown-row${isZero ? ' is-zero' : ''}`}>
                  <div className="breakdown-name">
                    <span className="part-dot" style={{ background: p.color }} />
                    <span>{p.label}</span>
                  </div>
                  <div className="breakdown-stats">
                    <div>
                      <strong>{p.sets} セット</strong> ({p.setsShare}%)
                    </div>
                    <div>
                      {formatNumber(p.volume)} kg ({p.volumeShare}%)
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
