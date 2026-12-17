import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const demo = require('./event-demo.js');

const PREVIEW = 'boxing-gym-manager-git-cursor-de-2ee628-hoyaj4102-svgs-projects.vercel.app';

test('demo hosts are preview vercel.app names and fail closed otherwise', () => {
  assert.equal(demo.isPreviewDemoHostname(PREVIEW), true);
  assert.equal(demo.isPreviewDemoHostname('branch-name.vercel.app'), true);
  assert.equal(demo.isPreviewDemoHostname('boxing-gym-manager.vercel.app'), false);
  assert.equal(demo.isPreviewDemoHostname('remember-gym.vercel.app'), false);
  assert.equal(demo.isPreviewDemoHostname('remembergym.com'), false);
  assert.equal(demo.isPreviewDemoHostname('www.remembergym.com'), false);
  assert.equal(demo.isPreviewDemoHostname('vercel.app'), false);
  assert.equal(demo.isPreviewDemoHostname('notvercel.app'), false);
  assert.equal(demo.isPreviewDemoHostname('localhost'), false);
  assert.equal(demo.isPreviewDemoHostname(''), false);
  assert.equal(demo.isPreviewDemoHostname('boxing-gym-manager.vercel.app.evil.com'), false);
  assert.equal(demo.isPreviewDemoHost(PREVIEW, 'boxing-gym-manager.vercel.app'), false);
  assert.equal(demo.isPreviewDemoHost('', ''), false);
  assert.equal(demo.isPreviewDemoHost(PREVIEW, PREVIEW), true);
});

