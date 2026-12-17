// DEC-219: 시합 감량 케어 trial page at /cut/ (switch OFF by default).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { computeStamp } from '../cut-src/scripts/stamp.mjs';

const ORIGIN = 'https://boxing-gym-manager.vercel.app';

function loadWorkerPolicy() {
  const self = {
    location: { origin: ORIGIN },
    addEventListener() {},
    skipWaiting() {},
    clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve([]) },
  };
  const context = vm.createContext({ self, caches: {}, fetch() { throw new Error('no fetch'); }, URL, setTimeout, clearTimeout, Promise, Map, Set, console });
  vm.runInContext(readFileSync('sw.js', 'utf8'), context, { filename: 'sw.js' });
  return self.__rememberSw;
}

// Runs js/event-demo.js + js/cut-config.js the way /cut/index.html does.
function loadCutConfig(hostname, search, storage) {
  const store = storage || new Map();
  const window = {
    location: { hostname, search },
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
    },
  };
  window.window = window;
  const context = vm.createContext({ window, globalThis: window, URL });
  vm.runInContext(readFileSync('js/event-demo.js', 'utf8'), context, { filename: 'event-demo.js' });
  vm.runInContext(readFileSync('js/cut-config.js', 'utf8'), context, { filename: 'cut-config.js' });
  return window.REMEMBER_CUT;
}

test('the cut switch defaults off', () => {
  const source = readFileSync('js/cut-config.js', 'utf8');
  assert.match(source, /cutEnabled:\s*false/);
  assert.doesNotMatch(source, /cutEnabled:\s*true/);
  const config = loadCutConfig('boxing-gym-manager.vercel.app', '');
  assert.equal(config.cutEnabled, false);
  assert.equal(config.isOpen(), false);
});

test('?demo=1 opens only on a *.vercel.app preview host, never on production hosts', () => {
  for (const host of ['boxing-gym-manager.vercel.app', 'remember-gym.vercel.app', 'remembergym.com', 'www.remembergym.com', 'localhost', 'vercel.app', 'example.com']) {
    assert.equal(loadCutConfig(host, '?demo=1').isOpen(), false, host);
  }
  assert.equal(loadCutConfig('boxing-gym-manager-git-x-team.vercel.app', '').isOpen(), false);
  assert.equal(loadCutConfig('boxing-gym-manager-git-x-team.vercel.app', '?demo=0').isOpen(), false);
  assert.equal(loadCutConfig('boxing-gym-manager-git-x-team.vercel.app', '?demo=1').isOpen(), true);
});

test('the demo session flag is ignored on production hosts', () => {
  const store = new Map([['rm:fight-cut:demo', '1']]);
  assert.equal(loadCutConfig('boxing-gym-manager.vercel.app', '', store).isOpen(), false);
  assert.equal(loadCutConfig('preview-abc.vercel.app', '', store).isOpen(), true);
});

test('sw.js bypasses /cut and keeps it out of the app shell', () => {
  const policy = loadWorkerPolicy();
  for (const path of ['/cut', '/cut/', '/cut/progress', '/cut/index.html', '/cut/assets/index.js', '/CUT/age']) {
    const request = new Request(ORIGIN + path);
    assert.equal(policy.fetchStrategy(request), 'bypass', path);
  }
  assert.notEqual(policy.fetchStrategy(new Request(ORIGIN + '/cutting.png')), 'bypass');
  assert.equal(policy.APP_SHELL.some((p) => p === '/cut' || p.startsWith('/cut/') || p === '/js/cut-config.js'), false);
});

test('vercel rewrites /cut to the static page with noindex and no-cache', () => {
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  assert.equal(vercel.installCommand, '', 'Vercel must still run no npm install');
  assert.equal(vercel.rewrites.find((r) => r.source === '/cut').destination, '/cut/index.html');
  assert.equal(vercel.rewrites.find((r) => r.source === '/cut/:path*').destination, '/cut/index.html');
  for (const source of ['/cut', '/cut/((?!assets/).*)']) {
    const rule = vercel.headers.find((h) => h.source === source);
    assert.ok(rule, source);
    assert.ok(rule.headers.some((h) => h.key === 'X-Robots-Tag' && /noindex/.test(h.value)));
    assert.ok(rule.headers.some((h) => h.key === 'Cache-Control' && /no-cache/.test(h.value)));
  }
});

