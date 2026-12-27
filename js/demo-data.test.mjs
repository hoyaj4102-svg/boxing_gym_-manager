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
  assert.match(page, /language:\s*currentLanguage/);
  assert.match(page, /RememberDemo\.relocalize\(currentLanguage\)/);
  assert.match(page, /function syncDemoSampleLanguage/);

  assert.ok(before('fetchBillingSummary', 'isDemoMode()', 'async function refreshBillingSummary', 'function paymentHistoryTypeLabel'));
  assert.ok(before('fetchPaymentHistory', 'isDemoMode()', 'async function refreshPaymentHistory', 'function openCancelPanel'));
  assert.ok(before('return;', 'isDemoMode()', 'async function handleSubscribe', 'async function handleUpgrade'));
  const subscribeBody = page.slice(page.indexOf('async function handleSubscribe'), page.indexOf('async function handleUpgrade'));
  assert.equal(subscribeBody.includes('resumeSubscription'), false);
  assert.equal(subscribeBody.includes('startSubscribe'), false);
  assert.ok(before('SweatManagerBilling.cancelSubscription', 'isDemoMode()', 'async function handleCancelSubscription', 'async function handleSubscribe'));
  assert.ok(before('confirmTossFromUrl', 'isDemoMode()', 'async function handleBillingReturn', 'async function migrateLocalData'));
});

const HANGUL = /[가-힣]/;
const KO_GYM = '하늘빛 복싱 (체험용)';
const KO_COACH = '체험 관장';
const KO_FEE_PAID = '회비 표시: 납부(체험) · 화면 전용';
const KO_FEE_UNPAID = '회비 표시: 미납(체험) · 화면 전용';
const KO_MEMBERS = ['김하늘', '이바다', '박구름', '최별빛', '정노을', '한소리', '윤다온', '서하람', '조은결', '문가온'];
const EN_GYM = 'Skyline Boxing (Demo)';
const EN_COACH = 'Demo Coach';
const EN_FEE_PAID = 'Fee shown as paid (demo) · display only';
const EN_FEE_UNPAID = 'Fee shown as unpaid (demo) · display only';
const EN_MEMBERS = [
  'Avery Quinn',
  'Blake Rivera',
  'Casey Morgan',
  'Drew Hale',
  'Emery Walsh',
  'Finley Brooks',
  'Gray Sutton',
  'Harper Lane',
  'Indigo Shaw',
  'Jordan Ellis'
];

function collectStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => collectStrings(item, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((item) => collectStrings(item, out));
  return out;
}

function datasetSnapshot(store) {
  return {
    gym: store.gym(),
    profile: store.profile(),
    members: store.fetchMembers()
  };
}

test('Korean demo sample data stays intact', () => {
  const store = demo.createStore({ today: '2026-06-15', language: 'ko' });
  const gym = store.gym();
  const profile = store.profile();
  const members = store.fetchMembers();

  assert.equal(gym.name, KO_GYM);
  assert.equal(gym.owner_name, KO_COACH);
  assert.equal(gym.phone, '010-0000-0000');
  assert.equal(profile.name, KO_COACH);
  assert.deepEqual([...members.map((member) => member.name)].sort(), [...KO_MEMBERS].sort());
  assert.equal(members.length, 10);

  for (const member of members) {
    assert.match(member.phone, /^010-0000-00\d{2}$/);
    assert.match(member.address, /^체험시 가짜구 데모로 \d+$/);
    assert.equal(
      member.memo,
      member.feeStatus === 'display-paid' ? KO_FEE_PAID : KO_FEE_UNPAID
    );
  }
});

test('English demo sample data has no Hangul', () => {
  assert.equal(demo.normalizeDemoLanguage('en'), 'en');
  assert.equal(demo.normalizeDemoLanguage('ko'), 'ko');
  assert.equal(demo.normalizeDemoLanguage('es'), 'en');
  assert.equal(demo.normalizeDemoLanguage(''), 'ko');

  const store = demo.createStore({ today: '2026-06-15', language: 'en' });
  const snapshot = datasetSnapshot(store);
  const gym = snapshot.gym;
  const members = snapshot.members;

  assert.equal(gym.name, EN_GYM);
  assert.equal(gym.owner_name, EN_COACH);
  assert.equal(gym.phone, '555-0100');
  assert.equal(snapshot.profile.name, EN_COACH);
  assert.equal(members.length, 10);
  assert.deepEqual([...members.map((member) => member.name)].sort(), [...EN_MEMBERS].sort());

  for (const member of members) {
    assert.match(member.id, /^demo-m-\d{2}$/);
    assert.match(member.phone, /^555-01(0[1-9]|10)$/);
    assert.match(member.address, /^\d+ Demo Street, Sample City$/);
    assert.equal(
      member.memo,
      member.feeStatus === 'display-paid' ? EN_FEE_PAID : EN_FEE_UNPAID
    );
  }

  const phones = [...members.map((member) => member.phone)].sort();
  assert.deepEqual(phones, [
    '555-0101',
    '555-0102',
    '555-0103',
    '555-0104',
    '555-0105',
    '555-0106',
    '555-0107',
    '555-0108',
    '555-0109',
    '555-0110'
  ]);

  for (const text of collectStrings(snapshot)) {
    assert.doesNotMatch(text, HANGUL, text);
  }
});

