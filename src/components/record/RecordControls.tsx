import { CheckIcon } from '@/components/icons/UiIcons';

interface RecordStepperProps {
  field: 'weight' | 'reps' | 'kilometers' | 'minutes';
  index: number;
  label: string;
  unit: string;
  step: number;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
  onStep: (direction: 1 | -1) => void;
  onFocus?: () => void;
}

export function RecordStepper({
  field, index, label, unit, step, value, invalid, onChange, onStep, onFocus,
}: RecordStepperProps) {
  const cardio = field === 'kilometers' || field === 'minutes';
  const integer = field === 'minutes' || field === 'reps';
  const stepButton = (direction: 1 | -1) => (
    <button
      type="button"
      className="rt-step-btn"
      data-rt-step-field={field}
      data-rt-step-delta={direction * step}
      data-set-idx={index}
      aria-label={`${label}を${step}${unit}${direction === 1 ? '増やす' : '減らす'}`}
      onClick={() => onStep(direction)}
    >
      {direction === 1 ? '＋' : '−'}
    </button>
  );

  return (
    <div className={`rt-stepper${invalid ? ' is-field-error' : ''}`}>
      {stepButton(-1)}
      <input
        id={cardio ? `cardio-${field}` : undefined}
        type={cardio ? 'text' : 'number'}
        inputMode={integer ? 'numeric' : 'decimal'}
        pattern={integer ? '[0-9]*' : undefined}
        step={cardio ? undefined : integer ? 1 : 0.5}
        min={cardio ? undefined : integer ? 1 : 0}
        className={`rt-stepper-input rt-${field}-input${value.trim() ? ' has-value' : ''}`}
        data-rt-field={field}
        data-set-idx={index}
        value={value}
        placeholder="—"
        aria-label={unit === '回' ? label : `${label}(${unit})`}
        aria-invalid={invalid || undefined}
        aria-describedby={cardio ? (invalid ? 'realtimeError' : 'cardio-measurement-hint') : undefined}
        onFocus={onFocus}
        onKeyDown={(event) => {
          if (integer && ['.', ',', 'e', 'E', '+', '-'].includes(event.key)) event.preventDefault();
        }}
        onChange={(event) => onChange(event.target.value)}
      />
      {stepButton(1)}
    </div>
  );
}

export function CompletionButton({ index, label, completed, invalid, onToggle }: {
  index: number;
  label: string;
  completed: boolean;
  invalid?: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="rt-actions-cell">
      <button
        type="button"
        className={`rt-check-btn${completed ? ' is-checked' : ''}${invalid ? ' is-field-error' : ''}`}
        data-toggle-set-idx={index}
        aria-pressed={completed}
        aria-label={completed ? `${label}の完了を取り消す` : `${label}を完了にする`}
        title={completed ? '完了取り消し' : '完了'}
        onClick={onToggle}
      >
        <CheckIcon />
      </button>
    </div>
  );
}
