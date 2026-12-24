-- Synthetic second free-extension checks. This script rolls back.
-- Gym ids are generated here. No production gym is read or written.
-- No payment provider is called. This file does not replace
-- extend_gym_period_free; that function is already installed.
--
-- auto_renew is left unchanged on purpose. Pausing billing is a separate
-- decision and is not part of extend_gym_period_free.

begin;

set local timezone to 'UTC';

create temp table p1_34_results (
  test_name text primary key,
  status text not null check (status in ('PASS', 'FAIL')),
  detail text not null
) on commit drop;

create temp table p1_34_context (
  main_gym_id uuid not null,
  window_gym_id uuid not null,
  role_gym_id uuid not null,
  original_end timestamptz not null,
  first_end timestamptz not null,
  second_end timestamptz not null,
  window_end timestamptz not null,
  window_extended timestamptz not null,
  window_cap timestamptz not null,
  window_over timestamptz not null
) on commit drop;

-- first_end is 31 January 12:00 UTC in a later year. From that instant,
-- interval '1 month' lands on the last day of February, which is not
-- interval '30 days'.
insert into p1_34_context
select
  gen_random_uuid(),
  gen_random_uuid(),
  gen_random_uuid(),
  anchor - interval '30 days',
  anchor,
  anchor + interval '1 month',
  now() + interval '20 days',
  now() + interval '20 days' + interval '30 days',
  now() + interval '20 days' + interval '30 days' + interval '90 days',
  now() + interval '20 days' + interval '30 days' + interval '90 days' + interval '1 second'
from (
  select
    date_trunc('year', now() + interval '13 months')
      + interval '30 days'
      + interval '12 hours' as anchor
) as ends;

insert into p1_34_results (test_name, status, detail)
select
  'the calendar-month anchor is 31 January and is not 30 days',
  case
    when ctx.first_end = ctx.original_end + interval '30 days'
     and ctx.second_end = ctx.first_end + interval '1 month'
     and ctx.second_end is distinct from ctx.first_end + interval '30 days'
     and extract(month from ctx.first_end at time zone 'UTC') = 1
     and extract(day from ctx.first_end at time zone 'UTC') = 31
     and ctx.window_cap = ctx.window_extended + interval '90 days'
     and ctx.window_over = ctx.window_cap + interval '1 second'
     and ctx.second_end > now()
     and ctx.window_over > now()
    then 'PASS' else 'FAIL'
  end,
  'compared'
from p1_34_context ctx;

insert into public.gyms (
  id, name, owner_name, phone, plan_code, member_limit, subscription_status,
  trial_ends_at, current_period_end, billing_provider, billing_customer_id,
  billing_subscription_id, auto_renew, complimentary_pro
)
select
  gym_id, gym_name, 'Synthetic Owner', '000-000-0000', 'pro', -1, 'active',
  now() - interval '40 days', current_period_end, 'toss', billing_customer_id,
  billing_subscription_id, auto_renew, false
from p1_34_context ctx
cross join lateral (
  values
    -- auto_renew stays true. Pausing billing is a separate decision.
    (ctx.main_gym_id, 'Synthetic Second Extension Gym', ctx.original_end, 'synthetic-second-extension-customer', 'synthetic-second-extension-billing-ref', true),
    (ctx.window_gym_id, 'Synthetic Cap Gym', ctx.window_end, 'synthetic-cap-customer', 'synthetic-cap-billing-ref', false),
    (ctx.role_gym_id, 'Synthetic Role Gym', ctx.original_end, 'synthetic-role-customer', 'synthetic-role-billing-ref', true)
) as gyms_to_insert(
  gym_id, gym_name, current_period_end, billing_customer_id,
  billing_subscription_id, auto_renew
);

create temp table p1_34_gym_before on commit drop as
select * from public.gyms g
where g.id in (
  select main_gym_id from p1_34_context
  union all
  select window_gym_id from p1_34_context
  union all
  select role_gym_id from p1_34_context
);

