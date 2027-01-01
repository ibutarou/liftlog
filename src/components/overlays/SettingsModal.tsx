'use client';

import { useRef } from 'react';
import { useModalBehavior } from '@/hooks/useModalBehavior';
import type { ImportStatusBannerState } from '@/types/workout';

interface SettingsModalProps {
  isOpen: boolean;
  isBlockedByChildModal?: boolean;
  workoutCount: number;
  timerAutoStart: boolean;
  onToggleTimerAutoStart: () => void;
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
  timerAutoStart,
  onToggleTimerAutoStart,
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
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useModalBehavior({
    isOpen,
    isBlocked: isBlockedByChildModal,
    overlayRef,
    dialogRef,
    scrollContainerRef: scrollRef,
    initialFocusRef: closeBtnRef,
    onEscape: onClose,
  });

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
      <div ref={dialogRef} className="modal-dialog framed-modal settings-modal-dialog">
        <div className="modal-header">
          <h2 id="settingsModalTitle" className="modal-title">
            設定・データ管理
          </h2>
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

        <div ref={scrollRef} className="modal-body-scroll">
          <div className="import-summary-box">
            <div className="import-summary-stat">
              <span className="import-summary-label">保存中の記録</span>
              <strong className="import-summary-value">{workoutCount} 件</strong>
            </div>
          </div>

          <div className="modal-section">
            <span className="modal-section-label">トレーニング設定</span>
            <div className="settings-action-list">
              <div className="settings-action-item">
                <div className="settings-action-info">
                  <div id="settingsAutoTimerLabel" className="settings-action-title">完了時にタイマー自動開始</div>
                  <p id="settingsAutoTimerDesc" className="settings-action-desc">
                    セット完了（✓）を押すとインターバルタイマーを自動で開始します。
                  </p>
                </div>
                <button
                  type="button"
                  id="settingsAutoTimerToggle"
                  className={`rt-auto-timer-btn${timerAutoStart ? ' is-on' : ''}`}
                  role="switch"
                  aria-checked={timerAutoStart}
                  aria-labelledby="settingsAutoTimerLabel"
                  aria-describedby="settingsAutoTimerDesc"
                  onClick={onToggleTimerAutoStart}
                >
                  <span className="rt-switch-pill" aria-hidden="true">{timerAutoStart ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="modal-section">
            <span className="modal-section-label">バックアップ・復元（JSON）</span>
            <div className="settings-action-list">
              <div className="settings-action-item">
                <div className="settings-action-info">
                  <div className="settings-action-title">JSON出力</div>
                  <p className="settings-action-desc">記録と設定をバックアップ</p>
                </div>
                <button type="button" id="exportJsonBtn" className="btn-secondary-sm" onClick={onExportJson}>
                  出力
                </button>
              </div>

              <div className="settings-action-item">
                <div className="settings-action-info">
                  <div className="settings-action-title">JSON読込</div>
                  <p className="settings-action-desc">ファイルから追加・復元</p>
                </div>
                <button
                  ref={importBtnRef}
                  type="button"
                  id="importJsonBtn"
                  className="btn-secondary-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  読み込む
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
                  <p className="settings-action-desc">主な操作をステップで確認</p>
                </div>
                <button
                  type="button"
                  id="replayTutorialBtn"
                  className="btn-secondary-sm"
                  onClick={onReplayTutorial}
                >
                  見る
                </button>
              </div>
            </div>
          </div>

          <div className="modal-section settings-danger-section">
            <span className="modal-section-label">データの初期化</span>
            <div className="settings-action-item is-danger">
              <div className="settings-action-info">
                <div className="settings-action-title">全データを削除</div>
                <p className="settings-action-desc">すべての記録を初期化（復元不可）</p>
              </div>
              <button
                type="button"
                id="clearAllBtn"
                className="btn-danger-sm"
                disabled={workoutCount === 0}
                onClick={onClearAll}
              >
                全削除
              </button>
            </div>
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
