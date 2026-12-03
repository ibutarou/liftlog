'use client';

import { TrophyIcon } from '@/components/icons/UiIcons';
import type { ToastItem } from '@/types/workout';

interface ToastContainerProps {
  toasts: ReadonlyArray<ToastItem>;
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  return (
    <div id="toastContainer" className="toast-container" aria-live="polite">
      {toasts.map((toast) => {
        const isPR = toast.variant === 'pr';
        const isError = toast.variant === 'error';
        return (
          <div key={toast.id} className={`toast${isPR ? ' is-pr' : ''}${isError ? ' is-error' : ''}`}>
            {isPR ? (
              <span className="toast-icon" aria-hidden="true">
                <TrophyIcon />
              </span>
            ) : null}
            <span>{toast.message}</span>
            {toast.actionLabel && toast.onAction ? (
              <button
                type="button"
                className="toast-action-btn"
                onClick={() => {
                  const action = toast.onAction;
                  onDismiss(toast.id);
                  action?.();
                }}
              >
                {toast.actionLabel}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
