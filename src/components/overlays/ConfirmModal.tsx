'use client';

import { useRef } from 'react';
import { useModalBehavior } from '@/hooks/useModalBehavior';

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

  useModalBehavior({
    isOpen,
    overlayRef: modalRef,
    dialogRef,
    initialFocusRef: okBtnRef,
    onEscape: onCancel,
  });

  return (
    <div
      ref={modalRef}
      id="confirmActionModal"
      className="modal-overlay is-child-modal"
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