create temp table p1_34_first_extend on commit drop as
select public.extend_gym_period_free(
  ctx.main_gym_id,
  ctx.original_end,
  ctx.first_end,
  'synthetic first free extension'
) as result
from p1_34_context ctx;

insert into p1_34_results (test_name, status, detail)
select
  'first extension of 30 days changes only the period end',
  case
    when extended.result->>'noop' = 'false'
     and (extended.result->>'history_count')::integer = 1
     and (extended.result->>'before_end')::timestamptz = ctx.original_end
     and (extended.result->>'after_end')::timestamptz = ctx.first_end
     and g.current_period_end = ctx.first_end
     and g.updated_at is not distinct from before.updated_at
     and g.auto_renew = true
     and before.auto_renew = true
     and g.billing_provider is not distinct from before.billing_provider
     and g.plan_code = before.plan_code
     and g.subscription_status = before.subscription_status
     and (to_jsonb(g) - 'current_period_end') = (to_jsonb(before) - 'current_period_end')
     and (
       select count(*)
       from public.subscriptions s
       where s.gym_id = g.id
         and s.amount_krw = 0
         and s.provider = 'manual'
         and s.provider_ref is null
         and s.plan_code = 'pro'
         and s.status = 'active'
         and s.started_at = ctx.original_end
         and s.ends_at = ctx.first_end
         and s.raw->>'reason' = 'free_period_extension'
         and s.raw->>'note' = 'synthetic first free extension'
         and (s.raw->>'previous_period_end')::timestamptz = ctx.original_end
         and (s.raw->>'new_period_end')::timestamptz = ctx.first_end
     ) = 1
    then 'PASS' else 'FAIL'
  end,
  'compared'
from p1_34_first_extend extended
join p1_34_context ctx on true
join public.gyms g on g.id = ctx.main_gym_id
join p1_34_gym_before before on before.id = g.id;

create temp table p1_34_second_extend on commit drop as
select public.extend_gym_period_free(
  ctx.main_gym_id,
  ctx.first_end,
  ctx.second_end,
  'synthetic second free extension'
) as result
from p1_34_context ctx;

insert into p1_34_results (test_name, status, detail)
select
  'second calendar-month extension writes a second history row and leaves other columns unchanged',
  case
    when extended.result->>'noop' = 'false'
     and (extended.result->>'history_count')::integer = 2
     and (extended.result->>'before_end')::timestamptz = ctx.first_end
     and (extended.result->>'after_end')::timestamptz = ctx.second_end
     and g.current_period_end = ctx.first_end + interval '1 month'
     and g.current_period_end = ctx.second_end
     and g.current_period_end is distinct from ctx.first_end + interval '30 days'
     and g.updated_at is not distinct from before.updated_at
     and g.auto_renew = true
     and before.auto_renew = true
     and g.billing_provider is not distinct from before.billing_provider
     and g.plan_code = before.plan_code
     and g.plan_code = 'pro'
     and g.subscription_status = before.subscription_status
     and g.subscription_status = 'active'
     and (to_jsonb(g) - 'current_period_end') = (to_jsonb(before) - 'current_period_end')
     and (
       select count(*)
       from public.subscriptions s
       where s.gym_id = g.id
     ) = 2
     and (
       select count(*)
       from public.subscriptions s
       where s.gym_id = g.id
         and s.amount_krw = 0
         and s.provider = 'manual'
         and s.provider_ref is null
         and s.raw->>'reason' = 'free_period_extension'
     ) = 2
     and exists (
       select 1
       from public.subscriptions s
       where s.gym_id = g.id
         and s.started_at = ctx.original_end
         and s.ends_at = ctx.first_end
         and s.raw->>'note' = 'synthetic first free extension'
     )
     and exists (
       select 1
       from public.subscriptions s
       where s.gym_id = g.id
         and s.started_at = ctx.first_end
         and s.ends_at = ctx.second_end
         and s.amount_krw = 0
         and s.provider = 'manual'
         and s.provider_ref is null
         and s.plan_code = 'pro'
         and s.status = 'active'
         and s.raw->>'reason' = 'free_period_extension'
         and s.raw->>'note' = 'synthetic second free extension'
         and (s.raw->>'previous_period_end')::timestamptz = ctx.first_end
         and (s.raw->>'new_period_end')::timestamptz = ctx.second_end
     )
     and not exists (
       select 1
       from public.payment_attempts pa
       where pa.gym_id = g.id
     )
     and exists (
       select 1
       from public.gyms other
       join p1_34_gym_before other_before on other_before.id = other.id
       where other.id = ctx.window_gym_id
         and to_jsonb(other) = to_jsonb(other_before)
     )
     and exists (
       select 1
       from public.gyms other
       join p1_34_gym_before other_before on other_before.id = other.id
       where other.id = ctx.role_gym_id
         and to_jsonb(other) = to_jsonb(other_before)
     )
    then 'PASS' else 'FAIL'
  end,
  'compared'
