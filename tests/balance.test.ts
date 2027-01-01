import { isStrengthWorkout } from '@/lib/cardio';

import { describe, expect, it } from 'vitest';
import {
  buildBalanceChart,
  buildBreakdownDisplay,
  METRIC_UNIT_LABELS,
} from '@/components/balance/balanceChart';
import { calculateBodyPartStats, generateBalanceAdvice, normalizeForSearch } from '@/lib/calculations';
import { BODY_PARTS } from '@/lib/constants';
import { EXERCISE_PROFILES } from '@/lib/exerciseProfiles';
import { parseWorkoutsJson } from '@/lib/storage';
import type { BodyPartId, PeriodValue, Workout } from '@/types/workout';

const today = '2026-11-30';

function record(bodyPart: BodyPartId, exerciseName: string, sets: number, date = today, weight = 10): Workout {
  return { id: exerciseName + date, date, bodyPart, exerciseName, sets, weight, reps: 10, createdAt: 1, memo: '' };
}

function statsFor(workouts: Workout[], period: PeriodValue = 7) {
  return calculateBodyPartStats(workouts, period, today);
}

describe('部位の換算と週間集計', () => {
  it('標準種目を網羅し、正規化した別名と補助部位に重複がない', () => {
    const names = new Set<string>();
    for (const bp of BODY_PARTS) {
      expect(EXERCISE_PROFILES.filter((p) => p.primaryPart === bp.id).map((p) => p.name).sort())
        .toEqual([...bp.presets].sort());
    }
    for (const profile of EXERCISE_PROFILES) {
      expect(new Set([profile.primaryPart, ...profile.secondaryParts]).size).toBe(profile.secondaryParts.length + 1);
      for (const name of [profile.name, ...profile.aliases]) {
        const key = normalizeForSearch(name);
        expect(names.has(key)).toBe(false);
        names.add(key);
      }
    }
  });

  it('既存のJSONから直接39セットを再集計し、間接分を総重量や実施数に加算しない', () => {
    const records = [
      record('chest', 'ベンチプレス', 10), record('back', '懸垂', 8, today, 0),
      record('legs', 'スクワット', 10), record('shoulders', 'ショルダープレス', 4),
      record('arms', 'ダンベルカール', 3), record('core', 'アブローラー', 4, today, 0),
    ];
    const parsed = parseWorkoutsJson(JSON.stringify(records));
    if (!parsed.ok) throw Error(parsed.error);
    const stats = statsFor(parsed.workouts.filter(isStrengthWorkout));
    expect(stats).toMatchObject({ totalSets: 39, totalVolume: 2700, bodyweightSets: 12, trainingDays: 1, averagingDays: 7 });
    expect(stats.parts.map((p) => p.weeklyAdjustedSets)).toEqual([10, 8, 10, 9, 14, 4]);
    expect(stats.parts[4]).toMatchObject({ weeklyDirectSets: 3, weeklyIndirectSets: 11, involvedDays: 1, trainingDays: 1 });
    expect(buildBalanceChart(stats.parts, 'weeklyAdjusted').max).toBe(15);
  });

  it('別名と表記ゆれは完全一致のみ、部位の不一致や独自種目は直接のみ', () => {
    const stats = statsFor([
      record('chest', ' Ｂｅｎｃｈ  PRESS ', 2), record('back', 'ちんにんぐ', 4),
      record('arms', 'ベンチプレス', 2), record('chest', '変形ベンチプレス', 3),
      record('chest', '変形ベンチプレス', 1),
    ]);
    expect(stats).toMatchObject({ pushSets: 2, pullSets: 4, unclassifiedExercises: 2 });
    expect(stats.parts.map((p) => p.adjustedSets)).toEqual([6, 4, 0, 1, 5, 0]);
  });

  it('デッドリフト、レイズは上半身のプッシュ・プルに含めない', () => {
    const stats = statsFor([record('back', 'デッドリフト', 4), record('shoulders', 'サイドレイズ', 4)]);
    expect(stats).toMatchObject({ pushSets: 0, pullSets: 0 });
    expect(stats.parts.map((p) => p.adjustedSets)).toEqual([0, 4, 2, 4, 0, 0]);
  });

  it('初日、休養日、期間境界、未来日、期間外の最終記録を区別する', () => {
    const workouts = [
      record('arms', 'カール', 1, '2026-10-31'), record('chest', 'ベンチプレス', 10, '2026-11-01'),
      record('chest', 'ベンチプレス', 20, '2026-11-17'), record('arms', 'カール', 50, '2026-12-01'),
    ];
    expect(statsFor(workouts, 14).parts[0].weeklyAdjustedSets).toBe(10);
    expect(statsFor(workouts, 30).parts[0].weeklyAdjustedSets).toBe(7);
    expect(statsFor(workouts, 'all')).toMatchObject({ totalSets: 31, averagingDays: 31 });
    expect(statsFor(workouts.slice(2), 30).averagingDays).toBe(14);
    expect(statsFor(workouts).parts[4]).toMatchObject({
      lastDirectDate: '2026-10-31', lastInvolvedDate: '2026-11-17', daysSinceDirect: 30, daysSinceInvolved: 13,
      adjustedSets: 0, involvedDays: 0,
    });
    expect(statsFor([record('chest', 'ベンチプレス', 3)], 30).parts[0].weeklyAdjustedSets).toBe(3);
  });

  it('自重のみでも換算を表示し、直接記録のない腕もグラフに反映する', () => {
    const { parts } = statsFor([record('back', '懸垂', 4, today, 0)]);
    expect(buildBalanceChart(parts, 'volume').empty).toBe(true);
    expect(buildBalanceChart(parts, 'sets').points[4].value).toBe(0);
    const chart = buildBalanceChart(parts, 'weeklyAdjusted');
    expect(chart.max).toBe(10);
    expect(chart.points[4].value).toBe(2);
  });
});

