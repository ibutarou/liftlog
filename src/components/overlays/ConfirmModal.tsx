'use client';

import { useEffect, useRef } from 'react';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  isDanger: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  isDanger,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const okBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (modalRef.current) modalRef.current.scrollTop = 0;

    const handleKeydown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onCancel();
      }
    };

    const handleScrollBlock = (ev: Event) => {
      const dialog = dialogRef.current;
      if (!dialog || !(ev.target instanceof Node) || !dialog.contains(ev.target)) {
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (dialog.scrollHeight <= dialog.clientHeight + 1) {
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (ev.type === 'wheel' && ev instanceof WheelEvent) {
        const atTop = dialog.scrollTop <= 0 && ev.deltaY < 0;
        const atBottom = dialog.scrollTop + dialog.clientHeight >= dialog.scrollHeight - 1 && ev.deltaY > 0;
        if (atTop || atBottom) {
          if (ev.cancelable) ev.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', handleKeydown);
    window.addEventListener('wheel', handleScrollBlock, { passive: false });
    window.addEventListener('touchmove', handleScrollBlock, { passive: false });

    requestAnimationFrame(() => {
      okBtnRef.current?.focus({ preventScroll: true });
    });

    return () => {
      window.removeEventListener('keydown', handleKeydown);
      window.removeEventListener('wheel', handleScrollBlock);
      window.removeEventListener('touchmove', handleScrollBlock);
    };
  }, [isOpen, onCancel]);

  return (
    <div
      ref={modalRef}
      id="confirmActionModal"
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirmModalTitle"
      hidden={!isOpen}
    >
      <div className="modal-backdrop" data-close-confirm-modal onClick={onCancel} />
      <div ref={dialogRef} className="modal-dialog confirm-modal-dialog">
        <div className="modal-header">
          <h2 id="confirmModalTitle" className="modal-title">
            {title}
          </h2>
          <button
            type="button"
            id="closeConfirmModalBtn"
            className="modal-close-btn"
            aria-label="閉じる"
            onClick={onCancel}
          >
            ×
          </button>
        </div>
        <p id="confirmModalMessage" className="confirm-modal-message">
          {message}
        </p>
        <div className="modal-footer">
          <button type="button" id="cancelConfirmModalBtn" className="btn-ghost-sm" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            ref={okBtnRef}
            type="button"
            id="okConfirmModalBtn"
            className={isDanger ? 'btn-danger-sm' : 'btn-primary-sm'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
