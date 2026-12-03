'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConfirmModalOptions } from '@/types/workout';

interface ActiveConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  isDanger: boolean;
}

export function useConfirmModal() {
  const [confirmState, setConfirmState] = useState<ActiveConfirmState | null>(null);
  const resolverRef = useRef<((accepted: boolean) => void) | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const settle = useCallback((accepted: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setConfirmState(null);

    const prevFocus = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prevFocus && typeof prevFocus.focus === 'function') {
      requestAnimationFrame(() => {
        prevFocus.focus({ preventScroll: true });
      });
    }

    if (resolve) {
      resolve(accepted);
    }
  }, []);

  const openConfirm = useCallback((options?: ConfirmModalOptions): Promise<boolean> => {
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    setConfirmState({
      title: options?.title || '確認',
      message: options?.message || '',
      confirmLabel: options?.confirmLabel || 'OK',
      cancelLabel: options?.cancelLabel || 'キャンセル',
      isDanger: Boolean(options?.isDanger),
    });

    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (resolverRef.current) {
        resolverRef.current(false);
        resolverRef.current = null;
      }
    };
  }, []);

  return {
    isOpen: confirmState !== null,
    confirmState,
    openConfirm,
    acceptConfirm: () => settle(true),
    cancelConfirm: () => settle(false),
  };
}
