import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const abuse = require('./auth-abuse.js');
const page = readFileSync('index.html', 'utf8');
const configSource = readFileSync('js/auth-config.js', 'utf8');
const serviceSource = readFileSync('js/supabase-service.js', 'utf8');
const workerSource = readFileSync('sw.js', 'utf8');

const off = { turnstileEnabled: false, turnstileSiteKey: '' };
const on = { turnstileEnabled: true, turnstileSiteKey: 'test-site-key' };

function translations() {
  const start = page.indexOf('    const TRANSLATIONS = ');
  const end = page.indexOf('    let currentLanguage');
  const context = {};
  vm.runInNewContext(`${page.slice(start, end)}\nthis.TRANSLATIONS = TRANSLATIONS;`, vm.createContext(context));
  return context.TRANSLATIONS;
}

function loadService(authConfig) {
  const calls = [];
  const client = {
    auth: {
      async signInWithPassword(body) {
        calls.push(['signIn', body]);
        return { data: { session: null }, error: null };
      },
      async signUp(body) {
        calls.push(['signUp', body]);
        return { data: {}, error: null };
      },
      async resetPasswordForEmail(email, options) {
        calls.push(['reset', email, options]);
        return { data: {}, error: null };
      }
    }
  };
  const window = {
    SWEAT_MANAGER_SUPABASE: {
      url: 'https://example.test',
      anonKey: 'dummy-anon-key'
    },
    SWEAT_MANAGER_AUTH: authConfig,
    RememberAuthAbuse: abuse,
    RememberPasswordPolicy: {
      validate() {
        return { ok: true, key: '' };
      }
    },
    supabase: {
      createClient() {
        return client;
      }
    },
    location: { origin: 'https://example.test' }
  };
  vm.runInNewContext(serviceSource, vm.createContext({
    window,
    URL,
    URLSearchParams,
    console
  }), { filename: 'js/supabase-service.js' });
  window.SweatManagerDB.initClient();
  return { db: window.SweatManagerDB, calls };
}

test('Turnstile stays off unless the flag and a site key are both set', () => {
  assert.equal(abuse.isEnabled(off), false);
  assert.equal(abuse.isEnabled({ turnstileEnabled: true, turnstileSiteKey: '  ' }), false);
  assert.equal(abuse.isEnabled({ turnstileEnabled: false, turnstileSiteKey: 'test-site-key' }), false);
  assert.equal(abuse.isEnabled(on), true);
  assert.deepEqual(abuse.readConfig(off), { enabled: false, siteKey: '' });
  assert.match(configSource, /turnstileEnabled:\s*false/);
  assert.match(configSource, /turnstileSiteKey:\s*''/);
  assert.equal(configSource.includes('0x'), false);
  assert.equal(page.includes('challenges.cloudflare.com'), false);
  assert.equal(abuse.TURNSTILE_SCRIPT_URL, 'https://challenges.cloudflare.com/turnstile/v0/api.js');
});

test('captcha tokens are omitted while the flag is off and required when it is on', () => {
  const credentials = { email: 'owner@example.com', password: 'lakehouse42' };
  assert.equal(abuse.withPasswordCaptcha(credentials, 'token-example', off), credentials);
  assert.equal('options' in credentials, false);

  const signedIn = abuse.withPasswordCaptcha(credentials, ' token-example ', on);
  assert.equal(signedIn.options.captchaToken, 'token-example');
  assert.equal(signedIn.email, credentials.email);

  const redirect = { redirectTo: 'https://example.test/reset-password' };
  assert.equal(abuse.withRedirectCaptcha(redirect, '', off), redirect);
  assert.equal(abuse.withRedirectCaptcha(redirect, 'token-example', on).captchaToken, 'token-example');

  assert.throws(
    () => abuse.withPasswordCaptcha(credentials, '', on),
    (error) => error.code === 'authCaptchaRequired'
  );
});

test('the widget script is not requested while Turnstile is off', async () => {
  const loads = [];
  const disabled = await abuse.mountTurnstile(null, off);
  assert.equal(disabled.scriptRequested, false);

  const controller = abuse.createTurnstileController({
    document: {},
    loadScript() {
      loads.push('script');
      return Promise.resolve();
    },
    getTurnstile() {
      return {
        render(_container, options) {
          options.callback('token-example');
          return 'widget-1';
        },
        reset() {
          loads.push('reset');
        }
      };
    }
  });

  const idle = await controller.mount({}, off);
  assert.equal(idle.mounted, false);
  assert.deepEqual(loads, []);

  const mounted = await controller.mount({ id: 'authTurnstile' }, on);
  assert.equal(mounted.mounted, true);
  assert.equal(mounted.scriptRequested, true);
  assert.deepEqual(loads, ['script']);
  assert.equal(controller.getToken(), 'token-example');
  controller.reset();
  assert.equal(controller.getToken(), '');
  assert.deepEqual(loads, ['script', 'reset']);
});

