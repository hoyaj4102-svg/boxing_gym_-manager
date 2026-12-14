-- Synthetic auto_renew off checks. This script rolls back.
-- Gym ids are generated here. No production gym is read or written.
-- No payment provider is called.

begin;

set local timezone to 'UTC';

create temp table p1_35_results (
  test_name text primary key,
  status text not null check (status in ('PASS', 'FAIL')),
  detail text not null
) on commit drop;

create temp table p1_35_context (
  main_gym_id uuid not null,
  already_off_gym_id uuid not null,
  external_gym_id uuid not null,
  role_gym_id uuid not null,
  service_gym_id uuid not null,
  owner_user_id uuid not null,
  period_end timestamptz not null
) on commit drop;

insert into p1_35_context
select
  gen_random_uuid(),
  gen_random_uuid(),
  gen_random_uuid(),
  gen_random_uuid(),
  gen_random_uuid(),
  gen_random_uuid(),
  now() + interval '20 days';

insert into public.gyms (
  id, name, owner_name, phone, plan_code, member_limit, subscription_status,
  trial_ends_at, current_period_end, billing_provider, billing_customer_id,
  billing_subscription_id, auto_renew, complimentary_pro
)
select
  gym_id, gym_name, 'Synthetic Owner', '000-000-0000', 'pro', -1, 'active',
  now() - interval '40 days', ctx.period_end, 'toss', billing_customer_id,
  billing_subscription_id, auto_renew, false
from p1_35_context ctx
cross join lateral (
  values
    (ctx.main_gym_id, 'Synthetic Auto Renew Gym', 'synthetic-auto-renew-customer', 'synthetic-auto-renew-billing-ref', true),
    (ctx.already_off_gym_id, 'Synthetic Already Off Gym', 'synthetic-already-off-customer', 'synthetic-already-off-billing-ref', false),
    (ctx.external_gym_id, 'Synthetic External Gym', 'synthetic-external-customer', 'synthetic-external-billing-ref', true),
    (ctx.role_gym_id, 'Synthetic Role Gym', 'synthetic-role-customer', 'synthetic-role-billing-ref', true),
    (ctx.service_gym_id, 'Synthetic Service Gym', 'synthetic-service-customer', 'synthetic-service-billing-ref', true)
) as gyms_to_insert(
  gym_id, gym_name, billing_customer_id, billing_subscription_id, auto_renew
);

alter table auth.users disable trigger user;

insert into auth.users (
  id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data
)
select
  ctx.owner_user_id,
  'authenticated',
  'authenticated',
  'synthetic-auto-renew@example.invalid',
  '',
  now(), now(), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb
from p1_35_context ctx;

alter table auth.users enable trigger user;

insert into public.profiles (id, gym_id, name)
select ctx.owner_user_id, ctx.role_gym_id, 'Synthetic Owner'
from p1_35_context ctx;

insert into private.billing_credentials (gym_id, provider, billing_key)
select ctx.main_gym_id, 'toss', 'synthetic-billing-key'
from p1_35_context ctx;

create temp table p1_35_gym_before on commit drop as
select * from public.gyms g
where g.id in (
  select main_gym_id from p1_35_context
  union all select already_off_gym_id from p1_35_context
  union all select external_gym_id from p1_35_context
  union all select role_gym_id from p1_35_context
  union all select service_gym_id from p1_35_context
);

create temp table p1_35_credential_before on commit drop as
select * from private.billing_credentials c
where c.gym_id = (select main_gym_id from p1_35_context);

create temp table p1_35_main_off on commit drop as
select public.admin_set_gym_auto_renew_off(
  ctx.main_gym_id,
  'synthetic auto renew off'
) as result
from p1_35_context ctx;

