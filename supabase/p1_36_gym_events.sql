-- =============================================================================
-- p1_36 Gym event notices and public registration (DEC-194).
-- Renamed from p1_33_gym_events.sql. Hosted history already has
-- p1_33_unlimited_free, so this file uses the next free number.
--
-- Isolated tables for the embedded event notice feature. This file does not
-- alter gyms, profiles, members, attendance, checkout, subscriptions,
-- payment attempts, webhook events, signup acquisitions, or private.*.
--
-- anon cannot read or write the tables. anon may execute only
-- get_public_event(text), which returns public notice fields and an
-- aggregate registration count. It does not return bank_account, gym_id,
-- or applicant data.
--
-- Server-side switch (DEC-218). private.gym_event_settings holds one row
-- with events_enabled, default false. anon, authenticated, and
-- service_role have no grant on that table, so only the table owner
-- (postgres, through a reviewed migration) can change it.
-- public.gym_events_enabled() reads it. While it is false:
--   * get_public_event returns null for every slug.
--   * the gym owner RLS policies match no row, so authenticated cannot
--     insert, update, delete, or select gym_events, and cannot select or
--     delete gym_event_registrations through PostgREST.
--   * confirm_gym_event_fee_paid and submit_gym_event_registration refuse
--     with EVENTS_DISABLED.
-- Re-applying this file keeps the stored switch value. Turning it on is a
-- separate approval:
--   update private.gym_event_settings set events_enabled = true, updated_at = now() where id;
--
-- Bank account text is returned only by submit_gym_event_registration,
-- which service_role calls after a registration is stored.
-- authenticated gym owners manage their own events and may select or
-- delete their registrations. They cannot update a registration row.
-- Deposit confirmation goes through confirm_gym_event_fee_paid.
--
-- Rate buckets store salted SHA-256 hex keys only. The database never
-- receives a raw IP address or a raw phone number for that table.
--
-- purge_expired_gym_events hard-deletes events whose purge_after has
-- passed (registrations cascade) and stale rate buckets.
--
-- This file does not schedule anything. Production scheduling with pg_cron
-- stays a separate approval. The statement to run there is:
--
--   select cron.schedule(
--     'purge-expired-gym-events',
--     '17 18 * * *',
--     $cron$select public.purge_expired_gym_events()$cron$
--   );
--
-- Idempotent. Re-applying replaces functions, policies, and the trigger
-- and does not rewrite existing rows.
--
-- This file is not run by Vercel preview or by CI against the hosted
-- database. Preview deploys static files only. There is no
-- supabase/migrations history for a hosted integration to apply. Run it
-- on a local disposable database until a separate approval.
--
-- Undo with supabase/p1_36_gym_events_rollback.sql.
-- =============================================================================

create schema if not exists private;

create table if not exists private.gym_event_settings (
  id boolean primary key default true,
  events_enabled boolean not null default false,
  updated_at timestamptz not null default pg_catalog.now(),
  constraint gym_event_settings_single_row check (id)
);

insert into private.gym_event_settings (id, events_enabled)
values (true, false)
on conflict (id) do nothing;

alter table private.gym_event_settings enable row level security;
alter table private.gym_event_settings force row level security;
revoke all on table private.gym_event_settings from public, anon, authenticated, service_role;

create or replace function public.gym_events_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select coalesce(
    (select s.events_enabled from private.gym_event_settings s where s.id),
    false
  );
$fn$;

create table if not exists public.gym_events (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  slug text not null,
  title text not null,
  description text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text not null default '',
  fee_amount integer not null default 0,
  bank_account text not null default '',
  contact_phone text not null default '',
  registration_deadline timestamptz,
  max_participants integer not null default 500,
  status text not null default 'open',
  purge_after timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gym_events_slug_unique unique (slug),
  constraint gym_events_slug_shape check (
    char_length(slug) between 10 and 64
    and slug ~ '^[a-f0-9]+$'
  ),
  constraint gym_events_title_len check (char_length(btrim(title)) between 1 and 120),
  constraint gym_events_description_len check (char_length(description) <= 4000),
  constraint gym_events_location_len check (char_length(location) <= 200),
  constraint gym_events_fee_nonnegative check (fee_amount between 0 and 100000000),
  constraint gym_events_bank_len check (char_length(bank_account) <= 80),
  constraint gym_events_contact_len check (char_length(contact_phone) <= 40),
  constraint gym_events_capacity check (max_participants between 1 and 500),
  constraint gym_events_status check (status in ('open', 'closed')),
  constraint gym_events_ends_after_start check (ends_at is null or ends_at >= starts_at)
);

