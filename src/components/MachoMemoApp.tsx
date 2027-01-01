'use client';

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { BalanceView } from '@/components/balance/BalanceView';
import { GrowthView } from '@/components/growth/GrowthView';
import { HistoryView } from '@/components/history/HistoryView';
import { AppHeader } from '@/components/layout/AppHeader';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { ConfirmModal } from '@/components/overlays/ConfirmModal';
import { ImportJsonModal } from '@/components/overlays/ImportJsonModal';
import { PlateCalculatorModal } from '@/components/overlays/PlateCalculatorModal';
import { PresetEditorModal } from '@/components/overlays/PresetEditorModal';
import { HistoryRecovery } from '@/components/overlays/HistoryRecovery';
import { SettingsModal } from '@/components/overlays/SettingsModal';
import { ToastContainer } from '@/components/overlays/ToastContainer';
import { TutorialOverlay } from '@/components/overlays/TutorialOverlay';
import { RecordView } from '@/components/record/RecordView';
import { StickySaveBar } from '@/components/record/StickySaveBar';
import { IntervalTimerDock } from '@/components/timer/IntervalTimerDock';
import { useCardioRecord } from '@/hooks/useCardioRecord';
import { useConfirmModal } from '@/hooks/useConfirmModal';
import { useIntervalTimer } from '@/hooks/useIntervalTimer';
import { usePlateCalculator } from '@/hooks/usePlateCalculator';
import { useRealtimeRecord } from '@/hooks/useRealtimeRecord';
import { useSwipeNavigation } from '@/hooks/useSwipeNavigation';
import { useTheme } from '@/hooks/useTheme';
import { useToast } from '@/hooks/useToast';
import { useWorkouts } from '@/hooks/useWorkouts';
import { formatCardioSummary, isStrengthWorkout, makeGrowthExerciseKey } from '@/lib/cardio';
import { formatLocalDate, formatWeightDisplay } from '@/lib/calculations';
import { resolveInitialPlateTarget } from '@/lib/plateCalculator';
import { clearRealtimeDraft, exportWorkoutsJson, parseWorkoutsJson } from '@/lib/storage';
import type {
  BalanceChartType,
  BalanceMetric,
  BodyPartId,
  CardioGrowthMetric,
  ExerciseGroup,
  GrowthMetric,
  HistoryFilter,
  ImportMode,
  ImportStatusBannerState,
  ParseWorkoutsResult,
  PeriodValue,
  TabId,
  WorkoutRecord,
} from '@/types/workout';

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました。'));
    reader.readAsText(file, 'utf-8');
  });
}

