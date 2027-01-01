'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EmptyGrowthIcon } from '@/components/icons/UiIcons';
import {
  formatCardioDistance,
  formatCardioPace,
  formatCardioPaceShort,
  formatCardioSummary,
} from '@/lib/cardio';
import {
  buildGrowthXAxisLabels,
  computeCardioYAxisScale,
  computeChartTooltipPosition,
  computeGrowthChartLayout,
  formatNumber,
  formatShortDate,
} from '@/lib/chartHelpers';
import { UI_TIMING } from '@/lib/constants';
import type {
  CardioExercisePeriodHistoryResult,
  CardioGrowthMetric,
  CardioSessionHistoryEntry,
} from '@/types/workout';

interface CardioGrowthChartProps {
  history: CardioExercisePeriodHistoryResult;
  metric: CardioGrowthMetric;
  isActive: boolean;
  emptyTitle?: string;
  emptySubtitle?: string;
}

interface CardioChartPoint {
  idx: number;
  entry: CardioSessionHistoryEntry;
  label: string;
  val: number;
  isPR: boolean;
  x: number;
  y: number;
}

function getMetricValue(entry: CardioSessionHistoryEntry, metric: CardioGrowthMetric): number | null {
  if (metric === 'distance') return entry.distanceKm;
  if (metric === 'duration') return entry.durationMinutes ?? null;
  return entry.paceSecPerKm;
}

function getMetricIsPR(entry: CardioSessionHistoryEntry, metric: CardioGrowthMetric): boolean {
  if (metric === 'distance') return entry.isDistancePR;
  if (metric === 'duration') return entry.isDurationPR;
  return entry.isPacePR;
}

function formatPointValue(entry: CardioSessionHistoryEntry, metric: CardioGrowthMetric): string {
  if (metric === 'distance' && entry.distanceMeters !== undefined) {
    return `${formatCardioDistance(entry.distanceMeters)} km`;
  }
  if (metric === 'duration' && entry.durationMinutes !== undefined) {
    return `${entry.durationMinutes}分`;
  }
  if (metric === 'pace' && entry.paceSecPerKm !== null) {
    return formatCardioPace(entry.paceSecPerKm);
  }
  return '—';
}

