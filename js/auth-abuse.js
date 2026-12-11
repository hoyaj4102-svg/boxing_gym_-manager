// Optional Cloudflare Turnstile plus a client submit throttle.
// The widget script loads only when the flag is on and a site key is set.
// Default config leaves both off, so signup and login do not change.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.RememberAuthAbuse = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const TURNSTILE_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
  const THROTTLE_DEFAULTS = {
    minLockMs: 800,
    burst: 3,
    baseBackoffMs: 2000,
    maxBackoffMs: 30000,
    windowMs: 60000
  };

  function readConfig(source) {
    const cfg = source || {};
    const siteKey = typeof cfg.turnstileSiteKey === 'string' ? cfg.turnstileSiteKey.trim() : '';
    const enabled = cfg.turnstileEnabled === true && siteKey.length > 0;
    return {
      enabled: enabled,
      siteKey: enabled ? siteKey : ''
    };
  }

  function isEnabled(config) {
    return readConfig(config).enabled;
  }

  function captchaTokenFor(captchaToken, config) {
    const state = readConfig(config);
    if (!state.enabled) return { enabled: false, token: '' };
    const token = typeof captchaToken === 'string' ? captchaToken.trim() : '';
    if (!token) {
      const error = new Error('captcha_required');
      error.code = 'authCaptchaRequired';
      throw error;
    }
    return { enabled: true, token: token };
  }

  function withPasswordCaptcha(credentials, captchaToken, config) {
    const captcha = captchaTokenFor(captchaToken, config);
    if (!captcha.enabled) return credentials;
    const options = Object.assign({}, credentials && credentials.options, {
      captchaToken: captcha.token
    });
    return Object.assign({}, credentials, { options: options });
  }

  function withRedirectCaptcha(options, captchaToken, config) {
    const captcha = captchaTokenFor(captchaToken, config);
    if (!captcha.enabled) return options;
    return Object.assign({}, options, { captchaToken: captcha.token });
  }

  function createSubmitThrottle(options) {
    const settings = Object.assign({}, THROTTLE_DEFAULTS, options || {});
    let attempts = [];
    let lockedUntil = 0;
    let inFlight = false;

    function prune(now) {
      attempts = attempts.filter(function (ts) {
        return now - ts < settings.windowMs;
      });
    }

    function penalty(count) {
      if (count <= settings.burst) return 0;
      const extra = count - settings.burst;
      const delay = settings.baseBackoffMs * Math.pow(2, extra - 1);
      return Math.min(settings.maxBackoffMs, delay);
    }

    function status(now) {
      const t = typeof now === 'number' ? now : Date.now();
      if (inFlight) {
        return {
          allowed: false,
          reason: 'in_flight',
          retryAfterMs: Math.max(settings.minLockMs, lockedUntil - t)
        };
      }
      if (t < lockedUntil) {
        return {
          allowed: false,
          reason: 'backoff',
          retryAfterMs: lockedUntil - t
        };
      }
      return { allowed: true, reason: 'ok', retryAfterMs: 0 };
    }

    function begin(now) {
      const t = typeof now === 'number' ? now : Date.now();
      const current = status(t);
      if (!current.allowed) return current;
      prune(t);
      attempts.push(t);
      inFlight = true;
      const wait = Math.max(settings.minLockMs, penalty(attempts.length));
      lockedUntil = t + wait;
      return { allowed: true, reason: 'ok', retryAfterMs: 0, lockMs: wait };
    }

    function finish(now) {
      inFlight = false;
      return status(typeof now === 'number' ? now : Date.now());
    }

    return { status: status, begin: begin, finish: finish };
  }

  function loadTurnstileScript(doc, src) {
    if (!doc || !doc.head || typeof doc.createElement !== 'function') {
      return Promise.reject(new Error('turnstile_script_failed'));
    }
    const existing = typeof doc.querySelector === 'function'
      ? doc.querySelector('script[data-remember-turnstile="1"]')
      : null;
    if (existing) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      const script = doc.createElement('script');
      script.src = src;
      script.async = true;
      script.defer = true;
      script.setAttribute('data-remember-turnstile', '1');
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('turnstile_script_failed')); };
      doc.head.appendChild(script);
    });
  }

  function createTurnstileController(deps) {
    const tools = deps || {};
    let token = '';
    let widgetId = null;
    let scriptPromise = null;

    function mount(container, config) {
      const state = readConfig(config);
      if (!state.enabled) {
        token = '';
        return Promise.resolve({ mounted: false, scriptRequested: false });
      }
      if (!scriptPromise) {
        const loadScript = tools.loadScript || loadTurnstileScript;
        scriptPromise = Promise.resolve()
          .then(function () {
            return loadScript(tools.document, TURNSTILE_SCRIPT_URL);
          })
          .then(function () {
            const turnstile = typeof tools.getTurnstile === 'function' ? tools.getTurnstile() : null;
            if (!container || !turnstile || typeof turnstile.render !== 'function') {
              return { mounted: false, scriptRequested: true };
            }
            if (widgetId !== null) return { mounted: true, scriptRequested: true };
            widgetId = turnstile.render(container, {
              sitekey: state.siteKey,
              callback: function (value) {
                token = typeof value === 'string' ? value : '';
              },
              'expired-callback': function () { token = ''; },
              'error-callback': function () { token = ''; }
            });
            return { mounted: true, scriptRequested: true };
          });
      }
      return scriptPromise;
    }

    function reset() {
      token = '';
      const turnstile = typeof tools.getTurnstile === 'function' ? tools.getTurnstile() : null;
      if (!turnstile || widgetId === null || typeof turnstile.reset !== 'function') return;
      try {
        turnstile.reset(widgetId);
      } catch (error) {
        token = '';
      }
    }

    return {
      getToken: function () { return token; },
      mount: mount,
      reset: reset
    };
  }

  const pageTurnstile = createTurnstileController({
    document: globalThis.document,
    loadScript: loadTurnstileScript,
    getTurnstile: function () { return globalThis.turnstile; }
  });

  return {
    TURNSTILE_SCRIPT_URL: TURNSTILE_SCRIPT_URL,
    readConfig: readConfig,
    isEnabled: isEnabled,
    withPasswordCaptcha: withPasswordCaptcha,
    withRedirectCaptcha: withRedirectCaptcha,
    createSubmitThrottle: createSubmitThrottle,
    createTurnstileController: createTurnstileController,
    mountTurnstile: function (container, config) {
      return pageTurnstile.mount(container, config);
    },
    currentCaptchaToken: function () {
      return pageTurnstile.getToken();
    },
    resetTurnstile: function () {
      pageTurnstile.reset();
    }
  };
});