create index if not exists gym_events_gym_id_idx
  on public.gym_events (gym_id);

create index if not exists gym_events_purge_after_idx
  on public.gym_events (purge_after);

comment on table public.gym_events is
  'Owner-managed event notices. Public reads go through get_public_event only.';

comment on column public.gym_events.bank_account is
  'Deposit instructions. Returned only after submit_gym_event_registration succeeds.';

comment on column public.gym_events.purge_after is
  'Hard-delete at event end plus 30 days. The write trigger sets this.';

create table if not exists public.gym_event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.gym_events (id) on delete cascade,
  gym_id uuid not null references public.gyms (id) on delete cascade,
  applicant_name text not null,
  applicant_phone text not null,
  participant_name text not null,
  affiliation text not null default '',
  phone_key text not null,
  name_key text not null,
  attending boolean not null default true,
  note text not null default '',
  is_under_14_guardian_confirmed boolean not null default false,
  fee_paid_reported boolean not null default false,
  fee_paid_confirmed boolean not null default false,
  fee_paid_confirmed_at timestamptz,
  idempotency_key text not null,
  consent_version text not null,
  consented_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint gym_event_registrations_identity unique (event_id, name_key, phone_key),
  constraint gym_event_registrations_idempotency unique (event_id, idempotency_key),
  constraint gym_event_registrations_applicant_name_len check (
    char_length(btrim(applicant_name)) between 1 and 40
  ),
  constraint gym_event_registrations_participant_name_len check (
    char_length(btrim(participant_name)) between 1 and 40
  ),
  constraint gym_event_registrations_phone_len check (
    char_length(applicant_phone) between 8 and 20
  ),
  constraint gym_event_registrations_phone_key check (phone_key ~ '^0[0-9]{8,14}$'),
  constraint gym_event_registrations_name_key check (char_length(name_key) between 1 and 40),
  constraint gym_event_registrations_affiliation_len check (char_length(affiliation) <= 80),
  constraint gym_event_registrations_note_len check (char_length(note) <= 500),
  constraint gym_event_registrations_idempotency_len check (
    char_length(idempotency_key) between 8 and 80
    and idempotency_key ~ '^[A-Za-z0-9_-]+$'
  ),
  -- Keep this literal aligned with api/e.js and event-register CONSENT_VERSION.
  -- When the privacy policy takes effect, change it to that policy's version.
  -- The draft policy uses privacy-[시행일] until the effective date is set.
  constraint gym_event_registrations_consent_version check (
    consent_version = 'event-registration-2026-12-13'
  ),
  constraint gym_event_registrations_confirmed_pair check (
    (fee_paid_confirmed = false and fee_paid_confirmed_at is null)
    or (fee_paid_confirmed = true and fee_paid_confirmed_at is not null)
  )
);

create index if not exists gym_event_registrations_event_id_idx
  on public.gym_event_registrations (event_id);

create index if not exists gym_event_registrations_gym_id_idx
  on public.gym_event_registrations (gym_id);

comment on table public.gym_event_registrations is
  'Event registration rows. Owners select or delete. Deposit confirmation is a function.';

create table if not exists public.gym_event_rate_buckets (
  bucket_key text primary key,
  window_start timestamptz not null,
  hit_count integer not null,
  constraint gym_event_rate_buckets_key_hash check (bucket_key ~ '^[a-f0-9]{64}$'),
  constraint gym_event_rate_buckets_hits check (hit_count >= 0 and hit_count <= 1000000)
);

comment on table public.gym_event_rate_buckets is
  'Salted SHA-256 rate-limit buckets. Never store a raw IP address or phone number.';

create or replace function public.generate_gym_event_slug()
returns text
language plpgsql
volatile
security invoker
set search_path = ''
as $fn$
declare
  v_slug text;
begin
  if pg_catalog.to_regprocedure('extensions.gen_random_bytes(integer)') is not null then
    execute 'select pg_catalog.encode(extensions.gen_random_bytes(16), ''hex'')' into v_slug;
  elsif pg_catalog.to_regprocedure('public.gen_random_bytes(integer)') is not null then
    execute 'select pg_catalog.encode(public.gen_random_bytes(16), ''hex'')' into v_slug;
  else
    raise exception 'GYM_EVENT_SLUG_UNAVAILABLE' using errcode = '55000';
  end if;

  if v_slug is null or pg_catalog.char_length(v_slug) < 10 then
    raise exception 'GYM_EVENT_SLUG_FAILED' using errcode = '55000';
  end if;
  return v_slug;
