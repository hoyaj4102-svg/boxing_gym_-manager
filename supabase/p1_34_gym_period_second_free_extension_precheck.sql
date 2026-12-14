-- =============================================================================
-- SELECT-only precheck for one free period extension of one calendar month.
-- =============================================================================
--
-- No INSERT, UPDATE, DELETE, or function call. No gym id is stored in this
-- file. Replace the placeholders at execution time and do not commit them.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
--     -v gym_id='<gym id>' \
--     -v expected_end='<current period end>' \
--     -f supabase/p1_34_gym_period_second_free_extension_precheck.sql
--
-- Shows current_period_end, plan_code, subscription_status, auto_renew
-- (boolean only), the free-extension history count, the computed new end
-- (expected_end + interval '1 month'), whether the expected end matches,
-- and whether that new end is inside the per-call 90-day cap.
-- auto_renew is displayed and is not an input. Pausing billing is separate.
--
-- scripts/run-sql-tests.sh applies every non-test SQL file. With either
-- variable unset, the statement below only reports that the precheck was
-- skipped.

\if :{?gym_id}
\if :{?expected_end}
select
  g.current_period_end,
  g.plan_code,
  g.subscription_status,
  g.auto_renew,
  (
    select count(*)
    from public.subscriptions s
    where s.gym_id = vars.gym_id
      and s.amount_krw = 0
      and s.provider = 'manual'
      and s.raw->>'reason' = 'free_period_extension'
  ) as free_extension_history_count,
  vars.expected_end + interval '1 month' as computed_new_end,
  g.current_period_end is not distinct from vars.expected_end as expected_end_matches,
  (
    g.current_period_end is not null
    and vars.expected_end + interval '1 month' > g.current_period_end
    and vars.expected_end + interval '1 month' <= g.current_period_end + interval '90 days'
    and vars.expected_end + interval '1 month' > now()
  ) as within_per_call_cap
from (
  select
    :'gym_id'::uuid as gym_id,
    :'expected_end'::timestamptz as expected_end
) vars
left join public.gyms g on g.id = vars.gym_id;
\else
select 'precheck_skipped' as precheck_status;
\endif
\else
select 'precheck_skipped' as precheck_status;
\endif
