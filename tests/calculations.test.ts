import { describe, expect, it } from 'vitest';

import { isStrengthWorkout } from '@/lib/cardio';
import {
  BODY_PARTS,
  BODY_PART_MAP,
  CURRENT_SCHEMA_VERSION,
  REALTIME_CONFIG,
  SWIPE_CONFIG,
  TAB_ORDER,
  TIMER_CONFIG,
  UI_TIMING,
} from '@/lib/constants';
import {
  adjustTimerState,
  applyPreviousSessionField,
  buildCalendarMonthData,
  buildInitialRealtimeSets,
  buildWorkoutsFromRealtimeSets,
  calculateBodyPartStats,
  calculateOneRM,
  calculateVolume,
  computeAllPRRecordIds,
  computeSwipeDragState,
  computeTimerRemainingMs,
  computeTutorialPopoverPosition,
  computeWeightSliderBounds,
  evaluateNewRecordPR,
  evaluateSessionPR,
  evaluateSwipeNavigation,
  filterWorkoutsByPeriod,
  formatLocalDate,
  formatRealtimeSetValidationError,
  formatSliderWeight,
  formatTimerSeconds,
  formatWeightDisplay,
  getExerciseHistoryForPeriod,
  getManualUnfinishedSetIndices,
  hasUnsavedWorkoutInput,
  getExerciseHistoryWithPR,
  getNextSetInitialValues,
  getPreviousRecord,
  getPreviousSessionSets,
  getUniqueExercises,
  inheritFromPreviousSet,
  getUnsavedSetNumbers,
  normalizeForSearch,
  parseLocalDate,
  parseStrictPositiveInt,
  sortWorkoutsChronological,
  stepSetFieldValue,
  validateRealtimeSet,
  validateWorkoutInput,
} from '@/lib/calculations';
import {
  buildGrowthXAxisLabels,
  computeChartTooltipPosition,
  computeGrowthChartLayout,
  computeGrowthYAxisScale,
} from '@/lib/chartHelpers';
import { createSampleWorkouts } from '@/lib/sampleData';
import type { Workout } from '@/types/workout';

