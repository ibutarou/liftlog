'use client';

import { useCallback, useEffect, useRef } from 'react';
import { computeSwipeDragState, evaluateSwipeNavigation } from '@/lib/calculations';
import { SWIPE_CONFIG, TAB_ORDER } from '@/lib/constants';
import type { TabId } from '@/types/workout';

interface UseSwipeNavigationParams {
  disabled?: boolean;
  activeTab: TabId;
  onSelectTab: (tab: TabId, options?: { skipAnimation?: boolean }) => void;
}

interface ActiveSwipeState {
  startX: number;
  startY: number;
  time: number;
  mode: 'pending' | 'horizontal' | 'vertical';
  direction: -1 | 0 | 1;
  neighborTab: TabId | null;
  lastDx: number;
  lastDy: number;
  lastCurrentOffsetPx: number;
  scrollTopPx: number;
  stageWidth: number;
  stride: number;
}

interface PendingFinalizeHandle {
  flush: () => void;
  cancelOnly: () => void;
}

export function useSwipeNavigation({ activeTab, onSelectTab, disabled }: UseSwipeNavigationParams) {
  const appMainRef = useRef<HTMLElement | null>(null);
  const swipeStageRef = useRef<HTMLDivElement | null>(null);
  const viewRefs = useRef<Record<TabId, HTMLElement | null>>({
    record: null,
    growth: null,
    balance: null,
    history: null,
  });

  const activeTabRef = useRef<TabId>(activeTab);
  activeTabRef.current = activeTab;

  const onSelectTabRef = useRef(onSelectTab);
  onSelectTabRef.current = onSelectTab;

  const activeSwipeRef = useRef<ActiveSwipeState | null>(null);
  const pendingFinalizeRef = useRef<PendingFinalizeHandle | null>(null);

  const registerViewRef = useCallback(
    (tab: TabId) => (el: HTMLElement | null) => {
      viewRefs.current[tab] = el;
    },
    []
  );

  const clearSectionSwipe = useCallback((el: HTMLElement | null, shouldHide: boolean) => {
    if (!el) return;
    el.classList.remove('is-swipe-dragging', 'is-swipe-animating', 'is-swipe-neighbor');
    el.style.transform = '';
    el.style.top = '';
    if (shouldHide) {
      el.hidden = true;
    }
  }, []);

  const resetVisuals = useCallback(() => {
    if (pendingFinalizeRef.current) {
      pendingFinalizeRef.current.cancelOnly();
      pendingFinalizeRef.current = null;
    }
    const current = activeTabRef.current;
    (Object.keys(viewRefs.current) as TabId[]).forEach((key) => {
      const section = viewRefs.current[key];
      if (!section) return;
      section.classList.remove('is-swipe-dragging', 'is-swipe-animating', 'is-swipe-neighbor');
      section.style.transform = '';
      section.style.top = '';
      section.hidden = key !== current;
    });
  }, []);

  useEffect(() => {
    const appMain = appMainRef.current;
    const swipeStage = swipeStageRef.current;
    if (disabled || !appMain || !swipeStage) return;

    const isTouchDevice =
      'ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    if (!isTouchDevice) return;

    function isExcludedSwipeTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      if (target.closest('input, textarea, select, .rt-weight-slider-panel')) return true;

      let node: HTMLElement | null = target;
      while (node && node !== appMain) {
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

    function animateSwipeFinish(
      currentEl: HTMLElement,
      neighborEl: HTMLElement | null,
      targets: { currentStartPx: number; currentEndPx: number; neighborEndPx: number | null },
      onDone: () => void
    ) {
      if (Math.abs(targets.currentEndPx - targets.currentStartPx) < 1) {
        onDone();
        return;
      }

      currentEl.classList.remove('is-swipe-dragging');
      currentEl.classList.add('is-swipe-animating');
      if (neighborEl) {
        neighborEl.classList.remove('is-swipe-dragging');
        neighborEl.classList.add('is-swipe-animating');
      }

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
        pendingFinalizeRef.current = null;
        onDone();
      }

      function handleTransitionEnd(ev: TransitionEvent) {
        if (ev.target === currentEl && ev.propertyName === 'transform') {
          finish();
        }
      }

      currentEl.addEventListener('transitionend', handleTransitionEnd);
      pendingFinalizeRef.current = {
        flush: finish,
        cancelOnly: cleanupListeners,
      };
    }

    function finishOrCancelHorizontalSwipe(ev: TouchEvent) {
      const swipe = activeSwipeRef.current;
      activeSwipeRef.current = null;
      if (!swipe || swipe.mode !== 'horizontal') return;

      const currentTab = activeTabRef.current;
      const currentEl = viewRefs.current[currentTab];
      if (!currentEl) return;
      const neighborEl = swipe.neighborTab ? viewRefs.current[swipe.neighborTab] : null;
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
              currentTab,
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
            onSelectTabRef.current(nextTab, { skipAnimation: true });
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

    const handleTouchStart = (ev: TouchEvent) => {
      if (pendingFinalizeRef.current) {
        pendingFinalizeRef.current.flush();
      }
      if (ev.touches.length !== 1 || isExcludedSwipeTarget(ev.target)) {
        activeSwipeRef.current = null;
        return;
      }
      const touch = ev.touches[0];
      const stageWidth = swipeStage.clientWidth || window.innerWidth;
      activeSwipeRef.current = {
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
    };

    const handleTouchMove = (ev: TouchEvent) => {
      const swipe = activeSwipeRef.current;
      if (!swipe) return;
      if (ev.touches.length !== 1) {
        finishOrCancelHorizontalSwipe(ev);
        return;
      }

      const touch = ev.touches[0];
      const dx = touch.clientX - swipe.startX;
      const dy = touch.clientY - swipe.startY;
      swipe.lastDx = dx;
      swipe.lastDy = dy;

      if (swipe.mode === 'vertical') return;

      if (swipe.mode === 'pending') {
        if (!ev.cancelable) {
          swipe.mode = 'vertical';
          return;
        }
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (Math.max(absX, absY) < SWIPE_CONFIG.lockStartDistancePx) return;
        if (absX >= absY * SWIPE_CONFIG.lockHorizontalRatio) {
          swipe.mode = 'horizontal';
        } else {
          swipe.mode = 'vertical';
          return;
        }
      }

      if (ev.cancelable) {
        ev.preventDefault();
      }

      const currentTab = activeTabRef.current;
      const drag = computeSwipeDragState({
        dx,
        dy,
        currentTab,
        tabOrder: TAB_ORDER,
        stageWidth: swipe.stageWidth,
        gapPx: SWIPE_CONFIG.stageGapPx,
      });

      swipe.direction = drag.direction;
      swipe.stride = drag.stride;
      swipe.lastCurrentOffsetPx = drag.currentOffsetPx;

      if (drag.neighborTab !== swipe.neighborTab) {
        if (swipe.neighborTab) {
          clearSectionSwipe(viewRefs.current[swipe.neighborTab], true);
        }
        swipe.neighborTab = drag.neighborTab;
        if (drag.neighborTab) {
          const nextEl = viewRefs.current[drag.neighborTab];
          if (nextEl) {
            nextEl.hidden = false;
            nextEl.classList.add('is-swipe-neighbor', 'is-swipe-dragging');
            nextEl.classList.remove('is-fade-in');
            nextEl.style.top = `${swipe.scrollTopPx}px`;
          }
        }
      }

      const currentEl = viewRefs.current[currentTab];
      if (currentEl) {
        currentEl.classList.remove('is-fade-in');
        currentEl.classList.add('is-swipe-dragging');
        currentEl.style.transform = `translate3d(${drag.currentOffsetPx}px, 0, 0)`;
      }

      if (drag.neighborTab && drag.neighborOffsetPx !== null) {
        const neighborEl = viewRefs.current[drag.neighborTab];
        if (neighborEl) {
          neighborEl.style.transform = `translate3d(${drag.neighborOffsetPx}px, 0, 0)`;
        }
      }
    };

    appMain.addEventListener('touchstart', handleTouchStart, { passive: true });
    appMain.addEventListener('touchmove', handleTouchMove, { passive: false });
    appMain.addEventListener('touchcancel', finishOrCancelHorizontalSwipe, { passive: true });
    appMain.addEventListener('touchend', finishOrCancelHorizontalSwipe, { passive: true });

    return () => {
      appMain.removeEventListener('touchstart', handleTouchStart);
      appMain.removeEventListener('touchmove', handleTouchMove);
      appMain.removeEventListener('touchcancel', finishOrCancelHorizontalSwipe);
      appMain.removeEventListener('touchend', finishOrCancelHorizontalSwipe);
      resetVisuals();
    };
  }, [clearSectionSwipe, disabled, resetVisuals]);

  return {
    appMainRef,
    swipeStageRef,
    registerViewRef,
    resetVisuals,
  };
}
