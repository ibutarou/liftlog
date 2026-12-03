'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeExerciseName } from '@/lib/calculations';
import { BODY_PARTS, BODY_PART_MAP } from '@/lib/constants';
import type { BodyPartId, ExercisePresetsMap, Workout } from '@/types/workout';

interface PresetEditorModalProps {
  isOpen: boolean;
  initialBodyPart: BodyPartId;
  exercisePresets: ExercisePresetsMap;
  workouts: ReadonlyArray<Workout>;
  onClose: () => void;
  onAddPreset: (part: BodyPartId, name: string) => void;
  onRemovePreset: (part: BodyPartId, name: string) => void;
  onResetPart: (part: BodyPartId) => void;
}

export function PresetEditorModal({
  isOpen,
  initialBodyPart,
  exercisePresets,
  workouts,
  onClose,
  onAddPreset,
  onRemovePreset,
  onResetPart,
}: PresetEditorModalProps) {
  const [modalPart, setModalPart] = useState<BodyPartId>(initialBodyPart);
  const [newName, setNewName] = useState('');
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setModalPart(initialBodyPart);
    setNewName('');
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
      inputRef.current?.focus({ preventScroll: true });
    });

    return () => {
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('wheel', handleScrollBlock);
      window.removeEventListener('touchmove', handleScrollBlock);
    };
  }, [initialBodyPart, isOpen, onClose]);

  const targetPart = BODY_PART_MAP[modalPart] ? modalPart : 'chest';
  const partObj = BODY_PART_MAP[targetPart];
  const currentPresets = Array.isArray(exercisePresets[targetPart])
    ? exercisePresets[targetPart]
    : [...partObj.presets];

  const historyCandidates = useMemo(() => {
    const presetKeys = new Set(currentPresets.map((n) => normalizeExerciseName(n)));
    const recorded: string[] = [];
    const seen = new Set<string>();
    for (const w of workouts) {
      if (w.bodyPart !== targetPart || !w.exerciseName) continue;
      const key = normalizeExerciseName(w.exerciseName);
      if (!presetKeys.has(key) && !seen.has(key)) {
        seen.add(key);
        recorded.push(w.exerciseName.trim());
      }
    }
    return recorded.slice(0, 6);
  }, [currentPresets, targetPart, workouts]);

  const submitAdd = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    onAddPreset(targetPart, trimmed);
    setNewName('');
    inputRef.current?.focus();
  };

  return (
    <div
      ref={overlayRef}
      id="presetEditorModal"
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="presetModalTitle"
      hidden={!isOpen}
    >
      <div className="modal-backdrop" data-close-preset-modal onClick={onClose} />
      <div ref={dialogRef} className="modal-dialog">
        <div className="modal-header">
          <div>
            <h2 id="presetModalTitle" className="modal-title">
              よく使う種目を編集
            </h2>
            <p className="modal-subtitle">
              種目入力欄の下に表示されるショートカットを部位ごとに管理できます。
            </p>
          </div>
          <button
            type="button"
            id="closePresetModalBtn"
            className="modal-close-btn"
            aria-label="閉じる"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div id="presetModalPartTabs" className="modal-part-tabs" role="tablist" aria-label="編集する部位を選択">
          {BODY_PARTS.map((part) => {
            const selected = part.id === targetPart;
            return (
              <button
                key={part.id}
                type="button"
                className={`part-pill${selected ? ' is-selected' : ''}`}
                data-modal-part={part.id}
                role="tab"
                aria-selected={selected}
                style={{ '--part-color': part.color } as React.CSSProperties}
                onClick={() => setModalPart(part.id)}
              >
                <span className="part-dot" style={{ background: part.color }} />
                <span>{part.label}</span>
              </button>
            );
          })}
        </div>

        <div className="modal-section">
          <div className="modal-section-head">
            <span id="presetModalPartLabel" className="modal-section-label">
              表示中の種目（{partObj.label}）
            </span>
            <span id="presetModalCount" className="muted-badge">
              {currentPresets.length} 件
            </span>
          </div>
          <div id="presetModalChips" className="preset-chips modal-chips-box">
            {currentPresets.length === 0 ? (
              <span className="preset-empty-hint">表示中の種目はありません。下の欄から追加してください。</span>
            ) : (
              currentPresets.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="chip-btn is-editable"
                  data-remove-preset={name}
                  aria-label={`${name}をショートカットから削除`}
                  onClick={() => onRemovePreset(targetPart, name)}
                >
                  <span>{name}</span>
                  <span className="chip-remove-icon" aria-hidden="true">
                    ×
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="modal-section">
          <label htmlFor="newPresetInput" className="modal-section-label">
            種目を追加
          </label>
          <div className="preset-add-row">
            <input
              ref={inputRef}
              id="newPresetInput"
              type="text"
              className="field-input preset-add-input"
              placeholder="追加したい種目名を入力"
              maxLength={40}
              value={newName}
              onChange={(ev) => setNewName(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && !ev.nativeEvent.isComposing) {
                  ev.preventDefault();
                  submitAdd(newName);
                }
              }}
            />
            <button type="button" id="addPresetBtn" className="btn-primary-sm" onClick={() => submitAdd(newName)}>
              追加
            </button>
          </div>
        </div>

        <div id="presetFromHistoryRow" className="preset-from-history" hidden={historyCandidates.length === 0}>
          {historyCandidates.length > 0 ? (
            <>
              <span className="preset-from-history-label">履歴から追加：</span>
              <div className="preset-from-history-chips">
                {historyCandidates.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className="chip-btn is-suggestion"
                    data-add-history-preset={name}
                    onClick={() => onAddPreset(targetPart, name)}
                  >
                    ＋ {name}
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>

        <div className="modal-footer">
          <button type="button" id="resetPresetsBtn" className="btn-ghost-sm" onClick={() => onResetPart(targetPart)}>
            この部位を初期値に戻す
          </button>
          <button type="button" id="donePresetEditBtn" className="btn-primary-sm" onClick={onClose}>
            完了
          </button>
        </div>
      </div>
    </div>
  );
}
