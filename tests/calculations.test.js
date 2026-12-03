const test = require('node:test');
const assert = require('node:assert/strict');

const { BODY_PARTS, BODY_PART_MAP } = require('../src/constants.js');
const {
  formatLocalDate,
  calculateOneRM,
  calculateVolume,
  getExerciseHistoryWithPR,
  getExerciseHistoryForPeriod,
  getPreviousRecord,
  getPreviousSessionSets,
  validateRealtimeSet,
  buildWorkoutsFromRealtimeSets,
  applyPreviousSessionField,
  buildInitialRealtimeSets,
  getNextSetInitialValues,
  inheritFromPreviousSet,
  stepSetFieldValue,
  formatSliderWeight,
  formatWeightDisplay,
  computeWeightSliderBounds,
  evaluateNewRecordPR,
  evaluateSessionPR,
  filterWorkoutsByPeriod,
  calculateBodyPartStats,
  generateBalanceAdvice,
  buildCalendarMonthData,
  evaluateSwipeNavigation,
  computeSwipeDragState,
  computeTutorialPopoverPosition,
  parseStrictPositiveInt,
  validateWorkoutInput,
  formatTimerSeconds,
  computeTimerRemainingMs,
  adjustTimerState,
} = require('../src/calculations.js');
const { createSampleWorkouts } = require('../src/sampleData.js');
const {
  computeGrowthChartLayout,
  computeGrowthYAxisScale,
  buildGrowthXAxisLabels,
} = require('../src/charts.js');

test('calculateOneRM calculates weight * (1 + reps / 30) rounded to 1 decimal', () => {
  assert.equal(calculateOneRM(60, 10), 80);
  assert.equal(calculateOneRM(100, 5), 116.7);
  assert.equal(calculateOneRM(72.5, 8), 91.8);
  assert.equal(calculateOneRM(0, 10), 0);
  assert.equal(calculateOneRM(60, 0), 0);
  assert.equal(calculateOneRM(-10, 5), 0);
});

test('calculateVolume calculates weight * reps * sets cleanly', () => {
  assert.equal(calculateVolume(60, 10, 3), 1800);
  assert.equal(calculateVolume(62.5, 8, 3), 1500);
  assert.equal(calculateVolume(0, 10, 3), 0);
  assert.equal(calculateVolume(60, 0, 3), 0);
  assert.equal(calculateVolume(60, 10, 0), 0);
});

test('getExerciseHistoryWithPR & evaluateNewRecordPR handle baseline, PR breakthrough, non-PR, and tie', () => {
  const workouts = [
    { id: '1', date: '2026-11-01', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3, createdAt: 1 },
    { id: '2', date: '2026-11-05', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 10, sets: 3, createdAt: 2 },
    { id: '3', date: '2026-11-10', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 8, sets: 3, createdAt: 3 },
    { id: '4', date: '2026-11-12', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 10, sets: 3, createdAt: 4 },
  ];

  const history = getExerciseHistoryWithPR(workouts, ' ベンチプレス ');
  assert.equal(history.totalSessions, 4);
  assert.equal(history.entries[0].isFirstRecord, true);
  assert.equal(history.entries[0].isOneRMPR, false);
  assert.equal(history.entries[0].isVolumePR, false);

  // Entry 2 beats baseline
  assert.equal(history.entries[1].isOneRMPR, true);
  assert.equal(history.entries[1].isVolumePR, true);

  // Entry 3 is lower
  assert.equal(history.entries[2].isOneRMPR, false);
  assert.equal(history.entries[2].isVolumePR, false);

  // Entry 4 is a tie, so not strictly greater -> not PR
  assert.equal(history.entries[3].isOneRMPR, false);
  assert.equal(history.entries[3].isVolumePR, false);

  assert.equal(history.bestOneRM, 86.7);
  assert.equal(history.bestOneRMDate, '2026-11-05');
  assert.equal(history.bestVolume, 1950);

  const evalBreak = evaluateNewRecordPR(workouts, {
    exerciseName: 'ベンチプレス',
    weight: 70,
    reps: 10,
    sets: 3,
  });
  assert.equal(evalBreak.hasHistory, true);
  assert.equal(evalBreak.isOneRMPR, true);
  assert.equal(evalBreak.isVolumePR, true);
  assert.equal(evalBreak.oneRMDelta, 6.6);
  assert.equal(evalBreak.volumeDelta, 150);

  const evalTie = evaluateNewRecordPR(workouts, {
    exerciseName: 'ベンチプレス',
    weight: 65,
    reps: 10,
    sets: 3,
  });
  assert.equal(evalTie.isOneRMPR, false);
  assert.equal(evalTie.isVolumePR, false);
});

test('getPreviousRecord normalizes exercise name and respects excludeId', () => {
  const workouts = [
    { id: 'w1', date: '2026-11-01', bodyPart: 'legs', exerciseName: 'Squat', weight: 80, reps: 8, sets: 3, createdAt: 1 },
    { id: 'w2', date: '2026-11-10', bodyPart: 'legs', exerciseName: '  squat ', weight: 90, reps: 8, sets: 3, createdAt: 2 },
  ];

  const latest = getPreviousRecord(workouts, 'SQUAT');
  assert.equal(latest.id, 'w2');
  assert.equal(latest.weight, 90);

  const excludingLatest = getPreviousRecord(workouts, 'squat', 'w2');
  assert.equal(excludingLatest.id, 'w1');
  assert.equal(excludingLatest.weight, 80);
});

