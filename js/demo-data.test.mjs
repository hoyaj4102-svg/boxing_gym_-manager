import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync('js/demo-data.js', 'utf8');
const page = readFileSync('index.html', 'utf8');

function loadDemo() {
  const window = {};
  vm.runInNewContext(source, { window, URL, URLSearchParams, Promise, Date, JSON, Object, Array, String, Number, Error, Math }, {
    filename: 'js/demo-data.js'
  });
  return window.RememberDemo;
}

function fakeNetwork() {
  const calls = [];
  class Socket {
    constructor(url) {
      calls.push(`ws:${url}`);
    }
  }
  class Stream {
    constructor(url) {
      calls.push(`es:${url}`);
    }
  }
  class XHR {
    open(method, url) {
      this.url = url;
    }
    send() {
      calls.push(`xhr:${this.url}`);
    }
  }
  class Element {
    constructor(tag) {
      this.tagName = tag;
      this.attrs = {};
    }
    setAttribute(name, value) {
      this.attrs[name] = value;
    }
  }
  const navigator = {
    sendBeacon(url) {
      calls.push(`beacon:${url}`);
      return true;
    }
  };
  const target = {
    fetch(input) {
      calls.push(`fetch:${typeof input === 'string' ? input : input.url}`);
      return Promise.resolve({ ok: true });
    },
    XMLHttpRequest: XHR,
    WebSocket: Socket,
    EventSource: Stream,
    Element,
    navigator
  };
  return { target, calls };
}

const demo = loadDemo();

test('the seeded gym is fictional and stays in memory', () => {
  const today = '2026-06-15';
  const first = demo.createStore({ today });
  const gym = first.gym();
  const user = first.user();
  const members = first.fetchMembers();

  assert.equal(gym.id, 'demo-gym');
  assert.match(gym.name, /체험/);
  assert.equal(gym.phone, '010-0000-0000');
  assert.equal(user.email, 'owner@example.invalid');
  assert.equal(members.length, 10);
  assert.equal(new Set(members.map((member) => member.name)).size, 10);

  for (const member of members) {
    assert.match(member.phone, /^010-0000-00\d{2}$/);
    assert.match(member.address, /체험시 가짜구/);
    assert.match(member.memo, /화면 전용/);
    assert.match(member.feeStatus, /^display-(paid|unpaid)$/);
    assert.equal(member.attendance.length, 1);
    assert.match(member.id, /^demo-m-\d{2}$/);
    assert.equal(member.email, undefined);
  }

  const paid = members.filter((member) => member.feeStatus === 'display-paid');
  const unpaid = members.filter((member) => member.feeStatus === 'display-unpaid');
  assert.equal(paid.length + unpaid.length, 10);
  assert.ok(paid.length >= 4);
  assert.ok(unpaid.length >= 4);

  const urgent = members.filter((member) => {
    const days = dateDiff(member.expireDate, today);
    return days >= 0 && days <= 7;
  });
  const expired = members.filter((member) => dateDiff(member.expireDate, today) < 0);
  const absent = members.filter((member) => dateDiff(today, member.lastVisit) >= 14);
  const visitedToday = members.filter((member) => member.lastVisit === today);
  assert.ok(urgent.length >= 2);
  assert.ok(expired.length >= 2);
  assert.ok(absent.length >= 2);
  assert.ok(visitedToday.length >= 1);

  const created = first.createMember({
    name: '임시회원',
    phone: '010-0000-0099',
    address: '체험시 가짜구 데모로 99',
    startDate: today,
    expireDate: '2026-07-15',
    ptTotal: 4,
    ptRemaining: 4,
    memo: '화면에서만 수정'
  });
  assert.match(created.id, /^demo-m-\d{2}$/);
  assert.equal(first.fetchMembers().length, 11);

  const edited = first.updateMember({ ...created, name: '임시회원수정', ptRemaining: 2 });
  assert.equal(edited.name, '임시회원수정');
  assert.equal(edited.ptRemaining, 2);
  assert.equal(first.fetchMembers().find((member) => member.id === created.id).name, '임시회원수정');

  const checked = first.recordAttendance(created.id, today);
  assert.equal(checked.ptRemaining, 1);
  assert.equal(checked.lastVisit, today);
  assert.equal(checked.attendance[0].ptDeducted, true);
  assert.equal(checked.attendance[0].ptUsed, 1);

  first.deleteMember(created.id);
  assert.equal(first.fetchMembers().some((member) => member.id === created.id), false);

  const second = demo.createStore({ today });
  assert.equal(second.fetchMembers().length, 10);
  assert.equal(second.fetchMembers().some((member) => member.name === '임시회원수정'), false);
  first.clear();
  assert.equal(first.fetchMembers().length, 0);
  assert.equal(second.fetchMembers().length, 10);
});

