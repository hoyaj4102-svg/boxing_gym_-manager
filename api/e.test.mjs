import assert from 'node:assert/strict';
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
  assert.match(result.body, /Re;Member 행사 안내문\(체험판\)/);
  assert.match(result.body, new RegExp(page.NOTE_GUIDANCE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.body, new RegExp(page.UNDER14_COPY.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.body, new RegExp(page.PRIVACY_COPY.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.body, /href="\/privacy"/);
  assert.match(result.body, /id="copyAccount"/);
  assert.match(result.body, /id="reportFee"/);
  assert.match(result.body, /신청자\(보호자\) 이름/);
  assert.match(result.body, /참가자 이름/);
  assert.equal(result.body.includes('service-role-key'), false);
});
