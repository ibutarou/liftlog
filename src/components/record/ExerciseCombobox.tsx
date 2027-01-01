'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CheckIcon, ChevronDownIcon } from '@/components/icons/UiIcons';
import { normalizeExerciseName, normalizeForSearch } from '@/lib/calculations';
import { BODY_PARTS, EXERCISE_GROUPS, EXERCISE_GROUP_MAP } from '@/lib/constants';
import type { ExerciseGroup, ExercisePresetsMap, WorkoutRecord } from '@/types/workout';

interface ExerciseOption {
  name: string;
  normalized: string;
  searchKey: string;
  group: 'current' | 'other';
  bodyPart: ExerciseGroup;
  isPreset: boolean;
}

interface ExerciseComboboxProps {
  submitLabel?: '開始' | '変更';
  restrictKind?: 'strength' | 'cardio';
  inputRef: React.RefObject<HTMLInputElement | null>;
  value: string;
  selectedBodyPart: ExerciseGroup;
  exercisePresets: ExercisePresetsMap;
  workouts: ReadonlyArray<WorkoutRecord>;
  onChange: (value: string) => void;
  onSelectOption: (name: string, bodyPart: ExerciseGroup) => void;
}

export function ExerciseCombobox({
  submitLabel,
  restrictKind,
  inputRef,
  value,
  selectedBodyPart,
  exercisePresets,
  workouts,
  onChange,
  onSelectOption,
}: ExerciseComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showAllOnOpen, setShowAllOnOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listboxId = 'exerciseSuggestionsList';
  const optionIdPrefix = useId();

  const allOptions = useMemo<ExerciseOption[]>(() => {
    const seen = new Set<string>();
    const options: ExerciseOption[] = [];

    const appendPartOptions = (partId: ExerciseGroup, group: 'current' | 'other') => {
      const kindKey = partId === 'cardio' ? 'cardio' : 'strength';
      const partObj = EXERCISE_GROUP_MAP[partId];
      const presetList = Array.isArray(exercisePresets[partId])
        ? exercisePresets[partId]
        : partObj
        ? partObj.presets
        : [];

      for (const presetName of presetList) {
        const trimmed = presetName.trim();
        const norm = normalizeExerciseName(trimmed);
        const dedupKey = `${kindKey}:${norm}`;
        if (!norm || seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        options.push({
          name: trimmed,
          normalized: norm,
          searchKey: normalizeForSearch(trimmed),
          group,
          bodyPart: partId,
          isPreset: true,
        });
      }

      for (const w of workouts) {
        if ((w.kind === 'cardio' ? 'cardio' : w.bodyPart) !== partId || !w.exerciseName) continue;
        const trimmed = w.exerciseName.trim();
        const norm = normalizeExerciseName(trimmed);
        const dedupKey = `${kindKey}:${norm}`;
        if (!norm || seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        options.push({
          name: trimmed,
          normalized: norm,
          searchKey: normalizeForSearch(trimmed),
          group,
          bodyPart: partId,
          isPreset: false,
        });
      }
    };

    appendPartOptions(selectedBodyPart, 'current');
    if (restrictKind === 'cardio') return options;
    const otherGroups = restrictKind === 'strength' ? BODY_PARTS : EXERCISE_GROUPS;
    for (const part of otherGroups) {
      if (part.id !== selectedBodyPart) {
        appendPartOptions(part.id, 'other');
      }
    }

    return options;
  }, [exercisePresets, restrictKind, selectedBodyPart, workouts]);

  const normalizedQuery = normalizeExerciseName(value);
  const searchQuery = normalizeForSearch(value);
  const exactMatch = normalizedQuery !== '' && allOptions.some((opt) => opt.normalized === normalizedQuery);
  const shouldShowAll = showAllOnOpen || searchQuery === '' || exactMatch;

  const filteredOptions = useMemo(() => {
    if (shouldShowAll) return allOptions;
    return allOptions.filter((opt) => opt.searchKey.includes(searchQuery));
  }, [allOptions, searchQuery, shouldShowAll]);

  const currentGroupOptions = useMemo(
    () => filteredOptions.filter((opt) => opt.group === 'current'),
    [filteredOptions]
  );
  const otherGroupOptions = useMemo(
    () => filteredOptions.filter((opt) => opt.group === 'other'),
    [filteredOptions]
  );

  // Ordered flat list matching visual render order for keyboard Arrow/Enter navigation
  const flatVisibleOptions = useMemo(
    () => [...currentGroupOptions, ...otherGroupOptions],
    [currentGroupOptions, otherGroupOptions]
  );

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [isOpen, normalizedQuery, selectedBodyPart]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDownOutside = (ev: PointerEvent) => {
      if (!(ev.target instanceof Node)) return;
      if (containerRef.current && !containerRef.current.contains(ev.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [isOpen]);

  const commitSelection = (name: string, bodyPart: ExerciseGroup) => {
    onSelectOption(name, bodyPart);
    setIsOpen(false);
    setShowAllOnOpen(false);
    setHighlightedIndex(-1);
  };

  const submitTypedExercise = () => {
    const exact = allOptions.find((option) => option.normalized === normalizeExerciseName(value));
    commitSelection(value.trim(), exact?.bodyPart ?? selectedBodyPart);
  };

  const handleInputKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setShowAllOnOpen(true);
        setHighlightedIndex(flatVisibleOptions.length > 0 ? 0 : -1);
        return;
      }
      if (flatVisibleOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % flatVisibleOptions.length);
      }
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setShowAllOnOpen(true);
        setHighlightedIndex(flatVisibleOptions.length > 0 ? flatVisibleOptions.length - 1 : -1);
        return;
      }
      if (flatVisibleOptions.length > 0) {
        setHighlightedIndex((prev) => (prev <= 0 ? flatVisibleOptions.length - 1 : prev - 1));
      }
    } else if (ev.key === 'Enter') {
      if (ev.nativeEvent.isComposing || ev.keyCode === 229) return;
      if (isOpen && highlightedIndex >= 0 && flatVisibleOptions[highlightedIndex]) {
        ev.preventDefault();
        const targetOpt = flatVisibleOptions[highlightedIndex];
        commitSelection(targetOpt.name, targetOpt.bodyPart);
      } else if (submitLabel && value.trim()) {
        ev.preventDefault();
        submitTypedExercise();
      }
    } else if (ev.key === 'Escape') {
      if (isOpen) {
        ev.preventDefault();
        setIsOpen(false);
      }
    } else if (ev.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const selectedPartLabel = EXERCISE_GROUP_MAP[selectedBodyPart]?.label || '';
  const activeOptionId =
    isOpen && highlightedIndex >= 0 && flatVisibleOptions[highlightedIndex]
      ? `${optionIdPrefix}-opt-${highlightedIndex}`
      : undefined;

  const renderOption = (opt: ExerciseOption, flatIdx: number) => {
    const partMeta = EXERCISE_GROUP_MAP[opt.bodyPart];
    const isSelected = normalizedQuery !== '' && opt.normalized === normalizedQuery;
    const isHighlighted = flatIdx === highlightedIndex;
    const badgeLabel = opt.group === 'current' ? (opt.isPreset ? 'よく使う' : '履歴') : partMeta?.label || '';

    return (
      <button
        key={`${opt.group}-${opt.bodyPart}-${opt.normalized}`}
        id={`${optionIdPrefix}-opt-${flatIdx}`}
        type="button"
        role="option"
        aria-selected={isSelected}
        className={`exercise-combo-option${isSelected ? ' is-selected' : ''}${isHighlighted ? ' is-highlighted' : ''}`}
        onMouseDown={(ev) => ev.preventDefault()}
        onMouseEnter={() => setHighlightedIndex(flatIdx)}
        onClick={() => commitSelection(opt.name, opt.bodyPart)}
      >
        <span className="exercise-combo-option-main">
          <span
            className={`part-dot${opt.bodyPart === 'cardio' ? ' is-cardio-dot' : ''}`}
            style={opt.bodyPart === 'cardio' ? undefined : { background: partMeta ? partMeta.color : '#64748b' }}
          />
          <span className="exercise-combo-option-name">{opt.name}</span>
        </span>
        <span className="exercise-combo-option-meta">
          {badgeLabel ? <span className="exercise-combo-badge">{badgeLabel}</span> : null}
          {isSelected ? (
            <span className="exercise-combo-check" aria-hidden="true">
              <CheckIcon />
            </span>
          ) : null}
        </span>
      </button>
    );
  };

  return (
    <div ref={containerRef} className={`exercise-combobox-wrap${isOpen ? ' is-open' : ''}`}>
      <div className="exercise-combobox-box">
        <input
          ref={inputRef}
          id="inputExercise"
          type="text"
          className="exercise-combobox-input"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          placeholder="種目名を入力・検索..."
          autoComplete="off"
          enterKeyHint={submitLabel ? 'go' : 'done'}
          required
          value={value}
          onFocus={() => {
            setIsOpen(true);
            setShowAllOnOpen(true);
          }}
          onClick={() => {
            if (!isOpen) {
              setIsOpen(true);
              setShowAllOnOpen(true);
            }
          }}
          onKeyDown={handleInputKeyDown}
          onChange={(ev) => {
            onChange(ev.target.value);
            setIsOpen(true);
            setShowAllOnOpen(false);
          }}
        />
        {value.trim() !== '' ? (
          <button
            type="button"
            id="exerciseComboboxClearBtn"
            className="exercise-combo-clear-btn"
            aria-label="種目名をクリア"
            title="クリア"
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => {
              onChange('');
              setIsOpen(true);
              setShowAllOnOpen(true);
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        ) : null}
        {submitLabel && value.trim() ? (
          <button type="button" className="btn-primary-sm start-exercise" onClick={submitTypedExercise}>
            {submitLabel}
          </button>
        ) : null}
        <button
          type="button"
          id="exerciseComboboxToggleBtn"
          className={`exercise-combo-toggle-btn${isOpen ? ' is-open' : ''}`}
          aria-label={isOpen ? '種目候補を閉じる' : '種目候補から選ぶ'}
          aria-expanded={isOpen}
          aria-controls={listboxId}
          onMouseDown={(ev) => ev.preventDefault()}
          onClick={() => {
            setIsOpen((prev) => {
              const next = !prev;
              if (next) setShowAllOnOpen(true);
              return next;
            });
            inputRef.current?.focus();
          }}
        >
          <span className="exercise-combo-toggle-label">候補</span>
          <span className="exercise-combo-toggle-icon" aria-hidden="true">
            <ChevronDownIcon />
          </span>
        </button>
      </div>

      {isOpen ? (
        <div id={listboxId} className="exercise-combobox-menu" role="listbox" aria-label="種目候補">
          {flatVisibleOptions.length === 0 ? (
            <button
              type="button"
              className="exercise-combo-empty-btn"
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => {
                if (submitLabel && value.trim()) {
                  submitTypedExercise();
                  return;
                }
                setIsOpen(false);
                inputRef.current?.focus();
              }}
            >
              {value.trim()
                ? `「${value.trim()}」を新しい種目として${submitLabel ?? '入力'}`
                : '候補がありません。そのまま種目名を入力できます'}
            </button>
          ) : (
            <>
              {currentGroupOptions.length > 0 ? (
                <div className="exercise-combo-group">
                  <div className="exercise-combo-group-label">{selectedPartLabel}の種目</div>
                  {currentGroupOptions.map((opt, idx) => renderOption(opt, idx))}
                </div>
              ) : null}
              {otherGroupOptions.length > 0 ? (
                <div className="exercise-combo-group">
                  <div className="exercise-combo-group-label">
                    {restrictKind === 'strength' ? '他の部位の種目' : '他のカテゴリの種目'}
                  </div>
                  {otherGroupOptions.map((opt, idx) => renderOption(opt, currentGroupOptions.length + idx))}
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
