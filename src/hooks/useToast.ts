'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { UI_TIMING } from '@/lib/constants';
import type { ToastItem, ToastOptions, ToastVariant } from '@/types/workout';

function resolveVariant(variant?: boolean | ToastVariant): ToastVariant {
  if (variant === true || variant === 'pr') return 'pr';
  if (variant === 'error') return 'error';
  return 'default';
}

export function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, variant?: boolean | ToastVariant, options?: ToastOptions) => {
      const id = `toast_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const resolvedVariant = resolveVariant(variant);
      const durationMs = options?.durationMs ?? UI_TIMING.toastDurationMs;

      const item: ToastItem = {
        id,
        message,
        variant: resolvedVariant,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      };

      setToasts((prev) => [...prev, item]);

      const timeoutId = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      timersRef.current.set(id, timeoutId);
    },
    []
  );

  useEffect(() => {
    const timersMap = timersRef.current;
    return () => {
      timersMap.forEach((timerId) => clearTimeout(timerId));
      timersMap.clear();
    };
  }, []);

  return {
    toasts,
    showToast,
    dismissToast,
  };
}
