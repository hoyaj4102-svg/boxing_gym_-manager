-- =============================================================================
-- Rollback for p1_36 gym event notices.
--
-- Re-applying this file is safe. It drops only the event notice tables,
-- their trigger, the event switch table, and the functions added by
-- p1_36_gym_events.sql.
--
-- It does not update gyms, profiles, members, attendance, payments, or
-- auth users.
-- =============================================================================

drop table if exists public.gym_event_registrations;
drop table if exists public.gym_event_rate_buckets;
drop table if exists public.gym_events;

drop function if exists public.confirm_gym_event_fee_paid(uuid, boolean);
drop function if exists public.purge_expired_gym_events();
drop function if exists public.check_gym_event_rate_limit(text, integer, integer);
drop function if exists public.submit_gym_event_registration(text, text, text, text, text, text, boolean, boolean, boolean, text, text);
drop function if exists public.get_public_event(text);
drop function if exists public.gym_events_before_write();
drop function if exists public.gym_event_note_has_health(text);
drop function if exists public.gym_event_display_name(text);
drop function if exists public.gym_event_normalize_name(text);
drop function if exists public.gym_event_format_phone(text);
drop function if exists public.gym_event_normalize_phone(text);
drop function if exists public.generate_gym_event_slug();
drop function if exists public.gym_events_enabled();
drop table if exists private.gym_event_settings;
