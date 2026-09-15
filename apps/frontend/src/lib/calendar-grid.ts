/** One cell in a Monday-start month grid — 'prev'/'next' cells fill the
 * leading/trailing gaps so the grid is always a whole number of weeks. */
export type CalendarCell = { day: number; month: 'prev' | 'current' | 'next' };

/** Monday-start calendar grid for `month` (0-indexed) of `year`, padded with
 * the tail of the previous month and the head of the next so every row has
 * 7 cells. Shared by book-session's slot calendar and DatePicker so both
 * compute the same grid the same way. */
export function buildCalendarCells(year: number, month: number): CalendarCell[] {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekdayMondayStart = (new Date(year, month, 1).getDay() + 6) % 7;
  const prevMonthDays = new Date(year, month, 0).getDate();
  const cells: CalendarCell[] = [];
  for (let index = firstWeekdayMondayStart; index > 0; index -= 1) {
    cells.push({ day: prevMonthDays - index + 1, month: 'prev' });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ day, month: 'current' });
  }
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    cells.push({ day: nextDay, month: 'next' });
    nextDay += 1;
  }
  return cells;
}
