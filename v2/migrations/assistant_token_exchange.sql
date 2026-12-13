begin;

create table app_private.orbit_assistant_broker_config (
  singleton boolean primary key default true check (singleton),
  key_hash bytea not null check (octet_length(key_hash)=32)
);
alter table app_private.orbit_assistant_broker_config enable row level security;
revoke all on app_private.orbit_assistant_broker_config from public, anon, authenticated;

create function app_private.is_orbit_assistant_broker(broker_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select length(broker_key) between 32 and 128 and exists (
    select 1 from app_private.orbit_assistant_broker_config
    where key_hash=pg_catalog.sha256(pg_catalog.convert_to(broker_key,'UTF8'))
  );
$$;
revoke all on function app_private.is_orbit_assistant_broker(text) from public, anon, authenticated;

-- Keep issuance and exchange server-only. RPCs require the dedicated broker key.
create function public.issue_orbit_assistant_code(
  broker_key text, owner_id uuid, workspace uuid, client text, allow_task boolean,
  redirect_target text, pkce_challenge text, code_hash bytea
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare connection uuid;
begin
  if app_private.is_orbit_assistant_broker(broker_key) is not true then
    raise exception 'Broker access required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.workspace_members m where m.workspace_id = workspace and m.user_id = owner_id
  ) then raise exception 'Workspace membership required' using errcode = '42501'; end if;
  if pkce_challenge is null or pkce_challenge !~ '^[A-Za-z0-9_-]{43}$'
    or redirect_target is null or redirect_target !~ '^https://' then
    raise exception 'Invalid authorization parameters' using errcode = '22023';
  end if;
  insert into public.orbit_assistant_connections(user_id,workspace_id,client_id,can_add_task)
    values(owner_id,workspace,client,allow_task) returning id into connection;
  insert into app_private.orbit_assistant_credentials(token_hash,connection_id,kind,redirect_uri,code_challenge,expires_at)
    values(code_hash,connection,'authorization_code',redirect_target,pkce_challenge,clock_timestamp()+interval '5 minutes');
  return connection;
end;
$$;

create function public.exchange_orbit_assistant_credential(
  broker_key text, previous_hash bytea, credential_kind text, client text,
  redirect_target text, pkce_challenge text, access_hash bytea, refresh_hash bytea
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare connection uuid;
begin
  if app_private.is_orbit_assistant_broker(broker_key) is not true then
    raise exception 'Broker access required' using errcode = '42501';
  end if;
  if credential_kind is null or credential_kind not in ('authorization_code','refresh_token') then return null; end if;
  -- Serialize exchanges and revocation on the connection row.
  select c.id into connection
  from public.orbit_assistant_connections c
  join app_private.orbit_assistant_credentials t on t.connection_id = c.id
  where t.token_hash = previous_hash and c.client_id = client and c.revoked_at is null
  for update of c;
  if connection is null then return null; end if;
  update app_private.orbit_assistant_credentials t set consumed_at = clock_timestamp()
  where t.token_hash = previous_hash and t.connection_id = connection
    and t.kind = credential_kind and t.consumed_at is null and t.expires_at > clock_timestamp()
    and (t.kind = 'refresh_token' or (t.redirect_uri = redirect_target and t.code_challenge = pkce_challenge));
  if not found then return null; end if;
  insert into app_private.orbit_assistant_credentials(token_hash,connection_id,kind,expires_at)
  values(access_hash,connection,'access_token',clock_timestamp()+interval '1 hour'),
        (refresh_hash,connection,'refresh_token',clock_timestamp()+interval '90 days');
  return connection;
end;
$$;

revoke all on function public.issue_orbit_assistant_code(text,uuid,uuid,text,boolean,text,text,bytea) from public, anon, authenticated;
revoke all on function public.exchange_orbit_assistant_credential(text,bytea,text,text,text,text,bytea,bytea) from public, anon, authenticated;
grant execute on function public.issue_orbit_assistant_code(text,uuid,uuid,text,boolean,text,text,bytea) to anon;
grant execute on function public.exchange_orbit_assistant_credential(text,bytea,text,text,text,text,bytea,bytea) to anon;

commit;