insert into p1_35_results (test_name, status, detail)
select
  'set off changes only auto_renew and writes one log row',
  case
    when turned.result->>'noop' = 'false'
     and (turned.result->>'before_auto_renew')::boolean = true
     and (turned.result->>'after_auto_renew')::boolean = false
     and (turned.result->>'history_count')::integer = 1
     and g.auto_renew = false
     and before.auto_renew = true
     and (to_jsonb(g) - 'auto_renew') = (to_jsonb(before) - 'auto_renew')
     and g.updated_at is not distinct from before.updated_at
     and g.subscription_status = before.subscription_status
     and g.plan_code = before.plan_code
     and g.current_period_end is not distinct from before.current_period_end
     and g.complimentary_pro = before.complimentary_pro
     and g.billing_provider is not distinct from before.billing_provider
     and g.billing_customer_id is not distinct from before.billing_customer_id
     and g.billing_subscription_id is not distinct from before.billing_subscription_id
     and (
       select count(*)
       from public.subscriptions s
       where s.gym_id = g.id
     ) = 0
     and (
       select count(*)
       from public.payment_attempts pa
       where pa.gym_id = g.id
     ) = 0
     and (
       select count(*)
       from public.gym_auto_renew_admin_log l
       where l.gym_id = g.id
         and l.action = 'set_off'
         and l.old_auto_renew = true
         and l.new_auto_renew = false
         and l.actor = session_user::text
         and l.reason = 'synthetic auto renew off'
         and l.created_at is not null
     ) = 1
     and exists (
       select 1
       from private.billing_credentials c
       join p1_35_credential_before cred on cred.id = c.id
       where c.gym_id = g.id
         and to_jsonb(c) = to_jsonb(cred)
     )
     and not exists (
       select 1
       from public.gyms other
       join p1_35_gym_before other_before on other_before.id = other.id
       where other.id <> g.id
         and to_jsonb(other) is distinct from to_jsonb(other_before)
     )
    then 'PASS' else 'FAIL'
  end,
  'compared'
from p1_35_main_off turned
join p1_35_context ctx on true
join public.gyms g on g.id = ctx.main_gym_id
join p1_35_gym_before before on before.id = g.id;

create temp table p1_35_main_after_off on commit drop as
select * from public.gyms g
where g.id = (select main_gym_id from p1_35_context);

create temp table p1_35_main_repeat on commit drop as
select public.admin_set_gym_auto_renew_off(
  ctx.main_gym_id,
  'synthetic auto renew off'
) as result
from p1_35_context ctx;

insert into p1_35_results (test_name, status, detail)
select
  'repeating set off is a no-op and keeps one log row',
  case
    when repeated.result->>'noop' = 'true'
     and (repeated.result->>'before_auto_renew')::boolean = false
     and (repeated.result->>'after_auto_renew')::boolean = false
     and (repeated.result->>'history_count')::integer = 1
     and (
       select count(*)
       from public.gym_auto_renew_admin_log l
       where l.gym_id = ctx.main_gym_id
     ) = 1
     and exists (
       select 1
       from public.gyms g
       join p1_35_main_after_off snap on snap.id = g.id
       where to_jsonb(g) = to_jsonb(snap)
     )
    then 'PASS' else 'FAIL'
  end,
  'compared'
from p1_35_main_repeat repeated
join p1_35_context ctx on true;

do $$
declare
  v_anon_message text;
  v_owner_message text;
  v_gym_id uuid;
  v_owner_id uuid;
