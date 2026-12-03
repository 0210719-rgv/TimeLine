-- v0.2 draft migration for a NEW Supabase development database only.
-- No live data, credentials, or personal identifiers. Do not apply to production until RLS tests pass.
begin;
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to authenticated;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  created_at timestamptz not null default now()
);
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','editor','viewer')),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members(user_id, workspace_id);

-- Fixed search path and no caller-supplied identity. Membership provisioning is server-only.
create function app_private.can_access(w uuid, edit_required boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_members m
    where m.workspace_id = w and m.user_id = (select auth.uid())
      and (not edit_required or m.role in ('owner','editor')));
$$;
revoke all on function app_private.can_access(uuid,boolean) from public, anon;
grant execute on function app_private.can_access(uuid,boolean) to authenticated;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  title text not null check (length(btrim(title)) between 1 and 300),
  description text not null default '',
  status text not null default 'planned' check (status in ('idea','planned','active','paused','completed','archived')),
  legacy_id text,
  created_at timestamptz not null default now(),
  unique (workspace_id, id), unique (workspace_id, legacy_id)
);
create table public.work_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  parent_id uuid,
  kind text not null check (kind in ('goal','milestone','task','follow_up','decision')),
  title text not null check (length(btrim(title)) between 1 and 300),
  description text not null default '',
  status text not null default 'open' check (status in ('open','in_progress','waiting','blocked','completed','cancelled')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  target_date date,
  assignee_id uuid,
  legacy_id text,
  created_at timestamptz not null default now(),
  unique (workspace_id,id), unique (workspace_id,project_id,id), unique (workspace_id,project_id,legacy_id),
  foreign key (workspace_id,project_id) references public.projects(workspace_id,id),
  foreign key (workspace_id,project_id,parent_id) references public.work_items(workspace_id,project_id,id),
  foreign key (workspace_id,assignee_id) references public.workspace_members(workspace_id,user_id),
  check (parent_id is distinct from id)
);
create table public.work_item_dependencies (
  workspace_id uuid not null,
  item_id uuid not null,
  prerequisite_id uuid not null,
  primary key (workspace_id,item_id,prerequisite_id),
  foreign key (workspace_id,item_id) references public.work_items(workspace_id,id),
  foreign key (workspace_id,prerequisite_id) references public.work_items(workspace_id,id),
  check (item_id <> prerequisite_id)
);
create index work_items_due_idx on public.work_items(workspace_id,target_date) where status not in ('completed','cancelled');
create index work_items_project_idx on public.work_items(workspace_id,project_id);
create index dependencies_prerequisite_idx on public.work_item_dependencies(workspace_id,prerequisite_id);

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.projects enable row level security;
alter table public.work_items enable row level security;
alter table public.work_item_dependencies enable row level security;

-- Explicit grants: read-only authenticated clients until transactional write API is tested.
revoke all on public.workspaces, public.workspace_members, public.projects, public.work_items, public.work_item_dependencies from public, anon, authenticated;
grant select on public.workspaces, public.workspace_members, public.projects, public.work_items, public.work_item_dependencies to authenticated;
create policy workspaces_read on public.workspaces for select to authenticated using (app_private.can_access(id));
create policy membership_read_own on public.workspace_members for select to authenticated using (user_id = (select auth.uid()));

-- No client write policies in this draft. Implement transactional, workspace-authorized procedures
-- with cycle checks, concurrency control and audit before permitting writes.
do $$
declare t text;
begin
  foreach t in array array['projects','work_items','work_item_dependencies'] loop
    execute format('create policy %I on public.%I for select to authenticated using (app_private.can_access(workspace_id))',t||'_read',t);
  end loop;
end $$;
commit;
