import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const privacy = readFileSync('privacy/index.html', 'utf8');
const terms = readFileSync('terms/index.html', 'utf8');
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));

function loadLegalConfig() {
  const context = {};
  vm.runInNewContext(readFileSync('js/legal-config.js', 'utf8'), vm.createContext(context), {
    filename: 'js/legal-config.js'
  });
  return context.REMEMBER_LEGAL;
}

function lookup(source, path) {
  return String(path).split('.').reduce((value, key) => value && value[key], source);
}

function legalSpans(html) {
  return [...html.matchAll(/data-legal="([^"]+)">([^<]*)</g)].map((match) => [match[1], match[2]]);
}

const config = loadLegalConfig();

test('business details stay in one placeholder config', () => {
  assert.equal(config.businessName, '[사업자 상호]');
  assert.equal(config.representative, '[대표자]');
  assert.equal(config.businessRegistrationNumber, '[사업자등록번호]');
  assert.equal(config.address, '[주소]');
  assert.equal(config.contact, 'Hoyaj4102@gmail.com');
  assert.equal(config.privacyOfficer, '[개인정보 보호책임자 성명·연락처]');
  assert.equal(config.effectiveDate, '[시행일]');
  assert.equal(config.policyVersion, 'privacy-[시행일]');
  assert.equal(config.supabaseCopyRetention, '[Supabase 사본 보관기간]');
  assert.equal(config.vercelAnalyticsNotice, '[Vercel Web Analytics 안내]');
  assert.equal(
    config.backupNotice,
    '[암호화 백업 운영 시: 국외 비공개 저장소(GitHub)에 최대 30일 보관 후 자동 삭제 — 백업 가동 확인 후 표기]'
  );
  assert.equal(config.transfers.github.country, '[이전 국가]');
  assert.equal(config.transfers.github.timing, '[이전 시기]');
  assert.equal(Object.hasOwn(config, 'backupRetention'), false);
});

function loadRender() {
  const context = { document: undefined };
  vm.runInNewContext(readFileSync('js/legal-render.js', 'utf8'), vm.createContext(context), {
    filename: 'js/legal-render.js'
  });
  context.REMEMBER_LEGAL = config;
  return context.RememberLegalRender;
}

function visibleText(html, source) {
  const rendered = loadRender().renderMarkup(html, source || config);
  return rendered
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ');
}

test('rendered legal pages hide placeholders and show the contact email', () => {
  const render = loadRender();
  for (const [file, html] of [['privacy/index.html', privacy], ['terms/index.html', terms]]) {
    const text = visibleText(html);
    assert.equal(/\[[^\[\]]+\]/.test(text), false, file);
    assert.equal(text.includes('Hoyaj4102@gmail.com'), true, file);
    assert.equal((text.match(/Hoyaj4102@gmail.com/g) || []).length >= 1, true, file);
  }
  const sample = '<p data-legal-omit="businessName">Name <span data-legal="businessName">[사업자 상호]</span></p>';
  const hidden = render.renderMarkup(sample, config);
  assert.equal(hidden.includes('['), false);
  assert.equal(hidden.includes('사업자'), false);
  const filled = render.renderMarkup(sample, { ...config, businessName: 'Filled Value' });
  assert.equal(filled.includes('Filled Value'), true);
  assert.equal(filled.includes('['), false);
});

test('static legal text matches the config placeholders', () => {
  for (const [file, html] of [['privacy/index.html', privacy], ['terms/index.html', terms]]) {
    const spans = legalSpans(html);
    assert.ok(spans.length > 0, file);
    for (const [path, text] of spans) {
      assert.equal(text, lookup(config, path), `${file} ${path}`);
    }
  }
});

test('the privacy policy covers the PIPA items and the GitHub backup', () => {
  for (const heading of [
    '처리 목적',
    '처리 항목',
    '보유·이용 기간',
    '파기 절차·방법',
    '제3자 제공',
    '처리 위탁',
    '국외 이전',
    '정보주체',
    '안전성 확보 조치',
    '개인정보 보호책임자',
    '쿠키',
    '변경 고지'
  ]) {
    assert.match(privacy, new RegExp(heading));
  }
  const notice = config.backupNotice;
  for (const id of ['retention', 'destruction', 'trustees', 'cross-border', 'safeguards']) {
    const section = privacy.slice(privacy.indexOf(`id="${id}"`));
    assert.ok(section.includes(notice), id);
  }
  assert.equal(privacy.includes('그 사본은 최대 30일이 지나면 자동으로 삭제됩니다'), false);
  assert.equal(privacy.includes('스키마에는 Stripe'), false);
  assert.match(privacy, /회원과 관장 계정은 기간이 지나도 자동으로 지우는 기능이 없습니다/);
  assert.match(privacy, /\[Supabase 사본 보관기간\]/);
  assert.match(privacy, /Vercel Web Analytics/);
  assert.match(privacy, /\[Vercel Web Analytics 안내\]/);
  assert.match(privacy, /행사 신청\(기능을 사용하는 경우\)/);
  assert.match(privacy, /행사 신청 정보는 행사 종료 후 30일이 지나면 자동으로 삭제합니다/);
  assert.match(privacy, /건강 관련 사항은 입력하지 말고 주최 측에 직접 알려 주세요/);
  assert.match(privacy, /행사 입금 계좌는 신청을 마친 화면에만 표시합니다/);
  assert.match(privacy, /행사를 연 체육관이 신청 정보의 수집 주체입니다/);
  assert.match(terms, /회원 정보의 개인정보처리자는/);
  assert.equal(terms.includes('회원 이름의 개인정보처리자는'), false);
  assert.equal(privacy.includes('fonts.googleapis.com'), false);
  assert.equal(terms.includes('fonts.googleapis.com'), false);
  assert.match(privacy, /제3자 제공[\s\S]*제공하지 않습니다/);
  assert.equal(/eyJ[A-Za-z0-9_-]{10,}/.test(privacy), false);
  assert.equal(/supabase\.co\//.test(privacy), false);
  assert.equal(privacy.includes('anonKey'), false);
});

test('terms and privacy are public static pages', () => {
  assert.match(terms, /이용약관/);
  assert.match(terms, /href="\/privacy"/);
  assert.match(privacy, /href="\/terms"/);
  assert.equal(vercel.redirects, undefined);
  const privacyRewrite = vercel.rewrites.find((rule) => rule.source === '/privacy');
  const termsRewrite = vercel.rewrites.find((rule) => rule.source === '/terms');
  assert.equal(privacyRewrite.destination, '/privacy/index.html');
  assert.equal(termsRewrite.destination, '/terms/index.html');
  for (const source of ['/privacy', '/terms']) {
    const signup = vercel.rewrites.find((rule) => rule.source === source);
    assert.notEqual(signup.destination, '/index.html');
    const header = vercel.headers.find((rule) => rule.source === source);
    const cacheControl = header.headers.find((item) => item.key === 'Cache-Control');
    assert.match(cacheControl.value, /no-cache/);
  }
});
