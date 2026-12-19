'use client';

import { useEffect, useState } from 'react';
import {
  ChevronDownIcon,
  MinimizeIcon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from '@/components/icons/UiIcons';
import { computeTimerRemainingMs, formatTimerSeconds } from '@/lib/calculations';
import { TIMER_CONFIG } from '@/lib/constants';
import type { TimerState } from '@/types/workout';

interface IntervalTimerDockProps {
  timer: TimerState;
  isFlashing: boolean;
  inert?: boolean;
  onToggleRunning: () => void;
  onAdjust: (deltaSec: number) => void;
  onReset: () => void;
  onToggleMute: () => void;
  onToggleAutoStart: () => void;
  onToggleExpandMobile: () => void;
  onToggleCompact: () => void;
  onExpandFromCompact: () => void;
  onClose: () => void;
  onSelectPreset: (sec: number) => void;
}

const PRESET_SECONDS = [60, 90, 120, 180] as const;

export function IntervalTimerDock({
  timer,
  isFlashing,
  inert = false,
  onToggleRunning,
  onAdjust,
  onReset,
  onToggleMute,
  onToggleAutoStart,
  onToggleExpandMobile,
  onToggleCompact,
  onExpandFromCompact,
  onClose,
  onSelectPreset,
}: IntervalTimerDockProps) {
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    if (!timer.visible || timer.status !== 'running') return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, TIMER_CONFIG.tickIntervalMs);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [timer.endTimestamp, timer.status, timer.visible]);

  const effectiveNow =
    nowMs > 0
      ? nowMs
      : timer.endTimestamp !== null
      ? timer.endTimestamp - timer.remainingMs
      : 0;
  const remMs = computeTimerRemainingMs(timer, effectiveNow);
  const remSec = Math.ceil(remMs / 1000);
  const totalMs = Math.max(1000, (timer.durationSec || TIMER_CONFIG.defaultDurationSec) * 1000);
  const progressRatio = timer.status === 'finished' ? 0 : Math.max(0, Math.min(1, remMs / totalMs));
  const isWarning =
    (timer.status === 'running' || timer.status === 'paused') &&
    remSec > 0 &&
    remSec <= TIMER_CONFIG.warningThresholdSec;
  const isRunning = timer.status === 'running';
  const isFinished = timer.status === 'finished';
  const isCompact = timer.compact;

  return (
    <>
      <div
        id="timerFlashOverlay"
        className={`timer-flash-overlay${isFlashing ? ' is-flashing' : ''}`}
        aria-hidden="true"
        hidden={!isFlashing}
      />

      <aside
        id="intervalTimerBar"
        className={`timer-dock${isRunning ? ' is-running' : ''}${isWarning ? ' is-warning' : ''}${isFinished ? ' is-finished' : ''}${isCompact ? ' is-compact' : ''}${!isCompact && timer.expandedMobile ? ' is-presets-open' : ''}`}
        aria-label="インターバルタイマー"
        hidden={!timer.visible}
        aria-hidden={inert ? true : undefined}
        {...(inert ? { inert: true as unknown as boolean } : {})}
      >
        <div className="timer-input-row">
          <span className="timer-status-dot" aria-hidden="true" />
          <span className="timer-display">{isFinished ? '終了' : formatTimerSeconds(remSec)}</span>
          <button
            type="button"
            className="timer-btn-primary"
            onPointerDown={(event) => event.preventDefault()}
            onClick={onToggleRunning}
          >
            {isRunning ? <PauseIcon /> : <PlayIcon />}
            {isRunning ? '一時停止' : timer.status === 'paused' ? '再開' : '開始'}
          </button>
        </div>
        {isCompact ? (
          <button
            type="button"
            id="timerCompactExpandBtn"
            className="timer-compact-trigger"
            aria-label={`タイマー残り時間 ${formatTimerSeconds(remSec)} — タップして元の大きさに戻す`}
            title="タップして元の大きさに戻す"
            onClick={onExpandFromCompact}
          >
            <span className="timer-compact-row">
              <span className="timer-status-dot" aria-hidden="true" />
              <span id="timerDisplay" className="timer-display">
                {formatTimerSeconds(remSec)}
              </span>
            </span>
            <span
              id="timerProgressTrack"
              className="timer-progress-track timer-progress-track-compact"
              role="progressbar"
              aria-label="インターバル残り時間の割合"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progressRatio * 100)}
            >
              <span
                id="timerProgressFill"
                className="timer-progress-fill"
                style={{ width: `${(progressRatio * 100).toFixed(1)}%` }}
              />
            </span>
          </button>
        ) : (
          <>
            <div
              id="timerProgressTrack"
              className="timer-progress-track"
              role="progressbar"
              aria-label="インターバル残り時間の割合"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progressRatio * 100)}
            >
              <div
                id="timerProgressFill"
                className="timer-progress-fill"
                style={{ width: `${(progressRatio * 100).toFixed(1)}%` }}
              />
            </div>

            <div className="timer-dock-main">
              <div className="timer-readout-group">
                <span className="timer-status-dot" aria-hidden="true" />
                <span id="timerDisplay" className="timer-display">
                  {formatTimerSeconds(remSec)}
                </span>
                <span id="timerWarningBadge" className="timer-warning-badge" hidden={!isWarning || isFinished}>
                  あと{remSec}秒
                </span>
                <span id="timerFinishedBadge" className="timer-finished-badge" hidden={!isFinished}>
                  終了！
                </span>
              </div>

              <div className="timer-controls-group">
                <div className="timer-primary-actions">
                  <button
                    type="button"
                    id="timerMinus15Btn"
                    className="timer-btn-sm"
                    aria-label="15秒減らす"
                    onClick={() => onAdjust(-TIMER_CONFIG.stepDeltaSec)}
                  >
                    −15<span className="timer-btn-unit">秒</span>
                  </button>
                  <button
                    type="button"
                    id="timerToggleBtn"
                    className="timer-btn-primary"
                    aria-label={isRunning ? 'タイマーを一時停止' : 'タイマーを開始'}
                    onClick={onToggleRunning}
                  >
                    <span className="timer-toggle-icon" aria-hidden="true">
                      {isRunning ? <PauseIcon /> : <PlayIcon />}
                    </span>
                    <span className="timer-toggle-label">
                      {isRunning ? '一時停止' : timer.status === 'paused' ? '再開' : '開始'}
                    </span>
                  </button>
                  <button
                    type="button"
                    id="timerPlus15Btn"
                    className="timer-btn-sm"
                    aria-label="15秒増やす"
                    onClick={() => onAdjust(TIMER_CONFIG.stepDeltaSec)}
                  >
                    ＋15<span className="timer-btn-unit">秒</span>
                  </button>
                </div>

                <div className="timer-quick-actions">
                  <button
                    type="button"
                    id="timerExpandBtn"
                    className="timer-btn-icon timer-expand-btn"
                    aria-expanded={timer.expandedMobile}
                    aria-controls="timerDetailsPanel"
                    aria-label={timer.expandedMobile ? 'タイマー詳細を閉じる' : 'プリセットや詳細操作を表示'}
                    title="プリセット・詳細"
                    onClick={onToggleExpandMobile}
                  >
                    <ChevronDownIcon />
                  </button>
                  <button
                    type="button"
                    id="timerCloseBtn"
                    className="timer-btn-icon timer-close-btn"
                    aria-label="タイマーを閉じる"
                    title="閉じる"
                    onClick={onClose}
                  >
                    ×
                  </button>
                </div>
              </div>
            </div>

            <div id="timerDetailsPanel" className="timer-details-panel">
              <div id="timerPresetsRow" className="timer-presets-row">
                <span className="timer-presets-label">プリセット</span>
                {PRESET_SECONDS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`timer-preset-btn${timer.durationSec === sec ? ' is-selected' : ''}`}
                    data-timer-preset={sec}
                    onClick={() => onSelectPreset(sec)}
                  >
                    {sec}秒
                  </button>
                ))}
              </div>

              <div className="timer-secondary-actions">
                <button
                  type="button"
                  id="realtimeAutoTimerToggle"
                  className={`timer-btn-icon timer-secondary-btn timer-auto-btn${timer.autoStart ? ' is-on' : ''}`}
                  role="switch"
                  aria-checked={timer.autoStart}
                  aria-label="セット完了時に自動でタイマーを開始"
                  title="セット完了時に自動開始"
                  onClick={onToggleAutoStart}
                >
                  <span className="timer-secondary-label">自動開始</span>
                  <span className="rt-switch-pill">{timer.autoStart ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  id="timerResetBtn"
                  className="timer-btn-icon timer-secondary-btn"
                  aria-label="タイマーをリセット"
                  title="リセット"
                  onClick={onReset}
                >
                  <ResetIcon />
                  <span className="timer-secondary-label">リセット</span>
                </button>
                <button
                  type="button"
                  id="timerMuteBtn"
                  className="timer-btn-icon timer-secondary-btn"
                  aria-pressed={timer.muted}
                  aria-label={timer.muted ? '通知音をオンにする' : '通知音を消音にする'}
                  title="通知音ON/OFF"
                  onClick={onToggleMute}
                >
                  {timer.muted ? <VolumeOffIcon /> : <VolumeOnIcon />}
                  <span className="timer-secondary-label">{timer.muted ? '消音' : '通知音'}</span>
                </button>
                <button
                  type="button"
                  id="timerCompactBtn"
                  className="timer-btn-icon timer-secondary-btn timer-compact-btn"
                  aria-label="タイマーを残り時間のみのコンパクト表示にする"
                  title="コンパクト表示"
                  onClick={onToggleCompact}
                >
                  <MinimizeIcon />
                  <span className="timer-secondary-label">最小化</span>
                </button>
              </div>
            </div>
          </>
        )}
      </aside>
    </>
  );
}
