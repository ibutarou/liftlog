'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useModalBehavior } from '@/hooks/useModalBehavior';
import { computeTutorialPopoverPosition } from '@/lib/calculations';
import type { TabId } from '@/types/workout';

interface TutorialStepDef {
  tab: TabId;
  selector: string;
  title: string;
  body: string;
  isFinal?: boolean;
}

const TUTORIAL_STEPS: readonly TutorialStepDef[] = [
  {
    tab: 'record',
    selector: '.form-card',
    title: 'マチョめもへようこそ！',
    body: '日々の筋トレを1セットずつ素早く記録し、インターバルタイマーや成長・部位バランスを見える化できます。まずはサンプルデータを使って主な機能をご案内します。',
  },
  {
    tab: 'record',
    selector: '#presetShortcutsArea',
    title: 'よく使う種目は自由に編集OK',
    body: '「編集」ボタンから、よく使う種目の追加・削除を部位ごとにカスタマイズできます。種目が増えすぎず、いつものメニューを1タップで素早く選べます。',
  },
  {
    tab: 'record',
    selector: '#realtimeSetsWrap',
    title: '前回引き継ぎ & 1セットずつ記録',
    body: '前回の重量・回数を別々にコピーでき、2セット目以降は前のセットを引き継ぎながらチェック1つでインターバルタイマーを開始できます。',
  },
  {
    tab: 'growth',
    selector: '#view-growth .chart-panel',
    title: '種目ごとの成長と自己ベストを可視化',
    body: '推定1RMと総ボリュームの推移をグラフで確認できます。自己ベスト（PR）を更新した日には ★ マークが表示されます。',
  },
  {
    tab: 'balance',
    selector: '#balanceChartContainer',
    title: '部位ごとの週平均を確認',
    body: '主に鍛えた部位を1セット、補助で使った部位を0.5セットとして週平均を表示します。グラフで傾向を比べ、部位別内訳で実施日や補助分を確認できます。',
  },
  {
    tab: 'history',
    selector: '.history-calendar-card',
    title: 'カレンダーで実施日を一目で確認',
    body: 'カレンダー上でトレーニングした日と部位カラーを確認でき、日付タップで記録を絞り込めます。準備ができたら始めましょう！',
    isFinal: true,
  },
];

interface TutorialOverlayProps {
  isOpen: boolean;
  showSampleClearNote?: boolean;
  onPrepareStep: (stepIndex: number, tab: TabId) => void;
  onComplete: () => void;
}

