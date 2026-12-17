-- Synthetic event-notice checks. This script rolls back.
-- Ids are generated here. No production row is read or written.

begin;

create temp table p1_33_results (
  test_name text primary key,
  status text not null check (status in ('PASS', 'FAIL')),
  detail text not null
) on commit drop;

create or replace function pg_temp.p1_33_expect(p_name text, p_ok boolean, p_detail text)
returns void
language sql
as $$
  insert into p1_33_results (test_name, status, detail)
  values (
    p_name,
    case when p_ok then 'PASS' else 'FAIL' end,
    coalesce(p_detail, '')
  );
$$;

create or replace function pg_temp.p1_33_call_error(p_role text, p_sql text)
returns text
language plpgsql
as $$
begin
  execute format('set local role %I', p_role);
  execute p_sql;
  execute 'reset role';
  return 'call returned';
exception when others then
  execute 'reset role';
  return sqlerrm;
end;
$$;

create or replace function pg_temp.p1_33_user(p_user uuid, p_label text)
returns void
language plpgsql
as $$
begin
  insert into auth.users (
    id,
    aud,
    role,
    email,
    raw_app_meta_data,
    raw_user_meta_data
  ) values (
    p_user,
    'authenticated',
    'authenticated',
    p_label,
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'gym_name', p_label,
      'owner_name', p_label,
      'phone', '',
      'locale', 'ko'
    )
  );
end;
$$;

revoke all on function pg_temp.p1_33_expect(text, boolean, text) from public;
revoke all on function pg_temp.p1_33_call_error(text, text) from public;
revoke all on function pg_temp.p1_33_user(uuid, text) from public;

-- DEC-218: server-side switch. Default OFF, then ON. Gym and applicant
-- values below are synthetic.
do $$
declare
  v_user uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_gym uuid;
  v_event uuid;
  v_slug text;
  v_reg uuid;
  v_public jsonb;
  v_seen integer;
  v_regs integer;
  v_changed integer;
  v_deleted integer;
  v_reg_deleted integer;
  v_error text;
