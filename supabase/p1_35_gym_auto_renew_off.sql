-- =============================================================================
-- Turn auto_renew off for exactly one gym, and revert that one change.
-- =============================================================================
--
-- Preparation only. Applying this file creates two functions and one log
-- table. It does not update a gym, and it does not contain a gym id.
-- Do not apply it to production until a separate Founder approval.
--
--   select public.admin_set_gym_auto_renew_off('<gym id>'::uuid, '<reason>');
--
-- The only gym column written is auto_renew, and only from true to false.
-- subscription_status, plan_code, current_period_end, complimentary_pro,
-- billing_provider, billing ids, and updated_at are not changed.
-- Billing keys are not read. app.allow_billing_update lets the existing
-- billing guard accept this one column. app.preserve_updated_at asks the
-- existing gyms_zz_keep_updated_at trigger to keep updated_at. Triggers
-- are not disabled. If that trigger is missing, the call raises
-- GYM_AUTO_RENEW_ROW_MISMATCH and writes nothing.
--
-- public.subscriptions is the plan and period history, and the gym owner
-- can read those rows. An auto_renew change is not a period, so this file
-- uses public.gym_auto_renew_admin_log instead. Row level security is on
-- and there is no policy. anon and authenticated have no privileges.
-- service_role may select the log for a read-back. Inserts go through the
-- functions, which are security definer.
--
-- Execute is revoked from public, anon, and authenticated, including the
-- explicit grants hosted Supabase adds on a new public function. Execute
-- is granted to service_role only, the same gate as
-- extend_gym_period_free. There is no separate platform-admin table.
--
-- A second call when auto_renew is already false returns a no-op and does
-- not insert another log row.
--
-- Undo the flag with
-- public.admin_revert_gym_auto_renew_off(gym_id, reason).
-- It sets auto_renew back to true only when the latest log row for that
-- gym is this function's set_off row and the flag is still false.
-- Remove the functions and the log, without changing any gym, with
-- supabase/p1_35_gym_auto_renew_off_rollback.sql.
-- =============================================================================

create table if not exists public.gym_auto_renew_admin_log (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  gym_id uuid not null references public.gyms (id) on delete cascade,
  action text not null,
  old_auto_renew boolean not null,
  new_auto_renew boolean not null,
  actor text not null,
  reason text not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint gym_auto_renew_admin_log_action_chk
    check (action in ('set_off', 'revert_off')),
  constraint gym_auto_renew_admin_log_transition_chk
    check (
      (action = 'set_off' and old_auto_renew and not new_auto_renew)
      or (action = 'revert_off' and not old_auto_renew and new_auto_renew)
    ),
  constraint gym_auto_renew_admin_log_reason_chk
    check (length(reason) between 1 and 200),
  constraint gym_auto_renew_admin_log_actor_chk
    check (length(actor) between 1 and 200)
);

create index if not exists gym_auto_renew_admin_log_gym_seq_idx
  on public.gym_auto_renew_admin_log (gym_id, seq desc);

comment on table public.gym_auto_renew_admin_log is
  'Admin audit of auto_renew off and its revert. No client policy. Owners cannot read it.';

alter table public.gym_auto_renew_admin_log enable row level security;
alter table public.gym_auto_renew_admin_log force row level security;

revoke all on table public.gym_auto_renew_admin_log from public;
revoke all on table public.gym_auto_renew_admin_log from anon, authenticated;
revoke all on table public.gym_auto_renew_admin_log from service_role;
grant select on table public.gym_auto_renew_admin_log to service_role;


