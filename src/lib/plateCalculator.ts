import { PLATE_CONFIG } from '@/lib/constants';
import type {
  PlateCalculationResult,
  PlateItem,
} from '@/types/workout';

const CENTI_SCALE = 100;
const MAX_DP_UNITS = 2000;

export function toCentiKg(kg: number): number {
  if (!Number.isFinite(kg)) return 0;
  return Math.round(kg * CENTI_SCALE);
}

export function centiToKg(centi: number): number {
  return Math.round(centi) / CENTI_SCALE;
}

function neededCentiToPerSideKg(neededCenti: number): number {
  return Math.round(neededCenti * 5) / 1000;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

/**
 * Sanitizes, deduplicates, and sorts plate weights descending (heaviest first).
 */
export function sanitizeAvailablePlates(plates?: ReadonlyArray<number>): number[] {
  if (!Array.isArray(plates)) return [];
  const seen = new Set<number>();
  const centiList: number[] = [];

  for (const raw of plates) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) continue;
    const centi = toCentiKg(num);
    if (centi <= 0 || seen.has(centi)) continue;
    seen.add(centi);
    centiList.push(centi);
  }

  centiList.sort((a, b) => b - a);
  return centiList.map(centiToKg);
}

interface InternalLoadResult {
  counts: number[];
  totalUsedCenti: number;
  totalPlateCount: number;
}

function greedyLoad(budgetTotalCenti: number, platesCentiDesc: ReadonlyArray<number>): InternalLoadResult {
  const counts = new Array<number>(platesCentiDesc.length).fill(0);
  let remaining = Math.max(0, Math.floor(budgetTotalCenti));
  let totalUsedCenti = 0;
  let totalPlateCount = 0;

  for (let i = 0; i < platesCentiDesc.length; i += 1) {
    const pairCenti = platesCentiDesc[i] * 2;
    if (pairCenti <= 0) continue;
    const count = Math.floor(remaining / pairCenti);
    if (count > 0) {
      counts[i] = count;
      const used = count * pairCenti;
      remaining -= used;
      totalUsedCenti += used;
      totalPlateCount += count;
    }
  }

  return { counts, totalUsedCenti, totalPlateCount };
}

