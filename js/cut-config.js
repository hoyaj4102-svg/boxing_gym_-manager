(function (global) {
  // DEC-219: 시합 감량 케어 시험판 (/cut/). The switch stays OFF.
  // Turning it ON needs a separate Founder approval.
  var config = {
    cutEnabled: false
  };

  // Preview-only override: ?demo=1 on a *.vercel.app preview host. The
  // production hosts are refused by RememberEventDemo.allows (js/event-demo.js).
  var DEMO_SESSION_KEY = 'rm:fight-cut:demo';

  function hostname() {
    return global.location ? global.location.hostname : '';
  }

  function previewHost() {
    var demo = global.RememberEventDemo;
    if (!demo || typeof demo.isPreviewDemoHostname !== 'function') return false;
    return demo.isPreviewDemoHostname(hostname()) === true;
  }

  function previewDemo() {
    var demo = global.RememberEventDemo;
    if (!demo || typeof demo.allows !== 'function' || !global.location) return false;
    var allowed = demo.allows(hostname(), global.location.search) === true;
    // Keep demo mode across in-app navigation and reload in this tab only,
    // and only while the host is still a preview host.
    try {
      if (allowed) global.sessionStorage.setItem(DEMO_SESSION_KEY, '1');
      else if (previewHost() && global.sessionStorage.getItem(DEMO_SESSION_KEY) === '1') allowed = true;
    } catch (error) {
      // Storage can be blocked. The query flag still works on the first load.
    }
    return allowed;
  }

  config.isOpen = function () {
    return config.cutEnabled === true || previewDemo();
  };

  global.REMEMBER_CUT = config;
})(typeof window !== 'undefined' ? window : globalThis);
