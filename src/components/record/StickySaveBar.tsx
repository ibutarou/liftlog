'use client';

import { formatNumber } from '@/lib/chartHelpers';

interface StickySaveBarProps {
  completedCount: number;
  totalCount: number;
  completedVolume: number;
  bestOneRM: number;
  editingId: string | null;
  realtimeError: string;
  onFinish: () => void;
  inert?: boolean;
}

export function StickySaveBar({
  completedCount,
  totalCount,
  completedVolume,
  bestOneRM,
  editingId,
  realtimeError,
  onFinish,
  inert = false,
}: StickySaveBarProps) {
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
            {bestOneRM > 0 ? (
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
          disabled={!completedCount}
          onClick={onFinish}
        >
          {completedCount ? `${completedCount}セットを${editingId ? '更新' : '保存'}` : '未完了'}
        </button>
      </div>
    </div>
  );
}