from p1_34_second_extend extended
join p1_34_context ctx on true
join public.gyms g on g.id = ctx.main_gym_id
join p1_34_gym_before before on before.id = g.id;

create temp table p1_34_main_after_second on commit drop as
select * from public.gyms g
where g.id = (select main_gym_id from p1_34_context);

create temp table p1_34_second_repeat on commit drop as
select public.extend_gym_period_free(
  ctx.main_gym_id,
  ctx.first_end,
  ctx.second_end,
  'synthetic second free extension'
) as result
from p1_34_context ctx;

insert into p1_34_results (test_name, status, detail)
select
  'repeating the second call is a no-op and keeps two history rows',
  case
    when repeated.result->>'noop' = 'true'
     and (repeated.result->>'history_count')::integer = 2
     and (repeated.result->>'before_end')::timestamptz = ctx.first_end
     and (repeated.result->>'after_end')::timestamptz = ctx.second_end
     and (
       select count(*)
       from public.subscriptions s
       where s.gym_id = ctx.main_gym_id
         and s.raw->>'reason' = 'free_period_extension'
     ) = 2
     and exists (
       select 1
       from public.gyms g
       join p1_34_main_after_second snap on snap.id = g.id
       where to_jsonb(g) = to_jsonb(snap)
     )
    then 'PASS' else 'FAIL'
  end,
  'compared'
from p1_34_second_repeat repeated
join p1_34_context ctx on true;

do $$
declare
  v_message text;
  v_gym_id uuid;
  v_stale_end timestamptz;
  v_new_end timestamptz;
begin
  select main_gym_id, original_end, second_end + interval '1 day'
  into v_gym_id, v_stale_end, v_new_end
  from p1_34_context;

  begin
    perform public.extend_gym_period_free(
      v_gym_id,
      v_stale_end,
      v_new_end,
      'synthetic stale expected'
    );
    v_message := 'call returned';
  exception when others then
    v_message := sqlerrm;
  end;

  insert into p1_34_results
  values (
    'a stale expected end fails and does not add a history row',
    case
      when v_message = 'GYM_PERIOD_EXTENSION_PRECONDITION_FAILED:EXPECTED_END'
       and (
         select count(*)
         from public.subscriptions s
         where s.gym_id = v_gym_id
           and s.raw->>'reason' = 'free_period_extension'
       ) = 2
       and exists (
         select 1
         from public.gyms g
         join p1_34_main_after_second snap on snap.id = g.id
         where to_jsonb(g) = to_jsonb(snap)
       )
      then 'PASS' else 'FAIL'
    end,
    v_message
  );
end;
$$;

create temp table p1_34_window_prior on commit drop as
select public.extend_gym_period_free(
  ctx.window_gym_id,
  ctx.window_end,
  ctx.window_extended,
  'synthetic prior extension'
) as result
from p1_34_context ctx;

