-- Browser receipt issuance needs a registered device before reserving a number.
-- Keep the existing access check and revoked-device tombstones intact.
begin;

alter table public.devices drop constraint if exists devices_platform_check;
alter table public.devices add constraint devices_platform_check
  check (platform in ('windows', 'android', 'web'));

alter table public.devices drop constraint if exists devices_platform_allowed;
alter table public.devices add constraint devices_platform_allowed
  check (platform in ('windows', 'android', 'web'));

create or replace function public.register_device(
  p_business_id uuid,
  p_device_key text,
  p_platform text,
  p_display_name text default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null or not public.user_has_business_access(p_business_id) then
    raise exception 'BUSINESS_ACCESS_DENIED';
  end if;

  if p_platform not in ('windows', 'android', 'web') then
    raise exception 'INVALID_PLATFORM';
  end if;

  insert into public.devices(
    business_id, device_key, platform, display_name, last_seen_at, revoked_at, revoked_by
  ) values (
    p_business_id, p_device_key, p_platform, p_display_name, now(), null, null
  )
  on conflict(business_id, device_key)
  do update set
    last_seen_at=now(),
    display_name=excluded.display_name
  where public.devices.revoked_at is null
  returning id into v_id;

  if v_id is null then
    raise exception 'DEVICE_REVOKED';
  end if;

  return v_id;
end;
$function$;

revoke all on function public.register_device(uuid, text, text, text) from public, anon;
grant execute on function public.register_device(uuid, text, text, text) to authenticated;

commit;
