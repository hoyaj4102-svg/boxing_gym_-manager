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
  '[사업자 상호]',
  '[대표자]',
  '[주소]',
  '[시행일]',
  '[개인정보 보호책임자 성명·연락처]',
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
    assert.match(html, /data-lang-panel="ko"/);
    assert.match(html, /data-lang-panel="en"/);
    assert.match(html, /data-set-lang="en"/);
    assert.match(html, /data-set-lang="ko"/);
    for (const placeholder of PLACEHOLDERS) {
      assert.equal(html.includes(placeholder), true, placeholder);
    }
    const emails = html.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [];
    assert.deepEqual([...new Set(emails)], ['Hoyaj4102@gmail.com']);
    assert.equal(/\b\d{1,5}\s+[A-Z][a-z]+ (Street|St|Ave|Road|Rd)\b/.test(html), false);
  }

  assert.match(privacy, /account email/i);
  assert.match(privacy, /member records/i);
  assert.match(privacy, /Supabase/);
  assert.match(privacy, /Vercel/);
  assert.match(privacy, /Sentry/);
  assert.match(privacy, /IP/);
  assert.match(privacy, /30 days after the event ends/i);
  assert.match(privacy, /event signup/i);
  assert.match(privacy, /Vercel Web Analytics/);
  assert.match(privacy, /supabaseCopyRetention/);
  assert.match(privacy, /backupNotice/);
  assert.equal(privacy.includes('deleted automatically after at most 30 days'), false);
  assert.equal(privacy.includes('kept up to 30 days'), false);
  assert.match(privacy, /encrypted/i);
  assert.match(privacy, /no credit card/i);
  assert.match(privacy, /delet/i);
  assert.match(privacy, /currently free/i);
  assert.equal(privacy.includes('December 31, 2026'), false);
  assert.equal(privacy.includes('20 members'), false);

  assert.match(terms, /currently free/i);
  assert.match(terms, /advance notice/i);
  assert.match(terms, /no credit card/i);
  assert.equal(terms.includes('December 31, 2026'), false);
  assert.equal(terms.includes('20 members'), false);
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
  assert.match(share, /href="\/privacy\?lang=en"/);
  assert.match(share, /href="\/terms\?lang=en"/);
  assert.match(page, /data-legal-page="privacy"/);
  assert.match(page, /data-legal-page="terms"/);
  assert.match(page, /currentLanguage === 'en' \? '\?lang=en'/);
  assert.match(page, /data-i18n="privacyPolicyLink"/);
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
  assert.match(en.authFreeNote, /Currently free, with no member limit/);
  assert.match(en.authFreeNote, /advance notice/);
  assert.equal(en.authFreeNote.includes('20'), false);
  assert.equal(en.authFreeNote.includes('Dec 31'), false);
  assert.match(en.billingSubtitle, /Currently free, with no member limit/);
  assert.equal(en.billingSubtitle.includes('20'), false);
  assert.match(en.billingNoteDefault, /advance notice/);
  assert.match(en.billingNoteDefault, /no credit card/i);
  assert.match(en.demoBanner, /no credit card/i);
  assert.equal(ko.billingSubtitle, '지금은 회원 수 제한 없이 무료입니다.');
  assert.equal(ko.billingSubtitlePromo, '지금은 회원 수 제한 없이 무료입니다.');
  assert.equal(ko.billingNoteDefault, '지금은 회원 수 제한 없이 무료입니다. 바뀌기 전에 미리 알려 드립니다. 카드는 필요하지 않습니다.');
  assert.equal(ko.billingNoteDefault.includes('10,000'), false);
  assert.equal(ko.authFreeNote, '지금은 회원 수 제한 없이 무료입니다. 바뀌기 전에 미리 알려 드립니다.');
  assert.equal(ko.privacyLink, '개인정보');
  assert.equal(ko.termsLink, '이용약관');
  assert.equal(en.privacyLink, 'Privacy');
  assert.equal(en.termsLink, 'Terms of service');
});
