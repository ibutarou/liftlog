'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CardioGrowthChart } from '@/components/growth/CardioGrowthChart';
import { GrowthChart } from '@/components/growth/GrowthChart';
import { ChevronDownIcon } from '@/components/icons/UiIcons';
import {
  formatWeightDisplay,
  getExerciseHistoryForPeriod,
  normalizeExerciseName,
} from '@/lib/calculations';
import {
  formatCardioDistance,
  formatCardioPace,
  formatCardioSummary,
  getCardioExerciseHistoryForPeriod,
  getGrowthExercises,
  isCardioWorkout,
  isStrengthWorkout,
} from '@/lib/cardio';
import { formatNumber, formatShortDate } from '@/lib/chartHelpers';
import { EXERCISE_GROUP_MAP, PERIOD_OPTIONS } from '@/lib/constants';
import type {
  CardioGrowthMetric,
  GrowthMetric,
  PeriodValue,
  WorkoutRecord,
} from '@/types/workout';

const GROWTH_HISTORY_PAGE_SIZE = 50;

interface GrowthViewProps {
  isActive: boolean;
  viewRef: (el: HTMLElement | null) => void;
  workouts: ReadonlyArray<WorkoutRecord>;
  selectedExercise: string;
  onSelectExercise: (key: string) => void;
  growthPeriod: PeriodValue;
  onChangeGrowthPeriod: (period: PeriodValue) => void;
  growthMetric: GrowthMetric;
  onChangeGrowthMetric: (metric: GrowthMetric) => void;
  cardioGrowthMetric: CardioGrowthMetric;
  onChangeCardioGrowthMetric: (metric: CardioGrowthMetric) => void;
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
  cardioGrowthMetric,
  onChangeCardioGrowthMetric,
}: GrowthViewProps) {
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const [isScrollableRight, setIsScrollableRight] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(GROWTH_HISTORY_PAGE_SIZE);

  const strengthWorkouts = useMemo(() => workouts.filter(isStrengthWorkout), [workouts]);
  const cardioWorkouts = useMemo(() => workouts.filter(isCardioWorkout), [workouts]);
  const exercises = useMemo(() => getGrowthExercises(workouts), [workouts]);

  const resolvedExercise = useMemo(() => {
    if (exercises.length === 0) return null;
    const byKey = exercises.find((ex) => ex.key === selectedExercise);
    if (byKey) return byKey;
    const normalized = normalizeExerciseName(selectedExercise);
    if (normalized) {
      const byName = exercises.find((ex) => normalizeExerciseName(ex.name) === normalized);
      if (byName) return byName;
    }
    return exercises[0];
  }, [exercises, selectedExercise]);

  const isCardio = resolvedExercise?.kind === 'cardio';

  const strengthHistory = useMemo(() => {
    if (!resolvedExercise || resolvedExercise.kind !== 'strength') {
      return getExerciseHistoryForPeriod([], '', growthPeriod, new Date());
    }
    return getExerciseHistoryForPeriod(strengthWorkouts, resolvedExercise.name, growthPeriod, new Date());
  }, [growthPeriod, resolvedExercise, strengthWorkouts]);

  const cardioHistory = useMemo(() => {
    if (!resolvedExercise || resolvedExercise.kind !== 'cardio') {
      return getCardioExerciseHistoryForPeriod([], '', growthPeriod, new Date());
    }
    return getCardioExerciseHistoryForPeriod(cardioWorkouts, resolvedExercise.name, growthPeriod, new Date());
  }, [cardioWorkouts, growthPeriod, resolvedExercise]);

  const lastAutoMetricKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!resolvedExercise || resolvedExercise.kind !== 'cardio') {
      lastAutoMetricKeyRef.current = null;
      return;
    }
    if (lastAutoMetricKeyRef.current === resolvedExercise.key) return;
    lastAutoMetricKeyRef.current = resolvedExercise.key;
    const hasCurrent =
      (cardioGrowthMetric === 'distance' && cardioHistory.allTimeBestDistanceMeters !== null) ||
      (cardioGrowthMetric === 'duration' && cardioHistory.allTimeBestDurationMinutes !== null) ||
      (cardioGrowthMetric === 'pace' && cardioHistory.allTimeBestPaceSecPerKm !== null);
    if (!hasCurrent) {
      if (cardioHistory.allTimeBestDistanceMeters !== null) onChangeCardioGrowthMetric('distance');
      else if (cardioHistory.allTimeBestDurationMinutes !== null) onChangeCardioGrowthMetric('duration');
      else if (cardioHistory.allTimeBestPaceSecPerKm !== null) onChangeCardioGrowthMetric('pace');
    }
  }, [cardioGrowthMetric, cardioHistory, onChangeCardioGrowthMetric, resolvedExercise]);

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
  }, [growthPeriod, resolvedExercise?.key]);

  useEffect(() => {
    const id = requestAnimationFrame(updateScrollFade);
    window.addEventListener('resize', updateScrollFade);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', updateScrollFade);
    };
  }, [cardioHistory, isActive, strengthHistory, updateScrollFade, visibleCount, expandedId]);

  const isFiltered = growthPeriod !== 'all';
  const periodOption = PERIOD_OPTIONS.find((opt) => String(opt.value) === String(growthPeriod));
  const periodLabel = periodOption ? periodOption.label : '全期間';

  const hasPeriodEntries = isCardio
    ? cardioHistory.entries.length > 0
    : strengthHistory.entries.length > 0;
  const isPeriodBodyweightOnly =
    !isCardio && hasPeriodEntries && strengthHistory.bestOneRM === 0 && strengthHistory.bestVolume === 0;
  const isAllTimeBodyweightOnly =
    !isCardio &&
    exercises.length > 0 &&
    strengthHistory.allTimeBestOneRM === 0 &&
    strengthHistory.allTimeBestVolume === 0;
  const hasBodyweightEntry = useMemo(
    () => !isCardio && strengthHistory.entries.some((entry) => entry.oneRM === 0 && entry.volume === 0),
    [isCardio, strengthHistory.entries]
  );

  const latestStrength = strengthHistory.latestEntry;
  const latestStrengthIsPR = Boolean(
    latestStrength && (growthMetric === 'oneRM' ? latestStrength.isOneRMPR : latestStrength.isVolumePR)
  );
  const newestStrengthFirst = useMemo(() => [...strengthHistory.entries].reverse(), [strengthHistory.entries]);

  const latestCardio = cardioHistory.latestEntry;
  const newestCardioFirst = useMemo(() => [...cardioHistory.entries].reverse(), [cardioHistory.entries]);

  const totalSessions = isCardio ? cardioHistory.totalSessions : strengthHistory.totalSessions;
  const totalListCount = isCardio ? newestCardioFirst.length : newestStrengthFirst.length;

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
          <h1 id="growth-heading" className="card-title">
            成長グラフ
          </h1>
          <div id="growthPeriodFilterGroup" className="period-pills" role="group" aria-label="表示期間を選択">
            {PERIOD_OPTIONS.map((opt) => {
              const active = String(opt.value) === String(growthPeriod);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  className={`period-pill-btn${active ? ' is-active' : ''}`}
                  data-growth-period={opt.value}
                  aria-label={opt.label}
                  aria-pressed={active}
                  onClick={() => onChangeGrowthPeriod(opt.value)}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="exercise-picker-row">
          <div className="exercise-select-wrap">
            {resolvedExercise ? (
              <span
                className={`part-dot exercise-select-dot${resolvedExercise.kind === 'cardio' ? ' is-cardio-dot' : ''}`}
                style={
                  resolvedExercise.kind === 'cardio'
                    ? undefined
                    : { background: EXERCISE_GROUP_MAP[resolvedExercise.group]?.color }
                }
                aria-hidden="true"
              />
            ) : null}
            <label htmlFor="growthExerciseSelect" className="sr-only">
              種目を選択
            </label>
            <select
              id="growthExerciseSelect"
              className={`growth-exercise-select${resolvedExercise ? ' has-dot' : ''}`}
              value={resolvedExercise?.key ?? ''}
              onChange={(ev) => onSelectExercise(ev.target.value)}
            >
              {exercises.length === 0 ? (
                <option value="">記録がありません</option>
              ) : (
                exercises.map((ex) => {
                  const groupLabel = ex.hasMultipleGroups
                    ? '複数部位'
                    : EXERCISE_GROUP_MAP[ex.group]?.label ?? '';
                  return (
                    <option key={ex.key} value={ex.key}>
                      {ex.name}（{groupLabel}・累計{ex.sessionDays}日）
                    </option>
                  );
                })
              )}
            </select>
            <span className="exercise-select-chevron" aria-hidden="true">
              <ChevronDownIcon />
            </span>
          </div>
          {resolvedExercise ? (
            <p id="growthExerciseCountMeta" className="growth-exercise-meta">
              累計 {resolvedExercise.sessionDays}日
              {isFiltered ? ` ・ ${periodLabel} ${totalSessions}日` : ''}
              {resolvedExercise.recordCount !== resolvedExercise.sessionDays
                ? `（保存記録 ${resolvedExercise.recordCount}件）`
                : ''}
            </p>
          ) : null}
        </div>

        <div id="growthKpiGrid" className="kpi-grid">
          {exercises.length === 0 ? null : isCardio ? (
            <>
              <div
                className={`kpi-card${cardioGrowthMetric === 'distance' ? ' is-kpi-primary' : ''}${latestCardio?.isDistancePR ? ' is-highlight' : ''}`}
              >
                <div className="kpi-label">
                  {isFiltered ? `期間内最長 距離（${periodLabel}）` : '自己ベスト 距離'}
                </div>
                <div className="kpi-value">
                  {cardioHistory.bestDistanceMeters !== null
                    ? `${formatCardioDistance(cardioHistory.bestDistanceMeters)} km`
                    : '—'}
                </div>
                <div className="kpi-sub">
                  {isFiltered
                    ? cardioHistory.allTimeBestDistanceMeters !== null
                      ? `達成日: ${cardioHistory.bestDistanceDate || '—'} ・ 全期間PR: ${formatCardioDistance(cardioHistory.allTimeBestDistanceMeters)} km`
                      : '距離の記録なし'
                    : cardioHistory.bestDistanceDate
                    ? `達成日: ${cardioHistory.bestDistanceDate}`
                    : '距離の記録なし'}
                </div>
              </div>

              <div
                className={`kpi-card${cardioGrowthMetric === 'duration' ? ' is-kpi-primary' : ''}${latestCardio?.isDurationPR ? ' is-highlight' : ''}`}
              >
                <div className="kpi-label">
                  {isFiltered ? `期間内最長 時間（${periodLabel}）` : '自己ベスト 時間'}
                </div>
                <div className="kpi-value">
                  {cardioHistory.bestDurationMinutes !== null ? `${cardioHistory.bestDurationMinutes} 分` : '—'}
                </div>
                <div className="kpi-sub">
                  {isFiltered
                    ? cardioHistory.allTimeBestDurationMinutes !== null
                      ? `達成日: ${cardioHistory.bestDurationDate || '—'} ・ 全期間PR: ${cardioHistory.allTimeBestDurationMinutes}分`
                      : '時間の記録なし'
                    : cardioHistory.bestDurationDate
                    ? `達成日: ${cardioHistory.bestDurationDate}`
                    : '時間の記録なし'}
                </div>
              </div>

              <div
                className={`kpi-card${cardioGrowthMetric === 'pace' ? ' is-kpi-primary' : ''}${latestCardio?.isPacePR ? ' is-highlight' : ''}`}
              >
                <div className="kpi-label">
                  {isFiltered ? `期間内最速 ペース（${periodLabel}）` : '最速ペース'}
                </div>
                <div className="kpi-value">
                  {cardioHistory.bestPaceSecPerKm !== null
                    ? formatCardioPace(cardioHistory.bestPaceSecPerKm)
                    : '—'}
                </div>
                <div className="kpi-sub">
                  {isFiltered
                    ? cardioHistory.allTimeBestPaceSecPerKm !== null
                      ? `達成日: ${cardioHistory.bestPaceDate || '—'} ・ 全期間PR: ${formatCardioPace(cardioHistory.allTimeBestPaceSecPerKm)}`
                      : '距離と時間の両方で算出'
                    : cardioHistory.bestPaceDate
                    ? `達成日: ${cardioHistory.bestPaceDate}`
                    : '距離と時間の両方で算出'}
                </div>
              </div>
            </>
          ) : !isFiltered ? (
            <>
              <div
                className={`kpi-card${growthMetric === 'oneRM' ? ' is-kpi-primary' : ''}${latestStrength?.isOneRMPR ? ' is-highlight' : ''}`}
              >
                <div className="kpi-label">自己ベスト 推定1RM</div>
                <div className="kpi-value">
                  {isPeriodBodyweightOnly ? '—' : `${formatNumber(strengthHistory.bestOneRM)} kg`}
                </div>
                <div className="kpi-sub">
                  {isPeriodBodyweightOnly
                    ? '自重（0kg）は集計対象外'
                    : `達成日: ${strengthHistory.bestOneRMDate || '—'}`}
                </div>
              </div>
              <div
                className={`kpi-card${growthMetric === 'volume' ? ' is-kpi-primary' : ''}${latestStrength?.isVolumePR ? ' is-highlight' : ''}`}
              >
                <div className="kpi-label">自己ベスト 総ボリューム</div>
                <div className="kpi-value">
                  {isPeriodBodyweightOnly ? '—' : `${formatNumber(strengthHistory.bestVolume)} kg`}
                </div>
                <div className="kpi-sub">
                  {isPeriodBodyweightOnly
                    ? '自重（0kg）は集計対象外'
                    : `達成日: ${strengthHistory.bestVolumeDate || '—'}`}
                </div>
              </div>
              <div className={`kpi-card${latestStrengthIsPR ? ' is-highlight' : ''}`}>
                <div className="kpi-label">
                  直近の実施日（{latestStrength ? formatShortDate(latestStrength.date) : '—'}）
                </div>
                <div className="kpi-value">
                  {latestStrength
                    ? `${formatWeightDisplay(latestStrength.weight, formatNumber)} × ${latestStrength.reps}回`
                    : '—'}
                </div>
                <div className="kpi-sub">
                  {latestStrengthIsPR ? '最新日で自己ベスト更新' : `累計実施: ${strengthHistory.totalSessions}日`}
                </div>
              </div>
            </>
          ) : (
            <>
              <div
                className={`kpi-card${growthMetric === 'oneRM' ? ' is-kpi-primary' : ''}${latestStrength?.isOneRMPR ? ' is-highlight' : ''}`}
              >
                <div className="kpi-label">期間内最高 推定1RM（{periodLabel}）</div>
                <div className="kpi-value">
                  {!hasPeriodEntries || isPeriodBodyweightOnly
                    ? '—'
                    : `${formatNumber(strengthHistory.bestOneRM)} kg`}
                </div>
                <div className="kpi-sub">
                  {isAllTimeBodyweightOnly
                    ? '自重（0kg）は集計対象外'
                    : `達成日: ${strengthHistory.bestOneRMDate || '—'} ・ 全期間PR: ${formatNumber(strengthHistory.allTimeBestOneRM)}kg`}
                </div>
              </div>
              <div
                className={`kpi-card${growthMetric === 'volume' ? ' is-kpi-primary' : ''}${latestStrength?.isVolumePR ? ' is-highlight' : ''}`}
              >
                <div className="kpi-label">期間内最高 総ボリューム（{periodLabel}）</div>
                <div className="kpi-value">
                  {!hasPeriodEntries || isPeriodBodyweightOnly
                    ? '—'
                    : `${formatNumber(strengthHistory.bestVolume)} kg`}
                </div>
                <div className="kpi-sub">
                  {isAllTimeBodyweightOnly
                    ? '自重（0kg）は集計対象外'
                    : `達成日: ${strengthHistory.bestVolumeDate || '—'} ・ 全期間PR: ${formatNumber(strengthHistory.allTimeBestVolume)}kg`}
                </div>
              </div>
              <div className={`kpi-card${latestStrengthIsPR ? ' is-highlight' : ''}`}>
                <div className="kpi-label">
                  期間内最新（{latestStrength ? formatShortDate(latestStrength.date) : '—'}）
                </div>
                <div className="kpi-value">
                  {latestStrength
                    ? `${formatWeightDisplay(latestStrength.weight, formatNumber)} × ${latestStrength.reps}回`
                    : '—'}
                </div>
                <div className="kpi-sub">
                  {latestStrengthIsPR
                    ? '全期間PR更新'
                    : hasPeriodEntries
                    ? `${periodLabel}: 実施${strengthHistory.totalSessions}日（累計${strengthHistory.allTimeTotalSessions}日）`
                    : `選択期間の実施なし（累計${strengthHistory.allTimeTotalSessions}日）`}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="chart-panel">
          {isCardio ? (
            <div className="underline-tabs chart-metric-tabs" role="group" aria-label="有酸素の表示指標を切り替え">
              {(
                [
                  ['distance', '距離'],
                  ['duration', '時間'],
                  ['pace', 'ペース'],
                ] as const
              ).map(([metricId, label]) => (
                <button
                  key={metricId}
                  type="button"
                  className={`underline-tab-btn${cardioGrowthMetric === metricId ? ' is-active' : ''}`}
                  data-cardio-growth-metric={metricId}
                  aria-pressed={cardioGrowthMetric === metricId}
                  onClick={() => onChangeCardioGrowthMetric(metricId)}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <div className="underline-tabs chart-metric-tabs" role="group" aria-label="表示指標を切り替え">
              <button
                type="button"
                className={`underline-tab-btn${growthMetric === 'oneRM' ? ' is-active' : ''}`}
                data-growth-metric="oneRM"
                aria-pressed={growthMetric === 'oneRM'}
                onClick={() => onChangeGrowthMetric('oneRM')}
              >
                推定1RM
              </button>
              <button
                type="button"
                className={`underline-tab-btn${growthMetric === 'volume' ? ' is-active' : ''}`}
                data-growth-metric="volume"
                aria-pressed={growthMetric === 'volume'}
                onClick={() => onChangeGrowthMetric('volume')}
              >
                総ボリューム
              </button>
            </div>
          )}
          <div className="chart-legend-row">
            <span className="legend-item">
              <span className="legend-dot is-indigo" />
              各実施日
            </span>
            <span className="legend-item">
              <span className="legend-dot is-gold" />
              ★ 自己ベスト更新 (PR)
            </span>
            <span className="chart-legend-hint">点をタップ/ホバーで詳細表示</span>
          </div>

          {isCardio ? (
            <CardioGrowthChart
              history={cardioHistory}
              metric={cardioGrowthMetric}
              isActive={isActive}
              emptyTitle={isFiltered ? '選択した期間の記録がありません' : undefined}
              emptySubtitle={
                isFiltered
                  ? '期間を「直近30日」や「全期間」に切り替えるか、別の種目を選択してください。'
                  : undefined
              }
            />
          ) : (
            <GrowthChart
              history={strengthHistory}
              metric={growthMetric}
              isActive={isActive}
              emptyTitle={
                exercises.length === 0
                  ? '記録がまだありません'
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
          )}

          {isCardio ? (
            <details className="balance-help chart-formula-details">
              <summary>ペース・集計の計算方法</summary>
              <p className="chart-formula-note">
                ペース：<code>時間 ÷ 距離（1kmあたりの所要時間）</code>
                <span className="chart-formula-sub">
                  ※ペースグラフは速い記録ほど上に表示されます。同日に複数記録がある場合は合計距離・合計時間・距離と時間の両方がある記録による加重平均ペースで集計します
                </span>
              </p>
            </details>
          ) : (
            <details className="balance-help chart-formula-details">
              <summary>推定1RMの計算式</summary>
              <p className="chart-formula-note">
                Epley式：<code>重量 × (1 + 回数 ÷ 30)</code>
                <span className="chart-formula-sub">※同日に複数記録がある場合は最大1RM・合計ボリュームで集計</span>
                {hasBodyweightEntry ? (
                  <span className="chart-formula-sub">
                    ※自重（0kg）の記録は負荷重量0kgのため推定1RM・総ボリューム対象外です
                  </span>
                ) : null}
              </p>
            </details>
          )}
        </div>
      </div>

      <div className="card growth-history-card">
        <div className="card-header-row">
          <h2 className="card-title-sm">この種目の推移履歴</h2>
          {isScrollableRight && <span className="history-scroll-hint">横にスワイプ →</span>}
          <span id="growthHistoryCount" className="muted-badge">
            {exercises.length === 0 ? '0日' : `${periodLabel}・実施${totalSessions}日`}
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
            ) : isCardio ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>日付</th>
                    <th className="col-num">距離</th>
                    <th className="col-num">時間</th>
                    <th className="col-num">ペース</th>
                    <th className="col-memo">メモ</th>
                  </tr>
                </thead>
                <tbody>
                  {newestCardioFirst.slice(0, visibleCount).map((entry) => {
                    const expanded = entry.isMultiRecord && expandedId === entry.id;
                    return (
                      <Fragment key={entry.id}>
                        <tr>
                          <td className="col-date">
                            {entry.isMultiRecord ? (
                              <button
                                type="button"
                                className="session-breakdown-toggle"
                                aria-expanded={expanded}
                                aria-label={`${entry.date}の内訳、記録${entry.details.length}件`}
                                onClick={() => setExpandedId(expanded ? null : entry.id)}
                              >
                                <span className="date-full">{entry.date}</span>
                                <span className="date-short">{formatShortDate(entry.date)}</span>
                                <span>
                                  記録{entry.details.length}件 {expanded ? '▴' : '▾'}
                                </span>
                              </button>
                            ) : (
                              <>
                                <span className="date-full">{entry.date}</span>
                                <span className="date-short">{formatShortDate(entry.date)}</span>
                              </>
                            )}
                          </td>
                          <td className="col-num">
                            <strong>
                              {entry.distanceMeters !== undefined
                                ? `${formatCardioDistance(entry.distanceMeters)} km`
                                : '—'}
                            </strong>
                            {entry.isDistancePR ? (
                              <>
                                {' '}
                                <span className="pr-pill">
                                  ★ <span className="pr-label-full">距離 </span>PR
                                </span>
                              </>
                            ) : null}
                          </td>
                          <td className="col-num">
                            <strong>
                              {entry.durationMinutes !== undefined ? `${entry.durationMinutes}分` : '—'}
                            </strong>
                            {entry.isDurationPR ? (
                              <>
                                {' '}
                                <span className="pr-pill">
                                  ★ <span className="pr-label-full">時間 </span>PR
                                </span>
                              </>
                            ) : null}
                          </td>
                          <td className="col-num">
                            <strong>
                              {entry.paceSecPerKm !== null ? formatCardioPace(entry.paceSecPerKm) : '—'}
                            </strong>
                            {entry.isPacePR ? (
                              <>
                                {' '}
                                <span className="pr-pill">
                                  ★ <span className="pr-label-full">ペース </span>PR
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
                                {entry.details.map((detail) => (
                                  <li key={detail.id}>
                                    {formatCardioSummary(detail, { includePace: true })}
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
                  {newestStrengthFirst.slice(0, visibleCount).map((entry) => {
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
                                aria-label={`${entry.date}の内訳、${weightLabel} × ${entry.reps}回、計${entry.sets}セット、記録${entry.recordIds.length}件`}
                                title={entry.setDetails
                                  .map((set) => `${formatWeightDisplay(set.weight)} × ${set.reps}回 × ${set.sets}セット`)
                                  .join(' / ')}
                                onClick={() => setExpandedId(expanded ? null : entry.id)}
                              >
                                <span>
                                  {weightLabel} × {entry.reps}回
                                </span>
                                <span>
                                  計{entry.sets}セット・記録{entry.recordIds.length}件 {expanded ? '▴' : '▾'}
                                </span>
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
        {totalListCount > visibleCount ? (
          <button
            type="button"
            className="btn-secondary-sm list-load-more-btn"
            onClick={() => setVisibleCount((prev) => prev + GROWTH_HISTORY_PAGE_SIZE)}
          >
            さらに表示（残り {totalListCount - visibleCount} 日）
          </button>
        ) : null}
      </div>
    </section>
  );
}
