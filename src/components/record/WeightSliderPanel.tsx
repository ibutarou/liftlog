'use client';

import { useEffect, useRef, useState } from 'react';
import { PlateDiscIcon } from '@/components/icons/UiIcons';
import { computeWeightSliderBounds, formatSliderWeight } from '@/lib/calculations';
import { calculatePlateBreakdown, formatPlateCompactSummary } from '@/lib/plateCalculator';
import type { PlateCalculatorPrefs } from '@/types/workout';

interface WeightSliderPanelProps {
  setIndex: number;
  weightValue: string;
  isOpen: boolean;
  platePrefs: PlateCalculatorPrefs;
  onOpenPlateCalc: (idx: number) => void;
  onSliderChange: (idx: number, rawSliderValue: string) => void;
  onStepWeight: (idx: number, delta: number) => void;
  onSetZero: (idx: number) => void;
  onClose: () => void;
}

export function WeightSliderPanel({
  setIndex,
  weightValue,
  isOpen,
  platePrefs,
  onOpenPlateCalc,
  onSliderChange,
  onStepWeight,
  onSetZero,
  onClose,
}: WeightSliderPanelProps) {
  const sliderRef = useRef<HTMLInputElement | null>(null);
  const pointerStateRef = useRef<{
    startWeight: string;
    startX: number;
    moved: boolean;
  } | null>(null);
  const [lockedMax, setLockedMax] = useState<number | null>(null);

  useEffect(() => {
    const clearPointer = () => {
      pointerStateRef.current = null;
    };
    window.addEventListener('pointerup', clearPointer);
    window.addEventListener('pointercancel', clearPointer);
    return () => {
      window.removeEventListener('pointerup', clearPointer);
      window.removeEventListener('pointercancel', clearPointer);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setLockedMax(null);
      return;
    }
    const sliderEl = sliderRef.current;
    if (!sliderEl) return;
    const bounds = computeWeightSliderBounds(weightValue);
    const maxVal = lockedMax ?? bounds.max;
    sliderEl.step = String(bounds.step);
    sliderEl.max = String(maxVal);
    sliderEl.value = String(Math.min(maxVal, bounds.value));
  }, [isOpen, lockedMax, weightValue]);

  const bounds = computeWeightSliderBounds(weightValue);
  const displayMax = lockedMax ?? bounds.max;
  const clampedValue = Math.min(displayMax, bounds.value);
  const isZeroWeight =
    String(weightValue ?? '').trim() !== '' &&
    Number.isFinite(Number(weightValue)) &&
    Number(weightValue) === 0;
  const numericWeight =
    String(weightValue ?? '').trim() !== '' && Number.isFinite(Number(weightValue))
      ? Number(weightValue)
      : 0;
  const plateSummary = isOpen
    ? formatPlateCompactSummary(
        calculatePlateBreakdown({
          targetWeightKg: numericWeight,
          barWeightKg: platePrefs.barWeightKg,
          availablePlatesKg: platePrefs.enabledPlatesKg,
        })
      )
    : '';

  return (
    <div
      id={`weightSliderPanel-${setIndex}`}
      className="rt-weight-slider-panel"
      data-weight-slider-panel={setIndex}
      hidden={!isOpen}
    >
      <div className="rt-slider-head">
        <span className="rt-slider-title">重量スライダー</span>
        <strong className="rt-slider-val" data-slider-val-label={setIndex}>
          {formatSliderWeight(weightValue)} kg
        </strong>
        <button
          type="button"
          className="rt-slider-close-btn"
          data-close-weight-slider={setIndex}
          onClick={onClose}
        >
          閉じる
        </button>
      </div>
      <div className="rt-slider-track-row">
        <span className="rt-slider-bound">0</span>
        <input
          ref={sliderRef}
          type="range"
          className="rt-weight-slider"
          data-weight-slider={setIndex}
          min={0}
          max={displayMax}
          step={bounds.step}
          value={clampedValue}
          aria-label={`${setIndex + 1}セット目の重量スライダー`}
          onPointerDown={(ev) => {
            pointerStateRef.current = {
              startWeight: weightValue,
              startX: Number(ev.clientX) || 0,
              moved: false,
            };
          }}
          onPointerMove={(ev) => {
            if (!pointerStateRef.current) return;
            if (Math.abs((Number(ev.clientX) || 0) - pointerStateRef.current.startX) >= 4) {
              pointerStateRef.current.moved = true;
            }
          }}
          onChange={(ev) => {
            const pState = pointerStateRef.current;
            const nextValNum = Number(ev.currentTarget.value);
            const startNum = pState ? Number(pState.startWeight) : NaN;
            // Guard against accidental single-tap jump to 0kg when slider already holds > 0kg
            if (nextValNum === 0 && Number.isFinite(startNum) && startNum > 0 && pState && !pState.moved) {
              const restoreBounds = computeWeightSliderBounds(pState.startWeight);
              ev.currentTarget.step = String(restoreBounds.step);
              ev.currentTarget.max = String(restoreBounds.max);
              ev.currentTarget.value = String(restoreBounds.value);
              return;
            }
            if (lockedMax === null) {
              setLockedMax(bounds.max);
            }
            onSliderChange(setIndex, ev.currentTarget.value);
          }}
          onPointerUp={() => {
            pointerStateRef.current = null;
            setLockedMax(null);
          }}
        />
        <span className="rt-slider-bound" data-slider-max={setIndex}>
          {displayMax}kg
        </span>
      </div>
      <div className="rt-slider-fine-row">
        <button
          type="button"
          className={`rt-fine-btn is-bodyweight${isZeroWeight ? ' is-active' : ''}`}
          data-rt-set-zero={setIndex}
          aria-label="自重（0kg）に設定"
          title="自重トレーニング（0kg）に設定"
          onClick={() => onSetZero(setIndex)}
        >
          自重
        </button>
        <button
          type="button"
          className="rt-fine-btn"
          data-rt-step-field="weight"
          data-rt-step-delta="-5"
          data-set-idx={setIndex}
          onClick={() => onStepWeight(setIndex, -5)}
        >
          −5
        </button>
        <button
          type="button"
          className="rt-fine-btn"
          data-rt-step-field="weight"
          data-rt-step-delta="-0.5"
          data-set-idx={setIndex}
          onClick={() => onStepWeight(setIndex, -0.5)}
        >
          −0.5
        </button>
        <button
          type="button"
          className="rt-fine-btn"
          data-rt-step-field="weight"
          data-rt-step-delta="0.5"
          data-set-idx={setIndex}
          onClick={() => onStepWeight(setIndex, 0.5)}
        >
          ＋0.5
        </button>
        <button
          type="button"
          className="rt-fine-btn"
          data-rt-step-field="weight"
          data-rt-step-delta="5"
          data-set-idx={setIndex}
          onClick={() => onStepWeight(setIndex, 5)}
        >
          ＋5
        </button>
      </div>
      <button
        type="button"
        className="rt-slider-plate-btn"
        data-open-plate-from-slider={setIndex}
        onClick={() => onOpenPlateCalc(setIndex)}
      >
        <span className="rt-slider-plate-label">
          <PlateDiscIcon />
          <span>片側プレート</span>
        </span>
        <span className="rt-slider-plate-action" aria-hidden="true">
          詳細 ›
        </span>
        <span className="rt-slider-plate-summary">{plateSummary.replaceAll(' + ', ' +\u00a0')}</span>
      </button>
    </div>
  );
}
