-- A browser may lose the HTTP response to a successful number allocation.
-- Repeating with the same caller-generated UUID returns the original number.
-- Existing Android and Windows reservation RPCs remain unchanged.
begin;

create or replace function public.reserve_browser_receipt_number(
  p_business_id uuid,
  p_device_id uuid,
  p_reservation_id uuid,
  p_ttl_minutes integer default 15
)
returns table(reservation_id uuid, receipt_number bigint, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_existing public.receipt_number_reservations%rowtype;
  v_number bigint;
  v_expires timestamptz;
begin
  if (select auth.uid()) is null
     or not public.user_has_business_access(p_business_id) then
    raise exception 'BUSINESS_ACCESS_DENIED';
  end if;
  if p_reservation_id is null or p_device_id is null then
    raise exception 'INVALID_RESERVATION_REQUEST';
  end if;

  perform 1 from public.devices d
   where d.id = p_device_id and d.business_id = p_business_id
     and d.revoked_at is null
   for key share;
  if not found then
    raise exception 'DEVICE_REVOKED_OR_NOT_REGISTERED';
  end if;

  -- The sequence row serializes all number allocations within one business.
  insert into public.receipt_sequences(business_id,next_number,last_issued_number)
  values(p_business_id,1001,1000)
  on conflict (business_id) do nothing;

  select s.next_number into v_number
    from public.receipt_sequences s
   where s.business_id = p_business_id
   for update;

  select r.* into v_existing from public.receipt_number_reservations r
   where r.id = p_reservation_id;
  if found then
    if v_existing.business_id <> p_business_id or v_existing.device_id <> p_device_id then
      raise exception 'RESERVATION_SCOPE_MISMATCH';
    end if;
    return query select v_existing.id,v_existing.receipt_number,v_existing.expires_at;
    return;
  end if;

  update public.receipt_sequences s
     set next_number=v_number+1,updated_at=now()
   where s.business_id = p_business_id;

  v_expires:=now()+make_interval(mins=>greatest(1,least(coalesce(p_ttl_minutes,15),30)));
  insert into public.receipt_number_reservations(
    id,business_id,device_id,receipt_number,status,expires_at
  ) values(p_reservation_id,p_business_id,p_device_id,v_number,'reserved',v_expires);

  return query select p_reservation_id,v_number,v_expires;
end;
$function$;

revoke all on function public.reserve_browser_receipt_number(uuid,uuid,uuid,integer) from public, anon;
grant execute on function public.reserve_browser_receipt_number(uuid,uuid,uuid,integer) to authenticated;

commit;