test('filterWorkoutsByPeriod filters inclusive calendar day windows and all', () => {
  const ref = new Date(2026, 10, 27); // 2026-11-27
  const workouts = [
    { id: 'a', date: '2026-11-27', bodyPart: 'chest', exerciseName: 'Bench', weight: 60, reps: 10, sets: 3 },
    { id: 'b', date: '2026-11-21', bodyPart: 'chest', exerciseName: 'Bench', weight: 60, reps: 10, sets: 3 }, // exact 7-day boundary (27 - 6)
    { id: 'c', date: '2026-11-20', bodyPart: 'chest', exerciseName: 'Bench', weight: 60, reps: 10, sets: 3 }, // 8th day ago
    { id: 'd', date: '2026-11-14', bodyPart: 'back', exerciseName: 'Row', weight: 50, reps: 10, sets: 3 }, // exact 14-day boundary (27 - 13)
    { id: 'e', date: '2026-10-01', bodyPart: 'legs', exerciseName: 'Squat', weight: 80, reps: 8, sets: 3 },
  ];

  assert.deepEqual(filterWorkoutsByPeriod(workouts, 7, ref).map((w) => w.id), ['a', 'b']);
  assert.deepEqual(filterWorkoutsByPeriod(workouts, 14, ref).map((w) => w.id), ['a', 'b', 'c', 'd']);
  assert.equal(filterWorkoutsByPeriod(workouts, 'all', ref).length, 5);
});

test('calculateBodyPartStats returns all 6 parts and accurate shares summing to ~100%', () => {
  const ref = new Date(2026, 10, 27);
  const workouts = [
    { id: '1', date: '2026-11-27', bodyPart: 'chest', exerciseName: 'Bench', weight: 50, reps: 10, sets: 4 }, // vol 2000, sets 4
    { id: '2', date: '2026-11-26', bodyPart: 'back', exerciseName: 'Row', weight: 50, reps: 10, sets: 4 }, // vol 2000, sets 4
  ];

  const stats = calculateBodyPartStats(workouts, 7, ref);
  assert.equal(stats.parts.length, 6);
  assert.equal(stats.totalSets, 8);
  assert.equal(stats.totalVolume, 4000);

  const chest = stats.parts.find((p) => p.id === 'chest');
  const back = stats.parts.find((p) => p.id === 'back');
  const core = stats.parts.find((p) => p.id === 'core');

  assert.equal(chest.setsShare, 50);
  assert.equal(chest.volumeShare, 50);
  assert.equal(back.setsShare, 50);
  assert.equal(core.sets, 0);

  const sumVolumeShares = stats.parts.reduce((acc, p) => acc + p.volumeShare, 0);
  assert.equal(Math.round(sumVolumeShares), 100);
});

test('generateBalanceAdvice covers empty, missing parts, dominant part, and balanced states', () => {
  const emptyStats = calculateBodyPartStats([], 7, new Date(2026, 10, 27));
  const emptyAdvice = generateBalanceAdvice(emptyStats);
  assert.equal(emptyAdvice[0].level, 'info');

  // Missing parts & dominant chest
  const skewedWorkouts = [
    { id: '1', date: '2026-11-27', bodyPart: 'chest', exerciseName: 'Bench', weight: 60, reps: 10, sets: 10 },
    { id: '2', date: '2026-11-26', bodyPart: 'back', exerciseName: 'Row', weight: 50, reps: 10, sets: 3 },
  ];
  const skewedStats = calculateBodyPartStats(skewedWorkouts, 7, new Date(2026, 10, 27));
  const skewedAdvice = generateBalanceAdvice(skewedStats);
  assert.ok(skewedAdvice.some((a) => a.level === 'warning' && a.title.includes('未実施')));
  assert.ok(skewedAdvice.some((a) => a.level === 'warning' && a.title.includes('胸への偏り')));

  // Balanced across all 6 parts
  const balancedWorkouts = BODY_PARTS.map((bp, i) => ({
    id: `b_${i}`,
    date: '2026-11-27',
    bodyPart: bp.id,
    exerciseName: bp.presets[0],
    weight: 50,
    reps: 10,
    sets: 3,
  }));
  const balancedStats = calculateBodyPartStats(balancedWorkouts, 7, new Date(2026, 10, 27));
  const balancedAdvice = generateBalanceAdvice(balancedStats);
  assert.equal(balancedAdvice.length, 1);
  assert.equal(balancedAdvice[0].level, 'success');
});

test('createSampleWorkouts generates valid records with PR progression and period variation', () => {
  const ref = new Date(2026, 10, 27);
  const sample = createSampleWorkouts(ref);
  assert.ok(sample.length >= 25);

  for (const w of sample) {
    assert.ok(BODY_PART_MAP[w.bodyPart], `Unknown bodyPart: ${w.bodyPart}`);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(w.date));
    assert.ok(w.weight > 0 && w.reps > 0 && w.sets > 0);
  }

  const benchHistory = getExerciseHistoryWithPR(sample, 'ベンチプレス');
  assert.ok(benchHistory.totalSessions >= 4);
  assert.ok(benchHistory.entries.some((e) => e.isOneRMPR), 'Bench press should show PR breakthroughs');

  const stats7 = calculateBodyPartStats(sample, 7, ref);
  const stats30 = calculateBodyPartStats(sample, 30, ref);
  assert.ok(stats30.totalSets > stats7.totalSets);
  assert.equal(formatLocalDate(ref), '2026-11-27');
});

