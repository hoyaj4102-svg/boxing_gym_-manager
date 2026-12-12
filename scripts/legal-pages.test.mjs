import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const privacy = readFileSync('privacy/index.html', 'utf8');
const terms = readFileSync('terms/index.html', 'utf8');
const share = readFileSync('share/index.html', 'utf8');
const page = readFileSync('index.html', 'utf8');
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));

const PLACEHOLDERS = [
  '[Business Name]',
  '[Representative Name]',
  '[Contact Email]',
  '[Business Address]',
  '[Effective Date]',
];

function loadTranslations() {
  const start = page.indexOf('    const TRANSLATIONS = ');
  const end = page.indexOf('    let currentLanguage');
  const context = {};
  vm.runInNewContext(`${page.slice(start, end)}\nthis.TRANSLATIONS = TRANSLATIONS;`, vm.createContext(context));
  return context.TRANSLATIONS;
}

test('privacy and terms drafts use placeholders and cover the service', () => {
  for (const html of [privacy, terms]) {
    assert.match(html, /<html lang="en">/);
    assert.match(html, /Draft/);
    for (const placeholder of PLACEHOLDERS) {
      assert.equal(html.includes(placeholder), true, placeholder);
    }
    assert.equal(html.includes('@'), false);
    assert.equal(/\b\d{1,5}\s+[A-Z][a-z]+ (Street|St|Ave|Road|Rd)\b/.test(html), false);
  }

  assert.match(privacy, /account email/i);
  assert.match(privacy, /member records/i);
  assert.match(privacy, /Supabase/);
  assert.match(privacy, /Vercel/);
  assert.match(privacy, /Sentry/);
  assert.match(privacy, /IP/);
  assert.match(privacy, /30-day/);
  assert.match(privacy, /encrypted/i);
  assert.match(privacy, /no credit card/i);
  assert.match(privacy, /delet/i);
  assert.match(privacy, /December 31, 2026/);
  assert.match(privacy, /20 members/);

  assert.match(terms, /Free plan/i);
  assert.match(terms, /no credit card/i);
  assert.match(terms, /December 31, 2026/);
  assert.match(terms, /20 members/);
  assert.match(terms, /Korea only/i);
  assert.match(terms, /Supabase/);
  assert.match(terms, /Vercel/);
  assert.match(terms, /Sentry/);
  assert.match(terms, /delet/i);
});

test('clean routes serve the drafts and the app links to them', () => {
  for (const source of ['/privacy', '/terms']) {
    const rule = vercel.rewrites.find((entry) => entry.source === source);
    assert.ok(rule, source);
    assert.equal(rule.destination, `${source}/index.html`);
    const headers = vercel.headers.find((entry) => entry.source === source);
    const cacheControl = headers.headers.find((header) => header.key.toLowerCase() === 'cache-control');
    assert.match(cacheControl.value.toLowerCase(), /\bno-cache\b/);
  }
  assert.match(share, /href="\/privacy"/);
  assert.match(share, /href="\/terms"/);
  assert.match(page, /href="\/privacy"/);
  assert.match(page, /href="\/terms"/);
  assert.match(page, /data-i18n="privacyLink"/);
  assert.match(page, /data-i18n="termsLink"/);
});

test('English billing copy states the free plan and drops won and Toss prices', () => {
  const en = loadTranslations().en;
  const ko = loadTranslations().ko;
  for (const key of [
    'authFreeNote',
    'billingSubtitle',
    'billingSubtitlePromo',
    'billingNoteDefault',
    'billingCheckoutNotConfigured',
    'billingPolicySubscribe1',
    'billingTossOpening',
    'upgradeTossMonthlyButton',
    'upgradeTossYearlyButton',
  ]) {
    assert.equal(typeof en[key], 'string', key);
    assert.doesNotMatch(en[key], /₩|Toss|KRW|10,000|원/, key);
  }
  assert.match(en.authFreeNote, /Dec 31, 2026/);
  assert.match(en.authFreeNote, /20 members/);
  assert.match(en.authFreeNote, /No credit card required/);
  assert.match(en.billingSubtitle, /20 members/);
  assert.match(en.billingSubtitle, /No credit card required/);
  assert.match(en.billingNoteDefault, /Korea only/);
  assert.match(en.billingNoteDefault, /no credit card/i);
  assert.match(en.demoBanner, /no credit card/i);
  assert.equal(ko.billingSubtitle, 'Free 20명 · Pro 월간 구독 (토스)');
  assert.equal(ko.billingSubtitlePromo, '2026년 12월 31일까지 회원 수 제한 없이 무료');
  assert.match(ko.billingNoteDefault, /10,000원/);
  assert.match(ko.authFreeNote, /2026년 12월 31일까지 회원 수 제한 없이 무료/);
  assert.equal(ko.privacyLink, '개인정보');
  assert.equal(ko.termsLink, '이용약관');
  assert.equal(en.privacyLink, 'Privacy');
  assert.equal(en.termsLink, 'Terms');
});
