'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarIcon, FilterIcon } from '@/components/icons/UiIcons';
import { HistoryCalendar } from '@/components/history/HistoryCalendar';
import {
  calculateOneRM,
  calculateVolume,
  computeAllPRRecordIds,
  formatWeightDisplay,
  normalizeExerciseName,
  sortWorkoutsNewestFirst,
} from '@/lib/calculations';

const HISTORY_PAGE_SIZE = 50;
import { formatNumber } from '@/lib/chartHelpers';
import { BODY_PARTS, BODY_PART_MAP } from '@/lib/constants';
import type { BodyPartId, ImportStatusBannerState, Workout } from '@/types/workout';

interface HistoryViewProps {
  isActive: boolean;
  viewRef: (el: HTMLElement | null) => void;
  workouts: ReadonlyArray<Workout>;
  partFilter: 'all' | BodyPartId;
  onChangePartFilter: (filter: 'all' | BodyPartId) => void;
  searchQuery: string;
  onChangeSearchQuery: (query: string) => void;
  calendarYear: number | null;
  calendarMonth: number | null;
  selectedDate: string | null;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onSelectCalendarDate: (dateStr: string) => void;
  onClearSelectedDate: () => void;
  onAddForDate: (dateStr: string) => void;
  onEditWorkout: (id: string) => void;
  onDeleteWorkout: (id: string) => Promise<boolean>;
  importStatusBanner: ImportStatusBannerState | null;
  onDismissImportStatus: () => void;
}

