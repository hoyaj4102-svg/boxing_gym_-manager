/**
 * Numeric month value helpers for the Monthly Expiry Calendar.
 * Display text is digits only. The stored value stays YYYY-MM so the
 * existing calendar render path can keep reading calendarMonth.value.
 */
(function (global) {
  const MIN_YEAR = 1;
  const MAX_YEAR = 9999;
  // Membership dates stay inside a phone-sized wheel. Every year here is
  // four digits, so the stored YYYY-MM-DD value can always be parsed back.
  const WHEEL_MIN_YEAR = 1900;
  const WHEEL_MAX_YEAR = 2100;
  const MONTH_COLUMNS = 4;

  function pad2(month) {
    return String(month).padStart(2, '0');
  }

  function parseMonthValue(value) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12) return null;
    return { year, month };
  }

  function formatMonthValue(year, month) {
    return `${year}-${pad2(month)}`;
  }

  // Closed month. January 2026 is "2026.01" and November 2026 is "2026.11".
  function formatMonthDisplay(year, month) {
    return `${Number(year)}.${pad2(Number(month))}`;
  }

  function monthOptionLabel(month) {
    return pad2(month);
  }

  function monthOptionLabels() {
    const labels = [];
    for (let month = 1; month <= 12; month += 1) labels.push(monthOptionLabel(month));
    return labels;
  }

  function shiftYear(parts, delta) {
    const year = parts.year + delta;
    if (year < MIN_YEAR || year > MAX_YEAR) return { year: parts.year, month: parts.month };
    return { year, month: parts.month };
  }

  function adjacentYearLabels(year) {
    return {
      prev: year > MIN_YEAR ? String(year - 1) : '',
      current: String(year),
      next: year < MAX_YEAR ? String(year + 1) : ''
    };
  }

  // Returns the month that should receive focus, or null when key is not a grid key.
  // Arrow keys clamp at the edges so focus stays on a month number.
  function moveMonthFocus(month, key) {
    const current = Number(month);
    if (!Number.isInteger(current) || current < 1 || current > 12) return null;
    if (key === 'Home') return 1;
    if (key === 'End') return 12;
    if (key === 'ArrowRight') return Math.min(12, current + 1);
    if (key === 'ArrowLeft') return Math.max(1, current - 1);
    if (key === 'ArrowDown') {
      const next = current + MONTH_COLUMNS;
      return next <= 12 ? next : current;
    }
    if (key === 'ArrowUp') {
      const next = current - MONTH_COLUMNS;
      return next >= 1 ? next : current;
    }
    return null;
  }

  function isLeapYear(year) {
    const value = Number(year);
    if (value % 400 === 0) return true;
    if (value % 100 === 0) return false;
    return value % 4 === 0;
  }

  // Gregorian month length. February follows the leap-year rule, including
  // century years. This does not use Date, so years 1–99 stay real years.
  function daysInMonth(year, month) {
    const value = Number(month);
    if (value === 2) return isLeapYear(year) ? 29 : 28;
    if (value === 4 || value === 6 || value === 9 || value === 11) return 30;
    return 31;
  }

  function clampDateParts(parts) {
    let year = Math.trunc(Number(parts && parts.year));
    let month = Math.trunc(Number(parts && parts.month));
    let day = Math.trunc(Number(parts && parts.day));
    if (!Number.isFinite(year)) year = WHEEL_MIN_YEAR;
    if (!Number.isFinite(month)) month = 1;
    if (!Number.isFinite(day)) day = 1;
    year = Math.min(WHEEL_MAX_YEAR, Math.max(WHEEL_MIN_YEAR, year));
    month = Math.min(12, Math.max(1, month));
    const maxDay = daysInMonth(year, month);
    day = Math.min(maxDay, Math.max(1, day));
    return { year, month, day };
  }

  function wheelColumnValues(column, parts) {
    const safe = clampDateParts(parts || { year: WHEEL_MIN_YEAR, month: 1, day: 1 });
    const values = [];
    if (column === 'year') {
      for (let year = WHEEL_MIN_YEAR; year <= WHEEL_MAX_YEAR; year += 1) values.push(year);
      return values;
    }
    if (column === 'month') {
      for (let month = 1; month <= 12; month += 1) values.push(month);
      return values;
    }
    if (column === 'day') {
      const count = daysInMonth(safe.year, safe.month);
      for (let day = 1; day <= count; day += 1) values.push(day);
      return values;
    }
    return values;
  }

  function wheelLabel(column, value) {
    const number = Number(value);
    if (column === 'year') return String(number).padStart(4, '0');
    return pad2(number);
  }

  // Sets one wheel column and clamps the day to that month.
  // January 31 moved to February becomes the 28th, or the 29th in a leap year.
  function setWheelPart(parts, column, rawValue) {
    const safe = clampDateParts(parts);
    const value = Math.trunc(Number(rawValue));
    if (!Number.isFinite(value)) return safe;
    if (column === 'year') return clampDateParts({ year: value, month: safe.month, day: safe.day });
    if (column === 'month') return clampDateParts({ year: safe.year, month: value, day: safe.day });
    if (column === 'day') return clampDateParts({ year: safe.year, month: safe.month, day: value });
    return null;
  }

  // Moves one column by delta. Month and day wrap inside their column.
  // Year stops at 1900 and 2100. Day is clamped when the month shrinks.
  function stepWheel(parts, column, delta) {
    const safe = clampDateParts(parts);
    const step = Math.trunc(Number(delta));
    if (!Number.isFinite(step) || step === 0) return safe;
    if (column === 'year') return setWheelPart(safe, 'year', safe.year + step);
    if (column === 'month') {
      const month = ((safe.month - 1 + step) % 12 + 12) % 12 + 1;
      return setWheelPart(safe, 'month', month);
    }
    if (column === 'day') {
      const count = daysInMonth(safe.year, safe.month);
      const day = ((safe.day - 1 + step) % count + count) % count + 1;
      return setWheelPart(safe, 'day', day);
    }
    return null;
  }

  function parseDateValue(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12) return null;
    if (day < 1 || day > daysInMonth(year, month)) return null;
    return { year, month, day };
  }

  function formatDateValue(year, month, day) {
    return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
  }

  // Closed date. 5 January 2026 is "2026.01.05".
  function formatDateDisplay(year, month, day) {
    return `${Number(year)}.${pad2(Number(month))}.${pad2(Number(day))}`;
  }

  // PageUp/PageDown on the date wheel. Stops at January 1900 and December 2100
  // so the month change cannot land on a year the wheel does not render.
  function shiftWheelMonth(parts, delta) {
    const safe = clampDateParts(parts);
    const index = safe.year * 12 + (safe.month - 1) + delta;
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    if (year < WHEEL_MIN_YEAR || year > WHEEL_MAX_YEAR) {
      return { year: safe.year, month: safe.month, day: safe.day };
    }
    const day = Math.min(safe.day, daysInMonth(year, month));
    return { year, month, day };
  }

  function shiftMonth(parts, delta) {
    const index = parts.year * 12 + (parts.month - 1) + delta;
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    if (year < MIN_YEAR || year > MAX_YEAR) {
      return { year: parts.year, month: parts.month, day: parts.day || 1 };
    }
    const day = Math.min(parts.day || 1, daysInMonth(year, month));
    return { year, month, day };
  }

  // Sunday-first grid, matching the expiry calendar. Leading and trailing
  // cells are real dates from the adjacent months.
  function calendarCells(year, month) {
    const firstWeekday = new Date(year, month - 1, 1).getDay();
    const count = daysInMonth(year, month);
    const cells = [];
    const previous = shiftMonth({ year, month, day: 1 }, -1);
    const previousCount = daysInMonth(previous.year, previous.month);
    for (let i = 0; i < firstWeekday; i += 1) {
      const day = previousCount - firstWeekday + 1 + i;
      cells.push({ year: previous.year, month: previous.month, day, inMonth: false });
    }
    for (let day = 1; day <= count; day += 1) {
      cells.push({ year, month, day, inMonth: true });
    }
    const next = shiftMonth({ year, month, day: 1 }, 1);
    let day = 1;
    while (cells.length % 7 !== 0) {
      cells.push({ year: next.year, month: next.month, day, inMonth: false });
      day += 1;
    }
    return cells;
  }

  function cellValue(cell) {
    return formatDateValue(cell.year, cell.month, cell.day);
  }

  // Moves within the rendered grid. Returns the next YYYY-MM-DD, or null
  // when the key is not a grid key.
  function moveDateFocus(cells, focusValue, key) {
    const index = cells.findIndex((cell) => cellValue(cell) === focusValue);
    if (index < 0) return null;
    let next = index;
    if (key === 'ArrowRight') next = Math.min(cells.length - 1, index + 1);
    else if (key === 'ArrowLeft') next = Math.max(0, index - 1);
    else if (key === 'ArrowDown') next = Math.min(cells.length - 1, index + 7);
    else if (key === 'ArrowUp') next = Math.max(0, index - 7);
    else if (key === 'Home') next = cells.findIndex((cell) => cell.inMonth && cell.day === 1);
    else if (key === 'End') {
      for (let i = cells.length - 1; i >= 0; i -= 1) {
        if (cells[i].inMonth) {
          next = i;
          break;
        }
      }
    } else {
      return null;
    }
    if (next < 0) return focusValue;
    return cellValue(cells[next]);
  }

  global.RememberMonthPicker = {
    MIN_YEAR,
    MAX_YEAR,
    MONTH_COLUMNS,
    parseMonthValue,
    formatMonthValue,
    formatMonthDisplay,
    monthOptionLabel,
    monthOptionLabels,
    shiftYear,
    adjacentYearLabels,
    moveMonthFocus
  };

  global.RememberDatePicker = {
    MIN_YEAR,
    MAX_YEAR,
    WHEEL_MIN_YEAR,
    WHEEL_MAX_YEAR,
    isLeapYear,
    daysInMonth,
    clampDateParts,
    wheelColumnValues,
    wheelLabel,
    setWheelPart,
    stepWheel,
    parseDateValue,
    formatDateValue,
    formatDateDisplay,
    formatMonthDisplay,
    shiftMonth,
    shiftWheelMonth,
    calendarCells,
    moveDateFocus
  };
})(typeof window !== 'undefined' ? window : globalThis);
