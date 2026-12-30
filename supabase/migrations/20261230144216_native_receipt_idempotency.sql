-- Native issuance is one transaction: either the receipt and number both
-- commit, or neither does. The caller retains the UUID until acknowledgment.
begin;

create function public.issue_native_receipt(
  p_business_id uuid, p_device_id uuid, p_request_id uuid,
  p_payment_date date, p_customer_id uuid, p_client_name text,
  p_client_phone text, p_client_email text, p_description text,
  p_amount_agorot bigint, p_payment_method text, p_reference_number text
)
returns table(id uuid, receipt_number bigint, issued_at timestamptz, status text)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_reservation uuid;
  v_receipt public.receipts%rowtype;
  v_issued record;
begin
  -- The existing UUID reservation checks membership, device revocation and
  -- scope, and locks the sequence until this outer transaction commits.
  select r.reservation_id into strict v_reservation
    from public.reserve_browser_receipt_number(
      p_business_id, p_device_id, p_request_id, 15
    ) r;

  select r.* into v_receipt
    from public.receipts r
    where r.business_id = p_business_id and r.reservation_id = v_reservation;
  if found then
    -- First committed issuance wins. Clients load the authoritative receipt;
    -- never create or render a new receipt using retry form values.
    return query select v_receipt.id, v_receipt.receipt_number,
      v_receipt.issued_at, v_receipt.status::text;
    return;
  end if;

  select r.* into strict v_issued
    from public.issue_receipt_from_reservation(
      p_business_id, p_device_id, v_reservation, p_payment_date,
      p_customer_id, p_client_name, p_client_phone, p_client_email,
      p_description, p_amount_agorot, p_payment_method, p_reference_number
    ) r;

  if v_issued.id is null then raise exception 'NATIVE_RECEIPT_ISSUE_EMPTY'; end if;
  return query select v_issued.id, v_issued.receipt_number,
    v_issued.issued_at, v_issued.status::text;
end;
$function$;

revoke all on function public.issue_native_receipt(uuid,uuid,uuid,date,uuid,text,text,text,text,bigint,text,text)
  from public, anon, authenticated;
grant execute on function public.issue_native_receipt(uuid,uuid,uuid,date,uuid,text,text,text,text,bigint,text,text)
  to authenticated;

commit;
