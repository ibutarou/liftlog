import type { CardioGrowthMetric, GrowthChartLayout, YAxisScale } from '@/types/workout';

export function formatNumber(n: number | string | null | undefined): string {
  return Number(n || 0).toLocaleString('ja-JP', { maximumFractionDigits: 1 });
}

export function formatWeekly(value: number) {
  return value > 0 && value < 0.05 ? '<0.1' : value.toFixed(1);
}

export function formatShortDate(dateStr: string): string {
  if (typeof dateStr !== 'string') return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function computeNiceTicks(minVal: number, maxVal: number, tickCount: number): YAxisScale {
  if (maxVal <= minVal) {
    const base = Math.max(0, minVal);
    const step = base > 0 ? Math.max(1, Math.ceil(base * 0.25)) : 10;
    const start = Math.max(0, base - step * 2);
    const ticks: number[] = [];
    for (let i = 0; i < tickCount; i += 1) {
      ticks.push(Math.round((start + step * i) * 10) / 10);
    }
    return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
  }

  const range = maxVal - minVal;
  const rawStep = range / Math.max(1, tickCount - 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let niceNorm = 10;
  if (normalized <= 1) niceNorm = 1;
  else if (normalized <= 2) niceNorm = 2;
  else if (normalized <= 2.5) niceNorm = 2.5;
  else if (normalized <= 5) niceNorm = 5;

  const step = niceNorm * magnitude;
  const niceMin = Math.max(0, Math.floor(minVal / step) * step);
  const niceMax = Math.ceil(maxVal / step) * step;

  const ticks: number[] = [];
  for (let val = niceMin; val <= niceMax + step * 0.001; val += step) {
    ticks.push(Math.round(val * 10) / 10);
  }
  return {
    min: ticks[0],
    max: ticks[ticks.length - 1],
    ticks,
  };
}

/**
 * Computes a well-padded Y-axis scale for the growth chart so small variations do not look exaggerated.
 */
export function computeGrowthYAxisScale(values: readonly number[], isOneRM = true): YAxisScale {
  const nums = (Array.isArray(values) ? values : [])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v >= 0);

  if (nums.length === 0) {
    return computeNiceTicks(0, isOneRM ? 40 : 400, 5);
  }

  const rawMin = Math.min(...nums);
  const rawMax = Math.max(...nums);
  if (rawMax <= 0) {
    return computeNiceTicks(0, isOneRM ? 40 : 400, 5);
  }

  const actualRange = rawMax - rawMin;
  const minSpan = Math.max(isOneRM ? 15 : 300, rawMax * 0.25);

  let lo: number;
  let hi: number;
  if (actualRange < minSpan) {
    const mid = (rawMin + rawMax) / 2;
    lo = Math.max(0, mid - minSpan / 2);
    hi = Math.max(mid + minSpan / 2, rawMax + minSpan * 0.15);
    if (lo <= rawMax * 0.2) {
      lo = 0;
    }
  } else {
    const pad = actualRange * 0.18;
    lo = rawMin <= rawMax * 0.3 ? 0 : Math.max(0, rawMin - pad);
    hi = rawMax + pad;
  }

  return computeNiceTicks(lo, hi, 5);
}

const PACE_TICK_STEPS = [5, 10, 15, 30, 60, 120, 300, 600];

/**
 * Computes a well-padded Y-axis scale for cardio growth metrics (distance km, duration min, or pace sec/km).
 */
export function computeCardioYAxisScale(values: readonly number[], metric: CardioGrowthMetric): YAxisScale {
  const nums = (Array.isArray(values) ? values : [])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0);

  if (metric === 'pace') {
    if (nums.length === 0) {
      return { min: 240, max: 480, ticks: [240, 300, 360, 420, 480] };
    }
    const rawMin = Math.min(...nums);
    const rawMax = Math.max(...nums);
    const actualRange = rawMax - rawMin;
    const minSpan = Math.max(60, rawMax * 0.15);
    let lo: number;
    let hi: number;
    if (actualRange < minSpan) {
      const mid = (rawMin + rawMax) / 2;
      lo = Math.max(60, mid - minSpan / 2);
      hi = mid + minSpan / 2;
    } else {
      const pad = actualRange * 0.18;
      lo = Math.max(30, rawMin - pad);
      hi = rawMax + pad;
    }
    const rawStep = (hi - lo) / 4;
    const step = PACE_TICK_STEPS.find((s) => s >= rawStep) ?? Math.ceil(rawStep / 60) * 60;
    const niceMin = Math.max(0, Math.floor(lo / step) * step);
    const niceMax = Math.ceil(hi / step) * step;
    const ticks: number[] = [];
    for (let v = niceMin; v <= niceMax + 0.001; v += step) {
      ticks.push(Math.round(v));
    }
    return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
  }

  if (nums.length === 0) {
    return computeNiceTicks(0, metric === 'distance' ? 10 : 60, 5);
  }
  const rawMin = Math.min(...nums);
  const rawMax = Math.max(...nums);
  const actualRange = rawMax - rawMin;
  const minSpan = Math.max(metric === 'distance' ? 2 : 15, rawMax * 0.25);

  let lo: number;
  let hi: number;
  if (actualRange < minSpan) {
    const mid = (rawMin + rawMax) / 2;
    lo = Math.max(0, mid - minSpan / 2);
    hi = Math.max(mid + minSpan / 2, rawMax + minSpan * 0.15);
    if (lo <= rawMax * 0.2) lo = 0;
  } else {
    const pad = actualRange * 0.18;
    lo = rawMin <= rawMax * 0.3 ? 0 : Math.max(0, rawMin - pad);
    hi = rawMax + pad;
  }
  return computeNiceTicks(lo, hi, 5);
}