test('English demo data is fictional and Korean stays in place for other languages', () => {
  const today = '2026-06-15';
  const english = demo.createStore({ today, language: 'en' });
  const gym = english.gym();
  const members = english.fetchMembers();

  assert.equal(gym.name, 'Iron Fist Boxing (Demo)');
  assert.equal(gym.owner_name, 'Demo Owner');
  assert.equal(gym.phone, '555-0100');
  assert.equal(english.profile().name, 'Demo Owner');
  assert.equal(members.length, 10);
  assert.equal(new Set(members.map((member) => member.name)).size, 10);
  assert.equal(members.some((member) => member.name === 'Alex Rivera'), true);
  assert.equal(members.some((member) => member.name === 'Jordan Kim'), true);

  for (const member of members) {
    assert.match(member.phone, /^555-01\d{2}$/);
    assert.match(member.address, /^\d+ Demo Ave, Sample City$/);
    assert.match(member.memo, /Membership fee: (Paid|Unpaid) \(Demo\) · Display only/);
    assert.equal(/[가-힣]/.test(member.name), false);
    assert.equal(/[가-힣]/.test(member.memo), false);
    assert.equal(/[가-힣]/.test(member.address), false);
  }

  english.reseed('ko');
  assert.match(english.gym().name, /체험/);
  assert.match(english.fetchMembers()[0].phone, /^010-0000-00\d{2}$/);

  const spanish = demo.createStore({ today, language: 'es' });
  assert.match(spanish.gym().name, /하늘빛 복싱/);
  assert.match(spanish.fetchMembers()[0].address, /체험시 가짜구/);

  const db = { client() { return null; } };
  const active = demo.activate({ db, today, language: 'en' });
  try {
    assert.equal(active.gym().name, 'Iron Fist Boxing (Demo)');
    const switched = demo.reseed('fr');
    assert.match(switched.gym().name, /체험/);
    assert.match(switched.fetchMembers()[0].phone, /^010-0000-00\d{2}$/);
    assert.match(switched.fetchMembers()[0].address, /체험시 가짜구/);
  } finally {
    demo.deactivate({ db });
  }
});