export function MachoMemoApp() {
  const [activeTab, setActiveTabState] = useState<TabId>('record');
  const [skipTabAnimation, setSkipTabAnimation] = useState(false);

  const [selectedExercise, setSelectedExercise] = useState('');
  const [growthPeriod, setGrowthPeriod] = useState<PeriodValue>('all');
  const [growthMetric, setGrowthMetric] = useState<GrowthMetric>('oneRM');
  const [cardioGrowthMetric, setCardioGrowthMetric] = useState<CardioGrowthMetric>('distance');
  const [cardioCategorySelected, setCardioCategorySelected] = useState(false);

  const [detailTarget, setDetailTarget] = useState<'overview' | BodyPartId | null>(null);
  const [balancePeriod, setBalancePeriod] = useState<PeriodValue>(14);
  const [balanceChartType, setBalanceChartType] = useState<BalanceChartType>('radar');
  const [balanceMetric, setBalanceMetric] = useState<BalanceMetric>('weeklyAdjusted');

  const [historyPartFilter, setHistoryPartFilter] = useState<HistoryFilter>('all');
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyCalendarYear, setHistoryCalendarYear] = useState<number | null>(null);
  const [historyCalendarMonth, setHistoryCalendarMonth] = useState<number | null>(null);
  const [historySelectedDate, setHistorySelectedDate] = useState<string | null>(null);

  const [tutorialWorkout, setTutorialWorkout] = useState(false);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [plateCalcOpen, setPlateCalcOpen] = useState(false);
  const [plateCalcTarget, setPlateCalcTarget] = useState<{ setIdx: number; initialWeight: string }>({
    setIdx: 0,
    initialWeight: '',
  });
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    expected: WorkoutRecord[];
    parsed: Extract<ParseWorkoutsResult, { ok: true }>;
  } | null>(null);
  const [importStatusBanner, setImportStatusBanner] = useState<ImportStatusBannerState | null>(null);

  const presetToggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const plateCalcBtnRef = useRef<HTMLButtonElement | null>(null);
  const plateCalcReturnFocusRef = useRef<HTMLElement | null>(null);
  const settingsBtnRef = useRef<HTMLButtonElement | null>(null);
  const importBtnRef = useRef<HTMLButtonElement | null>(null);
  const bottomDockRef = useRef<HTMLDivElement | null>(null);
  const tutorialReturnTabRef = useRef<TabId>('record');
  const tutorialReplayModeRef = useRef(false);
  const lastSelectedCategoryRef = useRef<ExerciseGroup>('chest');

  const { theme, toggleTheme } = useTheme();
  const { toasts, showToast, dismissToast, dismissNotice } = useToast();
  const { isOpen: confirmOpen, confirmState, openConfirm, acceptConfirm, cancelConfirm } = useConfirmModal();
  const {
    hydrated,
    refresh,
    saving,
    historyError,
    workouts,
    exercisePresets,
    usingSampleData,
    tutorialOpen,
    setTutorialOpen,
    addBatch,
    editWorkout,
    removeWorkout,
    clearAll,
    completeTutorial,
    addPreset,
    removePreset,
    resetPresets,
    runImport,
  } = useWorkouts(showToast);

  const strengthWorkouts = useMemo(() => workouts.filter(isStrengthWorkout), [workouts]);
  const timerCtrl = useIntervalTimer(showToast);
  const plateCtrl = usePlateCalculator();

  const selectTab = useCallback((tab: TabId, options?: { skipAnimation?: boolean }) => {
    setSkipTabAnimation(Boolean(options?.skipAnimation));
    setActiveTabState(tab);
  }, []);

  const recordCtrl = useRealtimeRecord({
    workouts: strengthWorkouts,
    hydrated: hydrated && !historyError && !tutorialOpen,
    timerAutoStart: timerCtrl.timer.autoStart,
    showToast,
    confirmAction: openConfirm,
    onTimerAutoStart: () => timerCtrl.start(timerCtrl.timer.durationSec),
    onWorkoutCompleted: () => timerCtrl.close(),
    onAddBatch: addBatch,
    onUpdateWorkout: editWorkout,
    onEditStarted: () => {
      setCardioCategorySelected(false);
      selectTab('record');
    },
    onExerciseSaved: (name) => setSelectedExercise(makeGrowthExerciseKey('strength', name)),
  });

  const { inWorkout, editingId, exerciseChange } = recordCtrl;

  useEffect(() => {
    if (!editingId && !tutorialOpen) {
      lastSelectedCategoryRef.current = cardioCategorySelected ? 'cardio' : recordCtrl.selectedBodyPart;
    }
  }, [cardioCategorySelected, editingId, recordCtrl.selectedBodyPart, tutorialOpen]);
  const cardio = useCardioRecord({
    hydrated: recordCtrl.draftReady && !historyError && !tutorialOpen && !editingId && !inWorkout,
    workouts,
    confirmAction: openConfirm,
    onSave: (input, original) => (original ? editWorkout(original, [input]) : addBatch([input])),
    onSaved: (date, name, message, status) => {
      if (!inWorkout && !editingId) recordCtrl.setSelectedDate(date);
      setSelectedExercise(makeGrowthExerciseKey('cardio', name));
      if (status === 'saved') showToast(message, false);
    },
  });
  const cardioActive = cardio.draft !== null;
  const cardioMode = cardioActive || (!tutorialOpen && !inWorkout && !editingId && cardioCategorySelected);
  const recording = inWorkout || cardioActive;
  const hideTimer = cardioActive || (cardioMode && activeTab === 'record');
  const showWorkout = tutorialOpen ? tutorialWorkout : inWorkout;
  const showSaveBar = activeTab === 'record' && (cardioActive
    ? !cardio.changing
    : !exerciseChange && (showWorkout || Boolean(editingId)));

  const isAnyModalOpen =
    detailTarget !== null || settingsModalOpen || confirmOpen || presetModalOpen || plateCalcOpen || pendingImport !== null;
  const isBackgroundBlocked = isAnyModalOpen || tutorialOpen || saving || !hydrated;

  useEffect(() => {
    dismissNotice();
  }, [activeTab, dismissNotice]);

  useEffect(() => {
    if (isBackgroundBlocked) dismissNotice();
  }, [isBackgroundBlocked, confirmOpen, pendingImport, dismissNotice]);

  useEffect(() => {
    if (!historyError) return;
    cancelConfirm();
    setPendingImport(null);
    setSettingsModalOpen(false);
    setDetailTarget(null);
    setPlateCalcOpen(false);
    setPresetModalOpen(false);
    setTutorialOpen(false);
  }, [historyError]);

  const { appMainRef, swipeStageRef, registerViewRef, resetVisuals } = useSwipeNavigation({
    activeTab,
    onSelectTab: selectTab,
    disabled: recording || isBackgroundBlocked || Boolean(historyError),
  });

  useEffect(() => {
    const now = new Date();
    setHistoryCalendarYear(now.getFullYear());
    setHistoryCalendarMonth(now.getMonth());
  }, []);

  useEffect(() => {
    document.body.classList.toggle('is-record-tab', showSaveBar);
    document.body.classList.toggle('is-workout', recording);
  }, [recording, showSaveBar]);

  useEffect(() => {
    document.body.classList.toggle('is-tutorial-open', tutorialOpen);
  }, [tutorialOpen]);

  useEffect(() => {
    return () => {
      document.body.classList.remove('is-record-tab', 'is-workout', 'is-modal-open', 'is-tutorial-open');
      document.documentElement.classList.remove('is-modal-open');
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('is-modal-open', isAnyModalOpen);
    document.body.classList.toggle('is-modal-open', isAnyModalOpen);
  }, [isAnyModalOpen]);

  useEffect(() => {
    const el = bottomDockRef.current;
    if (!el) return;
    const syncDockHeight = () => {
      const height = Math.ceil(el.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--bottom-dock-height', `${height}px`);
    };
    syncDockHeight();
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        document.documentElement.style.removeProperty('--bottom-dock-height');
      };
    }
    const observer = new ResizeObserver(syncDockHeight);
    observer.observe(el);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--bottom-dock-height');
    };
  }, [historyError]);

  const onWorkoutBack = useEffectEvent(() => {
    if (saving || historyError) return;
    if (confirmOpen) cancelConfirm();
    else if (plateCalcOpen) handleClosePlateCalc();
    else if (cardioActive) void cardio.cancel();
    else void recordCtrl.leaveWorkout();
  });

  // Keep one same-page entry while recording so browser Back uses the same discard guard.
  useEffect(() => {
    if (!recording) return;
    const pushWorkout = () => window.history.pushState({ liftlogWorkout: true }, '');
    if (!window.history.state?.liftlogWorkout) pushWorkout();
    const handlePop = () => {
      pushWorkout();
      onWorkoutBack();
    };
    window.addEventListener('popstate', handlePop);
    return () => {
      window.removeEventListener('popstate', handlePop);
      if (window.history.state?.liftlogWorkout) window.history.back();
    };
  }, [recording]);

  const wasCardioActive = useRef(false);
  useEffect(() => {
    if (cardioActive) {
      dismissNotice();
      setCardioCategorySelected(true);
    }
    if (cardioActive || wasCardioActive.current) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      const target = cardioActive
        ? null
        : document.querySelector<HTMLElement>('#bodyPartSelector [data-body-part="cardio"]');
      (target ?? document.getElementById('record-heading'))?.focus({ preventScroll: true });
    }
    wasCardioActive.current = cardioActive;
  }, [cardioActive, cardio.changing, dismissNotice]);

  const prevInWorkoutRef = useRef(inWorkout);
  const prevEditingIdRef = useRef<string | null>(editingId);

  const changingExercise = exerciseChange !== null;
  useEffect(() => {
    if (!inWorkout || cardioActive) return;
    dismissNotice();
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    document.getElementById('record-heading')?.focus({ preventScroll: true });
  }, [inWorkout, cardioActive, changingExercise, dismissNotice]);

  useEffect(() => {
    const leftWorkout = prevInWorkoutRef.current && !inWorkout;
    const changedEditMode = prevEditingIdRef.current !== editingId;
    prevInWorkoutRef.current = inWorkout;
    prevEditingIdRef.current = editingId;
    if (!tutorialOpen && (leftWorkout || changedEditMode)) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [editingId, inWorkout, tutorialOpen]);

  const handleSelectTab = useCallback(
    (tab: TabId, options?: { skipAnimation?: boolean }) => {
      resetVisuals();
      selectTab(tab, options);
      if (!tutorialOpen && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    },
    [resetVisuals, selectTab, tutorialOpen]
  );

  const handleStartEdit = async (id: string) => {
    if (!(await recordCtrl.confirmDiscard())) {
      handleSelectTab('record');
      return;
    }
    const target = workouts.find((workout) => workout.id === id);
    if (target?.kind === 'cardio') {
      if (editingId) recordCtrl.exitEditMode();
      setCardioCategorySelected(true);
      cardio.edit(target);
      handleSelectTab('record');
    } else {
      setCardioCategorySelected(false);
      recordCtrl.startEditWorkout(id);
    }
  };

  const handleSelectCategory = (group: ExerciseGroup) => {
    lastSelectedCategoryRef.current = group;
    if (group === 'cardio') {
      setCardioCategorySelected(true);
      cardio.clearError();
      return;
    }
    setCardioCategorySelected(false);
    recordCtrl.selectBodyPart(group);
  };

  const handleSelectExercise = (name: string, groupOverride?: ExerciseGroup) => {
    if (cardioActive) {
      cardio.selectExercise(name, recordCtrl.selectedDate);
      return;
    }
    if (tutorialOpen) {
      recordCtrl.updateExerciseName(name);
      return;
    }
    const targetGroup =
      groupOverride ?? (cardioCategorySelected ? 'cardio' : recordCtrl.selectedBodyPart);
    lastSelectedCategoryRef.current = targetGroup;
    if (targetGroup === 'cardio') {
      setCardioCategorySelected(true);
      if (recordCtrl.selectedDate) recordCtrl.updateExerciseName('');
      cardio.selectExercise(name, recordCtrl.selectedDate);
      return;
    }
    setCardioCategorySelected(false);
    recordCtrl.selectPresetExercise(name, targetGroup);
  };

  const handleDeleteHistoryItem = useCallback(
    async (id: string) => {
      const workout = workouts.find((entry) => entry.id === id);
      if (!workout) return false;
      if (recordCtrl.editingId === id && !(await recordCtrl.confirmDiscard())) {
        handleSelectTab('record');
        return false;
      }
      const { date, exerciseName } = workout;
      const summary = workout.kind === 'cardio'
        ? formatCardioSummary(workout)
        : `${formatWeightDisplay(workout.weight)} × ${workout.reps}回 × ${workout.sets}セット`;
      const ok = await openConfirm({
        title: '記録を削除',
        message: [
          `${date}　${exerciseName}`,
          summary,
          'この記録を削除しますか？削除した記録は元に戻せません。',
        ].join('\n'),
        confirmLabel: '削除する',
        cancelLabel: 'キャンセル',
        isDanger: true,
      });
      if (!ok || !(await removeWorkout(workout))) return false;
      if (recordCtrl.editingId === id) {
        recordCtrl.exitEditMode();
      }
      showToast('記録を削除しました', false);
      return true;
    },
    [handleSelectTab, openConfirm, recordCtrl, removeWorkout, showToast, workouts]
  );

  const handleClearAllWorkouts = useCallback(async () => {
    if (workouts.length === 0) return;
    if (!(await recordCtrl.confirmDiscard())) {
      setSettingsModalOpen(false);
      handleSelectTab('record');
      return;
    }
    const ok = await openConfirm({
      title: '全データを削除',
      message: `保存されている${workouts.length}件のトレーニング記録をすべて削除しますか？\nこの操作は元に戻せません。`,
      confirmLabel: 'すべて削除',
      cancelLabel: 'キャンセル',
      isDanger: true,
    });
    if (!ok) return;
    const today = new Date();
    if (!(await clearAll())) return;
    cardio.reset();
    setSelectedExercise('');
    setHistorySelectedDate(null);
    setHistoryCalendarYear(today.getFullYear());
    setHistoryCalendarMonth(today.getMonth());
    clearRealtimeDraft();
    lastSelectedCategoryRef.current = 'chest';
    setCardioCategorySelected(false);
    recordCtrl.resetFormToCreateMode(formatLocalDate(today));
    setImportStatusBanner(null);
    setSettingsModalOpen(false);
    showToast('全データを削除しました', false);
    requestAnimationFrame(() => settingsBtnRef.current?.focus());
  }, [cardio, clearAll, handleSelectTab, openConfirm, recordCtrl, showToast, workouts.length]);

  const handleExportJson = useCallback(async () => {
    const current = await refresh();
    if (!current) return;
    const json = exportWorkoutsJson(current, {
      presets: exercisePresets,
      timerPrefs: {
        durationSec: timerCtrl.timer.durationSec,
        muted: timerCtrl.timer.muted,
        autoStart: timerCtrl.timer.autoStart,
      },
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `machomemo_${formatLocalDate(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('JSONファイルを書き出しました', false);
  }, [exercisePresets, showToast, timerCtrl.timer.autoStart, timerCtrl.timer.durationSec, timerCtrl.timer.muted, refresh]);

  const handleSelectImportFile = useCallback(
    async (file: File) => {
      let text: string;
      try {
        text = await readFileText(file);
      } catch {
        const msg = 'JSONファイルの読み込みに失敗しました。';
        setImportStatusBanner({
          level: 'error',
          title: msg,
          details: `ファイル「${file.name}」を開けませんでした。`,
        });
        showToast(msg, 'error');
        return;
      }

      const parsed = parseWorkoutsJson(text);
      if (!parsed.ok) {
        let details = '';
        if (parsed.skippedReasons.length > 0) {
          const preview = parsed.skippedReasons.slice(0, 3).join(' / ');
          const rest = parsed.skippedReasons.length - 3;
          details = rest > 0 ? `${preview}（ほか${rest}件）` : preview;
        }
        setImportStatusBanner({ level: 'error', title: parsed.error, details });
        showToast(parsed.error, 'error');
        return;
      }

      setImportStatusBanner(null);
      if (!(await recordCtrl.confirmDiscard())) {
        setSettingsModalOpen(false);
        handleSelectTab('record');
        return;
      }
      setPendingImport({ fileName: file.name, parsed, expected: workouts });
    },
    [handleSelectTab, showToast, recordCtrl, workouts]
  );

  const handleConfirmImport = useCallback(
    async (mode: ImportMode, includeSettings: boolean) => {
      if (!pendingImport) return;
      const { parsed } = pendingImport;
      const result = await runImport(parsed, mode, includeSettings, pendingImport.expected);
      if (!result) {
        setPendingImport(null);
        return;
      }
      const { importResult, appliedSettings } = result;

      const appliedSettingsLabels: string[] = [];
      if (appliedSettings?.presets) {
        appliedSettingsLabels.push('よく使う種目');
      }
      if (appliedSettings?.timerPrefs) {
        timerCtrl.applyImportedTimerPrefs(appliedSettings.timerPrefs);
        appliedSettingsLabels.push('タイマー設定');
      }

      let title: string;
      if (mode === 'replace') {
        title = `${importResult.addedCount}件のデータで上書き読み込みしました。`;
      } else if (importResult.addedCount > 0) {
        title = `${importResult.addedCount}件の記録を追加しました（合計 ${importResult.totalCount}件）。`;
      } else {
        title = `すべての有効データはすでに登録済みでした（合計 ${importResult.totalCount}件）。`;
      }

      const detailParts: string[] = [];
      if (appliedSettingsLabels.length > 0) {
        detailParts.push(`設定反映: ${appliedSettingsLabels.join('・')}`);
      }
      if (importResult.duplicateCount > 0) {
        detailParts.push(`重複ID ${importResult.duplicateCount}件をスキップ`);
      }
      if (parsed.skippedCount > 0) {
        detailParts.push(`形式・項目不正 ${parsed.skippedCount}件をスキップ`);
      }
      const settingsFailed = appliedSettings && (
        (parsed.importedPresets && !appliedSettings.presets) ||
        (parsed.importedTimerPrefs && !appliedSettings.timerPrefs)
      );
      if (settingsFailed) detailParts.push('一部の設定を保存できませんでした');
      if (importResult.save.status === 'partial') detailParts.push(importResult.save.message);
      const details = detailParts.join(' ／ ');
      const level = parsed.skippedCount > 0 || settingsFailed || importResult.save.status === 'partial'
        ? 'warning' : 'success';

      setPendingImport(null);
      setSelectedExercise('');
      setHistorySelectedDate(null);
      if (mode === 'replace') {
        clearRealtimeDraft();
        cardio.reset();
        lastSelectedCategoryRef.current = 'chest';
        setCardioCategorySelected(false);
      }
      recordCtrl.resetFormToCreateMode(formatLocalDate(new Date()));
      if (importResult.workouts.length > 0) {
        const latest = [...importResult.workouts].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
        if (latest?.date) {
          const [yStr, mStr] = latest.date.split('-');
          const y = Number(yStr);
          const m = Number(mStr) - 1;
          if (Number.isInteger(y) && Number.isInteger(m) && m >= 0 && m <= 11) {
            setHistoryCalendarYear(y);
            setHistoryCalendarMonth(m);
          }
        }
      }

      setImportStatusBanner({ level, title, details });
      showToast(details ? `${title}（${details}）` : title, false);
      setSettingsModalOpen(false);
      requestAnimationFrame(() => {
        settingsBtnRef.current?.focus({ preventScroll: true });
      });
    },
    [cardio, pendingImport, recordCtrl, runImport, showToast, timerCtrl]
  );

  const handleCloseImportModal = useCallback(() => {
    setPendingImport(null);
    requestAnimationFrame(() => {
      if (settingsModalOpen) {
        importBtnRef.current?.focus({ preventScroll: true });
      } else {
        settingsBtnRef.current?.focus({ preventScroll: true });
      }
    });
  }, [settingsModalOpen]);

  const handleCloseSettingsModal = useCallback(() => {
    setSettingsModalOpen(false);
    requestAnimationFrame(() => {
      settingsBtnRef.current?.focus({ preventScroll: true });
    });
  }, []);

  const handleClosePresetModal = useCallback(() => {
    setPresetModalOpen(false);
    requestAnimationFrame(() => {
      presetToggleBtnRef.current?.focus({ preventScroll: true });
    });
  }, []);

  const handleOpenPlateCalc = useCallback(
    (explicitSetIdx?: number) => {
      const resolved = resolveInitialPlateTarget(
        recordCtrl.sets,
        recordCtrl.activeWeightIdx,
        explicitSetIdx
      );
      plateCalcReturnFocusRef.current =
        typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : plateCalcBtnRef.current;
      setPlateCalcTarget({ setIdx: resolved.setIdx, initialWeight: resolved.weight });
      recordCtrl.setActiveWeightIdx(null);
      setPlateCalcOpen(true);
    },
    [recordCtrl]
  );

  const handleClosePlateCalc = useCallback(() => {
    setPlateCalcOpen(false);
    requestAnimationFrame(() => {
      const target = plateCalcReturnFocusRef.current;
      if (target && target.isConnected) {
        target.focus({ preventScroll: true });
      } else {
        plateCalcBtnRef.current?.focus({ preventScroll: true });
      }
    });
  }, []);

  const handleApplyPlateWeight = useCallback(
    (setIdx: number, weightValue: string) => {
      recordCtrl.updateSetField(setIdx, 'weight', weightValue);
      setPlateCalcOpen(false);
      showToast(`SET ${setIdx + 1} の重量を ${weightValue}kg に反映しました`, false);
      requestAnimationFrame(() => {
        const target = plateCalcReturnFocusRef.current;
        if (target && target.isConnected) {
          target.focus({ preventScroll: true });
        } else {
          plateCalcBtnRef.current?.focus({ preventScroll: true });
        }
      });
    },
    [recordCtrl, showToast]
  );

  const handleAddPreset = useCallback(
    (part: ExerciseGroup, name: string) => {
      const result = addPreset(part, name);
      if (result.added) {
        showToast(`「${name.trim()}」をよく使う種目に追加しました`, false);
      } else if (result.reason === 'duplicate') {
        showToast('その種目はすでに登録されています', false);
      }
    },
    [addPreset, showToast]
  );

  const handleRemovePreset = useCallback(
    (part: ExerciseGroup, name: string) => {
      removePreset(part, name);
      showToast(`「${name}」をよく使う種目から削除しました`, false);
    },
    [removePreset, showToast]
  );

  const handleResetPresets = useCallback(
    (part: ExerciseGroup) => {
      resetPresets(part);
      showToast('よく使う種目を初期値に戻しました', false);
    },
    [resetPresets, showToast]
  );

  const handleReplayTutorial = useCallback(() => {
    tutorialReturnTabRef.current = activeTab;
    tutorialReplayModeRef.current = !usingSampleData;
    setSettingsModalOpen(false);
    setTutorialOpen(true);
  }, [activeTab, setTutorialOpen, usingSampleData]);

  const handlePrepareTutorialStep = useCallback(
    (stepIndex: number, tab: TabId) => {
      setTutorialWorkout(stepIndex === 2);
      handleSelectTab(tab, { skipAnimation: true });
      if (tutorialReplayModeRef.current) {
        return;
      }
      if (stepIndex === 3) {
        setSelectedExercise('ベンチプレス');
        setGrowthMetric('oneRM');
      } else if (stepIndex === 4) {
        setBalancePeriod(14);
        setBalanceMetric('weeklyAdjusted');
        setBalanceChartType('radar');
      } else if (stepIndex === 5) {
        const today = new Date();
        setHistoryCalendarYear(today.getFullYear());
        setHistoryCalendarMonth(today.getMonth());
        setHistorySelectedDate(null);
      }
    },
    [handleSelectTab]
  );

  const handleCompleteTutorial = useCallback(async () => {
    setTutorialWorkout(false);
    if (tutorialReplayModeRef.current) {
      tutorialReplayModeRef.current = false;
      setTutorialOpen(false);
      handleSelectTab(tutorialReturnTabRef.current, { skipAnimation: true });
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
      return;
    }

    const result = await completeTutorial();
    if (!result) return;
    clearRealtimeDraft();
    setSelectedExercise('');
    setHistorySelectedDate(null);
    lastSelectedCategoryRef.current = 'chest';
    setCardioCategorySelected(false);
    recordCtrl.resetFormToCreateMode(formatLocalDate(new Date()));
    handleSelectTab('record', { skipAnimation: true });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
    if (result.clearedSample) {
      showToast('チュートリアル完了！サンプルデータを消去しました。最初の記録をつけてみましょう。', false);
    }
  }, [completeTutorial, handleSelectTab, recordCtrl, setTutorialOpen, showToast]);

  const handlePrevMonth = useCallback(() => {
    setHistoryCalendarMonth((prevM) => {
      if (prevM === null) return 0;
      if (prevM <= 0) {
        setHistoryCalendarYear((prevY) => (prevY === null ? 2026 : prevY - 1));
        return 11;
      }
      return prevM - 1;
    });
  }, []);

  const handleNextMonth = useCallback(() => {
    setHistoryCalendarMonth((prevM) => {
      if (prevM === null) return 0;
      if (prevM >= 11) {
        setHistoryCalendarYear((prevY) => (prevY === null ? 2026 : prevY + 1));
        return 0;
      }
      return prevM + 1;
    });
  }, []);

  const handleNavigateMonth = useCallback((year: number, monthIndex: number) => {
    setHistoryCalendarYear(year);
    setHistoryCalendarMonth(monthIndex);
  }, []);

  const handleTodayCalendar = useCallback(() => {
    const today = new Date();
    setHistoryCalendarYear(today.getFullYear());
    setHistoryCalendarMonth(today.getMonth());
    setHistorySelectedDate(formatLocalDate(today));
  }, []);

  const handleSelectCalendarDate = useCallback((dateStr: string) => {
    setHistorySelectedDate((prev) => (prev === dateStr ? null : dateStr));
  }, []);

  if (historyError) {
    return <HistoryRecovery error={historyError} onRetry={() => refresh(true)} />;
  }

  return (
    <>
      {!recording && (
        <AppHeader
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          usingSampleData={usingSampleData}
          theme={theme}
          onToggleTheme={toggleTheme}
          settingsModalOpen={settingsModalOpen}
          settingsBtnRef={settingsBtnRef}
          onOpenSettings={() => setSettingsModalOpen(true)}
          inert={isBackgroundBlocked}
        />
      )}

      <main
        ref={appMainRef}
        className="app-main"
        aria-hidden={isBackgroundBlocked ? true : undefined}
        {...(isBackgroundBlocked ? { inert: true as unknown as boolean } : {})}
      >
        <div id="swipeStage" ref={swipeStageRef} className="swipe-stage">
          <RecordView
            inWorkout={showWorkout || cardioActive}
            changingFrom={cardioActive
              ? (cardio.changing ? cardio.exerciseName : null)
              : (changingExercise ? recordCtrl.exerciseName : null)}
            onBeginExerciseChange={cardioActive ? cardio.beginChange : inWorkout ? recordCtrl.beginExerciseChange : undefined}
            onBack={cardioActive ? cardio.cancel : recordCtrl.leaveWorkout}
            selectionError={(cardioMode ? cardio.error?.message : recordCtrl.realtimeError) || historyError}
            isActive={activeTab === 'record'}
            skipAnimation={skipTabAnimation}
            presetModalOpen={presetModalOpen}
            presetToggleBtnRef={presetToggleBtnRef}
            plateCalcOpen={plateCalcOpen}
            plateCalcBtnRef={plateCalcBtnRef}
            platePrefs={plateCtrl.prefs}
            onOpenPlateCalc={handleOpenPlateCalc}
            viewRef={registerViewRef('record')}
            workouts={workouts}
            strengthWorkouts={strengthWorkouts}
            cardio={cardio}
            cardioMode={cardioMode}
            showCardioCategory={hydrated}
            exercisePresets={exercisePresets}
            selectedDate={cardio.draft?.date ?? recordCtrl.selectedDate}
            onChangeDate={(date) => {
              if (cardioActive) cardio.update({ date });
              else {
                if (cardioMode) cardio.clearError();
                recordCtrl.setSelectedDate(date);
              }
            }}
            selectedBodyPart={
              exerciseChange?.bodyPart ??
              (tutorialOpen && usingSampleData ? 'chest' : recordCtrl.selectedBodyPart)
            }
            onSelectCategory={handleSelectCategory}
            exerciseName={
              cardioActive
                ? cardio.changing
                  ? cardio.query
                  : cardio.exerciseName
                : exerciseChange?.name ??
                  (tutorialOpen && usingSampleData
                    ? 'ベンチプレス'
                    : showWorkout && tutorialOpen && !recordCtrl.exerciseName
                    ? 'ベンチプレス'
                    : recordCtrl.exerciseName)
            }
            onChangeExerciseName={cardioActive ? cardio.setQuery : recordCtrl.updateExerciseName}
            onSelectPresetExercise={handleSelectExercise}
            onOpenPresetEditor={() => setPresetModalOpen(true)}
            memo={recordCtrl.memo}
            onChangeMemo={recordCtrl.updateMemo}
            sets={recordCtrl.sets}
            activeWeightIdx={recordCtrl.activeWeightIdx}
            setActiveWeightIdx={recordCtrl.setActiveWeightIdx}
            fieldError={recordCtrl.fieldError}
            editingId={cardioMode ? null : recordCtrl.editingId}
            prevSession={recordCtrl.prevSession}
            progressStats={recordCtrl.progressStats}
            inputExerciseRef={recordCtrl.inputExerciseRef}
            timerVisible={timerCtrl.timer.visible}
            timerAutoStart={timerCtrl.timer.autoStart}
            onToggleTimerOpen={() => (timerCtrl.timer.visible ? timerCtrl.close() : timerCtrl.open())}
            onToggleAutoStart={timerCtrl.toggleAutoStart}
            onCopyAllPrevField={recordCtrl.copyAllPreviousField}
            onCopyPrevSingleField={recordCtrl.copySinglePreviousField}
            onInheritPrevRow={recordCtrl.inheritPrevRow}
            onFieldChange={recordCtrl.updateSetField}
            onStepField={recordCtrl.stepSetField}
            onSliderChange={recordCtrl.applySliderWeight}
            onSetZero={recordCtrl.setZeroWeight}
            onToggleCompleted={recordCtrl.toggleSetCompleted}
            onRemoveSet={recordCtrl.removeSetRow}
            onAddSet={recordCtrl.addSetRow}
            onCancelEdit={async () => {
              if (await recordCtrl.confirmDiscard()) recordCtrl.exitEditMode();
            }}
            onStartEditWorkout={handleStartEdit}
          />

          <GrowthView
            isActive={activeTab === 'growth'}
            viewRef={registerViewRef('growth')}
            workouts={workouts}
            selectedExercise={selectedExercise}
            onSelectExercise={setSelectedExercise}
            growthPeriod={growthPeriod}
            onChangeGrowthPeriod={setGrowthPeriod}
            growthMetric={growthMetric}
            onChangeGrowthMetric={setGrowthMetric}
            cardioGrowthMetric={cardioGrowthMetric}
            onChangeCardioGrowthMetric={setCardioGrowthMetric}
          />

          <BalanceView
            detailTarget={detailTarget}
            onDetail={setDetailTarget}
            isActive={activeTab === 'balance'}
            viewRef={registerViewRef('balance')}
            workouts={strengthWorkouts}
            balancePeriod={balancePeriod}
            onChangeBalancePeriod={setBalancePeriod}
            balanceChartType={balanceChartType}
            onChangeBalanceChartType={setBalanceChartType}
            balanceMetric={balanceMetric}
            onChangeBalanceMetric={setBalanceMetric}
          />

          <HistoryView
            isActive={activeTab === 'history'}
            viewRef={registerViewRef('history')}
            workouts={workouts}
            partFilter={historyPartFilter}
            onChangePartFilter={setHistoryPartFilter}
            searchQuery={historyQuery}
            onChangeSearchQuery={setHistoryQuery}
            calendarYear={historyCalendarYear}
            calendarMonth={historyCalendarMonth}
            selectedDate={historySelectedDate}
            onPrevMonth={handlePrevMonth}
            onNextMonth={handleNextMonth}
            onNavigateMonth={handleNavigateMonth}
            onToday={handleTodayCalendar}
            onSelectCalendarDate={handleSelectCalendarDate}
            onClearSelectedDate={() => setHistorySelectedDate(null)}
            onAddForDate={async (targetDate) => {
              if (!(await recordCtrl.confirmDiscard())) {
                handleSelectTab('record');
                return;
              }
              cardio.clearError();
              const targetCategory: ExerciseGroup =
                historyPartFilter === 'all' ? lastSelectedCategoryRef.current : historyPartFilter;
              if (targetCategory === 'cardio') {
                setCardioCategorySelected(true);
                recordCtrl.resetFormToCreateMode(targetDate, recordCtrl.selectedBodyPart);
              } else {
                setCardioCategorySelected(false);
                lastSelectedCategoryRef.current = targetCategory;
                recordCtrl.resetFormToCreateMode(targetDate, targetCategory);
              }
              handleSelectTab('record');
              requestAnimationFrame(() => {
                recordCtrl.inputExerciseRef.current?.focus();
              });
            }}
            onEditWorkout={handleStartEdit}
            onDeleteWorkout={handleDeleteHistoryItem}
            importStatusBanner={importStatusBanner}
            onDismissImportStatus={() => setImportStatusBanner(null)}
          />
        </div>
      </main>

      <div
        ref={bottomDockRef}
        className={`bottom-dock-stack${showSaveBar ? ' has-save-bar' : ''}${timerCtrl.timer.visible && !hideTimer ? ' has-timer' : ''}${timerCtrl.timer.visible && !hideTimer && timerCtrl.timer.compact ? ' is-timer-compact' : ''}`}
      >
        {!hideTimer && <IntervalTimerDock
          timer={timerCtrl.timer}
          isFlashing={timerCtrl.isFlashing}
          inert={isBackgroundBlocked}
          onToggleRunning={timerCtrl.toggleRunning}
          onAdjust={timerCtrl.adjust}
          onReset={timerCtrl.reset}
          onToggleMute={timerCtrl.toggleMute}
          onToggleAutoStart={timerCtrl.toggleAutoStart}
          onToggleExpandMobile={timerCtrl.toggleExpandMobile}
          onToggleCompact={timerCtrl.toggleCompact}
          onExpandFromCompact={timerCtrl.expandFromCompact}
          onClose={() => timerCtrl.close({ allowUndo: true })}
          onSelectPreset={(sec) => timerCtrl.start(sec)}
        />}

        {showSaveBar ? (
          <StickySaveBar
            cardio={cardio.draft}
            conflicted={cardioActive ? cardio.conflicted : recordCtrl.conflicted}
            completedCount={cardio.draft ? 0 : recordCtrl.progressStats.completedCount}
            totalCount={cardioActive ? 1 : recordCtrl.progressStats.totalCount}
            completedVolume={recordCtrl.progressStats.completedVolume}
            bestOneRM={recordCtrl.progressStats.bestOneRM}
            editingId={cardio.draft ? cardio.draft.editingId : recordCtrl.editingId}
            realtimeError={(cardioActive ? cardio.error?.message : recordCtrl.realtimeError) || historyError}
            onFinish={cardioActive ? cardio.save : recordCtrl.handleFinishWorkout}
            inert={isBackgroundBlocked}
          />
        ) : null}
      </div>

      {!recording && <MobileBottomNav activeTab={activeTab} onSelectTab={handleSelectTab} inert={isBackgroundBlocked} />}

      <PresetEditorModal
        isOpen={presetModalOpen}
        initialBodyPart={cardioMode ? 'cardio' : recordCtrl.selectedBodyPart}
        exercisePresets={exercisePresets}
        workouts={workouts}
        onClose={handleClosePresetModal}
        onAddPreset={handleAddPreset}
        onRemovePreset={handleRemovePreset}
        onResetPart={handleResetPresets}
      />

      <PlateCalculatorModal
        isOpen={plateCalcOpen}
        targetSetIndex={plateCalcTarget.setIdx}
        initialWeight={plateCalcTarget.initialWeight}
        prefs={plateCtrl.prefs}
        isDefaultPlates={plateCtrl.isDefaultPlates}
        onChangeBarWeight={plateCtrl.setBarWeight}
        onTogglePlate={plateCtrl.togglePlate}
        onResetPlatePrefs={plateCtrl.resetPlatePrefs}
        onApplyWeight={handleApplyPlateWeight}
        onClose={handleClosePlateCalc}
      />

      <SettingsModal
        isOpen={settingsModalOpen}
        isBlockedByChildModal={confirmOpen || pendingImport !== null}
        workoutCount={workouts.length}
        timerAutoStart={timerCtrl.timer.autoStart}
        onToggleTimerAutoStart={timerCtrl.toggleAutoStart}
        importStatusBanner={importStatusBanner}
        onDismissImportStatus={() => setImportStatusBanner(null)}
        onClose={handleCloseSettingsModal}
        onSelectImportFile={handleSelectImportFile}
        onExportJson={handleExportJson}
        onClearAll={handleClearAllWorkouts}
        onReplayTutorial={handleReplayTutorial}
        importBtnRef={importBtnRef}
      />

      <ImportJsonModal
        pendingImport={pendingImport}
        busy={saving}
        currentWorkoutCount={pendingImport?.expected.length ?? workouts.length}
        onClose={handleCloseImportModal}
        onConfirmImport={handleConfirmImport}
      />

      <ConfirmModal
        isOpen={confirmOpen}
        title={confirmState?.title || '確認'}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'OK'}
        cancelLabel={confirmState?.cancelLabel || 'キャンセル'}
        isDanger={Boolean(confirmState?.isDanger)}
        onConfirm={acceptConfirm}
        onCancel={cancelConfirm}
      />

      <TutorialOverlay
        isOpen={tutorialOpen}
        showSampleClearNote={usingSampleData}
        onPrepareStep={handlePrepareTutorialStep}
        onComplete={handleCompleteTutorial}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
