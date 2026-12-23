import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const page = readFileSync('index.html', 'utf8');
const passwordPolicy = readFileSync('js/password-policy.js', 'utf8');

function extractBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0, `missing ${startMarker}`);
  assert.ok(end > start, `missing ${endMarker} after ${startMarker}`);
  return source.slice(start, end);
}

function extractAuthMarkup() {
  return extractBetween(page, '      <div class="auth-tabs"', '      <div class="auth-demo"');
}

function extractAuthFunctions() {
  return [
    extractBetween(page, '    function isValidEmail(email) {', '    function isRecoveryRoute() {'),
    extractBetween(page, '    function getPasswordValidation() {', '    function setPasswordVisibility(inputId, visible) {'),
    extractBetween(page, '    function setAuthMode(mode) {', '    function getInitialAuthMode() {'),
    extractBetween(page, '    async function submitAuthForm(e) {', '    async function handleSignOut() {'),
  ].join('\n');
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'google-chrome',
    'google-chrome-stable',
    'chromium',
    'chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      const result = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
      if (result.status === 0) return candidate;
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error('Chrome is required for auth form constraint tests');
}

function fixtureHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<body>
  ${extractAuthMarkup()}
  <p class="auth-message" id="authMessage"></p>
  <script>${passwordPolicy}</script>
  <script>
    let authMode = 'login';
    let currentLanguage = 'en';
    let recoverySessionReady = true;
    let pendingSignedOutMessage = '';
    window.__resetCalls = [];
    window.__signInCalls = [];
    window.__signUpCalls = [];
    window.__updatePasswordCalls = [];
    function t(key) { return key; }
    function isDemoMode() { return false; }
    function setAuthMessage(message, type) {
      const el = document.getElementById('authMessage');
      el.textContent = message || '';
      el.className = 'auth-message' + (type ? ' ' + type : '');
    }
    function showToast() {}
    function syncDemoEntry() {}
    function cleanAuthUrl() {}
    function showAuthGate() {}
    function friendlyAuthError(error) { return String(error && error.message || error); }
    const SweatManagerDB = {
      isConfigured() { return true; },
      async resetPassword(email, locale) { window.__resetCalls.push({ email, locale }); },
      async signIn(email, password) { window.__signInCalls.push({ email, password }); },
      async signUp(payload) { window.__signUpCalls.push(payload); },
      async updatePassword(password) { window.__updatePasswordCalls.push(password); },
      async signOut() {}
    };
    ${extractAuthFunctions()}
    document.querySelectorAll('[data-auth-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        setAuthMode(button.dataset.authTab);
        setAuthMessage('');
      });
    });
    document.getElementById('forgotPasswordButton').addEventListener('click', () => {
      setAuthMode('reset');
      setAuthMessage('');
      document.getElementById('authEmail').focus();
    });
    document.getElementById('authPassword').addEventListener('input', syncAuthPasswordValidation);
    document.getElementById('authPasswordConfirm').addEventListener('input', syncAuthPasswordValidation);
    document.getElementById('authForm').addEventListener('submit', submitAuthForm);
    setAuthMode('login');
    window.__authReady = true;
  </script>
