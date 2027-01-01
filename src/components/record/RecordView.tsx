'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeftIcon, EmptyDumbbellIcon, PlateDiscIcon, TimerIcon } from '@/components/icons/UiIcons';
import { useSetInputViewport } from '@/hooks/useSetInputViewport';
import type { useCardioRecord } from '@/hooks/useCardioRecord';
import { CardioForm } from '@/components/record/CardioForm';
import { ExerciseCombobox } from '@/components/record/ExerciseCombobox';
import { RealtimeSetRow } from '@/components/record/RealtimeSetRow';
import {
  calculateBodyPartStats,
  calculateVolume,
  filterWorkoutsByPeriod,
  formatWeightDisplay,
  normalizeExerciseName,
  sortWorkoutsNewestFirst,
} from '@/lib/calculations';
import { formatCardioDistance, formatCardioSummary } from '@/lib/cardio';
import { formatNumber, formatShortDate } from '@/lib/chartHelpers';
import { BODY_PARTS, EXERCISE_GROUPS, EXERCISE_GROUP_MAP, REALTIME_CONFIG } from '@/lib/constants';
import type {
  BodyPartId,
  ExerciseGroup,
  ExercisePresetsMap,
  PlateCalculatorPrefs,
  PreviousSessionResult,
  RealtimeFieldError,
  RealtimeSetRow as RealtimeSetRowType,
  Workout,
  WorkoutRecord,
} from '@/types/workout';

interface RecordViewProps {
  isActive: boolean;
  inWorkout: boolean;
  changingFrom: string | null;
  onBeginExerciseChange?: () => void;
  onBack: () => void;
  selectionError: string;
  skipAnimation?: boolean;
  presetModalOpen: boolean;
  presetToggleBtnRef: React.RefObject<HTMLButtonElement | null>;
  plateCalcOpen: boolean;
  plateCalcBtnRef: React.RefObject<HTMLButtonElement | null>;
  platePrefs: PlateCalculatorPrefs;
  onOpenPlateCalc: (setIdx?: number) => void;
  viewRef: (el: HTMLElement | null) => void;
  workouts: ReadonlyArray<WorkoutRecord>;
  strengthWorkouts: ReadonlyArray<Workout>;
  cardio: ReturnType<typeof useCardioRecord>;
  cardioMode: boolean;
  showCardioCategory: boolean;
  exercisePresets: ExercisePresetsMap;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  selectedBodyPart: BodyPartId;
  onSelectCategory: (group: ExerciseGroup) => void;
  exerciseName: string;
  onChangeExerciseName: (value: string) => void;
  onSelectPresetExercise: (name: string, groupOverride?: ExerciseGroup) => void;
  onOpenPresetEditor: () => void;
  memo: string;
  onChangeMemo: (value: string) => void;
  sets: ReadonlyArray<RealtimeSetRowType>;
  activeWeightIdx: number | null;
  setActiveWeightIdx: (idx: number | null) => void;
  fieldError: RealtimeFieldError | null;
  editingId: string | null;
  prevSession: PreviousSessionResult | null;
  progressStats: {
    completedCount: number;
    totalCount: number;
    completedVolume: number;
    bestOneRM: number;
  };
  inputExerciseRef: React.RefObject<HTMLInputElement | null>;
  timerVisible: boolean;
  timerAutoStart: boolean;
  onToggleTimerOpen: () => void;
  onToggleAutoStart: () => void;
  onCopyAllPrevField: (field: 'weight' | 'reps') => void;
  onCopyPrevSingleField: (idx: number, field: 'weight' | 'reps') => void;
  onInheritPrevRow: (idx: number) => void;
  onFieldChange: (idx: number, field: 'weight' | 'reps', value: string) => void;
  onStepField: (idx: number, field: 'weight' | 'reps', delta: number) => void;
  onSliderChange: (idx: number, rawSliderValue: string) => void;
  onSetZero: (idx: number) => void;
  onToggleCompleted: (idx: number) => void;
  onRemoveSet: (idx: number) => void;
  onAddSet: () => void;
  onCancelEdit: () => void;
  onStartEditWorkout: (id: string) => void;
}

const PRESET_MOBILE_INITIAL_COUNT = 5;