describe('バランスアドバイス', () => {
  const baseline = BODY_PARTS.map((bp, i) => record(bp.id, '独自種目', 4, ['2026-11-24', '2026-11-28', today][i % 3]));
  const advice = (records: Workout[], period: PeriodValue = 7) => generateBalanceAdvice(statsFor(records, period));

  it('空・記録直後・実施日数不足は案内のみ、同数の部位に偏りを指摘しない', () => {
    expect(advice([])[0].title).toContain('記録はありません');
    expect(advice(baseline.map((w) => ({ ...w, date: today })))[0].title).toContain('蓄積');
    expect(advice(baseline.slice(0, 2))[0].title).toContain('蓄積');
    expect(advice(baseline).map((item) => item.level)).toEqual(['success']);
    expect(advice(baseline.map((w) => ({ ...w, date: w.date === '2026-11-24' ? '2026-11-25' : w.date })))[0].title).toContain('蓄積');
  });

  it('長期休止・記録なし・補助のみを区別し、優先順に最大3件表示する', () => {
    const results = advice([
      record('legs', 'スクワット', 2, '2026-11-16'), record('chest', 'ベンチプレス', 10, '2026-11-24'),
      record('chest', 'ベンチプレス', 4, '2026-11-28'), record('chest', 'ベンチプレス', 2),
    ]);
    expect(results).toHaveLength(3);
    expect(results[0].message).toContain('脚は14日前');
    expect(results[1].title).toBe('背中・体幹/腹筋の記録がありません');
    expect(results[2].message).toContain('肩 8.0セット、腕 8.0セット');
  });

  it('中央値の半分未満をまとめ、全期間で相対的な過不足を提案しない', () => {
    const records = baseline.map((w) => ({ ...w, sets: ['legs', 'arms'].includes(w.bodyPart) ? 1 : 4 }));
    expect(advice(records)[0].message).toContain('脚 1.0セット、腕 1.0セット');
    expect(advice(records, 'all')[0].level).toBe('success');
  });

  it('合計10セットから片側0や2倍差を扱い、未分類種目を除く', () => {
    const push = (sets: number) => record('chest', 'ベンチプレス', sets);
    const pull = (sets: number) => record('back', 'ラットプルダウン', sets);
    expect(advice([...baseline, push(9)])[0].level).toBe('success');
    expect(advice([...baseline, push(10)])[0].message).toContain('引く動作が0セット');
    expect(advice([...baseline, push(4), pull(8)])[0].title).toContain('引く種目');
    expect(advice([...baseline, push(5), pull(8)])[0].level).toBe('success');
  });
});

import { balanceDetails } from '@/lib/balanceDetails';
import { allBalanceAdvice } from '@/lib/balanceAdvice';
import sample from './fixtures/virtual-workouts-3months.json';