</body>
</html>`;
}

async function waitFor(check, label, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`timed out waiting for ${label}`);
}

async function withAuthPage(run) {
  const html = fixtureHtml();
  const server = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const userDataDir = mkdtempSync(join(tmpdir(), 'auth-form-'));
  const chrome = spawn(findChrome(), [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    `--user-data-dir=${userDataDir}`,
    '--remote-debugging-port=0',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let stderr = '';
  chrome.stderr.on('data', (chunk) => {
    stderr += chunk;
  });

  try {
    const debuggingPort = await waitFor(() => {
      const match = stderr.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      return match ? match[1] : '';
    }, 'chrome debugging port');
    const version = await fetch(`http://127.0.0.1:${debuggingPort}/json/version`).then((res) => res.json());
    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', reject);
    });

    let nextId = 0;
    const pending = new Map();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
      }
    });

    function send(method, params = {}, sessionId) {
      const id = ++nextId;
      ws.send(JSON.stringify({ id, method, params, sessionId }));
      return new Promise((resolve, reject) => {
        pending.set(id, (message) => {
          if (message.error) reject(new Error(message.error.message || JSON.stringify(message.error)));
          else resolve(message.result);
        });
      });
    }

    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    await send('Runtime.enable', {}, sessionId);
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/` }, sessionId);
    await waitFor(async () => {
      const result = await send('Runtime.evaluate', {
        expression: 'Boolean(window.__authReady)',
        returnByValue: true,
      }, sessionId);
      return result.result.value === true;
    }, 'auth fixture');

    async function evaluate(expression) {
      const result = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      }, sessionId);
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.text || 'evaluation failed');
      }
      return result.result.value;
    }

    async function typeInto(selector, text) {
      await evaluate(`
        (() => {
          const el = document.querySelector(${JSON.stringify(selector)});
          el.disabled = false;
          el.focus();
          el.value = '';
        })()
      `);
      if (text) await send('Input.insertText', { text }, sessionId);
    }

    await run({ evaluate, typeInto });
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
}

test('setAuthMode disables hidden auth inputs and limits minlength to new passwords', () => {
  const modeSource = extractBetween(page, '    function setAuthMode(mode) {', '    function getInitialAuthMode() {');
  assert.match(page, /function setAuthControlState\(input, visible, required\)/);
  assert.match(modeSource, /setAuthControlState\(emailField, emailVisible, true\)/);
  assert.match(modeSource, /setAuthControlState\(passwordField, isPasswordMode, true\)/);
  assert.match(modeSource, /setPasswordMinLength\(passwordField, needsNewPassword\)/);
  assert.match(modeSource, /setPasswordMinLength\(passwordConfirmField, needsNewPassword\)/);
  assert.match(modeSource, /querySelectorAll\('\.signup-only input'\)/);
  assert.doesNotMatch(modeSource, /mode === 'login'\) passwordField\.removeAttribute\('minlength'\)/);
  assert.doesNotMatch(modeSource, /passwordConfirmField\.minLength = 10;/);
});

test('login to reset keeps email, disables leftover short password, and sends recover', async () => {
  await withAuthPage(async ({ evaluate, typeInto }) => {
    await typeInto('#authEmail', 'user@example.com');
    await typeInto('#authPassword', 'short');
    const before = await evaluate(`
      (() => {
        document.getElementById('forgotPasswordButton').click();
        const password = document.getElementById('authPassword');
        const confirm = document.getElementById('authPasswordConfirm');
        const gym = document.getElementById('authGymName');
        const form = document.getElementById('authForm');
        return {
          email: document.getElementById('authEmail').value,
          passwordHidden: document.getElementById('authPasswordField').hidden,
          passwordDisabled: password.disabled,
          passwordRequired: password.required,
          passwordMinLength: password.getAttribute('minlength'),
          passwordTooShort: password.validity.tooShort,
          confirmDisabled: confirm.disabled,
          gymDisabled: gym.disabled,
          formValid: form.checkValidity()
        };
      })()
    `);

    assert.equal(before.email, 'user@example.com');
    assert.equal(before.passwordHidden, true);
    assert.equal(before.passwordDisabled, true);
    assert.equal(before.passwordRequired, false);
    assert.equal(before.passwordMinLength, null);
    assert.equal(before.passwordTooShort, false);
    assert.equal(before.confirmDisabled, true);
    assert.equal(before.gymDisabled, true);
    assert.equal(before.formValid, true);

    const after = await evaluate(`
      (async () => {
        document.getElementById('authForm').requestSubmit();
        await new Promise((resolve) => setTimeout(resolve, 50));
        return {
          resetCalls: window.__resetCalls,
          message: document.getElementById('authMessage').textContent
        };
      })()
    `);

    assert.deepEqual(after.resetCalls, [{ email: 'user@example.com', locale: 'en' }]);
    assert.equal(after.message, 'authResetSent');
  });
});

test('auth modes enforce only the visible constraints', async () => {
  await withAuthPage(async ({ evaluate, typeInto }) => {
    await evaluate(`setAuthMode('login')`);
    await typeInto('#authEmail', 'user@example.com');
    await typeInto('#authPassword', 'short');
    const login = await evaluate(`
      (() => {
        const password = document.getElementById('authPassword');
        const form = document.getElementById('authForm');
        const shortValid = form.checkValidity();
        password.value = '';
        const emptyValid = form.checkValidity();
        return {
          passwordDisabled: password.disabled,
          passwordMinLength: password.getAttribute('minlength'),
          confirmDisabled: document.getElementById('authPasswordConfirm').disabled,
          gymDisabled: document.getElementById('authGymName').disabled,
          shortValid,
          emptyValid
        };
      })()
    `);
    assert.equal(login.passwordDisabled, false);
    assert.equal(login.passwordMinLength, null);
    assert.equal(login.confirmDisabled, true);
    assert.equal(login.gymDisabled, true);
    assert.equal(login.shortValid, true);
    assert.equal(login.emptyValid, false);

    await evaluate(`setAuthMode('signup')`);
    await typeInto('#authEmail', 'user@example.com');
    await typeInto('#authPassword', 'short');
    await typeInto('#authPasswordConfirm', 'short');
    const signupShort = await evaluate(`
      (() => {
        const password = document.getElementById('authPassword');
        const confirm = document.getElementById('authPasswordConfirm');
        return {
          passwordMinLength: password.getAttribute('minlength'),
          confirmMinLength: confirm.getAttribute('minlength'),
          confirmDisabled: confirm.disabled,
          confirmRequired: confirm.required,
          gymDisabled: document.getElementById('authGymName').disabled,
          shortValid: document.getElementById('authForm').checkValidity()
        };
      })()
    `);
    await typeInto('#authPassword', 'longenough1');
    await typeInto('#authPasswordConfirm', '');
    const signupMissingConfirm = await evaluate(`document.getElementById('authForm').checkValidity()`);
    await typeInto('#authPasswordConfirm', 'longenough1');
    const signup = await evaluate(`
      (() => ({
        passwordMinLength: document.getElementById('authPassword').getAttribute('minlength'),
        confirmMinLength: document.getElementById('authPasswordConfirm').getAttribute('minlength'),
        confirmDisabled: document.getElementById('authPasswordConfirm').disabled,
        confirmRequired: document.getElementById('authPasswordConfirm').required,
        gymDisabled: document.getElementById('authGymName').disabled,
        completeValid: document.getElementById('authForm').checkValidity()
      }))()
    `);
    signup.shortValid = signupShort.shortValid;
    signup.missingConfirm = signupMissingConfirm;
    signup.passwordMinLength = signupShort.passwordMinLength;
    signup.confirmMinLength = signupShort.confirmMinLength;
    signup.confirmDisabled = signupShort.confirmDisabled;
    signup.confirmRequired = signupShort.confirmRequired;
    signup.gymDisabled = signupShort.gymDisabled;
    assert.equal(signup.passwordMinLength, '10');
    assert.equal(signup.confirmMinLength, '10');
    assert.equal(signup.confirmDisabled, false);
    assert.equal(signup.confirmRequired, true);
    assert.equal(signup.gymDisabled, false);
    assert.equal(signup.shortValid, false);
    assert.equal(signup.missingConfirm, false);
    assert.equal(signup.completeValid, true);

    await typeInto('#authPassword', 'short');
    await typeInto('#authPasswordConfirm', 'x');
    await evaluate(`
      (() => {
        document.getElementById('authGymName').value = 'Example';
        document.getElementById('authOwnerName').value = 'Owner';
        document.getElementById('authGymPhone').value = '010-0000-0000';
        setAuthMode('reset');
      })()
    `);
    await typeInto('#authEmail', 'user@example.com');
    const reset = await evaluate(`
      (() => {
        const email = document.getElementById('authEmail');
        const form = document.getElementById('authForm');
        const filledValid = form.checkValidity();
        email.value = '';
        const emptyEmailValid = form.checkValidity();
        email.value = 'user@example.com';
        return {
          emailRequired: email.required,
          emailDisabled: email.disabled,
          passwordDisabled: document.getElementById('authPassword').disabled,
          confirmDisabled: document.getElementById('authPasswordConfirm').disabled,
          gymDisabled: document.getElementById('authGymName').disabled,
          ownerDisabled: document.getElementById('authOwnerName').disabled,
          phoneDisabled: document.getElementById('authGymPhone').disabled,
          filledValid,
          emptyEmailValid
        };
      })()
    `);
    assert.equal(reset.emailRequired, true);
    assert.equal(reset.emailDisabled, false);
    assert.equal(reset.passwordDisabled, true);
    assert.equal(reset.confirmDisabled, true);
    assert.equal(reset.gymDisabled, true);
    assert.equal(reset.ownerDisabled, true);
    assert.equal(reset.phoneDisabled, true);
    assert.equal(reset.filledValid, true);
    assert.equal(reset.emptyEmailValid, false);

    await evaluate(`
      (() => {
        document.getElementById('authEmail').value = 'not-an-email';
        document.getElementById('authGymName').value = 'Example';
        setAuthMode('recovery');
      })()
    `);
    await typeInto('#authPassword', 'short');
    await typeInto('#authPasswordConfirm', 'short');
    const recoveryShort = await evaluate(`document.getElementById('authForm').checkValidity()`);
    await typeInto('#authPassword', 'longenough1');
    await typeInto('#authPasswordConfirm', 'longenough1');
    const recovery = await evaluate(`
      (() => {
        const email = document.getElementById('authEmail');
        const password = document.getElementById('authPassword');
        const confirm = document.getElementById('authPasswordConfirm');
        return {
          emailHidden: document.getElementById('authEmailField').hidden,
          emailDisabled: email.disabled,
          emailRequired: email.required,
          gymDisabled: document.getElementById('authGymName').disabled,
          passwordDisabled: password.disabled,
          confirmDisabled: confirm.disabled,
          passwordMinLength: password.getAttribute('minlength'),
          confirmMinLength: confirm.getAttribute('minlength'),
          completeValid: document.getElementById('authForm').checkValidity()
        };
      })()
    `);
    recovery.shortValid = recoveryShort;
    assert.equal(recovery.emailHidden, true);
    assert.equal(recovery.emailDisabled, true);
    assert.equal(recovery.emailRequired, false);
    assert.equal(recovery.gymDisabled, true);
    assert.equal(recovery.passwordDisabled, false);
    assert.equal(recovery.confirmDisabled, false);
    assert.equal(recovery.passwordMinLength, '10');
    assert.equal(recovery.confirmMinLength, '10');
    assert.equal(recovery.shortValid, false);
    assert.equal(recovery.completeValid, true);
  });
});