begin
  select role_gym_id, owner_user_id into v_gym_id, v_owner_id from p1_35_context;

  begin
    execute 'set local role anon';
    perform public.admin_set_gym_auto_renew_off(
      v_gym_id,
      'synthetic role probe'
    );
    execute 'reset role';
    v_anon_message := 'call returned';
  exception when others then
    execute 'reset role';
    v_anon_message := sqlerrm;
  end;

  begin
    perform set_config('request.jwt.claim.sub', v_owner_id::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    execute 'set local role authenticated';
    perform public.admin_set_gym_auto_renew_off(
      v_gym_id,
      'synthetic role probe'
    );
    execute 'reset role';
    v_owner_message := 'call returned';
  exception when others then
    execute 'reset role';
    v_owner_message := sqlerrm;
  end;

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);

  insert into p1_35_results
  values (
    'anon and the authenticated owner cannot execute',
    case
      when v_anon_message ilike '%permission denied%'
       and v_owner_message ilike '%permission denied%'
       and exists (
         select 1
         from public.profiles p
         where p.id = v_owner_id
           and p.gym_id = v_gym_id
       )
       and has_function_privilege('anon', 'public.admin_set_gym_auto_renew_off(uuid, text)', 'EXECUTE') = false
       and has_function_privilege('authenticated', 'public.admin_set_gym_auto_renew_off(uuid, text)', 'EXECUTE') = false
       and has_function_privilege('public', 'public.admin_set_gym_auto_renew_off(uuid, text)', 'EXECUTE') = false
       and has_function_privilege('anon', 'public.admin_revert_gym_auto_renew_off(uuid, text)', 'EXECUTE') = false
       and has_function_privilege('authenticated', 'public.admin_revert_gym_auto_renew_off(uuid, text)', 'EXECUTE') = false
       and has_function_privilege('service_role', 'public.admin_set_gym_auto_renew_off(uuid, text)', 'EXECUTE') = true
       and has_function_privilege('service_role', 'public.admin_revert_gym_auto_renew_off(uuid, text)', 'EXECUTE') = true
       and has_function_privilege('postgres', 'public.admin_set_gym_auto_renew_off(uuid, text)', 'EXECUTE') = true
       and exists (
         select 1
         from public.gyms g
         join p1_35_gym_before before on before.id = g.id
         where g.id = v_gym_id
           and to_jsonb(g) = to_jsonb(before)
       )
       and not exists (
         select 1
         from public.gym_auto_renew_admin_log l
         where l.gym_id = v_gym_id
       )
      then 'PASS' else 'FAIL'
    end,
    v_anon_message || ' | ' || v_owner_message
  );
end;
$$;

do $$
declare
  v_anon_message text;
  v_owner_message text;
  v_count integer;
begin
  begin
    execute 'set local role anon';
    select count(*) into v_count from public.gym_auto_renew_admin_log;
    execute 'reset role';
    v_anon_message := 'rows ' || v_count;
  exception when others then
    execute 'reset role';
    v_anon_message := sqlerrm;
  end;

  begin
    execute 'set local role authenticated';
    select count(*) into v_count from public.gym_auto_renew_admin_log;
    execute 'reset role';
    v_owner_message := 'rows ' || v_count;
  exception when others then
    execute 'reset role';
    v_owner_message := sqlerrm;
  end;

  insert into p1_35_results
  values (
    'the log has row level security, no policies, and no public grants',
    case
      when v_anon_message ilike '%permission denied%'
       and v_owner_message ilike '%permission denied%'
       and exists (
         select 1
         from pg_class
         where oid = 'public.gym_auto_renew_admin_log'::regclass
           and relrowsecurity
           and relforcerowsecurity
       )
       and not exists (
         select 1
         from pg_policies
         where schemaname = 'public'
           and tablename = 'gym_auto_renew_admin_log'
       )
       and has_table_privilege('anon', 'public.gym_auto_renew_admin_log', 'SELECT') = false
       and has_table_privilege('authenticated', 'public.gym_auto_renew_admin_log', 'SELECT') = false
       and has_table_privilege('public', 'public.gym_auto_renew_admin_log', 'SELECT') = false
       and has_table_privilege('anon', 'public.gym_auto_renew_admin_log', 'INSERT') = false
       and has_table_privilege('authenticated', 'public.gym_auto_renew_admin_log', 'INSERT') = false
       and has_table_privilege('service_role', 'public.gym_auto_renew_admin_log', 'SELECT') = true
       and has_table_privilege('service_role', 'public.gym_auto_renew_admin_log', 'INSERT') = false
       and has_table_privilege('service_role', 'public.gym_auto_renew_admin_log', 'UPDATE') = false
       and has_table_privilege('service_role', 'public.gym_auto_renew_admin_log', 'DELETE') = false
      then 'PASS' else 'FAIL'
    end,
    v_anon_message || ' | ' || v_owner_message
  );
end;
$$;

do $$
declare
  v_message text;
  v_missing uuid := gen_random_uuid();
