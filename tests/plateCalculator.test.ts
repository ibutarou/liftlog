import { describe, expect, it } from 'vitest';

import {
  calculatePlateBreakdown,
  formatPlateCompactSummary,
  formatPlateWeight,
  resolveInitialPlateTarget,
  sanitizeAvailablePlates,
  stepPlateWeightValue,
} from '@/lib/plateCalculator';

describe('plateCalculator', () => {
  it('calculates exact per-side plates in descending weight order for divisible barbell loads', () => {
    const res65 = calculatePlateBreakdown({ targetWeightKg: 65, barWeightKg: 20 });
    expect(res65).toEqual({
      status: 'exact',
      targetWeightKg: 65,
      barWeightKg: 20,
      targetPerSideKg: 22.5,
      perSidePlateKg: 22.5,
      achievedTotalKg: 65,
      differenceKg: 0,
      shortfallKg: 0,
      excessKg: 0,
      isExact: true,
      plates: [
        { weightKg: 20, count: 1 },
        { weightKg: 2.5, count: 1 },
      ],
    });

    const res100 = calculatePlateBreakdown({ targetWeightKg: 100 });
    expect(res100.status).toBe('exact');
    expect(res100.barWeightKg).toBe(20);
    expect(res100.perSidePlateKg).toBe(40);
    expect(res100.plates).toEqual([{ weightKg: 20, count: 2 }]);

    // Default plate set omits 25kg; enabling 25kg changes 70kg (25kg per side) to 25x1
    const res70Default = calculatePlateBreakdown({ targetWeightKg: 70, barWeightKg: 20 });
    expect(res70Default.plates).toEqual([
      { weightKg: 20, count: 1 },
      { weightKg: 5, count: 1 },
    ]);

    const res70With25 = calculatePlateBreakdown({
      targetWeightKg: 70,
      barWeightKg: 20,
      availablePlatesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
    });
    expect(res70With25.plates).toEqual([{ weightKg: 25, count: 1 }]);

    // 15kg and 10kg bar presets
    const res15Bar = calculatePlateBreakdown({ targetWeightKg: 55, barWeightKg: 15 });
    expect(res15Bar.status).toBe('exact');
    expect(res15Bar.perSidePlateKg).toBe(20);
    expect(res15Bar.plates).toEqual([{ weightKg: 20, count: 1 }]);

    const res10Bar = calculatePlateBreakdown({ targetWeightKg: 35, barWeightKg: 10 });
    expect(res10Bar.status).toBe('exact');
    expect(res10Bar.perSidePlateKg).toBe(12.5);
    expect(res10Bar.plates).toEqual([
      { weightKg: 10, count: 1 },
      { weightKg: 2.5, count: 1 },
    ]);

    // Bar-only exact weight
    const resBarOnly = calculatePlateBreakdown({ targetWeightKg: 20, barWeightKg: 20 });
    expect(resBarOnly.status).toBe('bar_only');
    expect(resBarOnly.isExact).toBe(true);
    expect(resBarOnly.achievedTotalKg).toBe(20);
    expect(resBarOnly.plates).toEqual([]);

    // Unsorted custom plate array still outputs heaviest first
    const resUnordered = calculatePlateBreakdown({
      targetWeightKg: 97.5,
      barWeightKg: 20,
      availablePlatesKg: [1.25, 5, 20, 2.5, 10, 15],
    });
    expect(resUnordered.status).toBe('exact');
    expect(resUnordered.plates).toEqual([
      { weightKg: 20, count: 1 },
      { weightKg: 15, count: 1 },
      { weightKg: 2.5, count: 1 },
      { weightKg: 1.25, count: 1 },
    ]);
  });

  it('handles below-bar, zero, negative, and NaN weights safely without throwing', () => {
    const resBelow = calculatePlateBreakdown({ targetWeightKg: 15, barWeightKg: 20 });
    expect(resBelow.status).toBe('below_bar');
    expect(resBelow.isExact).toBe(false);
    expect(resBelow.plates).toEqual([]);
    expect(resBelow.achievedTotalKg).toBe(20);
    expect(resBelow.excessKg).toBe(5);
    expect(resBelow.shortfallKg).toBe(0);

    const resZero = calculatePlateBreakdown({ targetWeightKg: 0, barWeightKg: 20 });
    expect(resZero.status).toBe('zero_or_negative');
    expect(resZero.plates).toEqual([]);
    expect(resZero.achievedTotalKg).toBe(0);

    const resNegative = calculatePlateBreakdown({ targetWeightKg: -5, barWeightKg: 20 });
    expect(resNegative.status).toBe('zero_or_negative');
    expect(resNegative.plates).toEqual([]);

    const resZeroMachine = calculatePlateBreakdown({ targetWeightKg: 0, barWeightKg: 0 });
    expect(resZeroMachine.status).toBe('zero_or_negative');
    expect(resZeroMachine.barWeightKg).toBe(0);

    const resNaN = calculatePlateBreakdown({ targetWeightKg: Number.NaN, barWeightKg: 20 });
    expect(resNaN.status).toBe('zero_or_negative');
    expect(resNaN.plates).toEqual([]);

    const resNegBar = calculatePlateBreakdown({ targetWeightKg: 40, barWeightKg: -10 });
    expect(resNegBar.barWeightKg).toBe(0);
    expect(resNegBar.status).toBe('exact');
    expect(resNegBar.plates).toEqual([{ weightKg: 20, count: 1 }]);
  });

  it('calculates closest combination with shortfall or excess for non-divisible weights', () => {
    // 61kg with 20kg bar and min 1.25kg plate (2.5kg total increments):
    // 60kg (diff 1kg) vs 62.5kg (diff 1.5kg) -> chooses 60kg with 1kg shortfall
    const res61 = calculatePlateBreakdown({ targetWeightKg: 61, barWeightKg: 20 });
    expect(res61.status).toBe('approximate');
    expect(res61.isExact).toBe(false);
    expect(res61.achievedTotalKg).toBe(60);
    expect(res61.perSidePlateKg).toBe(20);
    expect(res61.shortfallKg).toBe(1);
    expect(res61.excessKg).toBe(0);
    expect(res61.differenceKg).toBe(-1);
    expect(res61.plates).toEqual([{ weightKg: 20, count: 1 }]);

    // 62kg with 20kg bar -> 60kg (diff 2kg) vs 62.5kg (diff 0.5kg) -> chooses 62.5kg (+0.5kg excess)
    const res62 = calculatePlateBreakdown({ targetWeightKg: 62, barWeightKg: 20 });
    expect(res62.status).toBe('approximate');
    expect(res62.achievedTotalKg).toBe(62.5);
    expect(res62.perSidePlateKg).toBe(21.25);
    expect(res62.shortfallKg).toBe(0);
    expect(res62.excessKg).toBe(0.5);
    expect(res62.differenceKg).toBe(0.5);
    expect(res62.plates).toEqual([
      { weightKg: 20, count: 1 },
      { weightKg: 1.25, count: 1 },
    ]);

    // Exact midpoint tie (61.25kg -> 60kg vs 62.5kg, both 1.25kg away) breaks toward lighter/safer 60kg
    const resTie = calculatePlateBreakdown({ targetWeightKg: 61.25, barWeightKg: 20 });
    expect(resTie.status).toBe('approximate');
    expect(resTie.achievedTotalKg).toBe(60);
    expect(resTie.shortfallKg).toBe(1.25);

    // 21kg with 20kg bar -> closest is bar-only 20kg (shortfall 1kg)
    const res21 = calculatePlateBreakdown({ targetWeightKg: 21, barWeightKg: 20 });
    expect(res21.status).toBe('approximate');
    expect(res21.achievedTotalKg).toBe(20);
    expect(res21.shortfallKg).toBe(1);
    expect(res21.plates).toEqual([]);

    // Non-canonical plate set [15, 10] with 0kg bar:
    // 40kg = 10x2 (DP finds exact instead of greedy 15x1=30kg)
    const resNonCanonicalExact = calculatePlateBreakdown({
      targetWeightKg: 40,
      barWeightKg: 0,
      availablePlatesKg: [15, 10],
    });
    expect(resNonCanonicalExact.status).toBe('exact');
    expect(resNonCanonicalExact.achievedTotalKg).toBe(40);
    expect(resNonCanonicalExact.plates).toEqual([{ weightKg: 10, count: 2 }]);

    // Non-canonical [15, 10] with 0kg bar for 45kg -> tie between 40kg and 50kg breaks to 40kg
    const resNonCanonicalApprox = calculatePlateBreakdown({
      targetWeightKg: 45,
      barWeightKg: 0,
      availablePlatesKg: [15, 10],
    });
    expect(resNonCanonicalApprox.status).toBe('approximate');
    expect(resNonCanonicalApprox.achievedTotalKg).toBe(40);
    expect(resNonCanonicalApprox.shortfallKg).toBe(5);

    // Empty plates array -> no_plates_enabled
    const resNoPlates = calculatePlateBreakdown({
      targetWeightKg: 60,
      barWeightKg: 20,
      availablePlatesKg: [],
    });
    expect(resNoPlates.status).toBe('no_plates_enabled');
    expect(resNoPlates.achievedTotalKg).toBe(20);
    expect(resNoPlates.shortfallKg).toBe(40);
    expect(resNoPlates.plates).toEqual([]);
  });

  it('supports 0kg machine bar calculations accurately', () => {
    const res100 = calculatePlateBreakdown({ targetWeightKg: 100, barWeightKg: 0 });
    expect(res100.status).toBe('exact');
    expect(res100.barWeightKg).toBe(0);
    expect(res100.targetPerSideKg).toBe(50);
    expect(res100.perSidePlateKg).toBe(50);
    expect(res100.plates).toEqual([
      { weightKg: 20, count: 2 },
      { weightKg: 10, count: 1 },
    ]);

    const resMin = calculatePlateBreakdown({ targetWeightKg: 2.5, barWeightKg: 0 });
    expect(resMin.status).toBe('exact');
    expect(resMin.plates).toEqual([{ weightKg: 1.25, count: 1 }]);

    const res50With25 = calculatePlateBreakdown({
      targetWeightKg: 50,
      barWeightKg: 0,
      availablePlatesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
    });
    expect(res50With25.status).toBe('exact');
    expect(res50With25.plates).toEqual([{ weightKg: 25, count: 1 }]);

    const res1kg = calculatePlateBreakdown({ targetWeightKg: 1, barWeightKg: 0 });
    expect(res1kg.status).toBe('approximate');
    expect(res1kg.achievedTotalKg).toBe(0);
    expect(res1kg.shortfallKg).toBe(1);
    expect(res1kg.plates).toEqual([]);
  });

  it('avoids JavaScript floating-point precision drift', () => {
    // 0.1 + 0.2 + 62.2 === 62.50000000000001 in IEEE-754
    const resFloatExact = calculatePlateBreakdown({
      targetWeightKg: 0.1 + 0.2 + 62.2,
      barWeightKg: 20,
    });
    expect(resFloatExact.status).toBe('exact');
    expect(resFloatExact.targetWeightKg).toBe(62.5);
    expect(resFloatExact.achievedTotalKg).toBe(62.5);
    expect(resFloatExact.plates).toEqual([
      { weightKg: 20, count: 1 },
      { weightKg: 1.25, count: 1 },
    ]);

    // 20 + 0.1 + 0.2 === 20.300000000000004
    const resFloatDiff = calculatePlateBreakdown({
      targetWeightKg: 20 + 0.1 + 0.2,
      barWeightKg: 20,
    });
    expect(resFloatDiff.status).toBe('approximate');
    expect(resFloatDiff.targetWeightKg).toBe(20.3);
    expect(resFloatDiff.achievedTotalKg).toBe(20);
    expect(resFloatDiff.shortfallKg).toBe(0.3);
    expect(resFloatDiff.differenceKg).toBe(-0.3);

    // 60.1 + 0.2 === 60.300000000000004
    const res603 = calculatePlateBreakdown({
      targetWeightKg: 60.1 + 0.2,
      barWeightKg: 20,
    });
    expect(res603.status).toBe('approximate');
    expect(res603.targetWeightKg).toBe(60.3);
    expect(res603.shortfallKg).toBe(0.3);

    // stepPlateWeightValue uses integer centi-kg math
    expect(stepPlateWeightValue('60.1', 0.2)).toBe('60.3');
    expect(stepPlateWeightValue('62.5', 2.5)).toBe('65');
    expect(stepPlateWeightValue('2.5', -5)).toBe('0');
    expect(stepPlateWeightValue('', 20)).toBe('20');
  });

  it('formats weights, compact summaries, and resolves initial target sets cleanly', () => {
    expect(formatPlateWeight(20)).toBe('20');
    expect(formatPlateWeight(2.5)).toBe('2.5');
    expect(formatPlateWeight(1.25)).toBe('1.25');
    expect(formatPlateWeight(0.1 + 0.2)).toBe('0.3');

    expect(sanitizeAvailablePlates([2.5, 20, 2.5, -5, 0, Number.NaN, 15])).toEqual([20, 15, 2.5]);

    expect(
      formatPlateCompactSummary(calculatePlateBreakdown({ targetWeightKg: 65, barWeightKg: 20 }))
    ).toBe('20×1 + 2.5×1');
    expect(
      formatPlateCompactSummary(calculatePlateBreakdown({ targetWeightKg: 61, barWeightKg: 20 }))
    ).toBe('20×1（残1kg）');
    expect(
      formatPlateCompactSummary(calculatePlateBreakdown({ targetWeightKg: 62, barWeightKg: 20 }))
    ).toBe('20×1 + 1.25×1（+0.5kg）');
    expect(
      formatPlateCompactSummary(calculatePlateBreakdown({ targetWeightKg: 20, barWeightKg: 20 }))
    ).toBe('バーのみ・プレート不要');
    expect(
      formatPlateCompactSummary(calculatePlateBreakdown({ targetWeightKg: 15, barWeightKg: 20 }))
    ).toBe('バー未満・プレート不要');
    expect(
      formatPlateCompactSummary(calculatePlateBreakdown({ targetWeightKg: 0, barWeightKg: 20 }))
    ).toBe('重量を入力');

    const sets = [
      { weight: '60', completed: true },
      { weight: '65', completed: false },
      { weight: '', completed: false },
    ];
    expect(resolveInitialPlateTarget(sets, 2)).toEqual({ setIdx: 2, weight: '' });
    expect(resolveInitialPlateTarget(sets, null)).toEqual({ setIdx: 1, weight: '65' });
    expect(resolveInitialPlateTarget(sets, null, 0)).toEqual({ setIdx: 0, weight: '60' });
    expect(
      resolveInitialPlateTarget(
        [
          { weight: '60', completed: true },
          { weight: '', completed: false },
        ],
        null
      )
    ).toEqual({ setIdx: 1, weight: '60' });
  });
});
