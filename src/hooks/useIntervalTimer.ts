'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { adjustTimerState, computeTimerRemainingMs } from '@/lib/calculations';
import { TIMER_CONFIG } from '@/lib/constants';
import { loadTimerPrefs, saveTimerPrefs } from '@/lib/storage';
import type { TimerPrefs, TimerState, ToastOptions, ToastVariant } from '@/types/workout';

type ShowToastFn = (message: string, variant?: boolean | ToastVariant, options?: ToastOptions) => void;

function createInitialTimerState(): TimerState {
  return {
    durationSec: TIMER_CONFIG.defaultDurationSec,
    remainingMs: TIMER_CONFIG.defaultDurationSec * 1000,
    endTimestamp: null,
    status: 'idle',
    muted: false,
    autoStart: true,
    visible: false,
    expandedMobile: false,
    compact: false,
  };
}

export function useIntervalTimer(showToast: ShowToastFn) {
  const [timer, setTimer] = useState<TimerState>(createInitialTimerState);
  const [nowMs, setNowMs] = useState<number>(0);
  const [isFlashing, setIsFlashing] = useState(false);

  const timerRef = useRef<TimerState>(timer);
  timerRef.current = timer;

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const flashTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoHideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const prefs = loadTimerPrefs();
    setTimer((prev) => ({
      ...prev,
      durationSec: prefs.durationSec,
      remainingMs: prefs.durationSec * 1000,
      muted: prefs.muted,
      autoStart: prefs.autoStart,
    }));
  }, []);

  useEffect(() => {
    document.body.classList.toggle('has-timer-dock', timer.visible);
    document.body.classList.toggle('has-timer-compact', timer.visible && timer.compact);
    document.body.classList.toggle(
      'has-timer-presets-open',
      timer.visible && !timer.compact && timer.expandedMobile
    );
  }, [timer.visible, timer.compact, timer.expandedMobile]);

  const clearAutoHide = useCallback(() => {
    if (autoHideTimeoutRef.current !== null) {
      clearTimeout(autoHideTimeoutRef.current);
      autoHideTimeoutRef.current = null;
    }
  }, []);

  const stopLoop = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const unlockAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    try {
      const win = window as Window & { webkitAudioContext?: typeof AudioContext };
      const Ctx = window.AudioContext || win.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new Ctx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const playChime = useCallback(
    (muted: boolean) => {
      if (muted) return;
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
        // Ignore Web Audio errors cleanly
      }
    },
    [unlockAudioContext]
  );

  const triggerFinishedAlert = useCallback(
    (muted: boolean) => {
      setIsFlashing(false);
      requestAnimationFrame(() => {
        setIsFlashing(true);
      });
      if (flashTimeoutRef.current !== null) {
        clearTimeout(flashTimeoutRef.current);
      }
      flashTimeoutRef.current = setTimeout(() => {
        setIsFlashing(false);
        flashTimeoutRef.current = null;
      }, TIMER_CONFIG.flashDurationMs);

      playChime(muted);

      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([...TIMER_CONFIG.vibratePattern]);
        }
      } catch {
        // Ignore vibrate errors cleanly
      }

      showToast('インターバル終了！次のセットへ進みましょう', false);
    },
    [playChime, showToast]
  );

  const scheduleAutoHide = useCallback(() => {
    clearAutoHide();
    autoHideTimeoutRef.current = setTimeout(() => {
      autoHideTimeoutRef.current = null;
      setTimer((prev) => {
        if (prev.status !== 'finished') return prev;
        return {
          ...prev,
          visible: false,
          status: 'idle',
          remainingMs: prev.durationSec * 1000,
          expandedMobile: false,
          compact: false,
        };
      });
    }, TIMER_CONFIG.autoHideDelayMs);
  }, [clearAutoHide]);

  const tick = useCallback(() => {
    const current = timerRef.current;
    const currentNow = Date.now();
    setNowMs(currentNow);
    if (current.status !== 'running') return;

    const remMs = computeTimerRemainingMs(current, currentNow);
    if (remMs <= 0) {
      stopLoop();
      const finishedState: TimerState = {
        ...current,
        status: 'finished',
        remainingMs: 0,
        endTimestamp: null,
      };
      timerRef.current = finishedState;
      setTimer(finishedState);
      triggerFinishedAlert(current.muted);
      scheduleAutoHide();
    }
  }, [scheduleAutoHide, stopLoop, triggerFinishedAlert]);

  const ensureLoop = useCallback(() => {
    if (intervalRef.current !== null) return;
    intervalRef.current = setInterval(tick, TIMER_CONFIG.tickIntervalMs);
  }, [tick]);

  const open = useCallback(() => {
    clearAutoHide();
    unlockAudioContext();
    setTimer((prev) => ({
      ...prev,
      visible: true,
      compact: prev.visible ? prev.compact : false,
      status: prev.status === 'finished' ? 'idle' : prev.status,
      remainingMs: prev.status === 'finished' ? prev.durationSec * 1000 : prev.remainingMs,
    }));
  }, [clearAutoHide, unlockAudioContext]);

  const close = useCallback(
    (options?: { allowUndo?: boolean }) => {
      const current = timerRef.current;
      const now = Date.now();
      const remainingSnapshotMs = computeTimerRemainingMs(current, now);
      const canUndo =
        Boolean(options?.allowUndo) &&
        current.visible &&
        (current.status === 'running' || current.status === 'paused') &&
        remainingSnapshotMs > 1000;
      const prevStatus = current.status;
      const prevDurationSec = current.durationSec;
      const prevCompact = current.compact;

      clearAutoHide();
      stopLoop();
      setTimer((prev) => ({
        ...prev,
        visible: false,
        status: 'idle',
        endTimestamp: null,
        remainingMs: prev.durationSec * 1000,
        expandedMobile: false,
        compact: false,
      }));

      if (canUndo) {
        showToast('タイマーを終了しました', false, {
          actionLabel: '元に戻す',
          durationMs: 5000,
          onAction: () => {
            clearAutoHide();
            const restoredNow = Date.now();
            setNowMs(restoredNow);
            const restored: TimerState = {
              ...timerRef.current,
              visible: true,
              durationSec: prevDurationSec,
              remainingMs: remainingSnapshotMs,
              status: prevStatus,
              endTimestamp: prevStatus === 'running' ? restoredNow + remainingSnapshotMs : null,
              compact: prevCompact,
              expandedMobile: false,
            };
            timerRef.current = restored;
            setTimer(restored);
            if (prevStatus === 'running') {
              unlockAudioContext();
              ensureLoop();
            }
          },
        });
      }
    },
    [clearAutoHide, ensureLoop, showToast, stopLoop, unlockAudioContext]
  );

  const start = useCallback(
    (durationSecOverride?: number) => {
      clearAutoHide();
      unlockAudioContext();
      const current = timerRef.current;
      const parsed = Number(durationSecOverride);
      const sec =
        Number.isFinite(parsed) && parsed >= TIMER_CONFIG.minDurationSec ? Math.round(parsed) : current.durationSec;
      const startNow = Date.now();
      setNowMs(startNow);
      const next: TimerState = {
        ...current,
        visible: true,
        durationSec: sec,
        remainingMs: sec * 1000,
        endTimestamp: startNow + sec * 1000,
        status: 'running',
      };
      timerRef.current = next;
      setTimer(next);
      saveTimerPrefs({ durationSec: sec, muted: next.muted, autoStart: next.autoStart });
      ensureLoop();
    },
    [clearAutoHide, ensureLoop, unlockAudioContext]
  );

  const pause = useCallback(() => {
    clearAutoHide();
    stopLoop();
    const currentNow = Date.now();
    setNowMs(currentNow);
    setTimer((prev) => {
      if (prev.status !== 'running') return prev;
      return {
        ...prev,
        remainingMs: computeTimerRemainingMs(prev, currentNow),
        endTimestamp: null,
        status: 'paused',
      };
    });
  }, [clearAutoHide, stopLoop]);

  const resume = useCallback(() => {
    clearAutoHide();
    unlockAudioContext();
    const current = timerRef.current;
    const rem = Number(current.remainingMs) || 0;
    if (rem <= 0) {
      start(current.durationSec);
      return;
    }
    const resumeNow = Date.now();
    setNowMs(resumeNow);
    const next: TimerState = {
      ...current,
      visible: true,
      endTimestamp: resumeNow + rem,
      status: 'running',
    };
    timerRef.current = next;
    setTimer(next);
    ensureLoop();
  }, [clearAutoHide, ensureLoop, start, unlockAudioContext]);

  const toggleRunning = useCallback(() => {
    const status = timerRef.current.status;
    if (status === 'running') {
      pause();
    } else if (status === 'paused') {
      resume();
    } else {
      start();
    }
  }, [pause, resume, start]);

  const reset = useCallback(() => {
    clearAutoHide();
    stopLoop();
    setTimer((prev) => ({
      ...prev,
      status: 'idle',
      endTimestamp: null,
      remainingMs: prev.durationSec * 1000,
    }));
  }, [clearAutoHide, stopLoop]);

  const adjust = useCallback(
    (deltaSec: number) => {
      clearAutoHide();
      const currentNow = Date.now();
      setNowMs(currentNow);
      const current = timerRef.current;
      const wasRunning = current.status === 'running';
      const next: TimerState = {
        ...current,
        ...adjustTimerState(current, deltaSec, currentNow),
      };
      timerRef.current = next;
      setTimer(next);
      saveTimerPrefs({
        durationSec: next.durationSec,
        muted: next.muted,
        autoStart: next.autoStart,
      });

      if (wasRunning && computeTimerRemainingMs(next, currentNow) <= 0) {
        stopLoop();
        const finishedState: TimerState = {
          ...next,
          status: 'finished',
          remainingMs: 0,
          endTimestamp: null,
        };
        timerRef.current = finishedState;
        setTimer(finishedState);
        triggerFinishedAlert(next.muted);
        scheduleAutoHide();
      }
    },
    [clearAutoHide, scheduleAutoHide, stopLoop, triggerFinishedAlert]
  );

  const toggleMute = useCallback(() => {
    setTimer((prev) => {
      const nextMuted = !prev.muted;
      if (!nextMuted) unlockAudioContext();
      saveTimerPrefs({ durationSec: prev.durationSec, muted: nextMuted, autoStart: prev.autoStart });
      return { ...prev, muted: nextMuted };
    });
  }, [unlockAudioContext]);

  const toggleAutoStart = useCallback(() => {
    setTimer((prev) => {
      const nextAuto = !prev.autoStart;
      saveTimerPrefs({ durationSec: prev.durationSec, muted: prev.muted, autoStart: nextAuto });
      return { ...prev, autoStart: nextAuto };
    });
  }, []);

  const toggleExpandMobile = useCallback(() => {
    setTimer((prev) => ({ ...prev, expandedMobile: !prev.expandedMobile }));
  }, []);

  const toggleCompact = useCallback(() => {
    setTimer((prev) => {
      const nextCompact = !prev.compact;
      return {
        ...prev,
        compact: nextCompact,
        expandedMobile: nextCompact ? false : prev.expandedMobile,
      };
    });
  }, []);

  const expandFromCompact = useCallback(() => {
    setTimer((prev) => (prev.compact ? { ...prev, compact: false } : prev));
  }, []);

  const applyImportedTimerPrefs = useCallback((prefs: TimerPrefs) => {
    setTimer((prev) => ({
      ...prev,
      durationSec: prefs.durationSec,
      muted: prefs.muted,
      autoStart: prefs.autoStart,
      remainingMs: prev.status === 'idle' ? prefs.durationSec * 1000 : prev.remainingMs,
    }));
  }, []);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      stopLoop();
      clearAutoHide();
      if (flashTimeoutRef.current !== null) {
        clearTimeout(flashTimeoutRef.current);
      }
      document.body.classList.remove('has-timer-dock', 'has-timer-compact', 'has-timer-presets-open');
    };
  }, [clearAutoHide, stopLoop, tick]);

  const remMs = computeTimerRemainingMs(timer, nowMs || Date.now());
  const remSec = Math.ceil(remMs / 1000);
  const totalMs = Math.max(1000, (timer.durationSec || TIMER_CONFIG.defaultDurationSec) * 1000);
  const progressRatio = timer.status === 'finished' ? 0 : Math.max(0, Math.min(1, remMs / totalMs));
  const isWarning =
    (timer.status === 'running' || timer.status === 'paused') &&
    remSec > 0 &&
    remSec <= TIMER_CONFIG.warningThresholdSec;

  return {
    timer,
    remSec,
    progressRatio,
    isWarning,
    isFlashing,
    open,
    close,
    start,
    toggleRunning,
    reset,
    adjust,
    toggleMute,
    toggleAutoStart,
    toggleExpandMobile,
    toggleCompact,
    expandFromCompact,
    applyImportedTimerPrefs,
  };
}