end;
$fn$;

create or replace function public.gym_event_normalize_phone(p_value text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $fn$
  with digits as (
    select nullif(
      pg_catalog.regexp_replace(coalesce(p_value, ''), '[^0-9]', '', 'g'),
      ''
    ) as raw
  ),
  local_digits as (
    select case
      when raw ~ '^82[0-9]{8,12}$' then '0' || pg_catalog.substr(raw, 3)
      else raw
    end as digits
    from digits
  )
  select case
    when digits ~ '^0[0-9]{8,14}$' then digits
    else null
  end
  from local_digits
$fn$;

create or replace function public.gym_event_format_phone(p_value text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $fn$
  select case
    when digits is null then null
    when digits ~ '^01[0-9]{9}$' then
      pg_catalog.substring(digits, 1, 3)
      || '-'
      || pg_catalog.substring(digits, 4, 4)
      || '-'
      || pg_catalog.substring(digits, 8, 4)
    else digits
  end
  from (
    select public.gym_event_normalize_phone(p_value) as digits
  ) normalized
$fn$;

create or replace function public.gym_event_normalize_name(p_value text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $fn$
  select nullif(
    pg_catalog.lower(
      pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_value, '')), '[[:space:]]+', '', 'g')
    ),
    ''
  )
$fn$;

create or replace function public.gym_event_display_name(p_value text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $fn$
  select nullif(
    pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_value, '')), '[[:space:]]+', ' ', 'g'),
    ''
  )
$fn$;

create or replace function public.gym_event_note_has_health(p_value text)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $fn$
  select pg_catalog.btrim(coalesce(p_value, '')) ~* '(알레르기|복용약|복용|부상|질병|지병|allergy|medication|injury)'
$fn$;

create or replace function public.gym_events_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_end timestamptz;
  v_try integer := 0;
  v_gym uuid;
begin
  if tg_op = 'INSERT' then
    v_gym := public.current_gym_id();
    if v_gym is not null then
      new.gym_id := v_gym;
    end if;
    if new.gym_id is null then
      raise exception 'GYM_REQUIRED' using errcode = '23502';
    end if;

    loop
      v_try := v_try + 1;
      new.slug := public.generate_gym_event_slug();
      exit when not exists (
        select 1
        from public.gym_events existing
        where existing.slug = new.slug
      );
      if v_try >= 5 then
        raise exception 'GYM_EVENT_SLUG_FAILED' using errcode = '55000';
      end if;
    end loop;
    new.created_at := pg_catalog.now();
  else
    new.id := old.id;
    new.gym_id := old.gym_id;
    new.slug := old.slug;
    new.created_at := old.created_at;
  end if;

  if new.title is null or pg_catalog.btrim(new.title) = '' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  new.title := pg_catalog.btrim(new.title);
  new.description := coalesce(new.description, '');
  new.location := coalesce(new.location, '');
  new.bank_account := pg_catalog.btrim(coalesce(new.bank_account, ''));
  new.contact_phone := pg_catalog.btrim(coalesce(new.contact_phone, ''));
  new.fee_amount := coalesce(new.fee_amount, 0);
  new.max_participants := coalesce(new.max_participants, 500);
  if new.status is null then
    new.status := 'open';
  end if;
  if new.ends_at is not null and new.ends_at < new.starts_at then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  v_end := coalesce(new.ends_at, new.starts_at);
  if v_end is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  new.purge_after := v_end + '30 days'::pg_catalog.interval;
  new.updated_at := pg_catalog.now();
  return new;
end;
$fn$;

drop trigger if exists gym_events_before_write on public.gym_events;
create trigger gym_events_before_write
before insert or update on public.gym_events
for each row
execute function public.gym_events_before_write();

