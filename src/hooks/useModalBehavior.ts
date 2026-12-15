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
  fallbackReturnFocusRef,
  onEscape,
  allowHorizontalScrollSelector,
  restoreFocus = true,
  blockScroll = true,
}: UseModalBehaviorOptions) {
  const wasOpenRef = useRef(false);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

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
        const explicitTarget = initialFocusRef?.current;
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
  }, [dialogRef, fallbackReturnFocusRef, initialFocusRef, isOpen, overlayRef, restoreFocus, scrollContainerRef]);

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
      touchStartYRef.current = ev.touches.length === 1 ? ev.touches[0].clientY : null;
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
      } else if (ev.type === 'touchmove' && ev instanceof TouchEvent && ev.touches.length === 1) {
        const startY = touchStartYRef.current;
        if (startY === null) return;
        const dy = ev.touches[0].clientY - startY;
        const atTop = scrollEl.scrollTop <= 0 && dy > 0;
        const atBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1 && dy < 0;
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
