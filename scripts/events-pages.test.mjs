import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function loadWorkerPolicy() {
  const self = {
    location: { origin: 'https://boxing-gym-manager.vercel.app' },
    addEventListener() {},
    skipWaiting() {},
    clients: {
      claim() { return Promise.resolve(); },
      matchAll() { return Promise.resolve([]); },
    },
  };
  const context = vm.createContext({
    self,
    caches: {},
    fetch() { throw new Error('fetch must not run while loading sw.js'); },
    URL,
    setTimeout,
    clearTimeout,
    Promise,
    Map,
    Set,
    console,
  });
  vm.runInContext(readFileSync('sw.js', 'utf8'), context, { filename: 'sw.js' });
  return self.__rememberSw;
}

test('the events switch defaults off and the menu link stays hidden', () => {
  const config = readFileSync('js/events-config.js', 'utf8');
  const page = readFileSync('index.html', 'utf8');
  assert.match(config, /eventsEnabled:\s*false/);
  assert.match(page, /<script src="\.\/js\/events-config\.js"><\/script>/);
  assert.match(page, /id="eventsMenuLink"[^>]*hidden/);
  assert.match(config, /link\.hidden = config\.eventsEnabled !== true/);
  const eventsJs = readFileSync('events/events.js', 'utf8');
  assert.ok(eventsJs.indexOf('eventsEnabled !== true') < eventsJs.indexOf('createClient'));
});

test('public event routes bypass the service worker and owner pages stay out of the app shell', () => {
  const policy = loadWorkerPolicy();
  const origin = 'https://boxing-gym-manager.vercel.app';
  assert.equal(policy.fetchStrategy(new Request(`${origin}/e/abc123`)), 'bypass');
  assert.equal(policy.fetchStrategy(new Request(`${origin}/api/e?slug=abc123`)), 'bypass');
  assert.equal(policy.APP_SHELL.includes('/events/index.html'), false);
  assert.equal(policy.APP_SHELL.includes('/e'), false);
  assert.equal(policy.APP_SHELL.includes('/js/events-config.js'), true);
});

test('vercel rewrites the public slug and the owner page', () => {
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const event = vercel.rewrites.find((rule) => rule.source === '/e/:slug');
  assert.equal(event.destination, '/api/e?slug=:slug');
  assert.equal(vercel.rewrites.find((rule) => rule.source === '/events').destination, '/events/index.html');
  assert.equal(vercel.rewrites.find((rule) => rule.source === '/events/').destination, '/events/index.html');
});

test('the edge function checks the switch before a database call and does not log with console', () => {
  const handler = readFileSync('supabase/functions/event-register/handler.ts', 'utf8');
  const config = readFileSync('supabase/config.toml', 'utf8');
  assert.match(config, /\[functions\.event-register\]\s+verify_jwt = false/);
  assert.equal(handler.includes('console.'), false);
  assert.ok(handler.indexOf("getEnv(\"EVENTS_ENABLED\")") < handler.indexOf('deps.rpc'));
  const api = readFileSync('api/e.js', 'utf8');
  const gate = api.indexOf("if (env.EVENTS_ENABLED !== 'true')");
  const call = api.indexOf('await fetchPublicEvent');
  assert.ok(gate !== -1 && call !== -1 && gate < call);
});

test('the default open graph image is a 1200 by 630 png', () => {
  const image = readFileSync('events/og-default.png');
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16), 1200);
  assert.equal(image.readUInt32BE(20), 630);
});

test('the owner page carries the required registration copy', () => {
  const html = readFileSync('events/index.html', 'utf8');
  assert.match(html, /href="\/login"/);
  assert.match(html, /src="\/js\/config\.js"/);
  assert.match(html, /기능이 닫혀 있습니다/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
});