test('demo language switch keeps unedited sample data aligned and preserves edits', () => {
  const store = demo.createStore({ today: '2026-06-15', language: 'ko' });
  store.updateMember({
    id: 'demo-m-01',
    name: 'Edited Demo Member',
    phone: '010-0000-0001',
    memo: KO_FEE_PAID
  });
  store.createMember({
    name: 'Walk-in Guest',
    phone: '555-0199',
    address: '200 Demo Street, Sample City',
    startDate: '2026-06-15',
    expireDate: '2026-07-15',
    ptTotal: 2,
    ptRemaining: 2,
    memo: 'Added during demo'
  });

  store.relocalize('en');
  assert.equal(store.language(), 'en');
  assert.equal(store.gym().name, EN_GYM);
  assert.equal(store.profile().name, EN_COACH);

  const afterEnglish = store.fetchMembers();
  const edited = afterEnglish.find((member) => member.id === 'demo-m-01');
  const untouched = afterEnglish.find((member) => member.id === 'demo-m-02');
  const added = afterEnglish.find((member) => member.name === 'Walk-in Guest');

  assert.equal(edited.name, 'Edited Demo Member');
  assert.equal(edited.phone, '555-0101');
  assert.equal(edited.memo, EN_FEE_PAID);
  assert.equal(untouched.name, 'Blake Rivera');
  assert.equal(untouched.phone, '555-0102');
  assert.equal(added.phone, '555-0199');
  assert.equal(added.memo, 'Added during demo');

  for (const text of collectStrings({
    gym: store.gym(),
    profile: store.profile(),
    members: afterEnglish.filter((member) => member.id.startsWith('demo-m-') && member.name !== 'Edited Demo Member')
  })) {
    assert.doesNotMatch(text, HANGUL, text);
  }

  store.relocalize('ko');
  assert.equal(store.gym().name, KO_GYM);
  assert.equal(store.profile().name, KO_COACH);
  const afterKorean = store.fetchMembers();
  assert.equal(afterKorean.find((member) => member.id === 'demo-m-01').name, 'Edited Demo Member');
  assert.equal(afterKorean.find((member) => member.id === 'demo-m-01').phone, '010-0000-0001');
  assert.equal(afterKorean.find((member) => member.id === 'demo-m-02').name, '이바다');
  assert.equal(afterKorean.find((member) => member.name === 'Walk-in Guest').memo, 'Added during demo');
});

test('activating demo in English seeds English sample data', () => {
  if (demo.isActive()) demo.deactivate({});
  const db = {
    client: () => null,
    isConfigured: () => true,
    isReady: () => false
  };
  const store = demo.activate({ db, today: '2026-06-15', language: 'en' });
  assert.equal(store.gym().name, EN_GYM);
  assert.equal(store.profile().name, EN_COACH);
  assert.equal(store.fetchMembers().length, 10);
  for (const text of collectStrings(datasetSnapshot(store))) {
    assert.doesNotMatch(text, HANGUL, text);
  }
  const switched = demo.relocalize('ko');
  assert.equal(store.gym().name, KO_GYM);
  assert.equal(switched.find((member) => member.id === 'demo-m-01').name, '김하늘');
  demo.deactivate({ db });
  assert.equal(demo.relocalize('en'), null);
});

test('the English share to demo path does not keep leftover Korean demo copy', () => {
  const share = readFileSync('share/index.html', 'utf8');
  assert.doesNotMatch(share, HANGUL);
  assert.match(share, /href="\/\?lang=en&amp;utm_source=x"/);

  const dictionariesStart = page.indexOf('    const TRANSLATIONS = ');
  const dictionariesEnd = page.indexOf('    let currentLanguage');
  const context = {};
  vm.runInNewContext(`${page.slice(dictionariesStart, dictionariesEnd)}\nthis.TRANSLATIONS = TRANSLATIONS;`, vm.createContext(context));
  const english = context.TRANSLATIONS.en;
  for (const key of [
    'demoTryButton',
    'demoBanner',
    'demoSignupButton',
    'demoBillingDisabled',
    'demoPlanLabel',
    'demoDataLocked',
    'eventsMenuLink',
    'eventsCardLabel',
    'eventsCardHint',
    'gymFallbackName'
  ]) {
    assert.equal(typeof english[key], 'string', key);
    assert.doesNotMatch(english[key], HANGUL, key);
  }

  assert.match(page, /id="eventsMenuLink"[^>]*data-i18n="eventsMenuLink"/);
  assert.match(page, /data-i18n="eventsCardLabel"/);
  assert.match(page, /data-i18n="eventsCardHint"/);
  assert.match(page, /async function enterDemoMode\(\)[\s\S]*language:\s*currentLanguage/);
  assert.match(page, /function setLanguage[\s\S]*syncDemoSampleLanguage\(\)/);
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
