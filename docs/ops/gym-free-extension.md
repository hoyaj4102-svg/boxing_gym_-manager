# Free period extension

Production execution requires separate Founder approval. This note is the
procedure only. It does not run the change, and it does not authorize a run.

Prepared for one existing paid gym, called gym A here. Do not write that
gym's name, id, email, or period end into this repository. The function is
already installed by `supabase/p1_27_gym_period_free_extension.sql`. No new
migration is required.

`public.extend_gym_period_free` writes only `gyms.current_period_end` and one
`public.subscriptions` history row (`amount_krw` 0, `provider` `manual`,
`raw.reason` `free_period_extension`). It does not change `auto_renew`,
`billing_provider`, `plan_code`, or `subscription_status`. Pausing or
resuming billing is a separate decision.

The per-call cap is 90 days from the current end. A second extension is a
new call whose expected end is the end already stored. One calendar month
(`interval '1 month'`) fits inside that cap. The same arguments again are a
no-op. A stale expected end fails and writes nothing.

Only `postgres` and `service_role` can execute the function. `anon` and
`authenticated` cannot.

## Before the call

Run the SELECT-only precheck after Founder approval. Replace both
placeholders. Do not commit the filled-in command.

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -v gym_id='<gym id>' \
  -v expected_end='<current period end>' \
  -f supabase/p1_34_gym_period_second_free_extension_precheck.sql
```

Stop unless the row shows plan `pro`, status `active`,
`expected_end_matches` true, and `within_per_call_cap` true. The cap flag
requires the computed end to be later than the stored end, within 90 days
of that end, and after `now()`. `auto_renew` is a boolean for review only.
Null gym columns mean the id matched nothing.

## Extend

`<current period end>` below is the end stored now (after any earlier
extension), not the original paid end.

```sql
select public.extend_gym_period_free(
  '<gym id>'::uuid,
  '<current period end>'::timestamptz,
  '<current period end>'::timestamptz + interval '1 month',
  '<reason>'
);
```

Production execution requires separate Founder approval.

## Rollback

Undo the latest extension first. Pass the extended end that call wrote.
This restores the previous end and deletes that history row only. An earlier
free-extension row stays. Revert refuses when a successful payment was
recorded after that extension.

```sql
select public.revert_gym_period_free_extension(
  '<gym id>'::uuid,
  '<extended period end>'::timestamptz
);
```

To undo an earlier extension as well, repeat the revert with the end that
the previous revert restored.