export function TutorialOverlay({
  isOpen,
  showSampleClearNote = true,
  onPrepareStep,
  onComplete,
}: TutorialOverlayProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [isPositioned, setIsPositioned] = useState(false);
  const [transitionsReady, setTransitionsReady] = useState(false);
  const [spotlightStyle, setSpotlightStyle] = useState<{ top: number; left: number; width: number; height: number }>({
    top: 0,
    left: 0,
    width: 0,
    height: 0,
  });
  const [cardStyle, setCardStyle] = useState<{ top: number; left: number }>({ top: 80, left: 12 });

  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const onPrepareStepRef = useRef(onPrepareStep);
  const onCompleteRef = useRef(onComplete);
  onPrepareStepRef.current = onPrepareStep;
  onCompleteRef.current = onComplete;

  useModalBehavior({
    isOpen,
    dialogRef: cardRef,
    initialFocusRef: nextBtnRef,
    blockScroll: true,
    restoreFocus: true,
  });

  const getSafeViewportInsets = useCallback(() => {
    const headerEl = document.querySelector('.app-header');
    const mobileNavEl = document.querySelector('.mobile-bottom-nav');
    const headerBottom = headerEl ? Math.max(0, Math.ceil(headerEl.getBoundingClientRect().bottom)) : 0;
    const mobileNavRect = mobileNavEl ? mobileNavEl.getBoundingClientRect() : null;
    const mobileNavHeight = mobileNavRect && mobileNavRect.height > 0 ? Math.ceil(mobileNavRect.height) : 0;
    return { headerBottom, mobileNavHeight };
  }, []);

  const positionOverlay = useCallback(
    (idx: number) => {
      const step = TUTORIAL_STEPS[idx];
      if (!step) return;
      const targetEl = document.querySelector(step.selector);
      if (!targetEl) return;

      const { headerBottom, mobileNavHeight } = getSafeViewportInsets();
      const targetRect = targetEl.getBoundingClientRect();
      const cardRect = cardRef.current?.getBoundingClientRect();
      const pos = computeTutorialPopoverPosition({
        targetRect,
        cardWidth: cardRect?.width || 340,
        cardHeight: cardRect?.height || 220,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        safeTop: headerBottom + 8,
        safeBottom: mobileNavHeight + 8,
      });

      setSpotlightStyle(pos.spotlight);
      // Keep the next action under the same thumb across all mobile steps.
      const mobile = window.matchMedia('(max-width: 768px)').matches;
      const top = mobile && cardRect
        ? Math.max(8, window.innerHeight - mobileNavHeight - cardRect.height - 12)
        : pos.top;
      setCardStyle({ top, left: pos.left });
      setIsPositioned(true);
    },
    [getSafeViewportInsets]
  );

  const scrollTargetIntoSafeArea = useCallback(
    (targetEl: Element) => {
      const { headerBottom } = getSafeViewportInsets();
      const rect = targetEl.getBoundingClientRect();
      const topPadding = 14;
      const targetScrollY = window.scrollY + rect.top - headerBottom - topPadding;

      window.scrollTo({ top: Math.max(0, Math.round(targetScrollY)), behavior: 'instant' as ScrollBehavior });
    },
    [getSafeViewportInsets]
  );

  // Switch the underlying tab before measuring the next spotlight.
  useLayoutEffect(() => {
    if (!isOpen) {
      setStepIndex(0);
      setIsPositioned(false);
      setTransitionsReady(false);
      return;
    }
    const step = TUTORIAL_STEPS[stepIndex];
    if (!step) return;
    onPrepareStepRef.current(stepIndex, step.tab);

    let frame1 = 0;
    let frame2 = 0;
    let frame3 = 0;
    let cancelled = false;

    frame1 = requestAnimationFrame(() => {
      if (cancelled) return;
      frame2 = requestAnimationFrame(() => {
        if (cancelled) return;
        const targetEl = document.querySelector(step.selector);
        if (targetEl?.getClientRects().length) {
          scrollTargetIntoSafeArea(targetEl);
        }
        positionOverlay(stepIndex);
        frame3 = requestAnimationFrame(() => {
          if (!cancelled) {
            positionOverlay(stepIndex);
          }
        });
      });
    });

    return () => {
      cancelled = true;
      if (frame1) cancelAnimationFrame(frame1);
      if (frame2) cancelAnimationFrame(frame2);
      if (frame3) cancelAnimationFrame(frame3);
    };
  }, [isOpen, positionOverlay, scrollTargetIntoSafeArea, stepIndex]);

  useEffect(() => {
    if (!isOpen || !isPositioned) return;
    const id = requestAnimationFrame(() => {
      setTransitionsReady(true);
    });
    return () => {
      cancelAnimationFrame(id);
    };
  }, [isOpen, isPositioned]);

  useEffect(() => {
    if (!isOpen) return;

    const schedulePosition = () => {
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        positionOverlay(stepIndex);
      });
    };

    const handleKeydown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onCompleteRef.current();
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        if (stepIndex < TUTORIAL_STEPS.length - 1) {
          setStepIndex((prev) => prev + 1);
        } else {
          onCompleteRef.current();
        }
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        if (stepIndex > 0) {
          setStepIndex((prev) => prev - 1);
        }
      }
    };

    window.addEventListener('resize', schedulePosition);
    window.addEventListener('scroll', schedulePosition, true);
    window.addEventListener('keydown', handleKeydown);
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      window.removeEventListener('resize', schedulePosition);
      window.removeEventListener('scroll', schedulePosition, true);
      window.removeEventListener('keydown', handleKeydown);
    };
  }, [isOpen, positionOverlay, stepIndex]);

  const currentStep = TUTORIAL_STEPS[stepIndex] ?? TUTORIAL_STEPS[0];
  const stepBody =
    stepIndex === 0 && !showSampleClearNote
      ? '日々の筋トレを1セットずつ素早く記録し、インターバルタイマーや成長・部位バランスを見える化できます。主な機能をご案内します。'
      : currentStep.body;
  const stepFinalNoteVisible = Boolean(currentStep.isFinal && showSampleClearNote);
  const nextBtnLabel = currentStep.isFinal ? (showSampleClearNote ? 'はじめる' : '完了') : '次へ';

  return (
    <div
      id="tutorialOverlay"
      className={`tutorial-overlay${isOpen && !isPositioned ? ' is-positioning' : ''}${transitionsReady ? ' is-animated' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorialTitle"
      hidden={!isOpen}
    >
      <div
        ref={spotlightRef}
        id="tutorialSpotlight"
        className="tutorial-spotlight"
        aria-hidden="true"
        style={{
          top: `${spotlightStyle.top}px`,
          left: `${spotlightStyle.left}px`,
          width: `${spotlightStyle.width}px`,
          height: `${spotlightStyle.height}px`,
        }}
      />
      <div
        ref={cardRef}
        id="tutorialCard"
        className="tutorial-card"
        style={{
          top: `${cardStyle.top}px`,
          left: `${cardStyle.left}px`,
        }}
      >
        <div className="tutorial-card-top">
          <span id="tutorialStepBadge" className="tutorial-step-badge">
            {stepIndex + 1} / {TUTORIAL_STEPS.length}
          </span>
          <div id="tutorialDots" className="tutorial-dots" aria-hidden="true">
            {TUTORIAL_STEPS.map((_, i) => (
              <span key={i} className={`tutorial-dot${i === stepIndex ? ' is-active' : ''}`} />
            ))}
          </div>
          <button type="button" id="tutorialSkipBtn" className="tutorial-skip-btn" onClick={onComplete}>
            スキップ
          </button>
        </div>
        <h2 id="tutorialTitle" className="tutorial-title">
          {currentStep.title}
        </h2>
        <p id="tutorialBody" className="tutorial-body">
          {stepBody}
        </p>
        <p id="tutorialNote" className="tutorial-note" hidden={!stepFinalNoteVisible}>
          ※ 終了するとチュートリアル用のサンプルデータは自動で削除されます。
        </p>
        <div className="tutorial-actions">
          <button
            type="button"
            id="tutorialPrevBtn"
            className="btn-secondary-sm"
            hidden={stepIndex === 0}
            onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
          >
            戻る
          </button>
          <button
            ref={nextBtnRef}
            type="button"
            id="tutorialNextBtn"
            className="btn-primary-sm"
            onClick={() => {
              if (stepIndex < TUTORIAL_STEPS.length - 1) {
                setStepIndex((prev) => prev + 1);
              } else {
                onComplete();
              }
            }}
          >
            {nextBtnLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