create temp table p1_34_window_after_prior on commit drop as
select * from public.gyms g
where g.id = (select window_gym_id from p1_34_context);

do $$
declare
  v_message text;
  v_gym_id uuid;
  v_expected timestamptz;
  v_new_end timestamptz;
begin
  select window_gym_id, window_extended, window_over
  into v_gym_id, v_expected, v_new_end
  from p1_34_context;

  begin
    perform public.extend_gym_period_free(
      v_gym_id,
      v_expected,
      v_new_end,
      'synthetic over cap'
    );
    v_message := 'call returned';
  exception when others then
    v_message := sqlerrm;
  end;

  insert into p1_34_results
  values (
    'after a prior extension, one second past 90 days fails',
    case
      when v_message = 'GYM_PERIOD_EXTENSION_PRECONDITION_FAILED:WINDOW'
       and (
         select count(*)
         from public.subscriptions s
         where s.gym_id = v_gym_id
           and s.raw->>'reason' = 'free_period_extension'
       ) = 1
       and exists (
         select 1
         from public.gyms g
         join p1_34_window_after_prior snap on snap.id = g.id
         where to_jsonb(g) = to_jsonb(snap)
           and g.current_period_end = v_expected
       )
      then 'PASS' else 'FAIL'
    end,
    v_message
  );
end;
$$;

create temp table p1_34_window_cap on commit drop as
select public.extend_gym_period_free(
  ctx.window_gym_id,
  ctx.window_extended,
  ctx.window_cap,
  'synthetic ninety day extension'
) as result
from p1_34_context ctx;

insert into p1_34_results (test_name, status, detail)
select
  'after a prior extension, exactly 90 days from the current end succeeds',
  case
    when prior.result->>'noop' = 'false'
     and extended.result->>'noop' = 'false'
     and (extended.result->>'history_count')::integer = 2
     and (extended.result->>'before_end')::timestamptz = ctx.window_extended
     and (extended.result->>'after_end')::timestamptz = ctx.window_cap
     and g.current_period_end = before.current_period_end + interval '90 days'
     and g.current_period_end = ctx.window_cap
     and g.current_period_end > ctx.window_end + interval '90 days'
     and g.updated_at is not distinct from before.updated_at
     and g.auto_renew = false
     and before.auto_renew = false
     and g.billing_provider is not distinct from before.billing_provider
     and g.plan_code = before.plan_code
     and g.subscription_status = before.subscription_status
     and (to_jsonb(g) - 'current_period_end') = (to_jsonb(before) - 'current_period_end')
     and (
       select count(*)
       from public.subscriptions s
       where s.gym_id = g.id
         and s.raw->>'reason' = 'free_period_extension'
     ) = 2
     and exists (
       select 1
       from public.gyms main_gym
       join p1_34_main_after_second snap on snap.id = main_gym.id
       where to_jsonb(main_gym) = to_jsonb(snap)
     )
    then 'PASS' else 'FAIL'
  end,
  'compared'
from p1_34_window_cap extended
join p1_34_window_prior prior on true
join p1_34_context ctx on true
join public.gyms g on g.id = ctx.window_gym_id
join p1_34_window_after_prior before on before.id = g.id;

create temp table p1_34_revert on commit drop as
select public.revert_gym_period_free_extension(
  ctx.main_gym_id,
  ctx.second_end
) as result
from p1_34_context ctx;

