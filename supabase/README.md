# Supabase database source of truth

All reviewed, deployable Supabase schema changes belong in `supabase/migrations/`. Never run old bootstrap SQL or archived content. A new change requires review, isolated Staging validation and explicit approval before Production; this repository cleanup applies no SQL.

**Known gap:** the migration history is not a verified full clean-install baseline (see `../SECURITY_PHASE7.md`). Do not use historical scripts to fill the gap. A separately reviewed baseline and empty-DB verification are required before declaring fresh installations supported.

The only non-migration executable SQL exceptions are `../scripts/test-immutable-receipt-pdf.sql` (disposable CI PostgreSQL fixture) and `SECURITY_PHASE7_STAGING_AUDIT.sql` (read-only Staging catalog audit). Neither is a deployable schema migration. The completed Staging-specific signup repair is archived as historical documentation, not an instruction to replay.
