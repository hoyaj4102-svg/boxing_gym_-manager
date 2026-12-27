/**
 * In-memory demo gym for visitors who have not signed in.
 * This file never creates a Supabase client and never starts a payment.
 * While demo mode is active, the fetch wrapper installed below rejects
 * Supabase and Toss URLs. Real mode leaves those requests untouched.
 */
(function (window) {
  const BLOCKED_HOSTS = ['supabase.co', 'tosspayments.com', 'toss.im'];
  const BLOCKED_PATHS = ['/auth/v1/', '/rest/v1/', '/functions/v1/', '/storage/v1/', '/realtime/v1/'];
  // Korean stays the default so existing demo stores keep the original sample.
  // English is used for en and for every other non-Korean UI language.
  const SAMPLE = {
    ko: {
      gymName: '하늘빛 복싱 (체험용)',
      ownerName: '체험 관장',
      gymPhone: '010-0000-0000',
      feeMemo: {
        'display-paid': '회비 표시: 납부(체험) · 화면 전용',
        'display-unpaid': '회비 표시: 미납(체험) · 화면 전용'
      },
      address: (index) => `체험시 가짜구 데모로 ${index}`,
      members: [
        ['김하늘', '010-0000-0001'],
        ['이바다', '010-0000-0002'],
        ['박구름', '010-0000-0003'],
        ['최별빛', '010-0000-0004'],
        ['정노을', '010-0000-0005'],
        ['한소리', '010-0000-0006'],
        ['윤다온', '010-0000-0007'],
        ['서하람', '010-0000-0008'],
        ['조은결', '010-0000-0009'],
        ['문가온', '010-0000-0010']
      ]
    },
    en: {
      gymName: 'Skyline Boxing (Demo)',
      ownerName: 'Demo Coach',
      gymPhone: '555-0100',
      feeMemo: {
        'display-paid': 'Fee shown as paid (demo) · display only',
        'display-unpaid': 'Fee shown as unpaid (demo) · display only'
      },
      address: (index) => `${100 + index} Demo Street, Sample City`,
      members: [
        ['Avery Quinn', '555-0101'],
        ['Blake Rivera', '555-0102'],
        ['Casey Morgan', '555-0103'],
        ['Drew Hale', '555-0104'],
        ['Emery Walsh', '555-0105'],
        ['Finley Brooks', '555-0106'],
        ['Gray Sutton', '555-0107'],
        ['Harper Lane', '555-0108'],
        ['Indigo Shaw', '555-0109'],
        ['Jordan Ellis', '555-0110']
      ]
    }
  };

  const DEMO_USER = {
    id: 'demo-user',
    email: 'owner@example.invalid'
  };

  // Offsets are days from the demo "today". Attendance and fees are display only.
  const SEED = [
    ['demo-m-01', -40, 2, 0, 10, 8, 'display-paid'],
    ['demo-m-02', -28, 0, -1, 10, 3, 'display-paid'],
    ['demo-m-03', -21, 6, -3, 12, 5, 'display-unpaid'],
    ['demo-m-04', -60, 12, -5, 8, 2, 'display-paid'],
    ['demo-m-05', -15, 40, 0, 10, 9, 'display-paid'],
    ['demo-m-06', -50, -5, -20, 10, 0, 'display-unpaid'],
    ['demo-m-07', -70, -18, -30, 8, 1, 'display-unpaid'],
    ['demo-m-08', -45, 25, -16, 10, 4, 'display-paid'],
    ['demo-m-09', -80, 50, -40, 10, 6, 'display-unpaid'],
    ['demo-m-10', -18, 10, -2, 10, 7, 'display-paid']
  ];

  function normalizeDemoLanguage(language) {
    if (language == null || language === '') return 'ko';
    return String(language).toLowerCase() === 'ko' ? 'ko' : 'en';
  }

  function samplePack(language) {
    return SAMPLE[normalizeDemoLanguage(language)];
  }

  function demoGym(language) {
    const pack = samplePack(language);
    return {
      id: 'demo-gym',
      name: pack.gymName,
      owner_name: pack.ownerName,
      phone: pack.gymPhone,
      plan_code: 'demo',
      member_limit: null,
      subscription_status: 'demo',
      trial_ends_at: null,
      current_period_end: null,
      billing_provider: null
    };
  }

  function demoProfile(language) {
    return {
      id: 'demo-profile',
      gym_id: 'demo-gym',
      name: samplePack(language).ownerName
    };
  }

  const runtime = {
    active: false,
    store: null,
    restoreDb: null,
    pausedClient: null,
    blocked: []
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function formatToday(now) {
    const date = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function addDays(dateOnly, days) {
    const parts = String(dateOnly || '').split('-').map(Number);
    const date = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    date.setDate(date.getDate() + Number(days || 0));
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function blockedError() {
    const error = new Error('demo-network-blocked');
    error.code = 'DEMO_NETWORK_BLOCKED';
    return error;
  }

  function requestUrl(input) {
    if (typeof input === 'string') return input;
    if (typeof URL !== 'undefined' && input instanceof URL) return String(input);
    if (input && typeof input.url === 'string') return input.url;
    return '';
  }

  function isBlockedHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    for (let i = 0; i < BLOCKED_HOSTS.length; i += 1) {
      const blocked = BLOCKED_HOSTS[i];
      if (host === blocked || host.endsWith(`.${blocked}`)) return true;
    }
    return false;
  }

  function isBlockedNetworkUrl(input) {
    const raw = requestUrl(input);
    if (!raw) return false;
    let url;
    try {
      url = new URL(raw, 'https://demo.local');
    } catch (error) {
      return false;
    }
    if (isBlockedHost(url.hostname)) return true;
    const path = url.pathname.toLowerCase();
    if (path === '/api' || path.startsWith('/api/')) return true;
    if (path === '/functions/v1' || path.startsWith('/functions/v1/')) return true;
    for (let i = 0; i < BLOCKED_PATHS.length; i += 1) {
      if (path.includes(BLOCKED_PATHS[i])) return true;
    }
    return false;
  }

  function rememberBlocked(input) {
    try {
      const url = new URL(requestUrl(input), 'https://demo.local');
      runtime.blocked.push(url.hostname.toLowerCase());
    } catch (error) {
      runtime.blocked.push('blocked');
    }
    return blockedError();
  }

  function isActive() {
    return runtime.active === true;
  }

  function setDemoFlag(active) {
    const value = active === true;
    if (typeof globalThis !== 'undefined') globalThis.REMEMBER_DEMO_ACTIVE = value;
    if (typeof window !== 'undefined') window.REMEMBER_DEMO_ACTIVE = value;
  }

  function tagSentry(sentry, active) {
    setDemoFlag(active);
    if (sentry && typeof sentry.setTag === 'function') {
      sentry.setTag('demo', active ? 'true' : 'false');
    }
  }

  function guardCall(fn) {
    try {
      fn();
    } catch (error) {
      // A browser that rejects one patch still gets the fetch guard.
    }
  }

  function installGuard(target) {
    const root = target || window;
    if (!root || root.__rememberDemoGuard) return root && root.__rememberDemoGuard;
    const originalFetch = typeof root.fetch === 'function' ? root.fetch.bind(root) : null;
    if (originalFetch) {
      root.fetch = function (input, init) {
        if (isActive() && isBlockedNetworkUrl(input)) {
          return Promise.reject(rememberBlocked(input));
        }
        return originalFetch(input, init);
      };
    }

    guardCall(() => {
      const XHR = root.XMLHttpRequest;
      if (typeof XHR !== 'function' || !XHR.prototype || XHR.prototype.__rememberDemoGuarded) return;
      const originalOpen = XHR.prototype.open;
      const originalSend = XHR.prototype.send;
      XHR.prototype.open = function (method, url) {
        this.__rememberDemoUrl = url;
        if (typeof originalOpen === 'function') return originalOpen.apply(this, arguments);
      };
      XHR.prototype.send = function () {
        if (isActive() && isBlockedNetworkUrl(this.__rememberDemoUrl)) {
          throw rememberBlocked(this.__rememberDemoUrl);
        }
        if (typeof originalSend === 'function') return originalSend.apply(this, arguments);
      };
      XHR.prototype.__rememberDemoGuarded = true;
    });

    guardCall(() => {
      const navigatorRef = root.navigator;
      if (!navigatorRef || typeof navigatorRef.sendBeacon !== 'function' || navigatorRef.__rememberDemoBeacon) return;
      const originalBeacon = navigatorRef.sendBeacon.bind(navigatorRef);
      navigatorRef.sendBeacon = function (url, data) {
        if (isActive() && isBlockedNetworkUrl(url)) {
          rememberBlocked(url);
          return false;
        }
        return originalBeacon(url, data);
      };
      navigatorRef.__rememberDemoBeacon = true;
    });

    guardCall(() => {
      const OriginalWebSocket = root.WebSocket;
      if (typeof OriginalWebSocket !== 'function' || root.__rememberDemoWebSocket) return;
      function GuardedWebSocket(url, protocols) {
        if (isActive() && isBlockedNetworkUrl(url)) throw rememberBlocked(url);
        return protocols === undefined
          ? new OriginalWebSocket(url)
          : new OriginalWebSocket(url, protocols);
      }
      GuardedWebSocket.prototype = OriginalWebSocket.prototype;
      root.WebSocket = GuardedWebSocket;
      root.__rememberDemoWebSocket = true;
    });

    guardCall(() => {
      const OriginalEventSource = root.EventSource;
      if (typeof OriginalEventSource !== 'function' || root.__rememberDemoEventSource) return;
      function GuardedEventSource(url, options) {
        if (isActive() && isBlockedNetworkUrl(url)) throw rememberBlocked(url);
        return new OriginalEventSource(url, options);
      }
      GuardedEventSource.prototype = OriginalEventSource.prototype;
      root.EventSource = GuardedEventSource;
      root.__rememberDemoEventSource = true;
    });

    guardCall(() => {
      const scriptProto = root.HTMLScriptElement && root.HTMLScriptElement.prototype;
      const srcDesc = scriptProto && Object.getOwnPropertyDescriptor(scriptProto, 'src');
      if (!srcDesc || !srcDesc.set || !srcDesc.configurable || scriptProto.__rememberDemoSrc) return;
      Object.defineProperty(scriptProto, 'src', {
        configurable: true,
        enumerable: srcDesc.enumerable,
        get: srcDesc.get,
        set(value) {
          if (isActive() && isBlockedNetworkUrl(value)) throw rememberBlocked(value);
          return srcDesc.set.call(this, value);
        }
      });
      scriptProto.__rememberDemoSrc = true;
    });

    guardCall(() => {
      const elementProto = root.Element && root.Element.prototype;
      if (!elementProto || elementProto.__rememberDemoSetAttribute || typeof elementProto.setAttribute !== 'function') return;
      const originalSetAttribute = elementProto.setAttribute;
      elementProto.setAttribute = function (name, value) {
        const tag = String(this && this.tagName || '').toLowerCase();
        const attribute = String(name || '').toLowerCase();
        const guardedTag = tag === 'script' || tag === 'img' || tag === 'iframe';
        if (isActive() && attribute === 'src' && guardedTag && isBlockedNetworkUrl(value)) {
          throw rememberBlocked(value);
        }
        return originalSetAttribute.call(this, name, value);
      };
      elementProto.__rememberDemoSetAttribute = true;
    });

    root.__rememberDemoGuard = true;
    return root.__rememberDemoGuard;
  }

  function seedIndexFor(id) {
    return SEED.findIndex((row) => row[0] === id);
  }

  function seedMembers(today, language) {
    const pack = samplePack(language);
    return SEED.map((row, index) => {
      const startDate = addDays(today, row[1]);
      const expireDate = addDays(today, row[2]);
      const lastVisit = addDays(today, row[3]);
      const feeStatus = row[6];
      const person = pack.members[index];
      return {
        id: row[0],
        name: person[0],
        phone: person[1],
        address: pack.address(index + 1),
        startDate,
        expireDate,
        ptTotal: row[4],
        ptRemaining: row[5],
        memo: pack.feeMemo[feeStatus],
        feeStatus,
        lastVisit,
        totalVisits: 1,
        createdAt: `${startDate}T12:00:00`,
        updatedAt: null,
        attendance: [{
          id: `demo-a-${pad2(index + 1)}`,
          date: `${lastVisit}T12:00:00`,
          visitDate: lastVisit,
          ptDeducted: false,
          ptUsed: 0
        }]
      };
    });
  }

  function createStore(options) {
    const settings = options || {};
    const today = settings.today || formatToday(settings.now);
    let language = normalizeDemoLanguage(settings.language);
    let members = seedMembers(today, language);
    let sequence = SEED.length;

    function nextId(prefix) {
      sequence += 1;
      return `${prefix}${pad2(sequence)}`;
    }

    function findIndex(id) {
      return members.findIndex((member) => member.id === id);
    }

    function sortCopy() {
      return members
        .map(clone)
        .sort((a, b) => String(a.expireDate).localeCompare(String(b.expireDate)));
    }

    function normalizeMember(input, id) {
      const source = input || {};
      const startDate = source.startDate || today;
      const attendance = Array.isArray(source.attendance) ? source.attendance.map(clone) : [];
      return {
        id: id || source.id || nextId('demo-m-'),
        name: String(source.name || '').trim(),
        phone: String(source.phone || '').trim(),
        address: String(source.address || ''),
        startDate,
        expireDate: source.expireDate || addDays(startDate, 30),
        ptTotal: Number(source.ptTotal) || 0,
        ptRemaining: Number(source.ptRemaining) || 0,
        memo: String(source.memo || ''),
        feeStatus: source.feeStatus || 'display-unpaid',
        lastVisit: source.lastVisit || null,
        totalVisits: Number(source.totalVisits) || attendance.length,
        createdAt: source.createdAt || `${today}T12:00:00`,
        updatedAt: source.updatedAt || null,
        attendance
      };
    }

    function relocalize(nextLanguage) {
      const previous = samplePack(language);
      language = normalizeDemoLanguage(nextLanguage);
      const next = samplePack(language);
      members = members.map((member) => {
        const seedIndex = seedIndexFor(member.id);
        if (seedIndex < 0) return member;
        const updated = { ...member };
        const previousPerson = previous.members[seedIndex];
        const nextPerson = next.members[seedIndex];
        const feeStatus = SEED[seedIndex][6];
        if (member.name === previousPerson[0]) updated.name = nextPerson[0];
        if (member.phone === previousPerson[1]) updated.phone = nextPerson[1];
        if (member.address === previous.address(seedIndex + 1)) updated.address = next.address(seedIndex + 1);
        if (member.memo === previous.feeMemo[feeStatus]) updated.memo = next.feeMemo[feeStatus];
        return updated;
      });
      return sortCopy();
    }

    return {
      today: () => today,
      language: () => language,
      gym: () => clone(demoGym(language)),
      user: () => clone(DEMO_USER),
      profile: () => clone(demoProfile(language)),
      fetchMembers: () => sortCopy(),
      relocalize,
      createMember(input) {
        const member = normalizeMember(input);
        if (!member.name || !member.phone) {
          const error = new Error('demo-member-invalid');
          error.code = 'DEMO_MEMBER_INVALID';
          throw error;
        }
        members.push(member);
        return clone(member);
      },
      updateMember(input) {
        const index = findIndex(input && input.id);
        if (index < 0) {
          const error = new Error('demo-member-missing');
          error.code = 'DEMO_MEMBER_MISSING';
          throw error;
        }
        const current = members[index];
        const next = normalizeMember({ ...current, ...input, attendance: current.attendance }, current.id);
        next.updatedAt = `${today}T12:00:00`;
        members[index] = next;
        return clone(next);
      },
      deleteMember(id) {
        const index = findIndex(id);
        if (index < 0) {
          const error = new Error('demo-member-missing');
          error.code = 'DEMO_MEMBER_MISSING';
          throw error;
        }
        members.splice(index, 1);
      },
      recordAttendance(id, attendanceDate) {
        const index = findIndex(id);
        if (index < 0) {
          const error = new Error('demo-member-missing');
          error.code = 'DEMO_MEMBER_MISSING';
          throw error;
        }
        const member = members[index];
        const visitDate = attendanceDate || today;
        const ptUsed = member.ptRemaining > 0 ? 1 : 0;
        member.ptRemaining = Math.max(0, member.ptRemaining - ptUsed);
        member.totalVisits = (Number(member.totalVisits) || 0) + 1;
        member.lastVisit = visitDate;
        member.updatedAt = `${today}T12:00:00`;
        member.attendance.unshift({
          id: nextId('demo-a-'),
          date: `${visitDate}T12:00:00`,
          visitDate,
          ptDeducted: ptUsed > 0,
          ptUsed
        });
        return clone(member);
      },
      replaceAllMembers(list) {
        const source = Array.isArray(list) ? list : [];
        members = source.map((item) => normalizeMember(item));
        return sortCopy();
      },
      migrateLocalMembers(list) {
        const source = Array.isArray(list) ? list : [];
        source.forEach((item) => {
          members.push(normalizeMember(item));
        });
        return sortCopy();
      },
      clear() {
        members = [];
      }
    };
  }

  function readClient(db) {
    if (!db || typeof db.client !== 'function') return null;
    try {
      return db.client();
    } catch (error) {
      return null;
    }
  }

  function stopRefresh(client) {
    try {
      if (client && client.auth && typeof client.auth.stopAutoRefresh === 'function') {
        client.auth.stopAutoRefresh();
      }
    } catch (error) {
      // The network guard still rejects later Supabase calls.
    }
  }

  function startRefresh(client) {
    try {
      if (client && client.auth && typeof client.auth.startAutoRefresh === 'function') {
        client.auth.startAutoRefresh();
      }
    } catch (error) {
      // Leaving demo should still return the visitor to the real signup screen.
    }
  }

  function swapDatabase(db, store) {
    if (!db) return function restore() {};
    const facade = {
      isConfigured: () => true,
      isReady: () => true,
      getUser: () => store.user(),
      getProfile: () => store.profile(),
      getGym: () => store.gym(),
      getGymId: () => store.gym().id,
      client: () => null,
      getSession: () => Promise.resolve(null),
      fetchMembers: () => Promise.resolve(store.fetchMembers()),
      createMember: (member) => Promise.resolve(store.createMember(member)),
      updateMember: (member) => Promise.resolve(store.updateMember(member)),
      deleteMember: (id) => Promise.resolve(store.deleteMember(id)),
      recordAttendance: (id, attendanceDate) => Promise.resolve(store.recordAttendance(id, attendanceDate)),
      replaceAllMembers: (list) => Promise.resolve(store.replaceAllMembers(list)),
      migrateLocalMembers: (list) => Promise.resolve(store.migrateLocalMembers(list)),
      updateLocale: () => Promise.resolve(null),
      signIn: () => Promise.reject(blockedError()),
      signUp: () => Promise.reject(blockedError()),
      signOut: () => Promise.resolve(),
      resetPassword: () => Promise.reject(blockedError()),
      updatePassword: () => Promise.reject(blockedError()),
      exchangeCodeForSession: () => Promise.reject(blockedError()),
      loadSessionContext: () => Promise.resolve(null)
    };
    const saved = {};
    Object.keys(facade).forEach((key) => {
      saved[key] = db[key];
      db[key] = facade[key];
    });
    return function restore() {
      Object.keys(saved).forEach((key) => {
        db[key] = saved[key];
      });
    };
  }

  function activate(options) {
    const settings = options || {};
    if (runtime.active && runtime.store) return runtime.store;
    if (settings.target) installGuard(settings.target);
    runtime.pausedClient = readClient(settings.db);
    stopRefresh(runtime.pausedClient);
    runtime.store = createStore({ today: settings.today, now: settings.now, language: settings.language });
    runtime.restoreDb = swapDatabase(settings.db, runtime.store);
    runtime.active = true;
    tagSentry(settings.sentry, true);
    return runtime.store;
  }

  function deactivate(options) {
    const settings = options || {};
    if (!runtime.active && !runtime.store) {
      tagSentry(settings.sentry, false);
      return;
    }
    runtime.active = false;
    if (typeof runtime.restoreDb === 'function') runtime.restoreDb();
    runtime.restoreDb = null;
    startRefresh(runtime.pausedClient);
    runtime.pausedClient = null;
    if (runtime.store && typeof runtime.store.clear === 'function') runtime.store.clear();
    runtime.store = null;
    tagSentry(settings.sentry, false);
  }

  function relocalize(language) {
    if (!runtime.store || typeof runtime.store.relocalize !== 'function') return null;
    return runtime.store.relocalize(language);
  }

  function wantsDemo(search) {
    const query = String(search || '').replace(/^\?/, '');
    const params = new URLSearchParams(query);
    const value = String(params.get('demo') || '').toLowerCase();
    return value === '1' || value === 'true' || value === 'yes';
  }

  // The try-demo button stays unavailable until the startup session check
  // finishes. A session or a profile error never offers demo mode.
  function createStartupGate() {
    let settled = false;
    let offerDemo = false;
    return {
      canEnter() {
        return settled === true && offerDemo === true;
      },
      buttonHidden() {
        return this.canEnter() !== true;
      },
      finish(result) {
        const outcome = result || {};
        settled = true;
        const blocked = Boolean(outcome.sessionUser) || Boolean(outcome.profileError) || outcome.recovery === true;
        offerDemo = blocked !== true;
        return {
          offerDemo,
          forceDemoOff: blocked,
          enterFromQuery: offerDemo && outcome.wantsDemo === true
        };
      }
    };
  }

  let sharedGate = null;
  function startupGate() {
    if (!sharedGate) sharedGate = createStartupGate();
    return sharedGate;
  }

  const api = {
    isActive,
    wantsDemo,
    isBlockedNetworkUrl,
    installGuard,
    createStore,
    createStartupGate,
    startupGate,
    activate,
    deactivate,
    relocalize,
    normalizeDemoLanguage,
    blockedLabels: () => runtime.blocked.slice(),
    clearBlocked: () => {
      runtime.blocked = [];
    }
  };

  window.RememberDemo = api;
  if (typeof window.fetch === 'function') installGuard(window);
})(typeof window !== 'undefined' ? window : globalThis);
