-- Additive, idempotent personal workspace provisioning for verified Orbit users.
begin;
create or replace function public.ensure_orbit_workspace()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  workspace uuid;
  config jsonb := '{"users":[],"domains":[],"bases":[],"statuses":[],"priorities":[]}'::jsonb;
begin
  if caller is null or not exists (
    select 1 from auth.users where id = caller and email_confirmed_at is not null
  ) then
    raise exception 'Verified account required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller::text, 0));
  -- Existing memberships, including imported TimeLine workspaces, are preserved.
  select workspace_id into workspace from public.workspace_members
    where user_id = caller order by (role = 'owner') desc, workspace_id limit 1;
  if workspace is not null then return workspace; end if;
  insert into public.workspaces(name) values ('Personal workspace') returning id into workspace;
  insert into public.workspace_members(workspace_id,user_id,role) values (workspace,caller,'owner');
  insert into public.timeline_documents(workspace_id,collection,document_id,body)
    values(workspace,'config','config',config);
  insert into public.timeline_document_history(workspace_id,collection,document_id,revision,body,archived,actor_id)
    values(workspace,'config','config',1,config,false,caller);
  return workspace;
end;
$$;
revoke all on function public.ensure_orbit_workspace() from public, anon, authenticated;
grant execute on function public.ensure_orbit_workspace() to authenticated;
commit;
