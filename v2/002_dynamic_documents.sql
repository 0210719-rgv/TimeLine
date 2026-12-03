-- Additive migration: preserve every legacy record while supporting transactional edits.
begin;
create table public.timeline_documents (
  workspace_id uuid not null references public.workspaces(id),
  collection text not null check (collection in ('goals','ideas','resources','decisions','reviews','config')),
  document_id text not null check (length(document_id) between 1 and 300),
  body jsonb not null check (jsonb_typeof(body) = 'object'),
  revision bigint not null default 1 check (revision > 0),
  archived boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, collection, document_id)
);
create table public.timeline_document_history (
  workspace_id uuid not null,
  collection text not null,
  document_id text not null,
  revision bigint not null,
  body jsonb not null,
  archived boolean not null,
  actor_id uuid references auth.users(id),
  changed_at timestamptz not null default now(),
  primary key (workspace_id, collection, document_id, revision),
  foreign key (workspace_id, collection, document_id) references public.timeline_documents(workspace_id,collection,document_id)
);
alter table public.timeline_documents enable row level security;
alter table public.timeline_document_history enable row level security;
revoke all on public.timeline_documents, public.timeline_document_history from public, anon, authenticated;
grant select on public.timeline_documents, public.timeline_document_history to authenticated;
create policy timeline_documents_read on public.timeline_documents for select to authenticated using (app_private.can_access(workspace_id));
create policy timeline_history_read on public.timeline_document_history for select to authenticated using (app_private.can_access(workspace_id));

-- Owners/editors can write one complete document atomically. No implicit overwrite.
create function public.save_timeline_document(w uuid, c text, d text, payload jsonb, expected_revision bigint, archive_document boolean default false)
returns public.timeline_documents language plpgsql security definer set search_path = '' as $$
declare saved public.timeline_documents;
begin
  if auth.uid() is null or not app_private.can_access(w,true) then
    raise exception 'Workspace edit permission required' using errcode = '42501';
  end if;
  if c is null or d is null or payload is null or jsonb_typeof(payload) <> 'object' or expected_revision is null or expected_revision < 0 or archive_document is null then
    raise exception 'Invalid document' using errcode = '22023';
  end if;
  if c = 'config' then
    if d <> 'config' or archive_document then raise exception 'Invalid config operation' using errcode = '22023'; end if;
  elsif payload->>'id' is distinct from d then
    raise exception 'Document ID does not match payload' using errcode = '22023';
  elsif coalesce(length(btrim(payload->>'title')),0) not between 1 and 300 then
    raise exception 'Title must contain 1–300 characters' using errcode = '22023';
  end if;
  if octet_length(payload::text) > 1048576 then raise exception 'Document exceeds size limit' using errcode = '22023'; end if;
  if expected_revision = 0 then
    insert into public.timeline_documents(workspace_id,collection,document_id,body,archived)
      values(w,c,d,payload,archive_document) on conflict do nothing returning * into saved;
  else
    update public.timeline_documents set body=payload, archived=archive_document, revision=revision+1, updated_at=now()
      where workspace_id=w and collection=c and document_id=d and revision=expected_revision returning * into saved;
  end if;
  if saved.revision is null then raise exception 'Document has changed; reload before editing' using errcode = '40001'; end if;
  insert into public.timeline_document_history(workspace_id,collection,document_id,revision,body,archived,actor_id)
    values(saved.workspace_id,saved.collection,saved.document_id,saved.revision,saved.body,saved.archived,auth.uid());
  return saved;
end;
$$;
revoke all on function public.save_timeline_document(uuid,text,text,jsonb,bigint,boolean) from public, anon, authenticated;
grant execute on function public.save_timeline_document(uuid,text,text,jsonb,bigint,boolean) to authenticated;
commit;