export function RecordView({
  isActive,
  inWorkout,
  changingFrom,
  onBeginExerciseChange,
  onBack,
  selectionError,
  skipAnimation = false,
  presetModalOpen,
  presetToggleBtnRef,
  plateCalcOpen,
  plateCalcBtnRef,
  platePrefs,
  onOpenPlateCalc,
  viewRef,
  workouts,
  strengthWorkouts,
  cardio,
  cardioMode,
  showCardioCategory,
  exercisePresets,
  selectedDate,
  onChangeDate,
  selectedBodyPart,
  onSelectCategory,
  exerciseName,
  onChangeExerciseName,
  onSelectPresetExercise,
  onOpenPresetEditor,
  memo,
  onChangeMemo,
  sets,
  activeWeightIdx,
  setActiveWeightIdx,
  fieldError,
  editingId,
  prevSession,
  progressStats,
  inputExerciseRef,
  timerVisible,
  timerAutoStart,
  onToggleTimerOpen,
  onToggleAutoStart,
  onCopyAllPrevField,
  onCopyPrevSingleField,
  onInheritPrevRow,
  onFieldChange,
  onStepField,
  onSliderChange,
  onSetZero,
  onToggleCompleted,
  onRemoveSet,
  onAddSet,
  onCancelEdit,
  onStartEditWorkout,
}: RecordViewProps) {
  const setsListRef = useRef<HTMLDivElement | null>(null);
  const [presetsExpanded, setPresetsExpanded] = useState(false);

  useEffect(() => {
    setPresetsExpanded(false);
  }, [selectedBodyPart, cardioMode]);

  useSetInputViewport(isActive && !cardioMode && changingFrom === null && (inWorkout || !!editingId), activeWeightIdx);

  useEffect(() => {
    if (activeWeightIdx === null) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (!(ev.target instanceof Element)) return;
      if (!ev.target.closest('.rt-set-row.is-weight-open, .timer-input-row')) {
        setActiveWeightIdx(null);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => {
      document.removeEventListener('click', handleClickOutside);
    };
  }, [activeWeightIdx, setActiveWeightIdx]);

  const group = cardioMode ? 'cardio' : selectedBodyPart;
  const partObj = EXERCISE_GROUP_MAP[group];
  const currentPresets = exercisePresets[group];
  const hasPrevious = cardioMode ? Boolean(cardio.previous) : Boolean(prevSession);

  const dayEntries = useMemo(() => {
    if (!selectedDate) return [];
    return sortWorkoutsNewestFirst(workouts.filter((w) => w.date === selectedDate));
  }, [selectedDate, workouts]);

  const stats7 = useMemo(() => {
    return calculateBodyPartStats(strengthWorkouts, 7, new Date());
  }, [strengthWorkouts]);

  const cardioStats = useMemo(() => {
    if (!cardioMode) return null;
    const days = new Set<string>();
    let meters = 0;
    let minutes = 0;
    for (const record of filterWorkoutsByPeriod(workouts, 7, new Date())) {
      if (record.kind !== 'cardio') continue;
      days.add(record.date);
      meters += record.distanceMeters ?? 0;
      minutes += record.durationMinutes ?? 0;
    }
    return { days: days.size, meters, minutes };
  }, [cardioMode, workouts]);

  const trainedPartsCount = stats7.parts.filter((p) => p.sets > 0).length;
  const trimmedExercise = exerciseName.trim();
  const changing = changingFrom !== null;
  const selecting = !inWorkout && !editingId;
  const pickingExercise = selecting || changing;
  const currentNormalizedExercise = normalizeExerciseName(exerciseName);
  const dateLabel = selectedDate ? formatShortDate(selectedDate) : '日付未選択';
  const changeLabel = changingFrom
    ? `「${changingFrom}」の${cardioMode ? '入力内容' : 'セット'}を引き継ぎます`
    : '入力内容を引き継ぎます';
  const sectionProps = {
    id: 'view-record',
    ref: viewRef,
    className: `view-section${isActive ? ' is-active' : ''}${isActive && !skipAnimation ? ' is-fade-in' : ''}`,
    'aria-labelledby': 'record-heading',
    hidden: !isActive,
  };

  return (
    <section {...sectionProps}>
      <div className={inWorkout ? 'workout-layout' : 'record-layout'}>
        <div className="card form-card">
          <div className={inWorkout ? 'workout-header' : 'form-card-header'}>
            {inWorkout && (
              <button
                type="button"
                id="backToExercises"
                className={`workout-back-btn${changing ? ' is-text' : ''}`}
                aria-label={changing ? '種目変更をキャンセル' : '種目選択へ戻る'}
                onClick={onBack}
              >
                {changing ? '戻る' : <ChevronLeftIcon />}
              </button>
            )}
            <div className="workout-header-title-wrap">
              <h1 id="record-heading" className="card-title" tabIndex={-1}>
                {changing ? '種目を変更' : inWorkout ? trimmedExercise : editingId ? '記録を編集' : '種目を選択'}
              </h1>
              {inWorkout ? (
                <div className="workout-sub-row">
                  <p className="card-subtitle">
                    {changing
                      ? changeLabel
                      : `${partObj.label} · ${dateLabel}${!hasPrevious && trimmedExercise ? ' · 初回' : ''}`}
                  </p>
                  {!changing && onBeginExerciseChange && (
                    <button
                      type="button"
                      className="workout-change-link change-exercise"
                      onClick={onBeginExerciseChange}
                    >
                      変更
                    </button>
                  )}
                </div>
              ) : editingId ? (
                <p className="card-subtitle">記録の内容を修正できます</p>
              ) : null}
            </div>
            {inWorkout && !changing && !cardioMode && (
              <div className="workout-header-tools">
                <button
                  ref={plateCalcBtnRef}
                  type="button"
                  id="openPlateCalcBtn"
                  className={`rt-plate-btn${plateCalcOpen ? ' is-active' : ''}`}
                  aria-expanded={plateCalcOpen}
                  aria-controls="plateCalcModal"
                  title="プレート換算"
                  onClick={() => onOpenPlateCalc()}
                >
                  <span className="rt-plate-btn-icon" aria-hidden="true">
                    <PlateDiscIcon />
                  </span>
                  <span>換算</span>
                </button>
                <button
                  type="button"
                  id="openTimerBtn"
                  className={`rt-use-timer-btn${timerVisible ? ' is-active' : ''}`}
                  aria-pressed={timerVisible}
                  aria-controls="intervalTimerBar"
                  title="インターバルタイマー"
                  onClick={onToggleTimerOpen}
                >
                  <span className="rt-use-timer-icon" aria-hidden="true">
                    <TimerIcon />
                  </span>
                  <span className="rt-use-timer-label">
                    {timerVisible ? '表示中' : 'タイマー'}
                  </span>
                </button>
              </div>
            )}
            <div className="form-header-controls" hidden={inWorkout && !cardio.draft?.editingId && !(cardio.draft && !cardio.draft.date)}>
              <label htmlFor="inputDate" className="sr-only">
                日付
              </label>
              <input
                id="inputDate"
                type="date"
                className="header-date-input"
                required
                aria-label="トレーニング日付"
                value={selectedDate}
                onChange={(ev) => onChangeDate(ev.target.value)}
              />
              <button
                type="button"
                id="cancelEditBtn"
                className="btn-secondary-sm"
                hidden={!editingId}
                onClick={onCancelEdit}
              >
                キャンセル
              </button>
            </div>
          </div>

          <form
            id="workoutForm"
            noValidate
            onSubmit={(ev) => {
              ev.preventDefault();
            }}
          >
            {selecting && selectionError && <p className="form-error" role="alert">{selectionError}</p>}
            <div className="field-group" hidden={(inWorkout && !changing) || (cardio.draft !== null)}>
              <span className="field-label">{selecting && showCardioCategory ? '部位・カテゴリ' : '部位'}</span>
              <div
                id="bodyPartSelector"
                className={`body-part-pills${selecting && showCardioCategory ? ' has-cardio' : ''}`}
                role="radiogroup"
                aria-label={selecting && showCardioCategory ? '部位・カテゴリ' : '部位'}
              >
                {(selecting && showCardioCategory ? EXERCISE_GROUPS : BODY_PARTS).map((part) => {
                  const selected = part.id === group;
                  const isCardio = part.id === 'cardio';
                  return (
                    <button
                      key={part.id}
                      type="button"
                      className={`part-pill${isCardio ? ' is-cardio' : ''}${selected ? ' is-selected' : ''}`}
                      data-body-part={part.id}
                      role="radio"
                      aria-checked={selected}
                      style={{ '--part-color': part.color } as React.CSSProperties}
                      onClick={() => onSelectCategory(part.id)}
                    >
                      <span
                        className={`part-dot${isCardio ? ' is-cardio-dot' : ''}`}
                        style={isCardio ? undefined : { background: part.color }}
                      />
                      <span>{part.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field-group exercise-field-group" hidden={inWorkout && !changing}>
              <label htmlFor="inputExercise" className="field-label">
                種目名
              </label>
              <ExerciseCombobox
                key={cardio.draft !== null ? 'cardio-active' : pickingExercise ? 'selection' : 'record'}
                submitLabel={changing ? '変更' : selecting ? '開始' : undefined}
                restrictKind={
                  cardio.draft !== null ? 'cardio' : changing || editingId ? 'strength' : undefined
                }
                inputRef={inputExerciseRef}
                value={exerciseName}
                selectedBodyPart={group}
                exercisePresets={exercisePresets}
                workouts={workouts}
                onChange={onChangeExerciseName}
                onSelectOption={(name, target) => onSelectPresetExercise(name, target)}
              />

              <div id="presetShortcutsArea" className="preset-shortcuts-area">
                <div className="preset-chips-header">
                  <span id="presetChipsLabel" className="preset-chips-label">
                    よく使う種目（{partObj.label}）
                  </span>
                  <button
                    ref={presetToggleBtnRef}
                    type="button"
                    id="togglePresetEditBtn"
                    hidden={changing}
                    className="preset-edit-toggle"
                    aria-expanded={presetModalOpen}
                    aria-controls="presetEditorModal"
                    onClick={onOpenPresetEditor}
                  >
                    編集
                  </button>
                </div>
                <div
                  id="presetExerciseChips"
                  className="preset-launcher-grid"
                  style={{ '--part-color': partObj.color } as React.CSSProperties}
                >
                  {currentPresets.length === 0 ? (
                    <span className="preset-empty-hint">
                      {changing ? '種目名を入力してください' : 'ショートカット未登録（「編集」から追加できます）'}
                    </span>
                  ) : (
                    currentPresets.map((name, idx) => {
                      const isCurrent =
                        currentNormalizedExercise !== '' &&
                        normalizeExerciseName(name) === currentNormalizedExercise;
                      const isOverflow = idx >= PRESET_MOBILE_INITIAL_COUNT && !presetsExpanded;
                      return (
                        <button
                          key={name}
                          type="button"
                          className={`preset-tile${isCurrent ? ' is-active' : ''}${isOverflow ? ' is-preset-overflow' : ''}`}
                          data-preset-exercise={name}
                          title={name}
                          onClick={() => onSelectPresetExercise(name)}
                        >
                          <span className="preset-tile-label">{name}</span>
                          <span className="preset-tile-chevron" aria-hidden="true">
                            ›
                          </span>
                        </button>
                      );
                    })
                  )}
                  {currentPresets.length > PRESET_MOBILE_INITIAL_COUNT ? (
                    <button
                      type="button"
                      className="preset-expand-btn"
                      aria-expanded={presetsExpanded}
                      onClick={() => setPresetsExpanded((prev) => !prev)}
                    >
                      <span>
                        {presetsExpanded
                          ? '折りたたむ'
                          : `すべて表示（ほか${currentPresets.length - PRESET_MOBILE_INITIAL_COUNT}件）`}
                      </span>
                      <span aria-hidden="true">{presetsExpanded ? '▴' : '▾'}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            {cardioMode ? (
              cardio.draft && !changing && (
                <CardioForm
                  draft={cardio.draft}
                  previous={cardio.previous}
                  errorField={cardio.error?.field}
                  onChange={cardio.update}
                  onCopyPrevious={cardio.copyPrevious}
                />
              )
            ) : (
              <div id="realtimeFormBody" className="realtime-form-body" hidden={pickingExercise}>
                {!inWorkout && editingId ? (
                  <div className="rt-edit-tools-row">
                    <button
                      ref={plateCalcBtnRef}
                      type="button"
                      id="openPlateCalcBtn"
                      className={`rt-plate-btn${plateCalcOpen ? ' is-active' : ''}`}
                      aria-expanded={plateCalcOpen}
                      aria-controls="plateCalcModal"
                      onClick={() => onOpenPlateCalc()}
                    >
                      <span className="rt-plate-btn-icon" aria-hidden="true">
                        <PlateDiscIcon />
                      </span>
                      <span>プレート換算</span>
                    </button>
                    <button
                      type="button"
                      id="openTimerBtn"
                      className={`rt-use-timer-btn${timerVisible ? ' is-active' : ''}`}
                      aria-pressed={timerVisible}
                      aria-controls="intervalTimerBar"
                      onClick={onToggleTimerOpen}
                    >
                      <span className="rt-use-timer-icon" aria-hidden="true">
                        <TimerIcon />
                      </span>
                      <span className="rt-use-timer-label">
                        {timerVisible ? 'タイマー表示中' : 'タイマー'}
                      </span>
                    </button>
                  </div>
                ) : null}

                {prevSession ? (
                  <div id="realtimePrevBar" className="rt-prev-bar">
                    <div className="rt-prev-info">
                      <span className="prev-record-badge">前回 {formatShortDate(prevSession.date)}</span>
                      <span className="rt-prev-summary">{prevSession.sets.length}セット</span>
                    </div>
                    <div className="rt-prev-actions">
                      <button
                        type="button"
                        id="copyAllPrevWeightBtn"
                        className="copy-prev-btn"
                        onClick={() => onCopyAllPrevField('weight')}
                      >
                        重量コピー
                      </button>
                      <button
                        type="button"
                        id="copyAllPrevRepsBtn"
                        className="copy-prev-btn"
                        onClick={() => onCopyAllPrevField('reps')}
                      >
                        回数コピー
                      </button>
                    </div>
                  </div>
                ) : null}

                <div id="realtimeSetsWrap" className="rt-sets-wrap">
                  <div className="rt-sets-head" aria-hidden="true">
                    <span className="rt-head-desktop">SET</span>
                    <span className="rt-head-desktop">参照 / 引継</span>
                    <span>重量 (kg)</span>
                    <span>回数</span>
                    <span>完了</span>
                    <span className="rt-head-desktop">操作</span>
                  </div>
                  <div id="realtimeSetsList" ref={setsListRef} className="rt-sets-list">
                    {sets.map((row, idx) => {
                      const prevSet = prevSession && prevSession.sets[idx] ? prevSession.sets[idx] : null;
                      const prevRow = idx > 0 ? sets[idx - 1] : null;
                      const hasPrevRowValues = Boolean(
                        prevRow &&
                          (String(prevRow.weight ?? '').trim() !== '' || String(prevRow.reps ?? '').trim() !== '')
                      );
                      return (
                        <RealtimeSetRow
                          key={idx}
                          idx={idx}
                          row={row}
                          prevSet={prevSet}
                          hasPrevRowValues={hasPrevRowValues}
                          canRemove={sets.length > 1}
                          isSliderOpen={activeWeightIdx === idx}
                          errorField={fieldError && fieldError.setIndex === idx ? fieldError.field : null}
                          platePrefs={platePrefs}
                          onOpenPlateCalc={(rowIdx) => onOpenPlateCalc(rowIdx)}
                          onToggleSlider={(rowIdx) => setActiveWeightIdx(activeWeightIdx === rowIdx ? null : rowIdx)}
                          onCloseSlider={() => setActiveWeightIdx(null)}
                          onFieldChange={onFieldChange}
                          onStepField={onStepField}
                          onSliderChange={onSliderChange}
                          onSetZero={onSetZero}
                          onCopyPrevSingleField={onCopyPrevSingleField}
                          onInheritPrevRow={onInheritPrevRow}
                          onToggleCompleted={onToggleCompleted}
                          onRemoveSet={onRemoveSet}
                        />
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  id="addRealtimeSetBtn"
                  className="rt-add-set-btn"
                  disabled={sets.length >= REALTIME_CONFIG.maxSets}
                  onClick={onAddSet}
                >
                  {sets.length >= REALTIME_CONFIG.maxSets
                    ? `最大${REALTIME_CONFIG.maxSets}セットに達しました`
                    : '＋ セット追加'}
                </button>

                <div className="field-group rt-memo-group">
                  <label htmlFor="realtimeMemo" className="sr-only">
                    メモ（任意）
                  </label>
                  <input
                    id="realtimeMemo"
                    type="text"
                    className="field-input rt-memo-input"
                    maxLength={140}
                    placeholder="メモ（フォームの意識点や体調など）"
                    value={memo}
                    onChange={(ev) => onChangeMemo(ev.target.value)}
                  />
                </div>
              </div>
            )}
          </form>
        </div>

        <aside className="record-side" hidden={inWorkout}>
          <div className="card">
            <div className="card-header-row compact-header">
              <h2 className="card-title-sm">選択中の日の記録</h2>
              <span id="selectedDateBadge" className="muted-badge">
                {formatShortDate(selectedDate)}
              </span>
            </div>
            <div id="dayWorkoutsList" className="day-workouts-list">
              {dayEntries.length === 0 ? (
                <div className="day-empty-state">
                  <div className="day-empty-icon" aria-hidden="true">
                    <EmptyDumbbellIcon />
                  </div>
                  <p className="day-empty-title">この日の記録はまだありません</p>
                </div>
              ) : (
                dayEntries.map((w) => {
                  const color = w.kind === 'cardio' ? 'var(--text-muted)' : EXERCISE_GROUP_MAP[w.bodyPart].color;
                  let summary: string;
                  if (w.kind === 'cardio') {
                    summary = formatCardioSummary(w, { includePace: true });
                  } else {
                    const weightLabel = formatWeightDisplay(w.weight, formatNumber);
                    const sets = `${weightLabel} × ${w.reps}回 × ${w.sets}セット`;
                    summary = w.weight === 0
                      ? `${sets}（計${w.reps * w.sets}回）`
                      : `${sets}（${formatNumber(calculateVolume(w.weight, w.reps, w.sets))}kg）`;
                  }
                  return (
                    <div key={w.id} className="day-workout-item">
                      <div>
                        <div className="day-workout-title">
                          <span
                            className="part-dot"
                            style={{ background: color }}
                          />
                          <span>{w.exerciseName}</span>
                        </div>
                        <div className="day-workout-sub">{summary}</div>
                      </div>
                      <button
                        type="button"
                        className="btn-secondary-sm"
                        data-edit-id={w.id}
                        onClick={() => onStartEditWorkout(w.id)}
                      >
                        編集
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="quick-insight-card">
            {cardioStats ? (
              <div className="quick-summary-grid" aria-label="直近7日間の有酸素運動">
                {[
                  ['7日間の距離', cardioStats.meters ? formatCardioDistance(cardioStats.meters) : '—', 'km'],
                  ['7日間の合計', cardioStats.minutes || '—', '分'],
                  ['実施日数', cardioStats.days, '日'],
                ].map(([label, value, unit]) => (
                  <div key={label} className="mini-stat">
                    <div className="mini-stat-label">{label}</div>
                    <div className="mini-stat-value">
                      <span className="mini-stat-num">{value}</span>
                      <span className="mini-stat-unit">{unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : workouts.length > 0 && strengthWorkouts.length === 0 ? (
              <p className="empty-muted">筋トレの記録はありません</p>
            ) : (
              <div id="quickSummaryGrid" className="quick-summary-grid" aria-label="直近7日間のサマリー">
                <div className="mini-stat">
                  <div className="mini-stat-label">7日セット</div>
                  <div className="mini-stat-value">
                    <span className="mini-stat-num">{stats7.totalSets}</span>
                    <span className="mini-stat-unit">set</span>
                  </div>
                </div>
                <div className="mini-stat">
                  <div className="mini-stat-label">7日合計</div>
                  <div className="mini-stat-value">
                    <span className="mini-stat-num">{formatNumber(stats7.totalVolume)}</span>
                    <span className="mini-stat-unit">kg</span>
                  </div>
                </div>
                <div className="mini-stat">
                  <div className="mini-stat-label">実施部位</div>
                  <div className="mini-stat-value">
                    <span className="mini-stat-num">{trainedPartsCount}</span>
                    <span className="mini-stat-unit">/ 6</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
