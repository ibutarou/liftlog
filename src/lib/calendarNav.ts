import { formatLocalDate, parseLocalDate } from '@/lib/calculations';
import type { CalendarDayCell } from '@/types/workout';

export function shiftCalendarDate(
  dateStr: string,
  deltaDays: number
): { dateStr: string; year: number; monthIndex: number } {
  const base = parseLocalDate(dateStr);
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays, 0, 0, 0, 0);
  return {
    dateStr: formatLocalDate(next),
    year: next.getFullYear(),
    monthIndex: next.getMonth(),
  };
}

export function clampDateToMonth(
  dateStr: string | null,
  year: number,
  monthIndex: number
): string | null {
  if (!dateStr) return null;
  const parsed = parseLocalDate(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const clampedDay = Math.min(parsed.getDate(), lastDay);
  return formatLocalDate(new Date(year, monthIndex, clampedDay, 0, 0, 0, 0));
}

export function resolveCalendarTabStopDate(
  cells: ReadonlyArray<CalendarDayCell>,
  selectedDate: string | null,
  focusedDate: string | null
): string | null {
  if (cells.length === 0) return null;
  if (focusedDate && cells.some((c) => c.dateStr === focusedDate && c.inCurrentMonth)) {
    return focusedDate;
  }
  if (selectedDate && cells.some((c) => c.dateStr === selectedDate && c.inCurrentMonth)) {
    return selectedDate;
  }
  const todayCell = cells.find((c) => c.isToday && c.inCurrentMonth);
  if (todayCell) return todayCell.dateStr;
  const firstInMonth = cells.find((c) => c.inCurrentMonth);
  return firstInMonth ? firstInMonth.dateStr : cells[0].dateStr;
}
