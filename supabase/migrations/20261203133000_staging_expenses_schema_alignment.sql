-- The receipt staging project still has the first, five-column expenses table.
-- Add the fields needed for private browser and Android expense-edit QA.
-- Existing staging fixtures retain their amounts, descriptions and attachments;
-- the nullable columns intentionally require no backfill of old records.
-- Production already has these columns, so each ADD is a no-op there.
alter table public.expenses
  add column if not exists expense_date date,
  add column if not exists supplier_name text,
  add column if not exists category text,
  add column if not exists payment_method text,
  add column if not exists notes text,
  add column if not exists attachment_original_name text,
  add column if not exists revision bigint default 1,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();
