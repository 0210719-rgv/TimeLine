begin;

-- Keep assistant authorizations separate from Orbit browser sessions.
create table public.orbit_assistant_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_id text not null check (length(client_id) between 1 and 255),
  can_add_task boolean not null default false,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index orbit_assistant_connections_owner_idx
  on public.orbit_assistant_connections(user_id, workspace_id);

alter table public.orbit_assistant_connections enable row level security;
revoke all on public.orbit_assistant_connections from public, anon, authenticated;
grant select on public.orbit_assistant_connections to authenticated;

create policy orbit_assistant_connections_read_own
on public.orbit_assistant_connections for select to authenticated
using (user_id = (select auth.uid()) and coalesce(auth.jwt()->>'client_id','') = '');

create table app_private.orbit_assistant_credentials (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  connection_id uuid not null references public.orbit_assistant_connections(id) on delete cascade,
  kind text not null check (kind in ('authorization_code', 'access_token', 'refresh_token')),
  redirect_uri text,
  code_challenge text,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  check (
    (kind = 'authorization_code' and redirect_uri is not null and code_challenge is not null)
    or (kind <> 'authorization_code' and redirect_uri is null and code_challenge is null)
  )
);

create index orbit_assistant_credentials_connection_idx
  on app_private.orbit_assistant_credentials(connection_id);

alter table app_private.orbit_assistant_credentials enable row level security;
revoke all on app_private.orbit_assistant_credentials from public, anon, authenticated;

create function public.revoke_orbit_assistant_connection(connection uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(auth.jwt()->>'client_id','') <> '' then
    raise exception 'Orbit sign-in required' using errcode = '42501';
  end if;
  update public.orbit_assistant_connections
    set revoked_at = clock_timestamp()
    where id = connection and user_id = auth.uid() and revoked_at is null;
  return found;
end;
$$;

revoke all on function public.revoke_orbit_assistant_connection(uuid) from public, anon, authenticated;
grant execute on function public.revoke_orbit_assistant_connection(uuid) to authenticated;

commit;
