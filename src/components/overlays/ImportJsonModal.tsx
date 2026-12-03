'use client';

import { useEffect, useRef, useState } from 'react';
import type { ImportMode, ParseWorkoutsResult } from '@/types/workout';

interface ImportJsonModalProps {
  pendingImport: { fileName: string; parsed: Extract<ParseWorkoutsResult, { ok: true }> } | null;
  currentWorkoutCount: number;
  onClose: () => void;
  onConfirmImport: (mode: ImportMode, includeSettings: boolean) => void;
}

export function ImportJsonModal({
  pendingImport,
  currentWorkoutCount,
  onClose,
  onConfirmImport,
}: ImportJsonModalProps) {
  const isOpen = pendingImport !== null;
  const [mode, setMode] = useState<ImportMode>('merge');
  const [includeSettings, setIncludeSettings] = useState(true);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setMode('merge');
    setIncludeSettings(true);
    if (overlayRef.current) overlayRef.current.scrollTop = 0;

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

    requestAnimationFrame(() => {
      confirmBtnRef.current?.focus({ preventScroll: true });
    });

    return () => {
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('wheel', handleScrollBlock);
      window.removeEventListener('touchmove', handleScrollBlock);
    };
  }, [isOpen, onClose]);

  const parsed = pendingImport?.parsed ?? null;
  const previewReasons = parsed ? parsed.skippedReasons.slice(0, 5) : [];
  const extraReasons = parsed ? parsed.skippedReasons.length - previewReasons.length : 0;
  const settingsLabels: string[] = [];
  if (parsed?.importedPresets) settingsLabels.push('よく使う種目');
  if (parsed?.importedTimerPrefs) settingsLabels.push('タイマー設定');

  return (
    <div
      ref={overlayRef}
      id="importJsonModal"
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="importModalTitle"
      hidden={!isOpen}
    >
      <div className="modal-backdrop" data-close-import-modal onClick={onClose} />
      <div ref={dialogRef} className="modal-dialog import-modal-dialog">
        <div className="modal-header">
          <div>
            <h2 id="importModalTitle" className="modal-title">
              JSONデータの読み込み
            </h2>
            <p id="importModalFileName" className="modal-subtitle">
              {pendingImport ? `ファイル：${pendingImport.fileName}` : ''}
            </p>
          </div>
          <button
            type="button"
            id="closeImportModalBtn"
            className="modal-close-btn"
            aria-label="閉じる"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div id="importModalSummary" className="import-summary-box">
          {parsed ? (
            <>
              <div className="import-summary-stat">
                <span className="import-summary-label">読み込み対象</span>
                <strong className="import-summary-value">{parsed.validCount} 件</strong>
              </div>
              <div className="import-summary-stat">
                <span className="import-summary-label">現在の記録数</span>
                <strong className="import-summary-value">{currentWorkoutCount} 件</strong>
              </div>
            </>
          ) : null}
        </div>

        <div id="importModalWarnings" className="import-skip-details" hidden={!parsed || parsed.skippedCount === 0}>
          {parsed && parsed.skippedCount > 0 ? (
            <>
              <div className="import-warning-title">
                不正・必須項目不足のため {parsed.skippedCount} 件はスキップされます
              </div>
              <ul className="import-skip-list">
                {previewReasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
                {extraReasons > 0 ? <li>…ほか {extraReasons} 件</li> : null}
              </ul>
            </>
          ) : null}
        </div>

        <div className="modal-section">
          <span className="modal-section-label">読み込み方式を選択</span>
          <div className="import-mode-options" role="radiogroup" aria-label="JSON読み込み方式">
            <label className="import-mode-option">
              <input
                type="radio"
                name="importMode"
                value="merge"
                checked={mode === 'merge'}
                onChange={() => setMode('merge')}
              />
              <span className="import-mode-text">
                <span className="import-mode-title">追加・マージ（おすすめ）</span>
                <span className="import-mode-desc">
                  現在の記録を残したまま新しいデータを追加します（同一IDは重複スキップ）。
                </span>
              </span>
            </label>
            <label className="import-mode-option">
              <input
                type="radio"
                name="importMode"
                value="replace"
                checked={mode === 'replace'}
                onChange={() => setMode('replace')}
              />
              <span className="import-mode-text">
                <span className="import-mode-title">上書き置換</span>
                <span className="import-mode-desc">
                  現在の記録をすべて消去し、読み込んだJSONのデータに置き換えます。
                </span>
              </span>
            </label>
          </div>
        </div>

        <div id="importSettingsSection" className="import-settings-section" hidden={!parsed?.hasSettings}>
          <label className="import-settings-check">
            <input
              type="checkbox"
              id="importSettingsCheckbox"
              checked={includeSettings}
              onChange={(ev) => setIncludeSettings(ev.target.checked)}
            />
            <span id="importSettingsLabel">
              {settingsLabels.length > 0
                ? `${settingsLabels.join('・')}も一緒に読み込む`
                : 'よく使う種目・タイマー設定も一緒に読み込む'}
            </span>
          </label>
        </div>

        <div className="modal-footer">
          <button type="button" id="cancelImportModalBtn" className="btn-ghost-sm" onClick={onClose}>
            キャンセル
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            id="confirmImportBtn"
            className="btn-primary-sm"
            onClick={() => onConfirmImport(mode, includeSettings)}
          >
            インポートを実行
          </button>
        </div>
      </div>
    </div>
  );
}
