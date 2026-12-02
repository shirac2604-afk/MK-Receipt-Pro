-- Keep the original receipt document stable across Android, Windows and browser clients.
-- Apply to a test project first; do not change existing receipts or PDF objects.
begin;

create or replace function public.link_receipt_pdf_storage_key(
  p_business_id uuid,
  p_receipt_id uuid,
  p_pdf_storage_key text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_number bigint;
  v_existing_key text;
begin
  if (select auth.uid()) is null
     or not public.user_has_business_access(p_business_id) then
    raise exception 'BUSINESS_ACCESS_DENIED';
  end if;

  select r.receipt_number, r.pdf_storage_key
    into v_number, v_existing_key
    from public.receipts r
   where r.id = p_receipt_id
     and r.business_id = p_business_id
     and r.status = 'active'
   for update;
  if not found then
    raise exception 'RECEIPT_NOT_ACTIVE_OR_NOT_FOUND';
  end if;

  if p_pdf_storage_key is null
     or char_length(p_pdf_storage_key) > 1024
     or p_pdf_storage_key !~ (
       '^' || p_business_id::text || '/' || p_receipt_id::text ||
       '/([0-9]+-)?receipt-' || v_number::text || '[.]pdf$'
     ) then
    raise exception 'INVALID_RECEIPT_PDF_STORAGE_KEY';
  end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'receipt-documents'
      and o.name = p_pdf_storage_key
  ) then
    raise exception 'RECEIPT_PDF_OBJECT_NOT_FOUND';
  end if;

  if v_existing_key is not null then
    if v_existing_key <> p_pdf_storage_key then
      raise exception 'RECEIPT_PDF_ALREADY_LINKED';
    end if;
    return;
  end if;

  update public.receipts r
     set pdf_storage_key = p_pdf_storage_key,
         updated_at = now()
   where r.id = p_receipt_id
     and r.business_id = p_business_id
     and r.status = 'active';
end;
$function$;

revoke all on function public.link_receipt_pdf_storage_key(uuid, uuid, text) from public, anon;
grant execute on function public.link_receipt_pdf_storage_key(uuid, uuid, text) to authenticated;

-- Existing uploads use upsert:false. Users can INSERT a new receipt PDF
-- and SELECT it, but cannot replace bytes of an existing receipt object.
drop policy if exists mk_receipt_documents_update on storage.objects;

commit;