create or replace function public.get_public_event(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_event public.gym_events%rowtype;
  v_count integer;
begin
  if not public.gym_events_enabled() then
    return null;
  end if;

  if p_slug is null or p_slug !~ '^[a-f0-9]{10,64}$' then
    return null;
  end if;

  select *
  into v_event
  from public.gym_events
  where slug = p_slug;

  if not found then
    return null;
  end if;

  select count(*)::integer
  into v_count
  from public.gym_event_registrations
  where event_id = v_event.id;

  return pg_catalog.jsonb_build_object(
    'slug', v_event.slug,
    'title', v_event.title,
    'description', v_event.description,
    'starts_at', v_event.starts_at,
    'ends_at', v_event.ends_at,
    'location', v_event.location,
    'fee_amount', v_event.fee_amount,
    'contact_phone', v_event.contact_phone,
    'registration_deadline', v_event.registration_deadline,
    'max_participants', v_event.max_participants,
    'status', v_event.status,
    'registration_count', v_count,
    'registration_open', (
      v_event.status = 'open'
      and v_event.purge_after > pg_catalog.now()
      and (v_event.registration_deadline is null or v_event.registration_deadline > pg_catalog.now())
      and v_count < v_event.max_participants
    )
  );
end;
$fn$;

comment on function public.get_public_event(text) is
  'Public event notice. Omits deposit instructions, gym id, and applicant rows.';

create or replace function public.submit_gym_event_registration(
  p_slug text,
  p_applicant_name text,
  p_applicant_phone text,
  p_participant_name text,
  p_affiliation text,
  p_note text,
  p_attending boolean,
  p_is_under_14_guardian_confirmed boolean,
  p_fee_paid_reported boolean,
  p_idempotency_key text,
  p_consent_version text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_event public.gym_events%rowtype;
  v_existing public.gym_event_registrations%rowtype;
  v_applicant text;
  v_participant text;
  v_name_key text;
  v_phone_key text;
  v_phone_display text;
  v_affiliation text;
  v_note text;
  v_idem text;
  v_count integer;
  v_id uuid;
begin
  if not public.gym_events_enabled() then
    raise exception 'EVENTS_DISABLED' using errcode = '42501';
  end if;

  -- Same label as api/e.js CONSENT_VERSION. Align it with the privacy policy version when that policy takes effect.
  if p_consent_version is distinct from 'event-registration-2026-12-13' then
    raise exception 'CONSENT_REQUIRED' using errcode = '22023';
  end if;

  v_idem := pg_catalog.btrim(coalesce(p_idempotency_key, ''));
  if v_idem !~ '^[A-Za-z0-9_-]{8,80}$' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  if p_slug is null or p_slug !~ '^[a-f0-9]{10,64}$' then
    raise exception 'EVENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  v_applicant := public.gym_event_display_name(p_applicant_name);
  v_participant := public.gym_event_display_name(p_participant_name);
  v_name_key := public.gym_event_normalize_name(p_participant_name);
  v_phone_key := public.gym_event_normalize_phone(p_applicant_phone);
  v_phone_display := public.gym_event_format_phone(p_applicant_phone);
  v_affiliation := coalesce(public.gym_event_display_name(p_affiliation), '');
  v_note := coalesce(
    pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_note, '')), '[[:space:]]+', ' ', 'g'),
    ''
  );

  if v_applicant is null or pg_catalog.char_length(v_applicant) > 40
     or v_participant is null or pg_catalog.char_length(v_participant) > 40
     or v_name_key is null or pg_catalog.char_length(v_name_key) > 40
     or v_phone_key is null or v_phone_display is null
     or pg_catalog.char_length(v_affiliation) > 80
     or pg_catalog.char_length(v_note) > 500 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  if public.gym_event_note_has_health(v_note) then
    raise exception 'HEALTH_NOTE_REJECTED' using errcode = '22023';
  end if;

  select *
  into v_event
  from public.gym_events
  where slug = p_slug
  for update;

  if not found then
    raise exception 'EVENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_event.status <> 'open'
     or v_event.purge_after <= pg_catalog.now()
     or (v_event.registration_deadline is not null and v_event.registration_deadline <= pg_catalog.now()) then
    raise exception 'EVENT_CLOSED' using errcode = 'P0001';
  end if;

  select *
  into v_existing
  from public.gym_event_registrations
  where event_id = v_event.id
    and idempotency_key = v_idem;

  if found then
    if v_existing.name_key is distinct from v_name_key
       or v_existing.phone_key is distinct from v_phone_key then
      raise exception 'IDEMPOTENCY_CONFLICT' using errcode = '23505';
    end if;

    if coalesce(p_fee_paid_reported, false) and v_existing.fee_paid_reported = false then
      update public.gym_event_registrations
      set fee_paid_reported = true
      where id = v_existing.id
        and fee_paid_reported = false;
      v_existing.fee_paid_reported := true;
    end if;

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'registration_id', v_existing.id,
      'bank_account', v_event.bank_account,
      'fee_amount', v_event.fee_amount,
      'title', v_event.title,
      'fee_paid_reported', v_existing.fee_paid_reported,
      'replayed', true
    );
  end if;

  select count(*)::integer
  into v_count
  from public.gym_event_registrations
  where event_id = v_event.id;

  if v_count >= v_event.max_participants then
    raise exception 'EVENT_FULL' using errcode = 'P0001';
  end if;

  begin
    insert into public.gym_event_registrations (
      event_id,
      gym_id,
      applicant_name,
      applicant_phone,
      participant_name,
      affiliation,
      phone_key,
      name_key,
      attending,
      note,
      is_under_14_guardian_confirmed,
      fee_paid_reported,
      fee_paid_confirmed,
      fee_paid_confirmed_at,
      idempotency_key,
      consent_version,
      consented_at
    ) values (
      v_event.id,
      v_event.gym_id,
      v_applicant,
      v_phone_display,
      v_participant,
      v_affiliation,
      v_phone_key,
      v_name_key,
      coalesce(p_attending, true),
      v_note,
      coalesce(p_is_under_14_guardian_confirmed, false),
      coalesce(p_fee_paid_reported, false),
      false,
      null,
      v_idem,
      'event-registration-2026-12-13',
      pg_catalog.now()
    )
    returning id into v_id;
  exception
    when unique_violation then
      select *
      into v_existing
      from public.gym_event_registrations
      where event_id = v_event.id
        and idempotency_key = v_idem;

      if found
         and v_existing.name_key = v_name_key
         and v_existing.phone_key = v_phone_key then
        return pg_catalog.jsonb_build_object(
          'ok', true,
          'registration_id', v_existing.id,
          'bank_account', v_event.bank_account,
          'fee_amount', v_event.fee_amount,
          'title', v_event.title,
          'fee_paid_reported', v_existing.fee_paid_reported,
          'replayed', true
        );
      end if;
      raise exception 'DUPLICATE_REGISTRATION' using errcode = '23505';
  end;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'registration_id', v_id,
    'bank_account', v_event.bank_account,
    'fee_amount', v_event.fee_amount,
    'title', v_event.title,
    'fee_paid_reported', coalesce(p_fee_paid_reported, false),
    'replayed', false
  );
