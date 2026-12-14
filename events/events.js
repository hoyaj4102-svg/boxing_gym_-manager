(function () {
  var disabledPanel = document.getElementById('eventsDisabled');
  var gate = document.getElementById('eventsGate');
  var app = document.getElementById('eventsApp');
  var feature = window.REMEMBER_EVENTS || { eventsEnabled: false };

  function byId(id) {
    return document.getElementById(id);
  }

  function mountCoachDemo() {
    var demoApi = window.RememberEventDemo;
    var sample = demoApi.sample;
    if (disabledPanel) disabledPanel.hidden = true;
    if (gate) gate.hidden = true;
    if (app) app.hidden = false;
    var header = byId('eventsAppHeader');
    if (header) header.hidden = false;
    var banner = byId('eventsDemoBanner');
    if (banner) banner.hidden = false;
    byId('eventFormTitle').textContent = '행사 만들기';
    byId('eventTitle').value = sample.title;
    byId('eventDescription').value = sample.description;
    byId('eventStarts').value = sample.when;
    byId('eventEnds').value = '';
    byId('eventLocation').value = sample.location;
    byId('eventDeadline').value = '';
    byId('eventFee').value = '';
    byId('eventCapacity').value = String(sample.capacity);
    byId('eventAccount').value = sample.bankLine;
    byId('eventContact').value = sample.phone;
    byId('eventSave').disabled = true;
    byId('eventReset').disabled = true;
    byId('eventForm').addEventListener('submit', function (event) {
      event.preventDefault();
      byId('eventStatus').textContent = '미리보기에서는 저장하지 않습니다.';
    });

    var note = byId('eventsOwnerNote');
    if (note) note.hidden = true;
    var heading = byId('eventsPageHeading');
    if (heading) heading.hidden = true;
    var listPanel = byId('eventListPanel');
    if (listPanel) listPanel.hidden = true;
    var summary = byId('eventsDemoSummary');
    if (summary) summary.hidden = false;
    var actions = byId('eventsDemoActions');
    if (actions) actions.hidden = false;
    var status = demoApi.capacityStatus(sample.signedUp, sample.capacity);
    byId('eventsDemoGym').textContent = sample.gym;
    byId('eventsDemoTitle').textContent = sample.title;
    byId('eventsDemoWhen').textContent = sample.when;
    byId('eventsDemoPlace').textContent = '장소 ' + sample.location;
    byId('eventsDemoCapacity').textContent = status.text;
    var track = byId('eventsDemoCapacityTrack');
    var bar = byId('eventsDemoCapacityBar');
    if (track) {
      track.setAttribute('aria-valuenow', String(status.percent));
      track.className = status.full ? 'capacity-track full' : 'capacity-track';
    }
    if (bar) bar.style.width = status.percent + '%';

    var registrations = byId('registrationPanel');
    if (registrations) registrations.hidden = true;

    var shareButton = byId('eventsDemoShare');
    if (shareButton) {
      shareButton.addEventListener('click', function () {
        demoApi.shareMemberLink({
          origin: location.origin,
          hostname: location.hostname,
          title: sample.title,
          share: navigator.share ? function (payload) { return navigator.share(payload); } : null,
          clipboard: navigator.clipboard
        }).then(function (result) {
          if (result !== 'copied') return;
          var toast = byId('eventsShareToast');
          if (!toast) return;
          toast.hidden = false;
          toast.textContent = '링크를 복사했어요';
        });
      });
    }
  }

  if (window.RememberEventDemo && window.RememberEventDemo.allows(location.hostname, location.search)) {
    mountCoachDemo();
    return;
  }

  if (feature.eventsEnabled !== true) {
    if (disabledPanel) disabledPanel.hidden = false;
    return;
  }
  if (disabledPanel) disabledPanel.hidden = true;

  var supaConfig = window.SWEAT_MANAGER_SUPABASE || {};
  if (!supaConfig.url || !supaConfig.anonKey) {
    if (gate) gate.hidden = false;
    return;
  }

  var client = null;

  var editingId = '';
  var registrations = [];
  var activeEventId = '';

  function setStatus(message) {
    byId('eventStatus').textContent = message || '';
  }

  function seoulLocalToIso(value) {
    if (!value) return null;
    var trimmed = String(value).trim().replace(' ', 'T');
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return trimmed + ':00+09:00';
    return null;
  }

  function isoToLocal(value) {
    if (!value) return '';
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    var parts = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).format(date);
    return parts.replace('T', ' ');
  }

  function readForm() {
    return {
      title: byId('eventTitle').value.trim(),
      description: byId('eventDescription').value,
      starts_at: seoulLocalToIso(byId('eventStarts').value),
      ends_at: seoulLocalToIso(byId('eventEnds').value),
      location: byId('eventLocation').value.trim(),
      registration_deadline: seoulLocalToIso(byId('eventDeadline').value),
      fee_amount: Number(byId('eventFee').value || 0),
      max_participants: Number(byId('eventCapacity').value || 500),
      bank_account: byId('eventAccount').value.trim(),
      contact_phone: byId('eventContact').value.trim()
    };
  }

  function fillForm(event) {
    editingId = event && event.id ? event.id : '';
    byId('eventFormTitle').textContent = editingId ? '행사 수정' : '행사 만들기';
    byId('eventTitle').value = event ? event.title || '' : '';
    byId('eventDescription').value = event ? event.description || '' : '';
    byId('eventStarts').value = event ? isoToLocal(event.starts_at) : '';
    byId('eventEnds').value = event ? isoToLocal(event.ends_at) : '';
    byId('eventLocation').value = event ? event.location || '' : '';
    byId('eventDeadline').value = event ? isoToLocal(event.registration_deadline) : '';
    byId('eventFee').value = event ? event.fee_amount || 0 : 0;
    byId('eventCapacity').value = event ? event.max_participants || 500 : 500;
    byId('eventAccount').value = event ? event.bank_account || '' : '';
    byId('eventContact').value = event ? event.contact_phone || '' : '';
  }

  function textCell(value) {
    var cell = document.createElement('td');
    cell.textContent = value == null ? '' : String(value);
    return cell;
  }

  function renderEvents(events) {
    var list = byId('eventList');
    list.replaceChildren();
    if (!events.length) {
      var empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = '아직 행사가 없습니다.';
      list.appendChild(empty);
      return;
    }
    var table = document.createElement('table');
    table.className = 'event-list';
    events.forEach(function (event) {
      var row = document.createElement('tr');
      row.appendChild(textCell(event.title));
      row.appendChild(textCell(event.status === 'closed' ? '마감' : '접수중'));
      var actions = document.createElement('td');
      var open = document.createElement('button');
      open.type = 'button';
      open.className = 'ghost';
      open.textContent = '신청 목록';
      open.addEventListener('click', function () { loadRegistrations(event); });
      var copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'ghost';
      copy.textContent = '링크 복사';
      copy.addEventListener('click', function () { copyLink(event.slug); });
      var edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'ghost';
      edit.textContent = '수정';
      edit.addEventListener('click', function () { fillForm(event); });
      var close = document.createElement('button');
      close.type = 'button';
      close.className = 'ghost';
      close.textContent = event.status === 'closed' ? '다시 열기' : '마감';
      close.addEventListener('click', function () { setStatusValue(event, event.status === 'closed' ? 'open' : 'closed'); });
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'danger';
      remove.textContent = '삭제';
      remove.addEventListener('click', function () { deleteEvent(event); });
      actions.append(open, copy, edit, close, remove);
      row.appendChild(actions);
      table.appendChild(row);
    });
    list.appendChild(table);
  }

  async function loadEvents() {
    var result = await client.from('gym_events').select('id,slug,title,description,status,starts_at,ends_at,location,fee_amount,bank_account,contact_phone,registration_deadline,max_participants').order('starts_at', { ascending: false });
    if (result.error) {
      setStatus('행사 목록을 불러오지 못했습니다.');
      return;
    }
    renderEvents(result.data || []);
  }

  function renderRegistrations() {
    var body = byId('registrationRows');
    body.replaceChildren();
    registrations.forEach(function (row) {
      var tr = document.createElement('tr');
      tr.appendChild(textCell(row.applicant_name));
      tr.appendChild(textCell(row.applicant_phone));
      tr.appendChild(textCell(row.participant_name));
      tr.appendChild(textCell(row.affiliation));
      tr.appendChild(textCell(row.note));
      tr.appendChild(textCell(row.fee_paid_reported ? '신고' : ''));
      var confirmCell = document.createElement('td');
      var toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'ghost';
      toggle.textContent = row.fee_paid_confirmed ? '확인됨' : '확인';
      toggle.addEventListener('click', function () { confirmFee(row); });
      confirmCell.appendChild(toggle);
      tr.appendChild(confirmCell);
      var removeCell = document.createElement('td');
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'danger';
      remove.textContent = '삭제';
      remove.addEventListener('click', function () { deleteRegistration(row); });
      removeCell.appendChild(remove);
      tr.appendChild(removeCell);
      body.appendChild(tr);
    });
  }

  async function loadRegistrations(event) {
    activeEventId = event.id;
    byId('registrationPanel').hidden = false;
    byId('registrationTitle').textContent = event.title + ' 신청 목록';
    var result = await client.from('gym_event_registrations').select('id,applicant_name,applicant_phone,participant_name,affiliation,attending,note,is_under_14_guardian_confirmed,fee_paid_reported,fee_paid_confirmed,created_at').eq('event_id', event.id).order('created_at', { ascending: true });
    if (result.error) {
      setStatus('신청 목록을 불러오지 못했습니다.');
      return;
    }
    registrations = result.data || [];
    renderRegistrations();
  }

  async function copyLink(slug) {
    var url = window.location.origin + '/e/' + slug;
    try {
      await navigator.clipboard.writeText(url);
      setStatus('공개 링크를 복사했습니다.');
    } catch (error) {
      setStatus(url);
    }
  }

  async function saveEvent(event) {
    event.preventDefault();
    var payload = readForm();
    if (!payload.starts_at) {
      setStatus('시작 일시는 2026-12-20 10:00 형식으로 입력해 주세요.');
      return;
    }
    if (byId('eventEnds').value.trim() && !payload.ends_at) {
      setStatus('종료 일시는 2026-12-20 13:00 형식으로 입력해 주세요.');
      return;
    }
    if (byId('eventDeadline').value.trim() && !payload.registration_deadline) {
      setStatus('신청 마감은 2026-12-19 18:00 형식으로 입력해 주세요.');
      return;
    }
    var result = editingId
      ? await client.from('gym_events').update(payload).eq('id', editingId).select('id,slug').single()
      : await client.from('gym_events').insert(payload).select('id,slug').single();
    if (result.error) {
      setStatus('저장하지 못했습니다. 입력값을 확인해 주세요.');
      return;
    }
    setStatus('저장했습니다. 공개 주소 /e/' + result.data.slug);
    fillForm(null);
    await loadEvents();
  }

  async function setStatusValue(event, status) {
    var result = await client.from('gym_events').update({ status: status }).eq('id', event.id);
    if (result.error) {
      setStatus('상태를 바꾸지 못했습니다.');
      return;
    }
    await loadEvents();
  }

  async function deleteEvent(event) {
    if (!window.confirm('이 행사와 신청 목록을 삭제할까요?')) return;
    var result = await client.from('gym_events').delete().eq('id', event.id);
    if (result.error) {
      setStatus('삭제하지 못했습니다.');
      return;
    }
    if (activeEventId === event.id) {
      activeEventId = '';
      registrations = [];
      byId('registrationPanel').hidden = true;
    }
    await loadEvents();
  }

  async function confirmFee(row) {
    var result = await client.rpc('confirm_gym_event_fee_paid', {
      p_registration_id: row.id,
      p_confirmed: !row.fee_paid_confirmed
    });
    if (result.error) {
      setStatus('입금 확인을 저장하지 못했습니다.');
      return;
    }
    row.fee_paid_confirmed = !row.fee_paid_confirmed;
    renderRegistrations();
  }

  async function deleteRegistration(row) {
    if (!window.confirm('이 신청을 삭제할까요?')) return;
    var result = await client.from('gym_event_registrations').delete().eq('id', row.id);
    if (result.error) {
      setStatus('신청을 삭제하지 못했습니다.');
      return;
    }
    registrations = registrations.filter(function (item) { return item.id !== row.id; });
    renderRegistrations();
  }

  function exportCsv() {
    var csvApi = window.RememberEventCsv;
    if (!csvApi) return;
    var blob = new Blob([csvApi.buildRegistrations(registrations)], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'event-registrations.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  function whenSupabaseReady(callback) {
    if (window.supabase && window.supabase.createClient) {
      callback();
      return;
    }
    var script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
    script.onload = callback;
    document.head.appendChild(script);
  }

  whenSupabaseReady(function () {
    client = window.supabase.createClient(supaConfig.url, supaConfig.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });
    client.auth.getSession().then(function (result) {
      var session = result.data && result.data.session;
      if (!session) {
        gate.hidden = false;
        return;
      }
      app.hidden = false;
      byId('eventForm').addEventListener('submit', saveEvent);
      byId('eventReset').addEventListener('click', function () { fillForm(null); });
      byId('exportCsv').addEventListener('click', exportCsv);
      loadEvents();
    });
  });
})();
