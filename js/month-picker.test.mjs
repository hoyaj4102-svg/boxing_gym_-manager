import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

function loadPickers() {
  const window = {};
  vm.runInNewContext(readFileSync('js/month-picker.js', 'utf8'), { window }, {
    filename: 'js/month-picker.js'
  });
  return window;
}

function translations() {
  const page = readFileSync('index.html', 'utf8');
  const start = page.indexOf('    const TRANSLATIONS = ');
  const end = page.indexOf('    let currentLanguage');
  assert.ok(start > 0 && end > start);
  const context = {};
  vm.runInNewContext(`${page.slice(start, end)}\nthis.TRANSLATIONS = TRANSLATIONS;`, vm.createContext(context));
  return context.TRANSLATIONS;
}

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git') continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, acc);
    else if (/\.(html|js|mjs|css)$/.test(entry)) acc.push(path);
  }
  return acc;
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

const loaded = loadPickers();
const picker = loaded.RememberMonthPicker;
const dates = loaded.RememberDatePicker;
const page = readFileSync('index.html', 'utf8');
const pickerStart = page.indexOf('id="calendarMonthPicker"');
const pickerEnd = page.indexOf('id="calendarGrid"');
const pickerMarkup = page.slice(pickerStart, pickerEnd);

test('closed display is year.month with a two-digit month and no month name', () => {
  assert.equal(picker.formatMonthDisplay(2026, 11), '2026.11');
  assert.equal(picker.formatMonthDisplay(2026, 1), '2026.01');
  assert.equal(picker.formatMonthDisplay('2026', '03'), '2026.03');
  assert.doesNotMatch(picker.formatMonthDisplay(2026, 1), /[^\d.]/);
});

test('the value stored for the calendar stays YYYY-MM', () => {
  assert.equal(picker.formatMonthValue(2026, 11), '2026-11');
  assert.equal(picker.formatMonthValue(2026, 1), '2026-01');
  assert.deepEqual(plain(picker.parseMonthValue('2026-11')), { year: 2026, month: 11 });
  assert.deepEqual(plain(picker.parseMonthValue('2026-01')), { year: 2026, month: 1 });
  assert.equal(picker.parseMonthValue('2026-11-01'), null);
  assert.equal(picker.parseMonthValue('2026.11'), null);
  assert.equal(picker.parseMonthValue('2026-13'), null);
  assert.equal(picker.parseMonthValue(''), null);
});

test('the expanded month list is 01 through 12', () => {
  assert.deepEqual(plain(picker.monthOptionLabels()), [
    '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'
  ]);
});

test('year navigation labels are adjacent year numbers', () => {
  assert.deepEqual(plain(picker.adjacentYearLabels(2026)), {
    prev: '2025',
    current: '2026',
    next: '2027'
  });
  assert.equal(picker.adjacentYearLabels(picker.MIN_YEAR).prev, '');
  assert.equal(picker.adjacentYearLabels(picker.MAX_YEAR).next, '');
  assert.deepEqual(plain(picker.shiftYear({ year: 2026, month: 11 }, 1)), { year: 2027, month: 11 });
  assert.deepEqual(plain(picker.shiftYear({ year: 2026, month: 11 }, -1)), { year: 2025, month: 11 });
  assert.deepEqual(plain(picker.shiftYear({ year: 1, month: 4 }, -1)), { year: 1, month: 4 });
  assert.deepEqual(plain(picker.shiftYear({ year: 9999, month: 4 }, 1)), { year: 9999, month: 4 });
});

test('arrow keys move through the 4-column month grid', () => {
  assert.equal(picker.moveMonthFocus(1, 'ArrowRight'), 2);
  assert.equal(picker.moveMonthFocus(1, 'ArrowLeft'), 1);
  assert.equal(picker.moveMonthFocus(1, 'ArrowDown'), 5);
  assert.equal(picker.moveMonthFocus(5, 'ArrowUp'), 1);
  assert.equal(picker.moveMonthFocus(12, 'ArrowRight'), 12);
  assert.equal(picker.moveMonthFocus(8, 'ArrowDown'), 12);
  assert.equal(picker.moveMonthFocus(10, 'ArrowDown'), 10);
  assert.equal(picker.moveMonthFocus(4, 'ArrowUp'), 4);
  assert.equal(picker.moveMonthFocus(6, 'Home'), 1);
  assert.equal(picker.moveMonthFocus(6, 'End'), 12);
  assert.equal(picker.moveMonthFocus(6, 'Enter'), null);
  assert.equal(picker.MONTH_COLUMNS, 4);
});