test('demo edits do not touch storage or the network', async () => {
  const { target, calls } = fakeNetwork();
  demo.installGuard(target);
  demo.clearBlocked();
  const tags = [];
  const auth = {
    stopAutoRefresh() {
      this.stopped = true;
    },
    startAutoRefresh() {
      this.started = true;
    }
  };
  const realClient = {
    auth,
    from() {
      throw new Error('supabase from() must not run in demo');
    }
  };
  let storageWrites = 0;
  const db = {
    client: () => realClient,
    isConfigured: () => false,
    isReady: () => false,
    getUser: () => null,
    fetchMembers() {
      throw new Error('real fetchMembers');
    },
    signIn() {
      throw new Error('real signIn');
    },
    updateLocale() {
      throw new Error('real updateLocale');
    }
  };
  const storage = {
    setItem() {
      storageWrites += 1;
    },
    getItem() {
      return null;
    }
  };

  demo.activate({
    db,
    target,
    today: '2026-06-15',
    sentry: {
      setTag(key, value) {
        tags.push([key, value]);
      }
    },
    storage
  });

  assert.equal(demo.isActive(), true);
  assert.equal(auth.stopped, true);
  assert.equal(db.isReady(), true);
  assert.equal(db.client(), null);
  assert.equal((await db.fetchMembers()).length, 10);
  await db.createMember({
    name: '추가회원',
    phone: '010-0000-0088',
    startDate: '2026-06-15',
    expireDate: '2026-07-15',
    ptTotal: 1,
    ptRemaining: 1
  });
  await db.updateMember({ id: 'demo-m-01', name: '김하늘', phone: '010-0000-0001', memo: '수정' });
  await db.recordAttendance('demo-m-01', '2026-06-15');
  await db.deleteMember('demo-m-02');
  await assert.rejects(() => db.signIn('owner@example.invalid', 'password'), (error) => {
    assert.equal(error.code, 'DEMO_NETWORK_BLOCKED');
    return true;
  });
  await assert.rejects(() => db.signUp({ email: 'owner@example.invalid' }), (error) => {
    assert.equal(error.code, 'DEMO_NETWORK_BLOCKED');
    return true;
  });
  await db.updateLocale('en');
  assert.equal(storageWrites, 0);
  assert.equal(calls.length, 0);
  assert.deepEqual([...demo.blockedLabels()], []);
  assert.deepEqual(tags, [['demo', 'true']]);

  await assert.rejects(() => target.fetch('https://project.supabase.co/rest/v1/members?select=*'));
  await assert.rejects(() => target.fetch('https://project.supabase.co/auth/v1/token'));
  await assert.rejects(() => target.fetch('https://project.supabase.co/functions/v1/create-checkout'));
  await assert.rejects(() => target.fetch('https://project.supabase.co/storage/v1/object/public/x'));
  await assert.rejects(() => target.fetch('https://api.tosspayments.com/v1/payments'));
  await assert.rejects(() => target.fetch('https://js.tosspayments.com/v2/standard'));
  await assert.rejects(() => target.fetch(new URL('https://pay.toss.im/checkout')));
  await assert.rejects(() => target.fetch('https://boxing-gym-manager.vercel.app/functions/v1/confirm-toss-payment'));
  assert.equal(calls.length, 0);

  const xhr = new target.XMLHttpRequest();
  xhr.open('POST', 'https://project.supabase.co/rest/v1/members');
  assert.throws(() => xhr.send(), (error) => error.code === 'DEMO_NETWORK_BLOCKED');
  assert.equal(target.navigator.sendBeacon('https://log.tosspayments.com/beacon'), false);
  assert.throws(() => new target.WebSocket('wss://project.supabase.co/realtime/v1/websocket'));
  assert.throws(() => new target.EventSource('https://project.supabase.co/realtime/v1/stream'));
  assert.equal(calls.length, 0);
  const scriptEl = new target.Element('SCRIPT');
  const imageEl = new target.Element('IMG');
  const frameEl = new target.Element('IFRAME');
  assert.throws(
    () => scriptEl.setAttribute('src', 'https://js.tosspayments.com/v2/standard'),
    (error) => error.code === 'DEMO_NETWORK_BLOCKED'
  );
  assert.throws(
    () => imageEl.setAttribute('src', 'https://project.supabase.co/storage/v1/object/public/a'),
    (error) => error.code === 'DEMO_NETWORK_BLOCKED'
  );
  assert.throws(
    () => frameEl.setAttribute('src', '/api/payments'),
    (error) => error.code === 'DEMO_NETWORK_BLOCKED'
  );
  assert.throws(
    () => frameEl.setAttribute('src', 'https://boxing-gym-manager.vercel.app/functions/v1/create-checkout'),
    (error) => error.code === 'DEMO_NETWORK_BLOCKED'
  );
  scriptEl.setAttribute('src', '/js/billing.js');
  assert.equal(scriptEl.attrs.src, '/js/billing.js');
  imageEl.setAttribute('alt', 'demo');
  assert.equal(imageEl.attrs.alt, 'demo');
  await assert.rejects(() => target.fetch('https://boxing-gym-manager.vercel.app/api/billing'));
  await assert.rejects(() => target.fetch('/functions/v1/confirm-toss-payment'));
  assert.equal(calls.length, 0);
  const labels = [...demo.blockedLabels()];
  assert.deepEqual(labels.sort(), [
    'api.tosspayments.com',
    'boxing-gym-manager.vercel.app',
    'boxing-gym-manager.vercel.app',
    'boxing-gym-manager.vercel.app',
    'demo.local',
    'demo.local',
    'js.tosspayments.com',
    'js.tosspayments.com',
    'log.tosspayments.com',
    'pay.toss.im',
    'project.supabase.co',
    'project.supabase.co',
    'project.supabase.co',
    'project.supabase.co',
    'project.supabase.co',
    'project.supabase.co',
    'project.supabase.co',
    'project.supabase.co'
  ]);

  const allowed = await target.fetch('/js/billing.js');
  assert.equal(allowed.ok, true);
  assert.deepEqual(calls, ['fetch:/js/billing.js']);

  demo.deactivate({ db, sentry: { setTag(key, value) { tags.push([key, value]); } } });
  assert.equal(demo.isActive(), false);
  assert.equal(db.isReady(), false);
  assert.equal(auth.started, true);
  assert.equal(db.client(), realClient);
  assert.deepEqual(tags[tags.length - 1], ['demo', 'false']);
  await target.fetch('https://project.supabase.co/rest/v1/members');
  assert.equal(calls.includes('fetch:https://project.supabase.co/rest/v1/members'), true);
});

