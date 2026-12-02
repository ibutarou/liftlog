(function (root) {
  'use strict';

  /**
   * Controls the 6-step first-visit onboarding coachmark tutorial and sample cleanup.
   */
  function createTutorial({
    state,
    els,
    Storage,
    Calculations,
    setActiveTab,
    recordController,
    views,
    refreshAllViews,
    showToast,
  }) {
    const { computeTutorialPopoverPosition } = Calculations;

    const TUTORIAL_STEPS = [
      {
        tab: 'record',
        selector: '.form-card',
        title: 'マチョめもへようこそ！',
        body: '日々の筋トレを1セットずつ素早く記録し、インターバルタイマーや成長・部位バランスを見える化できます。まずはサンプルデータを使って主な機能をご案内します。',
        prepare() {
          state.selectedBodyPart = 'chest';
          recordController.renderBodyPartPills();
          els.inputExercise.value = 'ベンチプレス';
          recordController.renderExerciseSuggestions();
          recordController.renderRealtimeMode();
        },
      },
      {
        tab: 'record',
        selector: '#presetShortcutsArea',
        title: 'よく使う種目は自由に編集OK',
        body: '「編集」ボタンから、よく使う種目の追加・削除を部位ごとにカスタマイズできます。種目が増えすぎず、いつものメニューを1タップで素早く選べます。',
        prepare() {
          state.selectedBodyPart = 'chest';
          recordController.renderBodyPartPills();
          recordController.renderExerciseSuggestions();
          recordController.renderRealtimeMode();
        },
      },
      {
        tab: 'record',
        selector: '#realtimeSetsWrap',
        title: '前回引き継ぎ & 1セットずつ記録',
        body: '前回の重量・回数を別々にコピーでき、2セット目以降は前のセットを引き継ぎながらチェック1つでインターバルタイマーを開始できます。',
        prepare() {
          if (!els.inputExercise.value.trim()) {
            els.inputExercise.value = 'ベンチプレス';
          }
          recordController.renderRealtimeMode();
        },
      },
      {
        tab: 'growth',
        selector: '#view-growth .chart-panel',
        title: '種目ごとの成長と自己ベストを可視化',
        body: '推定1RMと総ボリュームの推移をグラフで確認できます。自己ベスト（PR）を更新した日には ★ マークが表示されます。',
        prepare() {
          state.selectedExercise = 'ベンチプレス';
          state.growthMetric = 'oneRM';
          views.renderGrowthView();
        },
      },
      {
        tab: 'balance',
        selector: '#balanceChartContainer',
        title: '部位の偏りとアドバイスを把握',
        body: '直近7日〜全期間の6部位バランスをレーダーや棒グラフで可視化し、不足している部位や偏りに対してアドバイスを表示します。',
        prepare() {
          state.balancePeriod = 14;
          state.balanceChartType = 'radar';
          views.renderBalanceView();
        },
      },
      {
        tab: 'history',
        selector: '.history-calendar-card',
        title: 'カレンダーで実施日を一目で確認',
        body: 'カレンダー上でトレーニングした日と部位カラーを確認でき、日付タップで記録を絞り込めます。準備ができたら始めましょう！',
        isFinal: true,
        prepare() {
          const today = new Date();
          state.historyCalendarYear = today.getFullYear();
          state.historyCalendarMonth = today.getMonth();
          state.historySelectedDate = null;
          views.renderHistoryView();
        },
      },
    ];

    let currentStepIndex = 0;
    let isOpen = false;
    let rafId = null;

    function getSafeViewportInsets() {
      const headerEl = els.appHeader || document.querySelector('.app-header');
      const mobileNavEl = els.mobileBottomNav || document.querySelector('.mobile-bottom-nav');
      const headerBottom = headerEl ? Math.max(0, Math.ceil(headerEl.getBoundingClientRect().bottom)) : 0;
      const mobileNavRect = mobileNavEl ? mobileNavEl.getBoundingClientRect() : null;
      const mobileNavHeight =
        mobileNavRect && mobileNavRect.height > 0 ? Math.ceil(mobileNavRect.height) : 0;
      return { headerBottom, mobileNavHeight };
    }

    function scrollTargetIntoSafeArea(targetEl) {
      const { headerBottom, mobileNavHeight } = getSafeViewportInsets();
      const rect = targetEl.getBoundingClientRect();
      const topPadding = 14;
      const bottomPadding = 14;
      const availableHeight = Math.max(
        120,
        window.innerHeight - headerBottom - mobileNavHeight - topPadding - bottomPadding
      );

      let targetScrollY;
      if (rect.height >= availableHeight) {
        targetScrollY = window.scrollY + rect.top - headerBottom - topPadding;
      } else {
        const safeCenterY = headerBottom + topPadding + availableHeight / 2;
        const rectCenterY = rect.top + rect.height / 2;
        targetScrollY = window.scrollY + (rectCenterY - safeCenterY);
        const minVisibleTopY = window.scrollY + rect.top - headerBottom - topPadding;
        targetScrollY = Math.min(targetScrollY, minVisibleTopY);
      }

      window.scrollTo({ top: Math.max(0, Math.round(targetScrollY)), behavior: 'instant' });
    }

    function positionOverlay() {
      if (!isOpen) return;
      const step = TUTORIAL_STEPS[currentStepIndex];
      const targetEl = document.querySelector(step.selector);
      if (!targetEl) return;

      const { headerBottom, mobileNavHeight } = getSafeViewportInsets();
      const targetRect = targetEl.getBoundingClientRect();
      const cardRect = els.tutorialCard.getBoundingClientRect();
      const pos = computeTutorialPopoverPosition({
        targetRect,
        cardWidth: cardRect.width || 340,
        cardHeight: cardRect.height || 220,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        safeTop: headerBottom + 8,
        safeBottom: mobileNavHeight + 8,
      });

      els.tutorialSpotlight.style.top = `${pos.spotlight.top}px`;
      els.tutorialSpotlight.style.left = `${pos.spotlight.left}px`;
      els.tutorialSpotlight.style.width = `${pos.spotlight.width}px`;
      els.tutorialSpotlight.style.height = `${pos.spotlight.height}px`;
      els.tutorialCard.style.top = `${pos.top}px`;
      els.tutorialCard.style.left = `${pos.left}px`;
    }

    function schedulePosition() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      rafId = requestAnimationFrame(() => {
        rafId = null;
        positionOverlay();
      });
    }

    function handleKeydown(ev) {
      if (!isOpen) return;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        completeTutorial();
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        if (currentStepIndex < TUTORIAL_STEPS.length - 1) {
          showStep(currentStepIndex + 1);
        } else {
          completeTutorial();
        }
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        if (currentStepIndex > 0) {
          showStep(currentStepIndex - 1);
        }
      }
    }

    function showStep(index) {
      currentStepIndex = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, index));
      const step = TUTORIAL_STEPS[currentStepIndex];

      setActiveTab(step.tab, { skipAnimation: true });
      if (typeof step.prepare === 'function') {
        step.prepare();
      }

      els.tutorialStepBadge.textContent = `${currentStepIndex + 1} / ${TUTORIAL_STEPS.length}`;
      els.tutorialDots.innerHTML = TUTORIAL_STEPS.map(
        (_, i) => `<span class="tutorial-dot ${i === currentStepIndex ? 'is-active' : ''}"></span>`
      ).join('');
      els.tutorialTitle.textContent = step.title;
      els.tutorialBody.textContent = step.body;
      els.tutorialNote.hidden = !step.isFinal;
      els.tutorialPrevBtn.hidden = currentStepIndex === 0;
      els.tutorialNextBtn.textContent = step.isFinal ? 'はじめる' : '次へ';

      const targetEl = document.querySelector(step.selector);
      if (targetEl) {
        scrollTargetIntoSafeArea(targetEl);
      }
      els.tutorialOverlay.hidden = false;
      positionOverlay();
      schedulePosition();
    }

    function completeTutorial() {
      if (!isOpen) return;
      isOpen = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      els.tutorialOverlay.hidden = true;
      window.removeEventListener('resize', schedulePosition);
      window.removeEventListener('scroll', schedulePosition, true);
      window.removeEventListener('keydown', handleKeydown);

      const result = Storage.finishTutorialAndClearSample();
      Storage.clearRealtimeDraft();
      state.workouts = result.workouts;
      state.selectedExercise = '';
      state.historySelectedDate = null;
      els.inputExercise.value = '';
      recordController.resetFormToCreateMode(false);
      setActiveTab('record', { skipAnimation: true });
      refreshAllViews();
      window.scrollTo({ top: 0, behavior: 'instant' });

      if (result.clearedSample) {
        showToast('チュートリアル完了！サンプルデータを消去しました。最初の記録をつけてみましょう。', false);
      }
    }

    function startTutorial() {
      if (isOpen) return;
      isOpen = true;
      window.addEventListener('resize', schedulePosition);
      window.addEventListener('scroll', schedulePosition, true);
      window.addEventListener('keydown', handleKeydown);
      showStep(0);
    }

    function bindAndMaybeStart() {
      if (!els.tutorialOverlay || !els.tutorialSpotlight || !els.tutorialCard) return;

      els.tutorialNextBtn.addEventListener('click', () => {
        if (currentStepIndex < TUTORIAL_STEPS.length - 1) {
          showStep(currentStepIndex + 1);
        } else {
          completeTutorial();
        }
      });

      els.tutorialPrevBtn.addEventListener('click', () => {
        if (currentStepIndex > 0) {
          showStep(currentStepIndex - 1);
        }
      });

      els.tutorialSkipBtn.addEventListener('click', completeTutorial);

      if (Storage.shouldShowTutorial()) {
        startTutorial();
      }
    }

    return {
      bindAndMaybeStart,
    };
  }

  const api = { createTutorial };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.LiftLog = root.LiftLog || {};
  root.LiftLog.Tutorial = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