test('the built /cut page is closed by default and loads the switch before the app', () => {
  const html = readFileSync('cut/index.html', 'utf8');
  assert.match(html, /<meta name="robots" content="noindex, nofollow"/);
  assert.match(html, /<section id="cutDisabled"[^>]*>\s*<h1>기능이 닫혀 있습니다<\/h1>/);
  assert.doesNotMatch(html, /id="cutDisabled"[^>]*hidden/);
  assert.match(html, /<div id="root" hidden><\/div>/);
  const demo = html.indexOf('/js/event-demo.js');
  const config = html.indexOf('/js/cut-config.js');
  const app = html.search(/<script type="module"[^>]*src="\/cut\/assets\//);
  assert.ok(demo !== -1 && config > demo && app > config, 'switch scripts load before the app bundle');
  assert.doesNotMatch(html, /rel="manifest"/);
  assert.doesNotMatch(html, /sentry|_vercel\/insights/i);
});

test('the /cut bundle registers no worker, uses the renamed key, and has no AI label', () => {
  const files = readdirSync('cut/assets').filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 0);
  const js = files.map((f) => readFileSync('cut/assets/' + f, 'utf8')).join('\n');
  assert.doesNotMatch(js, /serviceWorker/);
  assert.doesNotMatch(js, /sentry|_vercel\/insights/i);
  assert.doesNotMatch(js, /1w5k:v1/);
  assert.match(js, /rm:fight-cut:v1/);
  assert.doesNotMatch(js, /AI 식사 기록/);
  assert.match(js, /REMEMBER_CUT/);
  assert.deepEqual(readdirSync('cut').sort(), ['assets', 'icon.svg', 'index.html']);
});

test('the app source mounts only when the switch allows it, and blocks under 18', () => {
  const main = readFileSync('cut-src/src/main.tsx', 'utf8');
  assert.ok(main.indexOf('if (cutOpen())') !== -1 && main.indexOf('if (cutOpen())') < main.indexOf('createRoot'));
  assert.doesNotMatch(main, /serviceWorker/);
  assert.match(main, /basename="\/cut"/);
  const store = readFileSync('cut-src/src/store.tsx', 'utf8');
  assert.match(store, /MIN_AGE = 18/);
  const onboarding = readFileSync('cut-src/src/pages/Onboarding.tsx', 'utf8');
  assert.doesNotMatch(onboarding, /\|\| 25/, 'no default age');
  const app = readFileSync('cut-src/src/App.tsx', 'utf8');
  for (const route of ['welcome', 'onboarding', 'calculator', 'refuel']) {
    assert.match(app, new RegExp('path="/' + route + '" element={<RequireAdult>'), route);
  }
  const calc = readFileSync('cut-src/src/lib/calc.ts', 'utf8');
  assert.match(calc, /waterLoadingAllowed\(p\) \? p : \{ \.\.\.p, waterLoading: false \}/);
  const ui = readFileSync('cut-src/src/components/ui.tsx', 'utf8');
  assert.match(ui, /만 18세 미만은 이 기능을 쓸 수 없어요/);
  assert.equal(readFileSync('cut-src/vite.config.ts', 'utf8').includes("base: '/cut/'"), true);
});

test('the committed cut/ build matches cut-src/ (rebuild with npm run build in cut-src)', () => {
  const stamp = JSON.parse(readFileSync('cut-src/build-stamp.json', 'utf8'));
  const now = computeStamp('cut-src', 'cut');
  assert.equal(now.source, stamp.source, 'cut-src changed without a rebuild');
  assert.equal(now.output, stamp.output, 'cut/ differs from the last build');
});
