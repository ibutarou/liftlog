'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EmptyRadarIcon } from '@/components/icons/UiIcons';
import { computeChartTooltipPosition, formatNumber } from '@/lib/chartHelpers';
import type { BalanceMetric, BodyPartStatItem } from '@/types/workout';

interface RadarChartProps {
  parts: ReadonlyArray<BodyPartStatItem>;
  metric: BalanceMetric;
  hasAnyWorkouts?: boolean;
}

export function RadarChart({ parts, metric, hasAnyWorkouts = true }: RadarChartProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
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
  }, [parts, metric]);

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

  const total = parts.reduce((acc, p) => acc + (metric === 'sets' ? p.sets : p.volume), 0);

  const W = 400;
  const H = 340;
  const cx = W / 2;
  const cy = H / 2 + 4;
  const radius = 104;
  const count = parts.length || 6;

  const values = parts.map((p) => (metric === 'sets' ? p.sets : p.volumeShare));
  const maxVal = Math.max(1, ...values);
  const angleAt = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / count;

  const dataPoints = parts.map((part, i) => {
    const a = angleAt(i);
    const val = metric === 'sets' ? part.sets : part.volumeShare;
    const ratio = maxVal > 0 ? val / maxVal : 0;
    const r = radius * ratio;
    return {
      part,
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a),
    };
  });

  const activeIdx = hoveredIdx !== null ? hoveredIdx : selectedIdx;
  const activePoint = activeIdx !== null ? dataPoints[activeIdx] ?? null : null;

  useLayoutEffect(() => {
    if (!activePoint || !wrapRef.current || !tooltipRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pos = computeChartTooltipPosition({
      anchorX: (activePoint.x / W) * rect.width,
      anchorY: (activePoint.y / H) * rect.height,
      containerWidth: rect.width,
      containerHeight: rect.height,
      tooltipWidth: tooltipRef.current.offsetWidth || 180,
      tooltipHeight: tooltipRef.current.offsetHeight || 72,
    });
    setTooltipPos(pos);
  }, [activePoint]);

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
      : '期間を「直近30日」や「全期間」に切り替えるか、新しい記録を追加してください。';
    return (
      <div className="chart-empty">
        <div className="chart-empty-icon" aria-hidden="true">
          <EmptyRadarIcon />
        </div>
        <p className="chart-empty-title">{emptyTitle}</p>
        <p className="chart-empty-sub">{emptySub}</p>
      </div>
    );
  }

  const ringLevels = [0.25, 0.5, 0.75, 1];
  const polygonPoints = dataPoints.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`).join(' ');

  return (
    <div
      ref={wrapRef}
      className="svg-chart-wrap radar-wrap"
      onClick={(ev) => {
        if (!(ev.target instanceof Element) || !ev.target.closest('.radar-dot-group')) {
          setSelectedIdx(null);
          setHoveredIdx(null);
        }
      }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="radar-svg" role="img" aria-label="部位バランスレーダーチャート">
        {ringLevels.map((level) => {
          const pts = parts
            .map((_, i) => {
              const a = angleAt(i);
              const r = radius * level;
              return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
            })
            .join(' ');
          return <polygon key={level} points={pts} fill="none" stroke="var(--chart-grid)" strokeWidth="1" />;
        })}

        {parts.map((part, i) => {
          const a = angleAt(i);
          const x2 = cx + radius * Math.cos(a);
          const y2 = cy + radius * Math.sin(a);
          const labelR = radius + 28;
          const lx = cx + labelR * Math.cos(a);
          const ly = cy + labelR * Math.sin(a);

          let anchor: 'start' | 'middle' | 'end' = 'middle';
          if (Math.cos(a) > 0.25) anchor = 'start';
          else if (Math.cos(a) < -0.25) anchor = 'end';

          const subText = metric === 'sets' ? `${part.sets} set` : `${part.volumeShare}%`;
          const isZero = part.sets === 0;

          return (
            <g key={part.id}>
              <line
                x1={cx}
                y1={cy}
                x2={x2.toFixed(1)}
                y2={y2.toFixed(1)}
                stroke="var(--chart-axis-line)"
                strokeWidth="1"
              />
              <text x={lx.toFixed(1)} y={(ly - 2).toFixed(1)} textAnchor={anchor} className={`radar-label ${isZero ? 'is-zero' : ''}`}>
                {part.label}
              </text>
              <text
                x={lx.toFixed(1)}
                y={(ly + 14).toFixed(1)}
                textAnchor={anchor}
                className={`radar-sublabel ${isZero ? 'is-zero' : ''}`}
              >
                {subText}
              </text>
            </g>
          );
        })}

        <polygon
          points={polygonPoints}
          fill="var(--radar-fill)"
          stroke="var(--chart-line)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {dataPoints.map((d, idx) => {
          const isSelected = selectedIdx === idx;
          return (
            <g
              key={d.part.id}
              className={`radar-dot-group${isSelected ? ' is-selected' : ''}`}
              data-part-idx={idx}
              tabIndex={0}
              role="button"
              aria-pressed={isSelected}
              aria-label={`${d.part.label} ${d.part.sets}セット`}
              onPointerEnter={(ev) => {
                if (ev.pointerType === 'mouse') setHoveredIdx(idx);
              }}
              onPointerLeave={(ev) => {
                if (ev.pointerType === 'mouse') setHoveredIdx(null);
              }}
              onFocus={(ev) => {
                if (ev.currentTarget.matches(':focus-visible')) setHoveredIdx(idx);
              }}
              onBlur={() => setHoveredIdx(null)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                  ev.preventDefault();
                  setHoveredIdx(null);
                  setSelectedIdx((prev) => (prev === idx ? null : idx));
                }
              }}
              onClick={(ev) => {
                ev.stopPropagation();
                setHoveredIdx(null);
                setSelectedIdx((prev) => (prev === idx ? null : idx));
              }}
            >
              <circle cx={d.x.toFixed(1)} cy={d.y.toFixed(1)} r="20" fill="transparent" />
              <circle
                cx={d.x.toFixed(1)}
                cy={d.y.toFixed(1)}
                r="10"
                fill="none"
                stroke={d.part.color}
                strokeWidth="2"
                className="chart-active-ring"
              />
              <circle
                cx={d.x.toFixed(1)}
                cy={d.y.toFixed(1)}
                r="5.5"
                fill={d.part.color}
                stroke="var(--chart-dot-stroke)"
                strokeWidth="2"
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
            <div className="tooltip-date">{activePoint.part.label}</div>
            <div className="tooltip-metrics">
              <span>
                セット数:{' '}
                <strong>
                  {activePoint.part.sets} set ({activePoint.part.setsShare}%)
                </strong>
              </span>
              <span>
                ボリューム:{' '}
                <strong>
                  {formatNumber(activePoint.part.volume)}kg ({activePoint.part.volumeShare}%)
                </strong>
              </span>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