/**
 * Formats X-axis labels cleanly, appending (1), (2) suffixes only if duplicate dates exist.
 */
export function buildGrowthXAxisLabels(entries: ReadonlyArray<{ date?: string }>): string[] {
  const list = Array.isArray(entries) ? entries : [];
  const totals = new Map<string, number>();
  for (const e of list) {
    const key = e && typeof e.date === 'string' ? e.date.trim() : '';
    totals.set(key, (totals.get(key) || 0) + 1);
  }
  const seen = new Map<string, number>();
  return list.map((e) => {
    const key = e && typeof e.date === 'string' ? e.date.trim() : '';
    const base = formatShortDate(key);
    if ((totals.get(key) || 0) <= 1) {
      return base;
    }
    const nextCount = (seen.get(key) || 0) + 1;
    seen.set(key, nextCount);
    return `${base} (${nextCount})`;
  });
}

/**
 * Computes responsive SVG geometry for the growth chart based on container/viewport width.
 */
export function computeGrowthChartLayout({
  containerWidth = 680,
  viewportWidth = 1024,
}: { containerWidth?: number; viewportWidth?: number } = {}): GrowthChartLayout {
  const isCompact = viewportWidth > 0 && viewportWidth < 640;
  if (isCompact) {
    const resolvedW =
      containerWidth > 0 ? Math.max(260, Math.round(containerWidth)) : Math.max(280, Math.round(viewportWidth - 36));
    return {
      isCompact: true,
      W: resolvedW,
      H: 268,
      margin: { top: 24, right: 14, bottom: 32, left: 40 },
      maxLabels: 4,
    };
  }
  return {
    isCompact: false,
    W: 680,
    H: 310,
    margin: { top: 28, right: 24, bottom: 40, left: 58 },
    maxLabels: 6,
  };
}

export interface ChartTooltipPosition {
  left: number;
  top: number;
  isBelow: boolean;
}

/**
 * Computes viewport/container-clamped tooltip coordinates above or below a chart point.
 */
export function computeChartTooltipPosition({
  anchorX,
  anchorY,
  containerWidth,
  containerHeight,
  tooltipWidth,
  tooltipHeight,
  padX = 8,
  gapY = 12,
}: {
  anchorX: number;
  anchorY: number;
  containerWidth: number;
  containerHeight: number;
  tooltipWidth: number;
  tooltipHeight: number;
  padX?: number;
  gapY?: number;
}): ChartTooltipPosition {
  const cw = Math.max(1, Number(containerWidth) || 0);
  const ch = Math.max(1, Number(containerHeight) || 0);
  const tw = Math.max(1, Number(tooltipWidth) || 180);
  const th = Math.max(1, Number(tooltipHeight) || 72);

  const halfW = Math.min(tw / 2, Math.max(0, cw / 2 - padX));
  const minCenter = halfW + padX;
  const maxCenter = Math.max(minCenter, cw - halfW - padX);
  const left = Math.min(maxCenter, Math.max(minCenter, anchorX));

  if (anchorY - th - gapY < 4) {
    const top = Math.max(4, Math.min(Math.max(4, ch - th - 4), anchorY + gapY + 4));
    return { left, top, isBelow: true };
  }

  const top = Math.max(th + 4, Math.min(Math.max(th + 4, ch - 4), anchorY - gapY));
  return { left, top, isBelow: false };
}