export function HistoryView({
  isActive,
  viewRef,
  workouts,
  partFilter,
  onChangePartFilter,
  searchQuery,
  onChangeSearchQuery,
  calendarYear,
  calendarMonth,
  selectedDate,
  onPrevMonth,
  onNextMonth,
  onToday,
  onSelectCalendarDate,
  onClearSelectedDate,
  onAddForDate,
  onEditWorkout,
  onDeleteWorkout,
  importStatusBanner,
  onDismissImportStatus,
}: HistoryViewProps) {

  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const deleteRecord = async (id: string, index: number) => {
    if (!(await onDeleteWorkout(id))) return;
    requestAnimationFrame(() => {
      const cards = listRef.current?.querySelectorAll<HTMLElement>('.history-item-card');
      const target = cards?.[index] ?? cards?.[index - 1] ?? searchRef.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
  };

  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(HISTORY_PAGE_SIZE);
  }, [partFilter, searchQuery, selectedDate]);

  const prIds = useMemo(() => computeAllPRRecordIds(workouts), [workouts]);

  const filtered = useMemo(() => {
    const query = normalizeExerciseName(searchQuery);
    return sortWorkoutsNewestFirst(workouts).filter((w) => {
      if (selectedDate && w.date !== selectedDate) return false;
      if (partFilter !== 'all' && w.bodyPart !== partFilter) return false;
      if (query) {
        const hay = `${w.exerciseName} ${w.memo || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [partFilter, searchQuery, selectedDate, workouts]);

  const filterItems: ReadonlyArray<{ id: 'all' | BodyPartId; label: string }> = [
    { id: 'all', label: 'すべて' },
    ...BODY_PARTS.map((bp) => ({ id: bp.id, label: bp.label })),
  ];

  return (
    <section
      id="view-history"
      ref={viewRef}
      className={`view-section${isActive ? ' is-active' : ''}`}
      aria-labelledby="history-heading"
      hidden={!isActive}
    >
      <h1 id="history-heading" className="sr-only">
        トレーニング履歴
      </h1>
      {importStatusBanner ? (
        <div
          id="historyImportStatus"
          className={`import-status-banner is-${importStatusBanner.level}`}
          role="status"
          aria-live="polite"
        >
          <div className="import-status-content">
            <div className="import-status-title">{importStatusBanner.title}</div>
            {importStatusBanner.details ? (
              <div className="import-status-details">{importStatusBanner.details}</div>
            ) : null}
          </div>
          <button
            type="button"
            className="import-status-close"
            data-dismiss-import-status
            aria-label="通知を閉じる"
            onClick={onDismissImportStatus}
          >
            ×
          </button>
        </div>
      ) : null}

      <div className="history-layout">
        <HistoryCalendar
          workouts={workouts}
          year={calendarYear}
          monthIndex={calendarMonth}
          selectedDate={selectedDate}
          partFilter={partFilter}
          onPrevMonth={onPrevMonth}
          onNextMonth={onNextMonth}
          onToday={onToday}
          onSelectDate={onSelectCalendarDate}
        />

        <div className="card history-list-card">
          <div className="history-filters-row">
            <div className="history-search-wrap">
              <input
                ref={searchRef}
                id="historySearchInput"
                type="search"
                className="field-input"
                placeholder="種目名やメモで検索..."
                aria-label="履歴を検索"
                value={searchQuery}
                onChange={(ev) => onChangeSearchQuery(ev.target.value)}
              />
            </div>
            <div
              className={`history-filter-trigger${partFilter !== 'all' ? ' is-filtered' : ''}`}
              style={
                partFilter !== 'all'
                  ? ({ '--part-color': BODY_PART_MAP[partFilter]?.color ?? 'var(--primary)' } as React.CSSProperties)
                  : undefined
              }
              title={partFilter === 'all' ? '部位で絞り込み' : `絞り込み中：${BODY_PART_MAP[partFilter]?.label ?? ''}`}
            >
              <FilterIcon />
              {partFilter !== 'all' ? (
                <span className="history-filter-active-label">{BODY_PART_MAP[partFilter]?.label}</span>
              ) : null}
              <label htmlFor="historyPartFilter" className="sr-only">
                部位で絞り込み
              </label>
              <select
                id="historyPartFilter"
                className="history-part-select-native"
                aria-label="部位で絞り込み"
                value={partFilter}
                onChange={(ev) => onChangePartFilter(ev.target.value as 'all' | BodyPartId)}
              >
                {filterItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.id === 'all' ? 'すべての部位' : item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div id="historyDateBanner" className="history-date-banner" hidden={!selectedDate}>
            {selectedDate ? (
              <>
                <span className="history-date-label">
                  <CalendarIcon />
                  <span>{selectedDate} の記録を表示中</span>
                </span>
                <button
                  type="button"
                  id="clearSelectedDateBtn"
                  className="btn-secondary-sm"
                  onClick={onClearSelectedDate}
                >
                  日付指定を解除
                </button>
              </>
            ) : null}
          </div>

          <div ref={listRef} id="historyList" className="history-cards-list">
            {filtered.length === 0 ? (
              selectedDate ? (
                <div className="cal-empty-callout">
                  <p>{selectedDate} に一致するトレーニング記録はありません。</p>
                  <button
                    type="button"
                    className="btn-secondary-sm"
                    data-add-for-date={selectedDate}
                    onClick={() => onAddForDate(selectedDate)}
                  >
                    この日 ({selectedDate}) に記録を追加
                  </button>
                </div>
              ) : workouts.length === 0 ? (
                <p className="empty-muted">
                  まだトレーニング履歴がありません。「記録」タブから最初のワークアウトを登録しましょう。
                </p>
              ) : (
                <p className="empty-muted">条件に一致する履歴がありません。</p>
              )
            ) : (
              filtered.slice(0, visibleCount).map((w, index) => {
                const part = BODY_PART_MAP[w.bodyPart] || { label: w.bodyPart, color: '#64748b' };
                const oneRM = calculateOneRM(w.weight, w.reps);
                const volume = calculateVolume(w.weight, w.reps, w.sets);
                const isPR = prIds.has(w.id);

                return (
                  <div
                    key={w.id}
                    className="history-item-card"
                    tabIndex={-1}
                    role="group"
                    aria-label={`${w.date} ${w.exerciseName} ${formatWeightDisplay(w.weight)} × ${w.reps}回`}
                  >
                    <div className="history-item-main">
                      <div className="history-item-top">
                        <span className="part-tag">
                          <span className="part-tag-dot" style={{ background: part.color }} aria-hidden="true" />
                          {part.label}
                        </span>
                        <span className="history-date">{w.date}</span>
                        <span className="history-exercise">{w.exerciseName}</span>
                        {isPR ? <span className="pr-pill">★ 自己ベスト</span> : null}
                      </div>
                      <div className="history-metrics">
                        {w.weight === 0 ? (
                          <>
                            {formatWeightDisplay(w.weight, formatNumber)} × {w.reps}回 × {w.sets}セット（計
                            {w.reps * w.sets}回） ／ 推定1RM <strong>—</strong> ／ 総ボリューム <strong>—</strong>
                          </>
                        ) : (
                          <>
                            {formatWeightDisplay(w.weight, formatNumber)} × {w.reps}回 × {w.sets}セット ／ 推定1RM{' '}
                            <strong>{formatNumber(oneRM)}kg</strong> ／ 総ボリューム{' '}
                            <strong>{formatNumber(volume)}kg</strong>
                          </>
                        )}
                      </div>
                      {w.memo ? <p className="history-memo">{w.memo}</p> : null}
                    </div>
                    <div className="history-item-actions">
                      <button
                        type="button"
                        className="btn-secondary-sm"
                        data-edit-id={w.id}
                        onClick={() => onEditWorkout(w.id)}
                      >
                        編集
                      </button>
                      <button
                        type="button"
                        className="btn-danger-sm"
                        data-delete-id={w.id}
                        onClick={() => void deleteRecord(w.id, index)}
                      >
                        削除
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {filtered.length > visibleCount ? (
            <button
              type="button"
              className="btn-secondary-sm list-load-more-btn"
              onClick={() => setVisibleCount((prev) => prev + HISTORY_PAGE_SIZE)}
            >
              さらに表示（残り {filtered.length - visibleCount} 件）
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