function bootCoach(hostname, search) {
  let fetches = 0;
  const elements = {};
  function make(tag) {
    return {
      tag,
      hidden: false,
      disabled: false,
      value: '',
      textContent: '',
      type: '',
      className: '',
      style: { width: '' },
      children: [],
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      addEventListener() {},
      setAttribute(name, value) { this[name] = value; },
    };
  }
  const sandbox = {
    document: {
      getElementById(id) {
        if (!elements[id]) {
          const el = make(id);
          if (id === 'eventsApp' || id === 'eventsGate' || id === 'eventsDemoBanner' || id === 'registrationPanel' || id === 'eventsAppHeader' || id === 'eventsDemoSummary' || id === 'eventsDemoActions') {
            el.hidden = true;
          }
          elements[id] = el;
        }
        return elements[id];
      },
      createElement: make,
      head: {
        appendChild() {
          throw new Error('demo loaded an extra script');
        },
      },
    },
    location: { hostname, search },
    fetch() {
      fetches += 1;
      throw new Error('demo called fetch');
    },
    console,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(`${readFileSync('js/event-demo.js', 'utf8')}\n${readFileSync('events/events.js', 'utf8')}`, sandbox);
  return { elements, fetches };
}

test('the coach preview fills a fake form and does not call the network', () => {
  const preview = bootCoach(PREVIEW, '?demo=1');
  assert.equal(preview.fetches, 0);
  assert.equal(preview.elements.eventsDemoBanner.hidden, false);
  assert.equal(preview.elements.eventsAppHeader.hidden, false);
  assert.equal(preview.elements.eventTitle.value, '예시 행사');
  assert.equal(preview.elements.eventAccount.value, '예시은행 000-0000-0000 (예시)');
  assert.equal(preview.elements.eventSave.disabled, true);
  assert.equal(preview.elements.eventReset.disabled, true);
  assert.equal(preview.elements.eventCapacity.value, '30');
  assert.equal(preview.elements.eventsDemoSummary.hidden, false);
  assert.equal(preview.elements.eventsDemoActions.hidden, false);
  assert.equal(preview.elements.eventsDemoCapacity.textContent, '정원 30명 중 12명 신청');
  assert.equal(preview.elements.eventsDemoCapacityBar.style.width, '40%');
  assert.equal(preview.elements.eventListPanel.hidden, true);
  assert.equal(typeof preview.elements.eventsDemoShare.addEventListener, 'function');
  assert.equal(preview.elements.registrationPanel.hidden, true);
  assert.equal(preview.elements.registrationRows, undefined);
  assert.equal(preview.elements.eventList, undefined);

  const production = bootCoach('boxing-gym-manager.vercel.app', '?demo=1');
  assert.equal(production.fetches, 0);
  assert.equal(production.elements.eventsDisabled.hidden, false);
  assert.equal(production.elements.eventsApp.hidden, true);
  assert.equal(production.elements.eventsAppHeader, undefined);
  assert.equal(production.elements.eventSave, undefined);
});

test('the dashboard event card is visible only in the preview demo', () => {
  const page = readFileSync('index.html', 'utf8');
  assert.match(page, /id="eventsDashboardCard"[^>]*hidden/);
  assert.match(page, /행사 안내·신청/);
  const handler = page.slice(page.indexOf('function selectDashboardList'), page.indexOf('function showDeferredPanel'));
  assert.match(handler, /key === 'events'/);
  assert.match(handler, /RememberEventDemo\.allows\(location\.hostname, location\.search\)/);
  assert.match(handler, /location\.assign\('\/events\/\?demo=1'\)/);
  assert.equal(handler.includes('fetch('), false);

  function boot(hostname, search) {
    const card = { id: 'eventsDashboardCard', hidden: true };
    const link = { id: 'eventsMenuLink', hidden: true };
    const sandbox = {
      document: {
        readyState: 'complete',
        getElementById(id) {
          if (id === 'eventsDashboardCard') return card;
          if (id === 'eventsMenuLink') return link;
          return null;
        },
        addEventListener() {},
      },
      location: { hostname, search },
      console,
    };
    sandbox.window = sandbox;
    vm.runInNewContext(`${readFileSync('js/event-demo.js', 'utf8')}\n${readFileSync('js/events-config.js', 'utf8')}`, sandbox);
    return { card, link };
  }

  const preview = boot(PREVIEW, '?demo=1');
  assert.equal(preview.card.hidden, false);
  assert.equal(preview.link.hidden, true);
  assert.equal(boot(PREVIEW, '').card.hidden, true);
  assert.equal(boot('boxing-gym-manager.vercel.app', '?demo=1').card.hidden, true);
  assert.equal(boot('remember-gym.vercel.app', '?demo=1').card.hidden, true);
  assert.equal(boot('remembergym.com', '?demo=1').card.hidden, true);
  assert.equal(boot('www.remembergym.com', '?demo=1').card.hidden, true);
  assert.equal(boot('localhost', '?demo=1').card.hidden, true);
});

test('the event demo page links back to the app demo and the public preview', () => {
  const html = readFileSync('events/index.html', 'utf8');
  assert.match(html, /id="eventsDemoBack"[^>]*href="\/\?demo=1"/);
  assert.match(html, /‹ 대시보드/);
  assert.match(html, /class="back-link"/);
  assert.match(html, /id="eventsDemoPreview"[^>]*href="\/e\/demo\?demo=1"/);
  assert.match(html, /회원 화면 미리보기/);
  assert.match(html, /id="eventsDemoShare"/);
  assert.match(html, /카톡 등으로 공유/);
  assert.match(html, /class="page-title"/);
  assert.match(html, /행사 안내/);
});

test('capacity wording counts signups and says the event is full at the cap', () => {
  assert.equal(demo.capacityStatus(12, 30).percent, 40);
  assert.equal(demo.capacityStatus(30, 30).full, true);
  assert.equal(demo.capacityLine(12, 30), '정원 30명 중 12명 신청');
  assert.equal(demo.capacityLine(0, 30), '정원 30명 중 0명 신청');
  assert.equal(demo.capacityLine(30, 30), '정원 마감');
  assert.equal(demo.capacityLine(31, 30), '정원 마감');
});

test('the share helper uses the preview notice link and copies when share is unavailable', async () => {
  const origin = `https://${PREVIEW}`;
  assert.equal(demo.memberDemoLink(origin, PREVIEW), `${origin}/e/demo?demo=1`);
  assert.equal(demo.memberDemoLink('https://boxing-gym-manager.vercel.app', 'boxing-gym-manager.vercel.app'), '');
  assert.equal(demo.memberDemoLink('https://remember-gym.vercel.app', PREVIEW), '');
  assert.equal(demo.memberDemoLink('https://remembergym.com', 'remembergym.com'), '');
  let shared = null;
  assert.equal(await demo.shareMemberLink({
    origin,
    hostname: PREVIEW,
    title: '예시 행사',
    share(payload) { shared = payload; },
  }), 'shared');
  assert.equal(shared.url, `${origin}/e/demo?demo=1`);
  assert.equal(shared.title, '예시 행사');
  let copied = '';
  assert.equal(await demo.shareMemberLink({
    origin,
    hostname: PREVIEW,
    clipboard: { writeText(value) { copied = value; } },
  }), 'copied');
  assert.equal(copied, `${origin}/e/demo?demo=1`);
  assert.equal(await demo.shareMemberLink({
    origin: 'https://boxing-gym-manager.vercel.app',
    hostname: 'boxing-gym-manager.vercel.app',
    share() { throw new Error('must not share a production link'); },
  }), 'refused');
});

test('demo is requested only by the exact demo=1 flag on a preview host', () => {
  assert.equal(demo.allows(PREVIEW, '?demo=1'), true);
  assert.equal(demo.allows(PREVIEW, '?demo=1&done=1'), true);
  assert.equal(demo.allows(PREVIEW, '?done=1'), false);
  assert.equal(demo.allows(PREVIEW, '?demo=true'), false);
  assert.equal(demo.allows('boxing-gym-manager.vercel.app', '?demo=1'), false);
  assert.equal(demo.allows('remembergym.com', '?demo=1'), false);
  assert.equal(demo.queryFlag('?demo=1&done=1', 'done'), '1');
});

// DEC-214: public capacity auto-refresh
function fakeClock() {
  let nextId = 1;
  const timers = new Map();
  return {
    setTimeout(fn, ms) {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    pending() {
      return [...timers.values()];
    },
    fire() {
      const entries = [...timers.entries()];
      timers.clear();
      entries.forEach(([, timer]) => timer.fn());
    },
  };
}

function fakeDoc(hidden) {
  const listeners = new Set();
  return {
    hidden,
    addEventListener(name, fn) { if (name === 'visibilitychange') listeners.add(fn); },
    removeEventListener(name, fn) { listeners.delete(fn); },
    setHidden(value) {
      this.hidden = value;
      listeners.forEach((fn) => fn());
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('capacity parts keep the count wording and expose remaining seats', () => {
  assert.deepEqual(
    { ...demo.capacityParts(12, 30) },
    { text: '정원 30명 중 12명 신청', percent: 40, full: false, signed: 12, cap: 30, remaining: 18, split: true },
  );
  assert.equal(demo.capacityParts(30, 30).split, false);
  assert.equal(demo.capacityParts(30, 30).remaining, 0);
  assert.equal(demo.capacityParts(1, 0).text, '');
});

test('the public count request reuses the anon get_public_event read without caching', () => {
  const request = demo.publicEventRequest({ supabaseUrl: 'https://example.supabase.co/', anonKey: 'anon-key', slug: 'abc' });
  assert.equal(request.url, 'https://example.supabase.co/rest/v1/rpc/get_public_event');
  assert.equal(request.init.method, 'POST');
  assert.equal(request.init.cache, 'no-store');
  assert.equal(request.init.body, JSON.stringify({ p_slug: 'abc' }));
  assert.equal(request.init.headers.apikey, 'anon-key');
  assert.equal(demo.publicEventRequest({ anonKey: 'anon-key', slug: 'abc' }), null);
});

test('the count poller refreshes every 30 seconds', async () => {
  const clock = fakeClock();
  let calls = 0;
  const applied = [];
  const poller = demo.createCountPoller({
    doc: fakeDoc(false),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    fetchEvent: async () => { calls += 1; return { registration_count: calls, max_participants: 30 }; },
    apply: (event) => applied.push(event.registration_count),
  });
  poller.start();
  assert.equal(calls, 0);
  assert.equal(clock.pending().length, 1);
  assert.equal(clock.pending()[0].ms, 30000);
  clock.fire();
  await flush();
  assert.equal(calls, 1);
  assert.deepEqual(applied, [1]);
  assert.equal(clock.pending()[0].ms, 30000);
  clock.fire();
  await flush();
  assert.equal(calls, 2);
  poller.stop();
  assert.equal(clock.pending().length, 0);
});

test('the count poller pauses while hidden and refreshes once when visible again', async () => {
  const clock = fakeClock();
  const doc = fakeDoc(false);
  let calls = 0;
  const poller = demo.createCountPoller({
    doc,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    fetchEvent: async () => { calls += 1; return { registration_count: 1 }; },
  });
  poller.start();
  doc.setHidden(true);
  assert.equal(clock.pending().length, 0);
  clock.fire();
  await flush();
  assert.equal(calls, 0);
  doc.setHidden(false);
  await flush();
  assert.equal(calls, 1);
  assert.equal(clock.pending().length, 1);
});

test('the count poller never overlaps requests and re-reads after a forced refresh', async () => {
  const clock = fakeClock();
  let calls = 0;
  const resolvers = [];
  const poller = demo.createCountPoller({
    doc: fakeDoc(false),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    fetchEvent: () => {
      calls += 1;
      return new Promise((resolve) => resolvers.push(resolve));
    },
  });
  poller.start();
  const first = poller.refreshNow();
  assert.equal(calls, 1);
  await poller.refreshNow();
  assert.equal(calls, 1);
  assert.equal(poller.isBusy(), true);
  resolvers.shift()({ registration_count: 1 });
  await first;
  await flush();
  await flush();
  assert.equal(calls, 2);
  resolvers.shift()({ registration_count: 2 });
  await flush();
  await flush();
  assert.equal(poller.isBusy(), false);
  assert.equal(clock.pending().length, 1);
});

test('a failed count read keeps the last value and schedules the next refresh', async () => {
  const clock = fakeClock();
  let applied = 0;
  const poller = demo.createCountPoller({
    doc: fakeDoc(false),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    fetchEvent: async () => { throw new Error('offline'); },
    apply: () => { applied += 1; },
  });
  poller.start();
  clock.fire();
  await flush();
  assert.equal(applied, 0);
  assert.equal(clock.pending().length, 1);
});
