(function (root) {
  'use strict';

  /**
   * Handles mobile horizontal touch swipe navigation with directional locking and drag physics.
   */
  function createSwipeNavigation({
    state,
    els,
    Constants,
    Calculations,
    renderTabContent,
    updateTabNavActive,
    setActiveTab,
  }) {
    const { TAB_ORDER, SWIPE_CONFIG } = Constants;
    const { evaluateSwipeNavigation, computeSwipeDragState } = Calculations;

    let activeSwipe = null;
    let pendingFinalize = null;

    function isExcludedSwipeTarget(target) {
      if (!target || typeof target.closest !== 'function') return false;
      if (target.closest('input, textarea, select, .rt-weight-slider-panel')) return true;

      let node = target;
      while (node && node !== els.appMain) {
        if (node.scrollWidth > node.clientWidth + 2) {
          const style = window.getComputedStyle(node);
          if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
            return true;
          }
        }
        node = node.parentElement;
      }
      return false;
    }

    function clearSectionSwipe(el, shouldHide) {
      if (!el) return;
      el.classList.remove('is-swipe-dragging', 'is-swipe-animating', 'is-swipe-neighbor');
      el.style.transform = '';
      el.style.top = '';
      if (shouldHide) {
        el.hidden = true;
      }
    }

    function resetVisuals() {
      if (pendingFinalize) {
        pendingFinalize.cancelOnly();
        pendingFinalize = null;
      }
      Object.entries(els.views).forEach(([key, section]) => {
        section.classList.remove('is-swipe-dragging', 'is-swipe-animating', 'is-swipe-neighbor');
        section.style.transform = '';
        section.style.top = '';
        section.hidden = key !== state.activeTab;
      });
    }

    function animateSwipeFinish(currentEl, neighborEl, targets, onDone) {
      if (
        typeof targets.currentStartPx === 'number' &&
        Math.abs(targets.currentEndPx - targets.currentStartPx) < 1
      ) {
        onDone();
        return;
      }

      currentEl.classList.remove('is-swipe-dragging');
      currentEl.classList.add('is-swipe-animating');
      if (neighborEl) {
        neighborEl.classList.remove('is-swipe-dragging');
        neighborEl.classList.add('is-swipe-animating');
      }

      // Force layout reflow so browser commits the start transform before animating
      void currentEl.offsetWidth;

      currentEl.style.transform = `translate3d(${targets.currentEndPx}px, 0, 0)`;
      if (neighborEl && targets.neighborEndPx !== null) {
        neighborEl.style.transform = `translate3d(${targets.neighborEndPx}px, 0, 0)`;
      }

      let finished = false;
      const timerId = setTimeout(finish, SWIPE_CONFIG.transitionFallbackMs);

      function cleanupListeners() {
        clearTimeout(timerId);
        currentEl.removeEventListener('transitionend', handleTransitionEnd);
      }

      function finish() {
        if (finished) return;
        finished = true;
        cleanupListeners();
        pendingFinalize = null;
        onDone();
      }

      function handleTransitionEnd(ev) {
        if (ev.target === currentEl && ev.propertyName === 'transform') {
          finish();
        }
      }

      currentEl.addEventListener('transitionend', handleTransitionEnd);
      pendingFinalize = {
        flush: finish,
        cancelOnly: cleanupListeners,
      };
    }

    function finishOrCancelHorizontalSwipe(ev) {
      const swipe = activeSwipe;
      activeSwipe = null;
      if (!swipe || swipe.mode !== 'horizontal') return;

      const currentEl = els.views[state.activeTab];
      const neighborEl = swipe.neighborTab ? els.views[swipe.neighborTab] : null;
      const touch = ev.changedTouches && ev.changedTouches[0];
      const dx = touch ? touch.clientX - swipe.startX : swipe.lastDx;
      const dy = touch ? touch.clientY - swipe.startY : swipe.lastDy;
      const durationMs = Date.now() - swipe.time;

      const nextTab =
        ev.type === 'touchend'
          ? evaluateSwipeNavigation({
              dx,
              dy,
              durationMs,
              currentTab: state.activeTab,
              tabOrder: TAB_ORDER,
              stageWidth: swipe.stageWidth,
              lockedHorizontal: true,
              minDistancePx: SWIPE_CONFIG.minDistancePx,
              flickDistancePx: SWIPE_CONFIG.flickDistancePx,
              flickVelocityPxPerMs: SWIPE_CONFIG.flickVelocityPxPerMs,
              horizontalRatio: SWIPE_CONFIG.horizontalRatio,
              maxDurationMs: SWIPE_CONFIG.maxDurationMs,
            })
          : null;

      if (nextTab && nextTab === swipe.neighborTab && neighborEl) {
        const currentEndPx = swipe.direction < 0 ? -swipe.stride : swipe.stride;
        updateTabNavActive(nextTab);
        animateSwipeFinish(
          currentEl,
          neighborEl,
          {
            currentStartPx: swipe.lastCurrentOffsetPx,
            currentEndPx,
            neighborEndPx: 0,
          },
          () => {
            clearSectionSwipe(currentEl, true);
            clearSectionSwipe(neighborEl, false);
            setActiveTab(nextTab, { skipAnimation: true, skipRender: true, fromSwipeCleanup: true });
            if (window.scrollY > 0) {
              window.scrollTo(0, 0);
            }
          }
        );
      } else {
        const neighborBackPx = swipe.direction < 0 ? swipe.stride : -swipe.stride;
        animateSwipeFinish(
          currentEl,
          neighborEl,
          {
            currentStartPx: swipe.lastCurrentOffsetPx,
            currentEndPx: 0,
            neighborEndPx: neighborEl ? neighborBackPx : null,
          },
          () => {
            clearSectionSwipe(currentEl, false);
            clearSectionSwipe(neighborEl, true);
          }
        );
      }
    }

    function bind() {
      if (!els.appMain || !els.swipeStage) return;
      const isTouchDevice =
        'ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
      if (!isTouchDevice) return;

      els.appMain.addEventListener(
        'touchstart',
        (ev) => {
          if (pendingFinalize) {
            pendingFinalize.flush();
          }
          if (ev.touches.length !== 1 || isExcludedSwipeTarget(ev.target)) {
            activeSwipe = null;
            return;
          }
          const touch = ev.touches[0];
          const stageWidth = els.swipeStage.clientWidth || window.innerWidth;
          activeSwipe = {
            startX: touch.clientX,
            startY: touch.clientY,
            time: Date.now(),
            mode: 'pending',
            direction: 0,
            neighborTab: null,
            lastDx: 0,
            lastDy: 0,
            lastCurrentOffsetPx: 0,
            scrollTopPx: Math.max(0, Math.round(window.scrollY || 0)),
            stageWidth,
            stride: stageWidth + SWIPE_CONFIG.stageGapPx,
          };
        },
        { passive: true }
      );

      els.appMain.addEventListener(
        'touchmove',
        (ev) => {
          if (!activeSwipe) return;
          if (ev.touches.length !== 1) {
            finishOrCancelHorizontalSwipe(ev);
            return;
          }

          const touch = ev.touches[0];
          const dx = touch.clientX - activeSwipe.startX;
          const dy = touch.clientY - activeSwipe.startY;
          activeSwipe.lastDx = dx;
          activeSwipe.lastDy = dy;

          if (activeSwipe.mode === 'vertical') return;

          if (activeSwipe.mode === 'pending') {
            if (!ev.cancelable) {
              activeSwipe.mode = 'vertical';
              return;
            }
            const absX = Math.abs(dx);
            const absY = Math.abs(dy);
            if (Math.max(absX, absY) < SWIPE_CONFIG.lockStartDistancePx) return;
            if (absX >= absY * SWIPE_CONFIG.lockHorizontalRatio) {
              activeSwipe.mode = 'horizontal';
            } else {
              activeSwipe.mode = 'vertical';
              return;
            }
          }

          if (ev.cancelable) {
            ev.preventDefault();
          }

          const drag = computeSwipeDragState({
            dx,
            dy,
            currentTab: state.activeTab,
            tabOrder: TAB_ORDER,
            stageWidth: activeSwipe.stageWidth,
            gapPx: SWIPE_CONFIG.stageGapPx,
          });

          activeSwipe.direction = drag.direction;
          activeSwipe.stride = drag.stride;
          activeSwipe.lastCurrentOffsetPx = drag.currentOffsetPx;

          if (drag.neighborTab !== activeSwipe.neighborTab) {
            if (activeSwipe.neighborTab) {
              clearSectionSwipe(els.views[activeSwipe.neighborTab], true);
            }
            activeSwipe.neighborTab = drag.neighborTab;
            if (drag.neighborTab) {
              const nextEl = els.views[drag.neighborTab];
              nextEl.hidden = false;
              nextEl.classList.add('is-swipe-neighbor', 'is-swipe-dragging');
              nextEl.classList.remove('is-fade-in');
              nextEl.style.top = `${activeSwipe.scrollTopPx}px`;
              renderTabContent(drag.neighborTab);
            }
          }

          const currentEl = els.views[state.activeTab];
          currentEl.classList.remove('is-fade-in');
          currentEl.classList.add('is-swipe-dragging');
          currentEl.style.transform = `translate3d(${drag.currentOffsetPx}px, 0, 0)`;

          if (drag.neighborTab && drag.neighborOffsetPx !== null) {
            const neighborEl = els.views[drag.neighborTab];
            neighborEl.style.transform = `translate3d(${drag.neighborOffsetPx}px, 0, 0)`;
          }
        },
        { passive: false }
      );

      els.appMain.addEventListener('touchcancel', finishOrCancelHorizontalSwipe, { passive: true });
      els.appMain.addEventListener('touchend', finishOrCancelHorizontalSwipe, { passive: true });
    }

    return {
      bind,
      resetVisuals,
    };
  }

  const api = { createSwipeNavigation };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.LiftLog = root.LiftLog || {};
  root.LiftLog.SwipeNavigation = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
