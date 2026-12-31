#!/usr/bin/env bash
set -euo pipefail
# CI fixture only. The target is a disposable PostgreSQL service, not Supabase.
test "${CI:-}" = true
psql=(psql -h 127.0.0.1 -p 5432 -U postgres -d receipt_idempotency_fixture -v ON_ERROR_STOP=1)
"${psql[@]}" <<'SQL'
create role anon;
create role authenticated;
create schema auth;
create schema extensions;
create function auth.uid() returns uuid language sql stable as $$ select '11111111-1111-4111-8111-111111111111'::uuid $$;
create function public.user_has_business_access(b uuid) returns boolean language sql stable as $$ select b='22222222-2222-4222-8222-222222222222'::uuid $$;
create table public.devices(id uuid primary key,business_id uuid,revoked_at timestamptz);
create table public.receipt_sequences(business_id uuid primary key,next_number bigint,last_issued_number bigint,updated_at timestamptz default now());
create table public.receipt_number_reservations(id uuid primary key,business_id uuid,device_id uuid,receipt_number bigint,status text,expires_at timestamptz);
create table public.receipts(id uuid primary key,business_id uuid,reservation_id uuid unique,receipt_number bigint,issued_at timestamptz,status text);
alter table public.receipts enable row level security;
create policy receipt_read on public.receipts for select to authenticated using (public.user_has_business_access(business_id));
grant select on public.receipts to authenticated;
insert into public.devices values ('33333333-3333-4333-8333-333333333333','22222222-2222-4222-8222-222222222222',null),('55555555-5555-4555-8555-555555555555','22222222-2222-4222-8222-222222222222',null);
-- Minimal test double for the existing issuance RPC: the actual canonical
-- UUID allocator and new wrapper are applied below, not archived SQL.
create function public.issue_receipt_from_reservation(b uuid,d uuid,r uuid,p date,c uuid,n text,ph text,e text,descr text,a bigint,m text,ref text)
returns table(id uuid,receipt_number bigint,issued_at timestamptz,status text)
language plpgsql security definer set search_path=public as $$
declare v receipt_number_reservations%rowtype;
begin
 if a<=0 then raise exception 'TEST_INVALID_AMOUNT'; end if;
 select x.* into strict v from receipt_number_reservations x where x.id=r and x.business_id=b and x.device_id=d and x.status='reserved' for update;
 perform pg_sleep(0.15);
 update receipt_number_reservations x set status='consumed' where x.id=r;
 update receipt_sequences x set last_issued_number=v.receipt_number where x.business_id=b;
 return query insert into public.receipts as x values(gen_random_uuid(),b,r,v.receipt_number,now(),'active') returning x.id,x.receipt_number,x.issued_at,x.status;
end $$;
SQL
"${psql[@]}" -f supabase/migrations/20261203110000_idempotent_web_receipt_reservation.sql
"${psql[@]}" -f supabase/migrations/20261230144216_native_receipt_idempotency.sql
business=22222222-2222-4222-8222-222222222222
device=33333333-3333-4333-8333-333333333333
request=44444444-4444-4444-8444-444444444444
call_issue(){
 "${psql[@]}" -Atq -c "set role authenticated; select id,receipt_number from public.issue_native_receipt('$business','$2','$1','2026-12-30',null,'synthetic',null,null,'fixture',$3,'cash',null);"
}
# Invalid invoice must roll back both the allocation and the receipt.
if call_issue 66666666-6666-4666-8666-666666666666 "$device" 0; then exit 1; fi
test "$("${psql[@]}" -Atq -c 'select count(*) from receipt_number_reservations')" = 0
test "$("${psql[@]}" -Atq -c 'select count(*) from receipt_sequences')" = 0
# Simulate concurrent / lost-response retries: identical UUID must return identical row.
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
call_issue "$request" "$device" 12000 > "$tmp/first" & p1=$!
call_issue "$request" "$device" 12000 > "$tmp/second" & p2=$!
wait "$p1"; wait "$p2"; cmp "$tmp/first" "$tmp/second"
call_issue "$request" "$device" 24000 > "$tmp/retry"; cmp "$tmp/first" "$tmp/retry"
test "$("${psql[@]}" -Atq -c 'select count(*) from receipts')" = 1
test "$("${psql[@]}" -Atq -c 'select next_number from receipt_sequences')" = 1002
if call_issue "$request" 55555555-5555-4555-8555-555555555555 12000; then exit 1; fi
test "$("${psql[@]}" -Atq -c "select has_function_privilege('anon','public.issue_native_receipt(uuid,uuid,uuid,date,uuid,text,text,text,text,bigint,text,text)','EXECUTE')")" = f
call_issue 77777777-7777-4777-8777-777777777777 "$device" 12000
test "$("${psql[@]}" -Atq -c 'select count(*) from receipts')" = 2
test "$("${psql[@]}" -Atq -c 'select next_number from receipt_sequences')" = 1003
echo 'Native idempotency: fixture passed'
