begin;
create table public.orbit_billing (
  user_id uuid references auth.users(id) on delete cascade,
  live boolean not null,
  customer text unique not null,
  reserved_until timestamptz not null default '-infinity',
  version bigint not null default 0,
  primary key(user_id, live)
);
alter table public.orbit_billing enable row level security;
revoke all on public.orbit_billing from public,anon,authenticated;
grant select,insert,update on public.orbit_billing to service_role;

-- Serialize changes against the version read before retrieving Stripe state.
create function public.orbit_sync_subscription(
  buyer uuid, customer_id text, expected_version bigint, subscription_id text,
  offer text, period_start timestamptz, period_end timestamptz
) returns void language plpgsql security invoker set search_path='' as $$
declare ref text := 'stripe:' || subscription_id;
begin
  update public.orbit_billing set version=version+1
    where user_id=buyer and customer=customer_id and live and version=expected_version;
  if not found then raise exception 'Retry subscription sync'; end if;
  if offer is null then
    update public.orbit_access_grants set revoked_at=now()
      where external_reference=ref and source='subscription' and user_id=buyer and revoked_at is null;
  else
    if offer not in ('timeline','field','longevity','all-apps') or period_end is null
       or period_start is null or period_end<=now() then raise exception 'Invalid grant'; end if;
    insert into public.orbit_access_grants(user_id,plan_id,source,external_reference,starts_at,ends_at)
      values(buyer,offer,'subscription',ref,period_start,period_end)
      on conflict (external_reference) do update set plan_id=excluded.plan_id,
      starts_at=excluded.starts_at,ends_at=excluded.ends_at,revoked_at=null
      where orbit_access_grants.user_id=buyer and orbit_access_grants.source='subscription';
  end if;
end $$;
revoke all on function public.orbit_sync_subscription(uuid,text,bigint,text,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.orbit_sync_subscription(uuid,text,bigint,text,text,timestamptz,timestamptz) to service_role;
commit;
