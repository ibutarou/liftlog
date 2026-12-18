import { formatWeekly } from '@/lib/chartHelpers';
import type { BalanceAdviceItem, BodyPartStatItem, BodyPartStatsResult } from '@/types/workout';

function weeklyValues(parts: BodyPartStatItem[]) {
  return parts.map((p) => `${p.label} ${formatWeekly(p.weeklyAdjustedSets)}セット`).join('、');
}

export function generateBalanceAdvice(stats: BodyPartStatsResult | null | undefined) {
  return allBalanceAdvice(stats).slice(0, 3);
}

export function allBalanceAdvice(stats: BodyPartStatsResult | null | undefined): BalanceAdviceItem[] {
  if (!stats?.totalSets) {
    return [{
      level: 'info',
      title: 'この期間の記録はありません',
      message: '期間を切り替えるか、「記録」タブからトレーニングを登録してください。',
    }];
  }
  const { parts, trainingDays, historyDays, pushSets, pullSets, period } = stats;
  if (historyDays < 7 || trainingDays < 3) {
    return [{
      level: 'info',
      title: '記録を蓄積しています',
      message: `選択期間の実施は${trainingDays}日です。記録開始から7日以上、期間内に3日以上の記録があると部位ごとの傾向を表示します。`,
    }];
  }

  const advice: BalanceAdviceItem[] = [];
  // Each part appears in at most one suggestion, in order of priority.
  const overdue = parts.filter((p) => p.daysSinceInvolved !== null && p.daysSinceInvolved >= 14);
  const recent = parts.filter((p) => !overdue.includes(p));
  if (overdue.length) {
    const gaps = overdue.map((p) => `${p.label}は${p.daysSinceInvolved}日前`).join('、');
    advice.push({
      category: 'overdue', parts: overdue.map((p) => p.id),
      level: 'info',
      title: '前回から2週間以上空いた部位があります',
      message: `補助を含む最終記録は${gaps}です。全身を鍛えたい場合は次回の候補にできます。`,
    });
  }

  const missing = recent.filter((p) => p.adjustedSets === 0);
  if (missing.length) {
    advice.push({
      category: 'missing', parts: missing.map((p) => p.id),
      level: 'info',
      title: `${missing.map((p) => p.label).join('・')}の記録がありません`,
      message: '選択期間中に、直接の記録も補助部位としての集計もありません。全身を鍛えたい場合は種目選びの参考にしてください。',
    });
  }
  const indirect = recent.filter((p) => p.sets === 0 && p.indirectSets > 0);
  if (indirect.length) {
    advice.push({
      category: 'indirect', parts: indirect.map((p) => p.id),
      level: 'info',
      title: '他の種目で補助的に使われた部位',
      message: `直接の記録はありませんが、補助分は週平均で${weeklyValues(indirect)}相当です。`,
    });
  }

  if (typeof period === 'number') {
    const sorted = parts.map((p) => p.weeklyAdjustedSets).sort((a, b) => a - b);
    const median = (sorted[2] + sorted[3]) / 2;
    const lower = recent.filter((p) => p.sets > 0 && p.weeklyAdjustedSets < median / 2);
    if (lower.length) {
      advice.push({
        category: 'lower', parts: lower.map((p) => p.id),
        level: 'info',
        title: '週平均が少なめの部位',
        message: `${weeklyValues(lower)}。6部位の中央値（週${median.toFixed(1)}セット）の半分未満です。増やしたい部位なら次回の候補にできます。`,
      });
    }

    if (pushSets + pullSets >= 10 && Math.max(pushSets, pullSets) >= 2 * Math.min(pushSets, pullSets)) {
      const morePush = pushSets > pullSets;
      advice.push({
        category: 'movement',
        level: 'info',
        title: `${morePush ? '押す' : '引く'}種目が多めです`,
        message: `分類できた上半身の種目では、押す動作が${pushSets}セット、引く動作が${pullSets}セットでした。次回は${morePush ? 'ロウやラットプルダウン' : 'ベンチプレスやショルダープレス'}も候補になります。`,
      });
    }
  }

  if (!advice.length) {
    advice.push({
      level: 'success',
      title: '全6部位に記録があります',
      message: `選択期間の実施は${trainingDays}日です。部位別の内訳で週平均や最終実施日を確認できます。`,
    });
  }
  return advice;
}
