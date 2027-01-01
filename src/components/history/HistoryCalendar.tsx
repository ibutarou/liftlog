'use client';

import { useMemo } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons/UiIcons';
import { buildCalendarMonthData } from '@/lib/calculations';
import { formatCardioDistance, matchesHistoryFilter } from '@/lib/cardio';
import { BODY_PARTS, BODY_PART_MAP } from '@/lib/constants';
import type { HistoryFilter, WorkoutRecord } from '@/types/workout';

interface HistoryCalendarProps {
  workouts: ReadonlyArray<WorkoutRecord>;
  year: number | null;
  monthIndex: number | null;
  selectedDate: string | null;
  partFilter: HistoryFilter;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onSelectDate: (dateStr: string) => void;
}

export function HistoryCalendar({
  workouts,
  year,
  monthIndex,
  selectedDate,
  partFilter,
  onPrevMonth,
  onNextMonth,
  onToday,
  onSelectDate,
}: HistoryCalendarProps) {
  const cal = useMemo(() => {
    if (year === null || monthIndex === null) return null;
    const partFilteredWorkouts =
      partFilter === 'all' ? workouts : workouts.filter((w) => matchesHistoryFilter(w, partFilter));
    return buildCalendarMonthData(partFilteredWorkouts, year, monthIndex, new Date());
  }, [monthIndex, partFilter, workouts, year]);

  const summaryLabel = partFilter === 'all' ? '当月' : partFilter === 'cardio' ? '有酸素' : BODY_PART_MAP[partFilter].label;
  const cardioParts = cal
    ? [
        cal.monthCardioMinutes > 0 ? `${cal.monthCardioMinutes}分` : null,
        cal.monthCardioMeters > 0 ? `${formatCardioDistance(cal.monthCardioMeters)} km` : null,
      ].filter(Boolean)
    : [];
  const monthSummary = cal
    ? [
        `${summaryLabel}：実施 ${cal.trainedDaysCount}日`,
        cal.monthTotalSets > 0 ? `${cal.monthTotalSets} set` : null,
        cardioParts.length > 0 ? `有酸素 ${cardioParts.join(' / ')}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <div className="card history-calendar-card">
      <div className="cal-header">
        <div className="cal-nav-group">
          <button
            type="button"
            id="calPrevMonthBtn"
            className="cal-nav-btn"
            aria-label="前の月"
            onClick={onPrevMonth}
          >
            <ChevronLeftIcon />
          </button>
          <h2 id="calMonthLabel" className="cal-month-title">
            {cal ? cal.monthLabel : ''}
          </h2>
          <button
            type="button"
            id="calNextMonthBtn"
            className="cal-nav-btn"
            aria-label="次の月"
            onClick={onNextMonth}
          >
            <ChevronRightIcon />
          </button>
        </div>
        <button type="button" id="calTodayBtn" className="btn-secondary-sm" onClick={onToday}>
          今日
        </button>
      </div>

      <div className="cal-summary-bar">
        <span id="calMonthSummary" className="muted-badge">
          {monthSummary}
        </span>
      </div>

      <div className="cal-weekdays" aria-hidden="true">
        <span className="is-sun">日</span>
        <span>月</span>
        <span>火</span>
        <span>水</span>
        <span>木</span>
        <span>金</span>
        <span className="is-sat">土</span>
      </div>

      <div id="historyCalendarGrid" className="cal-grid" role="grid" aria-label="トレーニング実施カレンダー">
        {cal
          ? cal.cells.map((cell) => {
              const classes = ['cal-day'];
              if (!cell.inCurrentMonth) classes.push('is-outside');
              if (cell.count > 0) classes.push('has-workout');
              if (cell.isToday) classes.push('is-today');
              const isSelected = selectedDate === cell.dateStr;
              if (isSelected) classes.push('is-selected');

              const visibleDots = cell.bodyParts.slice(0, cell.hasCardio ? 3 : 4);
              const extraCount = cell.bodyParts.length - visibleDots.length;
              const details = cell.bodyParts.map((bp) => bp.label);
              if (cell.hasCardio) {
                const dayCardio = [
                  cell.cardioMinutes > 0 ? `${cell.cardioMinutes}分` : null,
                  cell.cardioMeters > 0 ? `${formatCardioDistance(cell.cardioMeters)} km` : null,
                ]
                  .filter(Boolean)
                  .join('・');
                details.push(dayCardio ? `有酸素 ${dayCardio}` : '有酸素');
              }
              const ariaDetail =
                cell.count > 0
                  ? `${cell.dateStr} ワークアウト${cell.count}件 (${details.join('・')})`
                  : `${cell.dateStr} 記録なし`;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  className={classes.join(' ')}
                  data-cal-date={cell.dateStr}
                  aria-pressed={isSelected}
                  aria-label={ariaDetail}
                  title={ariaDetail}
                  onClick={() => onSelectDate(cell.dateStr)}
                >
                  <span className="cal-day-num">{cell.day}</span>
                  <span className="cal-dots" aria-hidden="true">
                    {visibleDots.map((bp) => (
                      <span key={bp.id} className="cal-dot" style={{ background: bp.color }} />
                    ))}
                    {cell.hasCardio && <span className="cal-dot cardio-calendar-dot" />}
                    {extraCount > 0 ? <span className="cal-dot-more">+</span> : null}
                  </span>
                </button>
              );
            })
          : null}
      </div>

      <div id="calPartLegend" className="cal-legend" aria-label="カレンダーの凡例">
        {BODY_PARTS.map((bp) => (
          <span key={bp.id} className="cal-legend-item">
            <span className="part-dot" style={{ background: bp.color }} />
            <span>{bp.label}</span>
          </span>
        ))}
        {cal?.cells.some((cell) => cell.hasCardio) && (
          <span className="cal-legend-item"><span className="cal-dot cardio-calendar-dot" />有酸素</span>
        )}
      </div>
    </div>
  );
}