begin
  begin
    perform public.admin_set_gym_auto_renew_off(v_missing, 'synthetic missing gym');
    v_message := 'call returned';
  exception when others then
    v_message := sqlerrm;
  end;

  insert into p1_35_results
  values (
    'a missing gym raises and writes no log row',
    case
      when v_message = 'GYM_AUTO_RENEW_TARGET_COUNT'
       and not exists (
         select 1
         from public.gym_auto_renew_admin_log l
         where l.gym_id = v_missing
       )
      then 'PASS' else 'FAIL'
    end,
    v_message
  );
end;
$$;

do $$
declare
  r record;
  v_message text;
  v_gym_id uuid;
  v_before jsonb;
begin
  select role_gym_id into v_gym_id from p1_35_context;
  select to_jsonb(g) into v_before
  from public.gyms g
  where g.id = v_gym_id;

  for r in
    select *
    from (
      select 'an empty reason fails'::text as test_name, '   '::text as reason
      union all
      select 'a reason longer than 200 characters fails', repeat('x', 201)
    ) as cases
  loop
    begin
      perform public.admin_set_gym_auto_renew_off(v_gym_id, r.reason);
      v_message := 'call returned';
    exception when others then
      v_message := sqlerrm;
    end;

    insert into p1_35_results
    values (
      r.test_name,
      case
        when v_message = 'GYM_AUTO_RENEW_REASON_REQUIRED'
         and exists (
           select 1
           from public.gyms g
           where g.id = v_gym_id
             and to_jsonb(g) = v_before
         )
         and not exists (
           select 1
           from public.gym_auto_renew_admin_log l
           where l.gym_id = v_gym_id
         )
        then 'PASS' else 'FAIL'
      end,
      v_message
    );
  end loop;
end;
$$;

create temp table p1_35_main_revert on commit drop as
select public.admin_revert_gym_auto_renew_off(
  ctx.main_gym_id,
  'synthetic auto renew revert'
) as result
from p1_35_context ctx;

insert into p1_35_results (test_name, status, detail)
select
  'revert restores auto_renew and appends one revert row',
  case
    when reverted.result->>'noop' = 'false'
     and (reverted.result->>'before_auto_renew')::boolean = false
     and (reverted.result->>'after_auto_renew')::boolean = true
     and (reverted.result->>'history_count')::integer = 2
     and to_jsonb(g) = to_jsonb(before)
     and g.auto_renew = true
     and (
       select count(*)
       from public.gym_auto_renew_admin_log l
       where l.gym_id = g.id
     ) = 2
     and exists (
       select 1
       from public.gym_auto_renew_admin_log l
       where l.gym_id = g.id
         and l.seq = (
           select min(seq)
           from public.gym_auto_renew_admin_log
           where gym_id = g.id
         )
         and l.action = 'set_off'
         and l.old_auto_renew = true
         and l.new_auto_renew = false
     )
     and exists (
       select 1
       from public.gym_auto_renew_admin_log l
       where l.gym_id = g.id
         and l.seq = (
           select max(seq)
           from public.gym_auto_renew_admin_log
           where gym_id = g.id
         )
         and l.action = 'revert_off'
         and l.old_auto_renew = false
         and l.new_auto_renew = true
         and l.actor = session_user::text
         and l.reason = 'synthetic auto renew revert'
     )
    then 'PASS' else 'FAIL'
  end,
  'compared'
from p1_35_main_revert reverted
join p1_35_context ctx on true
join public.gyms g on g.id = ctx.main_gym_id
join p1_35_gym_before before on before.id = g.id;

create temp table p1_35_main_after_revert on commit drop as
select * from public.gyms g
where g.id = (select main_gym_id from p1_35_context);

do $$
declare
  v_message text;
  v_gym_id uuid;
begin
  select main_gym_id into v_gym_id from p1_35_context;

  begin
    perform public.admin_revert_gym_auto_renew_off(
      v_gym_id,
      'synthetic second revert'
    );
    v_message := 'call returned';
  exception when others then
    v_message := sqlerrm;
  end;

  insert into p1_35_results
  values (
    'reverting again is refused and keeps both log rows',
    case
      when v_message = 'GYM_AUTO_RENEW_REVERT_BLOCKED:HISTORY'
       and (
         select count(*)
         from public.gym_auto_renew_admin_log l
         where l.gym_id = v_gym_id
       ) = 2
       and exists (
         select 1
         from public.gyms g
         join p1_35_main_after_revert snap on snap.id = g.id
         where to_jsonb(g) = to_jsonb(snap)
           and g.auto_renew = true
       )
      then 'PASS' else 'FAIL'
    end,
    v_message
  );
