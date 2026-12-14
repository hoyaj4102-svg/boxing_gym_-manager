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
  assert.match(privacy, /id="retention"[\s\S]*암호화된 데이터베이스 백업[\s\S]*GitHub[\s\S]*30일/);
  assert.match(privacy, /id="destruction"[\s\S]*암호화하여 국외에 있는 비공개 백업 저장소\(GitHub\)[\s\S]*30일/);
  assert.match(privacy, /id="safeguards"[\s\S]*암호화하여 국외에 있는 비공개 GitHub 저장소[\s\S]*30일/);
  assert.match(privacy, /id="trustees"[\s\S]*GitHub, Inc\./);
  assert.match(privacy, /id="transfer-github"[\s\S]*최대 30일 후 자동 삭제/);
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
