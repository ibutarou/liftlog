'use client';

import { useMemo, useRef, useState } from 'react';
import { useModalBehavior } from '@/hooks/useModalBehavior';
import { allBalanceAdvice } from '@/lib/balanceAdvice';
import { balanceDetails } from '@/lib/balanceDetails';
import { formatWeekly, formatNumber } from '@/lib/chartHelpers';
import { BODY_PART_MAP, PERIOD_OPTIONS } from '@/lib/constants';
import type { BodyPartId, BodyPartStatsResult, PeriodValue, Workout } from '@/types/workout';

export type DetailTarget = 'overview' | BodyPartId | null;
interface Props {
  target: DetailTarget;
  onClose: () => void;
  stats: BodyPartStatsResult;
  workouts: readonly Workout[];
  today: string;
  period: PeriodValue;
  onPeriod: (period: PeriodValue) => void;
}

const tabs = ['全体分析', '部位別', '動作分析'] as const;

export function BalanceDetailModal(props: Props) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const initialFocusRef = useRef<HTMLButtonElement>(null);
  const isOpen = props.target !== null;
  useModalBehavior({ isOpen, overlayRef, dialogRef, scrollContainerRef, initialFocusRef, onEscape: props.onClose });
  if (!isOpen) return null;
  return (
    <div className="modal-overlay analysis-overlay" ref={overlayRef} role="dialog" aria-modal="true" aria-label="部位バランスの詳細分析">
      <div className="modal-backdrop" onClick={props.onClose} />
      <div className="modal-dialog analysis-dialog" ref={dialogRef}>
        <div className="analysis-line">
          <h2 className="modal-title">詳細分析</h2>
          <button ref={initialFocusRef} className="modal-close-btn" aria-label="閉じる" onClick={props.onClose}>×</button>
        </div>
        <div className="period-pills analysis-period-pills" role="group" aria-label="詳細の集計期間">
          {PERIOD_OPTIONS.map(({ value, label, shortLabel }) => (
            <button
              type="button"
              className={`period-pill-btn${value === props.period ? ' is-active' : ''}`}
              key={value}
              aria-label={label}
              aria-pressed={value === props.period}
              onClick={() => {
                props.onPeriod(value);
                scrollContainerRef.current?.scrollTo(0, 0);
              }}
            >
              {shortLabel}
            </button>
          ))}
        </div>
        <Analysis {...props} scrollRef={scrollContainerRef} />
      </div>
    </div>
  );
}

