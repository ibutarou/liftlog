'use client';

import { CheckIcon, SlidersIcon } from '@/components/icons/UiIcons';
import { WeightSliderPanel } from '@/components/record/WeightSliderPanel';
import { formatWeightDisplay } from '@/lib/calculations';
import { formatNumber } from '@/lib/chartHelpers';
import { REALTIME_CONFIG } from '@/lib/constants';
import type { PlateCalculatorPrefs, PreviousSessionSet, RealtimeSetRow } from '@/types/workout';

interface RealtimeSetRowProps {
  idx: number;
  row: RealtimeSetRow;
  prevSet: PreviousSessionSet | null;
  hasPrevRowValues: boolean;
  canRemove: boolean;
  isSliderOpen: boolean;
  errorField?: 'weight' | 'reps' | 'completed' | null;
  platePrefs: PlateCalculatorPrefs;
  onOpenPlateCalc: (idx: number) => void;
  onToggleSlider: (idx: number) => void;
  onCloseSlider: () => void;
  onFieldChange: (idx: number, field: 'weight' | 'reps', value: string) => void;
  onStepField: (idx: number, field: 'weight' | 'reps', delta: number) => void;
  onSliderChange: (idx: number, rawSliderValue: string) => void;
  onSetZero: (idx: number) => void;
  onCopyPrevSingleField: (idx: number, field: 'weight' | 'reps') => void;
  onInheritPrevRow: (idx: number) => void;
  onToggleCompleted: (idx: number) => void;
  onRemoveSet: (idx: number) => void;
}