test('the expiry calendar draws its own month picker', () => {
  assert.equal(page.includes('type="month"'), false);
  assert.match(page, /<script src="\.\/js\/month-picker\.js"><\/script>/);
  assert.match(pickerMarkup, /id="calendarMonthTrigger"/);
  assert.match(pickerMarkup, /id="calendarMonthPanel"/);
  assert.match(pickerMarkup, /type="hidden" id="calendarMonth"/);
  assert.match(pickerMarkup, /data-i18n="calendarMonthAria"/);
  assert.match(page, /RememberMonthPicker/);
  assert.match(page, /calendarMonthTrigger/);
  assert.match(page, /keydown/);
  assert.match(page, /Escape/);
  assert.match(page, /ArrowDown/);
  assert.match(page, /PageUp/);
  assert.match(page, /pointerdown/);
  assert.match(page, /getElementById\('calendarMonth'\)\.addEventListener\('change'/);

  const buttons = [...pickerMarkup.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].map((match) =>
    match[1].replace(/<[^>]+>/g, '').trim()
  );
  const monthButtons = buttons.filter((label) => /^\d{2}$/.test(label));
  assert.deepEqual(monthButtons, plain(picker.monthOptionLabels()));
  for (const label of buttons) {
    assert.equal(/[가-힣]/.test(label), false, label);
    assert.doesNotMatch(label, /월|년|삭제|이번/);
  }
  assert.doesNotMatch(pickerMarkup, /type="month"|이번 달|삭제/);
});

test('previous and next year names exist in every language and are not Korean outside Korean', () => {
  const dictionaries = translations();
  assert.deepEqual(Object.keys(dictionaries).sort(), ['en', 'es', 'fr', 'hi', 'ko', 'mn', 'ru', 'zh']);
  for (const language of Object.keys(dictionaries)) {
    for (const key of ['calendarMonthPrevYear', 'calendarMonthNextYear']) {
      const value = dictionaries[language][key];
      assert.equal(typeof value, 'string', `${language}.${key}`);
      assert.match(value, /\{year\}/, `${language}.${key}`);
      if (language !== 'ko') assert.equal(/[가-힣]/.test(value), false, `${language}.${key}`);
    }
    const label = dictionaries[language].calendarMonthAria;
    assert.equal(typeof label, 'string', `${language}.calendarMonthAria`);
    assert.equal(label.includes('{year}'), false, `${language}.calendarMonthAria`);
    if (language !== 'ko') assert.equal(/[가-힣]/.test(label), false, `${language}.calendarMonthAria`);
  }
  assert.equal(dictionaries.ko.calendarMonthAria.includes('{year}'), false);
  assert.match(dictionaries.ko.calendarMonthPrevYear, /[가-힣]/);
  assert.match(dictionaries.en.calendarMonthPrevYear, /Previous year \{year\}/);
  assert.match(dictionaries.en.calendarMonthNextYear, /Next year \{year\}/);
  assert.equal(dictionaries.en.calendarMonthAria, 'Select expiry month');
  for (const language of Object.keys(dictionaries)) {
    for (const key of ['datePickerPrevMonth', 'datePickerNextMonth']) {
      const value = dictionaries[language][key];
      assert.equal(typeof value, 'string', `${language}.${key}`);
      assert.match(value, /\{month\}/, `${language}.${key}`);
      if (language !== 'ko') assert.equal(/[가-힣]/.test(value), false, `${language}.${key}`);
    }
    for (const key of ['dateWheelYear', 'dateWheelMonth', 'dateWheelDay']) {
      const value = dictionaries[language][key];
      assert.equal(typeof value, 'string', `${language}.${key}`);
      assert.notEqual(value, '', `${language}.${key}`);
      if (language !== 'ko') assert.equal(/[가-힣]/.test(value), false, `${language}.${key}`);
    }
    assert.equal(dictionaries[language].weekdayNames.length, 7, language);
    if (language !== 'ko') {
      for (const name of dictionaries[language].weekdayNames) {
        assert.equal(/[가-힣]/.test(name), false, `${language} weekday ${name}`);
      }
    }
  }
  assert.deepEqual(plain(dictionaries.en.weekdayNames), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  assert.match(dictionaries.en.datePickerPrevMonth, /Previous month \{month\}/);
  assert.match(dictionaries.ko.datePickerPrevMonth, /[가-힣]/);
});

test('closed dates are zero-padded digits and the grid stays numeric', () => {
  assert.equal(dates.formatDateDisplay(2026, 1, 5), '2026.01.05');
  assert.equal(dates.formatDateDisplay(2026, 12, 31), '2026.12.31');
  assert.equal(dates.formatDateValue(2026, 1, 5), '2026-01-05');
  assert.deepEqual(plain(dates.parseDateValue('2026-01-05')), { year: 2026, month: 1, day: 5 });
  assert.equal(dates.parseDateValue('2026-02-31'), null);
  assert.equal(dates.parseDateValue('2026.01.05'), null);
  assert.equal(dates.daysInMonth(2026, 2), 28);
  assert.equal(dates.daysInMonth(2024, 2), 29);
  assert.deepEqual(plain(dates.shiftMonth({ year: 2026, month: 1, day: 5 }, -1)), {
    year: 2025, month: 12, day: 5
  });
  assert.deepEqual(plain(dates.shiftMonth({ year: 2026, month: 3, day: 31 }, -1)), {
    year: 2026, month: 2, day: 28
  });
  assert.deepEqual(plain(dates.shiftMonth({ year: 1, month: 1, day: 1 }, -1)), {
    year: 1, month: 1, day: 1
  });

  const cells = plain(dates.calendarCells(2026, 1));
  assert.equal(cells.length % 7, 0);
  const first = new Date(2026, 0, 1).getDay();
  assert.equal(cells[first].day, 1);
  assert.equal(cells[first].inMonth, true);
  assert.equal(cells.filter((cell) => cell.inMonth).length, 31);
  const focus = dates.formatDateValue(cells[first].year, cells[first].month, cells[first].day);
  const left = dates.moveDateFocus(cells, focus, 'ArrowLeft');
  assert.equal(left, dates.formatDateValue(cells[first - 1].year, cells[first - 1].month, cells[first - 1].day));
  assert.equal(dates.moveDateFocus(cells, focus, 'Home'), focus);
  assert.equal(dates.moveDateFocus(cells, focus, 'Enter'), null);
});

test('the wheel keeps month length, leap years, and the YYYY-MM-DD value', () => {
  assert.equal(dates.isLeapYear(2024), true);
  assert.equal(dates.isLeapYear(2000), true);
  assert.equal(dates.isLeapYear(1900), false);
  assert.equal(dates.isLeapYear(2026), false);
  assert.equal(dates.daysInMonth(2026, 1), 31);
  assert.equal(dates.daysInMonth(2026, 4), 30);
  assert.equal(dates.daysInMonth(2026, 6), 30);
  assert.equal(dates.daysInMonth(2026, 9), 30);
  assert.equal(dates.daysInMonth(2026, 11), 30);
  assert.equal(dates.daysInMonth(2026, 2), 28);
  assert.equal(dates.daysInMonth(2024, 2), 29);
  assert.equal(dates.daysInMonth(2000, 2), 29);
  assert.equal(dates.daysInMonth(1900, 2), 28);
  assert.equal(dates.wheelColumnValues('month', { year: 2026, month: 1, day: 1 }).length, 12);
  assert.equal(dates.wheelColumnValues('day', { year: 2026, month: 2, day: 1 }).length, 28);
  assert.equal(dates.wheelColumnValues('day', { year: 2024, month: 2, day: 1 }).length, 29);
  assert.equal(dates.wheelColumnValues('day', { year: 2026, month: 1, day: 31 }).length, 31);
  assert.equal(dates.wheelLabel('year', 2026), '2026');
  assert.equal(dates.wheelLabel('month', 2), '02');
  assert.equal(dates.wheelLabel('day', 5), '05');

  const february = dates.setWheelPart({ year: 2026, month: 1, day: 31 }, 'month', 2);
  assert.deepEqual(plain(february), { year: 2026, month: 2, day: 28 });
  assert.equal(dates.formatDateValue(february.year, february.month, february.day), '2026-02-28');
  assert.equal(dates.formatDateDisplay(february.year, february.month, february.day), '2026.02.28');

  const leapDay = dates.setWheelPart({ year: 2024, month: 1, day: 31 }, 'month', 2);
  assert.equal(leapDay.day, 29);
  assert.equal(dates.formatDateValue(leapDay.year, leapDay.month, leapDay.day), '2024-02-29');
  const nonLeap = dates.setWheelPart(leapDay, 'year', 2025);
  assert.deepEqual(plain(nonLeap), { year: 2025, month: 2, day: 28 });
  assert.equal(dates.formatDateValue(nonLeap.year, nonLeap.month, nonLeap.day), '2025-02-28');
  assert.equal(dates.formatDateDisplay(nonLeap.year, nonLeap.month, nonLeap.day), '2025.02.28');

  const original = { year: 2026, month: 1, day: 31 };
  dates.setWheelPart(original, 'month', 2);
  assert.deepEqual(plain(original), { year: 2026, month: 1, day: 31 });

  assert.deepEqual(plain(dates.stepWheel({ year: 2026, month: 12, day: 15 }, 'month', 1)), {
    year: 2026, month: 1, day: 15
  });
  assert.deepEqual(plain(dates.stepWheel({ year: 2026, month: 1, day: 1 }, 'month', -1)), {
    year: 2026, month: 12, day: 1
  });
  assert.deepEqual(plain(dates.stepWheel({ year: 2026, month: 1, day: 31 }, 'day', 1)), {
    year: 2026, month: 1, day: 1
  });
  assert.deepEqual(plain(dates.stepWheel({ year: 2024, month: 3, day: 31 }, 'month', -1)), {
    year: 2024, month: 2, day: 29
  });
  assert.equal(dates.stepWheel({ year: dates.WHEEL_MIN_YEAR, month: 1, day: 1 }, 'year', -1).year, dates.WHEEL_MIN_YEAR);
  assert.equal(dates.stepWheel({ year: dates.WHEEL_MAX_YEAR, month: 12, day: 31 }, 'year', 1).year, dates.WHEEL_MAX_YEAR);
  assert.equal(dates.setWheelPart({ year: 2026, month: 5, day: 5 }, 'nope', 1), null);
  assert.equal(dates.stepWheel({ year: 2026, month: 5, day: 5 }, 'nope', 1), null);
});

test('the year wheel is 1900 through 2100 and every year stores four digits', () => {
  assert.equal(dates.WHEEL_MIN_YEAR, 1900);
  assert.equal(dates.WHEEL_MAX_YEAR, 2100);
  const years = dates.wheelColumnValues('year', { year: 2026, month: 6, day: 15 });
  assert.equal(years[0], 1900);
  assert.equal(years[years.length - 1], 2100);
  assert.equal(years.length, 201);
  assert.equal(dates.wheelLabel('year', 1900), '1900');
  assert.equal(dates.wheelLabel('year', 2100), '2100');

  assert.deepEqual(plain(dates.clampDateParts({ year: 5, month: 3, day: 9 })), {
    year: 1900, month: 3, day: 9
  });
  assert.deepEqual(plain(dates.clampDateParts({ year: 1899, month: 12, day: 31 })), {
    year: 1900, month: 12, day: 31
  });
  assert.deepEqual(plain(dates.clampDateParts({ year: 2101, month: 1, day: 1 })), {
    year: 2100, month: 1, day: 1
  });
  assert.deepEqual(plain(dates.clampDateParts({ year: 9999, month: 2, day: 29 })), {
    year: 2100, month: 2, day: 28
  });
  assert.deepEqual(plain(dates.setWheelPart({ year: 2026, month: 8, day: 4 }, 'year', 1)), {
    year: 1900, month: 8, day: 4
  });
  assert.equal(dates.stepWheel({ year: 1900, month: 6, day: 1 }, 'year', -5).year, 1900);
  assert.equal(dates.stepWheel({ year: 2100, month: 6, day: 1 }, 'year', 5).year, 2100);

  const home = dates.wheelColumnValues('year', { year: 2026, month: 1, day: 1 })[0];
  const end = dates.wheelColumnValues('year', { year: 2026, month: 1, day: 1 }).at(-1);
  assert.equal(dates.setWheelPart({ year: 2026, month: 4, day: 2 }, 'year', home).year, 1900);
  assert.equal(dates.setWheelPart({ year: 2026, month: 4, day: 2 }, 'year', end).year, 2100);

  for (const year of years) {
    const stored = dates.formatDateValue(year, 6, 15);
    assert.match(stored, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(dates.parseDateValue(stored).year, year);
    assert.equal(stored, dates.formatDateValue(dates.parseDateValue(stored).year, 6, 15));
  }

  assert.equal(dates.isLeapYear(2024), true);
  assert.equal(dates.isLeapYear(2000), true);
  assert.equal(dates.isLeapYear(1900), false);
  assert.equal(dates.isLeapYear(2100), false);
  assert.equal(dates.daysInMonth(2024, 2), 29);
  assert.equal(dates.daysInMonth(2000, 2), 29);
  assert.equal(dates.daysInMonth(1900, 2), 28);
  assert.equal(dates.daysInMonth(2100, 2), 28);
  const leapDay = { year: 2024, month: 2, day: 29 };
  assert.deepEqual(plain(dates.setWheelPart(leapDay, 'year', 2000)), { year: 2000, month: 2, day: 29 });
  assert.equal(dates.formatDateValue(2000, 2, 29), '2000-02-29');
  assert.deepEqual(plain(dates.parseDateValue('2000-02-29')), { year: 2000, month: 2, day: 29 });
  assert.deepEqual(plain(dates.parseDateValue('2024-02-29')), { year: 2024, month: 2, day: 29 });
  assert.deepEqual(plain(dates.setWheelPart(leapDay, 'year', 1900)), { year: 1900, month: 2, day: 28 });
  assert.equal(dates.formatDateValue(1900, 2, 28), '1900-02-28');
  assert.deepEqual(plain(dates.setWheelPart(leapDay, 'year', 2100)), { year: 2100, month: 2, day: 28 });
  assert.equal(dates.formatDateValue(2100, 2, 28), '2100-02-28');
  assert.equal(dates.parseDateValue('1900-02-29'), null);
  assert.equal(dates.parseDateValue('2100-02-29'), null);
  assert.deepEqual(plain(dates.shiftWheelMonth({ year: 1900, month: 1, day: 15 }, -1)), {
    year: 1900, month: 1, day: 15
  });
  assert.deepEqual(plain(dates.shiftWheelMonth({ year: 2100, month: 12, day: 15 }, 1)), {
    year: 2100, month: 12, day: 15
  });
});

test('member dates use the year month day wheel and keep YYYY-MM-DD ids', () => {
  assert.equal(page.includes('type="date"'), false);
  assert.equal(page.includes('type="month"'), false);
  for (const id of ['startDate', 'expireDate', 'editStartDate', 'editExpireDate']) {
    assert.match(page, new RegExp(`data-date-for="${id}"`));
    assert.match(page, new RegExp(`type="hidden" id="${id}"`));
    assert.match(page, new RegExp(`id="${id}Trigger"`));
    assert.match(page, new RegExp(`id="${id}Panel"`));
    const panelStart = page.indexOf(`id="${id}Panel"`);
    const panel = page.slice(panelStart, panelStart + 1800);
    assert.match(panel, /class="date-wheel"/);
    assert.match(panel, /data-column="year"/);
    assert.match(panel, /data-column="month"/);
    assert.match(panel, /data-column="day"/);
    assert.equal(panel.includes('date-picker-grid'), false);
    assert.equal(panel.includes('date-picker-weekdays'), false);
  }
  assert.match(page, /RememberDatePicker/);
  assert.match(page, /scroll-snap-type:\s*y mandatory/);
  assert.match(page, /stepWheel\(state, column, delta\)/);
  assert.match(page, /setWheelPart\(state, column,/);
  assert.match(page, /shiftWheelMonth\(state, delta\)/);
  assert.match(page, /WHEEL_MIN_YEAR/);
  assert.match(page, /WHEEL_MAX_YEAR/);
  assert.match(page, /clampDateParts\(/);
  assert.match(page, /ArrowUp/);
  assert.match(page, /ArrowDown/);
  assert.match(page, /t\('weekdayNames'\)/);
  assert.match(page, /getElementById\('startDate'\)\.addEventListener\('change'/);
  assert.match(page, /getElementById\('expireDate'\)\.value = addDays\(e\.target\.value \|\| getTodayDateOnly\(\), 30\)/);
  assert.match(page, /getElementById\('editStartDate'\)\.value = member\.startDate/);
  assert.match(page, /getElementById\('editExpireDate'\)\.value = member\.expireDate/);
  // navigator.languages is used only to resolve the app language, not dates.
  assert.doesNotMatch(page, /toLocaleDateString|toLocaleString|navigator\.language(?!s)/);

  const found = [];
  for (const file of walk('.')) {
    const source = readFileSync(file, 'utf8');
    for (const tag of source.matchAll(/<input\b[^>]*>/g)) {
      const type = /\btype="(date|month|week|time|datetime-local|datetime)"/.exec(tag[0]);
      if (!type) continue;
      const id = /\bid="([^"]+)"/.exec(tag[0]);
      found.push({ file, id: id ? id[1] : '', type: type[1] });
    }
  }
  assert.deepEqual(found, []);
});
