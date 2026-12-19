'use client';

import { useEffect, useMemo, useRef } from 'react';
import { EmptyDumbbellIcon, PlateDiscIcon, TimerIcon } from '@/components/icons/UiIcons';
import { useSetInputViewport } from '@/hooks/useSetInputViewport';
import { ExerciseCombobox } from '@/components/record/ExerciseCombobox';
import { RealtimeSetRow } from '@/components/record/RealtimeSetRow';
import {
  calculateBodyPartStats,
  calculateVolume,
  formatWeightDisplay,
  normalizeExerciseName,
  sortWorkoutsNewestFirst,
} from '@/lib/calculations';
import { formatNumber } from '@/lib/chartHelpers';
import { BODY_PARTS, BODY_PART_MAP, REALTIME_CONFIG } from '@/lib/constants';
import type {
  BodyPartId,
  ExercisePresetsMap,
  PlateCalculatorPrefs,
  PreviousSessionResult,
  RealtimeFieldError,
  RealtimeSetRow as RealtimeSetRowType,
  Workout,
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
  workouts: ReadonlyArray<Workout>;
  exercisePresets: ExercisePresetsMap;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  selectedBodyPart: BodyPartId;
  onSelectBodyPart: (partId: BodyPartId) => void;
  exerciseName: string;
  onChangeExerciseName: (value: string) => void;
  onSelectPresetExercise: (name: string, bodyPartOverride?: BodyPartId) => void;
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
  exercisePresets,
  selectedDate,
  onChangeDate,
  selectedBodyPart,
  onSelectBodyPart,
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

  useSetInputViewport(isActive && changingFrom === null && (inWorkout || !!editingId), activeWeightIdx);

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

  const partObj = BODY_PART_MAP[selectedBodyPart];
  const currentPresets = Array.isArray(exercisePresets[selectedBodyPart])
    ? exercisePresets[selectedBodyPart]
    : [...partObj.presets];

  const dayEntries = useMemo(() => {
    if (!selectedDate) return [];
    return sortWorkoutsNewestFirst(workouts.filter((w) => w.date === selectedDate));
  }, [selectedDate, workouts]);

  const stats7 = useMemo(() => {
    return calculateBodyPartStats(workouts, 7, new Date());
  }, [workouts]);

  const trainedPartsCount = stats7.parts.filter((p) => p.sets > 0).length;
  const trimmedExercise = exerciseName.trim();
  const changing = changingFrom !== null;
  const selecting = !inWorkout && !editingId;
  const pickingExercise = selecting || changing;
  const currentNormalizedExercise = normalizeExerciseName(exerciseName);

  return (
    <section
      id="view-record"
      ref={viewRef}
      className={`view-section${isActive ? ' is-active' : ''}${isActive && !skipAnimation ? ' is-fade-in' : ''}`}
      aria-labelledby="record-heading"
      hidden={!isActive}
    >
      <div className={inWorkout ? 'workout-layout' : 'record-layout'}>
        <div className="card form-card">
          <div className={inWorkout ? 'workout-header' : 'form-card-header'}>
            {inWorkout && (
              <button type="button" id="backToExercises" className="btn-secondary-sm" onClick={onBack}>
                {changing ? 'キャンセル' : '‹ 戻る'}
              </button>
            )}
            <div>
              <h1 id="record-heading" className="card-title" tabIndex={-1}>
                {changing ? '種目を変更' : inWorkout ? trimmedExercise : editingId ? '記録を編集' : '種目を選択'}
              </h1>
              <p className="card-subtitle">
                {changing
                  ? `「${changingFrom}」のセットとメモを引き継ぎます`
                  : inWorkout ? `${partObj.label} · ${selectedDate}` : editingId ? '記録の内容を修正できます' : '種目を選ぶと記録を開始します'}
              </p>
            </div>
            {inWorkout && !changing && onBeginExerciseChange && (
              <button type="button" className="btn-secondary-sm change-exercise" onClick={onBeginExerciseChange}>
                種目を変更
              </button>
            )}
            <div className="form-header-controls" hidden={inWorkout}>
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
                編集をキャンセル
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
            <div className="field-group" hidden={inWorkout && !changing}>
              <span className="field-label">部位</span>
              <div id="bodyPartSelector" className="body-part-pills" role="radiogroup" aria-label="部位">
                {BODY_PARTS.map((part) => {
                  const selected = part.id === selectedBodyPart;
                  return (
                    <button
                      key={part.id}
                      type="button"
                      className={`part-pill${selected ? ' is-selected' : ''}`}
                      data-body-part={part.id}
                      role="radio"
                      aria-checked={selected}
                      style={{ '--part-color': part.color } as React.CSSProperties}
                      onClick={() => onSelectBodyPart(part.id)}
                    >
                      <span className="part-dot" style={{ background: part.color }} />
                      <span>{part.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field-group exercise-field-group" hidden={inWorkout && !changing}>
              <label htmlFor="inputExercise" className="field-label">
                種目名 <span className="optional-tag">入力または候補から選択</span>
              </label>
              <ExerciseCombobox
                key={pickingExercise ? 'selection' : 'record'}
                submitLabel={changing ? '変更' : selecting ? '開始' : undefined}
                inputRef={inputExerciseRef}
                value={exerciseName}
                selectedBodyPart={selectedBodyPart}
                exercisePresets={exercisePresets}
                workouts={workouts}
                onChange={onChangeExerciseName}
                onSelectOption={onSelectPresetExercise}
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
                <div id="presetExerciseChips" className="preset-chips">
                  {currentPresets.length === 0 ? (
                    <span className="preset-empty-hint">
                      {changing ? '種目名を入力してください' : 'ショートカット未登録（「編集」から追加できます）'}
                    </span>
                  ) : (
                    currentPresets.map((name) => {
                      const isCurrent =
                        currentNormalizedExercise !== '' &&
                        normalizeExerciseName(name) === currentNormalizedExercise;
                      return (
                        <button
                          key={name}
                          type="button"
                          className={`chip-btn${isCurrent ? ' is-active' : ''}`}
                          data-preset-exercise={name}
                          title={name}
                          onClick={() => onSelectPresetExercise(name)}
                        >
                          {name}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div id="realtimeFormBody" className="realtime-form-body" hidden={pickingExercise}>
              <div id="realtimePrevBar" className="rt-prev-bar">
                {!trimmedExercise ? (
                  <span className="rt-prev-hint">種目を選択すると前回の重量・回数を別々にコピーできます</span>
                ) : !prevSession ? (
                  <span className="rt-prev-hint">
                    {inWorkout ? '初めての記録です' : `「${trimmedExercise}」の過去記録はまだありません（初回）`}
                  </span>
                ) : (
                  <>
                    <div className="rt-prev-info">
                      <span className="prev-record-badge">前回 {prevSession.date}</span>
                      <span className="rt-prev-summary">{prevSession.sets.length}セット記録</span>
                    </div>
                    <div className="rt-prev-actions">
                      <button
                        type="button"
                        id="copyAllPrevWeightBtn"
                        className="copy-prev-btn"
                        onClick={() => onCopyAllPrevField('weight')}
                      >
                        重量をコピー
                      </button>
                      <button
                        type="button"
                        id="copyAllPrevRepsBtn"
                        className="copy-prev-btn"
                        onClick={() => onCopyAllPrevField('reps')}
                      >
                        回数をコピー
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className="rt-toolbar">
                <div id="realtimeProgressSummary" className="rt-progress-summary">
                  <span>
                    完了: <strong>{progressStats.completedCount} / {progressStats.totalCount}</strong> set
                  </span>
                  <span className="rt-summary-sep">·</span>
                  <span>
                    合計: <strong>{formatNumber(progressStats.completedVolume)}</strong> kg
                  </span>
                  {progressStats.bestOneRM > 0 ? (
                    <>
                      <span className="rt-summary-sep">·</span>
                      <span>
                        1RM: <strong>{formatNumber(progressStats.bestOneRM)}</strong> kg
                      </span>
                    </>
                  ) : null}
                </div>
                <div className="rt-toolbar-controls">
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
                      {timerVisible ? 'タイマー表示中' : 'タイマーを使用'}
                    </span>
                  </button>
                  <button
                    type="button"
                    id="realtimeAutoTimerToggle"
                    className={`rt-auto-timer-btn${timerAutoStart ? ' is-on' : ''}`}
                    role="switch"
                    aria-checked={timerAutoStart}
                    onClick={onToggleAutoStart}
                  >
                    <span>完了時に自動タイマー</span>
                    <span className="rt-switch-pill">{timerAutoStart ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              </div>

              <div id="realtimeSetsWrap" className="rt-sets-wrap">
                <div className="rt-sets-head" aria-hidden="true">
                  <span>SET</span>
                  <span>参照 / 引継</span>
                  <span>重量 (kg)</span>
                  <span>回数</span>
                  <span>完了</span>
                  <span>削除</span>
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
                <label htmlFor="realtimeMemo" className="field-label">
                  メモ <span className="optional-tag">任意</span>
                </label>
                <input
                  id="realtimeMemo"
                  type="text"
                  className="field-input"
                  maxLength={140}
                  placeholder="フォームの意識点や体調など"
                  value={memo}
                  onChange={(ev) => onChangeMemo(ev.target.value)}
                />
              </div>
            </div>
          </form>
        </div>

        <aside className="record-side" hidden={inWorkout}>
          <div className="card">
            <div className="card-header-row">
              <h2 className="card-title-sm">選択中の日付の記録</h2>
              <span id="selectedDateBadge" className="muted-badge">
                {selectedDate}
              </span>
            </div>
            <div id="dayWorkoutsList" className="day-workouts-list">
              {dayEntries.length === 0 ? (
                <div className="day-empty-state">
                  <div className="day-empty-icon" aria-hidden="true">
                    <EmptyDumbbellIcon />
                  </div>
                  <p className="day-empty-title">この日の記録はまだありません</p>
                  <p className="day-empty-sub">種目を選んでトレーニングを記録しましょう</p>
                </div>
              ) : (
                dayEntries.map((w) => {
                  const part = BODY_PART_MAP[w.bodyPart];
                  const volume = calculateVolume(w.weight, w.reps, w.sets);
                  const weightLabel = formatWeightDisplay(w.weight, formatNumber);
                  return (
                    <div key={w.id} className="day-workout-item">
                      <div>
                        <div className="day-workout-title">
                          <span
                            className="part-dot"
                            style={{ background: part ? part.color : '#64748b' }}
                          />
                          <span>{w.exerciseName}</span>
                        </div>
                        <div className="day-workout-sub">
                          {w.weight === 0
                            ? `${weightLabel} × ${w.reps}回 × ${w.sets}セット（計${w.reps * w.sets}回）`
                            : `${weightLabel} × ${w.reps}回 × ${w.sets}セット（${formatNumber(volume)}kg）`}
                        </div>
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

          <div className="card quick-insight-card">
            <div className="card-header-row compact-header">
              <h2 className="card-title-sm">直近のサマリー（7日間）</h2>
            </div>
            <div id="quickSummaryGrid" className="quick-summary-grid">
              <div className="mini-stat">
                <div className="mini-stat-label">セット数</div>
                <div className="mini-stat-value">
                  <span className="mini-stat-num">{stats7.totalSets}</span>
                  <span className="mini-stat-unit">set</span>
                </div>
              </div>
              <div className="mini-stat">
                <div className="mini-stat-label">総ボリューム</div>
                <div className="mini-stat-value">
                  <span className="mini-stat-num">{formatNumber(stats7.totalVolume)}</span>
                  <span className="mini-stat-unit">kg</span>
                </div>
              </div>
              <div className="mini-stat">
                <div className="mini-stat-label">実施部位数</div>
                <div className="mini-stat-value">
                  <span className="mini-stat-num">{trainedPartsCount}</span>
                  <span className="mini-stat-unit">/ 6</span>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
