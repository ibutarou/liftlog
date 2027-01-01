import { describe, expect, it } from 'vitest';
import { buildCalendarMonthData } from '@/lib/calculations';
import {
  clampDateToMonth,
  resolveCalendarTabStopDate,
  shiftCalendarDate,
} from '@/lib/calendarNav';

describe('history calendar keyboard navigation helpers (#12)', () => {
  it('resolves a single roving tab stop across 28-, 35-, and 42-cell months', () => {
    const feb2026 = buildCalendarMonthData([], 2026, 1, new Date(2026, 1, 15)); // 28 cells
    expect(feb2026.cells).toHaveLength(28);
    expect(resolveCalendarTabStopDate(feb2026.cells, null, null)).toBe('2026-02-15');
    expect(resolveCalendarTabStopDate(feb2026.cells, '2026-02-05', null)).toBe('2026-02-05');
    expect(resolveCalendarTabStopDate(feb2026.cells, '2026-02-05', '2026-02-20')).toBe('2026-02-20');

    const feb2027 = buildCalendarMonthData([], 2027, 1, new Date(2027, 0, 2)); // 35 cells, today outside month
    expect(feb2027.cells).toHaveLength(35);
    expect(resolveCalendarTabStopDate(feb2027.cells, null, null)).toBe('2027-02-01');
    // Selected date outside displayed month falls back to 1st of displayed month
    expect(resolveCalendarTabStopDate(feb2027.cells, '2027-01-01', null)).toBe('2027-02-01');

    const jan2027 = buildCalendarMonthData([], 2027, 0, new Date(2027, 0, 2)); // 42 cells
    expect(jan2027.cells).toHaveLength(42);
    expect(resolveCalendarTabStopDate(jan2027.cells, null, null)).toBe('2027-01-02');
  });

  it('shifts dates across month boundaries, year-end, and leap days accurately', () => {
    expect(shiftCalendarDate('2026-12-31', 1)).toEqual({
      dateStr: '2027-01-01',
      year: 2027,
      monthIndex: 0,
    });
    expect(shiftCalendarDate('2027-01-01', -1)).toEqual({
      dateStr: '2026-12-31',
      year: 2026,
      monthIndex: 11,
    });
    expect(shiftCalendarDate('2028-02-28', 1)).toEqual({
      dateStr: '2028-02-29',
      year: 2028,
      monthIndex: 1,
    });
    expect(shiftCalendarDate('2028-02-29', 7)).toEqual({
      dateStr: '2028-03-07',
      year: 2028,
      monthIndex: 2,
    });
  });

  it('clamps focus day to end of month when stepping months', () => {
    expect(clampDateToMonth('2027-01-31', 2027, 1)).toBe('2027-02-28');
    expect(clampDateToMonth('2028-01-31', 2028, 1)).toBe('2028-02-29');
    expect(clampDateToMonth('2027-03-15', 2027, 1)).toBe('2027-02-15');
    expect(clampDateToMonth(null, 2027, 1)).toBeNull();
  });
});
