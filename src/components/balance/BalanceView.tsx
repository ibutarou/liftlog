'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BalanceDetailModal, type DetailTarget } from './BalanceDetailModal';
import { BarChart } from '@/components/balance/BarChart';
import { RadarChart } from '@/components/balance/RadarChart';
import { calculateBodyPartStats, formatLocalDate, generateBalanceAdvice } from '@/lib/calculations';
import { formatNumber, formatWeekly } from '@/lib/chartHelpers';
import { EmptyBarIcon, EmptyRadarIcon } from '@/components/icons/UiIcons';
import {
  buildBalanceChart,
  buildBreakdownDisplay,
  METRIC_LABELS,
  METRIC_UNIT_LABELS,
} from './balanceChart';
import { PERIOD_OPTIONS } from '@/lib/constants';
import type { BalanceChartType, BalanceMetric, PeriodValue, Workout } from '@/types/workout';

interface BalanceViewProps {
  detailTarget: DetailTarget;
  onDetail: (target: DetailTarget) => void;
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

function useLocalToday() {
  const [today, setToday] = useState(() => formatLocalDate(new Date()));
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setToday(formatLocalDate(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime());
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, []);
  return today;
}

function lastRecord(date: string | null, days: number | null) {
  if (!date) return '記録なし';
  return `${date.replaceAll('-', '/')}（${days === 0 ? '今日' : days + '日前'}）`;
}

export function BalanceView({
  detailTarget,
  onDetail,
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
  const today = useLocalToday();
  const stats = useMemo(() => calculateBodyPartStats(workouts, balancePeriod, today), [balancePeriod, workouts, today]);
  const chart = useMemo(() => buildBalanceChart(stats.parts, balanceMetric), [stats, balanceMetric]);
  const adviceList = useMemo(() => generateBalanceAdvice(stats), [stats]);
  const trainedParts = stats.parts.filter((p) => p.adjustedSets > 0).length;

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
          <h1 id="balance-heading" className="card-title">
            部位バランス
          </h1>
          <div id="periodFilterGroup" className="period-pills" role="group" aria-label="集計期間を選択">
            {PERIOD_OPTIONS.map((opt) => {
              const active = String(opt.value) === String(balancePeriod);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  className={`period-pill-btn${active ? ' is-active' : ''}`}
                  data-period={opt.value}
                  aria-label={opt.label}
                  aria-pressed={active}
                  onClick={() => onChangeBalancePeriod(opt.value)}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div id="balanceSummaryStrip" className="balance-summary-strip">
          <div className="mini-stat">
            <div className="mini-stat-label">実施セット数</div>
            <div className="mini-stat-value">
              <span className="mini-stat-num">{stats.totalSets}</span>
              <span className="mini-stat-unit">セット</span>
            </div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">実施日数</div>
            <div className="mini-stat-value">
              <span className="mini-stat-num">{stats.trainingDays}</span>
              <span className="mini-stat-unit">日</span>
            </div>
          </div>
          <div className="mini-stat">
            <div className="mini-stat-label">関与部位数</div>
            <div className="mini-stat-value">
              <span className="mini-stat-num">{trainedParts}</span>
              <span className="mini-stat-unit">/ 6 部位</span>
            </div>
          </div>
        </div>
      </div>

      <div className="balance-grid">
        <div className="card">
          <div className="card-header-row wrap-gap balance-chart-header">
            <h2 className="card-title-sm">部位別チャート</h2>
            <div className="chart-type-toggle" role="group" aria-label="グラフ形式">
              <button
                type="button"
                className={`chart-type-btn${balanceChartType === 'radar' ? ' is-active' : ''}`}
                data-balance-chart="radar"
                aria-label="レーダーチャート"
                title="レーダー"
                aria-pressed={balanceChartType === 'radar'}
                onClick={() => onChangeBalanceChartType('radar')}
              >
                <EmptyRadarIcon />
              </button>
              <button
                type="button"
                className={`chart-type-btn${balanceChartType === 'bar' ? ' is-active' : ''}`}
                data-balance-chart="bar"
                aria-label="棒グラフ"
                title="棒グラフ"
                aria-pressed={balanceChartType === 'bar'}
                onClick={() => onChangeBalanceChartType('bar')}
              >
                <EmptyBarIcon />
              </button>
            </div>
          </div>
          <div className="underline-tabs balance-metrics" role="group" aria-label="表示数値">
            {(Object.keys(METRIC_LABELS) as BalanceMetric[]).map((metric) => (
              <button
                key={metric}
                type="button"
                className={`underline-tab-btn${balanceMetric === metric ? ' is-active' : ''}`}
                data-balance-metric={metric}
                aria-pressed={balanceMetric === metric}
                onClick={() => onChangeBalanceMetric(metric)}
              >
                {METRIC_LABELS[metric]}
              </button>
            ))}
          </div>

          {balanceMetric === 'volume' && (
            <p className="balance-note">
              期間内の総重量は {formatNumber(stats.totalVolume)} kg（重量 × 回数 × セット数）です。
              種目によって扱える重量が異なるため、部位間の比較には週平均換算をご利用ください。
              {stats.bodyweightSets > 0 && `自重（0kg）の${stats.bodyweightSets}セットは総重量に含まれません。`}
            </p>
          )}
          <div id="balanceChartContainer" className="chart-container">
            {chart.empty ? (
              <div className="chart-empty">
                <div className="chart-empty-icon" aria-hidden="true">
                  {balanceChartType === 'radar' ? <EmptyRadarIcon /> : <EmptyBarIcon />}
                </div>
                <p className="chart-empty-title">
                  {stats.totalSets ? 'この期間は自重（0kg）のみです' : 'この期間の筋トレの記録はありません'}
                </p>
                <p className="chart-empty-sub">
                  {stats.totalSets ? '週平均換算や直接セットで確認できます。' : '期間を切り替えるか、記録を追加してください。'}
                </p>
              </div>
            ) : balanceChartType === 'radar' ? (
              <RadarChart {...chart} />
            ) : (
              <BarChart {...chart} />
            )}
          </div>
          {!chart.empty && balanceMetric === 'weeklyAdjusted' && (
            <p className="balance-scale">
              {stats.historyDays < 7 ? '記録開始から7日未満のため1週間として集計' : (
                <>{stats.historyDays === stats.averagingDays && '初回記録から'}{stats.averagingDays}日間で換算</>
              )}
              {' · '}{balanceChartType === 'radar' ? '外周' : '右端'}は {chart.max} set/週
            </p>
          )}
          {!chart.empty && balanceMetric === 'sets' && (
            <p className="balance-scale">
              {balanceChartType === 'radar' ? '外周' : '右端'}は最大部位の {formatNumber(chart.max)} set
              {' · '}割合は全身の合計（{formatNumber(stats.totalSets)} set）に対する比率
            </p>
          )}
          {!chart.empty && balanceMetric === 'volume' && (
            <p className="balance-scale">
              {balanceChartType === 'radar' ? '外周' : '右端'}は最大部位の {formatNumber(chart.max)} kg
              {' · '}割合は全身の合計（{formatNumber(stats.totalVolume)} kg）に対する比率
            </p>
          )}
          <details className="balance-help">
            <summary>換算セット数とは</summary>
            <p>主に鍛えた部位を1セット、補助で使った部位を0.5セットとして集計します。フォームや運動強度によって実際の負荷は変わります。</p>
            <p>ベンチプレス4セットなら、胸4・肩2・腕2セット相当です。実施セット数には4セットだけ加算します。</p>
            <p>週平均は休養日を含む期間の換算セット数を日数で割り、7倍します。初回記録より前の日は除き、最短7日として計算します。小数第1位に丸めるため、内訳の合計と表示値がずれる場合があります。</p>
          </details>
          {stats.unclassifiedExercises > 0 && (
            <p className="balance-note">
              補助部位を特定できない{stats.unclassifiedExercises}種目は、登録した部位だけに集計しています。
            </p>
          )}
        </div>

        <div className="card">
          <div className="card-header-row wrap-gap">
            <h2 className="card-title-sm">部位別内訳</h2>
            <span className="balance-unit">{METRIC_UNIT_LABELS[balanceMetric]}</span>
          </div>
          <div id="balanceBreakdownTable" className="breakdown-list">
            {stats.parts.map((p) => {
              const display = buildBreakdownDisplay(p, balanceMetric, stats);
              return (
                <details key={p.id} className={`breakdown-row${display.isDimmed ? ' is-zero' : ''}`}>
                  <summary>
                    <span className="breakdown-name">
                      <span className="part-dot" style={{ background: p.color }} />
                      {p.label}
                    </span>
                    <span className="breakdown-stats">
                      <strong>{display.primary}</strong>
                      <span>{display.secondary}</span>
                    </span>
                  </summary>
                  <div className="breakdown-detail">
                    <div>
                      週平均換算 {formatWeekly(p.weeklyAdjustedSets)} set/週（直接 {formatWeekly(p.weeklyDirectSets)} ＋ 補助 {formatWeekly(p.weeklyIndirectSets)}）
                    </div>
                    <div>期間内の換算 {formatNumber(p.adjustedSets)} set（直接 {p.sets} ＋ 補助 {formatNumber(p.indirectSets)}）</div>
                    <div>直接 {p.trainingDays}日 · 補助を含む {p.involvedDays}日</div>
                    <div>直接の最終日 {lastRecord(p.lastDirectDate, p.daysSinceDirect)}</div>
                    <div>補助含む最終日 {lastRecord(p.lastInvolvedDate, p.daysSinceInvolved)}</div>
                    <button type="button" className="analysis-link" aria-haspopup="dialog" onClick={() => onDetail(p.id)}>{p.label}の詳細を見る ›</button>
                  </div>
                </details>
              );
            })}
          </div>
        </div>
      </div>

      <div className="card advice-card-section">
        <div className="advice-section">
          <div className="analysis-line">
            <h2 className="card-title-sm">バランスアドバイス</h2>
            <button type="button" className="analysis-link" aria-haspopup="dialog" onClick={() => onDetail('overview')}>詳細分析を見る ›</button>
          </div>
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
      {typeof document !== 'undefined' && createPortal(
        <BalanceDetailModal target={detailTarget} onClose={() => onDetail(null)} stats={stats}
          workouts={workouts} today={today} period={balancePeriod} onPeriod={onChangeBalancePeriod} />,
        document.body
      )}
    </section>
  );
}
