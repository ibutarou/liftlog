'use client';

import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled]):not([hidden])',
  'input:not([disabled]):not([type="hidden"]):not([hidden])',
  'select:not([disabled]):not([hidden])',
  'textarea:not([disabled]):not([hidden])',
  '[tabindex]:not([tabindex="-1"]):not([hidden])',
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((el) => {
    if (el.hasAttribute('disabled') || el.closest('[hidden], [inert], [aria-hidden="true"]')) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return el.getClientRects().length > 0;
  });
}

export interface UseModalBehaviorOptions {
  isOpen: boolean;
  isBlocked?: boolean;
  dialogRef: React.RefObject<HTMLElement | null>;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  overlayRef?: React.RefObject<HTMLElement | null>;
  touchInitialFocusRef?: React.RefObject<HTMLElement | null>;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  fallbackReturnFocusRef?: React.RefObject<HTMLElement | null>;
  onEscape?: () => void;
  allowHorizontalScrollSelector?: string;
  restoreFocus?: boolean;
  blockScroll?: boolean;
}

export function useModalBehavior({
  isOpen,
  isBlocked = false,
  dialogRef,
  scrollContainerRef,
  overlayRef,
  initialFocusRef,
  touchInitialFocusRef,
  fallbackReturnFocusRef,
  onEscape,
  allowHorizontalScrollSelector,
  restoreFocus = true,
  blockScroll = true,
}: UseModalBehaviorOptions) {
  const wasOpenRef = useRef(false);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const lastTouchYRef = useRef<number | null>(null);
  const lastTouchXRef = useRef<number | null>(null);
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;
  const isBlockedRef = useRef(isBlocked);
  isBlockedRef.current = isBlocked;

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const overlay = overlayRef?.current;
    if (!overlay) return;
    const vv = window.visualViewport;
    if (!vv) return;

    const dialog = dialogRef.current;
    let prevHeight = Math.round(vv.height);
    let scrollRafId: number | null = null;
    let settleTimer: number | undefined;
    let manualScroll = false;

    const revealInput = () => {
      scrollRafId = null;
      const active = document.activeElement;
      const container = scrollContainerRef?.current ?? dialog;
      if (
        manualScroll || isBlockedRef.current || !container ||
        !(active instanceof HTMLElement) || !container.contains(active) ||
        !active.matches('input, textarea, select')
      ) return;

      // Only scroll the dialog. scrollIntoView can also move the page on mobile.
      const row = active.closest('[data-modal-focus-row]') ?? active;
      const bounds = container.getBoundingClientRect();
      const target = row.getBoundingClientRect();
      const top = bounds.top + container.clientTop;
      const bottom = top + container.clientHeight;
      if (target.bottom > bottom) container.scrollTop += target.bottom - bottom + 8;
      else if (target.top < top) container.scrollTop -= top - target.top + 8;
    };

    const scheduleReveal = () => {
      if (manualScroll) return;
      if (scrollRafId === null) scrollRafId = requestAnimationFrame(revealInput);
      // Recheck after the keyboard animation and browser focus scrolling settle.
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        syncViewport();
        if (scrollRafId === null) scrollRafId = requestAnimationFrame(revealInput);
      }, 200);
    };

    const syncViewport = () => {
      const height = Math.max(0, Math.round(vv.height));
      const top = Math.max(0, Math.round(vv.offsetTop));
      const isKeyboardOpen = window.innerHeight - vv.height > 100;

      overlay.style.setProperty('--modal-viewport-height', `${height}px`);
      overlay.style.setProperty('--modal-viewport-top', `${top}px`);
      overlay.classList.toggle('is-keyboard-open', isKeyboardOpen);

      if (height < prevHeight) scheduleReveal();
      prevHeight = height;
    };

    const handleFocusIn = (event: Event) => {
      if (!(event.target instanceof HTMLElement) || !event.target.matches('input, textarea, select')) return;
      manualScroll = false;
      syncViewport();
      scheduleReveal();
    };

    const handleManualScroll = () => {
      manualScroll = true;
      window.clearTimeout(settleTimer);
    };

    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    dialog?.addEventListener('focusin', handleFocusIn);
    // Android can hide the keyboard while keeping the input focused.
    dialog?.addEventListener('click', handleFocusIn);
    dialog?.addEventListener('touchmove', handleManualScroll, { passive: true });
    dialog?.addEventListener('wheel', handleManualScroll, { passive: true });

    return () => {
      if (scrollRafId !== null) cancelAnimationFrame(scrollRafId);
      window.clearTimeout(settleTimer);
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
      dialog?.removeEventListener('focusin', handleFocusIn);
      dialog?.removeEventListener('click', handleFocusIn);
      dialog?.removeEventListener('touchmove', handleManualScroll);
      dialog?.removeEventListener('wheel', handleManualScroll);
      overlay.style.removeProperty('--modal-viewport-height');
      overlay.style.removeProperty('--modal-viewport-top');
      overlay.classList.remove('is-keyboard-open');
    };
  }, [dialogRef, isOpen, overlayRef, scrollContainerRef]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      if (restoreFocus && typeof document !== 'undefined') {
        previousFocusRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }
      if (overlayRef?.current) overlayRef.current.scrollTop = 0;
      if (scrollContainerRef?.current) scrollContainerRef.current.scrollTop = 0;

      const rafId = requestAnimationFrame(() => {
        const dialog = dialogRef.current;
        const explicitTarget = touchInitialFocusRef && window.matchMedia('(pointer: coarse)').matches
          ? touchInitialFocusRef.current
          : initialFocusRef?.current;
        if (explicitTarget && explicitTarget.isConnected && !explicitTarget.closest('[hidden]')) {
          explicitTarget.focus({ preventScroll: true });
          return;
        }
        if (dialog) {
          const focusables = getFocusableElements(dialog);
          if (focusables.length > 0) {
            focusables[0].focus({ preventScroll: true });
          }
        }
      });
      return () => cancelAnimationFrame(rafId);
    }

    if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      if (!restoreFocus) return;
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      const rafId = requestAnimationFrame(() => {
        if (target && target.isConnected && !target.closest('[inert], [hidden], [aria-hidden="true"]')) {
          target.focus({ preventScroll: true });
          return;
        }
        const fallback = fallbackReturnFocusRef?.current;
        if (fallback && fallback.isConnected && !fallback.closest('[inert], [hidden], [aria-hidden="true"]')) {
          fallback.focus({ preventScroll: true });
        }
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [dialogRef, fallbackReturnFocusRef, initialFocusRef, isOpen, overlayRef, restoreFocus, scrollContainerRef, touchInitialFocusRef]);

  useEffect(() => {
    if (!isOpen || isBlocked) return;

    const handleKeydown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && onEscapeRef.current) {
        ev.preventDefault();
        onEscapeRef.current();
        return;
      }
      if (ev.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = getFocusableElements(dialog);
      if (focusables.length === 0) {
        ev.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (ev.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          ev.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        ev.preventDefault();
        first.focus();
      }
    };

    const handleTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length === 1) {
        lastTouchYRef.current = ev.touches[0].clientY;
        lastTouchXRef.current = ev.touches[0].clientX;
      } else {
        lastTouchYRef.current = null;
        lastTouchXRef.current = null;
      }
    };

    const handleScrollBlock = (ev: Event) => {
      const dialog = dialogRef.current;
      if (!dialog || !(ev.target instanceof Node) || !dialog.contains(ev.target)) {
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (allowHorizontalScrollSelector && ev.target instanceof HTMLElement) {
        const horiz = ev.target.closest(allowHorizontalScrollSelector);
        if (horiz && horiz.scrollWidth > horiz.clientWidth + 1) {
          return;
        }
      }

      const scrollEl = scrollContainerRef?.current ?? dialog;
      if (ev.type === 'touchmove' && ev instanceof TouchEvent && ev.touches.length === 1) {
        const currentY = ev.touches[0].clientY;
        const currentX = ev.touches[0].clientX;
        const prevY = lastTouchYRef.current;
        const prevX = lastTouchXRef.current;
        lastTouchYRef.current = currentY;
        lastTouchXRef.current = currentX;

        if (prevY === null || prevX === null) return;
        const dy = currentY - prevY;
        const dx = currentX - prevX;

        if (
          (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) &&
          Math.abs(dx) > Math.abs(dy)
        ) {
          return;
        }

        if (!scrollEl || scrollEl.scrollHeight <= scrollEl.clientHeight + 1) {
          if (ev.cancelable) ev.preventDefault();
          return;
        }
        if (dy === 0) return;
        const atTop = scrollEl.scrollTop <= 0 && dy > 0;
        const atBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1 && dy < 0;
        if (atTop || atBottom) {
          if (ev.cancelable) ev.preventDefault();
        }
        return;
      }

      if (!scrollEl || scrollEl.scrollHeight <= scrollEl.clientHeight + 1) {
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (ev.type === 'wheel' && ev instanceof WheelEvent) {
        const atTop = scrollEl.scrollTop <= 0 && ev.deltaY < 0;
        const atBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1 && ev.deltaY > 0;
        if (atTop || atBottom) {
          if (ev.cancelable) ev.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', handleKeydown);
    if (blockScroll) {
      window.addEventListener('touchstart', handleTouchStart, { passive: true });
      window.addEventListener('wheel', handleScrollBlock, { passive: false });
      window.addEventListener('touchmove', handleScrollBlock, { passive: false });
    }

    return () => {
      window.removeEventListener('keydown', handleKeydown);
      if (blockScroll) {
        window.removeEventListener('touchstart', handleTouchStart);
        window.removeEventListener('wheel', handleScrollBlock);
        window.removeEventListener('touchmove', handleScrollBlock);
      }
    };
  }, [allowHorizontalScrollSelector, blockScroll, dialogRef, isBlocked, isOpen, scrollContainerRef]);
}
