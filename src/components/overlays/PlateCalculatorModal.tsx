'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { PlateDiscIcon } from '@/components/icons/UiIcons';
import { PLATE_CONFIG } from '@/lib/constants';
import {
  calculatePlateBreakdown,
  formatPlateWeight,
  stepPlateWeightValue,
  toCentiKg,
} from '@/lib/plateCalculator';
import type { PlateCalculatorPrefs } from '@/types/workout';

interface PlateCalculatorModalProps {
  isOpen: boolean;
  targetSetIndex: number;
  initialWeight: string;
  prefs: PlateCalculatorPrefs;
  isDefaultPlates: boolean;
  onChangeBarWeight: (barWeightKg: number) => void;
  onTogglePlate: (plateWeightKg: number) => void;
  onResetPlatePrefs: () => void;
  onApplyWeight: (setIdx: number, weightValue: string) => void;
  onClose: () => void;
}

const MAX_VISUAL_DISCS = 14;

function getPlateVariantClass(weightKg: number): string {
  const centi = toCentiKg(weightKg);
  if (centi === 2500) return 'is-plate-25';
  if (centi === 2000) return 'is-plate-20';
  if (centi === 1500) return 'is-plate-15';
  if (centi === 1000) return 'is-plate-10';
  if (centi === 500) return 'is-plate-5';
  if (centi === 250) return 'is-plate-2-5';
  if (centi === 125) return 'is-plate-1-25';
  return 'is-plate-5';
}