begin
  perform pg_temp.p1_33_expect(
    'switch defaults to off and only the owner can change it',
    public.gym_events_enabled() = false
      and (select count(*) from private.gym_event_settings) = 1
      and has_table_privilege('anon', 'private.gym_event_settings', 'SELECT') = false
      and has_table_privilege('authenticated', 'private.gym_event_settings', 'SELECT') = false
      and has_table_privilege('authenticated', 'private.gym_event_settings', 'UPDATE') = false
      and has_table_privilege('service_role', 'private.gym_event_settings', 'UPDATE') = false
      and has_function_privilege('anon', 'public.gym_events_enabled()', 'EXECUTE') = false,
    coalesce(public.gym_events_enabled()::text, 'null')
  );

  perform pg_temp.p1_33_user(v_user, 'switch-owner');
  perform pg_temp.p1_33_user(v_other, 'switch-other');
  select gym_id into v_gym from public.profiles where id = v_user;

  insert into public.gym_events (gym_id, title, starts_at, ends_at, fee_amount, bank_account)
  values (v_gym, '스위치 행사', timestamptz '2027-03-01 10:00:00+09', timestamptz '2027-03-01 12:00:00+09', 1000, 'SWITCH-ACCOUNT')
  returning id, slug into v_event, v_slug;

  insert into public.gym_event_registrations (
    event_id, gym_id, applicant_name, applicant_phone, participant_name,
    phone_key, name_key, idempotency_key, consent_version, consented_at
  ) values (
    v_event, v_gym, '가짜신청', '010-0000-0000', '가짜참가',
    '01000000000', '가짜참가', 'switch-test-0001', 'event-registration-2026-12-13', pg_catalog.now()
  ) returning id into v_reg;

  execute 'set local role anon';
  execute 'select public.get_public_event($1)' into v_public using v_slug;
  execute 'reset role';
  perform pg_temp.p1_33_expect(
    'switch off: anon public lookup returns nothing',
    v_public is null,
    coalesce(v_public::text, 'null')
  );

  v_error := pg_temp.p1_33_call_error('anon', 'select public.gym_events_enabled()');
  perform pg_temp.p1_33_expect(
    'anon cannot call the switch reader',
    v_error ilike 'permission denied%',
    v_error
  );

  perform set_config('request.jwt.claim.sub', v_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
  select count(*) into v_seen from public.gym_events;
  select count(*) into v_regs from public.gym_event_registrations;
  update public.gym_events set title = '바뀐 제목' where id = v_event;
  get diagnostics v_changed = row_count;
  delete from public.gym_event_registrations where id = v_reg;
  get diagnostics v_reg_deleted = row_count;
  delete from public.gym_events where id = v_event;
  get diagnostics v_deleted = row_count;
  execute 'reset role';
  perform pg_temp.p1_33_expect(
    'switch off: owner cannot read update or delete events or signups',
    v_seen = 0 and v_regs = 0 and v_changed = 0 and v_reg_deleted = 0 and v_deleted = 0
      and exists (select 1 from public.gym_events where id = v_event and title = '스위치 행사')
      and exists (select 1 from public.gym_event_registrations where id = v_reg),
    v_seen || '/' || v_regs || '/' || v_changed || '/' || v_reg_deleted || '/' || v_deleted
  );

  v_error := pg_temp.p1_33_call_error(
    'authenticated',
    $q$insert into public.gym_events (title, starts_at) values ('꺼진 상태 행사', timestamptz '2027-03-02 10:00:00+09')$q$
  );
  perform pg_temp.p1_33_expect(
    'switch off: owner cannot create an event',
    v_error ilike '%row-level security%'
      and not exists (select 1 from public.gym_events where title = '꺼진 상태 행사'),
    v_error
  );

  v_error := pg_temp.p1_33_call_error(
    'authenticated',
    format('select public.confirm_gym_event_fee_paid(%L::uuid, true)', v_reg)
  );
  perform pg_temp.p1_33_expect(
    'switch off: deposit confirmation refuses',
    v_error = 'EVENTS_DISABLED'
      and exists (select 1 from public.gym_event_registrations where id = v_reg and fee_paid_confirmed = false),
    v_error
  );

  v_error := pg_temp.p1_33_call_error(
    'service_role',
    format(
      'select public.submit_gym_event_registration(%L, %L, %L, %L, %L, %L, true, false, false, %L, %L)',
      v_slug, '꺼짐신청', '010-1234-0000', '꺼짐참가', '', '', 'switch-test-0002', 'event-registration-2026-12-13'
    )
  );
  perform pg_temp.p1_33_expect(
    'switch off: registration refuses',
    v_error = 'EVENTS_DISABLED'
      and (select count(*) from public.gym_event_registrations where event_id = v_event) = 1,
    v_error
  );

  update private.gym_event_settings set events_enabled = true, updated_at = pg_catalog.now() where id;

  execute 'set local role anon';
  execute 'select public.get_public_event($1)' into v_public using v_slug;
  execute 'reset role';
  perform pg_temp.p1_33_expect(
    'switch on: anon public lookup returns the notice without the account',
    v_public->>'title' = '스위치 행사'
      and (v_public->>'registration_count')::integer = 1
      and position('SWITCH-ACCOUNT' in v_public::text) = 0,
    coalesce(v_public::text, 'null')
  );

  perform set_config('request.jwt.claim.sub', v_user::text, true);
  execute 'set local role authenticated';
  select count(*) into v_seen from public.gym_events where id = v_event;
  select count(*) into v_regs from public.gym_event_registrations where id = v_reg;
  update public.gym_events set title = '켜진 제목' where id = v_event;
  get diagnostics v_changed = row_count;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', v_other::text, true);
  execute 'set local role authenticated';
  select count(*) into v_deleted from public.gym_events where id = v_event;
  execute 'reset role';
  perform pg_temp.p1_33_expect(
    'switch on: owner reads and updates own event, another gym still sees nothing',
    v_seen = 1 and v_regs = 1 and v_changed = 1 and v_deleted = 0,
    v_seen || '/' || v_regs || '/' || v_changed || '/' || v_deleted
  );

  perform set_config('request.jwt.claim.sub', v_user::text, true);
  v_error := pg_temp.p1_33_call_error(
    'authenticated',
    format('select public.confirm_gym_event_fee_paid(%L::uuid, true)', v_reg)
  );
  perform pg_temp.p1_33_expect(
    'switch on: owner can confirm a deposit',
    v_error = 'call returned'
      and exists (select 1 from public.gym_event_registrations where id = v_reg and fee_paid_confirmed = true),
    v_error
  );

  delete from public.gym_events where id = v_event;
  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

do $$
declare
  v_user_a uuid := gen_random_uuid();
  v_user_b uuid := gen_random_uuid();
  v_gym_a uuid;
  v_gym_b uuid;
  v_event_a uuid;
  v_event_keep uuid;
  v_slug text;
  v_slug_keep text;
  v_public jsonb;
  v_submit jsonb;
  v_replay jsonb;
  v_confirm jsonb;
  v_purge jsonb;
  v_count integer;
  v_kept integer;
  v_regs integer;
  v_buckets integer;
  v_phone text;
  v_reported boolean;
  v_under boolean;
  v_seen integer;
  v_deleted integer;
  v_allowed boolean;
  v_error text;
  v_source text;
  v_gyms_before integer;
  v_definer_path boolean;
begin
  perform pg_temp.p1_33_user(v_user_a, 'event-owner-a');
  perform pg_temp.p1_33_user(v_user_b, 'event-owner-b');

  select gym_id into v_gym_a from public.profiles where id = v_user_a;
  select gym_id into v_gym_b from public.profiles where id = v_user_b;
  select count(*) into v_gyms_before from public.gyms;

  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  execute 'set local role authenticated';
  insert into public.gym_events (
    title,
    starts_at,
    ends_at,
    location,
    fee_amount,
    bank_account,
    contact_phone,
    description,
    max_participants,
    slug
  ) values (
    '봄 스파링',
    timestamptz '2026-12-20 10:00:00+09',
    timestamptz '2026-12-20 13:00:00+09',
    '본관',
    30000,
    'KB-DEC194-778899',
    '010-1111-2222',
    '스파링 데이',
    2,
    'client-picked'
  )
  returning id, slug into v_event_a, v_slug;
  execute 'reset role';

  perform pg_temp.p1_33_expect(
    'insert assigns a cryptographic slug and a 30 day purge',
    v_slug ~ '^[a-f0-9]{32}$'
      and v_slug <> 'client-picked'
      and exists (
        select 1
        from public.gym_events
        where id = v_event_a
          and gym_id = v_gym_a
          and purge_after = timestamptz '2026-12-20 13:00:00+09' + interval '30 days'
          and bank_account = 'KB-DEC194-778899'
      ),
    coalesce(v_slug, 'missing')
  );

  v_public := public.get_public_event(v_slug);
  v_source := pg_get_functiondef('public.get_public_event(text)'::regprocedure);
  perform pg_temp.p1_33_expect(
    'public event omits bank account gym id and applicant data',
    v_public->>'title' = '봄 스파링'
      and (v_public->>'fee_amount')::integer = 30000
      and (v_public->>'registration_count')::integer = 0
      and (v_public->>'registration_open')::boolean = true
      and v_public->>'contact_phone' = '010-1111-2222'
      and not (v_public ? 'bank_account')
      and not (v_public ? 'gym_id')
      and not (v_public ? 'applicant_name')
      and not (v_public ? 'applicant_phone')
      and position('KB-DEC194-778899' in v_public::text) = 0
      and position('bank_account' in v_source) = 0
      and position(v_gym_a::text in v_public::text) = 0,
    coalesce(v_public::text, 'null')
  );

  perform pg_temp.p1_33_expect(
    'anon has no table privileges and execute only on the public reader',
    has_table_privilege('anon', 'public.gym_events', 'SELECT') = false
      and has_table_privilege('anon', 'public.gym_events', 'INSERT') = false
      and has_table_privilege('anon', 'public.gym_event_registrations', 'SELECT') = false
      and has_table_privilege('anon', 'public.gym_event_registrations', 'INSERT') = false
      and has_table_privilege('anon', 'public.gym_event_rate_buckets', 'SELECT') = false
      and has_table_privilege('authenticated', 'public.gym_events', 'INSERT') = true
      and has_table_privilege('authenticated', 'public.gym_events', 'UPDATE') = true
      and has_table_privilege('authenticated', 'public.gym_events', 'DELETE') = true
      and has_table_privilege('authenticated', 'public.gym_event_registrations', 'SELECT') = true
      and has_table_privilege('authenticated', 'public.gym_event_registrations', 'DELETE') = true
      and has_table_privilege('authenticated', 'public.gym_event_registrations', 'INSERT') = false
      and has_table_privilege('authenticated', 'public.gym_event_registrations', 'UPDATE') = false
      and has_table_privilege('service_role', 'public.gym_events', 'SELECT') = false
      and has_table_privilege('service_role', 'public.gym_event_registrations', 'UPDATE') = false
      and has_function_privilege('anon', 'public.get_public_event(text)', 'EXECUTE') = true
      and has_function_privilege('authenticated', 'public.get_public_event(text)', 'EXECUTE') = false
      and has_function_privilege('anon', 'public.submit_gym_event_registration(text, text, text, text, text, text, boolean, boolean, boolean, text, text)', 'EXECUTE') = false
      and has_function_privilege('authenticated', 'public.submit_gym_event_registration(text, text, text, text, text, text, boolean, boolean, boolean, text, text)', 'EXECUTE') = false
      and has_function_privilege('service_role', 'public.submit_gym_event_registration(text, text, text, text, text, text, boolean, boolean, boolean, text, text)', 'EXECUTE') = true
      and has_function_privilege('anon', 'public.check_gym_event_rate_limit(text, integer, integer)', 'EXECUTE') = false
      and has_function_privilege('service_role', 'public.check_gym_event_rate_limit(text, integer, integer)', 'EXECUTE') = true
      and has_function_privilege('anon', 'public.purge_expired_gym_events()', 'EXECUTE') = false
      and has_function_privilege('authenticated', 'public.purge_expired_gym_events()', 'EXECUTE') = false
      and has_function_privilege('service_role', 'public.purge_expired_gym_events()', 'EXECUTE') = true
      and has_function_privilege('authenticated', 'public.confirm_gym_event_fee_paid(uuid, boolean)', 'EXECUTE') = true
      and has_function_privilege('anon', 'public.confirm_gym_event_fee_paid(uuid, boolean)', 'EXECUTE') = false
      and has_function_privilege('service_role', 'public.confirm_gym_event_fee_paid(uuid, boolean)', 'EXECUTE') = false
      and has_function_privilege('anon', 'public.generate_gym_event_slug()', 'EXECUTE') = false
      and has_function_privilege('public', 'public.get_public_event(text)', 'EXECUTE') = false,
    ''
  );

  select count(*) = 6 and bool_and(cfg = 'search_path=""')
  into v_definer_path
  from (
    select p.proname, unnest(coalesce(p.proconfig, array[]::text[])) as cfg
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'get_public_event',
        'submit_gym_event_registration',
        'check_gym_event_rate_limit',
        'purge_expired_gym_events',
        'confirm_gym_event_fee_paid',
        'gym_events_before_write'
      )
  ) configured
  where cfg like 'search_path=%';

  perform pg_temp.p1_33_expect(
    'definer functions pin an empty search path',
    v_definer_path = true,
    coalesce(v_definer_path::text, 'null')
  );

  v_error := pg_temp.p1_33_call_error('anon', 'select * from public.gym_events');
  perform pg_temp.p1_33_expect(
    'anon cannot read event tables directly',
    v_error ilike 'permission denied%',
    v_error
  );

  perform set_config('request.jwt.claim.sub', v_user_b::text, true);
  execute 'set local role authenticated';
  select count(*) into v_seen from public.gym_events;
  update public.gym_events set title = '다른 체육관' where id = v_event_a;
  get diagnostics v_deleted = row_count;
  delete from public.gym_events where id = v_event_a;
  get diagnostics v_count = row_count;
  execute 'reset role';

  perform pg_temp.p1_33_expect(
    'another gym cannot see or change the event',
    v_seen = 0 and v_deleted = 0 and v_count = 0
      and exists (select 1 from public.gym_events where id = v_event_a and title = '봄 스파링'),
    v_seen::text || '/' || v_deleted::text || '/' || v_count::text
  );

  v_error := pg_temp.p1_33_call_error(
    'anon',
    format('select public.get_public_event(%L)', v_slug)
  );
  perform pg_temp.p1_33_expect(
    'anon can read the public notice',
    v_error = 'call returned',
    v_error
  );

  execute 'set local role service_role';
  v_submit := public.submit_gym_event_registration(
    v_slug,
    '김신청',
    '010-1234-5678',
    '김참가',
    '서울클럽',
    '체험 참가',
    true,
    true,
    false,
    'idem-key-01',
    'event-registration-2026-12-13'
  );
  v_replay := public.submit_gym_event_registration(
    v_slug,
    '김신청',
    '01012345678',
    '김 참가',
    '서울클럽',
    '체험 참가',
    true,
    true,
    true,
    'idem-key-01',
    'event-registration-2026-12-13'
  );
  execute 'reset role';

  select applicant_phone, is_under_14_guardian_confirmed, fee_paid_reported, count(*)
  into v_phone, v_under, v_reported, v_count
  from public.gym_event_registrations
  where event_id = v_event_a
  group by applicant_phone, is_under_14_guardian_confirmed, fee_paid_reported;

  perform pg_temp.p1_33_expect(
    'registration success returns the bank account once',
    (v_submit->>'ok')::boolean = true
      and v_submit->>'bank_account' = 'KB-DEC194-778899'
      and (v_submit->>'replayed')::boolean = false
      and v_replay->>'bank_account' = 'KB-DEC194-778899'
      and (v_replay->>'replayed')::boolean = true
      and (v_replay->>'fee_paid_reported')::boolean = true
      and v_submit->>'registration_id' = v_replay->>'registration_id'
      and v_count = 1
      and v_phone = '010-1234-5678'
      and v_under = true
      and v_reported = true
      and (public.get_public_event(v_slug)->>'registration_count')::integer = 1
      and position('KB-DEC194-778899' in public.get_public_event(v_slug)::text) = 0,
    coalesce(v_submit::text, 'null') || ' / ' || coalesce(v_replay::text, 'null')
  );

  v_error := pg_temp.p1_33_call_error(
    'service_role',
    format(
      $sql$select public.submit_gym_event_registration(%L, '김신청', '010-1234-5678', '김참가', '', '다른 키', true, false, false, 'idem-key-02', 'event-registration-2026-12-13')$sql$,
      v_slug
    )
  );
  perform pg_temp.p1_33_expect(
    'duplicate participant phone is rejected',
    v_error = 'DUPLICATE_REGISTRATION',
    v_error
  );

  v_error := pg_temp.p1_33_call_error(
    'service_role',
    format(
      $sql$select public.submit_gym_event_registration(%L, '박신청', '010-9999-8888', '박참가', '', '알레르기 있음', true, false, false, 'idem-key-03', 'event-registration-2026-12-13')$sql$,
      v_slug
    )
  );
  perform pg_temp.p1_33_expect(
    'health notes are rejected and not stored',
    v_error = 'HEALTH_NOTE_REJECTED'
      and not exists (
        select 1 from public.gym_event_registrations
        where event_id = v_event_a and note like '%알레르기%'
      ),
    v_error
  );

  v_error := pg_temp.p1_33_call_error(
    'service_role',
    format(
      $sql$select public.submit_gym_event_registration(%L, '최신청', '010-2222-3333', '최참가', '', '', true, false, false, 'idem-key-04', 'wrong-version')$sql$,
      v_slug
    )
  );
  perform pg_temp.p1_33_expect(
    'missing or wrong consent is rejected',
    v_error = 'CONSENT_REQUIRED',
    v_error
  );

  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  execute 'set local role authenticated';
  update public.gym_events set status = 'closed' where id = v_event_a;
  execute 'reset role';
  v_error := pg_temp.p1_33_call_error(
    'service_role',
    format(
      $sql$select public.submit_gym_event_registration(%L, '최신청', '010-2222-3333', '최참가', '', '', true, false, false, 'idem-key-05', 'event-registration-2026-12-13')$sql$,
      v_slug
    )
  );
  execute 'set local role authenticated';
  update public.gym_events set status = 'open' where id = v_event_a;
  execute 'reset role';
  perform pg_temp.p1_33_expect(
    'closed events reject registration',
    v_error = 'EVENT_CLOSED',
    v_error
  );

  execute 'set local role service_role';
  perform public.submit_gym_event_registration(
    v_slug,
    '이신청',
    '010-3333-4444',
    '이참가',
    '',
    '',
    true,
    false,
    false,
    'idem-key-06',
    'event-registration-2026-12-13'
  );
  execute 'reset role';
  v_error := pg_temp.p1_33_call_error(
    'service_role',
    format(
      $sql$select public.submit_gym_event_registration(%L, '정신청', '010-5555-6666', '정참가', '', '', true, false, false, 'idem-key-07', 'event-registration-2026-12-13')$sql$,
      v_slug
    )
  );
  perform pg_temp.p1_33_expect(
    'full events reject another registration',
    v_error = 'EVENT_FULL'
      and (select count(*) from public.gym_event_registrations where event_id = v_event_a) = 2,
    v_error
  );

  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  execute 'set local role authenticated';
  v_confirm := public.confirm_gym_event_fee_paid((v_submit->>'registration_id')::uuid, true);
  execute 'reset role';
  v_error := pg_temp.p1_33_call_error(
    'authenticated',
    format(
      'update public.gym_event_registrations set note = %L where id = %L::uuid',
      '직접수정',
      v_submit->>'registration_id'
    )
  );
  perform set_config('request.jwt.claim.sub', v_user_b::text, true);
  v_error := coalesce(v_error, '') || ' | ' || pg_temp.p1_33_call_error(
    'authenticated',
    format(
      'select public.confirm_gym_event_fee_paid(%L::uuid, false)',
      v_submit->>'registration_id'
    )
  );
  perform pg_temp.p1_33_expect(
    'only the owning gym confirms a deposit and cannot update the row',
    (v_confirm->>'fee_paid_confirmed')::boolean = true
      and v_confirm->>'fee_paid_confirmed_at' is not null
      and split_part(v_error, ' | ', 1) ilike 'permission denied%'
      and split_part(v_error, ' | ', 2) = 'NOT_FOUND'
      and exists (
        select 1
        from public.gym_event_registrations
        where id = (v_submit->>'registration_id')::uuid
          and fee_paid_confirmed = true
          and note = '체험 참가'
      ),
    coalesce(v_confirm::text, 'null') || ' / ' || v_error
  );

  perform set_config('request.jwt.claim.sub', v_user_b::text, true);
  execute 'set local role authenticated';
  delete from public.gym_event_registrations where event_id = v_event_a;
  get diagnostics v_deleted = row_count;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  execute 'set local role authenticated';
  delete from public.gym_event_registrations
  where id = (v_replay->>'registration_id')::uuid;
  get diagnostics v_count = row_count;
  execute 'reset role';
  perform pg_temp.p1_33_expect(
    'owners delete only their own registrations',
    v_deleted = 0
      and v_count = 1
      and (select count(*) from public.gym_event_registrations where event_id = v_event_a) = 1,
    v_deleted::text || '/' || v_count::text
  );

  execute 'set local role service_role';
  v_allowed := public.check_gym_event_rate_limit(repeat('ab', 32), 2, 3600);
  v_allowed := public.check_gym_event_rate_limit(repeat('ab', 32), 2, 3600) and v_allowed;
  v_allowed := public.check_gym_event_rate_limit(repeat('ab', 32), 2, 3600) and v_allowed;
  execute 'reset role';
  v_error := pg_temp.p1_33_call_error(
    'service_role',
    'select public.check_gym_event_rate_limit(''203.0.113.10'', 2, 60)'
  );
  perform pg_temp.p1_33_expect(
    'rate limit stores only a hash and blocks the third hit',
    v_allowed = false
      and v_error = 'INVALID_BUCKET'
      and not exists (
        select 1 from public.gym_event_rate_buckets
        where bucket_key like '%203%' or bucket_key like '%010%'
      )
      and exists (
        select 1 from public.gym_event_rate_buckets
        where bucket_key = repeat('ab', 32) and hit_count = 3
      ),
    coalesce(v_allowed::text, 'null') || ' / ' || v_error
  );

  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  execute 'set local role authenticated';
  insert into public.gym_events (title, starts_at, ends_at, fee_amount, bank_account)
  values (
    '유지되는 행사',
    timestamptz '2027-01-10 10:00:00+09',
    timestamptz '2027-01-10 12:00:00+09',
    0,
    'KEEP-ACCOUNT'
  )
  returning id, slug into v_event_keep, v_slug_keep;
  update public.gym_events
  set
    starts_at = pg_catalog.now() - interval '41 days',
    ends_at = pg_catalog.now() - interval '40 days'
  where id = v_event_a;
  execute 'reset role';

  insert into public.gym_event_rate_buckets (bucket_key, window_start, hit_count)
  values
    (repeat('cd', 32), pg_catalog.now() - interval '3 days', 1),
    (repeat('ef', 32), pg_catalog.now(), 1);

  execute 'set local role service_role';
  v_purge := public.purge_expired_gym_events();
  execute 'reset role';

  perform pg_temp.p1_33_expect(
    'purge hard-deletes expired events and cascades registrations',
    (v_purge->>'events_deleted')::integer = 1
      and (v_purge->>'registrations_deleted')::integer = 1
      and (v_purge->>'buckets_deleted')::integer = 1
      and not exists (select 1 from public.gym_events where id = v_event_a)
      and not exists (select 1 from public.gym_event_registrations where event_id = v_event_a)
      and exists (select 1 from public.gym_events where id = v_event_keep and bank_account = 'KEEP-ACCOUNT')
      and exists (select 1 from public.gym_event_rate_buckets where bucket_key = repeat('ef', 32))
      and not exists (select 1 from public.gym_event_rate_buckets where bucket_key = repeat('cd', 32))
      and position('KEEP-ACCOUNT' in public.get_public_event(v_slug_keep)::text) = 0,
    coalesce(v_purge::text, 'null')
  );

  perform pg_temp.p1_33_expect(
    'kept event is ready for reapply',
    v_slug_keep ~ '^[a-f0-9]{32}$' and v_gyms_before >= 2 and v_gym_a <> v_gym_b,
    coalesce(v_slug_keep, 'missing')
  );
