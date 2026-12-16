import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const page = readFileSync('index.html', 'utf8');

function loadConsent() {
  const context = {};
  vm.runInNewContext(readFileSync('js/signup-consent.js', 'utf8'), vm.createContext(context), {
    filename: 'js/signup-consent.js'
  });
  return context.RememberConsent;
}

const consent = loadConsent();
const accepted = { terms: true, privacy: true, crossBorder: true };

test('signup stays disabled until the password and every required consent are set', () => {
  assert.equal(consent.authSubmitEnabled({ mode: 'login', passwordOk: false, consents: {} }), true);
  assert.equal(consent.authSubmitEnabled({ mode: 'reset', passwordOk: false, consents: {} }), true);
  assert.equal(consent.authSubmitEnabled({ mode: 'recovery', passwordOk: false, consents: accepted }), false);
  assert.equal(consent.authSubmitEnabled({ mode: 'recovery', passwordOk: true, consents: {} }), true);
  assert.equal(consent.authSubmitEnabled({ mode: 'signup', passwordOk: true, consents: {} }), false);
  assert.equal(consent.authSubmitEnabled({
    mode: 'signup',
    passwordOk: true,
    consents: { terms: true, privacy: true, crossBorder: false }
  }), false);
  assert.equal(consent.authSubmitEnabled({ mode: 'signup', passwordOk: false, consents: accepted }), false);
  assert.equal(consent.authSubmitEnabled({ mode: 'signup', passwordOk: true, consents: accepted }), true);
});

test('recorded consent is only the flags, time, and policy version', () => {
  assert.equal(consent.consentMetadata({ terms: true, privacy: false, crossBorder: true }), null);
  const recorded = JSON.parse(JSON.stringify(
    consent.consentMetadata(accepted, '2026-12-11T00:00:00.000Z', 'draft')
  ));
  assert.deepEqual(recorded, {
    terms: true,
    privacy: true,
    cross_border: true,
    accepted_at: '2026-12-11T00:00:00.000Z',
    policy_version: 'draft'
  });
  assert.equal(Object.hasOwn(recorded, 'email'), false);
  const fallback = JSON.parse(JSON.stringify(consent.consentMetadata(accepted, '2026-12-11T00:00:00.000Z', '')));
  assert.equal(fallback.policy_version, 'privacy-[시행일]');
});

test('demo entry does not wait for signup consent', () => {
  const start = page.indexOf('async function submitAuthForm');
  const end = page.indexOf('async function handleSignOut');
  const body = page.slice(start, end);
  const demoAt = body.indexOf('if (isDemoMode()) return;');
  const consentAt = body.indexOf('consentComplete');
  assert.ok(demoAt > 0 && consentAt > demoAt);
  assert.match(page, /function syncDemoEntry\(\) \{[\s\S]*button\.disabled = !offered;/);
  assert.equal(page.includes('demoEnterButton') && page.includes('consentTerms'), true);
  const demoButton = page.slice(page.indexOf('id="demoEnterButton"') - 80, page.indexOf('id="demoEnterButton"') + 80);
  assert.equal(demoButton.includes('consent'), false);
  assert.match(page, /function clearSignupConsents\(\)/);
  assert.match(page, /if \(previousMode !== mode\) clearSignupConsents\(\)/);
  const submitStart = page.indexOf('async function submitAuthForm');
  const submitEnd = page.indexOf('async function handleSignOut');
  const submit = page.slice(submitStart, submitEnd);
  assert.match(submit, /catch \(error\) \{\s*if \(authMode === 'signup'\) \{\s*clearSignupConsents\(\)/);
});

test('signup stores consent metadata and omits it when consent is incomplete', async () => {
  const sandbox = {
    URL,
    console,
    RememberPasswordPolicy: null,
    RememberConsent: consent,
    SWEAT_MANAGER_SUPABASE: {
      url: 'https://example.test',
      anonKey: 'dummy-anon-key'
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  const calls = [];
  sandbox.supabase = {
    createClient() {
      return {
        auth: {
          async signUp(payload) {
            calls.push(payload);
            return { data: { user: { id: 'user' } }, error: null };
          }
        }
      };
    }
  };
  vm.runInContext(readFileSync('js/password-policy.js', 'utf8'), context, {
    filename: 'js/password-policy.js'
  });
  vm.runInContext(readFileSync('js/supabase-service.js', 'utf8'), context, {
    filename: 'js/supabase-service.js'
  });
  const db = sandbox.SweatManagerDB;
  db.initClient();
  await db.signUp({
    email: 'owner@example.invalid',
    password: 'BlueRing9081',
    gymName: 'Example Gym',
    ownerName: 'Owner',
    phone: '000-000-0000',
    locale: 'ko',
    consent: {
      terms: true,
      privacy: true,
      crossBorder: true,
      accepted_at: '2026-12-11T00:00:00.000Z',
      policy_version: 'draft',
      email: 'owner@example.invalid'
    }
  });
  const recorded = JSON.parse(JSON.stringify(calls[0].options.data.legal_consent));
  assert.deepEqual(recorded, {
    terms: true,
    privacy: true,
    cross_border: true,
    accepted_at: '2026-12-11T00:00:00.000Z',
    policy_version: 'draft'
  });
  assert.equal(Object.hasOwn(recorded, 'email'), false);
  await db.signUp({
    email: 'owner@example.invalid',
    password: 'BlueRing9081',
    gymName: 'Example Gym',
    consent: { terms: true, privacy: true, crossBorder: false }
  });
  assert.equal(Object.hasOwn(calls[1].options.data, 'legal_consent'), false);
});
