'use client';

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EmptyGrowthIcon } from '@/components/icons/UiIcons';
import { formatWeightDisplay } from '@/lib/calculations';
import {
  buildGrowthXAxisLabels,
  computeChartTooltipPosition,
  computeGrowthChartLayout,
  computeGrowthYAxisScale,
  formatNumber,
  formatShortDate,
} from '@/lib/chartHelpers';
import { UI_TIMING } from '@/lib/constants';
import type { ExercisePeriodHistoryResult, GrowthMetric, SessionHistoryEntry } from '@/types/workout';

interface GrowthChartProps {
  history: ExercisePeriodHistoryResult;
  metric: GrowthMetric;
  isActive: boolean;
  emptyTitle?: string;
  emptySubtitle?: string;
}

interface ChartPoint {
  idx: number;
  entry: SessionHistoryEntry;
  label: string;
  val: number;
  isPR: boolean;
  x: number;
  y: number;
}

export function GrowthChart({
  history,
  metric,
  isActive,
  emptyTitle,
  emptySubtitle,
}: GrowthChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const rawGradientId = useId();
  const gradientId = `growthArea_${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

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

  const entries = history.entries;
  const isOneRM = metric === 'oneRM';

  const layout = useMemo(
    () => computeGrowthChartLayout({ containerWidth: dimensions.containerWidth, viewportWidth: dimensions.viewportWidth }),
    [dimensions]
  );

  const { min, max, ticks } = useMemo(() => {
    const values = entries.map((e) => (isOneRM ? e.oneRM : e.volume));
    return computeGrowthYAxisScale(values, isOneRM);
  }, [entries, isOneRM]);

  const points: ChartPoint[] = useMemo(() => {
    if (entries.length === 0) return [];
    const { W, H, margin } = layout;
    const plotW = W - margin.left - margin.right;
    const plotH = H - margin.top - margin.bottom;
    const xLabels = buildGrowthXAxisLabels(entries);

    const xOf = (idx: number) => {
      if (entries.length === 1) return margin.left + plotW / 2;
      return margin.left + (idx / (entries.length - 1)) * plotW;
    };

    const yOf = (val: number) => {
      const span = max - min || 1;
      const ratio = (val - min) / span;
      return margin.top + plotH - ratio * plotH;
    };

    return entries.map((entry, idx) => {
      const val = isOneRM ? entry.oneRM : entry.volume;
      const isPR = isOneRM ? entry.isOneRMPR : entry.isVolumePR;
      return {
        idx,
        entry,
        label: xLabels[idx] || formatShortDate(entry.date),
        val,
        isPR,
        x: xOf(idx),
        y: yOf(val),
      };
    });
  }, [entries, isOneRM, layout, max, min]);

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

  if (entries.length === 0) {
    return (
      <div id="growthChartContainer" ref={containerRef} className="chart-container">
        <div className="chart-empty">
          <div className="chart-empty-icon" aria-hidden="true">
            <EmptyGrowthIcon />
          </div>
          <p className="chart-empty-title">{emptyTitle || '選択した種目の記録がまだありません'}</p>
          <p className="chart-empty-sub">
            {emptySubtitle ||
              '「記録」タブからトレーニングを登録すると、推定1RMや総ボリュームの推移がここに表示されます。'}
          </p>
        </div>
      </div>
    );
  }

  const { isCompact, W, H, margin, maxLabels } = layout;
  const plotH = H - margin.top - margin.bottom;
  const yOf = (val: number) => {
    const span = max - min || 1;
    const ratio = (val - min) / span;
    return margin.top + plotH - ratio * plotH;
  };

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(margin.top + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(margin.top + plotH).toFixed(1)} Z`
      : '';

  const labelStep = Math.max(1, Math.ceil(points.length / maxLabels));
  const minLastGap = Math.max(1, Math.floor(labelStep * 0.6));
  const xLabelPoints = points.filter(
    (_, idx) => idx === 0 || idx === points.length - 1 || (idx % labelStep === 0 && points.length - 1 - idx >= minLastGap)
  );
  const isSinglePoint = points.length === 1;
  const unitLabel = isOneRM ? 'kg (推定1RM)' : 'kg (総ボリューム)';

  return (
    <div id="growthChartContainer" ref={containerRef} className="chart-container">
      {isSinglePoint ? (
        <p className="chart-single-caption">※ 2回目以降の記録から推移線が表示されます</p>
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
        <svg viewBox={`0 0 ${W} ${H}`} className={`growth-svg${isCompact ? ' is-compact' : ''}`} role="img" aria-label="種目成長グラフ">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-area)" stopOpacity="0.24" />
              <stop offset="100%" stopColor="var(--chart-area)" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <text x={margin.left} y={isCompact ? 13 : 15} className="chart-unit-label">
            {unitLabel}
          </text>
          {ticks.map((t) => {
            const y = yOf(t);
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
                  {formatNumber(t)}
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
          {areaPath ? <path d={areaPath} fill={`url(#${gradientId})`} /> : null}
          {points.length > 1 ? (
            <path
              d={linePath}
              fill="none"
              stroke="var(--chart-line)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
          {points.map((p) => {
            const fill = p.isPR ? 'var(--gold)' : 'var(--chart-line)';
            const isSelected = selectedIdx === p.idx;
            return (
              <g
                key={p.entry.id + '_' + p.idx}
                className={`chart-point-group${isSelected ? ' is-selected' : ''}`}
                data-point-idx={p.idx}
                tabIndex={0}
                role="button"
                aria-pressed={isSelected}
                aria-label={`${p.entry.date} ${formatNumber(p.val)}${isOneRM ? 'kg' : 'kgボリューム'}`}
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
                  <>
                    <circle cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r="10" fill="rgba(245, 158, 11, 0.22)" />
                    <text x={p.x.toFixed(1)} y={(p.y - 14).toFixed(1)} textAnchor="middle" className="chart-pr-star">
                      ★ PR
                    </text>
                  </>
                ) : null}
                {isSinglePoint ? (
                  <text
                    x={(p.x + 12).toFixed(1)}
                    y={(p.y + 4).toFixed(1)}
                    textAnchor="start"
                    className="chart-point-value"
                  >
                    {formatNumber(p.val)}kg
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
                {activePoint.entry.isMultiWeight && activePoint.entry.setDetails.length > 1 ? (
                  <span className="tooltip-agg-tag">同日{activePoint.entry.setDetails.length}件集計</span>
                ) : null}
                {activePoint.isPR ? <span className="tooltip-pr">★ 自己ベスト更新</span> : null}
              </div>
              <div className="tooltip-spec">
                {activePoint.entry.isMultiWeight && activePoint.entry.setDetails.length > 0
                  ? `${activePoint.entry.setDetails
                      .map((s) => `${formatWeightDisplay(s.weight, formatNumber)}×${s.reps}×${s.sets}`)
                      .join(' / ')}（計${activePoint.entry.sets}セット）`
                  : `${formatWeightDisplay(activePoint.entry.weight, formatNumber)} × ${activePoint.entry.reps}回 × ${activePoint.entry.sets}セット`}
              </div>
              <div className="tooltip-metrics">
                {activePoint.entry.oneRM === 0 && activePoint.entry.volume === 0 ? (
                  <>
                    <span>
                      推定1RM: <strong>—</strong>
                    </span>
                    <span>
                      総ボリューム: <strong>—</strong>
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      推定1RM: <strong>{formatNumber(activePoint.entry.oneRM)}kg</strong>
                    </span>
                    <span>
                      総ボリューム: <strong>{formatNumber(activePoint.entry.volume)}kg</strong>
                    </span>
                  </>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