end;
$$;

\ir p1_36_gym_events.sql

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.gym_events
  where title = '유지되는 행사' and bank_account = 'KEEP-ACCOUNT';

  perform pg_temp.p1_33_expect(
    'reapplying the migration keeps the stored event and the switch value',
    v_count = 1
      and public.gym_events_enabled() = true
      and (select count(*) from private.gym_event_settings) = 1
      and exists (
        select 1
        from pg_trigger
        where tgname = 'gym_events_before_write'
          and tgrelid = 'public.gym_events'::regclass
      ),
    coalesce(v_count::text, 'null')
  );
end;
$$;

\ir p1_36_gym_events_rollback.sql

do $$
declare
  v_gyms integer;
begin
  select count(*) into v_gyms from public.gyms;
  perform pg_temp.p1_33_expect(
    'rollback drops event tables and keeps gyms',
    to_regclass('public.gym_events') is null
      and to_regclass('public.gym_event_registrations') is null
      and to_regclass('public.gym_event_rate_buckets') is null
      and to_regprocedure('public.get_public_event(text)') is null
      and to_regprocedure('public.submit_gym_event_registration(text, text, text, text, text, text, boolean, boolean, boolean, text, text)') is null
      and to_regprocedure('public.purge_expired_gym_events()') is null
      and to_regprocedure('public.gym_events_enabled()') is null
      and to_regclass('private.gym_event_settings') is null
      and exists (select 1 from public.profiles)
      and exists (select 1 from public.gyms)
      and v_gyms >= 2
      and to_regclass('public.members') is not null
      and to_regclass('public.attendance') is not null,
    coalesce(v_gyms::text, 'null')
  );