test('buildCalendarMonthData builds Sun-Sat grid, deduplicates bodyParts in canonical order, and computes in-month stats', () => {
  const workouts = [
    // Outside November (Oct 31, 2026 is Saturday, not in Nov grid; Nov 1 is Sunday)
    // Use Dec 1, 2026 (Tuesday) which is in Nov 2026 trailing cells (Nov 30 is Monday -> Dec 1..Dec 5 are trailing)
    { id: '1', date: '2026-11-10', bodyPart: 'arms', exerciseName: 'Curl', weight: 10, reps: 10, sets: 3 },
    { id: '2', date: '2026-11-10', bodyPart: 'chest', exerciseName: 'Bench', weight: 60, reps: 10, sets: 4 },
    { id: '3', date: '2026-11-10', bodyPart: 'chest', exerciseName: 'Fly', weight: 14, reps: 12, sets: 3 },
    { id: '4', date: '2026-11-27', bodyPart: 'legs', exerciseName: 'Squat', weight: 80, reps: 8, sets: 4 },
    { id: '5', date: '2026-12-01', bodyPart: 'back', exerciseName: 'Row', weight: 50, reps: 10, sets: 5 },
  ];

  const cal = buildCalendarMonthData(workouts, 2026, 10, new Date(2026, 10, 27)); // monthIndex 10 = Nov
  assert.equal(cal.monthLabel, '2026年11月');
  assert.equal(cal.cells.length % 7, 0);
  assert.equal(cal.cells[0].dateStr, '2026-11-01');
  assert.equal(cal.cells[cal.cells.length - 1].dateStr, '2026-12-05');

  // In-month stats ignore Dec 1
  assert.equal(cal.trainedDaysCount, 2);
  assert.equal(cal.monthTotalWorkouts, 4);
  assert.equal(cal.monthTotalSets, 14);

  const nov10 = cal.cells.find((c) => c.dateStr === '2026-11-10');
  assert.equal(nov10.inCurrentMonth, true);
  assert.equal(nov10.count, 3);
  assert.equal(nov10.totalSets, 10);
  // Deduplicated and in canonical BODY_PARTS order ('chest' before 'arms')
  assert.deepEqual(nov10.bodyParts.map((b) => b.id), ['chest', 'arms']);

  const nov27 = cal.cells.find((c) => c.dateStr === '2026-11-27');
  assert.equal(nov27.isToday, true);
  assert.equal(nov27.count, 1);

  const dec01 = cal.cells.find((c) => c.dateStr === '2026-12-01');
  assert.equal(dec01.inCurrentMonth, false);
  assert.equal(dec01.count, 1);
});

test('evaluateSwipeNavigation supports relaxed distance, fast flicks, axis-lock, deliberate drags, and tab boundaries', () => {
  const order = ['record', 'growth', 'balance', 'history'];

  // Short slow drags below 42px -> ignored
  assert.equal(
    evaluateSwipeNavigation({ dx: -25, dy: 0, durationMs: 200, currentTab: 'record', tabOrder: order }),
    null
  );
  assert.equal(
    evaluateSwipeNavigation({ dx: -38, dy: 0, durationMs: 300, currentTab: 'growth', tabOrder: order }),
    null
  );

  // Fast short flick (>= 28px and >= 0.28 px/ms) -> switches tab
  assert.equal(
    evaluateSwipeNavigation({ dx: -30, dy: 8, durationMs: 90, currentTab: 'record', tabOrder: order }),
    'growth'
  );

  // Relaxed distance swipe (>= 42px, ratio >= 1.2) -> switches tab
  assert.equal(
    evaluateSwipeNavigation({ dx: -45, dy: 20, durationMs: 220, currentTab: 'record', tabOrder: order }),
    'growth'
  );
  assert.equal(
    evaluateSwipeNavigation({ dx: 45, dy: -15, durationMs: 220, currentTab: 'growth', tabOrder: order }),
    'record'
  );

  // Vertical-heavy diagonal without horizontal lock -> ignored
  assert.equal(
    evaluateSwipeNavigation({ dx: -60, dy: 55, durationMs: 200, currentTab: 'record', tabOrder: order }),
    null
  );

  // Vertical drift after horizontal axis-lock -> allowed
  assert.equal(
    evaluateSwipeNavigation({
      dx: -60,
      dy: 55,
      durationMs: 200,
      currentTab: 'record',
      tabOrder: order,
      lockedHorizontal: true,
    }),
    'growth'
  );

  // Slow deliberate drag past commitDistance -> switches even past maxDurationMs
  assert.equal(
    evaluateSwipeNavigation({
      dx: -120,
      dy: 0,
      durationMs: 1500,
      currentTab: 'record',
      tabOrder: order,
      stageWidth: 366,
    }),
    'growth'
  );

  // Slow short drag exceeding maxDurationMs -> ignored
  assert.equal(
    evaluateSwipeNavigation({
      dx: -50,
      dy: 0,
      durationMs: 1500,
      currentTab: 'record',
      tabOrder: order,
      stageWidth: 366,
    }),
    null
  );

  // Boundary tabs return null
  assert.equal(
    evaluateSwipeNavigation({ dx: 120, dy: 0, durationMs: 200, currentTab: 'record', tabOrder: order }),
    null
  );
  assert.equal(
    evaluateSwipeNavigation({ dx: -120, dy: 0, durationMs: 200, currentTab: 'history', tabOrder: order }),
    null
  );
});