function isBetterCountVector(a: ReadonlyArray<number>, b: ReadonlyArray<number>): boolean {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

function dpClosestLoad(
  neededTotalCenti: number,
  platesCentiDesc: ReadonlyArray<number>
): InternalLoadResult | null {
  const pairCentis = platesCentiDesc.map((p) => p * 2);
  let pairGcd = pairCentis[0];
  let minPair = pairCentis[0];
  for (let i = 1; i < pairCentis.length; i += 1) {
    pairGcd = gcd(pairGcd, pairCentis[i]);
    if (pairCentis[i] < minPair) minPair = pairCentis[i];
  }

  const maxCenti = neededTotalCenti + minPair;
  const maxUnits = Math.ceil(maxCenti / pairGcd);
  if (maxUnits > MAX_DP_UNITS || maxUnits <= 0) {
    return null;
  }

  const unitWeights = pairCentis.map((p) => Math.round(p / pairGcd));
  const dpCounts: Array<number[] | null> = new Array(maxUnits + 1).fill(null);
  const dpTotals = new Array<number>(maxUnits + 1).fill(Number.POSITIVE_INFINITY);
  dpCounts[0] = new Array<number>(platesCentiDesc.length).fill(0);
  dpTotals[0] = 0;

  for (let u = 1; u <= maxUnits; u += 1) {
    for (let i = 0; i < unitWeights.length; i += 1) {
      const w = unitWeights[i];
      if (w > u) continue;
      const prevCounts = dpCounts[u - w];
      if (!prevCounts) continue;
      const candidateTotal = dpTotals[u - w] + 1;
      const candidateVec = prevCounts.slice();
      candidateVec[i] += 1;

      if (
        candidateTotal < dpTotals[u] ||
        (candidateTotal === dpTotals[u] && dpCounts[u] !== null && isBetterCountVector(candidateVec, dpCounts[u]!))
      ) {
        dpTotals[u] = candidateTotal;
        dpCounts[u] = candidateVec;
      }
    }
  }

  let bestUnit = 0;
  let bestDist = neededTotalCenti;

  for (let u = 0; u <= maxUnits; u += 1) {
    if (dpCounts[u] === null) continue;
    const sumCenti = u * pairGcd;
    const dist = Math.abs(sumCenti - neededTotalCenti);
    if (dist < bestDist) {
      bestDist = dist;
      bestUnit = u;
    } else if (dist === bestDist && sumCenti < bestUnit * pairGcd) {
      bestUnit = u;
    }
  }

  const chosenCounts = dpCounts[bestUnit] ?? new Array<number>(platesCentiDesc.length).fill(0);
  return {
    counts: chosenCounts,
    totalUsedCenti: bestUnit * pairGcd,
    totalPlateCount: dpTotals[bestUnit] === Number.POSITIVE_INFINITY ? 0 : dpTotals[bestUnit],
  };
}

function countsToPlateItems(
  counts: ReadonlyArray<number>,
  platesCentiDesc: ReadonlyArray<number>
): { plates: PlateItem[]; perSidePlateCenti: number } {
  const plates: PlateItem[] = [];
  let perSidePlateCenti = 0;
  for (let i = 0; i < platesCentiDesc.length; i += 1) {
    const count = counts[i] ?? 0;
    if (count > 0) {
      const weightKg = centiToKg(platesCentiDesc[i]);
      plates.push({ weightKg, count });
      perSidePlateCenti += platesCentiDesc[i] * count;
    }
  }
  return { plates, perSidePlateCenti };
}

export interface CalculatePlateBreakdownParams {
  targetWeightKg: number;
  barWeightKg?: number;
  availablePlatesKg?: ReadonlyArray<number>;
}

/**
 * Calculates per-side plate breakdown (heaviest first) using integer centi-kg math
 * to avoid IEEE-754 floating-point drift.
 */
export function calculatePlateBreakdown({
  targetWeightKg,
  barWeightKg,
  availablePlatesKg,
}: CalculatePlateBreakdownParams): PlateCalculationResult {
  const rawBar = barWeightKg === undefined ? PLATE_CONFIG.defaultBarWeightKg : barWeightKg;
  const barCenti = Number.isFinite(rawBar) && rawBar > 0 ? toCentiKg(rawBar) : 0;
  const normalizedBarKg = centiToKg(barCenti);

  const rawTarget = Number(targetWeightKg);
  const targetCenti = Number.isFinite(rawTarget) ? toCentiKg(rawTarget) : 0;

  if (!Number.isFinite(rawTarget) || targetCenti <= 0) {
    return {
      status: 'zero_or_negative',
      targetWeightKg: Number.isFinite(rawTarget) ? centiToKg(targetCenti) : 0,
      barWeightKg: normalizedBarKg,
      targetPerSideKg: 0,
      perSidePlateKg: 0,
      achievedTotalKg: 0,
      differenceKg: 0,
      shortfallKg: 0,
      excessKg: 0,
      isExact: false,
      plates: [],
    };
  }

  const normalizedTargetKg = centiToKg(targetCenti);

  if (targetCenti < barCenti) {
    const excessCenti = barCenti - targetCenti;
    return {
      status: 'below_bar',
      targetWeightKg: normalizedTargetKg,
      barWeightKg: normalizedBarKg,
      targetPerSideKg: 0,
      perSidePlateKg: 0,
      achievedTotalKg: normalizedBarKg,
      differenceKg: centiToKg(excessCenti),
      shortfallKg: 0,
      excessKg: centiToKg(excessCenti),
      isExact: false,
      plates: [],
    };
  }

  if (targetCenti === barCenti) {
    return {
      status: 'bar_only',
      targetWeightKg: normalizedTargetKg,
      barWeightKg: normalizedBarKg,
      targetPerSideKg: 0,
      perSidePlateKg: 0,
      achievedTotalKg: normalizedBarKg,
      differenceKg: 0,
      shortfallKg: 0,
      excessKg: 0,
      isExact: true,
      plates: [],
    };
  }

  const neededTotalCenti = targetCenti - barCenti;
  const targetPerSideKg = neededCentiToPerSideKg(neededTotalCenti);

  const sanitizedPlates =
    availablePlatesKg === undefined
      ? [...PLATE_CONFIG.defaultEnabledPlatesKg]
      : sanitizeAvailablePlates(availablePlatesKg);
  const platesCentiDesc = sanitizedPlates.map(toCentiKg);

  if (platesCentiDesc.length === 0) {
    return {
      status: 'no_plates_enabled',
      targetWeightKg: normalizedTargetKg,
      barWeightKg: normalizedBarKg,
      targetPerSideKg,
      perSidePlateKg: 0,
      achievedTotalKg: normalizedBarKg,
      differenceKg: centiToKg(-neededTotalCenti),
      shortfallKg: centiToKg(neededTotalCenti),
      excessKg: 0,
      isExact: false,
      plates: [],
    };
  }

  const lower = greedyLoad(neededTotalCenti, platesCentiDesc);
  let chosen: InternalLoadResult = lower;

  if (lower.totalUsedCenti !== neededTotalCenti) {
    const minPlateCenti = platesCentiDesc[platesCentiDesc.length - 1];
    const allMultiplesOfMin = platesCentiDesc.every((p) => p % minPlateCenti === 0);

    if (allMultiplesOfMin) {
      const upper = greedyLoad(lower.totalUsedCenti + minPlateCenti * 2, platesCentiDesc);
      const lowerDist = neededTotalCenti - lower.totalUsedCenti;
      const upperDist = upper.totalUsedCenti - neededTotalCenti;
      if (upperDist < lowerDist) {
        chosen = upper;
      }
    } else {
      const dpResult = dpClosestLoad(neededTotalCenti, platesCentiDesc);
      if (dpResult) {
        chosen = dpResult;
      } else {
        const upper = greedyLoad(lower.totalUsedCenti + minPlateCenti * 2, platesCentiDesc);
        const lowerDist = neededTotalCenti - lower.totalUsedCenti;
        const upperDist = upper.totalUsedCenti - neededTotalCenti;
        if (upperDist < lowerDist) {
          chosen = upper;
        }
      }
    }
  }

  const { plates, perSidePlateCenti } = countsToPlateItems(chosen.counts, platesCentiDesc);
  const achievedTotalCenti = barCenti + chosen.totalUsedCenti;
  const diffCenti = achievedTotalCenti - targetCenti;
  const isExact = diffCenti === 0;

  return {
    status: isExact ? 'exact' : 'approximate',
    targetWeightKg: normalizedTargetKg,
    barWeightKg: normalizedBarKg,
    targetPerSideKg,
    perSidePlateKg: centiToKg(perSidePlateCenti),
    achievedTotalKg: centiToKg(achievedTotalCenti),
    differenceKg: centiToKg(diffCenti),
    shortfallKg: diffCenti < 0 ? centiToKg(-diffCenti) : 0,
    excessKg: diffCenti > 0 ? centiToKg(diffCenti) : 0,
    isExact,
    plates,
  };
}

/**
 * Formats a plate or barbell weight cleanly without trailing decimals or float noise.
 */
export function formatPlateWeight(kg: number): string {
  if (!Number.isFinite(kg)) return '0';
  const centi = toCentiKg(kg);
  const sign = centi < 0 ? '-' : '';
  const absCenti = Math.abs(centi);
  const whole = Math.floor(absCenti / 100);
  const frac = absCenti % 100;
  if (frac === 0) return `${sign}${whole}`;
  if (frac % 10 === 0) return `${sign}${whole}.${frac / 10}`;
  return `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

/**
 * Formats a concise 1-line summary for compact UI previews (e.g. inside WeightSliderPanel).
 */
export function formatPlateCompactSummary(result: PlateCalculationResult): string {
  switch (result.status) {
    case 'zero_or_negative':
      return '重量を入力';
    case 'below_bar':
      return 'バー未満・プレート不要';
    case 'bar_only':
      return 'バーのみ・プレート不要';
    case 'no_plates_enabled':
      return '使用プレート未選択';
    case 'exact': {
      if (result.plates.length === 0) return 'プレート不要';
      return result.plates.map((p) => `${formatPlateWeight(p.weightKg)}×${p.count}`).join(' + ');
    }
    case 'approximate': {
      const platesText =
        result.plates.length > 0
          ? result.plates.map((p) => `${formatPlateWeight(p.weightKg)}×${p.count}`).join(' + ')
          : 'バーのみ';
      const diffLabel =
        result.shortfallKg > 0
          ? `残${formatPlateWeight(result.shortfallKg)}kg`
          : `+${formatPlateWeight(result.excessKg)}kg`;
      return `${platesText}（${diffLabel}）`;
    }
  }
}

/**
 * Adjusts a plate calculator weight input string cleanly using integer centi-kg arithmetic.
 */
export function stepPlateWeightValue(rawValue: string, deltaKg: number): string {
  const trimmed = typeof rawValue === 'string' ? rawValue.trim() : '';
  const parsed = trimmed !== '' ? Number(trimmed) : 0;
  const baseCenti = Number.isFinite(parsed) && parsed > 0 ? toCentiKg(parsed) : 0;
  const deltaCenti = Number.isFinite(deltaKg) ? toCentiKg(deltaKg) : 0;
  const nextCenti = Math.max(0, baseCenti + deltaCenti);
  return formatPlateWeight(centiToKg(nextCenti));
}

/**
 * Resolves which set index and initial weight string to inherit when opening the plate calculator.
 */
export function resolveInitialPlateTarget(
  sets: ReadonlyArray<{ weight: string; completed: boolean }>,
  activeWeightIdx: number | null,
  explicitSetIdx?: number | null
): { setIdx: number; weight: string } {
  if (!Array.isArray(sets) || sets.length === 0) {
    return { setIdx: 0, weight: '' };
  }

  if (
    typeof explicitSetIdx === 'number' &&
    Number.isInteger(explicitSetIdx) &&
    explicitSetIdx >= 0 &&
    explicitSetIdx < sets.length
  ) {
    return { setIdx: explicitSetIdx, weight: String(sets[explicitSetIdx].weight ?? '') };
  }

  if (
    typeof activeWeightIdx === 'number' &&
    Number.isInteger(activeWeightIdx) &&
    activeWeightIdx >= 0 &&
    activeWeightIdx < sets.length
  ) {
    return { setIdx: activeWeightIdx, weight: String(sets[activeWeightIdx].weight ?? '') };
  }

  const firstUncompletedIdx = sets.findIndex((row) => !row.completed);
  let lastNonEmptyWeight = '';
  for (let i = sets.length - 1; i >= 0; i -= 1) {
    const w = String(sets[i]?.weight ?? '').trim();
    if (w !== '') {
      lastNonEmptyWeight = String(sets[i].weight);
      break;
    }
  }

  if (firstUncompletedIdx !== -1) {
    const currentWeight = String(sets[firstUncompletedIdx]?.weight ?? '');
    if (currentWeight.trim() !== '') {
      return { setIdx: firstUncompletedIdx, weight: currentWeight };
    }
    return { setIdx: firstUncompletedIdx, weight: lastNonEmptyWeight };
  }

  const fallbackIdx = sets.length - 1;
  const fallbackWeight = String(sets[fallbackIdx]?.weight ?? '');
  return {
    setIdx: fallbackIdx,
    weight: fallbackWeight.trim() !== '' ? fallbackWeight : lastNonEmptyWeight,
  };
}