test('a delayed session plus a demo click leaves login and signup working', async () => {
  if (demo.isActive()) demo.deactivate({});
  const gate = demo.createStartupGate();
  const calls = [];
  const auth = {
    stopAutoRefresh() {
      this.stopped = true;
    },
    startAutoRefresh() {
      this.started = true;
    }
  };
  const db = {
    client: () => ({ auth }),
    isReady: () => false,
    isConfigured: () => true,
    async signIn(email, password) {
      calls.push(['signIn', email, password]);
      return { ok: true };
    },
    async signUp(payload) {
      calls.push(['signUp', payload.email]);
      return { ok: true };
    }
  };
  let resolveSession;
  const sessionCheck = new Promise((resolve) => {
    resolveSession = resolve;
  });

  assert.equal(gate.canEnter(), false);
  assert.equal(gate.buttonHidden(), true);
  const clickedDuringWait = gate.canEnter();
  assert.equal(clickedDuringWait, false);
  if (clickedDuringWait) demo.activate({ db, today: '2026-06-15' });

  resolveSession({
    sessionUser: { id: 'session-user' },
    profileError: null,
    wantsDemo: true,
    recovery: false
  });
  const pending = await sessionCheck;
  const decision = gate.finish(pending);
  assert.equal(decision.offerDemo, false);
  assert.equal(decision.enterFromQuery, false);
  assert.equal(decision.forceDemoOff, true);

  demo.activate({ db, today: '2026-06-15' });
  assert.equal(demo.isActive(), true);
  await assert.rejects(() => db.signIn('owner@example.invalid', 'secret'), (error) => {
    assert.equal(error.code, 'DEMO_NETWORK_BLOCKED');
    return true;
  });
  await assert.rejects(() => db.signUp({ email: 'owner@example.invalid' }), (error) => {
    assert.equal(error.code, 'DEMO_NETWORK_BLOCKED');
    return true;
  });

  if (decision.forceDemoOff || decision.profileError) demo.deactivate({ db });
  const profileGate = demo.createStartupGate();
  const profileDecision = profileGate.finish({ profileError: new Error('profile missing'), wantsDemo: true });
  assert.equal(profileDecision.offerDemo, false);
  assert.equal(profileDecision.forceDemoOff, true);
  assert.equal(demo.isActive(), false);
  assert.equal(auth.started, true);

  await db.signIn('owner@example.invalid', 'secret');
  await db.signUp({ email: 'owner@example.invalid' });
  assert.deepEqual(calls, [
    ['signIn', 'owner@example.invalid', 'secret'],
    ['signUp', 'owner@example.invalid']
  ]);
});