test('computeSwipeDragState computes finger-following offsets, neighbor tab, clamp, and boundary rubber-band', () => {
  const order = ['record', 'growth', 'balance', 'history'];

  // Left drag from record reveals growth at dx + stride (366 + 16 = 382)
  const leftDrag = computeSwipeDragState({
    dx: -100,
    dy: 5,
    currentTab: 'record',
    tabOrder: order,
    stageWidth: 366,
  });
  assert.equal(leftDrag.direction, -1);
  assert.equal(leftDrag.neighborTab, 'growth');
  assert.equal(leftDrag.stride, 382);
  assert.equal(leftDrag.currentOffsetPx, -100);
  assert.equal(leftDrag.neighborOffsetPx, 282);

  // Right drag from growth reveals record at dx - stride
  const rightDrag = computeSwipeDragState({
    dx: 120,
    dy: -8,
    currentTab: 'growth',
    tabOrder: order,
    stageWidth: 366,
  });
  assert.equal(rightDrag.direction, 1);
  assert.equal(rightDrag.neighborTab, 'record');
  assert.equal(rightDrag.currentOffsetPx, 120);
  assert.equal(rightDrag.neighborOffsetPx, -262);

  // Clamps at ±stride
  const clamped = computeSwipeDragState({
    dx: -500,
    dy: 0,
    currentTab: 'record',
    tabOrder: order,
    stageWidth: 366,
  });
  assert.equal(clamped.currentOffsetPx, -382);
  assert.equal(clamped.neighborOffsetPx, 0);

  // Boundary drags apply rubber-band resistance capped at ±48px
  const leftEdge = computeSwipeDragState({
    dx: 100,
    dy: 0,
    currentTab: 'record',
    tabOrder: order,
    stageWidth: 366,
  });
  assert.equal(leftEdge.neighborTab, null);
  assert.equal(leftEdge.neighborOffsetPx, null);
  assert.equal(leftEdge.currentOffsetPx, 25);

  const rightEdgeMax = computeSwipeDragState({
    dx: -300,
    dy: 0,
    currentTab: 'history',
    tabOrder: order,
    stageWidth: 366,
  });
  assert.equal(rightEdgeMax.neighborTab, null);
  assert.equal(rightEdgeMax.currentOffsetPx, -48);
});

