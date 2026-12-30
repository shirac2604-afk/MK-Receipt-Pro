-- Read-only, tenant-scoped export snapshot. The CLI supplies the migration timestamp.
begin;

create function public.get_open_format_snapshot(
  p_business_id uuid, p_device_id uuid, p_from_date date, p_to_date date
) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_business jsonb;
  v_sequence jsonb;
  v_history jsonb;
  v_receipts jsonb;
  v_total bigint;
  v_period_total bigint;
begin
  if (select auth.uid()) is null
     or public.user_has_business_access(p_business_id) is not true then
    raise exception 'OPEN_FORMAT_ACCESS_DENIED';
  end if;
  if not exists (select 1 from public.devices d
                  where d.id = p_device_id and d.business_id = p_business_id
                    and d.revoked_at is null) then
    raise exception 'OPEN_FORMAT_ACCESS_DENIED';
  end if;
  if p_from_date is null or p_to_date is null or p_from_date > p_to_date then
    raise exception 'OPEN_FORMAT_INVALID_DATE_RANGE';
  end if;

  -- STABLE uses the caller's single MVCC snapshot for every SELECT.
  -- No local data, writes, fallback, pagination, or separate status read.
  select jsonb_build_object('businessName',b.business_name,'ownerName',b.owner_name,
                           'businessNumber',b.business_number,'taxStatus',b.tax_status,
                           'address',b.address)
    into v_business from public.businesses b where b.id = p_business_id;
  select jsonb_build_object('nextNumber',s.next_number,'lastIssuedNumber',s.last_issued_number)
    into v_sequence from public.receipt_sequences s where s.business_id = p_business_id;
  if v_business is null or v_sequence is null then
    raise exception 'OPEN_FORMAT_SNAPSHOT_INCOMPLETE';
  end if;

  select count(*), count(*) filter (where r.payment_date between p_from_date and p_to_date)
    into v_total, v_period_total
    from public.receipts r where r.business_id = p_business_id;
  -- Bound the response explicitly rather than silently truncate a legal export.
  if v_total > 100000 or v_period_total > 20000 then
    raise exception 'OPEN_FORMAT_SNAPSHOT_TOO_LARGE';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('number',r.receipt_number,'date',r.payment_date)
                            order by r.receipt_number),'[]'::jsonb)
    into v_history from public.receipts r where r.business_id = p_business_id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id',r.id,'receipt_number',r.receipt_number,'payment_date',r.payment_date,
      'issued_at',r.issued_at,'client_name',r.client_name,'client_phone',r.client_phone,
      'amount_agorot',r.amount_agorot,'payment_method',r.payment_method,
      'reference_number',r.reference_number,'status',r.status) order by r.receipt_number),'[]'::jsonb)
    into v_receipts from public.receipts r
    where r.business_id = p_business_id and r.payment_date between p_from_date and p_to_date;

  return jsonb_build_object('businessId',p_business_id,'snapshotAt',statement_timestamp(),
    'business',v_business,'sequence',v_sequence,'historyCount',v_total,'periodCount',v_period_total,
    'history',v_history,'receipts',v_receipts);
end;
$function$;

revoke all on function public.get_open_format_snapshot(uuid,uuid,date,date) from public, anon;
grant execute on function public.get_open_format_snapshot(uuid,uuid,date,date) to authenticated;

commit;
