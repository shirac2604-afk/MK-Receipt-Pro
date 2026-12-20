\set ON_ERROR_STOP on

-- Disposable CI PostgreSQL only. The IDs and document paths below are synthetic.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create schema storage;
create table storage.objects(bucket_id text not null,name text not null);
alter table storage.objects enable row level security;
create policy mk_receipt_documents_update on storage.objects for update using (true);
create table public.receipts(
 id uuid primary key,business_id uuid not null,receipt_number bigint not null,
 status text not null,pdf_storage_key text,updated_at timestamptz default now()
);
create function public.user_has_business_access(p_business_id uuid) returns boolean
language sql stable as $$
 select p_business_id::text=current_setting('test.business_id',true)
$$;

insert into public.receipts(id,business_id,receipt_number,status) values
 ('00000000-0000-4000-8000-000000000001','a1383149-793c-4eab-a540-176c0549b79b',42,'active'),
 ('00000000-0000-4000-8000-000000000002','a1383149-793c-4eab-a540-176c0549b79b',43,'active'),
 ('00000000-0000-4000-8000-000000000003','a1383149-793c-4eab-a540-176c0549b79b',44,'cancelled');
insert into storage.objects(bucket_id,name) values
 ('receipt-documents','a1383149-793c-4eab-a540-176c0549b79b/00000000-0000-4000-8000-000000000001/receipt-42.pdf'),
 ('receipt-documents','a1383149-793c-4eab-a540-176c0549b79b/00000000-0000-4000-8000-000000000001/123-receipt-42.pdf');

\i supabase/migrations/20261202120000_immutable_receipt_pdf_link.sql

set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set test.business_id = 'a1383149-793c-4eab-a540-176c0549b79b';

do $test$
declare
 b uuid:='a1383149-793c-4eab-a540-176c0549b79b';
 other uuid:='b1383149-793c-4eab-a540-176c0549b79b';
 r uuid:='00000000-0000-4000-8000-000000000001';
 key text:=b::text||'/'||r::text||'/receipt-42.pdf';
 replacement text:=b::text||'/'||r::text||'/123-receipt-42.pdf';
 rejected boolean;
begin
 if has_function_privilege('anon','public.link_receipt_pdf_storage_key(uuid,uuid,text)','EXECUTE') then
  raise exception 'anon can call PDF link RPC';
 end if;
 if not has_function_privilege('authenticated','public.link_receipt_pdf_storage_key(uuid,uuid,text)','EXECUTE') then
  raise exception 'authenticated cannot call PDF link RPC';
 end if;
 if exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='mk_receipt_documents_update') then
  raise exception 'storage replacement policy remains';
 end if;
 perform public.link_receipt_pdf_storage_key(b,r,key);
 perform public.link_receipt_pdf_storage_key(b,r,key);
 if (select pdf_storage_key from public.receipts where id=r) is distinct from key then
  raise exception 'original PDF link not stable';
 end if;

 rejected:=false;
 begin
  perform public.link_receipt_pdf_storage_key(b,r,replacement);
 exception when others then
  rejected:=sqlerrm='RECEIPT_PDF_ALREADY_LINKED';
 end;
 if not rejected then raise exception 'replacement PDF was accepted'; end if;

 rejected:=false;
 begin
  perform public.link_receipt_pdf_storage_key(other,r,key);
 exception when others then
  rejected:=sqlerrm='BUSINESS_ACCESS_DENIED';
 end;
 if not rejected then raise exception 'foreign business access was accepted'; end if;

 rejected:=false;
 begin
  perform public.link_receipt_pdf_storage_key(b,'00000000-0000-4000-8000-000000000002',
   b::text||'/00000000-0000-4000-8000-000000000002/receipt-43.pdf');
 exception when others then
  rejected:=sqlerrm='RECEIPT_PDF_OBJECT_NOT_FOUND';
 end;
 if not rejected then raise exception 'missing PDF object was accepted'; end if;

 rejected:=false;
 begin
  perform public.link_receipt_pdf_storage_key(b,'00000000-0000-4000-8000-000000000003',
   b::text||'/00000000-0000-4000-8000-000000000003/receipt-44.pdf');
 exception when others then
  rejected:=sqlerrm='RECEIPT_NOT_ACTIVE_OR_NOT_FOUND';
 end;
 if not rejected then raise exception 'cancelled receipt link was accepted'; end if;
end
$test$;
select 'PASS: isolated immutable receipt PDF SQL checks' as result;
