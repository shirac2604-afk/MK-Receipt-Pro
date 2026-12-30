# Staging signup repair, 22 December 2026

Target: **MK-Receipt-Pro-Phase9-Staging** (project `ymcmmvnfrfntmllytpyu`) only. This is an operational repair for the separate Android Staging APK, not a Production schema migration.

## Evidence

- The owner's test signup reached Supabase Auth `/signup` and returned HTTP 500 with `SUBSCRIPTION_WRITE_ACCESS_REQUIRED`.
- `auth.users` had zero rows before the repair. `/recover` had returned HTTP 200 twice; this is not evidence of delivery for an unknown account.
- The legacy `trg_provision_staging_test_business` trigger on `auth.users` inserts into `receipt_sequences` during signup. The receipt sequence write guard requires an authenticated user with subscription access, while signup has no `auth.uid()` yet.
- Android's `BusinessProvider` calls `provision_my_business()` after authenticated sign-in if there is no membership. That RPC creates a business, owner membership, and subscription. The receipt reservation RPC creates a sequence row when needed.

## Change

The one-off Staging repair is retained as [non-executable history](../../docs/archive/legacy-sql/supabase/staging/20261222_remove_legacy_signup_trigger.sql.md). Do not replay it against any database. If a similar problem recurs, review the actual Staging schema and propose a new approved migration. Do not insert a user directly into `auth.users`.

## Verify

1. Confirm the trigger is absent in Staging, the receipt write guard remains enabled, and `auth.users` was not mutated by the migration.
2. In the separate Staging APK, register using the owner's existing mailbox and a different password from Production. Do not place credentials or reset links in GitHub/chat. Confirm the account in email if requested.
3. Confirm authenticated startup creates a membership and trial/owner subscription in Staging only. Do not create real business data or receipts.
4. Request recovery, open the email link on the phone, set a new Staging password, and verify sign-in with it. The exact `mkreceiptprotest://auth/recovery` callback must be in Staging Additional Redirect URLs.
5. If email delivery fails, inspect Auth logs and the reset-email template; do not claim end-to-end success until the phone test passes.
