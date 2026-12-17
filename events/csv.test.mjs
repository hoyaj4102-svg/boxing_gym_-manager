import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const csv = require('./csv.js');

test('korean mobile numbers stay 0-prefixed without a formula quote', () => {
  assert.equal(csv.formatPhone('010-1234-5678'), '010-1234-5678');
  assert.equal(csv.formatPhone('01012345678'), '010-1234-5678');
  assert.equal(csv.formatPhone('+82 10-1234-5678'), '010-1234-5678');
  assert.equal(csv.formatPhone('821012345678'), '010-1234-5678');
  assert.equal(csv.escapeCell('010-1234-5678', { phone: true }), '010-1234-5678');
  assert.equal(csv.escapeCell('+821012345678', { phone: true }), '010-1234-5678');
  assert.equal(csv.escapeCell('010-1234-5678', { phone: true }).startsWith("'"), false);
});

test('formula prefixes are escaped and ordinary text is quoted only when needed', () => {
  assert.equal(csv.escapeCell('=HYPERLINK("http://evil")'), '\'=HYPERLINK("http://evil")');
  assert.equal(csv.escapeCell('+1+1'), "'+1+1");
  assert.equal(csv.escapeCell('-10'), "'-10");
  assert.equal(csv.escapeCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csv.escapeCell('\t=1'), "'\t=1");
  assert.equal(csv.escapeCell('\r=1'), "'\r=1");
  assert.equal(csv.escapeCell('홍길동'), '홍길동');
  const sheet = csv.toCsv([
    ['이름', '=cmd'],
    ['홍,길동', '010-1234-5678'],
  ]);
  assert.equal(sheet.charCodeAt(0), 0xfeff);
  assert.match(sheet, /"홍,길동"/);
  assert.match(sheet, /010-1234-5678/);
});

test('registration export escapes notes and normalizes phones', () => {
  const sheet = csv.buildRegistrations([{
    applicant_name: '=악성',
    applicant_phone: '+82 10-9999-0000',
    participant_name: '김참가',
    affiliation: '@클럽',
    attending: true,
    note: '+메모',
    is_under_14_guardian_confirmed: true,
    fee_paid_reported: true,
    fee_paid_confirmed: false,
    created_at: '2026-12-20T01:00:00Z',
  }]);
  assert.equal(sheet.includes("'=악성"), true);
  assert.equal(sheet.includes('010-9999-0000'), true);
  assert.equal(sheet.includes("'+82"), false);
  assert.equal(sheet.includes("'@클럽"), true);
  assert.equal(sheet.includes("'+메모"), true);
  assert.equal(sheet.startsWith('\uFEFF신청자이름,신청자연락처,참가자이름'), true);
});
