# Turn auto_renew off for one gym

Production execution requires separate Founder approval. This note is the
procedure only. It does not run the change, and it does not authorize a run.

Prepared for one existing gym, called gym A here, so the Founder can approve
a production apply before 2027-01-27. Do not write that gym's name, id,
email, or period end into this repository. Do not contact the gym from this
change.

Applying `supabase/p1_35_gym_auto_renew_off.sql` creates the functions and
the log table. It does not update a gym. The call below is a separate step.

`public.admin_set_gym_auto_renew_off(uuid, text)` writes only
`gyms.auto_renew`, and only to false. It does not change
`subscription_status`, `plan_code`, `current_period_end`, `complimentary_pro`,
`billing_provider`, billing ids, `updated_at`, or any billing key. A second
call when the flag is already false is a no-op and does not add a log row.

The audit row goes to `public.gym_auto_renew_admin_log` (old value, new
value, `session_user` as actor, reason, timestamp). That table is not
`public.subscriptions`. Owners cannot read it.

Only `service_role` is granted execute, the same gate as
`extend_gym_period_free`. `anon`, `authenticated`, and the gym owner cannot
call it. `postgres` can, because it owns the function.

## 1. Precheck

Run this after Founder approval. Replace the placeholder. Do not commit the
filled-in command.

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -v gym_id='<gym id>' \
  -f supabase/p1_35_gym_auto_renew_off_precheck.sql
```

Stop unless one gym row is returned, `auto_renew` is true, and the plan,
status, and period end are the ones just reviewed. Save this result. Null
gym columns mean the id matched nothing.

## 2. Execute

```sql
select public.admin_set_gym_auto_renew_off(
  '<gym id>'::uuid,
  '<reason>'
);
```

A successful call returns `noop` false, `before_auto_renew` true, and
`after_auto_renew` false. Production execution requires separate Founder
approval.

## 3. Read back

Run the same precheck again.

Stop unless `auto_renew` is false, `latest_admin_action` is `set_off`,
`admin_log_count` is 1, and plan, status, complimentary flag, billing
provider, period end, `updated_at`, and `billing_credential_present` match
the saved precheck.

## 4. Rollback of the flag

This restores `auto_renew` to true only when the latest log row is that
`set_off` and the flag is still false. It appends a `revert_off` row. It
does not change any other gym column.

```sql
select public.admin_revert_gym_auto_renew_off(
  '<gym id>'::uuid,
  '<reason>'
);
```

Read back again. `auto_renew` is true, `latest_admin_action` is
`revert_off`, and the other saved fields still match.

## Down SQL

`supabase/p1_35_gym_auto_renew_off_rollback.sql` drops the two functions and
the log table. It does not change `auto_renew`. Call the revert function
first if the flag should be turned back on. Applying the down SQL deletes
the audit rows with the table.
