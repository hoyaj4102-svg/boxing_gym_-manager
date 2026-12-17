// Keep this single label aligned with supabase/functions/event-register/handler.ts
// and the consent_version check in supabase/p1_33_gym_events.sql.
// When the privacy policy takes effect, change it to that policy's version.
// The draft policy uses privacy-[시행일] until the effective date is set.
const CONSENT_VERSION = 'event-registration-2026-12-13';
const NOTE_GUIDANCE = '알레르기·복용약·부상 등 건강 관련 사항은 입력하지 마시고, 담당자에게 직접 연락해 주세요.';
const UNDER14_COPY = '참가자가 만 14세 미만인 경우, 본인이 법정대리인(보호자)임을 확인하고 신청합니다.';
const CONSENT_LABEL = '개인정보 수집·이용에 동의합니다 (필수)';
const CONSENT_ROLES = '행사를 연 체육관 / 시스템 제공·처리 위탁: Re;Member';
const CONSENT_FIELDS = '신청자(보호자) 이름, 신청자(보호자) 연락처, 참가자 이름, 소속, 참석 여부, 특이사항(건강 정보 제외), 만 14세 미만 법정대리인 확인, 입금 신고 여부';
const CONSENT_PURPOSE = '행사 신청 접수, 참가자 확인, 참가비 입금 확인';
const CONSENT_RETENTION = '행사 종료 후 30일 자동 삭제';
// TODO(#102): append CONSENT_BACKUP_NOTE to 보관 기간 only after encrypted backup is confirmed running. Do not state it as fact before then.
const CONSENT_BACKUP_NOTE = '[암호화 백업 운영 시: 삭제된 정보가 백업에 최대 30일 더 남을 수 있음 — 백업 가동 확인 후 표기]';
const SHOW_BACKUP_RETENTION = false;
const CONSENT_OVERSEAS = '신청 정보는 국외 클라우드(Supabase·Vercel 등)에 저장·처리됩니다. 이전 국가·시기·방법·보유기간은 개인정보처리방침의 \'국외 이전\'에서 확인할 수 있습니다.';
const CONSENT_REFUSAL = '동의를 거부할 수 있으나, 거부하면 신청할 수 없습니다.';
const CANONICAL_ORIGIN = 'https://boxing-gym-manager.vercel.app';
const OG_PATH = '/events/og-default.png';
const eventDemo = require('../js/event-demo.js');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function htmlResult(status, body) {
  return {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
    body,
  };
}