test('computeTutorialPopoverPosition places popover below or above spotlight and clamps within viewport', () => {
  // Target near top -> places below spotlight
  const belowPos = computeTutorialPopoverPosition({
    targetRect: { top: 80, left: 40, right: 340, bottom: 220 },
    cardWidth: 320,
    cardHeight: 190,
    viewportWidth: 1280,
    viewportHeight: 800,
  });
  assert.equal(belowPos.top, 226 + 14); // spotlight bottom (220 + 6) + gap (14)
  assert.ok(belowPos.left >= 12 && belowPos.left + 320 <= 1280 - 12);

  // Target near bottom -> places above spotlight
  const abovePos = computeTutorialPopoverPosition({
    targetRect: { top: 580, left: 40, right: 340, bottom: 760 },
    cardWidth: 320,
    cardHeight: 190,
    viewportWidth: 1280,
    viewportHeight: 800,
  });
  assert.equal(abovePos.top, 574 - 14 - 190); // spotlight top (580 - 6) - gap - cardHeight

  // Narrow mobile viewport clamps horizontally inside margins (390 - 360 - 12 = 18)
  const mobilePos = computeTutorialPopoverPosition({
    targetRect: { top: 90, left: 260, right: 380, bottom: 260 },
    cardWidth: 360,
    cardHeight: 200,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(mobilePos.left, 18);
  assert.ok(mobilePos.top + 200 <= 844 - 12);

  // Left-edge target clamps to left margin 12
  const leftEdgePos = computeTutorialPopoverPosition({
    targetRect: { top: 90, left: 10, right: 80, bottom: 200 },
    cardWidth: 360,
    cardHeight: 200,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(leftEdgePos.left, 12);

  // Sticky header safeTop & mobile nav safeBottom prevent spotlight from enclosing header or bottom nav
  const headerSafePos = computeTutorialPopoverPosition({
    targetRect: { top: 0, left: 40, right: 680, bottom: 720 },
    cardWidth: 360,
    cardHeight: 210,
    viewportWidth: 1280,
    viewportHeight: 800,
    safeTop: 72,
    safeBottom: 12,
  });
  assert.ok(headerSafePos.spotlight.top >= 72);
  assert.ok(headerSafePos.top >= 72);
  assert.ok(headerSafePos.top + 210 <= 800 - 12);

  const mobileSafePos = computeTutorialPopoverPosition({
    targetRect: { top: 65, left: 12, right: 378, bottom: 820 },
    cardWidth: 360,
    cardHeight: 210,
    viewportWidth: 390,
    viewportHeight: 844,
    safeTop: 65,
    safeBottom: 68,
  });
  assert.ok(mobileSafePos.spotlight.top >= 65);
  assert.ok(mobileSafePos.spotlight.top + mobileSafePos.spotlight.height <= 844 - 68);
  assert.ok(mobileSafePos.top + 210 <= 844 - 68);
});

test('computeGrowthChartLayout adapts dimensions and margins for mobile vs desktop', () => {
  const mobileLayout = computeGrowthChartLayout({ containerWidth: 350, viewportWidth: 390 });
  assert.equal(mobileLayout.isCompact, true);
  assert.equal(mobileLayout.W, 350);
  assert.ok(mobileLayout.H >= 256);
  assert.ok(mobileLayout.margin.left <= 42);
  assert.equal(mobileLayout.maxLabels, 4);

  const fallbackMobile = computeGrowthChartLayout({ containerWidth: 0, viewportWidth: 390 });
  assert.equal(fallbackMobile.isCompact, true);
  assert.ok(fallbackMobile.W >= 280);

  const desktopLayout = computeGrowthChartLayout({ containerWidth: 700, viewportWidth: 1280 });
  assert.equal(desktopLayout.isCompact, false);
  assert.equal(desktopLayout.W, 680);
  assert.equal(desktopLayout.H, 310);
  assert.equal(desktopLayout.margin.left, 58);
  assert.equal(desktopLayout.maxLabels, 6);
});

test('parseStrictPositiveInt strictly accepts positive integers and rejects decimals or invalid inputs', () => {
  assert.equal(parseStrictPositiveInt('1'), 1);
  assert.equal(parseStrictPositiveInt('10'), 10);
  assert.equal(parseStrictPositiveInt(' 12 '), 12);
  assert.equal(parseStrictPositiveInt(5), 5);

  assert.equal(parseStrictPositiveInt('1.5'), null);
  assert.equal(parseStrictPositiveInt('1.0'), null);
  assert.equal(parseStrictPositiveInt(1.5), null);
  assert.equal(parseStrictPositiveInt('0'), null);
  assert.equal(parseStrictPositiveInt('-3'), null);
  assert.equal(parseStrictPositiveInt('1e2'), null);
  assert.equal(parseStrictPositiveInt(''), null);
  assert.equal(parseStrictPositiveInt('abc'), null);
});

test('validateWorkoutInput rejects decimal reps/sets and accepts valid integer reps/sets with decimal weight', () => {
  const decimalReps = validateWorkoutInput({
    date: '2026-11-29',
    exerciseName: 'ベンチプレス',
    weightRaw: '60',
    repsRaw: '1.5',
    setsRaw: '3',
  });
  assert.equal(decimalReps.valid, false);
  assert.equal(decimalReps.field, 'reps');
  assert.equal(decimalReps.error, '回数は1以上の整数を入力してください。');

  const decimalSets = validateWorkoutInput({
    date: '2026-11-29',
    exerciseName: 'ベンチプレス',
    weightRaw: '60',
    repsRaw: '10',
    setsRaw: '2.5',
  });
  assert.equal(decimalSets.valid, false);
  assert.equal(decimalSets.field, 'sets');
  assert.equal(decimalSets.error, 'セット数は1以上の整数を入力してください。');

  const validInput = validateWorkoutInput({
    date: '2026-11-29',
    exerciseName: 'ベンチプレス',
    weightRaw: '62.5',
    repsRaw: '10',
    setsRaw: '3',
  });
  assert.equal(validInput.valid, true);
  assert.deepEqual(validInput.value, {
    date: '2026-11-29',
    exerciseName: 'ベンチプレス',
    weight: 62.5,
    reps: 10,
    sets: 3,
  });
});

test('getPreviousSessionSets expands the latest session date sets in chronological order', () => {
  const workouts = [
    { id: '1', date: '2026-11-20', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 55, reps: 10, sets: 3, createdAt: 100 },
    { id: '2', date: '2026-11-28', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2, createdAt: 200 },
    { id: '3', date: '2026-11-28', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 65, reps: 8, sets: 1, createdAt: 201 },
  ];

  const prev = getPreviousSessionSets(workouts, ' ベンチプレス ');
  assert.equal(prev.date, '2026-11-28');
  assert.equal(prev.bodyPart, 'chest');
  assert.deepEqual(prev.sets, [
    { weight: 60, reps: 10 },
    { weight: 60, reps: 10 },
    { weight: 65, reps: 8 },
  ]);
  assert.equal(getPreviousSessionSets(workouts, 'スクワット'), null);
});

test('validateRealtimeSet and buildWorkoutsFromRealtimeSets merge consecutive matching sets and allow bodyweight 0kg', () => {
  assert.equal(validateRealtimeSet({ weightRaw: '60', repsRaw: '1.5' }).valid, false);
  assert.equal(validateRealtimeSet({ weightRaw: '-5', repsRaw: '10' }).valid, false);
  assert.equal(validateRealtimeSet({ weightRaw: '', repsRaw: '10' }).valid, false);
  assert.deepEqual(validateRealtimeSet({ weightRaw: '0', repsRaw: '10' }), {
    valid: true,
    weight: 0,
    reps: 10,
  });
  assert.deepEqual(validateRealtimeSet({ weightRaw: '62.5', repsRaw: '8' }), {
    valid: true,
    weight: 62.5,
    reps: 8,
  });

  const noneCompleted = buildWorkoutsFromRealtimeSets({
    date: '2026-11-30',
    bodyPart: 'chest',
    exerciseName: 'ベンチプレス',
    sets: [{ weight: '60', reps: '10', completed: false }],
  });
  assert.equal(noneCompleted.valid, false);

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
  assert.equal(built.valid, true);
  assert.equal(built.totalSets, 3);
  assert.equal(built.totalVolume, 1720);
  assert.equal(built.bestOneRM, 82.3);
  assert.equal(built.records.length, 2);
  assert.deepEqual(built.records[0], {
    date: '2026-11-30',
    bodyPart: 'chest',
    exerciseName: 'ベンチプレス',
    weight: 60,
    reps: 10,
    sets: 2,
    memo: 'リアルタイムテスト',
  });
  assert.deepEqual(built.records[1], {
    date: '2026-11-30',
    bodyPart: 'chest',
    exerciseName: 'ベンチプレス',
    weight: 65,
    reps: 8,
    sets: 1,
    memo: 'リアルタイムテスト',
  });
});

test('Timer helpers compute background-safe remaining time and apply +/-15s adjustments cleanly', () => {
  assert.equal(formatTimerSeconds(90), '01:30');
  assert.equal(formatTimerSeconds(0), '00:00');
  assert.equal(formatTimerSeconds(185), '03:05');

  const nowMs = 1000000;
  const running = { durationSec: 90, remainingMs: 90000, endTimestamp: nowMs + 60000, status: 'running' };
  assert.equal(computeTimerRemainingMs(running, nowMs + 25000), 35000);
  assert.equal(computeTimerRemainingMs(running, nowMs + 80000), 0);

  const plusWhileRunning = adjustTimerState(running, 15, nowMs);
  assert.equal(plusWhileRunning.endTimestamp, nowMs + 75000);

  const minusWhilePaused = adjustTimerState({ durationSec: 90, remainingMs: 10000, status: 'paused' }, -15, nowMs);
  assert.equal(minusWhilePaused.remainingMs, 5000);

  const plusWhileIdle = adjustTimerState({ durationSec: 90, remainingMs: 90000, status: 'idle' }, 15, nowMs);
  assert.equal(plusWhileIdle.durationSec, 105);
  assert.equal(plusWhileIdle.remainingMs, 105000);
});

test('applyPreviousSessionField copies weight and reps independently and expands set count when needed', () => {
  const prevSession = {
    date: '2026-11-29',
    bodyPart: 'chest',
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

  // Copy weight only -> reps remain empty, expands to 3 sets
  const weightsOnly = applyPreviousSessionField(initial, prevSession, 'weight');
  assert.deepEqual(weightsOnly, [
    { weight: '60', reps: '', completed: false },
    { weight: '65', reps: '', completed: false },
    { weight: '70', reps: '', completed: false },
  ]);

  // Copy reps only onto already-filled weights -> weights preserved
  const withCustomWeights = [
    { weight: '62.5', reps: '', completed: true },
    { weight: '67.5', reps: '', completed: false },
  ];
  const repsCopied = applyPreviousSessionField(withCustomWeights, prevSession, 'reps');
  assert.deepEqual(repsCopied, [
    { weight: '62.5', reps: '10', completed: true },
    { weight: '67.5', reps: '8', completed: false },
    { weight: '', reps: '6', completed: false },
  ]);
});

test('inheritFromPreviousSet carries over weight & reps into Set 2+ safely', () => {
  const rows = [
    { weight: '60', reps: '10', completed: true },
    { weight: '', reps: '', completed: false },
    { weight: '70', reps: '', completed: false },
  ];

  // Auto-inherit on completion (onlyIfEmpty: true) fills empty fields
  const autoNext = inheritFromPreviousSet(rows, 1, { onlyIfEmpty: true });
  assert.deepEqual(autoNext[1], { weight: '60', reps: '10', completed: false });

  // onlyIfEmpty preserves non-empty weight while filling empty reps
  const partialFill = inheritFromPreviousSet(autoNext, 2, { onlyIfEmpty: true });
  assert.deepEqual(partialFill[2], { weight: '70', reps: '10', completed: false });

  // Explicit overwrite (onlyIfEmpty: false) replaces both weight and reps from prev set
  const overwrite = inheritFromPreviousSet(partialFill, 2, { onlyIfEmpty: false });
  assert.deepEqual(overwrite[2], { weight: '60', reps: '10', completed: false });

  // Set 0 stays unchanged
  assert.deepEqual(inheritFromPreviousSet(rows, 0), rows);
});

test('stepSetFieldValue and computeWeightSliderBounds adjust weight/reps and scale slider bounds', () => {
  assert.equal(stepSetFieldValue('', 'weight', 2.5), '2.5');
  assert.equal(stepSetFieldValue('60', 'weight', 2.5), '62.5');
  assert.equal(stepSetFieldValue('62.5', 'weight', -0.5), '62');
  assert.equal(stepSetFieldValue('1', 'weight', -2.5), '0');
  assert.equal(formatWeightDisplay(0), '自重');
  assert.equal(formatWeightDisplay(60), '60kg');

  assert.equal(stepSetFieldValue('', 'reps', 1), '1');
  assert.equal(stepSetFieldValue('10', 'reps', -1), '9');
  assert.equal(stepSetFieldValue('1', 'reps', -1), '1');

  assert.deepEqual(computeWeightSliderBounds('0'), { min: 0, max: 150, step: 2.5, value: 0 });
  assert.deepEqual(computeWeightSliderBounds('60'), { min: 0, max: 150, step: 2.5, value: 60 });
  assert.deepEqual(computeWeightSliderBounds('140'), { min: 0, max: 175, step: 2.5, value: 140 });
  assert.deepEqual(computeWeightSliderBounds('200'), { min: 0, max: 225, step: 2.5, value: 200 });

  assert.equal(formatSliderWeight(''), '0.0');
  assert.equal(formatSliderWeight('0'), '0.0');
  assert.equal(formatSliderWeight('60'), '60.0');
  assert.equal(formatSliderWeight('62.5'), '62.5');
  assert.equal(formatSliderWeight('100'), '100.0');
  assert.equal(formatSliderWeight('62.25'), '62.25');
  assert.equal(formatSliderWeight('invalid'), '0.0');
  assert.equal(formatSliderWeight(true), '0.0');
});

test('Constants expose centralized app configuration and calculations guard against malformed inputs', () => {
  const Constants = require('../src/constants.js');
  const { parseLocalDate, sortWorkoutsChronological } = require('../src/calculations.js');

  assert.deepEqual(Constants.TAB_ORDER, ['record', 'growth', 'balance', 'history']);
  assert.equal(Constants.TIMER_CONFIG.defaultDurationSec, 90);
  assert.equal(Constants.TIMER_CONFIG.warningThresholdSec, 10);
  assert.equal(Constants.REALTIME_CONFIG.defaultSetCount, 3);
  assert.equal(Constants.REALTIME_CONFIG.maxSets, 30);
  assert.equal(Constants.SWIPE_CONFIG.minDistancePx, 42);
  assert.equal(Constants.UI_TIMING.toastDurationMs, 3800);

  // Impossible calendar dates must produce Invalid Date instead of rolling forward
  assert.ok(Number.isNaN(parseLocalDate('2026-02-31').getTime()));
  assert.ok(Number.isNaN(parseLocalDate('2026-13-01').getTime()));
  assert.ok(!Number.isNaN(parseLocalDate('2026-02-28').getTime()));

  // Null/malformed items in workouts list are ignored cleanly without crashing
  const dirtyWorkouts = [
    null,
    undefined,
    'bad',
    { id: 'w1', date: '2026-11-30', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3, createdAt: 2 },
    { id: 'w2', date: '2026-11-28', bodyPart: 'legs', exerciseName: 'スクワット', weight: 80, reps: 8, sets: 3, createdAt: 1 },
  ];
  const sorted = sortWorkoutsChronological(dirtyWorkouts);
  assert.equal(sorted.length, 2);
  assert.equal(sorted[0].id, 'w2');
  assert.equal(sorted[1].id, 'w1');

  const stats = calculateBodyPartStats(dirtyWorkouts, 'all');
  assert.equal(stats.totalSets, 6);
  const history = getExerciseHistoryWithPR(dirtyWorkouts, 'ベンチプレス');
  assert.equal(history.totalSessions, 1);
});

test('getExerciseHistoryForPeriod filters sessions by period while keeping all-time PR flags and stats', () => {
  const refDate = new Date(2026, 11, 2, 12, 0, 0, 0); // 2026-12-02
  const workouts = [
    {
      id: 'b_old',
      date: '2026-10-20',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      weight: 85,
      reps: 10,
      sets: 4,
      createdAt: 1,
    },
    {
      id: 'b_20d',
      date: '2026-11-12',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      weight: 65,
      reps: 10,
      sets: 3,
      createdAt: 2,
    },
    {
      id: 'b_10d',
      date: '2026-11-22',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      weight: 67.5,
      reps: 10,
      sets: 3,
      createdAt: 3,
    },
    {
      id: 'b_2d',
      date: '2026-11-30',
      bodyPart: 'chest',
      exerciseName: 'ベンチプレス',
      weight: 90,
      reps: 10,
      sets: 3,
      createdAt: 4,
    },
  ];

  // 'all' includes all 4 sessions
  const allRes = getExerciseHistoryForPeriod(workouts, 'ベンチプレス', 'all', refDate);
  assert.equal(allRes.totalSessions, 4);
  assert.equal(allRes.bestOneRM, 120);
  assert.equal(allRes.allTimeBestOneRM, 120);

  // 30 days (2026-11-03 .. 2026-12-02): excludes b_old, keeps 3 sessions
  const res30 = getExerciseHistoryForPeriod(workouts, 'ベンチプレス', 30, refDate);
  assert.equal(res30.totalSessions, 3);
  assert.equal(res30.entries[0].id, 'b_20d');
  assert.equal(res30.bestOneRM, 120);
  assert.equal(res30.bestVolume, 2700);
  assert.equal(res30.allTimeBestVolume, 3400); // all-time volume PR from b_old

  // 14 days (2026-11-19 .. 2026-12-02): 2 sessions
  const res14 = getExerciseHistoryForPeriod(workouts, 'ベンチプレス', 14, refDate);
  assert.equal(res14.totalSessions, 2);
  assert.deepEqual(res14.entries.map((e) => e.id), ['b_10d', 'b_2d']);

  // 7 days (2026-11-26 .. 2026-12-02): 1 session (retains true all-time PR flag)
  const res7 = getExerciseHistoryForPeriod(workouts, 'ベンチプレス', 7, refDate);
  assert.equal(res7.totalSessions, 1);
  assert.equal(res7.entries[0].id, 'b_2d');
  assert.equal(res7.entries[0].isOneRMPR, true);
  assert.equal(res7.entries[0].isVolumePR, false);

  // 0 sessions in narrowed period handles cleanly without errors
  const deadlift7 = getExerciseHistoryForPeriod(
    [{ id: 'd_old', date: '2026-10-20', bodyPart: 'back', exerciseName: 'デッドリフト', weight: 110, reps: 5, sets: 3, createdAt: 1 }],
    'デッドリフト',
    7,
    refDate
  );
  assert.equal(deadlift7.totalSessions, 0);
  assert.deepEqual(deadlift7.entries, []);
  assert.equal(deadlift7.bestOneRM, 0);
  assert.equal(deadlift7.bestOneRMDate, null);
  assert.equal(deadlift7.latestEntry, null);
  assert.ok(deadlift7.allTimeBestOneRM > 0);
});

test('getExerciseHistoryWithPR and evaluateSessionPR aggregate same-day multi-weight sets into one session', () => {
  const historyWorkouts = [
    // Day 1: 60kg x 10 x 3 -> 1RM=80.0, Vol=1800
    { id: 'd1_1', date: '2026-11-25', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 3, memo: '調子普通', createdAt: 1 },
    // Day 2: pyramid 60x10 (600) + 70x8 (560) + 80x6 (480) -> combined Vol=1640, top 1RM=96.0 (80x6)
    { id: 'd2_1', date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 1, memo: 'アップ', createdAt: 2 },
    { id: 'd2_2', date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 70, reps: 8, sets: 1, memo: '', createdAt: 3 },
    { id: 'd2_3', date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 80, reps: 6, sets: 1, memo: 'メイン', createdAt: 4 },
  ];

  const hist = getExerciseHistoryWithPR(historyWorkouts, 'ベンチプレス');
  assert.equal(hist.totalSessions, 2);
  assert.equal(hist.entries[1].date, '2026-12-02');
  assert.equal(hist.entries[1].isMultiWeight, true);
  assert.equal(hist.entries[1].sets, 3);
  assert.equal(hist.entries[1].oneRM, 96);
  assert.equal(hist.entries[1].volume, 1640);
  assert.equal(hist.entries[1].isOneRMPR, true);
  assert.equal(hist.entries[1].isVolumePR, false);
  assert.deepEqual(hist.entries[1].recordIds, ['d2_1', 'd2_2', 'd2_3']);
  assert.equal(hist.entries[1].setDetails.length, 3);
  assert.equal(hist.entries[1].memo, 'アップ / メイン');

  // evaluateSessionPR compares new combined session against prior days
  const prCheck = evaluateSessionPR(
    [historyWorkouts[0]],
    [
      { date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 60, reps: 10, sets: 2 },
      { date: '2026-12-02', bodyPart: 'chest', exerciseName: 'ベンチプレス', weight: 70, reps: 10, sets: 1 },
    ]
  );
  // Combined volume = 1200 + 700 = 1900 > 1800, 1RM = 93.3 > 80.0
  assert.equal(prCheck.hasHistory, true);
  assert.equal(prCheck.isOneRMPR, true);
  assert.equal(prCheck.isVolumePR, true);
  assert.equal(prCheck.volume, 1900);
  assert.equal(prCheck.volumeDelta, 100);
});

test('buildInitialRealtimeSets pre-fills previous session values and expands/inherits consistently', () => {
  const emptyRows = buildInitialRealtimeSets(null, 3);
  assert.equal(emptyRows.length, 3);
  assert.deepEqual(emptyRows[0], { weight: '', reps: '', completed: false });

  // Prev session has 4 sets with varying weights/reps
  const prev4 = {
    date: '2026-12-01',
    sets: [
      { weight: 60, reps: 10 },
      { weight: 65, reps: 10 },
      { weight: 65, reps: 8 },
      { weight: 70, reps: 12 },
    ],
  };
  const prefilled4 = buildInitialRealtimeSets(prev4, 3);
  assert.equal(prefilled4.length, 4);
  assert.deepEqual(prefilled4[1], { weight: '65', reps: '10', completed: false });
  assert.deepEqual(prefilled4[3], { weight: '70', reps: '12', completed: false });

  // Prev session has 2 sets -> defaultCount 3 inherits set 2 into set 3
  const prev2 = {
    date: '2026-12-01',
    sets: [
      { weight: 50, reps: 12 },
      { weight: 55, reps: 10 },
    ],
  };
  const prefilled2 = buildInitialRealtimeSets(prev2, 3);
  assert.equal(prefilled2.length, 3);
  assert.deepEqual(prefilled2[2], { weight: '55', reps: '10', completed: false });
});

test('getNextSetInitialValues matches same-index prev set or falls back to preceding current row', () => {
  const prevSession = {
    date: '2026-12-01',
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

  // Appending 4th set -> matches 4th set of prevSession (70kg / 12reps)
  assert.deepEqual(getNextSetInitialValues(current3, prevSession), {
    weight: '70',
    reps: '12',
    completed: false,
  });

  // Appending 5th set -> no 5th set in prevSession, falls back to 4th current row
  const current4 = [...current3, { weight: '70', reps: '12', completed: false }];
  assert.deepEqual(getNextSetInitialValues(current4, prevSession), {
    weight: '70',
    reps: '12',
    completed: false,
  });

  // No prevSession and empty current -> returns blank
  assert.deepEqual(getNextSetInitialValues([{ weight: '', reps: '', completed: false }], null), {
    weight: '',
    reps: '',
    completed: false,
  });
});

test('computeWeightSliderBounds preserves exact current weight including non-2.5 multiples', () => {
  const exact65 = computeWeightSliderBounds('65');
  assert.equal(exact65.value, 65);
  assert.equal(exact65.step, 2.5);

  const nonMultiple62 = computeWeightSliderBounds('62');
  assert.equal(nonMultiple62.value, 62);
  assert.equal(nonMultiple62.step, 0.5);

  const half61_5 = computeWeightSliderBounds('61.5');
  assert.equal(half61_5.value, 61.5);
  assert.equal(half61_5.step, 0.5);
});

test('computeGrowthYAxisScale adds sensible headroom and prevents narrow-diff exaggeration', () => {
  const narrowScale = computeGrowthYAxisScale([80, 81], true);
  assert.ok(narrowScale.max - narrowScale.min >= 20, 'Should expand narrow 1kg diff to >= 20kg span');
  assert.ok(narrowScale.min <= 80 && narrowScale.max >= 81);
  assert.ok(narrowScale.max >= 85, 'Should keep headroom above max');

  const wideScale = computeGrowthYAxisScale([60, 100], true);
  assert.ok(wideScale.min <= 60 && wideScale.max >= 100);
  assert.ok(wideScale.ticks.length >= 3);

  const singleScale = computeGrowthYAxisScale([80], true);
  assert.ok(singleScale.min < 80 && singleScale.max > 80);

  const bodyweightScale = computeGrowthYAxisScale([0, 0], false);
  assert.equal(bodyweightScale.min, 0);
  assert.ok(bodyweightScale.max >= 300);
});

test('buildGrowthXAxisLabels distinguishes duplicate dates cleanly and keeps unique dates short', () => {
  const uniqueLabels = buildGrowthXAxisLabels([
    { date: '2026-11-28' },
    { date: '2026-12-01' },
    { date: '2026-12-02' },
  ]);
  assert.deepEqual(uniqueLabels, ['11/28', '12/1', '12/2']);

  const duplicateLabels = buildGrowthXAxisLabels([
    { date: '2026-12-01' },
    { date: '2026-12-02' },
    { date: '2026-12-02' },
  ]);
  assert.deepEqual(duplicateLabels, ['12/1', '12/2 (1)', '12/2 (2)']);
});
