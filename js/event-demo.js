(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RememberEventDemo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var PRODUCTION_HOSTS = {
    'boxing-gym-manager.vercel.app': true,
    'remember-gym.vercel.app': true,
    'remembergym.com': true,
    'www.remembergym.com': true
  };

  var sample = {
    banner: '미리보기 · 가짜 데이터',
    gym: '예시 복싱짐',
    title: '예시 행사',
    description: '이 안내문은 미리보기용 가짜 데이터입니다.',
    when: '일시 예시',
    location: '예시 장소',
    fee: '참가비 예시',
    bank: '예시은행',
    account: '000-0000-0000 (예시)',
    holder: '홍길동(예시)',
    phone: '000-0000-0000 (예시)',
    bankLine: '예시은행 000-0000-0000 (예시)',
    capacity: 30,
    signedUp: 12
  };

  function capacityStatus(count, max) {
    var signed = Number(count);
    var cap = Number(max);
    if (!isFinite(signed) || signed < 0) signed = 0;
    if (!isFinite(cap) || cap < 1) return { text: '', percent: 0, full: false };
    signed = Math.floor(signed);
    cap = Math.floor(cap);
    var full = signed >= cap;
    var percent = full ? 100 : Math.round((signed / cap) * 100);
    return {
      text: full ? '정원 마감' : ('정원 ' + cap + '명 중 ' + signed + '명 신청'),
      percent: percent,
      full: full
    };
  }

  function capacityLine(count, max) {
    return capacityStatus(count, max).text;
  }

  function memberDemoLink(origin, hostname) {
    if (!isPreviewDemoHostname(hostname)) return '';
    var base = String(origin || '').replace(/\/$/, '');
    if (!base || base.indexOf('://') === -1) return '';
    try {
      var parsed = new URL(base);
      if (!isPreviewDemoHostname(parsed.hostname)) return '';
      return parsed.origin + '/e/demo?demo=1';
    } catch (error) {
      return '';
    }
  }

  function capacityParts(count, max) {
    var status = capacityStatus(count, max);
    if (!status.text) return { text: '', percent: 0, full: false, signed: 0, cap: 0, remaining: 0, split: false };
    var signed = Math.floor(Number(count));
    var cap = Math.floor(Number(max));
    if (!isFinite(signed) || signed < 0) signed = 0;
    return {
      text: status.text,
      percent: status.percent,
      full: status.full,
      signed: signed,
      cap: cap,
      remaining: Math.max(0, cap - signed),
      split: !status.full
    };
  }

  function createCountPoller(options) {
    var settings = options || {};
    var intervalMs = settings.intervalMs > 0 ? settings.intervalMs : 30000;
    var doc = settings.doc || (typeof document !== 'undefined' ? document : null);
    var schedule = settings.setTimeout || function (fn, ms) { return setTimeout(fn, ms); };
    var cancel = settings.clearTimeout || function (id) { return clearTimeout(id); };
    var fetchEvent = settings.fetchEvent;
    var apply = settings.apply || function () {};
    var timer = null;
    var inFlight = false;
    var rerun = false;
    var started = false;

    function isHidden() {
      return !!doc && doc.hidden === true;
    }

    function clearTimer() {
      if (timer !== null) {
        cancel(timer);
        timer = null;
      }
    }

    function arm() {
      clearTimer();
      if (!started || isHidden()) return;
      timer = schedule(function () {
        timer = null;
        refresh();
      }, intervalMs);
    }

    function refresh(force) {
      if (!started) return Promise.resolve(false);
      if (isHidden() && force !== true) {
        clearTimer();
        return Promise.resolve(false);
      }
      if (inFlight) {
        if (force === true) rerun = true;
        return Promise.resolve(false);
      }
      inFlight = true;
      var request;
      try {
        request = Promise.resolve(fetchEvent());
      } catch (error) {
        request = Promise.reject(error);
      }
      return request.then(function (event) {
        if (event && typeof event === 'object' && !Array.isArray(event)) apply(event);
        return !!event;
      }, function () {
        return false;
      }).then(function (ok) {
        inFlight = false;
        if (rerun) {
          rerun = false;
          refresh(true);
        }
        arm();
        return ok;
      });
    }

    function onVisibility() {
      if (isHidden()) {
        clearTimer();
        return;
      }
      refresh();
    }

    function start() {
      if (started || typeof fetchEvent !== 'function') return;
      started = true;
      if (doc && typeof doc.addEventListener === 'function') {
        doc.addEventListener('visibilitychange', onVisibility);
      }
      arm();
    }

    function stop() {
      started = false;
      rerun = false;
      clearTimer();
      if (doc && typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('visibilitychange', onVisibility);
      }
    }

    return {
      start: start,
      stop: stop,
      refresh: refresh,
      refreshNow: function () { return refresh(true); },
      isBusy: function () { return inFlight; }
    };
  }

  function publicEventRequest(config) {
    var page = config || {};
    if (!page.supabaseUrl || !page.anonKey || !page.slug) return null;
    return {
      url: String(page.supabaseUrl).replace(/\/$/, '') + '/rest/v1/rpc/get_public_event',
      init: {
        method: 'POST',
        cache: 'no-store',
        headers: {
          apikey: page.anonKey,
          authorization: 'Bearer ' + page.anonKey,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ p_slug: page.slug })
      }
    };
  }

  function shareMemberLink(options) {
    var settings = options || {};
    var link = memberDemoLink(settings.origin, settings.hostname);
    if (!link) return Promise.resolve('refused');
    var payload = { title: settings.title || '', url: link };
    if (typeof settings.share === 'function') {
      return Promise.resolve(settings.share(payload)).then(function () {
        return 'shared';
      }, function () {
        return 'cancelled';
      });
    }
    var clipboard = settings.clipboard;
    if (clipboard && typeof clipboard.writeText === 'function') {
      return Promise.resolve(clipboard.writeText(link)).then(function () {
        return 'copied';
      });
    }
    return Promise.resolve('unavailable');
  }

  function hostnameOf(value) {
    var raw = String(value || '').split(',')[0].trim().toLowerCase();
    if (!raw || raw.indexOf('@') !== -1 || raw.indexOf('/') !== -1 || raw.indexOf(' ') !== -1) return '';
    var host = raw.replace(/:\d+$/, '');
    if (!/^[a-z0-9.-]+$/.test(host)) return '';
    if (host.charAt(0) === '.' || host.charAt(host.length - 1) === '.' || host.indexOf('..') !== -1) return '';
    return host;
  }

  function isPreviewDemoHostname(hostname) {
    var name = hostnameOf(hostname);
    if (!name) return false;
    if (PRODUCTION_HOSTS[name]) return false;
    if (name === 'vercel.app') return false;
    return name.slice(-11) === '.vercel.app';
  }

  function hostnamesFrom(forwardedHost, host) {
    var names = [];
    [forwardedHost, host].forEach(function (value) {
      var name = hostnameOf(value);
      if (name && names.indexOf(name) === -1) names.push(name);
    });
    return names;
  }

  function isPreviewDemoHost(forwardedHost, host) {
    var names = hostnamesFrom(forwardedHost, host);
    if (!names.length) return false;
    for (var i = 0; i < names.length; i += 1) {
      if (!isPreviewDemoHostname(names[i])) return false;
    }
    return true;
  }

  function queryFlag(search, key) {
    var query = String(search || '');
    var mark = query.indexOf('?');
    if (mark !== -1) query = query.slice(mark + 1);
    if (!query) return '';
    var parts = query.split('&');
    for (var i = 0; i < parts.length; i += 1) {
      var pair = parts[i].split('=');
      var name = '';
      var value = '';
      try {
        name = decodeURIComponent(pair[0] || '');
        value = decodeURIComponent((pair[1] || '').replace(/\+/g, ' '));
      } catch (error) {
        return '';
      }
      if (name === key) return value;
    }
    return '';
  }

  function allows(hostname, search) {
    return isPreviewDemoHostname(hostname) && queryFlag(search, 'demo') === '1';
  }

  return {
    sample: sample,
    hostnameOf: hostnameOf,
    isPreviewDemoHostname: isPreviewDemoHostname,
    isPreviewDemoHost: isPreviewDemoHost,
    queryFlag: queryFlag,
    allows: allows,
    capacityStatus: capacityStatus,
    capacityLine: capacityLine,
    capacityParts: capacityParts,
    createCountPoller: createCountPoller,
    publicEventRequest: publicEventRequest,
    memberDemoLink: memberDemoLink,
    shareMemberLink: shareMemberLink
  };
});
