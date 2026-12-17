(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.RememberEventCsv = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var FORMULA_PREFIX = /^[=+\-@\t\r]/;

  function digitsOnly(value) {
    return String(value ?? '').replace(/\D/g, '');
  }

  function formatPhone(value) {
    var digits = digitsOnly(value);
    if (digits.indexOf('82') === 0 && digits.length >= 10) digits = '0' + digits.slice(2);
    if (digits.length === 11 && digits.indexOf('01') === 0) {
      return digits.slice(0, 3) + '-' + digits.slice(3, 7) + '-' + digits.slice(7);
    }
    if (digits.length === 10 && digits.indexOf('0') === 0) {
      return digits.slice(0, 3) + '-' + digits.slice(3, 6) + '-' + digits.slice(6);
    }
    if (digits.indexOf('0') === 0) return digits;
    return String(value ?? '').trim();
  }

  function escapeCell(value, options) {
    var text = value == null ? '' : String(value);
    if (options && options.phone) text = formatPhone(text);
    if (FORMULA_PREFIX.test(text)) text = "'" + text;
    return text;
  }

  function quoteCell(value) {
    var text = String(value ?? '');
    if (/[",\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function toCsv(rows) {
    var lines = rows.map(function (row) {
      return row.map(quoteCell).join(',');
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  function buildRegistrations(registrations) {
    var header = [
      '신청자이름',
      '신청자연락처',
      '참가자이름',
      '소속',
      '참석',
      '특이사항',
      '만14세보호자확인',
      '입금신고',
      '입금확인',
      '신청시각',
    ];
    var rows = [header.map(function (cell) { return escapeCell(cell); })];
    (registrations || []).forEach(function (row) {
      rows.push([
        escapeCell(row.applicant_name),
        escapeCell(row.applicant_phone, { phone: true }),
        escapeCell(row.participant_name),
        escapeCell(row.affiliation),
        escapeCell(row.attending ? '참석' : '불참'),
        escapeCell(row.note),
        escapeCell(row.is_under_14_guardian_confirmed ? '예' : '아니오'),
        escapeCell(row.fee_paid_reported ? '신고' : ''),
        escapeCell(row.fee_paid_confirmed ? '확인' : ''),
        escapeCell(row.created_at),
      ]);
    });
    return toCsv(rows);
  }

  return {
    formatPhone: formatPhone,
    escapeCell: escapeCell,
    toCsv: toCsv,
    buildRegistrations: buildRegistrations,
  };
});