test('repeated submits lock the button and then back off', () => {
  const throttle = abuse.createSubmitThrottle({
    minLockMs: 800,
    burst: 3,
    baseBackoffMs: 2000,
    maxBackoffMs: 30000,
    windowMs: 60000
  });
  const now = 10_000;
  const first = throttle.begin(now);
  assert.equal(first.allowed, true);
  assert.equal(first.lockMs, 800);
  assert.equal(throttle.begin(now + 1).reason, 'in_flight');
  assert.equal(throttle.finish(now + 1).reason, 'backoff');
  assert.equal(throttle.begin(now + 799).allowed, false);
  assert.equal(throttle.begin(now + 800).allowed, true);
  throttle.finish(now + 800);
  assert.equal(throttle.begin(now + 1600).allowed, true);
  throttle.finish(now + 1600);

  const fourth = throttle.begin(now + 2400);
  assert.equal(fourth.allowed, true);
  assert.equal(fourth.lockMs, 2000);
  throttle.finish(now + 2400);
  assert.equal(throttle.begin(now + 4399).allowed, false);
  const fifth = throttle.begin(now + 4400);
  assert.equal(fifth.allowed, true);
  assert.equal(fifth.lockMs, 4000);

  throttle.finish(now + 4400);
  const later = throttle.begin(now + 4400 + 60000);
  assert.equal(later.allowed, true);
  assert.equal(later.lockMs, 800);
});

test('login and signup keep today\'s payload while the flag is off', async () => {
  const { db, calls } = loadService(off);
  await db.signIn('owner@example.com', 'lakehouse42', 'token-example');
  await db.signUp({
    email: 'owner@example.com',
    password: 'lakehouse42',
    gymName: 'Example Gym',
    ownerName: 'Owner',
    phone: '',
    locale: 'ko',
    acquisition: null,
    captchaToken: 'token-example'
  });
  await db.resetPassword('owner@example.com', 'ko', 'token-example');

  const signInBody = calls[0][1];
  assert.deepEqual(Object.keys(signInBody).sort(), ['email', 'password']);
  assert.equal(signInBody.email, 'owner@example.com');
  assert.equal(signInBody.password, 'lakehouse42');
  assert.equal('captchaToken' in (calls[1][1].options || {}), false);
  assert.equal(calls[1][1].options.data.gym_name, 'Example Gym');
  assert.equal('captchaToken' in calls[2][2], false);
  assert.equal(typeof calls[2][2].redirectTo, 'string');
});

test('an enabled flag sends the captcha token and refuses a missing one', async () => {
  const { db, calls } = loadService(on);
  await assert.rejects(
    () => db.signIn('owner@example.com', 'lakehouse42', ''),
    (error) => error.code === 'authCaptchaRequired'
  );
  assert.equal(calls.length, 0);

  await db.signIn('owner@example.com', 'lakehouse42', 'token-example');
  await db.resetPassword('owner@example.com', 'en', 'token-example');
  assert.equal(calls[0][1].options.captchaToken, 'token-example');
  assert.equal(calls[1][2].captchaToken, 'token-example');
  assert.equal(calls[1][2].redirectTo.includes('example.test'), true);
});

test('the auth form throttles after the demo check and keeps Turnstile hidden by default', () => {
  const start = page.indexOf('async function submitAuthForm');
  const end = page.indexOf('async function handleSignOut');
  const body = page.slice(start, end);
  const demoAt = body.indexOf('if (isDemoMode()) return;');
  const throttleAt = body.indexOf('authSubmitThrottle.begin');
  assert.ok(demoAt >= 0 && throttleAt > demoAt);
  assert.match(body, /signIn\(email, password, captchaToken\)/);
  assert.match(body, /captchaToken/);
  assert.match(page, /src="\.\/js\/auth-config\.js"/);
  assert.match(page, /src="\.\/js\/auth-abuse\.js"/);
  assert.match(page, /id="authTurnstileField" hidden/);
  assert.match(page, /function syncAuthTurnstile/);
  assert.match(workerSource, /\/js\/auth-config\.js/);
  assert.match(workerSource, /\/js\/auth-abuse\.js/);
  assert.match(serviceSource, /withPasswordCaptcha/);
  assert.match(serviceSource, /withRedirectCaptcha/);
});

test('every locale has the throttle and captcha messages', () => {
  const dictionaries = translations();
  assert.equal(Object.keys(dictionaries).length >= 8, true);
  for (const language of Object.keys(dictionaries)) {
    const throttled = dictionaries[language].authSubmitThrottled;
    const captcha = dictionaries[language].authCaptchaRequired;
    assert.equal(typeof throttled, 'string', language);
    assert.equal(typeof captcha, 'string', language);
    assert.equal(throttled.includes('{seconds}'), true, language);
    assert.notEqual(captcha, '', language);
    if (language !== 'ko') {
      assert.doesNotMatch(throttled, /[가-힣]/, language);
      assert.doesNotMatch(captcha, /[가-힣]/, language);
    }
  }
});