export function CardioGrowthChart({
  history,
  metric,
  isActive,
  emptyTitle,
  emptySubtitle,
}: CardioGrowthChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const [dimensions, setDimensions] = useState<{ containerWidth: number; viewportWidth: number }>({
    containerWidth: 680,
    viewportWidth: 1024,
  });
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number; isBelow: boolean }>({
    left: 0,
    top: 0,
    isBelow: false,
  });

  useEffect(() => {
    setSelectedIdx(null);
    setHoveredIdx(null);
  }, [history, metric]);

  useEffect(() => {
    if (selectedIdx === null && hoveredIdx === null) return;
    const handleOutsidePointerDown = (ev: PointerEvent) => {
      if (!(ev.target instanceof Node) || !wrapRef.current?.contains(ev.target)) {
        setSelectedIdx(null);
        setHoveredIdx(null);
      }
    };
    const handleKeydown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setSelectedIdx(null);
        setHoveredIdx(null);
      }
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    window.addEventListener('keydown', handleKeydown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
      window.removeEventListener('keydown', handleKeydown);
    };
  }, [hoveredIdx, selectedIdx]);

  useEffect(() => {
    const measure = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth || 0;
      const vw = window.innerWidth;
      if (w > 0 || vw > 0) {
        setDimensions({ containerWidth: w, viewportWidth: vw });
      }
    };
    measure();

    let timerId: ReturnType<typeof setTimeout> | null = null;
    const handleResize = () => {
      if (timerId !== null) clearTimeout(timerId);
      timerId = setTimeout(measure, UI_TIMING.resizeDebounceMs);
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [isActive]);

  const validEntries = useMemo(
    () =>
      history.entries
        .map((entry) => ({ entry, val: getMetricValue(entry, metric) }))
        .filter((item): item is { entry: CardioSessionHistoryEntry; val: number } => item.val !== null),
    [history.entries, metric]
  );

  const layout = useMemo(
    () =>
      computeGrowthChartLayout({
        containerWidth: dimensions.containerWidth,
        viewportWidth: dimensions.viewportWidth,
      }),
    [dimensions]
  );

  const { min, max, ticks } = useMemo(
    () => computeCardioYAxisScale(validEntries.map((item) => item.val), metric),
    [metric, validEntries]
  );

  const invertY = metric === 'pace';

  const points: CardioChartPoint[] = useMemo(() => {
    if (validEntries.length === 0) return [];
    const { W, H, margin } = layout;
    const plotW = W - margin.left - margin.right;
    const plotH = H - margin.top - margin.bottom;
    const xLabels = buildGrowthXAxisLabels(validEntries.map((item) => item.entry));

    const xOf = (idx: number) => {
      if (validEntries.length === 1) return margin.left + plotW / 2;
      return margin.left + (idx / (validEntries.length - 1)) * plotW;
    };

    const yOf = (val: number) => {
      const span = max - min || 1;
      const ratio = invertY ? (max - val) / span : (val - min) / span;
      return margin.top + plotH - ratio * plotH;
    };

    return validEntries.map(({ entry, val }, idx) => ({
      idx,
      entry,
      label: xLabels[idx] || formatShortDate(entry.date),
      val,
      isPR: getMetricIsPR(entry, metric),
      x: xOf(idx),
      y: yOf(val),
    }));
  }, [invertY, layout, max, metric, min, validEntries]);

  const activeIdx = hoveredIdx !== null ? hoveredIdx : selectedIdx;
  const activePoint = activeIdx !== null ? points[activeIdx] ?? null : null;

  useLayoutEffect(() => {
    if (!activePoint || !wrapRef.current || !tooltipRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pos = computeChartTooltipPosition({
      anchorX: (activePoint.x / layout.W) * rect.width,
      anchorY: (activePoint.y / layout.H) * rect.height,
      containerWidth: rect.width,
      containerHeight: rect.height,
      tooltipWidth: tooltipRef.current.offsetWidth || 200,
      tooltipHeight: tooltipRef.current.offsetHeight || 80,
    });
    setTooltipPos(pos);
  }, [activePoint, layout.H, layout.W]);

  if (validEntries.length === 0) {
    const dayCount = history.entries.length;
    const metricEmptyTitle =
      dayCount === 0
        ? emptyTitle || '選択した種目の記録がまだありません'
        : metric === 'distance'
        ? `実施${dayCount}日・距離の記録なし`
        : metric === 'duration'
        ? `実施${dayCount}日・時間の記録なし`
        : `実施${dayCount}日・ペースを計算できる日なし`;
    const metricEmptySub =
      dayCount === 0
        ? emptySubtitle || '「記録」タブから有酸素運動を登録すると、距離・時間・ペースの推移が表示されます。'
        : metric === 'pace'
        ? '同じ記録に距離と時間の両方が入力された日のみ、1kmあたりのペースを算出します。'
        : '別の指標に切り替えるか、該当する数値を記録してください。';

    return (
      <div id="growthChartContainer" ref={containerRef} className="chart-container">
        <div className="chart-empty">
          <div className="chart-empty-icon" aria-hidden="true">
            <EmptyGrowthIcon />
          </div>
          <p className="chart-empty-title">{metricEmptyTitle}</p>
          <p className="chart-empty-sub">{metricEmptySub}</p>
        </div>
      </div>
    );
  }

  const { isCompact, W, H, margin, maxLabels } = layout;
  const plotH = H - margin.top - margin.bottom;
  const yOf = (val: number) => {
    const span = max - min || 1;
    const ratio = invertY ? (max - val) / span : (val - min) / span;
    return margin.top + plotH - ratio * plotH;
  };

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const labelStep = Math.max(1, Math.ceil(points.length / maxLabels));
  const minLastGap = Math.max(1, Math.floor(labelStep * 0.6));
  const xLabelPoints = points.filter(
    (_, idx) =>
      idx === 0 ||
      idx === points.length - 1 ||
      (idx % labelStep === 0 && points.length - 1 - idx >= minLastGap)
  );
  const isSinglePoint = points.length === 1;
  const hasExcludedDays = validEntries.length < history.entries.length;
  const excludedCaption = hasExcludedDays
    ? metric === 'pace'
      ? `※ 実施${history.entries.length}日のうち、ペースを計算できる${validEntries.length}日を表示`
      : `※ 実施${history.entries.length}日のうち、${metric === 'distance' ? '距離' : '時間'}の記録がある${validEntries.length}日を表示`
    : null;
  const unitLabel =
    metric === 'distance'
      ? 'km (距離)'
      : metric === 'duration'
      ? '分 (時間)'
      : '分/km (ペース・上ほど速い)';

  return (
    <div id="growthChartContainer" ref={containerRef} className="chart-container">
      {excludedCaption ? <p className="chart-single-caption">{excludedCaption}</p> : null}
      {isSinglePoint ? (
        <p className="chart-single-caption">※ 2日以上の実施記録から推移線が表示されます</p>
      ) : null}
      <div
        ref={wrapRef}
        className="svg-chart-wrap"
        onClick={(ev) => {
          if (!(ev.target instanceof Element) || !ev.target.closest('.chart-point-group')) {
            setSelectedIdx(null);
            setHoveredIdx(null);
          }
        }}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={`growth-svg${isCompact ? ' is-compact' : ''}`}
          role="img"
          aria-label="有酸素運動の推移グラフ"
        >
          <text x={margin.left} y={isCompact ? 13 : 15} className="chart-unit-label">
            {unitLabel}
          </text>
          {ticks.map((t) => {
            const y = yOf(t);
            const tickLabel = metric === 'pace' ? formatCardioPaceShort(t) : formatNumber(t);
            return (
              <g key={t} className="chart-grid-row">
                <line
                  x1={margin.left}
                  y1={y.toFixed(1)}
                  x2={W - margin.right}
                  y2={y.toFixed(1)}
                  stroke="var(--chart-grid)"
                  strokeDasharray="4 4"
                />
                <text
                  x={margin.left - (isCompact ? 6 : 10)}
                  y={(y + 3.5).toFixed(1)}
                  textAnchor="end"
                  className="chart-axis-text"
                >
                  {tickLabel}
                </text>
              </g>
            );
          })}
          {xLabelPoints.map((p) => (
            <text
              key={`xlabel_${p.idx}`}
              x={p.x.toFixed(1)}
              y={H - (isCompact ? 8 : 12)}
              textAnchor="middle"
              className="chart-axis-text"
            >
              {p.label}
            </text>
          ))}
          {points.length > 1 ? (
            <path
              d={linePath}
              fill="none"
              stroke="var(--chart-line)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
          {points.map((p) => {
            const fill = p.isPR ? 'var(--gold)' : 'var(--chart-line)';
            const isSelected = selectedIdx === p.idx;
            const valueText = formatPointValue(p.entry, metric);
            return (
              <g
                key={`${p.entry.id}_${p.idx}`}
                className={`chart-point-group${isSelected ? ' is-selected' : ''}`}
                data-point-idx={p.idx}
                tabIndex={0}
                role="button"
                aria-pressed={isSelected}
                aria-label={`${p.entry.date} ${valueText}`}
                onPointerEnter={(ev) => {
                  if (ev.pointerType === 'mouse') setHoveredIdx(p.idx);
                }}
                onPointerLeave={(ev) => {
                  if (ev.pointerType === 'mouse') setHoveredIdx(null);
                }}
                onFocus={(ev) => {
                  if (ev.currentTarget.matches(':focus-visible')) setHoveredIdx(p.idx);
                }}
                onBlur={() => setHoveredIdx(null)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    setHoveredIdx(null);
                    setSelectedIdx((prev) => (prev === p.idx ? null : p.idx));
                  }
                }}
                onClick={(ev) => {
                  ev.stopPropagation();
                  setHoveredIdx(null);
                  setSelectedIdx((prev) => (prev === p.idx ? null : p.idx));
                }}
              >
                {p.isPR ? (
                  <text x={p.x.toFixed(1)} y={(p.y - 12).toFixed(1)} textAnchor="middle" className="chart-pr-star">
                    PR
                  </text>
                ) : null}
                {isSinglePoint ? (
                  <text
                    x={(p.x + 12).toFixed(1)}
                    y={(p.y + 4).toFixed(1)}
                    textAnchor="start"
                    className="chart-point-value"
                  >
                    {valueText}
                  </text>
                ) : null}
                <circle cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r="22" fill="transparent" className="chart-hit-area" />
                <circle
                  cx={p.x.toFixed(1)}
                  cy={p.y.toFixed(1)}
                  r="10.5"
                  fill="none"
                  stroke={fill}
                  strokeWidth="2"
                  className="chart-active-ring"
                />
                <circle
                  cx={p.x.toFixed(1)}
                  cy={p.y.toFixed(1)}
                  r={p.isPR ? 6.5 : 5}
                  fill={fill}
                  stroke="var(--chart-dot-stroke)"
                  strokeWidth="2"
                  className="chart-dot"
                />
              </g>
            );
          })}
        </svg>

        <div
          ref={tooltipRef}
          className={`chart-tooltip${tooltipPos.isBelow ? ' is-below' : ''}`}
          hidden={!activePoint}
          style={{
            left: `${tooltipPos.left.toFixed(1)}px`,
            top: `${tooltipPos.top.toFixed(1)}px`,
          }}
        >
          {activePoint ? (
            <>
              <div className="tooltip-date">
                <span>{activePoint.entry.date}</span>
                {activePoint.entry.isMultiRecord ? (
                  <span className="tooltip-agg-tag">同日{activePoint.entry.details.length}件集計</span>
                ) : null}
                {activePoint.isPR ? <span className="tooltip-pr">★ 自己ベスト更新</span> : null}
              </div>
              <div className="tooltip-spec">
                {activePoint.entry.isMultiRecord
                  ? activePoint.entry.details.map((d) => formatCardioSummary(d)).join(' / ')
                  : formatCardioSummary(activePoint.entry)}
              </div>
              <div className="tooltip-metrics">
                <span>
                  距離:{' '}
                  <strong>
                    {activePoint.entry.distanceMeters !== undefined
                      ? `${formatCardioDistance(activePoint.entry.distanceMeters)} km`
                      : '—'}
                  </strong>
                </span>
                <span>
                  時間:{' '}
                  <strong>
                    {activePoint.entry.durationMinutes !== undefined
                      ? `${activePoint.entry.durationMinutes}分`
                      : '—'}
                  </strong>
                </span>
                <span>
                  ペース:{' '}
                  <strong>
                    {activePoint.entry.paceSecPerKm !== null
                      ? formatCardioPace(activePoint.entry.paceSecPerKm)
                      : '—'}
                  </strong>
                </span>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
