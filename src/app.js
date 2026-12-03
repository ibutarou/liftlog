(function (root) {
  'use strict';

  const {
    Constants,
    Icons,
    Calculations,
    Storage,
    Charts,
    Views,
    TimerController,
    PresetModal,
    RecordController,
    SwipeNavigation,
    Tutorial,
    ImportModal,
    ConfirmModal,
  } = root.LiftLog;

  const { BODY_PART_MAP, UI_TIMING } = Constants;
  const { formatLocalDate } = Calculations;
  const { UI_ICONS } = Icons;

  const savedRealtimeDraft = Storage.loadRealtimeDraft();
  const savedTimerPrefs = Storage.loadTimerPrefs();
  const now = new Date();

  const els = {
    appHeader: document.querySelector('.app-header'),
    appMain: document.querySelector('.app-main'),
    mobileBottomNav: document.querySelector('.mobile-bottom-nav'),
    swipeStage: document.getElementById('swipeStage'),
    desktopTabs: document.querySelectorAll('.desktop-nav .nav-tab'),
    mobileTabs: document.querySelectorAll('.mobile-bottom-nav .mobile-tab'),
    views: {
      record: document.getElementById('view-record'),
      growth: document.getElementById('view-growth'),
      balance: document.getElementById('view-balance'),
      history: document.getElementById('view-history'),
    },
    sampleDataBadge: document.getElementById('sampleDataBadge'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    workoutForm: document.getElementById('workoutForm'),
    recordHeading: document.getElementById('record-heading'),
    cancelEditBtn: document.getElementById('cancelEditBtn'),
    realtimeFormBody: document.getElementById('realtimeFormBody'),
    realtimePrevBar: document.getElementById('realtimePrevBar'),
    realtimeProgressSummary: document.getElementById('realtimeProgressSummary'),
    openTimerBtn: document.getElementById('openTimerBtn'),
    realtimeAutoTimerToggle: document.getElementById('realtimeAutoTimerToggle'),
    realtimeSetsList: document.getElementById('realtimeSetsList'),
    addRealtimeSetBtn: document.getElementById('addRealtimeSetBtn'),
    realtimeMemo: document.getElementById('realtimeMemo'),
    realtimeSaveBar: document.getElementById('realtimeSaveBar'),
    realtimeSaveStatus: document.getElementById('realtimeSaveStatus'),
    realtimeError: document.getElementById('realtimeError'),
    finishRealtimeBtn: document.getElementById('finishRealtimeBtn'),
    timerFlashOverlay: document.getElementById('timerFlashOverlay'),
    intervalTimerBar: document.getElementById('intervalTimerBar'),
    timerProgressTrack: document.getElementById('timerProgressTrack'),
    timerProgressFill: document.getElementById('timerProgressFill'),
    timerDisplay: document.getElementById('timerDisplay'),
    timerWarningBadge: document.getElementById('timerWarningBadge'),
    timerFinishedBadge: document.getElementById('timerFinishedBadge'),
    timerMinus15Btn: document.getElementById('timerMinus15Btn'),
    timerToggleBtn: document.getElementById('timerToggleBtn'),
    timerPlus15Btn: document.getElementById('timerPlus15Btn'),
    timerResetBtn: document.getElementById('timerResetBtn'),
    timerMuteBtn: document.getElementById('timerMuteBtn'),
    timerExpandBtn: document.getElementById('timerExpandBtn'),
    timerCloseBtn: document.getElementById('timerCloseBtn'),
    timerPresetsRow: document.getElementById('timerPresetsRow'),
    timerPresetBtns: document.querySelectorAll('[data-timer-preset]'),
    inputDate: document.getElementById('inputDate'),
    bodyPartSelector: document.getElementById('bodyPartSelector'),
    inputExercise: document.getElementById('inputExercise'),
    exerciseSuggestions: document.getElementById('exerciseSuggestions'),
    presetChipsLabel: document.getElementById('presetChipsLabel'),
    togglePresetEditBtn: document.getElementById('togglePresetEditBtn'),
    presetExerciseChips: document.getElementById('presetExerciseChips'),
    presetEditorModal: document.getElementById('presetEditorModal'),
    closePresetModalBtn: document.getElementById('closePresetModalBtn'),
    presetModalPartTabs: document.getElementById('presetModalPartTabs'),
    presetModalPartLabel: document.getElementById('presetModalPartLabel'),
    presetModalCount: document.getElementById('presetModalCount'),
    presetModalChips: document.getElementById('presetModalChips'),
    newPresetInput: document.getElementById('newPresetInput'),
    addPresetBtn: document.getElementById('addPresetBtn'),
    presetFromHistoryRow: document.getElementById('presetFromHistoryRow'),
    resetPresetsBtn: document.getElementById('resetPresetsBtn'),
    donePresetEditBtn: document.getElementById('donePresetEditBtn'),
    selectedDateBadge: document.getElementById('selectedDateBadge'),
    dayWorkoutsList: document.getElementById('dayWorkoutsList'),
    quickSummaryGrid: document.getElementById('quickSummaryGrid'),
    growthExerciseSelect: document.getElementById('growthExerciseSelect'),
    growthExerciseChips: document.getElementById('growthExerciseChips'),
    growthPeriodFilterGroup: document.getElementById('growthPeriodFilterGroup'),
    growthMetricBtns: document.querySelectorAll('[data-growth-metric]'),
    growthKpiGrid: document.getElementById('growthKpiGrid'),
    growthChartContainer: document.getElementById('growthChartContainer'),
    growthHistoryCount: document.getElementById('growthHistoryCount'),
    growthHistoryShell: document.getElementById('growthHistoryShell'),
    growthHistoryTable: document.getElementById('growthHistoryTable'),
    periodFilterGroup: document.getElementById('periodFilterGroup'),
    balanceSummaryStrip: document.getElementById('balanceSummaryStrip'),
    balanceAdviceList: document.getElementById('balanceAdviceList'),
    balanceChartBtns: document.querySelectorAll('[data-balance-chart]'),
    balanceMetricBtns: document.querySelectorAll('[data-balance-metric]'),
    balanceChartContainer: document.getElementById('balanceChartContainer'),
    balanceBreakdownTable: document.getElementById('balanceBreakdownTable'),
    importJsonBtn: document.getElementById('importJsonBtn'),
    importJsonFileInput: document.getElementById('importJsonFileInput'),
    historyImportStatus: document.getElementById('historyImportStatus'),
    importJsonModal: document.getElementById('importJsonModal'),
    closeImportModalBtn: document.getElementById('closeImportModalBtn'),
    cancelImportModalBtn: document.getElementById('cancelImportModalBtn'),
    confirmImportBtn: document.getElementById('confirmImportBtn'),
    importModalFileName: document.getElementById('importModalFileName'),
    importModalSummary: document.getElementById('importModalSummary'),
    importModalWarnings: document.getElementById('importModalWarnings'),
    importSettingsSection: document.getElementById('importSettingsSection'),
    importSettingsCheckbox: document.getElementById('importSettingsCheckbox'),
    importSettingsLabel: document.getElementById('importSettingsLabel'),
    confirmActionModal: document.getElementById('confirmActionModal'),
    closeConfirmModalBtn: document.getElementById('closeConfirmModalBtn'),
    cancelConfirmModalBtn: document.getElementById('cancelConfirmModalBtn'),
    okConfirmModalBtn: document.getElementById('okConfirmModalBtn'),
    confirmModalTitle: document.getElementById('confirmModalTitle'),
    confirmModalMessage: document.getElementById('confirmModalMessage'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    clearAllBtn: document.getElementById('clearAllBtn'),
    calPrevMonthBtn: document.getElementById('calPrevMonthBtn'),
    calMonthLabel: document.getElementById('calMonthLabel'),
    calNextMonthBtn: document.getElementById('calNextMonthBtn'),
    calTodayBtn: document.getElementById('calTodayBtn'),
    calMonthSummary: document.getElementById('calMonthSummary'),
    historyCalendarGrid: document.getElementById('historyCalendarGrid'),
    calPartLegend: document.getElementById('calPartLegend'),
    historyPartFilter: document.getElementById('historyPartFilter'),
    historySearchInput: document.getElementById('historySearchInput'),
    historyDateBanner: document.getElementById('historyDateBanner'),
    historyList: document.getElementById('historyList'),
    tutorialOverlay: document.getElementById('tutorialOverlay'),
    tutorialSpotlight: document.getElementById('tutorialSpotlight'),
    tutorialCard: document.getElementById('tutorialCard'),
    tutorialStepBadge: document.getElementById('tutorialStepBadge'),
    tutorialDots: document.getElementById('tutorialDots'),
    tutorialSkipBtn: document.getElementById('tutorialSkipBtn'),
    tutorialTitle: document.getElementById('tutorialTitle'),
    tutorialBody: document.getElementById('tutorialBody'),
    tutorialNote: document.getElementById('tutorialNote'),
    tutorialPrevBtn: document.getElementById('tutorialPrevBtn'),
    tutorialNextBtn: document.getElementById('tutorialNextBtn'),
    toastContainer: document.getElementById('toastContainer'),
  };

  const state = {
    workouts: Storage.loadWorkouts(),
    exercisePresets: Storage.loadPresets(),
    isPresetModalOpen: false,
    presetModalBodyPart: 'chest',
    theme: Storage.loadTheme(),
    activeTab: 'record',
    selectedBodyPart: savedRealtimeDraft && BODY_PART_MAP[savedRealtimeDraft.bodyPart] ? savedRealtimeDraft.bodyPart : 'chest',
    selectedExercise: '',
    growthPeriod: 'all',
    growthMetric: 'oneRM',
    balancePeriod: 14,
    balanceChartType: 'radar',
    balanceMetric: 'sets',
    historyPartFilter: 'all',
    historyQuery: '',
    historyCalendarYear: now.getFullYear(),
    historyCalendarMonth: now.getMonth(),
    historySelectedDate: null,
    editingId: null,
    realtime: {
      exerciseName: savedRealtimeDraft ? savedRealtimeDraft.exerciseName : '',
      memo: savedRealtimeDraft ? savedRealtimeDraft.memo : '',
      sets: savedRealtimeDraft ? savedRealtimeDraft.sets : null,
      activeWeightIdx: null,
      prefilledForExercise: '',
    },
    timer: {
      durationSec: savedTimerPrefs.durationSec,
      remainingMs: savedTimerPrefs.durationSec * 1000,
      endTimestamp: null,
      status: 'idle',
      muted: savedTimerPrefs.muted,
      autoStart: savedTimerPrefs.autoStart,
      visible: false,
      expandedMobile: false,
    },
  };

  function applyTheme(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    state.theme = resolved;
    document.documentElement.dataset.theme = resolved;

    if (els.themeToggleBtn) {
      const isDark = resolved === 'dark';
      const iconEl = els.themeToggleBtn.querySelector('.theme-toggle-icon');
      const labelEl = els.themeToggleBtn.querySelector('.theme-toggle-label');
      if (iconEl) iconEl.innerHTML = isDark ? UI_ICONS.sun : UI_ICONS.moon;
      if (labelEl) labelEl.textContent = isDark ? 'ライト' : 'ダーク';
      els.themeToggleBtn.setAttribute('aria-pressed', String(isDark));
      els.themeToggleBtn.setAttribute(
        'aria-label',
        isDark ? 'ライトテーマに切り替え' : 'ダークテーマに切り替え'
      );
    }
  }

  function showToast(message, variant, options) {
    const isPR = variant === true || variant === 'pr';
    const isError = variant === 'error';
    const toast = document.createElement('div');
    toast.className = `toast${isPR ? ' is-pr' : ''}${isError ? ' is-error' : ''}`;
    if (isPR) {
      const iconSpan = document.createElement('span');
      iconSpan.className = 'toast-icon';
      iconSpan.setAttribute('aria-hidden', 'true');
      iconSpan.innerHTML = UI_ICONS.trophy;
      toast.appendChild(iconSpan);
    }
    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    toast.appendChild(textSpan);

    const hasAction = Boolean(options && options.actionLabel && typeof options.onAction === 'function');
    const durationMs = (options && options.durationMs) || UI_TIMING.toastDurationMs;
    let dismissTimer = null;

    if (hasAction) {
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'toast-action-btn';
      actionBtn.textContent = options.actionLabel;
      actionBtn.addEventListener('click', () => {
        if (dismissTimer) clearTimeout(dismissTimer);
        toast.remove();
        options.onAction();
      });
      toast.appendChild(actionBtn);
    }

    els.toastContainer.appendChild(toast);
    dismissTimer = setTimeout(() => {
      toast.remove();
    }, durationMs);
  }

  function updateSampleBadge() {
    els.sampleDataBadge.hidden = !Storage.isUsingSampleData();
  }

  const views = Views.createViews({
    state,
    els,
    Constants,
    Calculations,
    Charts,
    Icons,
  });

  const timerController = TimerController.createTimerController({
    state,
    els,
    Storage,
    Calculations,
    Constants,
    Icons,
    showToast,
  });

  const confirmModal = ConfirmModal.createConfirmModal({
    els,
  });

  const recordController = RecordController.createRecordController({
    state,
    els,
    Storage,
    Constants,
    Calculations,
    Charts,
    Icons,
    showToast,
    onWorkoutSaved: () => refreshAllViews(),
    onWorkoutCompleted: () => timerController.close(),
    onTimerAutoStart: () => timerController.start(state.timer.durationSec),
    onToggleAutoStart: () => timerController.toggleAutoStart(),
    confirmAction: (options) => confirmModal.open(options),
    onEditStarted: () => {
      setActiveTab('record');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    onDateChanged: () => views.renderRecordSide(),
  });

  if (!state.realtime.sets) {
    state.realtime.sets = recordController.createDefaultRealtimeSets();
  }

  const presetModal = PresetModal.createPresetModal({
    state,
    els,
    Storage,
    Constants,
    Calculations,
    Charts,
    showToast,
    onPresetsChanged: () => recordController.renderExerciseSuggestions(),
  });

  let lastErrorToastAt = 0;
  let lastErrorToastMsg = '';
  Storage.onStorageError((errInfo) => {
    const nowTs = Date.now();
    if (errInfo.message === lastErrorToastMsg && nowTs - lastErrorToastAt < 3000) {
      return;
    }
    lastErrorToastAt = nowTs;
    lastErrorToastMsg = errInfo.message;
    showToast(errInfo.message, 'error');
  });

  const importModal = ImportModal.createImportModal({
    state,
    els,
    Storage,
    Charts,
    showToast,
    onImported: (_result, _parsed, meta) => {
      if (state.editingId && !state.workouts.some((w) => w.id === state.editingId)) {
        recordController.resetFormToCreateMode(false);
      }
      state.historySelectedDate = null;
      if (meta && meta.settingsApplied) {
        timerController.render();
        recordController.renderAutoTimerSwitch();
      }
      refreshAllViews();
    },
  });

  function renderTabContent(tab) {
    if (tab === 'growth') views.renderGrowthView();
    if (tab === 'balance') views.renderBalanceView();
    if (tab === 'history') views.renderHistoryView();
    if (tab === 'record') views.renderRecordSide();
  }

  function updateTabNavActive(tab) {
    els.desktopTabs.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tab);
    });
    els.mobileTabs.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tab);
    });
  }

  let swipeNavigation = null;

  function setActiveTab(tab, options) {
    if (!els.views[tab]) return;
    if (swipeNavigation && !(options && options.fromSwipeCleanup)) {
      swipeNavigation.resetVisuals();
    }
    state.activeTab = tab;

    const skipAnimation = Boolean(options && options.skipAnimation);
    const skipRender = Boolean(options && options.skipRender);
    Object.entries(els.views).forEach(([key, section]) => {
      const active = key === tab;
      section.hidden = !active;
      section.classList.toggle('is-active', active);
      section.classList.toggle('is-fade-in', active && !skipAnimation);
    });

    updateTabNavActive(tab);
    document.body.classList.toggle('is-record-tab', tab === 'record');
    if (!skipRender) {
      renderTabContent(tab);
    }
  }

  swipeNavigation = SwipeNavigation.createSwipeNavigation({
    state,
    els,
    Constants,
    Calculations,
    renderTabContent,
    updateTabNavActive,
    setActiveTab,
  });

  function refreshAllViews() {
    updateSampleBadge();
    recordController.renderExerciseSuggestions();
    views.renderRecordSide();
    recordController.renderRealtimeMode();
    if (state.activeTab === 'growth') views.renderGrowthView();
    if (state.activeTab === 'balance') views.renderBalanceView();
    if (state.activeTab === 'history') views.renderHistoryView();
  }

  const tutorial = Tutorial.createTutorial({
    state,
    els,
    Storage,
    Calculations,
    setActiveTab,
    recordController,
    views,
    refreshAllViews,
    showToast,
  });

  function bindEvents() {
    [...els.desktopTabs, ...els.mobileTabs].forEach((btn) => {
      btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
    });

    els.dayWorkoutsList.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-edit-id]');
      if (btn) recordController.startEditWorkout(btn.dataset.editId);
    });

    // Growth controls
    els.growthExerciseSelect.addEventListener('change', () => {
      state.selectedExercise = els.growthExerciseSelect.value;
      views.renderGrowthView();
    });

    els.growthExerciseChips.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-growth-chip]');
      if (!btn) return;
      state.selectedExercise = btn.dataset.growthChip;
      views.renderGrowthView();
    });

    els.growthMetricBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.growthMetric = btn.dataset.growthMetric;
        views.renderGrowthView();
      });
    });

    if (els.growthPeriodFilterGroup) {
      els.growthPeriodFilterGroup.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-growth-period]');
        if (!btn) return;
        const val = btn.dataset.growthPeriod;
        state.growthPeriod = val === 'all' ? 'all' : Number(val);
        views.renderGrowthView();
      });
    }

    if (els.growthHistoryTable) {
      els.growthHistoryTable.addEventListener('scroll', views.updateHistoryTableScrollFade, {
        passive: true,
      });
    }

    let growthResizeTimer = null;
    window.addEventListener('resize', () => {
      if (state.activeTab !== 'growth') return;
      clearTimeout(growthResizeTimer);
      growthResizeTimer = setTimeout(() => {
        views.renderGrowthView();
      }, UI_TIMING.resizeDebounceMs);
    });

    // Balance controls
    els.periodFilterGroup.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-period]');
      if (!btn) return;
      const val = btn.dataset.period;
      state.balancePeriod = val === 'all' ? 'all' : Number(val);
      views.renderBalanceView();
    });

    els.balanceChartBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.balanceChartType = btn.dataset.balanceChart;
        views.renderBalanceView();
      });
    });

    els.balanceMetricBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.balanceMetric = btn.dataset.balanceMetric;
        views.renderBalanceView();
      });
    });

    // History calendar & list controls
    els.calPrevMonthBtn.addEventListener('click', () => {
      if (state.historyCalendarMonth === 0) {
        state.historyCalendarYear -= 1;
        state.historyCalendarMonth = 11;
      } else {
        state.historyCalendarMonth -= 1;
      }
      views.renderHistoryView();
    });

    els.calNextMonthBtn.addEventListener('click', () => {
      if (state.historyCalendarMonth === 11) {
        state.historyCalendarYear += 1;
        state.historyCalendarMonth = 0;
      } else {
        state.historyCalendarMonth += 1;
      }
      views.renderHistoryView();
    });

    els.calTodayBtn.addEventListener('click', () => {
      const today = new Date();
      state.historyCalendarYear = today.getFullYear();
      state.historyCalendarMonth = today.getMonth();
      views.renderHistoryView();
    });

    els.historyCalendarGrid.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-cal-date]');
      if (!btn) return;
      const dateStr = btn.dataset.calDate;
      if (state.historySelectedDate === dateStr) {
        state.historySelectedDate = null;
      } else {
        state.historySelectedDate = dateStr;
        const parts = dateStr.split('-');
        if (parts.length === 3) {
          state.historyCalendarYear = Number(parts[0]);
          state.historyCalendarMonth = Number(parts[1]) - 1;
        }
      }
      views.renderHistoryView();
    });

    els.historyDateBanner.addEventListener('click', (ev) => {
      const clearBtn = ev.target.closest('#clearSelectedDateBtn');
      if (!clearBtn) return;
      state.historySelectedDate = null;
      views.renderHistoryView();
    });

    els.historyPartFilter.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-history-part]');
      if (!btn) return;
      state.historyPartFilter = btn.dataset.historyPart;
      views.renderHistoryView();
    });

    els.historySearchInput.addEventListener('input', () => {
      state.historyQuery = els.historySearchInput.value;
      views.renderHistoryView();
    });

    els.historyList.addEventListener('click', async (ev) => {
      const addDateBtn = ev.target.closest('[data-add-for-date]');
      if (addDateBtn) {
        const targetDate = addDateBtn.dataset.addForDate;
        els.inputDate.value = targetDate;
        recordController.resetFormToCreateMode(true);
        views.renderRecordSide();
        setActiveTab('record');
        els.inputExercise.focus();
        return;
      }
      const editBtn = ev.target.closest('[data-edit-id]');
      if (editBtn) {
        recordController.startEditWorkout(editBtn.dataset.editId);
        return;
      }
      const delBtn = ev.target.closest('[data-delete-id]');
      if (delBtn) {
        const id = delBtn.dataset.deleteId;
        const ok = await confirmModal.open({
          title: '記録を削除',
          message: 'このトレーニング記録を削除しますか？\n削除した記録は元に戻せません。',
          confirmLabel: '削除する',
          cancelLabel: 'キャンセル',
          isDanger: true,
        });
        if (!ok) return;
        state.workouts = Storage.deleteWorkout(state.workouts, id);
        if (state.editingId === id) {
          recordController.resetFormToCreateMode(false);
        }
        refreshAllViews();
        showToast('記録を削除しました', false);
      }
    });

    if (els.themeToggleBtn) {
      els.themeToggleBtn.addEventListener('click', () => {
        const next = state.theme === 'dark' ? 'light' : 'dark';
        Storage.saveTheme(next);
        applyTheme(next);
      });
    }

    els.exportJsonBtn.addEventListener('click', () => {
      const json = Storage.exportWorkoutsJson(state.workouts, {
        presets: state.exercisePresets,
        timerPrefs: {
          durationSec: state.timer.durationSec,
          muted: state.timer.muted,
          autoStart: state.timer.autoStart,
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
    });

    els.clearAllBtn.addEventListener('click', async () => {
      if (state.workouts.length === 0) return;
      const ok = await confirmModal.open({
        title: '全データを削除',
        message: '保存されている全ての記録を削除しますか？（元に戻せません）',
        confirmLabel: 'すべて削除',
        cancelLabel: 'キャンセル',
        isDanger: true,
      });
      if (!ok) return;
      const today = new Date();
      state.workouts = Storage.clearWorkouts();
      state.selectedExercise = '';
      state.historySelectedDate = null;
      state.historyCalendarYear = today.getFullYear();
      state.historyCalendarMonth = today.getMonth();
      recordController.resetFormToCreateMode(false);
      importModal.hideStatusBanner();
      refreshAllViews();
      showToast('全データを削除しました', false);
    });
  }

  function init() {
    applyTheme(state.theme);
    document.body.classList.toggle('is-record-tab', state.activeTab === 'record');
    els.inputDate.value = formatLocalDate(new Date());
    if (state.realtime.exerciseName) {
      els.inputExercise.value = state.realtime.exerciseName;
      recordController.applyAutoPrefillIfUntouched(state.realtime.exerciseName);
    }
    if (els.realtimeMemo && state.realtime.memo) {
      els.realtimeMemo.value = state.realtime.memo;
    }
    recordController.renderBodyPartPills();
    recordController.renderRealtimeMode();
    timerController.render();
    presetModal.bindEvents();
    importModal.bindEvents();
    confirmModal.bindEvents();
    recordController.bindEvents();
    timerController.bindEvents();
    bindEvents();
    swipeNavigation.bind();
    refreshAllViews();
    tutorial.bindAndMaybeStart();
  }

  init();
})(typeof globalThis !== 'undefined' ? globalThis : window);
