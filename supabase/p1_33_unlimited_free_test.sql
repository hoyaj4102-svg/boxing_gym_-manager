-- Synthetic check that every gym is unlimited and new accounts are not trials.
-- Rolls back. Does not read or write a production gym.

begin;

create temp table p1_33_results (
  test_name text not null,
  status text not null check (status in ('PASS', 'FAIL')),
  detail text not null
) on commit drop;

create temp table p1_33_context (
  free_gym_id uuid not null,
  user_id uuid not null
) on commit drop;

insert into p1_33_context
select gen_random_uuid(), gen_random_uuid();

insert into public.gyms (
  id, name, owner_name, phone, plan_code, member_limit, subscription_status
)
select free_gym_id, 'P1-33 Synthetic Free', 'Synthetic Owner', '000-000-0000', 'free', 20, 'expired'
from p1_33_context;

insert into p1_33_results (test_name, status, detail)
select
  'effective limit is unlimited for a free gym and 0 when the gym is missing',
  case
    when public.gym_effective_member_limit(free_gym_id) = -1
     and public.gym_effective_member_limit(gen_random_uuid()) = 0
    then 'PASS' else 'FAIL'
  end,
  public.gym_effective_member_limit(free_gym_id)::text
from p1_33_context;

insert into public.members (gym_id, name, start_date, expire_date)
select free_gym_id, 'Synthetic Member ' || gs, current_date, current_date + 30
from p1_33_context
cross join generate_series(1, 21) as gs;

insert into p1_33_results (test_name, status, detail)
select
  'a free gym accepts member 21',
  case when count(*) = 21 then 'PASS' else 'FAIL' end,
  count(*)::text
from public.members m
join p1_33_context ctx on ctx.free_gym_id = m.gym_id;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data
)
select user_id, '00000000-0000-0000-0000-000000000000'::uuid, 'authenticated', 'authenticated',
       'p1_33_signup@example.invalid', '', now(), now(), now(),
       '{"provider":"email","providers":["email"]}'::jsonb,
       '{"gym_name":"P1-33 Signup Gym"}'::jsonb
from p1_33_context;

insert into p1_33_results (test_name, status, detail)
select
  'signup creates a free gym with no trial and no member cap',
  case
    when g.plan_code = 'free'
     and g.member_limit = -1
     and g.subscription_status = 'active'
     and g.subscription_status <> 'trialing'
     and position('14 days' in pg_get_functiondef('public.handle_new_user()'::regprocedure)) = 0
    then 'PASS' else 'FAIL'
  end,
  coalesce(g.plan_code, 'missing') || ' limit ' || coalesce(g.member_limit::text, 'null')
from p1_33_context ctx
join public.profiles p on p.id = ctx.user_id
join public.gyms g on g.id = p.gym_id;

select test_name, status, detail from p1_33_results order by test_name;

rollback;