insert into p1_34_results (test_name, status, detail)
select
  'revert of the second extension restores the first extended end and keeps the first history row',
  case
    when reverted.result->>'noop' = 'false'
     and (reverted.result->>'before_end')::timestamptz = ctx.second_end
     and (reverted.result->>'after_end')::timestamptz = ctx.first_end
     and (reverted.result->>'history_count')::integer = 1
     and g.current_period_end = ctx.first_end
     and g.updated_at is not distinct from before.updated_at
     and g.auto_renew = true
     and g.billing_provider is not distinct from before.billing_provider
     and g.plan_code = before.plan_code
     and g.subscription_status = before.subscription_status
     and (to_jsonb(g) - 'current_period_end') = (to_jsonb(before) - 'current_period_end')
     and (
       select count(*)
       from public.subscriptions s
       where s.gym_id = g.id
         and s.amount_krw = 0
         and s.provider = 'manual'
         and s.raw->>'reason' = 'free_period_extension'
     ) = 1
     and exists (
       select 1
       from public.subscriptions s
       where s.gym_id = g.id
         and s.started_at = ctx.original_end
         and s.ends_at = ctx.first_end
         and s.raw->>'reason' = 'free_period_extension'
         and s.raw->>'note' = 'synthetic first free extension'
         and (s.raw->>'previous_period_end')::timestamptz = ctx.original_end
         and (s.raw->>'new_period_end')::timestamptz = ctx.first_end
     )
     and not exists (
       select 1
       from public.subscriptions s
       where s.gym_id = g.id
         and (
           s.ends_at = ctx.second_end
           or s.raw->>'note' = 'synthetic second free extension'
         )
     )
    then 'PASS' else 'FAIL'
  end,
  'compared'
from p1_34_revert reverted
join p1_34_context ctx on true
join public.gyms g on g.id = ctx.main_gym_id
join p1_34_gym_before before on before.id = g.id;

do $$
declare
  v_anon_message text;
  v_authenticated_message text;
  v_gym_id uuid;
  v_end timestamptz;
begin
  select role_gym_id, original_end into v_gym_id, v_end from p1_34_context;

  begin
    execute 'set local role anon';
    perform public.extend_gym_period_free(
      v_gym_id,
      v_end,
      v_end + interval '1 day',
      'synthetic role probe'
    );
    execute 'reset role';
    v_anon_message := 'call returned';
  exception when others then
    execute 'reset role';
    v_anon_message := sqlerrm;
  end;

  begin
    execute 'set local role authenticated';
    perform public.extend_gym_period_free(
      v_gym_id,
      v_end,
      v_end + interval '1 day',
      'synthetic role probe'
    );
    execute 'reset role';
    v_authenticated_message := 'call returned';
  exception when others then
    execute 'reset role';
    v_authenticated_message := sqlerrm;
  end;

  insert into p1_34_results
  values (
    'anon and authenticated cannot execute extend_gym_period_free',
    case
      when v_anon_message ilike '%permission denied%'
       and v_authenticated_message ilike '%permission denied%'
       and has_function_privilege('anon', 'public.extend_gym_period_free(uuid, timestamptz, timestamptz, text)', 'EXECUTE') = false
       and has_function_privilege('authenticated', 'public.extend_gym_period_free(uuid, timestamptz, timestamptz, text)', 'EXECUTE') = false
       and has_function_privilege('public', 'public.extend_gym_period_free(uuid, timestamptz, timestamptz, text)', 'EXECUTE') = false
       and has_function_privilege('service_role', 'public.extend_gym_period_free(uuid, timestamptz, timestamptz, text)', 'EXECUTE') = true
       and has_function_privilege('postgres', 'public.extend_gym_period_free(uuid, timestamptz, timestamptz, text)', 'EXECUTE') = true
       and exists (
         select 1
         from public.gyms g
         join p1_34_gym_before before on before.id = g.id
         where g.id = v_gym_id
           and to_jsonb(g) = to_jsonb(before)
       )
       and not exists (
         select 1
         from public.subscriptions s
         where s.gym_id = v_gym_id
       )
      then 'PASS' else 'FAIL'
    end,
    v_anon_message || ' | ' || v_authenticated_message
  );
end;
$$;

select test_name, status, detail
from p1_34_results
order by test_name;

do $$
begin
  if exists (select 1 from p1_34_results where status <> 'PASS') then
    raise exception 'p1_34 tests failed';
  end if;
end;
$$;

rollback;