export function RealtimeSetRow({
  idx,
  row,
  prevSet,
  hasPrevRowValues,
  canRemove,
  isSliderOpen,
  errorField = null,
  platePrefs,
  onOpenPlateCalc,
  onToggleSlider,
  onCloseSlider,
  onFieldChange,
  onStepField,
  onSliderChange,
  onSetZero,
  onCopyPrevSingleField,
  onInheritPrevRow,
  onToggleCompleted,
  onRemoveSet,
}: RealtimeSetRowProps) {
  const wStep = REALTIME_CONFIG.weightStepKg;
  const rStep = REALTIME_CONFIG.repsStep;
  const hasWeightValue = String(row.weight ?? '').trim() !== '';
  const hasRepsValue = String(row.reps ?? '').trim() !== '';
  const hasRowError = errorField !== null;
  const hasWeightError = errorField === 'weight';
  const hasRepsError = errorField === 'reps';
  const hasCompletedError = errorField === 'completed';

  const handleToggleSliderClick = () => {
    if (!isSliderOpen && typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    onToggleSlider(idx);
  };

  return (
    <div
      className={`rt-set-row${row.completed ? ' is-completed' : ''}${isSliderOpen ? ' is-weight-open' : ''}${hasRowError ? ' is-row-error' : ''}`}
      data-set-idx={idx}
    >
      <div className="rt-set-meta-row">
        <div className="rt-set-meta-left">
          <span className="rt-set-num">{idx + 1}</span>

          <div className="rt-ref-cell">
            {prevSet ? (
              <span className="rt-ref-group">
                <span className="rt-ref-tag">前回</span>
                <button
                  type="button"
                  className="rt-prev-pill"
                  data-copy-prev-weight={idx}
                  disabled={row.completed}
                  title="前回の重量のみコピー"
                  onClick={() => onCopyPrevSingleField(idx, 'weight')}
                >
                  {formatWeightDisplay(prevSet.weight, formatNumber)}
                </button>
                <button
                  type="button"
                  className="rt-prev-pill"
                  data-copy-prev-reps={idx}
                  disabled={row.completed}
                  title="前回の回数のみコピー"
                  onClick={() => onCopyPrevSingleField(idx, 'reps')}
                >
                  {prevSet.reps}回
                </button>
              </span>
            ) : (
              <span className="rt-prev-empty">前回 —</span>
            )}
            {idx > 0 ? (
              <button
                type="button"
                className="rt-inherit-prev-btn"
                data-copy-prev-row={idx}
                disabled={row.completed || !hasPrevRowValues}
                title="1つ前のセットから重量と回数を引き継ぐ"
                onClick={() => onInheritPrevRow(idx)}
              >
                ↑前
              </button>
            ) : null}
          </div>
        </div>

        <div className="rt-remove-cell">
          <button
            type="button"
            className={`rt-slider-toggle-btn${isSliderOpen ? ' is-open' : ''}`}
            data-toggle-weight-slider={idx}
            aria-expanded={isSliderOpen}
            aria-controls={`weightSliderPanel-${idx}`}
            aria-label={isSliderOpen ? `${idx + 1}セット目の重量スライダーを閉じる` : `${idx + 1}セット目の重量スライダーと微調整を開く`}
            title={isSliderOpen ? '重量スライダーを閉じる' : '重量スライダー・微調整'}
            onClick={handleToggleSliderClick}
          >
            <SlidersIcon />
          </button>
          <button
            type="button"
            className="rt-remove-btn"
            data-remove-set-idx={idx}
            aria-label={`${idx + 1}セット目を削除`}
            title="セット削除"
            hidden={!canRemove}
            onClick={() => onRemoveSet(idx)}
          >
            ×
          </button>
        </div>
      </div>

      <div className="rt-field-wrap rt-weight-wrap">
        <div className={`rt-stepper${hasWeightError ? ' is-field-error' : ''}`}>
          <button
            type="button"
            className="rt-step-btn"
            data-rt-step-field="weight"
            data-rt-step-delta={-wStep}
            data-set-idx={idx}
            aria-label={`${idx + 1}セット目の重量を${wStep}kg減らす`}
            onClick={() => onStepField(idx, 'weight', -wStep)}
          >
            −
          </button>
          <input
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0"
            className={`rt-stepper-input rt-weight-input${hasWeightValue ? ' has-value' : ''}`}
            data-rt-field="weight"
            data-set-idx={idx}
            value={row.weight}
            placeholder="—"
            aria-label={`${idx + 1}セット目の重量(kg)`}
            aria-invalid={hasWeightError || undefined}
            onFocus={() => onCloseSlider()}
            onChange={(ev) => onFieldChange(idx, 'weight', ev.target.value)}
          />
          <button
            type="button"
            className="rt-step-btn"
            data-rt-step-field="weight"
            data-rt-step-delta={wStep}
            data-set-idx={idx}
            aria-label={`${idx + 1}セット目の重量を${wStep}kg増やす`}
            onClick={() => onStepField(idx, 'weight', wStep)}
          >
            ＋
          </button>
        </div>
      </div>

      <div className="rt-field-wrap rt-reps-wrap">
        <div className={`rt-stepper${hasRepsError ? ' is-field-error' : ''}`}>
          <button
            type="button"
            className="rt-step-btn"
            data-rt-step-field="reps"
            data-rt-step-delta={-rStep}
            data-set-idx={idx}
            aria-label={`${idx + 1}セット目の回数を${rStep}回減らす`}
            onClick={() => onStepField(idx, 'reps', -rStep)}
          >
            −
          </button>
          <input
            type="number"
            inputMode="numeric"
            pattern="[0-9]*"
            step="1"
            min="1"
            className={`rt-stepper-input rt-reps-input${hasRepsValue ? ' has-value' : ''}`}
            data-rt-field="reps"
            data-set-idx={idx}
            value={row.reps}
            placeholder="—"
            aria-label={`${idx + 1}セット目の回数`}
            aria-invalid={hasRepsError || undefined}
            onFocus={() => onCloseSlider()}
            onKeyDown={(ev) => {
              if (['.', ',', 'e', 'E', '+', '-'].includes(ev.key)) {
                ev.preventDefault();
              }
            }}
            onChange={(ev) => onFieldChange(idx, 'reps', ev.target.value)}
          />
          <button
            type="button"
            className="rt-step-btn"
            data-rt-step-field="reps"
            data-rt-step-delta={rStep}
            data-set-idx={idx}
            aria-label={`${idx + 1}セット目の回数を${rStep}回増やす`}
            onClick={() => onStepField(idx, 'reps', rStep)}
          >
            ＋
          </button>
        </div>
      </div>

      <div className="rt-actions-cell">
        <button
          type="button"
          className={`rt-check-btn${row.completed ? ' is-checked' : ''}${hasCompletedError ? ' is-field-error' : ''}`}
          data-toggle-set-idx={idx}
          aria-pressed={row.completed}
          aria-label={row.completed ? `${idx + 1}セット目の完了を取り消す` : `${idx + 1}セット目を完了にする`}
          title={row.completed ? '完了取り消し' : 'セット完了'}
          onClick={() => onToggleCompleted(idx)}
        >
          <CheckIcon />
        </button>
      </div>

      <WeightSliderPanel
        setIndex={idx}
        weightValue={row.weight}
        isOpen={isSliderOpen}
        platePrefs={platePrefs}
        onOpenPlateCalc={onOpenPlateCalc}
        onSliderChange={onSliderChange}
        onStepWeight={(setIdx, delta) => onStepField(setIdx, 'weight', delta)}
        onSetZero={onSetZero}
        onClose={onCloseSlider}
      />
    </div>
  );
}