function Analysis({ stats, workouts, today, period, target, scrollRef }: Props & { scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const [tab, setTab] = useState(target === 'overview' ? 0 : 1);
  const [part, setPart] = useState<BodyPartId>(target && target !== 'overview' ? target : 'chest');
  const details = useMemo(() => balanceDetails(workouts, period, today), [workouts, period, today]);
  const { previous, groups } = details;
  const advice = allBalanceAdvice(stats);
  const ready = stats.historyDays >= 7 && stats.trainingDays >= 3;
  const p = stats.parts.find(item => item.id === part)!;
  const prior = previous?.parts.find(item => item.id === part);
  const sources = details.contributions(part);
  const selectedAdvice = advice.find(item => item.parts?.includes(part));
  const total = stats.pushSets + stats.pullSets;
  const pushPercent = total ? Math.round(stats.pushSets / total * 100) : 0;
  const medianValues = stats.parts.map(item => item.weeklyAdjustedSets).sort((a,b) => a-b);
  const median = (medianValues[2] + medianValues[3]) / 2;
  const focusParts = [...new Set(advice.flatMap(item => item.parts ?? []))];
  const suggestions = focusParts.slice(0,3).map(id => details.candidates(id)[0]);
  const checks = [
    ['記録の充足状況', null, `記録開始から${stats.historyDays}日、期間内に${stats.trainingDays}日実施。7日以上の履歴と3日以上の実施で判定します。`],
    ['実施間隔', 'overdue', '補助を含む最終記録から14日以上空いた部位を確認します。'],
    ['部位の関与', 'missing', '期間内の換算が0の部位が対象です。14日以上空いた部位は実施間隔にまとめます。'],
    ['直接と補助', 'indirect', '直接0セットで補助分がある部位を確認します。'],
    ['週平均の傾向', 'lower', `6部位の中央値は週${formatWeekly(median)}セットです。直接記録があり中央値の半分未満の部位を確認します。`],
    ['押す・引く動作', 'movement', `押す${stats.pushSets}・引く${stats.pullSets}セット。合計10セット以上で片方がもう一方の2倍以上の場合に表示します。`],
  ] as const;
  const insufficient = period !== 'all' && !previous && <p>前の{period}日間を比較するための履歴が不足しています。</p>;
  function changeTab(index: number) {
    setTab(index);
    scrollRef.current?.scrollTo(0,0);
  }
  function sourceRow(row: typeof sources[number]) {
    return <div className="analysis-line" key={row.part + row.name}>
      <span>{row.name}<small>{row.part === part ? '直接' : '補助'} · 期間内 {row.sets}セット × {row.adjusted / row.sets}</small></span>
      <b>{formatWeekly(row.adjusted * 7 / stats.averagingDays)} set/週</b>
    </div>;
  }
  return <>
    <div className="analysis-tabs" role="group" aria-label="分析の種類">
      {tabs.map((name,i) => <button key={name} aria-pressed={tab === i} onClick={() => changeTab(i)}>{name}</button>)}
    </div>
    <div className="analysis-scroll" ref={scrollRef}>
      <div className="analysis-content" key={period + '-' + tab}>
        {tab === 0 && <>
          <div className="analysis-hero">
            <strong>{stats.totalSets} セット</strong>　{stats.trainingDays}日実施 · {stats.parts.filter(x => x.adjustedSets > 0).length}/6部位
            {previous && <small>前の{period}日間は{previous.totalSets}セット（今回との差 {stats.totalSets - previous.totalSets > 0 ? '+' : ''}{stats.totalSets - previous.totalSets}）、{previous.trainingDays}日実施</small>}
            {insufficient}
          </div>
          <h3>今回のアドバイス</h3>
          {advice.map(item => <article key={item.title} className="advice-card is-info">
            <b>{item.title}</b><p>{item.message}</p>
            {item.parts?.map(id => <button className="analysis-link" key={id} onClick={() => { setPart(id); changeTab(1); }}>{BODY_PART_MAP[id].label}の詳細 ›</button>)}
            {item.category === 'movement' && <button className="analysis-link" onClick={() => changeTab(2)}>動作の内訳 ›</button>}
          </article>)}
          <h3>分析項目と判定根拠</h3>
          {checks.map(([label,key,reason]) => {
            const match = advice.find(item => item.category === key);
            const excluded = (key === 'movement' || key === 'lower') && period === 'all';
            const status = !ready ? '記録不足' : excluded ? '全期間は対象外' : match ? '詳細あり' :
              key === 'movement' && total < 10 ? '10セット未満' : key ? '該当なし' : '分析可能';
            return <details key={label}><summary>{label}<span>{status}</span></summary>
              <p>{reason}</p>{match && <p>{match.message}</p>}
            </details>;
          })}
          {suggestions.length > 0 && <section><h3>次回の種目候補</h3>{suggestions.join(' ・ ')}</section>}
        </>}
        {tab === 1 && <>
          <div className="analysis-parts" role="group" aria-label="部位を選択">
            {stats.parts.map(item => <button key={item.id} aria-pressed={item.id === part}
              onClick={() => setPart(item.id)}><span className="part-dot" style={{background:item.color}} />{item.label}</button>)}
          </div>
          <div className="analysis-hero">
            {p.label}　<strong>{formatWeekly(p.weeklyAdjustedSets)} set/週</strong>
            {p.adjustedSets > 0 && <div className="analysis-bar"><i style={{width:p.sets / p.adjustedSets * 100 + '%'}} /></div>}
            直接 {formatWeekly(p.weeklyDirectSets)} ＋ 補助 {formatWeekly(p.weeklyIndirectSets)} set/週
            {prior && <small>前の{period}日間からの変化　{formatWeekly(prior.weeklyAdjustedSets)} → {formatWeekly(p.weeklyAdjustedSets)} set/週</small>}
            {insufficient}
          </div>
          <div>直接 {p.trainingDays}日 · 最終 {p.lastDirectDate ?? '記録なし'}<br />
            補助を含む {p.involvedDays}日 · 最終 {p.lastInvolvedDate ?? '記録なし'}</div>
          <section key={part}><h3>種目ごとの換算</h3>
            {!sources.length && <p>選択期間の記録はありません。</p>}
            {sources.slice(0,5).map(sourceRow)}
            {sources.length > 5 && <details><summary>残り{sources.length - 5}種目を見る</summary>{sources.slice(5).map(sourceRow)}</details>}
          </section>
          <div className="advice-card is-info">{selectedAdvice?.message ?? (!ready ? advice[0].message : `期間内の直接${p.sets}セットに補助${formatNumber(p.indirectSets)}セット分を加え、${stats.averagingDays}日で週平均を算出しました。`)}</div>
          <section><h3>{p.label}を直接鍛えたいときの候補</h3>{details.candidates(part).join(' ・ ')}</section>
        </>}
        {tab === 2 && <>
          <div className="analysis-hero">
            <b>上半身の押す・引く動作</b>
            {total ? <>
              <div className="analysis-bar"><i style={{width:pushPercent+'%'}} /></div>
              <div className="analysis-line"><span>押す {stats.pushSets}（{pushPercent}%）</span><span>引く {stats.pullSets}（{100-pushPercent}%）</span></div>
            </> : <p>分類できる押す・引く動作の記録はありません。</p>}
            <small>対象種目の実施セット数を集計。補助分は含みません。</small>
          </div>
          {['上半身','下半身・ヒップヒンジ','その他'].map((label,i) => (
            <section key={label}><h3>{label}</h3>
              {groups.slice([0,4,6][i],[4,6,9][i]).map(group => (
                <details key={group.key}><summary>{group.label}<span>{group.sets}セット</span></summary>
                  {!group.items.length && <p>この期間の記録はありません。</p>}
                  {group.items.map(row => <div className="analysis-line" key={row.part+row.name}>{row.name}<b>{row.sets}セット</b></div>)}
                </details>
              ))}
            </section>
          ))}
        </>}
      </div>
    </div>
  </>;
}