create or replace function public.admin_set_gym_auto_renew_off(
  p_gym_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := btrim(p_reason);
  v_before jsonb;
  v_after jsonb;
  v_updated integer;
  v_history_count integer;
begin
  if p_gym_id is null then
    raise exception 'GYM_AUTO_RENEW_TARGET_COUNT';
  end if;

  if v_reason is null or length(v_reason) = 0 or length(v_reason) > 200 then
    raise exception 'GYM_AUTO_RENEW_REASON_REQUIRED';
  end if;

  select to_jsonb(g)
  into v_before
  from public.gyms g
  where g.id = p_gym_id
  for update;

  if v_before is null then
    raise exception 'GYM_AUTO_RENEW_TARGET_COUNT';
  end if;

  if (v_before->>'auto_renew')::boolean is not true then
    if (v_before->>'auto_renew')::boolean is not false then
      raise exception 'GYM_AUTO_RENEW_ROW_MISMATCH';
    end if;

    select count(*)
    into v_history_count
    from public.gym_auto_renew_admin_log l
    where l.gym_id = p_gym_id;

    return jsonb_build_object(
      'noop', true,
      'before_auto_renew', false,
      'after_auto_renew', false,
      'history_count', v_history_count
    );
  end if;

  begin
    perform set_config('app.allow_billing_update', '1', true);
    perform set_config('app.preserve_updated_at', '1', true);

    update public.gyms
    set auto_renew = false
    where id = p_gym_id
      and auto_renew = true;

    get diagnostics v_updated = row_count;

    perform set_config('app.allow_billing_update', '', true);
    perform set_config('app.preserve_updated_at', '', true);
  exception when others then
    perform set_config('app.allow_billing_update', '', true);
    perform set_config('app.preserve_updated_at', '', true);
    raise;
  end;

  if v_updated <> 1 then
    raise exception 'GYM_AUTO_RENEW_ROW_MISMATCH';
  end if;

  select to_jsonb(g)
  into v_after
  from public.gyms g
  where g.id = p_gym_id;

  if v_after is null
     or (v_after->>'auto_renew')::boolean is distinct from false
     or (v_after - 'auto_renew') is distinct from (v_before - 'auto_renew') then
    raise exception 'GYM_AUTO_RENEW_ROW_MISMATCH';
  end if;

  insert into public.gym_auto_renew_admin_log (
    gym_id,
    action,
    old_auto_renew,
    new_auto_renew,
    actor,
    reason
  )
  values (
    p_gym_id,
    'set_off',
    true,
    false,
    session_user::text,
    v_reason
  );

  select count(*)
  into v_history_count
  from public.gym_auto_renew_admin_log l
  where l.gym_id = p_gym_id;

  return jsonb_build_object(
    'noop', false,
    'before_auto_renew', true,
    'after_auto_renew', false,
    'history_count', v_history_count
  );
end;
$$;

comment on function public.admin_set_gym_auto_renew_off(uuid, text) is
  'Sets one gym auto_renew flag to false and appends one admin log row. Does not read billing credentials.';

revoke all on function public.admin_set_gym_auto_renew_off(uuid, text) from public;
revoke all on function public.admin_set_gym_auto_renew_off(uuid, text) from anon, authenticated;
grant execute on function public.admin_set_gym_auto_renew_off(uuid, text) to service_role;


create or replace function public.admin_revert_gym_auto_renew_off(
  p_gym_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := btrim(p_reason);
  v_before jsonb;
  v_after jsonb;
  v_action text;
  v_old boolean;
  v_new boolean;
  v_updated integer;
  v_history_count integer;
begin
  if p_gym_id is null then
    raise exception 'GYM_AUTO_RENEW_TARGET_COUNT';
  end if;

  if v_reason is null or length(v_reason) = 0 or length(v_reason) > 200 then
    raise exception 'GYM_AUTO_RENEW_REASON_REQUIRED';
  end if;

  select to_jsonb(g)
  into v_before
  from public.gyms g
  where g.id = p_gym_id
  for update;

  if v_before is null then
    raise exception 'GYM_AUTO_RENEW_TARGET_COUNT';
  end if;

  select l.action, l.old_auto_renew, l.new_auto_renew
  into v_action, v_old, v_new
  from public.gym_auto_renew_admin_log l
  where l.gym_id = p_gym_id
  order by l.seq desc
  limit 1
  for update;

  if not found
     or v_action is distinct from 'set_off'
     or v_old is distinct from true
     or v_new is distinct from false then
    raise exception 'GYM_AUTO_RENEW_REVERT_BLOCKED:HISTORY';
  end if;

  if (v_before->>'auto_renew')::boolean is distinct from false then
    raise exception 'GYM_AUTO_RENEW_REVERT_BLOCKED:STATE';
  end if;

  begin
    perform set_config('app.allow_billing_update', '1', true);
    perform set_config('app.preserve_updated_at', '1', true);

    update public.gyms
    set auto_renew = true
    where id = p_gym_id
      and auto_renew = false;

    get diagnostics v_updated = row_count;

    perform set_config('app.allow_billing_update', '', true);
    perform set_config('app.preserve_updated_at', '', true);
  exception when others then
    perform set_config('app.allow_billing_update', '', true);
    perform set_config('app.preserve_updated_at', '', true);
    raise;
  end;

  if v_updated <> 1 then
    raise exception 'GYM_AUTO_RENEW_ROW_MISMATCH';
  end if;

  select to_jsonb(g)
  into v_after
  from public.gyms g
  where g.id = p_gym_id;

  if v_after is null
     or (v_after->>'auto_renew')::boolean is distinct from true
     or (v_after - 'auto_renew') is distinct from (v_before - 'auto_renew') then
    raise exception 'GYM_AUTO_RENEW_ROW_MISMATCH';
  end if;

  insert into public.gym_auto_renew_admin_log (
    gym_id,
    action,
    old_auto_renew,
    new_auto_renew,
    actor,
    reason
  )
  values (
    p_gym_id,
    'revert_off',
    false,
    true,
    session_user::text,
    v_reason
  );

  select count(*)
  into v_history_count
  from public.gym_auto_renew_admin_log l
  where l.gym_id = p_gym_id;

  return jsonb_build_object(
    'noop', false,
    'before_auto_renew', false,
    'after_auto_renew', true,
    'history_count', v_history_count
  );
end;
$$;

comment on function public.admin_revert_gym_auto_renew_off(uuid, text) is
  'Restores auto_renew to true only when the latest admin log row turned it off and the flag is still false.';

revoke all on function public.admin_revert_gym_auto_renew_off(uuid, text) from public;
revoke all on function public.admin_revert_gym_auto_renew_off(uuid, text) from anon, authenticated;
grant execute on function public.admin_revert_gym_auto_renew_off(uuid, text) to service_role;
