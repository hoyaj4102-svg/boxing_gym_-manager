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
    bankLine: '예시은행 000-0000-0000 (예시)'
  };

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
    allows: allows
  };
});