end;
$$;

create temp table p1_35_already_off on commit drop as
select public.admin_set_gym_auto_renew_off(
  ctx.already_off_gym_id,
  'synthetic already off'
) as result
from p1_35_context ctx;

do $$
declare
  v_message text;
  v_gym_id uuid;
begin
  select already_off_gym_id into v_gym_id from p1_35_context;

  begin
    perform public.admin_revert_gym_auto_renew_off(v_gym_id, 'synthetic already off revert');
    v_message := 'call returned';
  exception when others then
    v_message := sqlerrm;
  end;

  insert into p1_35_results
  values (
    'revert is refused when this function never turned auto_renew off',
    case
      when v_message = 'GYM_AUTO_RENEW_REVERT_BLOCKED:HISTORY'
       and exists (
         select 1
         from p1_35_already_off turned
         where turned.result->>'noop' = 'true'
           and (turned.result->>'history_count')::integer = 0
       )
       and not exists (
         select 1
         from public.gym_auto_renew_admin_log l
         where l.gym_id = v_gym_id
       )
       and exists (
         select 1
         from public.gyms g
         join p1_35_gym_before before on before.id = g.id
         where g.id = v_gym_id
           and g.auto_renew = false
           and to_jsonb(g) = to_jsonb(before)
       )
      then 'PASS' else 'FAIL'
    end,
    v_message
  );
end;
$$;

create temp table p1_35_external_off on commit drop as
select public.admin_set_gym_auto_renew_off(
  ctx.external_gym_id,
  'synthetic external off'
) as result
from p1_35_context ctx;

do $$
declare
  v_message text;
  v_gym_id uuid;
  v_before jsonb;
begin
  select external_gym_id into v_gym_id from p1_35_context;

  perform set_config('app.allow_billing_update', '1', true);
  perform set_config('app.preserve_updated_at', '1', true);
  update public.gyms
  set auto_renew = true
  where id = v_gym_id;
  perform set_config('app.allow_billing_update', '', true);
  perform set_config('app.preserve_updated_at', '', true);

  select to_jsonb(g) into v_before
  from public.gyms g
  where g.id = v_gym_id;

  begin
    perform public.admin_revert_gym_auto_renew_off(v_gym_id, 'synthetic external revert');
    v_message := 'call returned';
  exception when others then
    v_message := sqlerrm;
  end;

  insert into p1_35_results
  values (
    'revert is refused after auto_renew is turned back on outside this function',
    case
      when v_message = 'GYM_AUTO_RENEW_REVERT_BLOCKED:STATE'
       and exists (
         select 1
         from p1_35_external_off turned
         join public.gyms g on g.id = v_gym_id
         join p1_35_gym_before original on original.id = g.id
         where turned.result->>'noop' = 'false'
           and (to_jsonb(g) - 'auto_renew') = (to_jsonb(original) - 'auto_renew')
       )
       and exists (
         select 1
         from public.gyms g
         where g.id = v_gym_id
           and to_jsonb(g) = v_before
           and g.auto_renew = true
       )
       and (
         select count(*)
         from public.gym_auto_renew_admin_log l
         where l.gym_id = v_gym_id
           and l.action = 'set_off'
       ) = 1
       and not exists (
         select 1
         from public.gym_auto_renew_admin_log l
         where l.gym_id = v_gym_id
           and l.action = 'revert_off'
       )
      then 'PASS' else 'FAIL'
    end,
    v_message
  );
end;
$$;

do $$
declare
  v_message text;
  v_result jsonb;
  v_gym_id uuid;
