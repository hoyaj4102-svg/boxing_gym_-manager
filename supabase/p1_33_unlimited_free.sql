-- =============================================================================
-- p1_33 Unlimited free for every gym
--
-- Preparation only. Do not apply this file to production until a separate
-- approval. Preview deploys do not run it. CI applies it only to a temporary
-- database.
--
-- Every existing gym may add members with no cap. New accounts are free,
-- with no 14-day trial and no member limit. Paid rows, Toss charges, and
-- billing tables are left in place for gyms that already subscribe.
--
-- Undo is a later approved migration. This file does not delete data.
-- =============================================================================

create or replace function public.gym_effective_member_limit(p_gym_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.gyms where id = p_gym_id) then
    return 0;
  end if;
  return -1;
end;
$$;

comment on function public.gym_effective_member_limit(uuid) is
  'Unlimited for every gym. A missing gym returns 0.';

revoke all on function public.gym_effective_member_limit(uuid) from public;
grant execute on function public.gym_effective_member_limit(uuid) to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gym_id uuid;
  v_gym_name text;
  v_owner_name text;
  v_phone text;
begin
  v_gym_name := nullif(trim(coalesce(new.raw_user_meta_data->>'gym_name', '')), '');
  v_owner_name := coalesce(nullif(trim(coalesce(new.raw_user_meta_data->>'owner_name', '')), ''), split_part(new.email, '@', 1));
  v_phone := coalesce(new.raw_user_meta_data->>'phone', '');

  if v_gym_name is null then
    v_gym_name := coalesce(v_owner_name, 'My Gym') || ' Gym';
  end if;

  insert into public.gyms (
    name,
    owner_name,
    phone,
    plan_code,
    member_limit,
    subscription_status,
    trial_ends_at
  )
  values (
    v_gym_name,
    v_owner_name,
    v_phone,
    'free',
    -1,
    'active',
    now()
  )
  returning id into v_gym_id;

  insert into public.profiles (id, gym_id, name)
  values (new.id, v_gym_id, v_owner_name);

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public;
revoke all on function public.handle_new_user() from anon, authenticated, service_role;
