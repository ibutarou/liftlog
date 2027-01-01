'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { computeChartTooltipPosition, formatNumber, formatWeekly } from '@/lib/chartHelpers';
import { type BalanceChart } from './balanceChart';

export function RadarChart({ points, max, metric }: BalanceChart) {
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
  }, [points, metric]);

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

  const W = 400;
  const H = 340;
  const cx = W / 2;
  const cy = H / 2 + 4;
  const radius = 104;
  const angleAt = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / points.length;

  const dataPoints = points.map((point, i) => {
    const a = angleAt(i);
    const r = radius * point.value / max;
    return {
      ...point,
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a),
    };
  });

  const activeIdx = hoveredIdx !== null ? hoveredIdx : selectedIdx;
  const activePoint = activeIdx !== null ? dataPoints[activeIdx] ?? null : null;

  const anchorX = activePoint?.x;
  const anchorY = activePoint?.y;
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const tooltip = tooltipRef.current;
    if (anchorX === undefined || anchorY === undefined || !wrap || !tooltip) return;

    const reposition = () => {
      const rect = wrap.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      setTooltipPos(computeChartTooltipPosition({
        anchorX: (anchorX / W) * rect.width,
        anchorY: (anchorY / H) * rect.height,
        containerWidth: rect.width,
        containerHeight: rect.height,
        tooltipWidth: tooltip.offsetWidth,
        tooltipHeight: tooltip.offsetHeight,
      }));
    };
    reposition();
    const observer = new ResizeObserver(reposition);
    observer.observe(wrap);
    observer.observe(tooltip);
    return () => observer.disconnect();
  }, [anchorX, anchorY]);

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
      <svg viewBox={`0 0 ${W} ${H}`} className="radar-svg" role="group" aria-label="部位バランスレーダーチャート">
        {ringLevels.map((level) => {
          const pts = points
            .map((_, i) => {
              const a = angleAt(i);
              const r = radius * level;
              return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
            })
            .join(' ');
          return <polygon key={level} points={pts} fill="none" stroke="var(--chart-grid)" strokeWidth="1" />;
        })}

        {points.map(({ part, label, value }, i) => {
          const a = angleAt(i);
          const x2 = cx + radius * Math.cos(a);
          const y2 = cy + radius * Math.sin(a);
          const labelR = radius + 28;
          const lx = cx + labelR * Math.cos(a);
          const ly = cy + labelR * Math.sin(a);

          let anchor: 'start' | 'middle' | 'end' = 'middle';
          if (Math.cos(a) > 0.25) anchor = 'start';
          else if (Math.cos(a) < -0.25) anchor = 'end';

          const isZero = value === 0;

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
                {label}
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
              aria-label={`${d.part.label} ${d.detail}`}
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
              {metric === 'sets' ? (
                <>
                  <strong>直接セット {activePoint.detail}</strong>
                  <span>週平均換算 {formatWeekly(activePoint.part.weeklyAdjustedSets)} set/週（直接 {formatWeekly(activePoint.part.weeklyDirectSets)} ＋ 補助 {formatWeekly(activePoint.part.weeklyIndirectSets)}）</span>
                  <span>総重量 {formatNumber(activePoint.part.volume)} kg（{activePoint.part.volumeShare}%）</span>
                </>
              ) : metric === 'volume' ? (
                <>
                  <strong>ボリューム {activePoint.detail}</strong>
                  <span>週平均換算 {formatWeekly(activePoint.part.weeklyAdjustedSets)} set/週（直接 {formatWeekly(activePoint.part.weeklyDirectSets)} ＋ 補助 {formatWeekly(activePoint.part.weeklyIndirectSets)}）</span>
                  <span>期間内の直接記録 {activePoint.part.sets} set（{activePoint.part.setsShare}%）</span>
                </>
              ) : (
                <>
                  <strong>週平均換算 {formatWeekly(activePoint.part.weeklyAdjustedSets)} set/週</strong>
                  <span>直接 {formatWeekly(activePoint.part.weeklyDirectSets)} ＋ 補助 {formatWeekly(activePoint.part.weeklyIndirectSets)} set/週</span>
                  <span>期間内の直接記録 {activePoint.part.sets} set（{activePoint.part.setsShare}%）</span>
                  <span>総重量 {formatNumber(activePoint.part.volume)} kg（{activePoint.part.volumeShare}%）</span>
                </>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