begin
  select service_gym_id into v_gym_id from p1_35_context;

  begin
    execute 'set local role service_role';
    v_result := public.admin_set_gym_auto_renew_off(
      v_gym_id,
      'synthetic service role off'
    );
    execute 'reset role';
    v_message := 'ok';
  exception when others then
    execute 'reset role';
    v_message := sqlerrm;
    v_result := null;
  end;

  insert into p1_35_results
  values (
    'service_role can turn auto_renew off without changing any other column',
    case
      when v_message = 'ok'
       and v_result->>'noop' = 'false'
       and (v_result->>'after_auto_renew')::boolean = false
       and exists (
         select 1
         from public.gyms g
         join p1_35_gym_before before on before.id = g.id
         where g.id = v_gym_id
           and g.auto_renew = false
           and before.auto_renew = true
           and (to_jsonb(g) - 'auto_renew') = (to_jsonb(before) - 'auto_renew')
       )
       and (
         select count(*)
         from public.gym_auto_renew_admin_log l
         where l.gym_id = v_gym_id
           and l.action = 'set_off'
           and l.actor = session_user::text
           and l.reason = 'synthetic service role off'
       ) = 1
      then 'PASS' else 'FAIL'
    end,
    v_message
  );
end;
$$;

do $$
declare
  v_message text;
  v_old timestamptz;
  v_new timestamptz;
  v_flag text;
begin
  execute 'set local session_replication_role to replica';
  update public.gyms g
  set updated_at = now() - interval '2 days'
  from p1_35_context ctx
  where g.id = ctx.role_gym_id;
  execute 'set local session_replication_role to origin';

  select g.updated_at into v_old
  from public.gyms g
  join p1_35_context ctx on ctx.role_gym_id = g.id;

  update public.gyms g
  set phone = '000-000-0001'
  from p1_35_context ctx
  where g.id = ctx.role_gym_id;

  select g.updated_at, current_setting('app.preserve_updated_at', true)
  into v_new, v_flag
  from public.gyms g
  join p1_35_context ctx on ctx.role_gym_id = g.id;

  if v_new > v_old and coalesce(v_flag, '') <> '1' then
    v_message := 'refreshed';
  else
    v_message := 'kept flag=' || coalesce(v_flag, '');
  end if;

  insert into p1_35_results
  values (
    'ordinary gym updates still refresh updated_at',
    case when v_message = 'refreshed' then 'PASS' else 'FAIL' end,
    v_message
  );
end;
$$;

insert into p1_35_results (test_name, status, detail)
select
  'function bodies do not read billing credentials',
  case
    when position('billing_key' in set_def) = 0
     and position('billing_credentials' in set_def) = 0
     and position('customer_key' in set_def) = 0
     and position('billing_key' in revert_def) = 0
     and position('billing_credentials' in revert_def) = 0
     and position('customer_key' in revert_def) = 0
     and exists (
       select 1
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname = 'admin_set_gym_auto_renew_off'
         and p.prosecdef
         and p.proconfig @> array['search_path=public']
     )
     and exists (
       select 1
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname = 'admin_revert_gym_auto_renew_off'
         and p.prosecdef
         and p.proconfig @> array['search_path=public']
     )
    then 'PASS' else 'FAIL'
  end,
  'compared'
from (
  select
    pg_get_functiondef('public.admin_set_gym_auto_renew_off(uuid, text)'::regprocedure) as set_def,
    pg_get_functiondef('public.admin_revert_gym_auto_renew_off(uuid, text)'::regprocedure) as revert_def
) as defs;

create temp table p1_35_rows_before_rollback on commit drop as
select id, auto_renew, updated_at, plan_code, subscription_status, current_period_end,
       complimentary_pro, billing_provider
from public.gyms;

\ir p1_35_gym_auto_renew_off_rollback.sql

