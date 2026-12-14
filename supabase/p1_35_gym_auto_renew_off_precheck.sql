-- =============================================================================
-- SELECT-only precheck and read-back for one gym's auto_renew flag.
-- =============================================================================
--
-- No INSERT, UPDATE, DELETE, or function call. No gym id is stored here.
-- Replace the placeholder at execution time and do not commit it.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
--     -v gym_id='<gym id>' \
--     -f supabase/p1_35_gym_auto_renew_off_precheck.sql
--
-- Shows auto_renew, plan, status, complimentary_pro, billing_provider,
-- current_period_end, updated_at, the admin log count, the latest action,
-- and whether a billing credential row exists. It does not show the billing
-- key, customer id, gym name, or email.
--
-- scripts/run-sql-tests.sh applies every non-test SQL file. With gym_id
-- unset, the statement below only reports that the precheck was skipped.

\if :{?gym_id}
select
  g.auto_renew,
  g.plan_code,
  g.subscription_status,
  g.complimentary_pro,
  g.billing_provider,
  g.current_period_end,
  g.updated_at,
  (
    select count(*)
    from public.gym_auto_renew_admin_log l
    where l.gym_id = vars.gym_id
  ) as admin_log_count,
  (
    select l.action
    from public.gym_auto_renew_admin_log l
    where l.gym_id = vars.gym_id
    order by l.seq desc
    limit 1
  ) as latest_admin_action,
  exists (
    select 1
    from private.billing_credentials c
    where c.gym_id = vars.gym_id
  ) as billing_credential_present
from (
  select :'gym_id'::uuid as gym_id
) vars
left join public.gyms g on g.id = vars.gym_id;
\else
select 'precheck_skipped' as precheck_status;
\endif