describe('詳細分析', () => {
  it('前期間と補助種目を仮想データで照合する', () => {
    const parsed = parseWorkoutsJson(JSON.stringify(sample));
    if (!parsed.ok) throw Error(parsed.error);
    const details = balanceDetails(parsed.workouts.filter(isStrengthWorkout), 14, '2026-12-18');
    expect(details.previous?.totalSets).toBe(88);
    expect(details.previous?.parts[2].weeklyAdjustedSets).toBe(9);
    expect(details.contributions('arms').reduce((n,r) => n + r.adjusted, 0)).toBe(23);
    expect(details.groups.reduce((n,g) => n + g.sets, 0)).toBe(56);
    expect(details.candidates('legs')).toContain('スクワット');
  });

  it('詳細には4件目以降も表示し、不完全な期間との比較を避ける', () => {
    const workouts = [record('legs','スクワット',2,'2026-11-16'),record('chest','ベンチプレス',10,'2026-11-24'),
      record('chest','ベンチプレス',4,'2026-11-28'),record('chest','ベンチプレス',2)];
    expect(allBalanceAdvice(statsFor(workouts))).toHaveLength(4);
    expect(generateBalanceAdvice(statsFor(workouts))).toHaveLength(3);
    expect(balanceDetails(workouts,14,today).previous).toBeNull();
    expect(balanceDetails(workouts,'all',today).previous).toBeNull();
  });

  it('部位別内訳の表示値と単位が選択指標に連動し、補助のみ・自重のみを区別する (#10)', () => {
    const benchStats = statsFor([record('chest', 'ベンチプレス', 6, today, 60)], 14);
    const chest = benchStats.parts.find((p) => p.id === 'chest')!;
    const arms = benchStats.parts.find((p) => p.id === 'arms')!;
    const legs = benchStats.parts.find((p) => p.id === 'legs')!;

    expect(METRIC_UNIT_LABELS.weeklyAdjusted).toContain('set/週');
    expect(METRIC_UNIT_LABELS.sets).toContain('直接セット');
    expect(METRIC_UNIT_LABELS.volume).toContain('ボリューム');

    // Indirect-only arms: weeklyAdjusted shows 3.0 set/週, sets shows 0 set (0%) + 補助のみ, volume shows 0% (0 kg)
    expect(buildBreakdownDisplay(arms, 'weeklyAdjusted', benchStats)).toEqual({
      primary: '3.0 set/週',
      secondary: '直接 0.0 ＋ 補助 3.0',
      isDimmed: false,
    });
    expect(buildBreakdownDisplay(arms, 'sets', benchStats)).toEqual({
      primary: '0 set（0%）',
      secondary: '補助のみ（補助 3 set）',
      isDimmed: false,
    });
    expect(buildBreakdownDisplay(arms, 'volume', benchStats)).toEqual({
      primary: '0%（0 kg）',
      secondary: '補助のみ（補助 3 set）',
      isDimmed: false,
    });

    // Direct chest matches buildBalanceChart values
    const setsChart = buildBalanceChart(benchStats.parts, 'sets');
    const volChart = buildBalanceChart(benchStats.parts, 'volume');
    expect(buildBreakdownDisplay(chest, 'sets', benchStats).primary).toBe(
      setsChart.points.find((pt) => pt.part.id === 'chest')?.detail
    );
    expect(buildBreakdownDisplay(chest, 'volume', benchStats).primary).toBe(
      volChart.points.find((pt) => pt.part.id === 'chest')?.detail
    );

    // Uninvolved legs stay dimmed across all metrics
    expect(buildBreakdownDisplay(legs, 'weeklyAdjusted', benchStats).isDimmed).toBe(true);
    expect(buildBreakdownDisplay(legs, 'sets', benchStats).isDimmed).toBe(true);
    expect(buildBreakdownDisplay(legs, 'volume', benchStats).isDimmed).toBe(true);

    // Bodyweight-only period shows — with reason on volume metric while keeping sets intact
    const bwStats = statsFor([record('back', '懸垂（チンニング）', 3, today, 0)], 14);
    const back = bwStats.parts.find((p) => p.id === 'back')!;
    expect(buildBreakdownDisplay(back, 'volume', bwStats)).toEqual({
      primary: '—',
      secondary: '自重のみ（直接 3 set・総重量0kg）',
      isDimmed: false,
    });
    expect(buildBreakdownDisplay(back, 'sets', bwStats).primary).toBe('3 set（100%）');
  });
});
