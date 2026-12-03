'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { EmptyRadarIcon } from '@/components/icons/UiIcons';
import { formatNumber } from '@/lib/chartHelpers';
import type { BalanceMetric, BodyPartStatItem } from '@/types/workout';

interface RadarChartProps {
  parts: ReadonlyArray<BodyPartStatItem>;
  metric: BalanceMetric;
}

export function RadarChart({ parts, metric }: RadarChartProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number; isBelow: boolean }>({
    left: 0,
    top: 0,
    isBelow: false,
  });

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

  const activePoint = activeIdx !== null ? dataPoints[activeIdx] ?? null : null;

  useLayoutEffect(() => {
    if (!activePoint || !wrapRef.current || !tooltipRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const tipW = tooltipRef.current.offsetWidth || 180;
    const tipH = tooltipRef.current.offsetHeight || 72;
    const padX = 8;
    const halfW = Math.min(tipW / 2, Math.max(0, rect.width / 2 - padX));
    const anchorX = (activePoint.x / W) * rect.width;
    const anchorY = (activePoint.y / H) * rect.height;

    const minCenter = halfW + padX;
    const maxCenter = Math.max(minCenter, rect.width - halfW - padX);
    const leftPx = Math.min(maxCenter, Math.max(minCenter, anchorX));

    if (anchorY - tipH - 14 < 4) {
      const topPx = Math.max(4, Math.min(rect.height - tipH - 4, anchorY + 16));
      setTooltipPos({ left: leftPx, top: topPx, isBelow: true });
    } else {
      const topPx = Math.max(tipH + 6, Math.min(rect.height - 8, anchorY - 12));
      setTooltipPos({ left: leftPx, top: topPx, isBelow: false });
    }
  }, [activePoint]);

  if (total === 0) {
    return (
      <div className="chart-empty">
        <div className="chart-empty-icon" aria-hidden="true">
          <EmptyRadarIcon />
        </div>
        <p className="chart-empty-title">選択期間のトレーニングデータがありません</p>
        <p className="chart-empty-sub">期間を「直近30日」や「全期間」に切り替えるか、新しい記録を追加してください。</p>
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
          setActiveIdx(null);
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

        {dataPoints.map((d, idx) => (
          <g
            key={d.part.id}
            className="radar-dot-group"
            data-part-idx={idx}
            tabIndex={0}
            role="button"
            aria-label={`${d.part.label} ${d.part.sets}セット`}
            onMouseEnter={() => setActiveIdx(idx)}
            onFocus={() => setActiveIdx(idx)}
            onMouseLeave={() => setActiveIdx(null)}
            onBlur={() => setActiveIdx(null)}
            onClick={(ev) => {
              ev.stopPropagation();
              setActiveIdx(idx);
            }}
          >
            <circle cx={d.x.toFixed(1)} cy={d.y.toFixed(1)} r="14" fill="transparent" />
            <circle
              cx={d.x.toFixed(1)}
              cy={d.y.toFixed(1)}
              r="5"
              fill={d.part.color}
              stroke="var(--chart-dot-stroke)"
              strokeWidth="2"
            />
          </g>
        ))}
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