describe('calculations and chart helpers', () => {
  it('calculateOneRM calculates weight * (1 + reps / 30) rounded to 1 decimal', () => {
    expect(calculateOneRM(60, 10)).toBe(80);
    expect(calculateOneRM(100, 5)).toBe(116.7);
    expect(calculateOneRM(72.5, 8)).toBe(91.8);
    expect(calculateOneRM(0, 10)).toBe(0);
    expect(calculateOneRM(60, 0)).toBe(0);
    expect(calculateOneRM(-10, 5)).toBe(0);
  });

  it('calculateVolume calculates weight * reps * sets cleanly', () => {
    expect(calculateVolume(60, 10, 3)).toBe(1800);
    expect(calculateVolume(62.5, 8, 3)).toBe(1500);
    expect(calculateVolume(0, 10, 3)).toBe(0);
    expect(calculateVolume(60, 0, 3)).toBe(0);
    expect(calculateVolume(60, 10, 0)).toBe(0);
  });

  it('getExerciseHistoryWithPR & evaluateNewRecordPR handle baseline, PR breakthrough, non-PR, and tie', () => {
    const workouts: Workout[] = [
      { id: '1', date: '2026-11-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3, memo: '', createdAt: 1 },
      { id: '2', date: '2026-11-05', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 10, sets: 3, memo: '', createdAt: 2 },
      { id: '3', date: '2026-11-10', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 8, sets: 3, memo: '', createdAt: 3 },
      { id: '4', date: '2026-11-12', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 10, sets: 3, memo: '', createdAt: 4 },
    ];

    const history = getExerciseHistoryWithPR(workouts, ' ベンチプレス ');
    expect(history.totalSessions).toBe(4);
    expect(history.entries[0].isFirstRecord).toBe(true);
    expect(history.entries[0].isOneRMPR).toBe(false);
    expect(history.entries[0].isVolumePR).toBe(false);

    expect(history.entries[1].isOneRMPR).toBe(true);
    expect(history.entries[1].isVolumePR).toBe(true);

    expect(history.entries[2].isOneRMPR).toBe(false);
    expect(history.entries[2].isVolumePR).toBe(false);

    expect(history.entries[3].isOneRMPR).toBe(false);
    expect(history.entries[3].isVolumePR).toBe(false);

    expect(history.bestOneRM).toBe(86.7);
    expect(history.bestOneRMDate).toBe('2026-11-05');
    expect(history.bestVolume).toBe(1950);

    const evalBreak = evaluateNewRecordPR(workouts, {
      exerciseName: 'ベンチプレス',
      weight: 70,
      reps: 10,
      sets: 3,
    });
    expect(evalBreak.hasHistory).toBe(true);
    expect(evalBreak.isOneRMPR).toBe(true);
    expect(evalBreak.isVolumePR).toBe(true);
    expect(evalBreak.oneRMDelta).toBe(6.6);
    expect(evalBreak.volumeDelta).toBe(150);

    const evalTie = evaluateNewRecordPR(workouts, {
      exerciseName: 'ベンチプレス',
      weight: 65,
      reps: 10,
      sets: 3,
    });
    expect(evalTie.isOneRMPR).toBe(false);
    expect(evalTie.isVolumePR).toBe(false);
  });

  it('getPreviousRecord normalizes exercise name and respects excludeId', () => {
    const workouts: Workout[] = [
      { id: 'w1', date: '2026-11-01', bodyPart: 'legs', exerciseName: 'Squat', weight: 80, reps: 8, sets: 3, memo: '', createdAt: 1 },
      { id: 'w2', date: '2026-11-10', bodyPart: 'legs', exerciseName: '  squat ', weight: 90, reps: 8, sets: 3, memo: '', createdAt: 2 },
    ];

    const latest = getPreviousRecord(workouts, 'SQUAT');
    expect(latest?.id).toBe('w2');
    expect(latest?.weight).toBe(90);

    const excludingLatest = getPreviousRecord(workouts, 'squat', 'w2');
    expect(excludingLatest?.id).toBe('w1');
    expect(excludingLatest?.weight).toBe(80);
  });

  it('filterWorkoutsByPeriod filters inclusive calendar day windows and all', () => {
    const ref = new Date(2026, 10, 27);
    const workouts: Workout[] = [
      { id: 'a', date: '2026-11-27', bodyPart: 'chest', exerciseName: 'Bench', weight: 60, reps: 10, sets: 3, memo: '', createdAt: 1 },
      { id: 'b', date: '2026-11-21', bodyPart: 'chest', exerciseName: 'Bench', weight: 60, reps: 10, sets: 3, memo: '', createdAt: 2 },
      { id: 'c', date: '2026-11-20', bodyPart: 'chest', exerciseName: 'Bench', weight: 60, reps: 10, sets: 3, memo: '', createdAt: 3 },
      { id: 'd', date: '2026-11-14', bodyPart: 'back', exerciseName: 'Row', weight: 50, reps: 10, sets: 3, memo: '', createdAt: 4 },
      { id: 'e', date: '2026-10-01', bodyPart: 'legs', exerciseName: 'Squat', weight: 80, reps: 8, sets: 3, memo: '', createdAt: 5 },
    ];

    expect(filterWorkoutsByPeriod(workouts, 7, ref).map((w) => w.id)).toEqual(['a', 'b']);
    expect(filterWorkoutsByPeriod(workouts, 14, ref).map((w) => w.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(filterWorkoutsByPeriod(workouts, 'all', ref).length).toBe(5);
  });

  it('calculateBodyPartStats returns all 6 parts and accurate shares summing to ~100%', () => {
    const ref = new Date(2026, 10, 27);
    const workouts: Workout[] = [
      { id: '1', date: '2026-11-27', bodyPart: 'chest', exerciseName: 'Bench', weight: 50, reps: 10, sets: 4, memo: '', createdAt: 1 },
      { id: '2', date: '2026-11-26', bodyPart: 'back', exerciseName: 'Row', weight: 50, reps: 10, sets: 4, memo: '', createdAt: 2 },
    ];

    const stats = calculateBodyPartStats(workouts, 7, ref);
    expect(stats.parts.length).toBe(6);
    expect(stats.totalSets).toBe(8);
    expect(stats.totalVolume).toBe(4000);

    const chest = stats.parts.find((p) => p.id === 'chest');
    const back = stats.parts.find((p) => p.id === 'back');
    const core = stats.parts.find((p) => p.id === 'core');

    expect(chest?.setsShare).toBe(50);
    expect(chest?.volumeShare).toBe(50);
    expect(back?.setsShare).toBe(50);
    expect(core?.sets).toBe(0);

    const sumVolumeShares = stats.parts.reduce((acc, p) => acc + p.volumeShare, 0);
    expect(Math.round(sumVolumeShares)).toBe(100);
  });

  it('createSampleWorkouts generates valid records with PR progression and period variation', () => {
    const ref = new Date(2026, 10, 27);
    const sample = createSampleWorkouts(ref);
    expect(sample.length).toBeGreaterThanOrEqual(25);

    for (const w of sample) {
      expect(BODY_PART_MAP[w.bodyPart]).toBeTruthy();
      expect(/^\d{4}-\d{2}-\d{2}$/.test(w.date)).toBe(true);
      expect(w.weight).toBeGreaterThan(0);
      expect(w.reps).toBeGreaterThan(0);
      expect(w.sets).toBeGreaterThan(0);
    }

    const benchHistory = getExerciseHistoryWithPR(sample, 'ベンチプレス');
    expect(benchHistory.totalSessions).toBeGreaterThanOrEqual(4);
    expect(benchHistory.entries.some((e) => e.isOneRMPR)).toBe(true);

    const stats7 = calculateBodyPartStats(sample, 7, ref);
    const stats30 = calculateBodyPartStats(sample, 30, ref);
    expect(stats30.totalSets).toBeGreaterThan(stats7.totalSets);
    expect(formatLocalDate(ref)).toBe('2026-11-27');
  });

  it('buildCalendarMonthData builds Sun-Sat grid, deduplicates bodyParts in canonical order, and computes in-month stats', () => {
    const workouts: Workout[] = [
      { id: '1', date: '2026-11-10', bodyPart: 'arms', exerciseName: 'Curl', weight: 10, reps: 10, sets: 3, memo: '', createdAt: 1 },
      { id: '2', date: '2026-11-10', bodyPart: 'chest', exerciseName: 'Bench', weight: 60, reps: 10, sets: 4, memo: '', createdAt: 2 },
      { id: '3', date: '2026-11-10', bodyPart: 'chest', exerciseName: 'Fly', weight: 14, reps: 12, sets: 3, memo: '', createdAt: 3 },
      { id: '4', date: '2026-11-27', bodyPart: 'legs', exerciseName: 'Squat', weight: 80, reps: 8, sets: 4, memo: '', createdAt: 4 },
      { id: '5', date: '2026-12-01', bodyPart: 'back', exerciseName: 'Row', weight: 50, reps: 10, sets: 5, memo: '', createdAt: 5 },
    ];

    const cal = buildCalendarMonthData(workouts, 2026, 10, new Date(2026, 10, 27));
    expect(cal.monthLabel).toBe('2026年11月');
    expect(cal.cells.length % 7).toBe(0);
    expect(cal.cells[0].dateStr).toBe('2026-11-01');
    expect(cal.cells[cal.cells.length - 1].dateStr).toBe('2026-12-05');

    expect(cal.trainedDaysCount).toBe(2);
    expect(cal.monthTotalWorkouts).toBe(4);
    expect(cal.monthTotalSets).toBe(14);

    const nov10 = cal.cells.find((c) => c.dateStr === '2026-11-10');
    expect(nov10?.inCurrentMonth).toBe(true);
    expect(nov10?.count).toBe(3);
    expect(nov10?.totalSets).toBe(10);
    expect(nov10?.bodyParts.map((b) => b.id)).toEqual(['chest', 'arms']);

    const nov27 = cal.cells.find((c) => c.dateStr === '2026-11-27');
    expect(nov27?.isToday).toBe(true);
    expect(nov27?.count).toBe(1);

    const dec01 = cal.cells.find((c) => c.dateStr === '2026-12-01');
    expect(dec01?.inCurrentMonth).toBe(false);
    expect(dec01?.count).toBe(1);
  });

  it('evaluateSwipeNavigation supports relaxed distance, fast flicks, axis-lock, deliberate drags, and tab boundaries', () => {
    const order = TAB_ORDER;

    expect(evaluateSwipeNavigation({ dx: -25, dy: 0, durationMs: 200, currentTab: 'record', tabOrder: order })).toBeNull();
    expect(evaluateSwipeNavigation({ dx: -38, dy: 0, durationMs: 300, currentTab: 'growth', tabOrder: order })).toBeNull();

    expect(evaluateSwipeNavigation({ dx: -30, dy: 8, durationMs: 90, currentTab: 'record', tabOrder: order })).toBe('growth');
    expect(evaluateSwipeNavigation({ dx: -45, dy: 20, durationMs: 220, currentTab: 'record', tabOrder: order })).toBe('growth');
    expect(evaluateSwipeNavigation({ dx: 45, dy: -15, durationMs: 220, currentTab: 'growth', tabOrder: order })).toBe('record');

    expect(evaluateSwipeNavigation({ dx: -60, dy: 55, durationMs: 200, currentTab: 'record', tabOrder: order })).toBeNull();
    expect(
      evaluateSwipeNavigation({
        dx: -60,
        dy: 55,
        durationMs: 200,
        currentTab: 'record',
        tabOrder: order,
        lockedHorizontal: true,
      })
    ).toBe('growth');

    expect(
      evaluateSwipeNavigation({
        dx: -120,
        dy: 0,
        durationMs: 1500,
        currentTab: 'record',
        tabOrder: order,
        stageWidth: 366,
      })
    ).toBe('growth');

    expect(
      evaluateSwipeNavigation({
        dx: -50,
        dy: 0,
        durationMs: 1500,
        currentTab: 'record',
        tabOrder: order,
        stageWidth: 366,
      })
    ).toBeNull();

    expect(evaluateSwipeNavigation({ dx: 120, dy: 0, durationMs: 200, currentTab: 'record', tabOrder: order })).toBeNull();
    expect(evaluateSwipeNavigation({ dx: -120, dy: 0, durationMs: 200, currentTab: 'history', tabOrder: order })).toBeNull();
  });

  it('computeSwipeDragState computes finger-following offsets, neighbor tab, clamp, and boundary rubber-band', () => {
    const order = TAB_ORDER;

    const leftDrag = computeSwipeDragState({ dx: -100, dy: 5, currentTab: 'record', tabOrder: order, stageWidth: 366 });
    expect(leftDrag.direction).toBe(-1);
    expect(leftDrag.neighborTab).toBe('growth');
    expect(leftDrag.stride).toBe(382);
    expect(leftDrag.currentOffsetPx).toBe(-100);
    expect(leftDrag.neighborOffsetPx).toBe(282);

    const rightDrag = computeSwipeDragState({ dx: 120, dy: -8, currentTab: 'growth', tabOrder: order, stageWidth: 366 });
    expect(rightDrag.direction).toBe(1);
    expect(rightDrag.neighborTab).toBe('record');
    expect(rightDrag.currentOffsetPx).toBe(120);
    expect(rightDrag.neighborOffsetPx).toBe(-262);

    const clamped = computeSwipeDragState({ dx: -500, dy: 0, currentTab: 'record', tabOrder: order, stageWidth: 366 });
    expect(clamped.currentOffsetPx).toBe(-382);
    expect(clamped.neighborOffsetPx).toBe(0);

    const leftEdge = computeSwipeDragState({ dx: 100, dy: 0, currentTab: 'record', tabOrder: order, stageWidth: 366 });
    expect(leftEdge.neighborTab).toBeNull();
    expect(leftEdge.neighborOffsetPx).toBeNull();
    expect(leftEdge.currentOffsetPx).toBe(25);

    const rightEdgeMax = computeSwipeDragState({ dx: -300, dy: 0, currentTab: 'history', tabOrder: order, stageWidth: 366 });
    expect(rightEdgeMax.neighborTab).toBeNull();
    expect(rightEdgeMax.currentOffsetPx).toBe(-48);
  });

  it('computeTutorialPopoverPosition places popover below or above spotlight and clamps within viewport', () => {
    const belowPos = computeTutorialPopoverPosition({
      targetRect: { top: 80, left: 40, right: 340, bottom: 220 },
      cardWidth: 320,
      cardHeight: 190,
      viewportWidth: 1280,
      viewportHeight: 800,
    });
    expect(belowPos.top).toBe(226 + 14);
    expect(belowPos.left).toBeGreaterThanOrEqual(12);
    expect(belowPos.left + 320).toBeLessThanOrEqual(1280 - 12);

    const abovePos = computeTutorialPopoverPosition({
      targetRect: { top: 580, left: 40, right: 340, bottom: 760 },
      cardWidth: 320,
      cardHeight: 190,
      viewportWidth: 1280,
      viewportHeight: 800,
    });
    expect(abovePos.top).toBe(574 - 14 - 190);

    const mobilePos = computeTutorialPopoverPosition({
      targetRect: { top: 90, left: 260, right: 380, bottom: 260 },
      cardWidth: 360,
      cardHeight: 200,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(mobilePos.left).toBe(18);
    expect(mobilePos.top + 200).toBeLessThanOrEqual(844 - 12);

    const leftEdgePos = computeTutorialPopoverPosition({
      targetRect: { top: 90, left: 10, right: 80, bottom: 200 },
      cardWidth: 360,
      cardHeight: 200,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(leftEdgePos.left).toBe(12);

    const headerSafePos = computeTutorialPopoverPosition({
      targetRect: { top: 0, left: 40, right: 680, bottom: 720 },
      cardWidth: 360,
      cardHeight: 210,
      viewportWidth: 1280,
      viewportHeight: 800,
      safeTop: 72,
      safeBottom: 12,
    });
    expect(headerSafePos.spotlight.top).toBeGreaterThanOrEqual(72);
    expect(headerSafePos.top).toBeGreaterThanOrEqual(72);
    expect(headerSafePos.top + 210).toBeLessThanOrEqual(800 - 12);

    const mobileSafePos = computeTutorialPopoverPosition({
      targetRect: { top: 65, left: 12, right: 378, bottom: 820 },
      cardWidth: 360,
      cardHeight: 210,
      viewportWidth: 390,
      viewportHeight: 844,
      safeTop: 65,
      safeBottom: 68,
    });
    expect(mobileSafePos.spotlight.top).toBeGreaterThanOrEqual(65);
    expect(mobileSafePos.spotlight.top + mobileSafePos.spotlight.height).toBeLessThanOrEqual(844 - 68);
    expect(mobileSafePos.top + 210).toBeLessThanOrEqual(844 - 68);

    const desktopRightSidePos = computeTutorialPopoverPosition({
      targetRect: { top: 80, left: 40, right: 640, bottom: 720 },
      cardWidth: 360,
      cardHeight: 220,
      viewportWidth: 1280,
      viewportHeight: 800,
      safeTop: 72,
      safeBottom: 12,
    });
    expect(desktopRightSidePos.left).toBeGreaterThanOrEqual(desktopRightSidePos.spotlight.left + desktopRightSidePos.spotlight.width + 14);
    expect(desktopRightSidePos.left + 360).toBeLessThanOrEqual(1280 - 12);

    const desktopLeftSidePos = computeTutorialPopoverPosition({
      targetRect: { top: 80, left: 640, right: 1240, bottom: 720 },
      cardWidth: 360,
      cardHeight: 220,
      viewportWidth: 1280,
      viewportHeight: 800,
      safeTop: 72,
      safeBottom: 12,
    });
    expect(desktopLeftSidePos.left + 360).toBeLessThanOrEqual(desktopLeftSidePos.spotlight.left - 14);
    expect(desktopLeftSidePos.left).toBeGreaterThanOrEqual(12);
  });

  it('computeGrowthChartLayout adapts dimensions and margins for mobile vs desktop', () => {
    const mobileLayout = computeGrowthChartLayout({ containerWidth: 350, viewportWidth: 390 });
    expect(mobileLayout.isCompact).toBe(true);
    expect(mobileLayout.W).toBe(350);
    expect(mobileLayout.H).toBeGreaterThanOrEqual(256);
    expect(mobileLayout.margin.left).toBeLessThanOrEqual(42);
    expect(mobileLayout.maxLabels).toBe(4);

    const fallbackMobile = computeGrowthChartLayout({ containerWidth: 0, viewportWidth: 390 });
    expect(fallbackMobile.isCompact).toBe(true);
    expect(fallbackMobile.W).toBeGreaterThanOrEqual(280);

    const desktopLayout = computeGrowthChartLayout({ containerWidth: 700, viewportWidth: 1280 });
    expect(desktopLayout.isCompact).toBe(false);
    expect(desktopLayout.W).toBe(680);
    expect(desktopLayout.H).toBe(310);
    expect(desktopLayout.margin.left).toBe(58);
    expect(desktopLayout.maxLabels).toBe(6);
  });

  it('parseStrictPositiveInt strictly accepts positive integers and rejects decimals or invalid inputs', () => {
    expect(parseStrictPositiveInt('1')).toBe(1);
    expect(parseStrictPositiveInt('10')).toBe(10);
    expect(parseStrictPositiveInt(' 12 ')).toBe(12);
    expect(parseStrictPositiveInt(5)).toBe(5);

    expect(parseStrictPositiveInt('1.5')).toBeNull();
    expect(parseStrictPositiveInt('1.0')).toBeNull();
    expect(parseStrictPositiveInt(1.5)).toBeNull();
    expect(parseStrictPositiveInt('0')).toBeNull();
    expect(parseStrictPositiveInt('-3')).toBeNull();
    expect(parseStrictPositiveInt('1e2')).toBeNull();
    expect(parseStrictPositiveInt('')).toBeNull();
    expect(parseStrictPositiveInt('abc')).toBeNull();
  });

  it('validateWorkoutInput rejects decimal reps/sets and accepts valid integer reps/sets with decimal weight', () => {
    const decimalReps = validateWorkoutInput({
      date: '2026-11-29',
      exerciseName: 'ベンチプレス',
      weightRaw: '60',
      repsRaw: '1.5',
      setsRaw: '3',
    });
    expect(decimalReps.valid).toBe(false);
    if (!decimalReps.valid) {
      expect(decimalReps.field).toBe('reps');
      expect(decimalReps.error).toBe('回数は1以上の整数を入力してください。');
    }

    const decimalSets = validateWorkoutInput({
      date: '2026-11-29',
      exerciseName: 'ベンチプレス',
      weightRaw: '60',
      repsRaw: '10',
      setsRaw: '2.5',
    });
    expect(decimalSets.valid).toBe(false);
    if (!decimalSets.valid) {
      expect(decimalSets.field).toBe('sets');
      expect(decimalSets.error).toBe('セット数は1以上の整数を入力してください。');
    }

    const validInput = validateWorkoutInput({
      date: '2026-11-29',
      exerciseName: 'ベンチプレス',
      weightRaw: '62.5',
      repsRaw: '10',
      setsRaw: '3',
    });
    expect(validInput.valid).toBe(true);
    if (validInput.valid) {
      expect(validInput.value).toEqual({
        date: '2026-11-29',
        exerciseName: 'ベンチプレス',
        weight: 62.5,
        reps: 10,
        sets: 3,
      });
    }
  });

  it('getPreviousSessionSets expands the latest session date sets in chronological order', () => {
    const workouts: Workout[] = [
      { id: '1', date: '2026-11-20', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 55, reps: 10, sets: 3, memo: '', createdAt: 100 },
      { id: '2', date: '2026-11-28', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2, memo: '', createdAt: 200 },
      { id: '3', date: '2026-11-28', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 8, sets: 1, memo: '', createdAt: 201 },
    ];

    const prev = getPreviousSessionSets(workouts, ' ベンチプレス ');
    expect(prev?.date).toBe('2026-11-28');
    expect(prev?.bodyPart).toBe('chest');
    expect(prev?.sets).toEqual([
      { weight: 60, reps: 10 },
      { weight: 60, reps: 10 },
      { weight: 65, reps: 8 },
    ]);
    expect(getPreviousSessionSets(workouts, 'スクワット')).toBeNull();
    expect(getPreviousSessionSets(workouts, 'ベンチプレス', '2026-11-24')?.sets[0].weight).toBe(55);
    expect(getPreviousSessionSets(workouts, 'ベンチプレス', '2026-11-28', '2')?.sets).toEqual([{ weight: 65, reps: 8 }]);
    expect(getPreviousSessionSets(workouts, 'ベンチプレス', '2026-11-20', '1')).toBeNull();
    expect(getPreviousSessionSets(workouts, 'ベンチプレス', '2026-11-19')).toBeNull();
    expect(getPreviousSessionSets(workouts, 'ベンチプレス', '')).toBeNull();
  });

  it('validateRealtimeSet and buildWorkoutsFromRealtimeSets merge consecutive matching sets and allow bodyweight 0kg', () => {
    expect(validateRealtimeSet({ weightRaw: '60', repsRaw: '1.5' }).valid).toBe(false);
    expect(validateRealtimeSet({ weightRaw: '-5', repsRaw: '10' }).valid).toBe(false);
    expect(validateRealtimeSet({ weightRaw: '', repsRaw: '10' }).valid).toBe(false);
    expect(validateRealtimeSet({ weightRaw: '0', repsRaw: '10' })).toEqual({ valid: true, weight: 0, reps: 10 });
    expect(validateRealtimeSet({ weightRaw: '62.5', repsRaw: '8' })).toEqual({ valid: true, weight: 62.5, reps: 8 });

    const noneCompleted = buildWorkoutsFromRealtimeSets({
      date: '2026-11-30',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      sets: [{ weight: '60', reps: '10', completed: false }],
    });
    expect(noneCompleted.valid).toBe(false);

    const built = buildWorkoutsFromRealtimeSets({
      date: '2026-11-30',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      memo: 'リアルタイムテスト',
      sets: [
        { weight: '60', reps: '10', completed: true },
        { weight: '60', reps: '10', completed: true },
        { weight: '65', reps: '8', completed: true },
        { weight: '70', reps: '5', completed: false },
      ],
    });
    expect(built.valid).toBe(true);
    if (built.valid) {
      expect(built.totalSets).toBe(3);
      expect(built.totalVolume).toBe(1720);
      expect(built.bestOneRM).toBe(82.3);
      expect(built.records.length).toBe(2);
      expect(built.records[0]).toEqual({
        date: '2026-11-30',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        weight: 60,
        reps: 10,
        sets: 2,
        memo: 'リアルタイムテスト',
      });
      expect(built.records[1]).toEqual({
        date: '2026-11-30',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        weight: 65,
        reps: 8,
        sets: 1,
        memo: 'リアルタイムテスト',
      });
    }
  });

  it('Timer helpers compute background-safe remaining time and apply +/-15s adjustments cleanly', () => {
    expect(formatTimerSeconds(90)).toBe('01:30');
    expect(formatTimerSeconds(0)).toBe('00:00');
    expect(formatTimerSeconds(185)).toBe('03:05');

    const nowMs = 1000000;
    const running = {
      durationSec: 90,
      remainingMs: 90000,
      endTimestamp: nowMs + 60000,
      status: 'running' as const,
      muted: false,
      autoStart: true,
      visible: true,
      expandedMobile: false,
      compact: false,
    };
    expect(computeTimerRemainingMs(running, nowMs + 25000)).toBe(35000);
    expect(computeTimerRemainingMs(running, nowMs + 80000)).toBe(0);

    const plusWhileRunning = adjustTimerState(running, 15, nowMs);
    expect(plusWhileRunning.endTimestamp).toBe(nowMs + 75000);

    const minusWhilePaused = adjustTimerState(
      { ...running, remainingMs: 10000, endTimestamp: null, status: 'paused' },
      -15,
      nowMs
    );
    expect(minusWhilePaused.remainingMs).toBe(5000);

    const plusWhileIdle = adjustTimerState(
      { ...running, remainingMs: 90000, endTimestamp: null, status: 'idle' },
      15,
      nowMs
    );
    expect(plusWhileIdle.durationSec).toBe(105);
    expect(plusWhileIdle.remainingMs).toBe(105000);
  });

  it('leaves unused blank or automatically filled sets without a prompt', () => {
    expect(hasUnsavedWorkoutInput([
      { weight: '', reps: '', completed: false },
      { weight: '65', reps: '8', completed: false, isAutoPrefilled: true },
    ], '  ')).toBe(false);
  });

  it('protects completed sets, partial manual input, bodyweight and notes on exit', () => {
    const row = { weight: '', reps: '', completed: false };
    expect(hasUnsavedWorkoutInput([{ ...row, weight: '0' }], '')).toBe(true);
    expect(hasUnsavedWorkoutInput([{ ...row, reps: '1' }], '')).toBe(true);
    expect(hasUnsavedWorkoutInput([{ ...row, completed: true, isAutoPrefilled: true }], '')).toBe(true);
    expect(hasUnsavedWorkoutInput([row], 'フォーム確認')).toBe(true);
  });

  it('getManualUnfinishedSetIndices detects only manually entered unfinished sets and respects auto-inherited empty rows', () => {
    const rows = [
      { weight: '60', reps: '10', completed: true, isAutoPrefilled: false },
      { weight: '60', reps: '10', completed: false, isAutoPrefilled: true },
      { weight: '', reps: '', completed: false },
      { weight: '0', reps: '', completed: false },
      { weight: '', reps: '8', completed: false, isAutoPrefilled: false },
      { weight: '70', reps: '6', completed: false },
    ];
    expect(getManualUnfinishedSetIndices(rows)).toEqual([3, 4, 5]);

    // Auto-inheriting into a completely empty next row marks it as auto-prefilled so it is excluded from C-02 prompt
    const afterComplete = inheritFromPreviousSet(
      [
        { weight: '60', reps: '10', completed: true, isAutoPrefilled: false },
        { weight: '', reps: '', completed: false },
        { weight: '65', reps: '', completed: false },
      ],
      1,
      { onlyIfEmpty: true, markAutoPrefilled: true }
    );
    expect(afterComplete[1]).toEqual({ weight: '60', reps: '10', completed: false, isAutoPrefilled: true });
    expect(getManualUnfinishedSetIndices(afterComplete)).toEqual([2]);

    // Filling only the missing reps on a row with manual weight keeps it treated as manual input
    const partialInherit = inheritFromPreviousSet(
      [
        { weight: '60', reps: '10', completed: true, isAutoPrefilled: false },
        { weight: '65', reps: '', completed: false },
      ],
      1,
      { onlyIfEmpty: true, markAutoPrefilled: true }
    );
    expect(partialInherit[1]).toEqual({ weight: '65', reps: '10', completed: false });
    expect(getManualUnfinishedSetIndices(partialInherit)).toEqual([1]);
  });

  it('buildWorkoutsFromRealtimeSets identifies exact original setIndex and field for validation errors', () => {
    const noDate = buildWorkoutsFromRealtimeSets({
      date: '',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      sets: [{ weight: '60', reps: '10', completed: true }],
    });
    expect(noDate).toMatchObject({ valid: false, field: 'date' });

    const noName = buildWorkoutsFromRealtimeSets({
      date: '2026-12-16',
      bodyPart: 'chest',
      exerciseName: '  ',
      sets: [{ weight: '60', reps: '10', completed: true }],
    });
    expect(noName).toMatchObject({ valid: false, field: 'exerciseName' });

    const noCompleted = buildWorkoutsFromRealtimeSets({
      date: '2026-12-16',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      sets: [{ weight: '60', reps: '10', completed: false }],
    });
    expect(noCompleted).toMatchObject({ valid: false, field: 'completed', setIndex: 0 });

    const badWeightAtSet4 = buildWorkoutsFromRealtimeSets({
      date: '2026-12-16',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      sets: [
        { weight: '60', reps: '10', completed: true },
        { weight: '', reps: '', completed: false },
        { weight: '65', reps: '8', completed: true },
        { weight: '', reps: '8', completed: true },
      ],
    });
    expect(badWeightAtSet4).toMatchObject({
      valid: false,
      field: 'weight',
      setIndex: 3,
      error: expect.stringContaining('4セット目の重量'),
    });

    const badRepsAtSet3 = buildWorkoutsFromRealtimeSets({
      date: '2026-12-16',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      sets: [
        { weight: '60', reps: '10', completed: true },
        { weight: '60', reps: '10', completed: false },
        { weight: '65', reps: '0', completed: true },
      ],
    });
    expect(badRepsAtSet3).toMatchObject({
      valid: false,
      field: 'reps',
      setIndex: 2,
      error: expect.stringContaining('3セット目の回数'),
    });

    const formatted = formatRealtimeSetValidationError(1, {
      valid: false,
      field: 'reps',
      error: 'dummy',
    });
    expect(formatted).toContain('2セット目の回数');
  });

  it('applyPreviousSessionField copies weight and reps independently and expands set count when needed', () => {
    const prevSession = {
      date: '2026-11-29',
      bodyPart: 'chest' as const,
      sets: [
        { weight: 60, reps: 10 },
        { weight: 65, reps: 8 },
        { weight: 70, reps: 6 },
      ],
    };

    const initial = [
      { weight: '', reps: '', completed: false },
      { weight: '', reps: '', completed: false },
    ];

    const weightsOnly = applyPreviousSessionField(initial, prevSession, 'weight');
    expect(weightsOnly).toEqual([
      { weight: '60', reps: '', completed: false },
      { weight: '65', reps: '', completed: false },
      { weight: '70', reps: '', completed: false },
    ]);

    const withCustomWeights = [
      { weight: '62.5', reps: '9', completed: true },
      { weight: '67.5', reps: '', completed: false },
    ];
    const repsCopied = applyPreviousSessionField(withCustomWeights, prevSession, 'reps');
    expect(repsCopied).toEqual([
      { weight: '62.5', reps: '9', completed: true },
      { weight: '67.5', reps: '8', completed: false },
      { weight: '', reps: '6', completed: false },
    ]);
  });

  it('keeps completed sets intact and copies 0kg into the matching unfinished row', () => {
    const rows = [
      { weight: '65', reps: '8', completed: true },
      { weight: '5', reps: '6', completed: false },
    ];
    const previous = {
      date: '2026-11-29', bodyPart: 'chest' as const,
      sets: [{ weight: 60, reps: 10 }, { weight: 0, reps: 12 }],
    };
    const weights = applyPreviousSessionField(rows, previous, 'weight');
    expect(applyPreviousSessionField(weights, previous, 'reps')).toEqual([
      { weight: '65', reps: '8', completed: true },
      { weight: '0', reps: '12', completed: false },
    ]);
  });

  it('allows copying from the preceding set only after undoing completion', () => {
    const first = { weight: '60', reps: '10', completed: true };
    const second = { weight: '0', reps: '8', completed: true };
    const result = inheritFromPreviousSet([first, second], 1);
    expect(result[1]).toEqual({ weight: '0', reps: '8', completed: true });
    expect(inheritFromPreviousSet([first, { ...second, completed: false }], 1)[1])
      .toEqual({ weight: '60', reps: '10', completed: false });
  });

  it('warns only for unchecked manual entries, including zero weight and partial inputs', () => {
    const empty = { weight: '', reps: '', completed: false };
    expect(getUnsavedSetNumbers([
      empty,
      { ...empty, weight: '0' },
      { ...empty, reps: '8' },
      { ...empty, weight: '50', reps: '10', completed: true },
      { ...empty, weight: '50', reps: '10', isAutoPrefilled: true },
    ])).toEqual([2, 3]);
  });

  it('inheritFromPreviousSet carries over weight & reps into Set 2+ safely', () => {
    const rows = [
      { weight: '60', reps: '10', completed: true },
      { weight: '', reps: '', completed: false },
      { weight: '70', reps: '', completed: false },
    ];

    const autoNext = inheritFromPreviousSet(rows, 1, { onlyIfEmpty: true });
    expect(autoNext[1]).toEqual({ weight: '60', reps: '10', completed: false, isAutoPrefilled: true });
    expect(getUnsavedSetNumbers(autoNext)).toEqual([3]);

    const partialFill = inheritFromPreviousSet(autoNext, 2, { onlyIfEmpty: true });
    expect(getUnsavedSetNumbers(partialFill)).toEqual([3]);
    expect(partialFill[2]).toEqual({ weight: '70', reps: '10', completed: false });

    const overwrite = inheritFromPreviousSet(partialFill, 2, { onlyIfEmpty: false });
    expect(overwrite[2]).toEqual({ weight: '60', reps: '10', completed: false });

    expect(inheritFromPreviousSet(rows, 0)).toEqual(rows);
  });

  it('stepSetFieldValue and computeWeightSliderBounds adjust weight/reps and scale slider bounds', () => {
    expect(stepSetFieldValue('', 'weight', 2.5)).toBe('2.5');
    expect(stepSetFieldValue('60', 'weight', 2.5)).toBe('62.5');
    expect(stepSetFieldValue('62.5', 'weight', -0.5)).toBe('62');
    expect(stepSetFieldValue('1', 'weight', -2.5)).toBe('0');
    expect(formatWeightDisplay(0)).toBe('自重');
    expect(formatWeightDisplay(60)).toBe('60kg');

    expect(stepSetFieldValue('', 'reps', 1)).toBe('1');
    expect(stepSetFieldValue('10', 'reps', -1)).toBe('9');
    expect(stepSetFieldValue('1', 'reps', -1)).toBe('1');

    expect(computeWeightSliderBounds('0')).toEqual({ min: 0, max: 150, step: 2.5, value: 0 });
    expect(computeWeightSliderBounds('60')).toEqual({ min: 0, max: 150, step: 2.5, value: 60 });
    expect(computeWeightSliderBounds('140')).toEqual({ min: 0, max: 175, step: 2.5, value: 140 });
    expect(computeWeightSliderBounds('200')).toEqual({ min: 0, max: 225, step: 2.5, value: 200 });

    expect(formatSliderWeight('')).toBe('0.0');
    expect(formatSliderWeight('0')).toBe('0.0');
    expect(formatSliderWeight('60')).toBe('60.0');
    expect(formatSliderWeight('62.5')).toBe('62.5');
    expect(formatSliderWeight('100')).toBe('100.0');
    expect(formatSliderWeight('62.25')).toBe('62.25');
    expect(formatSliderWeight('invalid')).toBe('0.0');
    expect(formatSliderWeight(true)).toBe('0.0');
  });

  it('Constants expose centralized app configuration and calculations guard against malformed inputs', () => {
    expect(TAB_ORDER).toEqual(['record', 'growth', 'balance', 'history']);
    expect(TIMER_CONFIG.defaultDurationSec).toBe(90);
    expect(TIMER_CONFIG.warningThresholdSec).toBe(10);
    expect(REALTIME_CONFIG.defaultSetCount).toBe(3);
    expect(REALTIME_CONFIG.maxSets).toBe(30);
    expect(SWIPE_CONFIG.minDistancePx).toBe(42);
    expect(UI_TIMING.toastDurationMs).toBe(3800);
    expect(CURRENT_SCHEMA_VERSION).toBe(3);

    expect(Number.isNaN(parseLocalDate('2026-02-31').getTime())).toBe(true);
    expect(Number.isNaN(parseLocalDate('2026-13-01').getTime())).toBe(true);
    expect(Number.isNaN(parseLocalDate('2026-02-28').getTime())).toBe(false);

    const dirtyWorkouts: unknown[] = [
      null,
      undefined,
      'bad',
      { id: 'w1', date: '2026-11-30', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3, memo: '', createdAt: 2 },
      { id: 'w2', date: '2026-11-28', bodyPart: 'legs', exerciseName: 'スクワット', weight: 80, reps: 8, sets: 3, memo: '', createdAt: 1 },
    ];
    const sorted = sortWorkoutsChronological(dirtyWorkouts);
    expect(sorted.length).toBe(2);
    expect(sorted[0].id).toBe('w2');
    expect(sorted[1].id).toBe('w1');

    const stats = calculateBodyPartStats(sorted.filter(isStrengthWorkout), 'all');
    expect(stats.totalSets).toBe(6);
    const history = getExerciseHistoryWithPR(sorted.filter(isStrengthWorkout), 'ベンチプレス');
    expect(history.totalSessions).toBe(1);
  });

  it('getExerciseHistoryForPeriod filters sessions by period while keeping all-time PR flags and stats', () => {
    const refDate = new Date(2026, 11, 2, 12, 0, 0, 0);
    const workouts: Workout[] = [
      { id: 'b_old', date: '2026-10-20', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 85, reps: 10, sets: 4, memo: '', createdAt: 1 },
      { id: 'b_20d', date: '2026-11-12', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 10, sets: 3, memo: '', createdAt: 2 },
      { id: 'b_10d', date: '2026-11-22', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 67.5, reps: 10, sets: 3, memo: '', createdAt: 3 },
      { id: 'b_2d', date: '2026-11-30', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 90, reps: 10, sets: 3, memo: '', createdAt: 4 },
    ];

    const allRes = getExerciseHistoryForPeriod(workouts, 'ベンチプレス', 'all', refDate);
    expect(allRes.totalSessions).toBe(4);
    expect(allRes.bestOneRM).toBe(120);
    expect(allRes.allTimeBestOneRM).toBe(120);

    const res30 = getExerciseHistoryForPeriod(workouts, 'ベンチプレス', 30, refDate);
    expect(res30.totalSessions).toBe(3);
    expect(res30.entries[0].id).toBe('b_20d');
    expect(res30.bestOneRM).toBe(120);
    expect(res30.bestVolume).toBe(2700);
    expect(res30.allTimeBestVolume).toBe(3400);

    const res14 = getExerciseHistoryForPeriod(workouts, 'ベンチプレス', 14, refDate);
    expect(res14.totalSessions).toBe(2);
    expect(res14.entries.map((e) => e.id)).toEqual(['b_10d', 'b_2d']);

    const res7 = getExerciseHistoryForPeriod(workouts, 'ベンチプレス', 7, refDate);
    expect(res7.totalSessions).toBe(1);
    expect(res7.entries[0].id).toBe('b_2d');
    expect(res7.entries[0].isOneRMPR).toBe(true);
    expect(res7.entries[0].isVolumePR).toBe(false);

    const deadlift7 = getExerciseHistoryForPeriod(
      [{ id: 'd_old', date: '2026-10-20', bodyPart: 'back', exerciseName: 'デッドリフト', weight: 110, reps: 5, sets: 3, memo: '', createdAt: 1 }],
      'デッドリフト',
      7,
      refDate
    );
    expect(deadlift7.totalSessions).toBe(0);
    expect(deadlift7.entries).toEqual([]);
    expect(deadlift7.bestOneRM).toBe(0);
    expect(deadlift7.bestOneRMDate).toBeNull();
    expect(deadlift7.latestEntry).toBeNull();
    expect(deadlift7.allTimeBestOneRM).toBeGreaterThan(0);
  });

  it('getExerciseHistoryWithPR and evaluateSessionPR aggregate same-day multi-weight sets into one session', () => {
    const historyWorkouts: Workout[] = [
      { id: 'd1_1', date: '2026-11-25', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3, memo: '調子普通', createdAt: 1 },
      { id: 'd2_1', date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 1, memo: 'アップ', createdAt: 2 },
      { id: 'd2_2', date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 70, reps: 8, sets: 1, memo: '', createdAt: 3 },
      { id: 'd2_3', date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 80, reps: 6, sets: 1, memo: 'メイン', createdAt: 4 },
    ];

    const hist = getExerciseHistoryWithPR(historyWorkouts, 'ベンチプレス');
    expect(hist.totalSessions).toBe(2);
    expect(hist.entries[1].date).toBe('2026-12-02');
    expect(hist.entries[1].isMultiWeight).toBe(true);
    expect(hist.entries[1].sets).toBe(3);
    expect(hist.entries[1].oneRM).toBe(96);
    expect(hist.entries[1].volume).toBe(1640);
    expect(hist.entries[1].isOneRMPR).toBe(true);
    expect(hist.entries[1].isVolumePR).toBe(false);
    expect(hist.entries[1].recordIds).toEqual(['d2_1', 'd2_2', 'd2_3']);
    expect(hist.entries[1].setDetails.length).toBe(3);
    expect(hist.entries[1].memo).toBe('アップ / メイン');

    const prCheck = evaluateSessionPR(
      [historyWorkouts[0]],
      [
        { date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2 },
        { date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 70, reps: 10, sets: 1 },
      ]
    );
    expect(prCheck.hasHistory).toBe(true);
    expect(prCheck.isOneRMPR).toBe(true);
    expect(prCheck.isVolumePR).toBe(true);
    expect(prCheck.volume).toBe(1900);
    expect(prCheck.volumeDelta).toBe(100);
  });

  it('buildInitialRealtimeSets pre-fills previous session values and expands/inherits consistently', () => {
    const emptyRows = buildInitialRealtimeSets(null, 3);
    expect(emptyRows.length).toBe(3);
    expect(emptyRows[0]).toEqual({ weight: '', reps: '', completed: false });

    const prev4 = {
      date: '2026-12-01',
      bodyPart: 'chest' as const,
      sets: [
        { weight: 60, reps: 10 },
        { weight: 65, reps: 10 },
        { weight: 65, reps: 8 },
        { weight: 70, reps: 12 },
      ],
    };
    const prefilled4 = buildInitialRealtimeSets(prev4, 3);
    expect(prefilled4.length).toBe(4);
    expect(prefilled4[1]).toEqual({ weight: '65', reps: '10', completed: false });
    expect(prefilled4[3]).toEqual({ weight: '70', reps: '12', completed: false });

    const prev2 = {
      date: '2026-12-01',
      bodyPart: 'chest' as const,
      sets: [
        { weight: 50, reps: 12 },
        { weight: 55, reps: 10 },
      ],
    };
    const prefilled2 = buildInitialRealtimeSets(prev2, 3);
    expect(prefilled2.length).toBe(3);
    expect(prefilled2[2]).toEqual({ weight: '55', reps: '10', completed: false });
  });

  it('getNextSetInitialValues matches same-index prev set or falls back to preceding current row', () => {
    const prevSession = {
      date: '2026-12-01',
      bodyPart: 'chest' as const,
      sets: [
        { weight: 60, reps: 10 },
        { weight: 65, reps: 10 },
        { weight: 65, reps: 9 },
        { weight: 70, reps: 12 },
      ],
    };
    const current3 = [
      { weight: '60', reps: '10', completed: true },
      { weight: '65', reps: '10', completed: true },
      { weight: '67.5', reps: '8', completed: true },
    ];

    expect(getNextSetInitialValues(current3, prevSession)).toEqual({
      weight: '70',
      reps: '12',
      completed: false,
    });

    const current4 = [...current3, { weight: '70', reps: '12', completed: false }];
    expect(getNextSetInitialValues(current4, prevSession)).toEqual({
      weight: '70',
      reps: '12',
      completed: false,
    });

    expect(getNextSetInitialValues([{ weight: '', reps: '', completed: false }], null)).toEqual({
      weight: '',
      reps: '',
      completed: false,
    });
  });

  it('computeWeightSliderBounds preserves exact current weight including non-2.5 multiples', () => {
    const exact65 = computeWeightSliderBounds('65');
    expect(exact65.value).toBe(65);
    expect(exact65.step).toBe(2.5);

    const nonMultiple62 = computeWeightSliderBounds('62');
    expect(nonMultiple62.value).toBe(62);
    expect(nonMultiple62.step).toBe(0.5);

    const half61_5 = computeWeightSliderBounds('61.5');
    expect(half61_5.value).toBe(61.5);
    expect(half61_5.step).toBe(0.5);
  });

  it('computeGrowthYAxisScale adds sensible headroom and prevents narrow-diff exaggeration', () => {
    const narrowScale = computeGrowthYAxisScale([80, 81], true);
    expect(narrowScale.max - narrowScale.min).toBeGreaterThanOrEqual(20);
    expect(narrowScale.min).toBeLessThanOrEqual(80);
    expect(narrowScale.max).toBeGreaterThanOrEqual(85);

    const wideScale = computeGrowthYAxisScale([60, 100], true);
    expect(wideScale.min).toBeLessThanOrEqual(60);
    expect(wideScale.max).toBeGreaterThanOrEqual(100);
    expect(wideScale.ticks.length).toBeGreaterThanOrEqual(3);

    const singleScale = computeGrowthYAxisScale([80], true);
    expect(singleScale.min).toBeLessThan(80);
    expect(singleScale.max).toBeGreaterThan(80);

    const bodyweightScale = computeGrowthYAxisScale([0, 0], false);
    expect(bodyweightScale.min).toBe(0);
    expect(bodyweightScale.max).toBeGreaterThanOrEqual(300);
  });

  it('buildGrowthXAxisLabels distinguishes duplicate dates cleanly and keeps unique dates short', () => {
    const uniqueLabels = buildGrowthXAxisLabels([
      { date: '2026-11-28' },
      { date: '2026-12-01' },
      { date: '2026-12-02' },
    ]);
    expect(uniqueLabels).toEqual(['11/28', '12/1', '12/2']);

    const duplicateLabels = buildGrowthXAxisLabels([
      { date: '2026-12-01' },
      { date: '2026-12-02' },
      { date: '2026-12-02' },
    ]);
    expect(duplicateLabels).toEqual(['12/1', '12/2 (1)', '12/2 (2)']);
  });

  it('normalizeForSearch handles hiragana, katakana, half-width kana, and casing uniformly', () => {
    expect(normalizeForSearch('ベンチプレス').includes(normalizeForSearch('ぷれす'))).toBe(true);
    expect(normalizeForSearch('スクワット')).toBe(normalizeForSearch('すくわっと'));
    expect(normalizeForSearch('ﾌﾟﾚｽ')).toBe('ぷれす');
    expect(normalizeForSearch('懸垂（チンニング）').includes(normalizeForSearch('ちんにんぐ'))).toBe(true);
    expect(normalizeForSearch('  ＢＥＮＣＨ  ')).toBe('bench');
    expect(normalizeForSearch(null)).toBe('');
  });

  it('computeChartTooltipPosition clamps tooltips within container edges and flips below near top', () => {
    // Left edge clamp
    const leftEdge = computeChartTooltipPosition({
      anchorX: 12,
      anchorY: 160,
      containerWidth: 340,
      containerHeight: 268,
      tooltipWidth: 200,
      tooltipHeight: 80,
    });
    expect(leftEdge.left).toBe(108);
    expect(leftEdge.isBelow).toBe(false);

    // Right edge clamp
    const rightEdge = computeChartTooltipPosition({
      anchorX: 332,
      anchorY: 160,
      containerWidth: 340,
      containerHeight: 268,
      tooltipWidth: 200,
      tooltipHeight: 80,
    });
    expect(rightEdge.left).toBe(232);
    expect(rightEdge.isBelow).toBe(false);

    // Top edge flips below anchor
    const topEdge = computeChartTooltipPosition({
      anchorX: 170,
      anchorY: 30,
      containerWidth: 340,
      containerHeight: 268,
      tooltipWidth: 180,
      tooltipHeight: 80,
    });
    expect(topEdge.isBelow).toBe(true);
    expect(topEdge.top).toBeGreaterThanOrEqual(30);
    expect(topEdge.top + 80).toBeLessThanOrEqual(268);

    // Narrow container keeps tooltip centered safely
    const narrow = computeChartTooltipPosition({
      anchorX: 40,
      anchorY: 140,
      containerWidth: 180,
      containerHeight: 220,
      tooltipWidth: 240,
      tooltipHeight: 70,
    });
    expect(narrow.left).toBe(90);
  });

  it('computeAllPRRecordIds matches legacy per-exercise PR scan across multi-weight, normalized names, and bodyweight records', () => {
    const workouts: Workout[] = [
      // Bench press progression with same-day multi-weight & whitespace variation
      { id: 'b1', date: '2026-10-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3, memo: '', createdAt: 1 },
      { id: 'b2', date: '2026-10-08', bodyPart: 'chest', exerciseName: ' ベンチプレス ', weight: 65, reps: 8, sets: 2, memo: '', createdAt: 2 },
      { id: 'b3', date: '2026-10-08', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2, memo: '', createdAt: 3 },
      { id: 'b4', date: '2026-10-15', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 8, sets: 3, memo: '', createdAt: 4 },
      { id: 'b5', date: '2026-10-22', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 70, reps: 8, sets: 3, memo: '', createdAt: 5 },
      // Squat with single record (first record should not be PR)
      { id: 's1', date: '2026-10-02', bodyPart: 'legs', exerciseName: 'スクワット', weight: 80, reps: 8, sets: 3, memo: '', createdAt: 6 },
      // Bodyweight 0kg progression (1RM and volume remain 0 -> never PR)
      { id: 'bw1', date: '2026-10-03', bodyPart: 'chest', exerciseName: '腕立て伏せ', weight: 0, reps: 15, sets: 3, memo: '', createdAt: 7 },
      { id: 'bw2', date: '2026-10-10', bodyPart: 'chest', exerciseName: '腕立て伏せ', weight: 0, reps: 20, sets: 3, memo: '', createdAt: 8 },
      // Mixed bodyweight -> weighted on same exercise
      { id: 'm1', date: '2026-10-04', bodyPart: 'back', exerciseName: '懸垂', weight: 0, reps: 10, sets: 3, memo: '', createdAt: 9 },
      { id: 'm2', date: '2026-10-11', bodyPart: 'back', exerciseName: '懸垂', weight: 10, reps: 8, sets: 3, memo: '', createdAt: 10 },
    ];

    const legacyIds = new Set<string>();
    for (const ex of getUniqueExercises(workouts)) {
      const h = getExerciseHistoryWithPR(workouts, ex.name);
      for (const entry of h.entries) {
        if (entry.isOneRMPR || entry.isVolumePR) {
          const entryIds = entry.recordIds.length > 0 ? entry.recordIds : [entry.id];
          entryIds.forEach((id) => legacyIds.add(id));
        }
      }
    }

    const fastIds = computeAllPRRecordIds(workouts);
    expect([...fastIds].sort()).toEqual([...legacyIds].sort());
    expect(fastIds.has('b2')).toBe(true);
    expect(fastIds.has('b3')).toBe(true);
    expect(fastIds.has('b5')).toBe(true);
    expect(fastIds.has('b1')).toBe(false);
    expect(fastIds.has('b4')).toBe(false);
    expect(fastIds.has('s1')).toBe(false);
    expect(fastIds.has('bw1')).toBe(false);
    expect(fastIds.has('bw2')).toBe(false);
  });

  it('sortWorkoutsChronological respects split order paths ahead of later createdAt timestamps', () => {
    const records: Workout[] = [
      {
        id: 'later',
        date: '2027-01-01',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        weight: 80,
        reps: 8,
        sets: 1,
        memo: '',
        createdAt: 2000,
      },
      {
        id: 'split_child',
        date: '2027-01-01',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        weight: 65,
        reps: 10,
        sets: 1,
        memo: '',
        createdAt: 999999,
        order: { createdAt: 1000, originId: 'first', path: [1] },
      },
      {
        id: 'first',
        date: '2027-01-01',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        weight: 60,
        reps: 10,
        sets: 1,
        memo: '',
        createdAt: 1000,
        order: { createdAt: 1000, originId: 'first', path: [0] },
      },
      {
        id: 'nested_split',
        date: '2027-01-01',
        bodyPart: 'chest',
        exerciseName: 'ベンチプレス',
        weight: 67.5,
        reps: 9,
        sets: 1,
        memo: '',
        createdAt: 1000000,
        order: { createdAt: 1000, originId: 'first', path: [1, 1] },
      },
    ];

    expect(sortWorkoutsChronological(records).map((r) => r.id)).toEqual([
      'first',
      'split_child',
      'nested_split',
      'later',
    ]);
    expect(getPreviousSessionSets(records, 'ベンチプレス', '2027-01-02')?.sets).toEqual([
      { weight: 60, reps: 10 },
      { weight: 65, reps: 10 },
      { weight: 67.5, reps: 9 },
      { weight: 80, reps: 8 },
    ]);
  });
});
