import { useEffect } from 'react';
import { RecordStepper } from '@/components/record/RecordControls';
import {
  CARDIO_STEP_KILOMETERS,
  CARDIO_STEP_MINUTES,
  formatCardioSummary,
  stepCardioValue,
  type CardioDraft,
  type CardioField,
} from '@/lib/cardio';
import { formatShortDate } from '@/lib/chartHelpers';
import type { CardioWorkout } from '@/types/workout';

interface CardioFormProps {
  draft: CardioDraft;
  previous: CardioWorkout | null;
  errorField?: CardioField;
  onChange: (patch: Partial<CardioDraft>) => void;
  onCopyPrevious: () => void;
}

export function CardioForm({ draft, previous, errorField, onChange, onCopyPrevious }: CardioFormProps) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const bar = document.getElementById('realtimeSaveBar');
    const root = document.documentElement;
    if (!viewport || !bar) return;
    const mobile = window.matchMedia('(max-width: 768px)');
    let frame = 0;

    function positionDock() {
      if (!viewport) return;
      const bottom =
        mobile.matches && viewport.scale === 1
          ? Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height)
          : 0;
      root.style.setProperty('--cardio-viewport-bottom', `${bottom}px`);
    }

    function revealFocusedField() {
      positionDock();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const field = document.activeElement;
        if (
          document.body.classList.contains('is-modal-open') ||
          !mobile.matches ||
          !viewport ||
          viewport.scale !== 1 ||
          !bar ||
          !(field instanceof HTMLInputElement) ||
          !field.matches('#cardio-form input')
        ) {
          return;
        }
        const bounds = field.getBoundingClientRect();
        const top = viewport.offsetTop + 8;
        const bottom = bar.getBoundingClientRect().top - 8;
        if (bounds.bottom > bottom) window.scrollBy({ top: bounds.bottom - bottom, behavior: 'instant' });
        else if (bounds.top < top) window.scrollBy({ top: bounds.top - top, behavior: 'instant' });
      });
    }

    viewport.addEventListener('scroll', positionDock);
    viewport.addEventListener('resize', revealFocusedField);
    document.addEventListener('focusin', revealFocusedField);
    revealFocusedField();
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('scroll', positionDock);
      viewport.removeEventListener('resize', revealFocusedField);
      document.removeEventListener('focusin', revealFocusedField);
      root.style.removeProperty('--cardio-viewport-bottom');
    };
  }, []);

  return (
    <div id="cardio-form" className="realtime-form-body">
      {previous && (
        <div className="rt-prev-bar">
          <div className="rt-prev-info">
            <span className="prev-record-badge">前回 {formatShortDate(previous.date)}</span>
            <span className="rt-prev-summary">{formatCardioSummary(previous, { includePace: true })}</span>
          </div>
          <div className="rt-prev-actions">
            <button type="button" className="copy-prev-btn" onClick={onCopyPrevious}>
              前回をコピー
            </button>
          </div>
        </div>
      )}
      <div className="rt-sets-wrap">
        <div className="rt-sets-head cardio-row" aria-hidden="true">
          <span>距離 (km)</span>
          <span>時間 (分)</span>
        </div>
        <div className="rt-sets-list">
          <div className="rt-set-row cardio-row">
            <RecordStepper
              field="kilometers"
              index={0}
              label="距離"
              unit="km"
              step={CARDIO_STEP_KILOMETERS}
              value={draft.kilometers}
              invalid={errorField === 'kilometers'}
              onChange={(kilometers) => onChange({ kilometers })}
              onStep={(direction) =>
                onChange({ kilometers: stepCardioValue('kilometers', draft.kilometers, direction) })
              }
            />
            <RecordStepper
              field="minutes"
              index={0}
              label="時間"
              unit="分"
              step={CARDIO_STEP_MINUTES}
              value={draft.minutes}
              invalid={errorField === 'minutes'}
              onChange={(minutes) => onChange({ minutes })}
              onStep={(direction) =>
                onChange({ minutes: stepCardioValue('minutes', draft.minutes, direction) })
              }
            />
          </div>
        </div>
        <span id="cardio-measurement-hint" className="field-label">
          距離・時間は片方だけでも記録できます（±{CARDIO_STEP_KILOMETERS}km / ±{CARDIO_STEP_MINUTES}分）
        </span>
      </div>
      <div className="field-group rt-memo-group">
        <label htmlFor="realtimeMemo" className="sr-only">
          メモ（任意）
        </label>
        <input
          id="realtimeMemo"
          type="text"
          className="field-input rt-memo-input"
          maxLength={140}
          placeholder="メモ（負荷や体調など）"
          value={draft.memo}
          onChange={(event) => onChange({ memo: event.target.value })}
        />
      </div>
    </div>
  );
}