end;
$$;

\ir p1_36_gym_events.sql

do $$
begin
  perform pg_temp.p1_33_expect(
    'a fresh apply starts with the switch off',
    public.gym_events_enabled() = false
      and public.get_public_event(repeat('a', 32)) is null,
    coalesce(public.gym_events_enabled()::text, 'null')
  );
end;
$$;

update private.gym_event_settings set events_enabled = true, updated_at = pg_catalog.now() where id;

do $$
declare
  v_user uuid;
  v_slug text;
  v_result jsonb;
begin
  select id into v_user from auth.users where email = 'event-owner-a';
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  execute 'set local role authenticated';
  insert into public.gym_events (title, starts_at, fee_amount, bank_account)
  values ('재적용 행사', timestamptz '2027-02-01 09:00:00+09', 5000, 'REAPPLY-ACCOUNT')
  returning slug into v_slug;
  execute 'reset role';

  execute 'set local role service_role';
  v_result := public.submit_gym_event_registration(
    v_slug,
    '오신청',
    '010-7777-6666',
    '오참가',
    '',
    '',
    true,
    false,
    false,
    'idem-reapply',
    'event-registration-2026-12-13'
  );
  execute 'reset role';

  perform pg_temp.p1_33_expect(
    'registration works again after rollback and reapply',
    v_result->>'bank_account' = 'REAPPLY-ACCOUNT'
      and (v_result->>'ok')::boolean = true
      and position('REAPPLY-ACCOUNT' in public.get_public_event(v_slug)::text) = 0
      and has_table_privilege('anon', 'public.gym_events', 'SELECT') = false
      and has_function_privilege('anon', 'public.get_public_event(text)', 'EXECUTE') = true,
    coalesce(v_result::text, 'null')
  );
end;
$$;

select test_name, status, detail
from p1_33_results
order by test_name;

do $$
begin
  if exists (select 1 from p1_33_results where status <> 'PASS') then
    raise exception 'p1_33 tests failed';
  end if;
end;
$$;

rollback;
