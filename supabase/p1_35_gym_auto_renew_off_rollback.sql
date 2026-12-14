-- =============================================================================
-- Down migration for the one-gym auto_renew off functions.
--
-- Re-applying this file is safe. It drops only:
--   public.admin_set_gym_auto_renew_off(uuid, text)
--   public.admin_revert_gym_auto_renew_off(uuid, text)
--   public.gym_auto_renew_admin_log
--
-- It does not update gyms, members, payment attempts, credentials, or
-- subscription history. A gym whose auto_renew was set false stays false.
-- To turn that flag back on, call admin_revert_gym_auto_renew_off before
-- applying this file. Dropping the log removes the audit rows with it.
-- =============================================================================

drop function if exists public.admin_set_gym_auto_renew_off(uuid, text);
drop function if exists public.admin_revert_gym_auto_renew_off(uuid, text);
drop table if exists public.gym_auto_renew_admin_log;
