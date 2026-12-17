import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const page = require('./e.js');

const SLUG = 'a'.repeat(32);
const ACCOUNT = 'SHOULD-NOT-RENDER';

function enabledEnv(extra = {}) {
  return {
    EVENTS_ENABLED: 'true',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_ANON_KEY: 'anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
    ...extra,
  };
}

test('the feature switch closes the page before any database call', async () => {
  let calls = 0;
  const result = await page.handleEventPage({
    method: 'GET',
    query: { slug: SLUG },
  }, {
    env: { EVENTS_ENABLED: 'false', SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon-key' },
    fetch: async () => {
      calls += 1;
      throw new Error('database must not be called');
    },
  });
  assert.equal(calls, 0);
  assert.equal(result.status, 503);
  assert.equal(result.headers['X-Robots-Tag'], 'noindex, nofollow');
  assert.match(result.body, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(result.body, /행사 안내문을 사용할 수 없습니다/);
  assert.equal(result.body.includes(ACCOUNT), false);
});

const PREVIEW_HOST = 'boxing-gym-manager-git-cursor-de-2ee628-hoyaj4102-svgs-projects.vercel.app';

function previewRequest(query, host) {
  return {
    method: 'GET',
    query,
    headers: { host: host || PREVIEW_HOST, 'x-forwarded-host': host || PREVIEW_HOST },
  };
}

test('preview demo renders fake screens without a network call', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    throw new Error('demo must not call the network');
  };
  const notice = await page.handleEventPage(previewRequest({ slug: 'demo', demo: '1' }), {
    env: { EVENTS_ENABLED: 'false' },
    fetch: fetchImpl,
  });
  const done = await page.handleEventPage(previewRequest({ slug: 'demo', demo: '1', done: '1' }), {
    env: { EVENTS_ENABLED: 'false' },
    fetch: fetchImpl,
  });
  assert.equal(calls, 0);
  assert.equal(notice.status, 200);
  assert.match(notice.body, /미리보기 · 가짜 데이터/);
  assert.match(notice.body, /예시 복싱짐/);
  assert.match(notice.body, /예시 행사/);
  assert.match(notice.body, /참가 신청/);
  assert.match(notice.body, /개인정보 수집·이용에 동의합니다 \(필수\)/);
  assert.match(notice.body, /<strong>보관 기간<\/strong> 행사 종료 후 30일 자동 삭제/);
  assert.equal(notice.body.includes('암호화 백업 운영 시'), false);
  assert.equal(notice.body.includes('백업 가동 확인 후 표기'), false);
  assert.match(notice.body, /정원 30명 중 12명 신청/);
  assert.match(notice.body, /aria-valuenow="40"/);
  assert.match(notice.body, /width:40%/);
  assert.match(notice.body, /\.desc:not\(:empty\) \{ margin: 0 0 12px; padding-bottom: 12px; border-bottom: 1px solid var\(--line\); \}/);
  assert.match(notice.body, /safe-area-inset-bottom/);
  assert.equal(/\.badge \{[^}]*position:\s*fixed/.test(notice.body), false);
  assert.match(done.body, /정원 30명 중 12명 신청/);
  assert.equal(notice.body.includes('fetch('), false);
  assert.equal(notice.body.includes('supabase'), false);
  assert.equal(done.status, 200);
  assert.match(done.body, /예시은행/);
  assert.match(done.body, /000-0000-0000 \(예시\)/);
  assert.match(done.body, /홍길동\(예시\)/);
  assert.match(done.body, /id="copyAccount"/);
  assert.equal(done.body.includes('fetch('), false);
  assert.equal(done.body.includes('<form'), false);
});

