'use client';

import {
  calculateCardioPaceSecPerKm,
  formatCardioPace,
  formatCardioSummary,
  validateCardioDraft,
  type CardioDraft,
} from '@/lib/cardio';
import { formatNumber } from '@/lib/chartHelpers';

interface StickySaveBarProps {
  cardio?: CardioDraft | null;
  completedCount: number;
  totalCount: number;
  completedVolume: number;
  bestOneRM: number;
  editingId: string | null;
  realtimeError: string;
  onFinish: () => void;
  inert?: boolean;
  conflicted: boolean;
}

export function StickySaveBar({
  cardio,
  completedCount,
  totalCount,
  completedVolume,
  bestOneRM,
  editingId,
  realtimeError,
  onFinish,
  inert = false,
  conflicted,
}: StickySaveBarProps) {
  const action = editingId ? '更新' : '保存';

  if (cardio) {
    const hasInput = Boolean(cardio.minutes.trim() || cardio.kilometers.trim());
    const validation = validateCardioDraft(cardio);
    const summary = validation.ok ? formatCardioSummary(validation.input) : '';
    const pace = validation.ok
      ? calculateCardioPaceSecPerKm(validation.input.durationMinutes, validation.input.distanceMeters)
      : null;

    return (
      <div
        id="realtimeSaveBar"
        className="rt-sticky-save-bar"
        aria-hidden={inert ? true : undefined}
        {...(inert ? { inert: true as unknown as boolean } : {})}
      >
        <p id="realtimeError" className="form-error rt-sticky-error" role="alert" hidden={!realtimeError}>
          {realtimeError}
        </p>
        <div className="rt-sticky-save-inner">
          <div id="realtimeSaveStatus" className="rt-sticky-save-meta">
            <div className="rt-sticky-save-primary">
              {validation.ok ? (
                <>
                  <strong>{summary}</strong>
                  {pace !== null ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{formatCardioPace(pace)}</span>
                    </>
                  ) : null}
                </>
              ) : (
                <span>{hasInput ? '入力値を確認してください' : '未入力'}</span>
              )}
            </div>
            <div className="rt-sticky-save-sub">
              {conflicted ? '最新の履歴を確認してください' : validation.ok
                ? editingId
                  ? '変更を保存できます'
                  : '保存できます'
                : hasInput
                ? validation.error
                : '距離か時間を入力すると保存できます'}
            </div>
          </div>
          <button
            type="button"
            id="finishRealtimeBtn"
            className="btn-primary-lg rt-save-btn"
            disabled={conflicted || !hasInput}
            onClick={onFinish}
          >
            {action}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      id="realtimeSaveBar"
      className="rt-sticky-save-bar"
      aria-hidden={inert ? true : undefined}
      {...(inert ? { inert: true as unknown as boolean } : {})}
    >
      <p id="realtimeError" className="form-error rt-sticky-error" role="alert" hidden={!realtimeError}>
        {realtimeError}
      </p>
      <div className="rt-sticky-save-inner">
        <div id="realtimeSaveStatus" className="rt-sticky-save-meta">
          <div className="rt-sticky-save-primary">
            <span>
              完了 <strong>{completedCount}/{totalCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong>{formatNumber(completedVolume)}kg</strong>
            </span>
          </div>
          <div className="rt-sticky-save-sub">
            {conflicted ? '最新の履歴を確認してください' : bestOneRM > 0 ? (
              <>
                推定1RM <strong>{formatNumber(bestOneRM)}kg</strong>
              </>
            ) : completedCount > 0 ? (
              '保存できます'
            ) : (
              '✓ を付けると保存できます'
            )}
          </div>
        </div>
        <button
          type="button"
          id="finishRealtimeBtn"
          className="btn-primary-lg rt-save-btn"
          disabled={conflicted || !completedCount}
          onClick={onFinish}
        >
          {completedCount ? `${completedCount}セットを${action}` : '未完了'}
        </button>
      </div>
    </div>
  );
}