end;
$fn$;

create or replace function public.check_gym_event_rate_limit(
  p_bucket_key text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_hits integer;
begin
  if p_bucket_key is null or p_bucket_key !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_BUCKET' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 1000
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  insert into public.gym_event_rate_buckets as bucket (bucket_key, window_start, hit_count)
  values (p_bucket_key, pg_catalog.now(), 1)
  on conflict (bucket_key) do update
  set
    hit_count = case
      when bucket.window_start <= pg_catalog.now() - pg_catalog.make_interval(secs => p_window_seconds)
        then 1
      else bucket.hit_count + 1
    end,
    window_start = case
      when bucket.window_start <= pg_catalog.now() - pg_catalog.make_interval(secs => p_window_seconds)
        then pg_catalog.now()
      else bucket.window_start
    end
  returning hit_count into v_hits;

  return v_hits <= p_limit;
end;
$fn$;

create or replace function public.purge_expired_gym_events()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_registrations integer;
  v_events integer;
  v_buckets integer;
begin
  select count(*)::integer
  into v_registrations
  from public.gym_event_registrations as registration
  join public.gym_events as event on event.id = registration.event_id
  where event.purge_after <= pg_catalog.now();

  delete from public.gym_events
  where purge_after <= pg_catalog.now();
  get diagnostics v_events = row_count;

  delete from public.gym_event_rate_buckets
  where window_start <= pg_catalog.now() - '2 days'::pg_catalog.interval;
  get diagnostics v_buckets = row_count;

  return pg_catalog.jsonb_build_object(
    'events_deleted', v_events,
    'registrations_deleted', v_registrations,
    'buckets_deleted', v_buckets
  );
end;
$fn$;

create or replace function public.confirm_gym_event_fee_paid(
  p_registration_id uuid,
  p_confirmed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_gym uuid;
  v_id uuid;
  v_confirmed boolean;
  v_confirmed_at timestamptz;
begin
  if not public.gym_events_enabled() then
    raise exception 'EVENTS_DISABLED' using errcode = '42501';
  end if;

  if p_registration_id is null or p_confirmed is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  v_gym := public.current_gym_id();
  if v_gym is null then
    raise exception 'GYM_NOT_FOUND' using errcode = '42501';
  end if;

  update public.gym_event_registrations
  set
    fee_paid_confirmed = p_confirmed,
    fee_paid_confirmed_at = case
      when p_confirmed then pg_catalog.now()
      else null
    end
  where id = p_registration_id
    and gym_id = v_gym
  returning id, fee_paid_confirmed, fee_paid_confirmed_at
  into v_id, v_confirmed, v_confirmed_at;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'registration_id', v_id,
    'fee_paid_confirmed', v_confirmed,
    'fee_paid_confirmed_at', v_confirmed_at
  );
end;
$fn$;

alter table public.gym_events enable row level security;
alter table public.gym_event_registrations enable row level security;
alter table public.gym_event_rate_buckets enable row level security;
alter table public.gym_events force row level security;
alter table public.gym_event_registrations force row level security;
alter table public.gym_event_rate_buckets force row level security;

revoke all on table public.gym_events from public, anon, authenticated, service_role;
revoke all on table public.gym_event_registrations from public, anon, authenticated, service_role;
revoke all on table public.gym_event_rate_buckets from public, anon, authenticated, service_role;

grant select, insert, update, delete on table public.gym_events to authenticated;
grant select, delete on table public.gym_event_registrations to authenticated;

drop policy if exists "Gym owners manage own events" on public.gym_events;
create policy "Gym owners manage own events"
on public.gym_events
for all
to authenticated
using ((select public.gym_events_enabled()) and gym_id = (select public.current_gym_id()))
with check ((select public.gym_events_enabled()) and gym_id = (select public.current_gym_id()));

drop policy if exists "Gym owners read own event registrations" on public.gym_event_registrations;
create policy "Gym owners read own event registrations"
on public.gym_event_registrations
for select
to authenticated
using ((select public.gym_events_enabled()) and gym_id = (select public.current_gym_id()));

drop policy if exists "Gym owners delete own event registrations" on public.gym_event_registrations;
create policy "Gym owners delete own event registrations"
on public.gym_event_registrations
for delete
to authenticated
using ((select public.gym_events_enabled()) and gym_id = (select public.current_gym_id()));

-- Hosted Supabase grants execute on a new public function to anon,
-- authenticated, and service_role, plus the Postgres default public grant.
-- Revoke every API role, then grant only the role that may call it.

revoke all on function public.generate_gym_event_slug() from public, anon, authenticated, service_role;
revoke all on function public.gym_event_normalize_phone(text) from public, anon, authenticated, service_role;
revoke all on function public.gym_event_format_phone(text) from public, anon, authenticated, service_role;
revoke all on function public.gym_event_normalize_name(text) from public, anon, authenticated, service_role;
revoke all on function public.gym_event_display_name(text) from public, anon, authenticated, service_role;
revoke all on function public.gym_event_note_has_health(text) from public, anon, authenticated, service_role;
revoke all on function public.gym_events_before_write() from public, anon, authenticated, service_role;

revoke all on function public.gym_events_enabled() from public, anon, authenticated, service_role;
-- The gym owner RLS policies call this as authenticated. It returns only the switch value.
grant execute on function public.gym_events_enabled() to authenticated;

revoke all on function public.get_public_event(text) from public, anon, authenticated, service_role;
grant execute on function public.get_public_event(text) to anon;

revoke all on function public.submit_gym_event_registration(text, text, text, text, text, text, boolean, boolean, boolean, text, text) from public, anon, authenticated, service_role;
grant execute on function public.submit_gym_event_registration(text, text, text, text, text, text, boolean, boolean, boolean, text, text) to service_role;

revoke all on function public.check_gym_event_rate_limit(text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.check_gym_event_rate_limit(text, integer, integer) to service_role;

revoke all on function public.purge_expired_gym_events() from public, anon, authenticated, service_role;
grant execute on function public.purge_expired_gym_events() to service_role;

revoke all on function public.confirm_gym_event_fee_paid(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.confirm_gym_event_fee_paid(uuid, boolean) to authenticated;