export function PlateCalculatorModal({
  isOpen,
  targetSetIndex,
  initialWeight,
  prefs,
  isDefaultPlates,
  onChangeBarWeight,
  onTogglePlate,
  onResetPlatePrefs,
  onApplyWeight,
  onClose,
}: PlateCalculatorModalProps) {
  const [weightInput, setWeightInput] = useState(initialWeight);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setWeightInput(initialWeight);
    if (overlayRef.current) overlayRef.current.scrollTop = 0;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;

    const handleEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };

    const handleScrollBlock = (ev: Event) => {
      const dialog = dialogRef.current;
      const scrollEl = scrollRef.current;
      if (!dialog || !(ev.target instanceof Node) || !dialog.contains(ev.target)) {
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (ev.target instanceof HTMLElement) {
        const sleeve = ev.target.closest('.plate-barbell-sleeve');
        if (sleeve && sleeve.scrollWidth > sleeve.clientWidth + 1) {
          return;
        }
      }
      if (!scrollEl || scrollEl.scrollHeight <= scrollEl.clientHeight + 1) {
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (ev.type === 'wheel' && ev instanceof WheelEvent) {
        const atTop = scrollEl.scrollTop <= 0 && ev.deltaY < 0;
        const atBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1 && ev.deltaY > 0;
        if (atTop || atBottom) {
          if (ev.cancelable) ev.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', handleEscape);
    window.addEventListener('wheel', handleScrollBlock, { passive: false });
    window.addEventListener('touchmove', handleScrollBlock, { passive: false });

    requestAnimationFrame(() => {
      closeBtnRef.current?.focus({ preventScroll: true });
    });

    return () => {
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('wheel', handleScrollBlock);
      window.removeEventListener('touchmove', handleScrollBlock);
    };
  }, [initialWeight, isOpen, onClose]);

  const trimmedInput = weightInput.trim();
  const isInputEmpty = trimmedInput === '';
  const parsedInput = isInputEmpty ? NaN : Number(trimmedInput);
  const isValidNonNegative = !isInputEmpty && Number.isFinite(parsedInput) && parsedInput >= 0;

  const result = useMemo(
    () =>
      calculatePlateBreakdown({
        targetWeightKg: isValidNonNegative ? parsedInput : 0,
        barWeightKg: prefs.barWeightKg,
        availablePlatesKg: prefs.enabledPlatesKg,
      }),
    [isValidNonNegative, parsedInput, prefs.barWeightKg, prefs.enabledPlatesKg]
  );

  const visualDiscs = useMemo(() => {
    const discs: Array<{ weightKg: number; key: string }> = [];
    for (const item of result.plates) {
      for (let i = 0; i < item.count; i += 1) {
        if (discs.length >= MAX_VISUAL_DISCS) {
          return { discs, overflowCount: totalPlateCount(result.plates) - discs.length };
        }
        discs.push({ weightKg: item.weightKg, key: `${item.weightKg}_${i}` });
      }
    }
    return { discs, overflowCount: 0 };
  }, [result.plates]);

  const handleStep = (deltaKg: number) => {
    setWeightInput((prev) => stepPlateWeightValue(prev, deltaKg));
  };

  const handleSnapToAchieved = () => {
    setWeightInput(formatPlateWeight(result.achievedTotalKg));
  };

  const handleApply = () => {
    if (!isValidNonNegative) return;
    const formatted = formatPlateWeight(parsedInput);
    onApplyWeight(targetSetIndex, formatted);
  };

  const enabledPlateSet = useMemo(
    () => new Set(prefs.enabledPlatesKg.map((w) => toCentiKg(w))),
    [prefs.enabledPlatesKg]
  );

  return (
    <div
      ref={overlayRef}
      id="plateCalcModal"
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plateCalcModalTitle"
      hidden={!isOpen}
    >
      <div className="modal-backdrop" data-close-plate-modal onClick={onClose} />
      <div ref={dialogRef} className="modal-dialog plate-modal-dialog">
        <div ref={scrollRef} className="plate-modal-scroll">
          <div className="modal-header">
          <div>
            <div className="plate-title-row">
              <span className="plate-title-icon" aria-hidden="true">
                <PlateDiscIcon />
              </span>
              <h2 id="plateCalcModalTitle" className="modal-title">
                プレート換算
              </h2>
              <span className="plate-set-pill">SET {targetSetIndex + 1}</span>
            </div>
            <p className="modal-subtitle">目標重量から片側に付けるプレート枚数を計算します。</p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            id="closePlateCalcModalBtn"
            className="modal-close-btn"
            aria-label="閉じる"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="plate-weight-section">
          <div className="plate-weight-label-row">
            <label htmlFor="plateCalcWeightInput" className="modal-section-label">
              目標重量（両側＋バー合計）
            </label>
            <span className="plate-unit-note">2.5kg刻みで微調整可</span>
          </div>

          <div className="plate-weight-stepper">
            <button
              type="button"
              className="plate-step-btn"
              data-plate-step="-2.5"
              aria-label="目標重量を2.5kg減らす"
              onClick={() => handleStep(-2.5)}
            >
              −2.5
            </button>
            <div className="plate-weight-input-wrap">
              <input
                id="plateCalcWeightInput"
                type="number"
                inputMode="decimal"
                step="0.5"
                min="0"
                className="plate-weight-input"
                value={weightInput}
                placeholder="0"
                aria-label="目標重量 (kg)"
                onChange={(ev) => setWeightInput(ev.target.value)}
              />
              <span className="plate-weight-unit">kg</span>
            </div>
            <button
              type="button"
              className="plate-step-btn"
              data-plate-step="2.5"
              aria-label="目標重量を2.5kg増やす"
              onClick={() => handleStep(2.5)}
            >
              ＋2.5
            </button>
          </div>

          <div className="plate-quick-adjust-row">
            {[-10, -5, 5, 10].map((delta) => (
              <button
                key={delta}
                type="button"
                className="plate-quick-btn"
                data-plate-quick={delta}
                onClick={() => handleStep(delta)}
              >
                {delta > 0 ? `＋${delta}kg` : `−${Math.abs(delta)}kg`}
              </button>
            ))}
          </div>
        </div>

        <div className="plate-result-card" aria-live="polite">
          <div className="plate-result-metrics">
            <div className="plate-metric-item">
              <span className="plate-metric-label">バー</span>
              <strong className="plate-metric-val">{formatPlateWeight(result.barWeightKg)}kg</strong>
            </div>
            <div className="plate-metric-item is-highlight">
              <span className="plate-metric-label">片側プレート</span>
              <strong className="plate-metric-val">
                {result.status === 'zero_or_negative'
                  ? '0kg'
                  : `${formatPlateWeight(result.perSidePlateKg)}kg`}
              </strong>
            </div>
            <div className="plate-metric-item">
              <span className="plate-metric-label">構成合計</span>
              <strong className="plate-metric-val" data-plate-achieved-total>
                {result.status === 'zero_or_negative'
                  ? '—'
                  : `${formatPlateWeight(result.achievedTotalKg)}kg`}
              </strong>
            </div>
          </div>

          <div className="plate-barbell-diagram" aria-label="片側バーベルのプレート配置イメージ">
            <div className="plate-barbell-sleeve">
              <div className="plate-bar-shaft">
                <span>BAR {formatPlateWeight(prefs.barWeightKg)}kg</span>
              </div>
              <div className="plate-bar-collar" aria-hidden="true" />
              {visualDiscs.discs.length === 0 ? (
                <span className="plate-bar-empty-slot">プレートなし</span>
              ) : (
                <div className="plate-discs-stack">
                  {visualDiscs.discs.map((disc) => (
                    <span
                      key={disc.key}
                      className={`plate-disc ${getPlateVariantClass(disc.weightKg)}`}
                      title={`${formatPlateWeight(disc.weightKg)}kg プレート`}
                    >
                      {formatPlateWeight(disc.weightKg)}
                    </span>
                  ))}
                  {visualDiscs.overflowCount > 0 ? (
                    <span className="plate-disc-overflow">+{visualDiscs.overflowCount}</span>
                  ) : null}
                </div>
              )}
              <div className="plate-bar-tip" aria-hidden="true" />
            </div>
          </div>

          {result.plates.length > 0 ? (
            <div className="plate-badge-section">
              <span className="plate-badge-heading">片側あたり（重い順）</span>
              <div className="plate-badge-list" data-plate-badge-list>
                {result.plates.map((item) => (
                  <span
                    key={item.weightKg}
                    className={`plate-badge ${getPlateVariantClass(item.weightKg)}`}
                  >
                    <span className="plate-badge-weight">{formatPlateWeight(item.weightKg)}kg</span>
                    <span className="plate-badge-count">×{item.count}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {result.status === 'zero_or_negative' ? (
            <div className="plate-notice is-info" data-plate-notice="zero_or_negative">
              <p className="plate-notice-text">
                {isInputEmpty
                  ? '目標重量を入力すると、片側に付けるプレート枚数を自動計算します。'
                  : '0kg以下のためプレートは不要です（自重または未設定）。'}
              </p>
            </div>
          ) : null}

          {result.status === 'below_bar' ? (
            <div className="plate-notice is-info" data-plate-notice="below_bar">
              <p className="plate-notice-text">
                目標重量（{formatPlateWeight(result.targetWeightKg)}kg）はバー重量（
                {formatPlateWeight(result.barWeightKg)}kg）より軽いためプレート不要です。
              </p>
              <p className="plate-notice-sub">
                軽量バー（15kg・10kg）やプレートロード式マシン（0kg）は下のプリセットから切り替えできます。
              </p>
            </div>
          ) : null}

          {result.status === 'bar_only' ? (
            <div className="plate-notice is-success" data-plate-notice="bar_only">
              <p className="plate-notice-text">
                バー重量（{formatPlateWeight(result.barWeightKg)}kg）のみで目標重量と一致するためプレート不要です。
              </p>
            </div>
          ) : null}

          {result.status === 'no_plates_enabled' ? (
            <div className="plate-notice is-warning" data-plate-notice="no_plates_enabled">
              <p className="plate-notice-text">
                使用プレートが選択されていません。下の一覧からプレートを1つ以上ONにしてください。
              </p>
            </div>
          ) : null}

          {result.status === 'approximate' ? (
            <div className="plate-notice is-warning" data-plate-notice="approximate">
              <div className="plate-notice-body">
                <p className="plate-notice-text">
                  使用プレートで割り切れないため、最も近い組み合わせを表示しています。
                </p>
                <p className="plate-notice-sub">
                  {result.shortfallKg > 0
                    ? `最も近い構成：合計 ${formatPlateWeight(result.achievedTotalKg)}kg / 残り ${formatPlateWeight(result.shortfallKg)}kg 不足`
                    : `最も近い構成：合計 ${formatPlateWeight(result.achievedTotalKg)}kg / ＋${formatPlateWeight(result.excessKg)}kg 超過`}
                </p>
              </div>
              <button
                type="button"
                className="plate-snap-btn"
                data-plate-snap
                onClick={handleSnapToAchieved}
              >
                {formatPlateWeight(result.achievedTotalKg)}kg に合わせる
              </button>
            </div>
          ) : null}
        </div>

        <div className="modal-section">
          <span className="modal-section-label">バー重量プリセット</span>
          <div className="plate-bar-presets" role="group" aria-label="バー重量プリセット">
            {PLATE_CONFIG.barWeightPresets.map((preset) => {
              const active = toCentiKg(prefs.barWeightKg) === toCentiKg(preset.weightKg);
              return (
                <button
                  key={preset.weightKg}
                  type="button"
                  className={`plate-bar-btn${active ? ' is-active' : ''}`}
                  data-bar-preset={preset.weightKg}
                  aria-pressed={active}
                  onClick={() => onChangeBarWeight(preset.weightKg)}
                >
                  <span className="plate-bar-btn-weight">{preset.label}</span>
                  <span className="plate-bar-btn-desc">{preset.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="modal-section">
          <div className="modal-section-head">
            <span className="modal-section-label">使用するプレート（ON/OFF）</span>
            {!isDefaultPlates ? (
              <button
                type="button"
                className="preset-edit-toggle"
                data-reset-plate-prefs
                onClick={onResetPlatePrefs}
              >
                初期値に戻す
              </button>
            ) : null}
          </div>
          <div className="plate-toggle-list" role="group" aria-label="使用するプレート">
            {PLATE_CONFIG.allPlateWeightsKg.map((weightKg) => {
              const enabled = enabledPlateSet.has(toCentiKg(weightKg));
              const isOnlyLeft = enabled && prefs.enabledPlatesKg.length <= 1;
              return (
                <button
                  key={weightKg}
                  type="button"
                  className={`plate-toggle-chip${enabled ? ' is-enabled' : ''}`}
                  data-plate-toggle={weightKg}
                  aria-pressed={enabled}
                  disabled={isOnlyLeft}
                  title={isOnlyLeft ? '最低1種類のプレートを有効にしておく必要があります' : undefined}
                  onClick={() => onTogglePlate(weightKg)}
                >
                  <span className={`plate-toggle-dot ${getPlateVariantClass(weightKg)}`} aria-hidden="true" />
                  <span>{formatPlateWeight(weightKg)}kg</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" id="cancelPlateCalcBtn" className="btn-ghost-sm" onClick={onClose}>
            閉じる
          </button>
          <button
            type="button"
            id="applyPlateWeightBtn"
            className="btn-primary-sm"
            disabled={!isValidNonNegative}
            onClick={handleApply}
          >
            SET {targetSetIndex + 1} に反映
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}

function totalPlateCount(plates: ReadonlyArray<{ count: number }>): number {
  let sum = 0;
  for (const p of plates) sum += p.count;
  return sum;
}