insert into p1_35_results (test_name, status, detail)
select
  'rollback drops the functions and the log and leaves gyms unchanged',
  case
    when to_regprocedure('public.admin_set_gym_auto_renew_off(uuid, text)') is null
     and to_regprocedure('public.admin_revert_gym_auto_renew_off(uuid, text)') is null
     and to_regclass('public.gym_auto_renew_admin_log') is null
     and not exists (
       select 1
       from public.gyms g
       join p1_35_rows_before_rollback before on before.id = g.id
       where g.auto_renew is distinct from before.auto_renew
          or g.updated_at is distinct from before.updated_at
          or g.plan_code is distinct from before.plan_code
          or g.subscription_status is distinct from before.subscription_status
          or g.current_period_end is distinct from before.current_period_end
          or g.complimentary_pro is distinct from before.complimentary_pro
          or g.billing_provider is distinct from before.billing_provider
     )
    then 'PASS' else 'FAIL'
  end,
  'compared';

\ir p1_35_gym_auto_renew_off.sql

-- Hosted Supabase grants execute on a new public function to anon and
-- authenticated. Re-applying this file has to revoke those grants.
grant execute on function public.admin_set_gym_auto_renew_off(uuid, text) to anon, authenticated;
grant execute on function public.admin_revert_gym_auto_renew_off(uuid, text) to anon, authenticated;

insert into p1_35_results (test_name, status, detail)
select
  'hosted-style grants give anon and authenticated execute before reapply',
  case
    when has_function_privilege('anon', 'public.admin_set_gym_auto_renew_off(uuid, text)', 'EXECUTE') = true
     and has_function_privilege('authenticated', 'public.admin_set_gym_auto_renew_off(uuid, text)', 'EXECUTE') = true
     and has_function_privilege('anon', 'public.admin_revert_gym_auto_renew_off(uuid, text)', 'EXECUTE') = true
     and has_function_privilege('authenticated', 'public.admin_revert_gym_auto_renew_off(uuid, text)', 'EXECUTE') = true
    then 'PASS' else 'FAIL'
  end,
  'compared';

\ir p1_35_gym_auto_renew_off.sql

insert into p1_35_results (test_name, status, detail)
select
  'reapplying revokes anon and authenticated execute',
  case
    when to_regprocedure('public.admin_set_gym_auto_renew_off(uuid, text)') is not null
     and to_regprocedure('public.admin_revert_gym_auto_renew_off(uuid, text)') is not null
     and to_regclass('public.gym_auto_renew_admin_log') is not null
     and has_function_privilege('anon', 'public.admin_set_gym_auto_renew_off(uuid, text)', 'EXECUTE') = false
     and has_function_privilege('authenticated', 'public.admin_set_gym_auto_renew_off(uuid, text)', 'EXECUTE') = false
     and has_function_privilege('anon', 'public.admin_revert_gym_auto_renew_off(uuid, text)', 'EXECUTE') = false
     and has_function_privilege('authenticated', 'public.admin_revert_gym_auto_renew_off(uuid, text)', 'EXECUTE') = false
     and has_function_privilege('service_role', 'public.admin_set_gym_auto_renew_off(uuid, text)', 'EXECUTE') = true
     and has_function_privilege('service_role', 'public.admin_revert_gym_auto_renew_off(uuid, text)', 'EXECUTE') = true
    then 'PASS' else 'FAIL'
  end,
  'compared';

-- The role gym is still auto_renew true. Its phone update above is unrelated.
create temp table p1_35_reapply_off on commit drop as
select public.admin_set_gym_auto_renew_off(
  ctx.role_gym_id,
  'synthetic reapplied off'
) as result
from p1_35_context ctx;

insert into p1_35_results (test_name, status, detail)
select
  'the restored function can turn auto_renew off once',
  case
    when turned.result->>'noop' = 'false'
     and (turned.result->>'history_count')::integer = 1
     and g.auto_renew = false
     and g.plan_code = 'pro'
     and g.subscription_status = 'active'
     and g.current_period_end = ctx.period_end
     and g.billing_provider = 'toss'
    then 'PASS' else 'FAIL'
  end,
  'compared'
from p1_35_reapply_off turned
join p1_35_context ctx on true
join public.gyms g on g.id = ctx.role_gym_id;

select test_name, status, detail
from p1_35_results
order by test_name;

do $$
begin
  if exists (select 1 from p1_35_results where status <> 'PASS') then
    raise exception 'p1_35 tests failed';
  end if;
end;
$$;

rollback;
