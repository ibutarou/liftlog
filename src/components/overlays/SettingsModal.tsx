'use client';

import { useEffect, useRef } from 'react';
import type { ImportStatusBannerState } from '@/types/workout';

interface SettingsModalProps {
  isOpen: boolean;
  isBlockedByChildModal?: boolean;
  workoutCount: number;
  importStatusBanner: ImportStatusBannerState | null;
  onDismissImportStatus: () => void;
  onClose: () => void;
  onSelectImportFile: (file: File) => void;
  onExportJson: () => void;
  onClearAll: () => void;
  onReplayTutorial: () => void;
  importBtnRef: React.RefObject<HTMLButtonElement | null>;
}

export function SettingsModal({
  isOpen,
  isBlockedByChildModal = false,
  workoutCount,
  importStatusBanner,
  onDismissImportStatus,
  onClose,
  onSelectImportFile,
  onExportJson,
  onClearAll,
  onReplayTutorial,
  importBtnRef,
}: SettingsModalProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      if (overlayRef.current) overlayRef.current.scrollTop = 0;
      requestAnimationFrame(() => {
        closeBtnRef.current?.focus({ preventScroll: true });
      });
    }

    if (isBlockedByChildModal) {
      return;
    }

    const handleEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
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

    window.addEventListener('keydown', handleEscape);
    window.addEventListener('wheel', handleScrollBlock, { passive: false });
    window.addEventListener('touchmove', handleScrollBlock, { passive: false });

    return () => {
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('wheel', handleScrollBlock);
      window.removeEventListener('touchmove', handleScrollBlock);
    };
  }, [isBlockedByChildModal, isOpen, onClose]);

  return (
    <div
      ref={overlayRef}
      id="settingsModal"
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settingsModalTitle"
      hidden={!isOpen}
      aria-hidden={isBlockedByChildModal ? true : undefined}
      {...(isBlockedByChildModal ? { inert: true as unknown as boolean } : {})}
    >
      <div className="modal-backdrop" data-close-settings-modal onClick={onClose} />
      <div ref={dialogRef} className="modal-dialog settings-modal-dialog">
        <div className="modal-header">
          <div>
            <h2 id="settingsModalTitle" className="modal-title">
              設定・データ管理
            </h2>
            <p className="modal-subtitle">データのバックアップ・復元や初期化を行えます。</p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            id="closeSettingsModalBtn"
            className="modal-close-btn"
            aria-label="閉じる"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="import-summary-box">
          <div className="import-summary-stat">
            <span className="import-summary-label">保存中の記録</span>
            <strong className="import-summary-value">{workoutCount} 件</strong>
          </div>
        </div>

        <div className="modal-section">
          <span className="modal-section-label">バックアップ・復元（JSON）</span>
          <div className="settings-action-list">
            <div className="settings-action-item">
              <div className="settings-action-info">
                <div className="settings-action-title">JSON出力</div>
                <p className="settings-action-desc">
                  記録・よく使う種目・タイマー設定をJSONファイルに保存します。
                </p>
              </div>
              <button type="button" id="exportJsonBtn" className="btn-secondary-sm" onClick={onExportJson}>
                JSON出力
              </button>
            </div>

            <div className="settings-action-item">
              <div className="settings-action-info">
                <div className="settings-action-title">JSONを読み込む</div>
                <p className="settings-action-desc">
                  バックアップJSONから記録を追加または上書き復元します。
                </p>
              </div>
              <button
                ref={importBtnRef}
                type="button"
                id="importJsonBtn"
                className="btn-secondary-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                JSONを読み込む
              </button>
              <input
                ref={fileInputRef}
                type="file"
                id="importJsonFileInput"
                accept=".json,application/json"
                hidden
                onChange={(ev) => {
                  const file = ev.target.files?.[0];
                  ev.target.value = '';
                  if (file) {
                    onSelectImportFile(file);
                  }
                }}
              />
            </div>
          </div>

          <div
            id="settingsImportStatus"
            className={`import-status-banner${importStatusBanner ? ` is-${importStatusBanner.level}` : ''}`}
            role="status"
            aria-live="polite"
            hidden={!importStatusBanner}
          >
            {importStatusBanner ? (
              <>
                <div className="import-status-content">
                  <div className="import-status-title">{importStatusBanner.title}</div>
                  {importStatusBanner.details ? (
                    <div className="import-status-details">{importStatusBanner.details}</div>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="import-status-close"
                  data-dismiss-import-status
                  aria-label="通知を閉じる"
                  onClick={onDismissImportStatus}
                >
                  ×
                </button>
              </>
            ) : null}
          </div>
        </div>

        <div className="modal-section">
          <span className="modal-section-label">ヘルプ・ガイド</span>
          <div className="settings-action-list">
            <div className="settings-action-item">
              <div className="settings-action-info">
                <div className="settings-action-title">使い方チュートリアル</div>
                <p className="settings-action-desc">
                  記録・成長グラフ・部位バランス・履歴の使い方をステップ形式で再確認できます。
                </p>
              </div>
              <button
                type="button"
                id="replayTutorialBtn"
                className="btn-secondary-sm"
                onClick={onReplayTutorial}
              >
                チュートリアルを見る
              </button>
            </div>
          </div>
        </div>

        <div className="modal-section settings-danger-section">
          <span className="modal-section-label">データの初期化</span>
          <div className="settings-action-item is-danger">
            <div className="settings-action-info">
              <div className="settings-action-title">全データを削除</div>
              <p className="settings-action-desc">
                保存されているすべてのトレーニング記録を削除します（元に戻せません）。
              </p>
            </div>
            <button
              type="button"
              id="clearAllBtn"
              className="btn-danger-sm"
              disabled={workoutCount === 0}
              onClick={onClearAll}
            >
              全データを削除
            </button>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" id="doneSettingsModalBtn" className="btn-primary-sm" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
