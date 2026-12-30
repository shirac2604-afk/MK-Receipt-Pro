# ARCHIVED SQL — DO NOT EXECUTE

Historical reference only (issue #100). Never run against any database, including Staging or Production. This file is not a migration and may contain obsolete security definitions. Every original line is prefixed with a SQL comment marker to prevent execution.

Original path: `supabase/staging/20261222_remove_legacy_signup_trigger.sql`

```text
-- -- Staging-only repair for password-recovery test registration.
-- -- Apply ONLY to Supabase project ymcmmvnfrfntmllytpyu. Never run as a
-- -- production migration. The normal client calls provision_my_business()
-- -- after sign-in; receipt reservation creates a sequence row on first use.
-- --
-- -- Auth signup has no auth.uid() yet. This legacy trigger calls
-- -- provision_staging_test_business(), which writes receipt_sequences and is
-- -- rejected by enforce_business_subscription_write(). Its error rolls back
-- -- auth.users and appears as "Database error saving new user".
-- begin;
--
-- do $$
-- declare
--   v_trigger_function regprocedure;
-- begin
--   select t.tgfoid::regprocedure into v_trigger_function
--   from pg_trigger t
--   where t.tgrelid = 'auth.users'::regclass
--     and t.tgname = 'trg_provision_staging_test_business'
--     and not t.tgisinternal;
--
--   if v_trigger_function is distinct from
--      to_regprocedure('public.provision_staging_test_business()') then
--     raise exception 'STAGING_SIGNUP_TRIGGER_DRIFT';
--   end if;
-- end
-- $$;
--
-- drop trigger trg_provision_staging_test_business on auth.users;
--
-- commit;
--
-- -- Verify separately, read-only:
-- -- select count(*) from pg_trigger
-- --  where tgrelid='auth.users'::regclass
-- --    and tgname='trg_provision_staging_test_business';
-- -- A successful signup via the Staging Auth API should then create auth.users.
-- -- On first authenticated app load, provision_my_business() creates an
-- -- isolated business and a subscription. Do not insert auth.users via SQL.
```
