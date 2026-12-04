-- Shared private document storage for Field and Longevity Research.
begin;
create table public.orbit_app_documents (
  workspace_id uuid not null references public.workspaces(id),
  user_id uuid not null references auth.users(id),
  app_id text not null references public.orbit_apps(id) check(app_id in ('field','longevity')),
  document_id text not null check(length(document_id) between 1 and 200),
  body jsonb not null check(jsonb_typeof(body)='object' and octet_length(body::text)<=12000000),
  revision bigint not null default 1 check(revision>0),
  archived boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key(workspace_id,user_id,app_id,document_id)
);
alter table public.orbit_app_documents enable row level security;
revoke all on public.orbit_app_documents from public,anon,authenticated;
grant select on public.orbit_app_documents to authenticated;
create policy own_app_documents on public.orbit_app_documents for select to authenticated using (
  user_id=(select auth.uid()) and app_private.can_access(workspace_id) and public.orbit_has_access(app_id)
);

create function public.save_orbit_app_document(w uuid,app text,d text,payload jsonb,expected_revision bigint,archive_document boolean default false)
returns public.orbit_app_documents language plpgsql security definer set search_path='' as $$
declare caller uuid:=auth.uid(); saved public.orbit_app_documents;
begin
  if caller is null or app not in ('field','longevity') or not public.orbit_has_access(app) or not app_private.can_access(w,true) then
    raise exception 'Application and workspace access required' using errcode='42501';
  end if;
  if d is null or payload is null or expected_revision is null or expected_revision<0 or archive_document is null then
    raise exception 'Invalid document' using errcode='22023';
  end if;
  if expected_revision=0 then
    insert into public.orbit_app_documents(workspace_id,user_id,app_id,document_id,body,archived)
      values(w,caller,app,d,payload,archive_document) on conflict do nothing returning * into saved;
  else
    update public.orbit_app_documents set body=payload,revision=revision+1,archived=archive_document,updated_at=now()
      where workspace_id=w and user_id=caller and app_id=app and document_id=d and revision=expected_revision returning * into saved;
  end if;
  if saved.revision is null then raise exception 'Document changed; reload before saving' using errcode='40001'; end if;
  return saved;
end;
$$;
revoke all on function public.save_orbit_app_document(uuid,text,text,jsonb,bigint,boolean) from public,anon,authenticated;
grant execute on function public.save_orbit_app_document(uuid,text,text,jsonb,bigint,boolean) to authenticated;
commit;