function pageShell(title, main) {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${escapeHtml(title)}</title>
  ${main.head || ''}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;500;600;700&family=Nanum+Myeongjo:wght@700;800&display=swap" rel="stylesheet">
  <style>
    :root { color-scheme: light; --bg: #f3ecdf; --card: #fffaf3; --text: #1c1612; --muted: #5c5348; --line: #d4c4ae; --soft: #efe4d2; --track: #eadfce; --primary: #8f2424; --secondary: #1e4636; --serif: "Nanum Myeongjo", "Noto Serif KR", serif; --shadow: 0 18px 50px rgba(60,40,10,.08); }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    body { margin: 0; min-height: 100vh; font-family: "IBM Plex Sans KR", "Noto Sans KR", "Apple SD Gothic Neo", sans-serif; color: var(--text); line-height: 1.7; background: var(--bg); -webkit-font-smoothing: antialiased; }
    main { width: min(640px, 100%); margin: 0 auto; padding: 18px 16px 24px; }
    .page-head { margin-bottom: 14px; text-align: center; }
    .brand-wordmark { display: inline-flex; align-items: baseline; margin: 0; font-size: 1.1rem; font-weight: 800; letter-spacing: -.06em; line-height: 1; }
    .brand-semi { color: var(--primary); margin: 0 .02em; }
    .letter { position: relative; border: 1px solid var(--line); border-radius: 14px; padding: 28px 20px 20px; margin: 0 0 18px; background: var(--card); box-shadow: var(--shadow); overflow: hidden; }
    .letter::before { content: ""; position: absolute; top: 0; left: 0; right: 0; height: 5px; background: var(--primary); }
    .eyebrow { margin: 0 0 8px; color: var(--primary); font-family: var(--serif); font-size: .82rem; font-weight: 700; letter-spacing: .18em; text-align: center; }
    h1 { font-family: var(--serif); font-size: 1.7rem; font-weight: 800; line-height: 1.35; margin: 0 0 16px; padding-bottom: 16px; text-align: center; letter-spacing: -.01em; border-bottom: 3px double var(--primary); }
    h2 { font-family: var(--serif); font-size: 1.2rem; font-weight: 700; margin: 0 0 6px; }
    .desc { white-space: pre-wrap; margin: 0; }
    .desc:not(:empty) { margin: 0 0 6px; padding-bottom: 14px; border-bottom: 1px solid var(--soft); }
    .facts { margin: 0; }
    .facts p { display: flex; gap: 10px; margin: 0; padding: 9px 0; border-bottom: 1px solid var(--soft); }
    .facts p:last-child { border-bottom: 0; }
    .capacity-box { margin: 16px 0 0; padding: 16px 16px 14px; border: 1px solid var(--line); border-radius: 12px; background: #fbf5ea; text-align: center; }
    .capacity-kicker { margin: 0; color: var(--muted); font-size: .8rem; font-weight: 600; letter-spacing: .04em; }
    .capacity-label { margin: 2px 0 10px; font-weight: 600; font-size: .98rem; }
    .capacity-label strong { font-family: var(--serif); font-size: 2rem; font-weight: 800; color: var(--primary); line-height: 1.2; margin: 0 2px; }
    .capacity-track { height: 12px; border-radius: 999px; background: var(--track); overflow: hidden; margin: 0 0 8px; }
    .capacity-track > span { display: block; height: 100%; background: var(--primary); border-radius: inherit; transition: width .5s ease; }
    .capacity-track.full > span { background: var(--secondary); }
    .capacity-ends { display: flex; justify-content: space-between; margin: 0; color: var(--muted); font-size: .78rem; }
    button { background: var(--primary); color: #fffaf3; width: 100%; min-height: 50px; margin-top: 12px; border-radius: 10px; cursor: pointer; }
    button:active { background: #7a1e1e; }
    p { margin: 0 0 12px; }
    .muted { color: var(--muted); font-size: .92rem; }
    .card { border: 1px solid var(--line); border-radius: 14px; padding: 20px 18px; margin: 0 0 18px; background: var(--card); box-shadow: var(--shadow); }
    .card > h2 { padding-bottom: 10px; border-bottom: 1px solid var(--line); margin-bottom: 8px; }
    label { display: block; font-weight: 600; margin: 14px 0 6px; font-size: .93rem; }
    input, textarea { width: 100%; min-height: 46px; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: #fffdf9; color: var(--text); font: inherit; }
    input:focus, textarea:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 0 3px rgba(143,36,36,.14); }
    textarea { min-height: 96px; resize: vertical; }
    .check { display: flex; gap: 10px; align-items: flex-start; font-weight: 400; }
    .check input { width: 18px; min-height: 0; height: 18px; margin-top: 6px; flex: none; accent-color: var(--primary); }
    .check span { flex: 1; min-width: 0; }
    .consent { margin-top: 16px; padding: 12px 14px; border-radius: 12px; background: var(--soft); }
    .consent-facts { margin: 10px 0 0 28px; }
    .consent-item { margin: 0 0 8px; font-size: .8rem; line-height: 1.6; color: var(--muted); }
    .consent-item strong { font-weight: 700; color: var(--text); }
    .consent-policy { margin: 0; font-size: .8rem; }
    button, .linkish { border: 0; padding: 12px 16px; font: inherit; font-weight: 700; }
    .secondary { background: transparent; color: var(--secondary); border: 1px solid var(--secondary); }
    .error { color: var(--primary); font-weight: 600; }
    .hp { position: absolute; left: -10000px; top: auto; width: 1px; height: 1px; overflow: hidden; }
    .badge { position: static; width: min(640px, 100%); margin: 0 auto; text-align: center; font-size: 12px; line-height: 1.4; color: #8a7d6c; padding: 8px 18px calc(20px + env(safe-area-inset-bottom, 0px)); }
    .demo-banner { display: inline-flex; margin: 0 0 12px; padding: 5px 12px; border-radius: 999px; border: 1px solid #e3c98f; background: #fbf1d8; color: #6b4e10; font-size: .8rem; font-weight: 700; }
    .demo-top { text-align: left; }
    #registrationSuccess h2 { color: var(--secondary); }
    #bankAccount { font-size: 1.15rem; font-weight: 700; letter-spacing: .01em; }
    a { color: var(--primary); }
    @media (prefers-reduced-motion: reduce) { .capacity-track > span { transition: none; } }
  </style>
</head>
<body>
  <main>
    <header class="page-head"><p class="brand-wordmark" aria-label="re;member">re<span class="brand-semi">;</span>member</p></header>
    ${main.body}
  </main>
  <p class="badge">Re;Member 행사 안내문(체험판)</p>
  ${main.script || ''}
</body>
</html>`;
}

function renderClosed() {
  return pageShell('행사 안내문', {
    body: '<h1>행사 안내문을 사용할 수 없습니다</h1><p class="muted">이 페이지는 지금 열려 있지 않습니다.</p>',
  });
}

function renderMissing() {
  return pageShell('행사 안내문', {
    body: '<h1>행사 안내문을 찾을 수 없습니다</h1><p class="muted">주소가 바뀌었거나 보관 기간이 끝나 삭제되었을 수 있습니다.</p>',
  });
}

function queryValue(request, key) {
  const query = request && request.query;
  const fromQuery = query ? query[key] : undefined;
  if (typeof fromQuery === 'string') return fromQuery;
  if (request && request.url) {
    try {
      return new URL(request.url, CANONICAL_ORIGIN).searchParams.get(key) || '';
    } catch {
      return '';
    }
  }
  return '';
}

function requestHost(request) {
  const headers = (request && request.headers) || {};
  return {
    forwarded: headers['x-forwarded-host'] || headers['X-Forwarded-Host'] || '',
    host: headers.host || headers.Host || '',
  };
}

function isPublicDemoRequest(request) {
  const slug = requestSlug(request);
  if (slug !== 'demo') return false;
  if (queryValue(request, 'demo') !== '1') return false;
  const names = requestHost(request);
  return eventDemo.isPreviewDemoHost(names.forwarded, names.host);
}

function capacityBlock(count, max) {
  const parts = eventDemo.capacityParts(count, max);
  if (!parts.text) return '';
  const fullClass = parts.full ? ' full' : '';
  const label = parts.split
    ? `정원 ${parts.cap}명 중 <strong id="capacityCount">${parts.signed}</strong>명 신청`
    : `<strong>${escapeHtml(parts.text)}</strong>`;
  return `<div class="capacity-box" id="capacityBox" data-capacity="${parts.cap}" data-count="${parts.signed}"><p class="capacity-kicker">신청 현황</p><p class="capacity-label" id="capacityLabel" aria-live="polite">${label}</p><div class="capacity-track${fullClass}" id="capacityTrack" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${parts.percent}" aria-label="${escapeHtml(parts.text)}"><span id="capacityBar" style="width:${parts.percent}%"></span></div><p class="capacity-ends"><span>0명</span><span id="capacityRemaining">${parts.full ? '마감' : `남은 자리 ${parts.remaining}명`}</span><span>${parts.cap}명</span></p></div>`;
}

function capacityClientScript(mode) {
  return `<script>
(function () {
  var demo = window.RememberEventDemo;
  var mode = ${JSON.stringify(mode)};
  var box = document.getElementById('capacityBox');
  if (!demo || !box) return;
  if (mode !== 'demo' && mode !== 'live') return;
  function applyCount(count, max) {
    var parts = demo.capacityParts(count, max);
    if (!parts.text) return;
    var label = document.getElementById('capacityLabel');
    var track = document.getElementById('capacityTrack');
    var bar = document.getElementById('capacityBar');
    var remaining = document.getElementById('capacityRemaining');
    if (label) {
      label.textContent = '';
      if (parts.split) {
        var strong = document.createElement('strong');
        strong.id = 'capacityCount';
        strong.textContent = String(parts.signed);
        label.appendChild(document.createTextNode('정원 ' + parts.cap + '명 중 '));
        label.appendChild(strong);
        label.appendChild(document.createTextNode('명 신청'));
      } else {
        var full = document.createElement('strong');
        full.textContent = parts.text;
        label.appendChild(full);
      }
    }
    if (track) {
      track.className = 'capacity-track' + (parts.full ? ' full' : '');
      track.setAttribute('aria-valuenow', String(parts.percent));
      track.setAttribute('aria-label', parts.text);
    }
    if (bar) bar.style.width = parts.percent + '%';
    if (remaining) remaining.textContent = parts.full ? '마감' : ('남은 자리 ' + parts.remaining + '명');
    box.setAttribute('data-capacity', String(parts.cap));
    box.setAttribute('data-count', String(parts.signed));
  }
  function currentCount() { return Number(box.getAttribute('data-count')) || 0; }
  function currentMax() { return Number(box.getAttribute('data-capacity')) || 0; }
  window.EVENT_CAPACITY = { apply: applyCount, current: currentCount, max: currentMax };

  if (mode === 'demo') {
    var form = document.getElementById('registrationForm');
    if (form) {
      form.addEventListener('submit', function () {
        var next = Math.min(currentMax(), currentCount() + 1);
        applyCount(next, currentMax());
      });
    }
    return;
  }

${mode === 'live' ? `  var page = window.EVENT_PAGE || {};
  var request = demo.publicEventRequest(page);
  if (!request || typeof window.fetch !== 'function') return;
  var poller = demo.createCountPoller({
    intervalMs: 30000,
    doc: document,
    fetchEvent: function () {
      return window.fetch(request.url, request.init).then(function (response) {
        if (!response || !response.ok) return null;
        return response.json();
      }).then(function (payload) {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
        return payload;
      });
    },
    apply: function (event) {
      var max = Number(event.max_participants);
      if (!isFinite(max) || max < 1) max = currentMax();
      applyCount(event.registration_count, max);
    }
  });
  window.EVENT_CAPACITY.refreshNow = poller.refreshNow;
  poller.start();
` : ''}})();
</script>`;
}

function consentBlock(options) {
  const checked = options && options.checked ? ' checked' : '';
  const retention = SHOW_BACKUP_RETENTION ? `${CONSENT_RETENTION} ${CONSENT_BACKUP_NOTE}` : CONSENT_RETENTION;
  const items = [
    ['수집 주체', CONSENT_ROLES],
    ['수집 항목', CONSENT_FIELDS],
    ['목적', CONSENT_PURPOSE],
    ['보관 기간', retention],
    ['국외 저장', CONSENT_OVERSEAS],
    ['거부 권리', CONSENT_REFUSAL],
  ];
  const facts = items.map(([label, value]) => `<p class="consent-item"><strong>${escapeHtml(label)}</strong> ${escapeHtml(value)}</p>`).join('');
  return `<div class="consent"><label class="check" for="consent"><input id="consent" type="checkbox" required${checked} aria-describedby="consentFacts"><span>${escapeHtml(CONSENT_LABEL)}</span></label><div class="consent-facts" id="consentFacts">${facts}<p class="consent-policy"><a href="/privacy">개인정보 처리방침</a></p></div></div>`;
}

function renderDemo(done) {
  const sample = eventDemo.sample;
  const successHidden = done ? '' : ' hidden';
  const form = done
    ? ''
    : `<form id="registrationForm" class="card">
        <h2>참가 신청</h2>
        <label for="applicantName">신청자(보호자) 이름</label>
        <input id="applicantName" name="applicant_name" required maxlength="40" autocomplete="off" value="${escapeHtml(sample.holder)}">
        <label for="applicantPhone">신청자(보호자) 연락처</label>
        <input id="applicantPhone" name="applicant_phone" required maxlength="40" inputmode="tel" autocomplete="off" value="${escapeHtml(sample.phone)}">
        <label class="check" for="sameAsApplicant"><input id="sameAsApplicant" type="checkbox" checked><span>참가자가 신청자(보호자)와 같습니다</span></label>
        <label for="participantName">참가자 이름</label>
        <input id="participantName" name="participant_name" required maxlength="40" autocomplete="off" value="${escapeHtml(sample.holder)}">
        <label for="affiliation">소속 (선택)</label>
        <input id="affiliation" name="affiliation" maxlength="80" autocomplete="off" value="예시 소속">
        <label class="check" for="attending"><input id="attending" type="checkbox" checked><span>참석합니다</span></label>
        <label for="note">특이사항 (선택)</label>
        <textarea id="note" name="note" maxlength="500">예시 메모</textarea>
        <p class="muted">${escapeHtml(NOTE_GUIDANCE)}</p>
        <label class="check" for="under14"><input id="under14" type="checkbox"><span>${escapeHtml(UNDER14_COPY)}</span></label>
        ${consentBlock({ checked: true })}
        <p id="formError" class="error" hidden></p>
        <button type="submit">신청하기</button>
      </form>`;
  return pageShell(sample.title, {
    body: `<div class="demo-top"><p class="demo-banner">${escapeHtml(sample.banner)}</p></div>
      <article class="letter">
      <p class="eyebrow">${escapeHtml(sample.gym)}</p>
      <h1>${escapeHtml(sample.title)}</h1>
        <div class="desc">${escapeHtml(sample.description)}</div>
        <div class="facts">
        <p>${escapeHtml(sample.when)}</p>
        <p>장소 ${escapeHtml(sample.location)}</p>
        <p>${escapeHtml(sample.fee)}</p>
        <p>문의 ${escapeHtml(sample.phone)}</p>
        </div>
        ${capacityBlock(sample.signedUp, sample.capacity)}
      </article>
      ${form}
      <section id="registrationSuccess" class="card"${successHidden}>
        <h2>신청이 완료되었습니다</h2>
        <p>${escapeHtml(sample.bank)}</p>
        <p>입금 계좌</p>
        <p id="bankAccount">${escapeHtml(sample.account)}</p>
        <p>예금주 ${escapeHtml(sample.holder)}</p>
        <button type="button" id="copyAccount">복사</button>
      </section>`,
    script: `<script src="/js/event-demo.js"></script>
${capacityClientScript('demo')}
<script>
(function () {
  var form = document.getElementById('registrationForm');
  var success = document.getElementById('registrationSuccess');
  if (form && success) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      form.hidden = true;
      success.hidden = false;
    });
  }
  var copy = document.getElementById('copyAccount');
  if (copy) {
    copy.addEventListener('click', function () {
      var account = document.getElementById('bankAccount');
      var text = account ? account.textContent : '';
      if (!text || !navigator.clipboard || !navigator.clipboard.writeText) return;
      navigator.clipboard.writeText(text);
    });
  }
})();
</script>`,
  });
}

function requestSlug(request) {
  const query = request && request.query;
  if (query && typeof query.slug === 'string') return query.slug;
  if (request && request.url) {
    try {
      return new URL(request.url, CANONICAL_ORIGIN).searchParams.get('slug') || '';
    } catch {
      return '';
    }
  }
  return '';
}

function requestOrigin(request) {
  const headers = (request && request.headers) || {};
  const host = String(headers['x-forwarded-host'] || headers.host || '').split(',')[0].trim();
  const proto = String(headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  if (!host || !/^[A-Za-z0-9.-]+(?::\d+)?$/.test(host)) return CANONICAL_ORIGIN;
  if (proto !== 'https' && proto !== 'http') return CANONICAL_ORIGIN;
  return `${proto}://${host}`;
}

function httpsOrigin(value) {
  try {
    const url = new URL(String(value || ''));
    if (url.protocol !== 'https:') return '';
    if (url.username || url.password) return '';
    return url.origin;
  } catch {
    return '';
  }
}

function formatWhen(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function formatFee(amount) {
  const number = Number(amount) || 0;
  if (number <= 0) return '참가비 없음';
  return `참가비 ${number.toLocaleString('ko-KR')}원`;
}

function publicView(event) {
  return {
    title: String(event.title || ''),
    description: String(event.description || ''),
    starts_at: event.starts_at || null,
    ends_at: event.ends_at || null,
    location: String(event.location || ''),
    fee_amount: Number(event.fee_amount) || 0,
    contact_phone: String(event.contact_phone || ''),
    registration_deadline: event.registration_deadline || null,
    max_participants: Number(event.max_participants) || 0,
    status: event.status === 'closed' ? 'closed' : 'open',
    registration_count: Number(event.registration_count) || 0,
    registration_open: event.registration_open === true,
  };
}

function clip(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function renderEvent(event, options) {
  const view = publicView(event);
  const origin = options.origin || CANONICAL_ORIGIN;
  const slug = options.slug;
  const pageUrl = `${origin}/e/${slug}`;
  const image = `${origin}${OG_PATH}`;
  const description = clip(view.description, 160) || 'Re;Member 행사 안내문';
  const when = formatWhen(view.starts_at);
  const until = formatWhen(view.ends_at);
  const deadline = formatWhen(view.registration_deadline);
  const phoneDigits = view.contact_phone.replace(/\D/g, '');
  const config = {
    slug,
    supabaseUrl: options.supabaseUrl || '',
    anonKey: options.anonKey || '',
    consentVersion: CONSENT_VERSION,
    feeAmount: view.fee_amount,
    registrationOpen: view.registration_open,
  };
  const facts = [
    when ? `<p>일시 ${escapeHtml(when)}${until ? ` – ${escapeHtml(until)}` : ''}</p>` : '',
    view.location ? `<p>장소 ${escapeHtml(view.location)}</p>` : '',
    `<p>${escapeHtml(formatFee(view.fee_amount))}</p>`,
    capacityBlock(view.registration_count, view.max_participants),
    deadline ? `<p>신청 마감 ${escapeHtml(deadline)}</p>` : '',
    view.contact_phone
      ? `<p>문의 <a href="tel:${escapeHtml(phoneDigits)}">${escapeHtml(view.contact_phone)}</a></p>`
      : '',
  ].join('');
  const form = view.registration_open
    ? `<form id="registrationForm" class="card">
        <h2>참가 신청</h2>
        <label for="applicantName">신청자(보호자) 이름</label>
        <input id="applicantName" name="applicant_name" required maxlength="40" autocomplete="name">
        <label for="applicantPhone">신청자(보호자) 연락처</label>
        <input id="applicantPhone" name="applicant_phone" required maxlength="20" inputmode="tel" autocomplete="tel">
        <label class="check" for="sameAsApplicant"><input id="sameAsApplicant" type="checkbox"><span>참가자가 신청자(보호자)와 같습니다</span></label>
        <label for="participantName">참가자 이름</label>
        <input id="participantName" name="participant_name" required maxlength="40" autocomplete="name">
        <label for="affiliation">소속 (선택)</label>
        <input id="affiliation" name="affiliation" maxlength="80">
        <label class="check" for="attending"><input id="attending" type="checkbox" checked><span>참석합니다</span></label>
        <label for="note">특이사항 (선택)</label>
        <textarea id="note" name="note" maxlength="500"></textarea>
        <p class="muted">${escapeHtml(NOTE_GUIDANCE)}</p>
        <label class="check" for="under14"><input id="under14" type="checkbox"><span>${escapeHtml(UNDER14_COPY)}</span></label>
        ${consentBlock()}
        <div class="hp" aria-hidden="true">
          <label for="website">Website</label>
          <input id="website" name="website" tabindex="-1" autocomplete="off">
        </div>
        <p id="formError" class="error" hidden></p>
        <button type="submit">신청하기</button>
      </form>
      <section id="registrationSuccess" class="card" hidden>
        <h2>신청이 완료되었습니다</h2>
        <p>입금 계좌</p>
        <p id="bankAccount"></p>
        <button type="button" id="copyAccount">복사</button>
        ${view.fee_amount > 0 ? '<button type="button" id="reportFee" class="secondary">입금 신고</button>' : ''}
      </section>`
    : '<p class="card">신청이 마감되었습니다.</p>';

  return pageShell(view.title || '행사 안내문', {
    head: `<meta name="description" content="${escapeHtml(description)}">
  <meta property="og:title" content="${escapeHtml(view.title || '행사 안내문')}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${escapeHtml(image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:url" content="${escapeHtml(pageUrl)}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="ko_KR">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(view.title || '행사 안내문')}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(image)}">`,
    body: `<article class="letter"><p class="eyebrow">행사 안내</p><h1>${escapeHtml(view.title)}</h1>
      <div class="desc">${escapeHtml(view.description)}</div><div class="facts">${facts}</div></article>
      ${form}`,
    script: `<script src="/js/event-demo.js"></script>
<script>window.EVENT_PAGE = ${safeJson(config)};</script>
${capacityClientScript('live')}
<script>
(function () {
  var page = window.EVENT_PAGE || {};
  var form = document.getElementById('registrationForm');
  var success = document.getElementById('registrationSuccess');
  var errorEl = document.getElementById('formError');
  var pending = null;
  function showError(message) {
    if (!errorEl) return;
    errorEl.hidden = false;
    errorEl.textContent = message;
  }
  function showSuccess(payload) {
    if (form) form.hidden = true;
    if (success) success.hidden = false;
    var account = document.getElementById('bankAccount');
    if (account) account.textContent = payload && payload.bank_account ? payload.bank_account : '';
  }
  function send(body) {
    if (!page.supabaseUrl || !page.anonKey) {
      showError('신청 기능이 준비되지 않았습니다.');
      return;
    }
    fetch(page.supabaseUrl + '/functions/v1/event-register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: page.anonKey,
        authorization: 'Bearer ' + page.anonKey
      },
      body: JSON.stringify(body)
    }).then(function (response) {
      return response.json().then(function (payload) {
        return { ok: response.ok, payload: payload };
      });
    }).then(function (result) {
      if (!result.ok || !result.payload || result.payload.ok !== true) {
        showError('신청을 접수하지 못했습니다. 내용을 확인한 뒤 다시 시도해 주세요.');
        return;
      }
      showSuccess(result.payload);
      if (window.EVENT_CAPACITY && typeof window.EVENT_CAPACITY.refreshNow === 'function') {
        window.EVENT_CAPACITY.refreshNow();
      }
    }).catch(function () {
      showError('신청을 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    });
  }
  if (form) {
    var same = document.getElementById('sameAsApplicant');
    if (same) {
      same.addEventListener('change', function () {
        if (!same.checked) return;
        document.getElementById('participantName').value = document.getElementById('applicantName').value;
      });
    }
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (errorEl) errorEl.hidden = true;
      if (same && same.checked) {
        document.getElementById('participantName').value = document.getElementById('applicantName').value;
      }
      if (!document.getElementById('consent').checked) {
        showError('개인정보 수집·이용에 동의해 주세요.');
        return;
      }
      var idem = pending && pending.idempotency_key
        ? pending.idempotency_key
        : (window.crypto && crypto.randomUUID ? crypto.randomUUID() : ('idem' + Date.now()));
      pending = {
        slug: page.slug,
        applicant_name: document.getElementById('applicantName').value,
        applicant_phone: document.getElementById('applicantPhone').value,
        participant_name: document.getElementById('participantName').value,
        affiliation: document.getElementById('affiliation').value,
        note: document.getElementById('note').value,
        attending: document.getElementById('attending').checked,
        is_under_14_guardian_confirmed: document.getElementById('under14').checked,
        fee_paid_reported: false,
        idempotency_key: idem,
        consent: true,
        consent_version: page.consentVersion,
        website: document.getElementById('website').value
      };
      send(pending);
    });
  }
  var copy = document.getElementById('copyAccount');
  if (copy) {
    copy.addEventListener('click', function () {
      var text = (document.getElementById('bankAccount') || {}).textContent || '';
      if (!text || !navigator.clipboard) return;
      navigator.clipboard.writeText(text).catch(function () {});
    });
  }
  var report = document.getElementById('reportFee');
  if (report) {
    report.addEventListener('click', function () {
      if (!pending) return;
      pending.fee_paid_reported = true;
      send(pending);
    });
  }
})();
</script>`,
  });
}

async function fetchPublicEvent(env, fetchImpl, slug) {
  const base = httpsOrigin(env.SUPABASE_URL);
  const anonKey = String(env.SUPABASE_ANON_KEY || '');
  if (!base || !anonKey || anonKey === String(env.SUPABASE_SERVICE_ROLE_KEY || '')) {
    return { unavailable: true };
  }
  const response = await fetchImpl(`${base}/rest/v1/rpc/get_public_event`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      authorization: `Bearer ${anonKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ p_slug: slug }),
  });
  if (!response || !response.ok) return { unavailable: true };
  const payload = await response.json();
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { missing: true };
  return { event: payload };
}

async function handleEventPage(request, deps) {
  const env = (deps && deps.env) || process.env;
  if (isPublicDemoRequest(request || {})) {
    return htmlResult(200, renderDemo(queryValue(request || {}, 'done') === '1'));
  }
  if (env.EVENTS_ENABLED !== 'true') {
    return htmlResult(503, renderClosed());
  }

  const method = String((request && request.method) || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return htmlResult(405, renderClosed());
  }

  const slug = requestSlug(request || {});
  if (!/^[a-f0-9]{10,64}$/.test(slug)) {
    return htmlResult(404, renderMissing());
  }

  const fetchImpl = (deps && deps.fetch) || globalThis.fetch;
  let loaded;
  try {
    loaded = await fetchPublicEvent(env, fetchImpl, slug);
  } catch {
    return htmlResult(503, renderClosed());
  }
  if (!loaded || loaded.unavailable) return htmlResult(503, renderClosed());
  if (loaded.missing || !loaded.event) return htmlResult(404, renderMissing());

  const anonKey = String(env.SUPABASE_ANON_KEY || '');
  const body = renderEvent(loaded.event, {
    slug,
    origin: requestOrigin(request || {}),
    supabaseUrl: httpsOrigin(env.SUPABASE_URL),
    anonKey: anonKey === String(env.SUPABASE_SERVICE_ROLE_KEY || '') ? '' : anonKey,
  });
  return htmlResult(200, body);
}

async function vercelHandler(req, res) {
  const result = await handleEventPage({
    method: req.method,
    url: req.url,
    query: req.query,
    headers: req.headers,
  }, { env: process.env, fetch: globalThis.fetch });
  res.statusCode = result.status;
  for (const [key, value] of Object.entries(result.headers)) res.setHeader(key, value);
  res.end(result.body);
}

module.exports = vercelHandler;
module.exports.handleEventPage = handleEventPage;
module.exports.NOTE_GUIDANCE = NOTE_GUIDANCE;
module.exports.UNDER14_COPY = UNDER14_COPY;
module.exports.CONSENT_LABEL = CONSENT_LABEL;
module.exports.CONSENT_ROLES = CONSENT_ROLES;
module.exports.CONSENT_FIELDS = CONSENT_FIELDS;
module.exports.CONSENT_PURPOSE = CONSENT_PURPOSE;
module.exports.CONSENT_RETENTION = CONSENT_RETENTION;
module.exports.CONSENT_BACKUP_NOTE = CONSENT_BACKUP_NOTE;
module.exports.SHOW_BACKUP_RETENTION = SHOW_BACKUP_RETENTION;
module.exports.CONSENT_OVERSEAS = CONSENT_OVERSEAS;
module.exports.CONSENT_REFUSAL = CONSENT_REFUSAL;
module.exports.CONSENT_VERSION = CONSENT_VERSION;
