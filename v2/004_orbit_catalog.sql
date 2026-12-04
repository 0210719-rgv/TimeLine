-- Draft: apply after testing account isolation and migrating legacy memberships.
begin;
create table public.orbit_apps (
  id text primary key,
  name text not null,
  description text not null,
  route text not null unique,
  available boolean not null default false
);
insert into public.orbit_apps(id,name,description,route,available) values
  ('timeline','TimeLine','Plan projects, milestones and goals.','/timeline',true),
  ('longevity','Longevity Research','Research, journal and track progress.','/longevity',false),
  ('field','Field','Organize ideas on an infinite canvas.','/field',false);

create table public.orbit_plans (
  id text primary key,
  name text not null,
  available boolean not null default false
);
create table public.orbit_plan_apps (
  plan_id text references public.orbit_plans(id),
  app_id text references public.orbit_apps(id),
  primary key(plan_id,app_id)
);
insert into public.orbit_plans(id,name) values
  ('timeline','TimeLine'),('longevity','Longevity Research'),('field','Field'),('all-apps','All apps');
insert into public.orbit_plan_apps values
  ('timeline','timeline'),('longevity','longevity'),('field','field'),
  ('all-apps','timeline'),('all-apps','longevity'),('all-apps','field');

-- Trusted billing integration or an administrator manages grants. A grant can
-- represent a paid subscription, trial, complimentary access or legacy access.
create table public.orbit_access_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.orbit_plans(id),
  source text not null check(source in ('subscription','trial','complimentary','legacy')),
  external_reference text unique,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  revoked_at timestamptz,
  check(ends_at is null or ends_at > starts_at)
);
create index orbit_grants_user on public.orbit_access_grants(user_id,plan_id);
-- Preserve every existing TimeLine member's current access before enforcing billing.
insert into public.orbit_access_grants(user_id,plan_id,source)
  select distinct user_id,'timeline','legacy' from public.workspace_members;

alter table public.orbit_apps enable row level security;
alter table public.orbit_plans enable row level security;
alter table public.orbit_plan_apps enable row level security;
alter table public.orbit_access_grants enable row level security;
revoke all on public.orbit_apps,public.orbit_plans,public.orbit_plan_apps,public.orbit_access_grants from public,anon,authenticated;
grant select on public.orbit_apps,public.orbit_plans,public.orbit_plan_apps to anon,authenticated;
grant select on public.orbit_access_grants to authenticated;
grant select,insert,update on public.orbit_apps,public.orbit_plans,public.orbit_plan_apps,public.orbit_access_grants to service_role;
create policy catalog_read on public.orbit_apps for select to anon,authenticated using(true);
create policy plans_read on public.orbit_plans for select to anon,authenticated using(true);
create policy plan_apps_read on public.orbit_plan_apps for select to anon,authenticated using(true);
create policy own_grants_read on public.orbit_access_grants for select to authenticated using(user_id=(select auth.uid()));

create function public.orbit_has_access(app text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.orbit_access_grants g
    join public.orbit_plan_apps p on p.plan_id=g.plan_id
    where g.user_id=auth.uid() and p.app_id=app and g.revoked_at is null
      and g.starts_at<=now() and (g.ends_at is null or g.ends_at>now())
  );
$$;
revoke all on function public.orbit_has_access(text) from public,anon,authenticated;
grant execute on function public.orbit_has_access(text) to authenticated;

-- Entitlement is checked independently of workspace membership. Restrictive
-- policies are combined with the existing membership policies.
create policy timeline_entitlement on public.timeline_documents as restrictive
  for select to authenticated using ((select public.orbit_has_access('timeline')));
create policy timeline_history_entitlement on public.timeline_document_history as restrictive
  for select to authenticated using ((select public.orbit_has_access('timeline')));
create policy projects_entitlement on public.projects as restrictive
  for select to authenticated using ((select public.orbit_has_access('timeline')));
create policy work_items_entitlement on public.work_items as restrictive
  for select to authenticated using ((select public.orbit_has_access('timeline')));
create policy dependencies_entitlement on public.work_item_dependencies as restrictive
  for select to authenticated using ((select public.orbit_has_access('timeline')));

-- Keep the existing transaction and revision checks behind a single gated RPC.
alter function public.save_timeline_document(uuid,text,text,jsonb,bigint,boolean) set schema app_private;
revoke all on function app_private.save_timeline_document(uuid,text,text,jsonb,bigint,boolean) from public,anon,authenticated;
create function public.save_timeline_document(w uuid,c text,d text,payload jsonb,expected_revision bigint,archive_document boolean default false)
returns public.timeline_documents language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.orbit_has_access('timeline') then
    raise exception 'TimeLine access required' using errcode='42501';
  end if;
  return app_private.save_timeline_document(w,c,d,payload,expected_revision,archive_document);
end;
$$;
revoke all on function public.save_timeline_document(uuid,text,text,jsonb,bigint,boolean) from public,anon,authenticated;
grant execute on function public.save_timeline_document(uuid,text,text,jsonb,bigint,boolean) to authenticated;
commit;
