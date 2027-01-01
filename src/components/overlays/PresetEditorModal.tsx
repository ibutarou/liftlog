'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useModalBehavior } from '@/hooks/useModalBehavior';
import { normalizeExerciseName } from '@/lib/calculations';
import { EXERCISE_GROUPS, EXERCISE_GROUP_MAP } from '@/lib/constants';
import type { ExerciseGroup, ExercisePresetsMap, WorkoutRecord } from '@/types/workout';

interface PresetEditorModalProps {
  isOpen: boolean;
  initialBodyPart: ExerciseGroup;
  exercisePresets: ExercisePresetsMap;
  workouts: ReadonlyArray<WorkoutRecord>;
  onClose: () => void;
  onAddPreset: (part: ExerciseGroup, name: string) => void;
  onRemovePreset: (part: ExerciseGroup, name: string) => void;
  onResetPart: (part: ExerciseGroup) => void;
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
  const [modalPart, setModalPart] = useState<ExerciseGroup>(initialBodyPart);
  const [newName, setNewName] = useState('');
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setModalPart(initialBodyPart);
    setNewName('');
  }, [initialBodyPart, isOpen]);

  useModalBehavior({
    isOpen,
    overlayRef,
    dialogRef,
    scrollContainerRef: scrollRef,
    initialFocusRef: inputRef,
    touchInitialFocusRef: closeRef,
    onEscape: onClose,
  });

  const targetPart = modalPart;
  const partObj = EXERCISE_GROUP_MAP[targetPart];
  const currentPresets = Array.isArray(exercisePresets[targetPart])
    ? exercisePresets[targetPart]
    : [...partObj.presets];

  const historyCandidates = useMemo(() => {
    const presetKeys = new Set(currentPresets.map((n) => normalizeExerciseName(n)));
    const recorded: string[] = [];
    const seen = new Set<string>();
    for (const w of workouts) {
      if ((w.kind === 'cardio' ? 'cardio' : w.bodyPart) !== targetPart || !w.exerciseName) continue;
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
      <div ref={dialogRef} className="modal-dialog framed-modal">
        <div className="modal-header">
          <h2 id="presetModalTitle" className="modal-title">
            よく使う種目を編集
          </h2>
          <button
            type="button"
            ref={closeRef}
            id="closePresetModalBtn"
            className="modal-close-btn"
            aria-label="閉じる"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div ref={scrollRef} className="modal-body-scroll">
          <div id="presetModalPartTabs" className="modal-part-tabs" role="tablist" aria-label="編集するカテゴリを選択">
            {EXERCISE_GROUPS.map((part) => {
              const selected = part.id === targetPart;
              return (
                <button
                  key={part.id}
                  type="button"
                  className={`part-pill${part.id === 'cardio' ? ' is-cardio' : ''}${selected ? ' is-selected' : ''}`}
                  data-modal-part={part.id}
                  role="tab"
                  aria-selected={selected}
                  style={{ '--part-color': part.color } as React.CSSProperties}
                  onClick={() => setModalPart(part.id)}
                >
                  <span
                    className={`part-dot${part.id === 'cardio' ? ' is-cardio-dot' : ''}`}
                    style={part.id === 'cardio' ? undefined : { background: part.color }}
                  />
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
                    title={name}
                    aria-label={`${name}をショートカットから削除`}
                    onClick={() => onRemovePreset(targetPart, name)}
                  >
                    <span className="chip-label">{name}</span>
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
            <div className="preset-add-row" data-modal-focus-row>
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
                      title={name}
                      onClick={() => onAddPreset(targetPart, name)}
                    >
                      ＋ {name}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" id="resetPresetsBtn" className="btn-ghost-sm" onClick={() => onResetPart(targetPart)}>
            {targetPart === 'cardio' ? '有酸素を初期値に戻す' : 'この部位を初期値に戻す'}
          </button>
          <button type="button" id="donePresetEditBtn" className="btn-primary-sm" onClick={onClose}>
            完了
          </button>
        </div>
      </div>
    </div>
  );
}
