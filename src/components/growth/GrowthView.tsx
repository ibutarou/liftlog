'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GrowthChart } from '@/components/growth/GrowthChart';
import {
  formatWeightDisplay,
  getExerciseHistoryForPeriod,
  getUniqueExercises,
  normalizeExerciseName,
} from '@/lib/calculations';
import { formatNumber, formatShortDate } from '@/lib/chartHelpers';
import { BODY_PART_MAP, PERIOD_OPTIONS } from '@/lib/constants';
import type { GrowthMetric, PeriodValue, Workout } from '@/types/workout';

const GROWTH_HISTORY_PAGE_SIZE = 50;

interface GrowthViewProps {
  isActive: boolean;
  viewRef: (el: HTMLElement | null) => void;
  workouts: ReadonlyArray<Workout>;
  selectedExercise: string;
  onSelectExercise: (name: string) => void;
  growthPeriod: PeriodValue;
  onChangeGrowthPeriod: (period: PeriodValue) => void;
  growthMetric: GrowthMetric;
  onChangeGrowthMetric: (metric: GrowthMetric) => void;
}

export function GrowthView({
  isActive,
  viewRef,
  workouts,
  selectedExercise,
  onSelectExercise,
  growthPeriod,
  onChangeGrowthPeriod,
  growthMetric,
  onChangeGrowthMetric,
}: GrowthViewProps) {
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const [isScrollableRight, setIsScrollableRight] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(GROWTH_HISTORY_PAGE_SIZE);

  const exercises = useMemo(() => getUniqueExercises(workouts), [workouts]);

  const resolvedExercise = useMemo(() => {
    if (exercises.length === 0) return '';
    const exists = exercises.some(
      (ex) => normalizeExerciseName(ex.name) === normalizeExerciseName(selectedExercise)
    );
    return exists ? selectedExercise : exercises[0].name;
  }, [exercises, selectedExercise]);

  const history = useMemo(() => {
    if (!resolvedExercise) {
      return getExerciseHistoryForPeriod([], '', growthPeriod, new Date());
    }
    return getExerciseHistoryForPeriod(workouts, resolvedExercise, growthPeriod, new Date());
  }, [growthPeriod, resolvedExercise, workouts]);

  const updateScrollFade = useCallback(() => {
    const wrap = tableWrapRef.current;
    if (!wrap) return;
    const hasOverflow = wrap.scrollWidth - wrap.clientWidth > 2;
    const atRightEnd = wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 2;
    setIsScrollableRight(hasOverflow && !atRightEnd);
  }, []);

  useEffect(() => {
    setVisibleCount(GROWTH_HISTORY_PAGE_SIZE);
    setExpandedId(null);
  }, [growthPeriod, resolvedExercise]);

  useEffect(() => {
    const id = requestAnimationFrame(updateScrollFade);
    window.addEventListener('resize', updateScrollFade);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', updateScrollFade);
    };
  }, [history, isActive, updateScrollFade, visibleCount, expandedId]);

  const isFiltered = growthPeriod !== 'all';
  const periodOption = PERIOD_OPTIONS.find((opt) => String(opt.value) === String(growthPeriod));
  const periodLabel = periodOption ? periodOption.label : '全期間';
  const hasPeriodEntries = history.entries.length > 0;
  const isPeriodBodyweightOnly = hasPeriodEntries && history.bestOneRM === 0 && history.bestVolume === 0;
  const isAllTimeBodyweightOnly =
    exercises.length > 0 && history.allTimeBestOneRM === 0 && history.allTimeBestVolume === 0;
  const hasBodyweightEntry = useMemo(
    () => history.entries.some((entry) => entry.oneRM === 0 && entry.volume === 0),
    [history.entries]
  );
  const latest = history.latestEntry;
  const latestIsPR = Boolean(latest && (growthMetric === 'oneRM' ? latest.isOneRMPR : latest.isVolumePR));
  const newestFirst = useMemo(() => [...history.entries].reverse(), [history.entries]);

  return (
    <section
      id="view-growth"
      ref={viewRef}
      className={`view-section${isActive ? ' is-active' : ''}`}
      aria-labelledby="growth-heading"
      hidden={!isActive}
    >
      <div className="card growth-card">
        <div className="section-toolbar">
          <div>
            <h1 id="growth-heading" className="card-title">
              種目別の成長グラフ
            </h1>
            <p className="card-subtitle">推定1RMとセッション総ボリュームの推移、自己ベスト更新を確認できます。</p>
          </div>
          <div className="growth-toolbar-controls">
            <div id="growthPeriodFilterGroup" className="segmented-control" role="group" aria-label="表示期間を選択">
              {PERIOD_OPTIONS.map((opt) => {
                const active = String(opt.value) === String(growthPeriod);
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    className={`segment-btn${active ? ' is-active' : ''}`}
                    data-growth-period={opt.value}
                    aria-pressed={active}
                    onClick={() => onChangeGrowthPeriod(opt.value)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <div className="metric-toggle" role="group" aria-label="表示指標を切り替え">
              <button
                type="button"
                className={`segment-btn${growthMetric === 'oneRM' ? ' is-active' : ''}`}
                data-growth-metric="oneRM"
                aria-pressed={growthMetric === 'oneRM'}
                onClick={() => onChangeGrowthMetric('oneRM')}
              >
                推定1RM (kg)
              </button>
              <button
                type="button"
                className={`segment-btn${growthMetric === 'volume' ? ' is-active' : ''}`}
                data-growth-metric="volume"
                aria-pressed={growthMetric === 'volume'}
                onClick={() => onChangeGrowthMetric('volume')}
              >
                総ボリューム (kg)
              </button>
            </div>
          </div>
        </div>

        <div className="exercise-picker-row">
          <div className="field-group exercise-select-wrap">
            <label htmlFor="growthExerciseSelect" className="field-label">
              種目を選択
            </label>
            <select
              id="growthExerciseSelect"
              className="field-input"
              value={resolvedExercise}
              onChange={(ev) => onSelectExercise(ev.target.value)}
            >
              {exercises.length === 0 ? (
                <option value="">記録がありません</option>
              ) : (
                exercises.map((ex) => {
                  const partLabel = BODY_PART_MAP[ex.bodyPart]?.label ?? '';
                  return (
                    <option key={ex.name} value={ex.name}>
                      {ex.name}（{partLabel}・{ex.count}回）
                    </option>
                  );
                })
              )}
            </select>
          </div>
          <div id="growthExerciseChips" className="preset-chips">
            {exercises.slice(0, 5).map((ex) => {
              const active = normalizeExerciseName(ex.name) === normalizeExerciseName(resolvedExercise);
              return (
                <button
                  key={ex.name}
                  type="button"
                  className={`chip-btn${active ? ' is-active' : ''}`}
                  data-growth-chip={ex.name}
                  title={ex.name}
                  aria-pressed={active}
                  onClick={() => onSelectExercise(ex.name)}
                >
                  {ex.name}
                </button>
              );
            })}
          </div>
        </div>

        <div id="growthKpiGrid" className="kpi-grid">
          {exercises.length === 0 ? null : !isFiltered ? (
            <>
              <div className={`kpi-card${latest?.isOneRMPR ? ' is-highlight' : ''}`}>
                <div className="kpi-label">自己ベスト推定1RM</div>
                <div className="kpi-value">
                  {isPeriodBodyweightOnly ? '—' : `${formatNumber(history.bestOneRM)} kg`}
                </div>
                <div className="kpi-sub">
                  {isPeriodBodyweightOnly ? '自重（0kg）は集計対象外' : `達成日: ${history.bestOneRMDate || '—'}`}
                </div>
              </div>
              <div className={`kpi-card${latest?.isVolumePR ? ' is-highlight' : ''}`}>
                <div className="kpi-label">自己ベスト総ボリューム</div>
                <div className="kpi-value">
                  {isPeriodBodyweightOnly ? '—' : `${formatNumber(history.bestVolume)} kg`}
                </div>
                <div className="kpi-sub">
                  {isPeriodBodyweightOnly ? '自重（0kg）は集計対象外' : `達成日: ${history.bestVolumeDate || '—'}`}
                </div>
              </div>
              <div className={`kpi-card${latestIsPR ? ' is-highlight' : ''}`}>
                <div className="kpi-label">最新セッション ({latest ? latest.date : '—'})</div>
                <div className="kpi-value">
                  {latest ? `${formatWeightDisplay(latest.weight, formatNumber)} × ${latest.reps}回` : '—'}
                </div>
                <div className="kpi-sub">
                  {latestIsPR ? '★ 最新回で自己ベスト更新！' : `記録数: ${history.totalSessions} 回`}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className={`kpi-card${latest?.isOneRMPR ? ' is-highlight' : ''}`}>
                <div className="kpi-label">期間内最高 推定1RM（{periodLabel}）</div>
                <div className="kpi-value">
                  {!hasPeriodEntries || isPeriodBodyweightOnly ? '—' : `${formatNumber(history.bestOneRM)} kg`}
                </div>
                <div className="kpi-sub">
                  {isAllTimeBodyweightOnly
                    ? '自重（0kg）は集計対象外'
                    : `達成日: ${history.bestOneRMDate || '—'} ・ 全期間PR: ${formatNumber(history.allTimeBestOneRM)}kg`}
                </div>
              </div>
              <div className={`kpi-card${latest?.isVolumePR ? ' is-highlight' : ''}`}>
                <div className="kpi-label">期間内最高 総ボリューム（{periodLabel}）</div>
                <div className="kpi-value">
                  {!hasPeriodEntries || isPeriodBodyweightOnly ? '—' : `${formatNumber(history.bestVolume)} kg`}
                </div>
                <div className="kpi-sub">
                  {isAllTimeBodyweightOnly
                    ? '自重（0kg）は集計対象外'
                    : `達成日: ${history.bestVolumeDate || '—'} ・ 全期間PR: ${formatNumber(history.allTimeBestVolume)}kg`}
                </div>
              </div>
              <div className={`kpi-card${latestIsPR ? ' is-highlight' : ''}`}>
                <div className="kpi-label">期間内最新セッション ({latest ? latest.date : '—'})</div>
                <div className="kpi-value">
                  {latest ? `${formatWeightDisplay(latest.weight, formatNumber)} × ${latest.reps}回` : '—'}
                </div>
                <div className="kpi-sub">
                  {latestIsPR
                    ? '★ 全期間PR更新！'
                    : hasPeriodEntries
                    ? `期間内記録: ${history.totalSessions} 回`
                    : '選択期間の記録なし'}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="chart-panel">
          <div className="chart-legend-row">
            <span className="legend-item">
              <span className="legend-dot is-indigo" />
              各セッション
            </span>
            <span className="legend-item">
              <span className="legend-dot is-gold" />
              ★ 自己ベスト更新 (PR)
            </span>
            <span className="chart-legend-hint">点をタップ/ホバーで詳細表示</span>
          </div>
          <GrowthChart
            history={history}
            metric={growthMetric}
            isActive={isActive}
            emptyTitle={
              exercises.length === 0
                ? 'まだトレーニング記録がありません'
                : isFiltered
                ? '選択した期間の記録がありません'
                : undefined
            }
            emptySubtitle={
              exercises.length > 0 && isFiltered
                ? '期間を「直近30日」や「全期間」に切り替えるか、別の種目を選択してください。'
                : undefined
            }
          />
          <p className="chart-formula-note">
            推定1RMの計算式（Epley式）：<code>重量 × (1 + 回数 ÷ 30)</code>
            <span className="chart-formula-sub">※同日に複数記録がある場合は最大1RM・合計ボリュームで集計</span>
            {hasBodyweightEntry ? (
              <span className="chart-formula-sub">
                ※自重（0kg）の記録は負荷重量0kgのため推定1RM・総ボリューム対象外です
              </span>
            ) : null}
          </p>
        </div>
      </div>

      <div className="card growth-history-card">
        <div className="card-header-row">
          <h2 className="card-title-sm">この種目の推移履歴</h2>
          {isScrollableRight && <span className="history-scroll-hint">横にスワイプ →</span>}
          <span id="growthHistoryCount" className="muted-badge">
            {exercises.length === 0 ? '0件' : `${history.totalSessions} 件`}
          </span>
        </div>
        <div
          id="growthHistoryShell"
          className={`history-table-shell${isScrollableRight ? ' is-scrollable-right' : ''}`}
        >
          <div
            id="growthHistoryTable"
            ref={tableWrapRef}
            className="history-table-wrap"
            onScroll={updateScrollFade}
          >
            {exercises.length === 0 ? (
              <p className="empty-muted">まずは「記録」タブでワークアウトを保存してください。</p>
            ) : !hasPeriodEntries ? (
              <p className="empty-muted">選択した期間の記録がありません。</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>日付</th>
                    <th className="col-num">
                      <span className="wide-label">重量 × 回数 × セット</span>
                      <span className="short-label">重量×回×セット</span>
                    </th>
                    <th className="col-num" aria-label="推定1RM">
                      <span className="wide-label">推定</span>1RM
                    </th>
                    <th className="col-num" aria-label="総ボリューム">
                      <span className="wide-label">総ボリューム</span>
                      <span className="short-label">合計</span>
                    </th>
                    <th className="col-memo">メモ</th>
                  </tr>
                </thead>
                <tbody>
                  {newestFirst.slice(0, visibleCount).map((entry) => {
                    const weightLabel = formatWeightDisplay(entry.weight, formatNumber);
                    const isBodyweightSession = entry.oneRM === 0 && entry.volume === 0;
                    const expanded = entry.isMultiWeight && expandedId === entry.id;
                    return (
                      <Fragment key={entry.id}>
                        <tr>
                          <td className="col-date">
                            <span className="date-full">{entry.date}</span>
                            <span className="date-short">{formatShortDate(entry.date)}</span>
                          </td>
                          <td className="col-num">
                            {entry.isMultiWeight && entry.setDetails.length > 0 ? (
                              <button
                                type="button"
                                className="session-breakdown-toggle"
                                aria-expanded={expanded}
                                aria-label={`${entry.date}の内訳、${weightLabel} × ${entry.reps}回、計${entry.sets}セット`}
                                title={entry.setDetails.map((set) =>
                                  `${formatWeightDisplay(set.weight)} × ${set.reps}回 × ${set.sets}セット`
                                ).join(' / ')}
                                onClick={() => setExpandedId(expanded ? null : entry.id)}
                              >
                                <span>{weightLabel} × {entry.reps}回</span>
                                <span>計{entry.sets}セット {expanded ? '▴' : '▾'}</span>
                              </button>
                            ) : (
                              `${weightLabel} × ${entry.reps} × ${entry.sets}`
                            )}
                          </td>
                          <td className="col-num">
                            <strong>{isBodyweightSession ? '—' : `${formatNumber(entry.oneRM)}kg`}</strong>
                            {entry.isOneRMPR ? (
                              <>
                                {' '}
                                <span className="pr-pill">
                                  ★ <span className="pr-label-full">1RM </span>PR
                                </span>
                              </>
                            ) : null}
                          </td>
                          <td className="col-num">
                            <strong>{isBodyweightSession ? '—' : `${formatNumber(entry.volume)}kg`}</strong>
                            {entry.isVolumePR ? (
                              <>
                                {' '}
                                <span className="pr-pill">
                                  ★ <span className="pr-label-full">Vol </span>PR
                                </span>
                              </>
                            ) : null}
                          </td>
                          <td className="col-memo">{entry.memo || '—'}</td>
                        </tr>
                        {expanded && (
                          <tr className="session-breakdown">
                            <td colSpan={5}>
                              <ul>
                                {entry.setDetails.map((set) => (
                                  <li key={set.id}>
                                    {formatWeightDisplay(set.weight)} × {set.reps}回 × {set.sets}セット
                                  </li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        )}
                        {entry.memo && (
                          <tr className="session-memo">
                            <td colSpan={4}>メモ　{entry.memo}</td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <div className="history-table-fade" aria-hidden="true" />
        </div>
        {newestFirst.length > visibleCount ? (
          <button
            type="button"
            className="btn-secondary-sm list-load-more-btn"
            onClick={() => setVisibleCount((prev) => prev + GROWTH_HISTORY_PAGE_SIZE)}
          >
            さらに表示（残り {newestFirst.length - visibleCount} 件）
          </button>
        ) : null}
      </div>
    </section>
  );
}
