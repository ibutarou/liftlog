(function (root) {
  'use strict';

  /**
   * Manages the on-demand interval timer state machine, Web Audio chime, and dock UI.
   */
  function createTimerController({ state, els, Storage, Calculations, Constants, Icons, showToast }) {
    const { TIMER_CONFIG } = Constants;
    const { formatTimerSeconds, computeTimerRemainingMs, adjustTimerState } = Calculations;
    const { UI_ICONS } = Icons;

    let timerIntervalId = null;
    let timerAudioCtx = null;
    let timerFlashTimeoutId = null;
    let timerAutoHideTimeoutId = null;

    function savePrefs() {
      Storage.saveTimerPrefs({
        durationSec: state.timer.durationSec,
        muted: state.timer.muted,
        autoStart: state.timer.autoStart,
      });
    }

    function clearAutoHide() {
      if (timerAutoHideTimeoutId !== null) {
        clearTimeout(timerAutoHideTimeoutId);
        timerAutoHideTimeoutId = null;
      }
    }

    function unlockAudioContext() {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        if (!timerAudioCtx) {
          timerAudioCtx = new Ctx();
        }
        if (timerAudioCtx.state === 'suspended') {
          timerAudioCtx.resume().catch(() => {});
        }
        return timerAudioCtx;
      } catch {
        return null;
      }
    }

    function playChime() {
      if (state.timer.muted) return;
      const ctx = unlockAudioContext();
      if (!ctx) return;
      try {
        const nowTime = ctx.currentTime;
        const notes = [
          { freq: 880, offset: 0, dur: 0.14 },
          { freq: 880, offset: 0.19, dur: 0.14 },
          { freq: 1174.66, offset: 0.38, dur: 0.28 },
        ];
        notes.forEach(({ freq, offset, dur }) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, nowTime + offset);
          gain.gain.setValueAtTime(0.001, nowTime + offset);
          gain.gain.exponentialRampToValueAtTime(0.18, nowTime + offset + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, nowTime + offset + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(nowTime + offset);
          osc.stop(nowTime + offset + dur + 0.02);
        });
      } catch {
        // Ignore Web Audio failures cleanly
      }
    }

    function triggerFinishedAlert() {
      if (els.timerFlashOverlay) {
        els.timerFlashOverlay.hidden = false;
        els.timerFlashOverlay.classList.remove('is-flashing');
        void els.timerFlashOverlay.offsetWidth;
        els.timerFlashOverlay.classList.add('is-flashing');
        clearTimeout(timerFlashTimeoutId);
        timerFlashTimeoutId = setTimeout(() => {
          if (els.timerFlashOverlay) {
            els.timerFlashOverlay.classList.remove('is-flashing');
            els.timerFlashOverlay.hidden = true;
          }
        }, TIMER_CONFIG.flashDurationMs);
      }

      playChime();

      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(TIMER_CONFIG.vibratePattern);
        }
      } catch {
        // Ignore vibrate permission errors cleanly
      }

      showToast('インターバル終了！次のセットへ進みましょう', false);
    }

    function stopLoop() {
      if (timerIntervalId !== null) {
        clearInterval(timerIntervalId);
        timerIntervalId = null;
      }
    }

    function ensureLoop() {
      if (timerIntervalId !== null) return;
      timerIntervalId = setInterval(tick, TIMER_CONFIG.tickIntervalMs);
    }

    function render() {
      if (!els.intervalTimerBar) return;
      const nowMs = Date.now();
      const remMs = computeTimerRemainingMs(state.timer, nowMs);
      const remSec = Math.ceil(remMs / 1000);
      const totalMs = Math.max(1000, (state.timer.durationSec || TIMER_CONFIG.defaultDurationSec) * 1000);
      const ratio = state.timer.status === 'finished' ? 0 : Math.max(0, Math.min(1, remMs / totalMs));

      const isVisible = Boolean(state.timer.visible);
      els.intervalTimerBar.hidden = !isVisible;
      document.body.classList.toggle('has-timer-dock', isVisible);

      if (els.openTimerBtn) {
        els.openTimerBtn.setAttribute('aria-pressed', String(isVisible));
        els.openTimerBtn.classList.toggle('is-active', isVisible);
        const iconEl = els.openTimerBtn.querySelector('.rt-use-timer-icon');
        const labelEl = els.openTimerBtn.querySelector('.rt-use-timer-label');
        if (iconEl && !iconEl.innerHTML) {
          iconEl.innerHTML = UI_ICONS.timer;
        }
        if (labelEl) {
          labelEl.textContent = isVisible ? 'タイマー表示中' : 'タイマーを使用';
        }
      }

      if (els.timerDisplay) {
        els.timerDisplay.textContent = formatTimerSeconds(remSec);
      }
      if (els.timerProgressFill) {
        els.timerProgressFill.style.width = `${(ratio * 100).toFixed(1)}%`;
      }
      if (els.timerProgressTrack) {
        els.timerProgressTrack.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
      }

      const isRunning = state.timer.status === 'running';
      const isFinished = state.timer.status === 'finished';
      const warningThresholdSec = TIMER_CONFIG.warningThresholdSec || 10;
      const isWarning =
        (state.timer.status === 'running' || state.timer.status === 'paused') &&
        remSec > 0 &&
        remSec <= warningThresholdSec;

      els.intervalTimerBar.classList.toggle('is-running', isRunning);
      els.intervalTimerBar.classList.toggle('is-warning', isWarning);
      els.intervalTimerBar.classList.toggle('is-finished', isFinished);
      els.intervalTimerBar.classList.toggle('is-presets-open', Boolean(state.timer.expandedMobile));
      document.body.classList.toggle(
        'has-timer-presets-open',
        isVisible && Boolean(state.timer.expandedMobile)
      );

      if (els.timerWarningBadge) {
        els.timerWarningBadge.hidden = !isWarning || isFinished;
        if (isWarning && !isFinished) {
          els.timerWarningBadge.textContent = `あと${remSec}秒`;
        }
      }

      if (els.timerFinishedBadge) {
        els.timerFinishedBadge.hidden = !isFinished;
      }

      if (els.timerToggleBtn) {
        const iconSpan = els.timerToggleBtn.querySelector('.timer-toggle-icon');
        const labelSpan = els.timerToggleBtn.querySelector('.timer-toggle-label');
        if (iconSpan) iconSpan.innerHTML = isRunning ? UI_ICONS.pause : UI_ICONS.play;
        if (labelSpan) labelSpan.textContent = isRunning ? '一時停止' : state.timer.status === 'paused' ? '再開' : '開始';
        els.timerToggleBtn.setAttribute('aria-label', isRunning ? 'タイマーを一時停止' : 'タイマーを開始');
      }

      if (els.timerResetBtn && !els.timerResetBtn.innerHTML) {
        els.timerResetBtn.innerHTML = UI_ICONS.reset;
      }

      if (els.timerMuteBtn) {
        els.timerMuteBtn.innerHTML = state.timer.muted ? UI_ICONS.volumeOff : UI_ICONS.volumeOn;
        els.timerMuteBtn.setAttribute('aria-pressed', String(state.timer.muted));
        els.timerMuteBtn.setAttribute(
          'aria-label',
          state.timer.muted ? '通知音をオンにする' : '通知音を消音にする'
        );
      }

      if (els.timerExpandBtn) {
        if (!els.timerExpandBtn.innerHTML) {
          els.timerExpandBtn.innerHTML = UI_ICONS.chevronDown;
        }
        els.timerExpandBtn.setAttribute('aria-expanded', String(Boolean(state.timer.expandedMobile)));
      }

      if (els.timerPresetBtns) {
        els.timerPresetBtns.forEach((btn) => {
          const sec = Number(btn.dataset.timerPreset);
          btn.classList.toggle('is-selected', sec === state.timer.durationSec);
        });
      }
    }

    function tick() {
      if (state.timer.status !== 'running') {
        render();
        return;
      }
      const remMs = computeTimerRemainingMs(state.timer, Date.now());
      if (remMs <= 0) {
        state.timer.status = 'finished';
        state.timer.remainingMs = 0;
        state.timer.endTimestamp = null;
        stopLoop();
        render();
        triggerFinishedAlert();
        clearAutoHide();
        timerAutoHideTimeoutId = setTimeout(() => {
          timerAutoHideTimeoutId = null;
          if (state.timer.status === 'finished') {
            state.timer.visible = false;
            state.timer.status = 'idle';
            state.timer.remainingMs = state.timer.durationSec * 1000;
            state.timer.expandedMobile = false;
            render();
          }
        }, TIMER_CONFIG.autoHideDelayMs);
        return;
      }
      render();
    }

    function open() {
      clearAutoHide();
      unlockAudioContext();
      state.timer.visible = true;
      if (state.timer.status === 'finished') {
        state.timer.status = 'idle';
        state.timer.remainingMs = state.timer.durationSec * 1000;
      }
      render();
    }

    function close() {
      clearAutoHide();
      stopLoop();
      state.timer.visible = false;
      state.timer.status = 'idle';
      state.timer.endTimestamp = null;
      state.timer.remainingMs = state.timer.durationSec * 1000;
      state.timer.expandedMobile = false;
      render();
    }

    function start(durationSecOverride) {
      clearAutoHide();
      unlockAudioContext();
      const parsed = Number(durationSecOverride);
      const sec =
        Number.isFinite(parsed) && parsed >= TIMER_CONFIG.minDurationSec
          ? Math.round(parsed)
          : state.timer.durationSec;
      const nowMs = Date.now();
      state.timer.visible = true;
      state.timer.durationSec = sec;
      state.timer.remainingMs = sec * 1000;
      state.timer.endTimestamp = nowMs + sec * 1000;
      state.timer.status = 'running';
      savePrefs();
      ensureLoop();
      render();
    }

    function pause() {
      clearAutoHide();
      if (state.timer.status !== 'running') return;
      state.timer.remainingMs = computeTimerRemainingMs(state.timer, Date.now());
      state.timer.endTimestamp = null;
      state.timer.status = 'paused';
      stopLoop();
      render();
    }

    function resume() {
      clearAutoHide();
      unlockAudioContext();
      const rem = Number(state.timer.remainingMs) || 0;
      if (rem <= 0) {
        start(state.timer.durationSec);
        return;
      }
      state.timer.visible = true;
      state.timer.endTimestamp = Date.now() + rem;
      state.timer.status = 'running';
      ensureLoop();
      render();
    }

    function reset() {
      clearAutoHide();
      stopLoop();
      state.timer.status = 'idle';
      state.timer.endTimestamp = null;
      state.timer.remainingMs = state.timer.durationSec * 1000;
      render();
    }

    function adjust(deltaSec) {
      clearAutoHide();
      const wasRunning = state.timer.status === 'running';
      state.timer = {
        ...state.timer,
        ...adjustTimerState(state.timer, deltaSec, Date.now()),
      };
      savePrefs();
      if (wasRunning && computeTimerRemainingMs(state.timer, Date.now()) <= 0) {
        tick();
      } else {
        render();
      }
    }

    function toggleAutoStart() {
      state.timer.autoStart = !state.timer.autoStart;
      savePrefs();
      return state.timer.autoStart;
    }

    function bindEvents() {
      if (els.openTimerBtn) {
        els.openTimerBtn.addEventListener('click', () => {
          if (state.timer.visible) {
            close();
          } else {
            open();
          }
        });
      }

      if (els.timerCloseBtn) {
        els.timerCloseBtn.addEventListener('click', close);
      }

      if (els.timerToggleBtn) {
        els.timerToggleBtn.addEventListener('click', () => {
          if (state.timer.status === 'running') {
            pause();
          } else if (state.timer.status === 'paused') {
            resume();
          } else {
            start(state.timer.durationSec);
          }
        });
      }

      if (els.timerResetBtn) {
        els.timerResetBtn.addEventListener('click', reset);
      }

      if (els.timerMinus15Btn) {
        els.timerMinus15Btn.addEventListener('click', () => adjust(-TIMER_CONFIG.stepDeltaSec));
      }

      if (els.timerPlus15Btn) {
        els.timerPlus15Btn.addEventListener('click', () => adjust(TIMER_CONFIG.stepDeltaSec));
      }

      if (els.timerMuteBtn) {
        els.timerMuteBtn.addEventListener('click', () => {
          state.timer.muted = !state.timer.muted;
          if (!state.timer.muted) unlockAudioContext();
          savePrefs();
          render();
        });
      }

      if (els.timerExpandBtn) {
        els.timerExpandBtn.addEventListener('click', () => {
          state.timer.expandedMobile = !state.timer.expandedMobile;
          render();
        });
      }

      if (els.timerPresetBtns) {
        els.timerPresetBtns.forEach((btn) => {
          btn.addEventListener('click', () => {
            const sec = Number(btn.dataset.timerPreset);
            if (!Number.isFinite(sec)) return;
            start(sec);
          });
        });
      }

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          tick();
        }
      });
    }

    return {
      render,
      tick,
      open,
      close,
      start,
      pause,
      resume,
      reset,
      adjust,
      toggleAutoStart,
      bindEvents,
    };
  }

  const api = { createTimerController };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.LiftLog = root.LiftLog || {};
  root.LiftLog.TimerController = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