test('demo is ignored on production hosts and the switch stays closed', async () => {
  const hosts = ['boxing-gym-manager.vercel.app', 'remember-gym.vercel.app', 'remembergym.com', 'localhost'];
  for (const host of hosts) {
    let calls = 0;
    const result = await page.handleEventPage(previewRequest({ slug: 'demo', demo: '1', done: '1' }, host), {
      env: { EVENTS_ENABLED: 'false', SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon-key' },
      fetch: async () => {
        calls += 1;
        throw new Error('production demo must not call the network');
      },
    });
    assert.equal(calls, 0, host);
    assert.equal(result.status, 503, host);
    assert.match(result.body, /행사 안내문을 사용할 수 없습니다/);
    assert.equal(result.body.includes('예시은행'), false, host);
  }
});

test('a hostile slug is not rendered and does not call the database', async () => {
  let calls = 0;
  const result = await page.handleEventPage({
    method: 'GET',
    query: { slug: '<script>alert(1)</script>' },
  }, {
    env: enabledEnv(),
    fetch: async () => {
      calls += 1;
      throw new Error('database must not be called');
    },
  });
  assert.equal(calls, 0);
  assert.equal(result.status, 404);
  assert.equal(result.body.includes('<script>alert(1)</script>'), false);
  assert.equal(result.headers['X-Robots-Tag'], 'noindex, nofollow');
});

test('the public notice escapes text, sets preview tags, and hides the bank account', async () => {
  const calls = [];
  const result = await page.handleEventPage({
    method: 'GET',
    query: { slug: SLUG },
    headers: { host: 'boxing-gym-manager.vercel.app', 'x-forwarded-proto': 'https' },
  }, {
    env: enabledEnv(),
    fetch: async (url, options) => {
      calls.push({ url, options });
      return {
        ok: true,
        json: async () => ({
          slug: SLUG,
          title: '<script>alert(1)</script>',
          description: '설명 "quoted" & 안내',
          starts_at: '2026-12-20T01:00:00.000Z',
          ends_at: null,
          location: '본관',
          fee_amount: 30000,
          contact_phone: '010-1111-2222',
          registration_deadline: null,
          max_participants: 500,
          status: 'open',
          registration_count: 2,
          registration_open: true,
          bank_account: ACCOUNT,
          gym_id: 'gym-secret',
          applicant_name: '김신청',
        }),
      };
    },
  });

  assert.equal(result.status, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/rest\/v1\/rpc\/get_public_event$/);
  assert.equal(JSON.parse(calls[0].options.body).p_slug, SLUG);
  assert.equal(result.headers['X-Robots-Tag'], 'noindex, nofollow');
  assert.match(result.body, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(result.body, /<meta property="og:title" content="&lt;script&gt;alert\(1\)&lt;\/script&gt;">/);
  assert.match(result.body, /<meta property="og:description" content="설명 &quot;quoted&quot; &amp; 안내">/);
  assert.match(result.body, /<meta property="og:image" content="https:\/\/boxing-gym-manager\.vercel\.app\/events\/og-default\.png">/);
  assert.match(result.body, /<meta property="og:image:width" content="1200">/);
  assert.match(result.body, /<meta property="og:image:height" content="630">/);
  assert.equal(result.body.includes('<script>alert(1)</script>'), false);
  assert.equal(result.body.includes(ACCOUNT), false);
  assert.equal(result.body.includes('gym-secret'), false);
  assert.equal(result.body.includes('김신청'), false);
  assert.match(result.body, /참가비 30,000원/);
  assert.match(result.body, /정원 500명 중 2명 신청/);
  assert.equal(result.body.includes('신청 2 / 500'), false);
  assert.match(result.body, /Re;Member 행사 안내문\(체험판\)/);
  assert.match(result.body, /\.desc:not\(:empty\) \{ margin: 0 0 12px; padding-bottom: 12px; border-bottom: 1px solid var\(--line\); \}/);
  assert.equal(/\.badge \{[^}]*position:\s*fixed/.test(result.body), false);
  assert.match(result.body, new RegExp(escapeHtml(page.NOTE_GUIDANCE).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.body, new RegExp(escapeHtml(page.UNDER14_COPY).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.body, /개인정보 수집·이용에 동의합니다 \(필수\)/);
  assert.match(result.body, /<strong>수집 주체<\/strong>/);
  assert.match(result.body, /<strong>수집 항목<\/strong>/);
  assert.match(result.body, /<strong>목적<\/strong>/);
  assert.match(result.body, /<strong>보관 기간<\/strong>/);
  assert.match(result.body, /<strong>국외 저장<\/strong>/);
  assert.match(result.body, /<strong>거부 권리<\/strong>/);
  assert.match(result.body, new RegExp(escapeHtml(page.CONSENT_ROLES).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.body, new RegExp(escapeHtml(page.CONSENT_FIELDS).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.body, new RegExp(escapeHtml(page.CONSENT_PURPOSE).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.body, new RegExp(escapeHtml(page.CONSENT_RETENTION).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.body, new RegExp(escapeHtml(page.CONSENT_OVERSEAS).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.body, new RegExp(escapeHtml(page.CONSENT_REFUSAL).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(page.SHOW_BACKUP_RETENTION, false);
  assert.equal(result.body.includes('최대 약 60일'), false);
  assert.equal(result.body.includes('암호화 백업 포함'), false);
  assert.equal(result.body.includes('암호화 백업 운영 시'), false);
  assert.equal(result.body.includes('백업 가동 확인 후 표기'), false);
  assert.match(result.body, /href="\/privacy"/);
  assert.match(result.body, /id="copyAccount"/);
  assert.match(result.body, /id="reportFee"/);
  assert.match(result.body, /신청자\(보호자\) 이름/);
  assert.match(result.body, /참가자 이름/);
  assert.equal(result.body.includes('service-role-key'), false);
});

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

test('a full event says the capacity is closed', async () => {
  const result = await page.handleEventPage({
    method: 'GET',
    query: { slug: SLUG },
    headers: { host: 'boxing-gym-manager.vercel.app', 'x-forwarded-proto': 'https' },
  }, {
    env: enabledEnv(),
    fetch: async () => ({
      ok: true,
      json: async () => ({
        slug: SLUG,
        title: '정원 확인',
        description: '',
        starts_at: '2026-12-20T01:00:00.000Z',
        fee_amount: 0,
        max_participants: 30,
        status: 'open',
        registration_count: 30,
        registration_open: false,
      }),
    }),
  });
  assert.match(result.body, /정원 마감/);
  assert.equal(result.body.includes('정원 30명 중 30명 신청'), false);
  assert.match(result.body, /신청이 마감되었습니다/);
});

test('the consent version is one label aligned with the privacy policy draft', () => {
  const pageSource = readFileSync(new URL('./e.js', import.meta.url), 'utf8');
  const handlerSource = readFileSync(new URL('../supabase/functions/event-register/handler.ts', import.meta.url), 'utf8');
  const sqlSource = readFileSync(new URL('../supabase/p1_36_gym_events.sql', import.meta.url), 'utf8');
  assert.equal(page.CONSENT_VERSION, 'event-registration-2026-12-13');
  assert.equal(pageSource.match(/event-registration-2026-12-13/g).length, 1);
  assert.equal(handlerSource.match(/event-registration-2026-12-13/g).length, 1);
  assert.match(pageSource, /privacy-\[시행일\]/);
  assert.match(handlerSource, /privacy-\[시행일\]/);
  assert.match(sqlSource, /privacy-\[시행일\]/);
  assert.match(page.CONSENT_BACKUP_NOTE, /백업 가동 확인 후 표기/);
  assert.equal(page.CONSENT_RETENTION.includes('백업'), false);
  assert.equal(page.SHOW_BACKUP_RETENTION, false);
  assert.equal(page.CONSENT_OVERSEAS.includes('국외 이전'), true);
  assert.equal(page.CONSENT_REFUSAL.includes('거부하면 신청할 수 없습니다'), true);
});

test('the public page carries the capacity refresh hooks and polls the anon read every 30 seconds', async () => {
  const result = await page.handleEventPage({
    method: 'GET',
    query: { slug: SLUG },
  }, {
    env: enabledEnv(),
    fetch: async () => ({
      ok: true,
      json: async () => ({
        title: '행사',
        description: '',
        max_participants: 30,
        registration_count: 12,
        registration_open: true,
        status: 'open',
      }),
    }),
  });
  assert.equal(result.status, 200);
  assert.match(result.body, /id="capacityBox" data-capacity="30" data-count="12"/);
  assert.match(result.body, /정원 30명 중 <strong id="capacityCount">12<\/strong>명 신청/);
  assert.match(result.body, /id="capacityTrack"/);
  assert.match(result.body, /id="capacityBar"/);
  assert.match(result.body, /남은 자리 18명/);
  assert.match(result.body, /<script src="\/js\/event-demo\.js"><\/script>/);
  assert.match(result.body, /intervalMs: 30000/);
  assert.match(result.body, /rpc\/get_public_event|publicEventRequest/);
  assert.match(result.body, /EVENT_CAPACITY\.refreshNow\(\)/);
  assert.equal(result.body.includes('service-role-key'), false);
  assert.equal(result.headers['Cache-Control'], 'no-store');
});

test('the preview demo page updates its fake count locally and never fetches', async () => {
  const notice = await page.handleEventPage({
    method: 'GET',
    query: { slug: 'demo', demo: '1' },
    headers: { host: 'boxing-gym-manager-git-cursor-de-2ee628-hoyaj4102-svgs-projects.vercel.app' },
  }, { env: { EVENTS_ENABLED: 'false' }, fetch: async () => { throw new Error('no network'); } });
  assert.equal(notice.status, 200);
  assert.match(notice.body, /id="capacityBox" data-capacity="30" data-count="12"/);
  assert.match(notice.body, /var mode = "demo"/);
  assert.equal(notice.body.includes('intervalMs'), false);
  assert.equal(notice.body.includes('fetch('), false);
});
