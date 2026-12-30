"""Disposable GitHub CI PostgreSQL only; never connect to a shared project."""
import os
from pathlib import Path
import subprocess

assert os.environ.get("GITHUB_ACTIONS") == "true", "CI disposable database only"
assert os.environ.get("PGHOST") == "localhost" and os.environ.get("PGDATABASE") == "postgres"
root = Path(__file__).resolve().parents[1]
migrations = list((root / "supabase/migrations").glob("*_open_format_snapshot.sql"))
assert len(migrations) == 1
setup = """
create role anon;
create role authenticated;
create schema auth;
grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function public.user_has_business_access(b uuid) returns boolean language sql stable
as $$ select auth.uid() is not null and b::text=current_setting('test.business_id',true) $$;
create table public.businesses(id uuid primary key,business_name text,owner_name text,business_number text,tax_status text,address text);
create table public.devices(id uuid primary key,business_id uuid,revoked_at timestamptz);
create table public.receipt_sequences(business_id uuid primary key,next_number bigint,last_issued_number bigint);
create table public.receipts(id uuid primary key,business_id uuid,receipt_number bigint,payment_date date,issued_at timestamptz,
 client_name text,client_phone text,amount_agorot bigint,payment_method text,reference_number text,status text);
alter table public.businesses enable row level security;
alter table public.devices enable row level security;
alter table public.receipt_sequences enable row level security;
alter table public.receipts enable row level security;
create policy own_business on public.businesses for select to authenticated using (public.user_has_business_access(id));
create policy own_devices on public.devices for select to authenticated using (public.user_has_business_access(business_id));
create policy own_sequences on public.receipt_sequences for select to authenticated using (public.user_has_business_access(business_id));
create policy own_receipts on public.receipts for select to authenticated using (public.user_has_business_access(business_id));
grant select on public.businesses,public.devices,public.receipt_sequences,public.receipts to authenticated;
insert into public.businesses values
 ('00000000-0000-0000-0000-000000000001','A','Owner','999999999','exempt',null),
 ('00000000-0000-0000-0000-000000000002','B','Other','888888888','exempt',null);
insert into public.devices values
 ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001',null),
 ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000001',now());
insert into public.receipt_sequences values ('00000000-0000-0000-0000-000000000001',2003,2002);
insert into public.receipts
select md5(n::text)::uuid,'00000000-0000-0000-0000-000000000001',n,
 case when n=2002 then date '2026-09-01' else date '2026-08-01' end,now(),
 'Synthetic',null,100,'cash',null,case when n=1501 then 'cancelled' else 'active' end
from generate_series(1001,2002) n;
insert into public.receipts values
 ('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000002',1001,'2026-08-01',now(),'Foreign',null,900,'cash',null,'active');
"""
checks = """
do $$ begin
 if has_function_privilege('anon','public.get_open_format_snapshot(uuid,uuid,date,date)','EXECUTE') then
   raise exception 'anonymous access allowed';
 end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000006';
set test.business_id = '00000000-0000-0000-0000-000000000001';
do $test$
declare
 business uuid := '00000000-0000-0000-0000-000000000001';
 device uuid := '00000000-0000-0000-0000-000000000003';
 s jsonb;
 begin
 s:=public.get_open_format_snapshot(business,device,'2026-08-01','2026-08-31');
 if (s->>'historyCount')::int is distinct from 1002 or (s->>'periodCount')::int is distinct from 1001
    or jsonb_array_length(s->'history') is distinct from 1002 or jsonb_array_length(s->'receipts') is distinct from 1001 then
   raise exception 'incorrect or truncated tenant snapshot';
 end if;
 if s->'receipts'->500->>'status' is distinct from 'cancelled'
    or s->'receipts'->500->>'receipt_number' is distinct from '1501'
    or s->'sequence'->>'nextNumber' is distinct from '2003'
    or s->'business'->>'businessNumber' is distinct from '999999999' then
   raise exception 'wrong status, sequence or profile';
 end if;
 begin
   perform public.get_open_format_snapshot('00000000-0000-0000-0000-000000000002',device,'2026-08-01','2026-08-31');
   raise exception 'foreign tenant accepted';
 exception when others then if sqlerrm<>'OPEN_FORMAT_ACCESS_DENIED' then raise; end if; end;
 begin
   perform public.get_open_format_snapshot(business,'00000000-0000-0000-0000-000000000004','2026-08-01','2026-08-31');
   raise exception 'revoked device accepted';
 exception when others then if sqlerrm<>'OPEN_FORMAT_ACCESS_DENIED' then raise; end if; end;
 begin
   perform public.get_open_format_snapshot(business,device,'2026-08-31','2026-08-01');
   raise exception 'invalid range accepted';
 exception when others then if sqlerrm<>'OPEN_FORMAT_INVALID_DATE_RANGE' then raise; end if; end;
 end;
$test$;
reset role;
do $$ begin
 if (select count(*) from public.receipts)<>1003 then raise exception 'source mutated'; end if;
end $$;
"""
subprocess.run(["psql", "-X", "-v", "ON_ERROR_STOP=1"], input=setup+migrations[0].read_text(encoding="utf-8")+checks,
               text=True, check=True, cwd=root)