test('demo query is explicit and the page wires the guard ahead of billing calls', () => {
  assert.equal(demo.wantsDemo('?demo=1'), true);
  assert.equal(demo.wantsDemo('?demo=true'), true);
  assert.equal(demo.wantsDemo('?demo=yes&lang=ko'), true);
  assert.equal(demo.wantsDemo('?demo=0'), false);
  assert.equal(demo.wantsDemo(''), false);
  assert.equal(demo.wantsDemo('?lang=ko'), false);

  assert.equal(source.includes('createClient'), false);
  assert.equal(source.includes('sessionStorage'), false);
  assert.equal(source.includes('localStorage'), false);
  assert.equal(source.includes('anonKey'), false);
  assert.equal(source.includes('service_role'), false);
  assert.equal(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(source), false);
  assert.equal(source.includes('@gmail.'), false);
  assert.equal(source.includes('example.invalid'), true);

  assert.match(page, /id="demoEntry" hidden/);
  assert.match(page, /id="demoEnterButton"[^>]*disabled/);
  assert.match(page, /placeholder="010-0000-0000"/);
  assert.match(page, /escapeJsId\(member\.id\)/);
  assert.equal(page.includes("onclick=\"checkIn('${member.id}')\""), false);
  assert.match(page, /function showAuthGate[\s\S]{0,180}forceDemoOff\(\)/);
  assert.match(page, /function forceDemoOff[\s\S]{0,500}clearToast\(\)/);
  assert.match(page, /\.app\.demo-open\s*\{[^}]*padding-top:/);
  assert.match(page, /id="demoEnterButton"/);
  assert.match(page, /data-i18n="demoTryButton"/);
  assert.match(page, /로그인 없이 체험하기/);
  assert.match(page, /id="demoBanner"/);
  assert.match(page, /체험 중 · 저장 안 됨/);
  assert.match(page, /id="demoSignupButton"/);
  assert.match(page, /가입하고 내 체육관 시작하기/);
  assert.match(page, /체험에서는 결제가 없어요/);
  assert.match(page, /<script src="\.\/js\/demo-data\.js"><\/script>/);

  assert.ok(before('fetchBillingSummary', 'isDemoMode()', 'async function refreshBillingSummary', 'function paymentHistoryTypeLabel'));
  assert.ok(before('fetchPaymentHistory', 'isDemoMode()', 'async function refreshPaymentHistory', 'function openCancelPanel'));
  assert.ok(before('return;', 'isDemoMode()', 'async function handleSubscribe', 'async function handleUpgrade'));
  const subscribeBody = page.slice(page.indexOf('async function handleSubscribe'), page.indexOf('async function handleUpgrade'));
  assert.equal(subscribeBody.includes('resumeSubscription'), false);
  assert.equal(subscribeBody.includes('startSubscribe'), false);
  assert.ok(before('SweatManagerBilling.cancelSubscription', 'isDemoMode()', 'async function handleCancelSubscription', 'async function handleSubscribe'));
  assert.ok(before('confirmTossFromUrl', 'isDemoMode()', 'async function handleBillingReturn', 'async function migrateLocalData'));
});

function dateDiff(later, earlier) {
  const day = 24 * 60 * 60 * 1000;
  const a = Date.parse(`${later}T00:00:00Z`);
  const b = Date.parse(`${earlier}T00:00:00Z`);
  return Math.round((a - b) / day);
}

function before(needle, guard, startMark, endMark) {
  const start = page.indexOf(startMark);
  const end = page.indexOf(endMark);
  assert.ok(start > 0 && end > start, startMark);
  const body = page.slice(start, end);
  const guardAt = body.indexOf(guard);
  const needleAt = body.indexOf(needle);
  assert.ok(guardAt >= 0, `${startMark} missing ${guard}`);
  assert.ok(needleAt > guardAt, `${needle} should follow the demo guard in ${startMark}`);
  return true;
}
