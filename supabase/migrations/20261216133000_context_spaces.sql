begin;
create table app_private.context_spaces (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 90),
 unique(owner_id,workspace_id,name)
);
create table app_private.context_grants (
 space_id uuid references app_private.context_spaces on delete cascade,
 connection_id uuid references public.orbit_assistant_connections on delete cascade,
 permission text not null check(permission in ('read','edit','request_delete')),
 primary key(space_id,connection_id)
);
create table app_private.context_entries (
 id uuid primary key default gen_random_uuid(),
 space_id uuid not null references app_private.context_spaces on delete cascade,
 title text not null check(length(trim(title)) between 1 and 200),
 body text not null check(length(trim(body)) between 1 and 16000),
 kind text not null check(kind in ('note','decision','procedure','handoff','lesson','reference','question','summary','fact','preference','problem')),
 revision integer not null default 1,
 author text not null,
 updated_at timestamptz not null default now(),
 trashed boolean not null default false,
 requested_by uuid references public.orbit_assistant_connections on delete set null,
 requested_at timestamptz
);
create index context_recent on app_private.context_entries(space_id,updated_at desc);
create table app_private.context_versions(
 entry_id uuid references app_private.context_entries on delete cascade,
 revision integer not null,
 snapshot jsonb not null,
 primary key(entry_id,revision)
);
revoke all on app_private.context_spaces,app_private.context_grants,app_private.context_entries,app_private.context_versions from public,anon,authenticated;

create function public.orbit_context(w uuid, op text, args jsonb,
 broker_key text default null, token_hash_input bytea default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 agent public.orbit_assistant_connections;
 sid uuid:=(args->>'space')::uuid;
 eid uuid:=(args->>'id')::uuid;
 cid uuid:=(args->>'connection')::uuid;
 access_level text;
 actor text:='You';
 item app_private.context_entries;
 denied constant jsonb:='{"error":"forbidden"}';
 page_start integer:=greatest(0,coalesce((args->>'offset')::integer,0));
begin
 if token_hash_input is not null or broker_key is not null then
   if app_private.is_orbit_assistant_broker(broker_key) is not true then return denied; end if;
   select c.* into agent from public.orbit_assistant_connections c
   join app_private.orbit_assistant_credentials t on t.connection_id=c.id
   where t.token_hash=token_hash_input and t.kind='access_token'
     and t.expires_at>clock_timestamp() and c.revoked_at is null for share of c,t;
   if agent.id is null then return '{"error":"invalid_token"}'; end if;
   if w is not null and w<>agent.workspace_id then return denied; end if;
   uid:=agent.user_id;
   w:=agent.workspace_id;
   actor:=agent.client_id;
   perform set_config('request.jwt.claim.sub',uid::text,true);
   perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
   perform set_config('request.jwt.claim.role','authenticated',true);
 elsif uid is null or auth.role() is distinct from 'authenticated' then return denied;
 end if;
 if w is null or app_private.can_access(w) is not true then return denied; end if;
 if op='spaces' then
   return jsonb_build_object('workspace',w,'spaces',coalesce((
     select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'permission',coalesce(g.permission,'owner')) order by s.name)
     from app_private.context_spaces s left join app_private.context_grants g
     on g.space_id=s.id and g.connection_id=agent.id
     where s.owner_id=uid and s.workspace_id=w and (agent.id is null or g.permission is not null)
   ),'[]'));
 end if;
 if op='new_space' and agent.id is null then
   insert into app_private.context_spaces(owner_id,workspace_id,name) values(uid,w,trim(args->>'name')) returning id into sid;
   return jsonb_build_object('id',sid);
 end if;
 perform 1 from app_private.context_spaces where id=sid and owner_id=uid and workspace_id=w for share;
 if not found then return denied; end if;
 if agent.id is not null then
   select permission into access_level from app_private.context_grants
     where space_id=sid and connection_id=agent.id for share;
   if not found then return denied; end if;
   if op in ('create','update') and access_level='read' then return denied; end if;
   if op='request_delete' and access_level<>'request_delete' then return denied; end if;
   if op not in ('search','get','create','update','request_delete') or op is null then return denied; end if;
 elsif op='grants' then
   return jsonb_build_object('permissions',coalesce((select jsonb_object_agg(connection_id,permission)
     from app_private.context_grants where space_id=sid),'{}'));
 elsif op='grant' then
   perform 1 from public.orbit_assistant_connections where id=cid and user_id=uid and workspace_id=w and revoked_at is null for share;
   if not found then return denied; end if;
   if args->>'permission'='off' then
     delete from app_private.context_grants where space_id=sid and connection_id=cid;
   else
     insert into app_private.context_grants values(sid,cid,args->>'permission')
     on conflict(space_id,connection_id) do update set permission=excluded.permission;
   end if;
   update app_private.context_entries set requested_by=null,requested_at=null where space_id=sid and requested_by=cid;
   return '{"saved":true}';
 end if;
 if op='search' then
   return jsonb_build_object('offset',page_start,'entries',coalesce((select jsonb_agg(to_jsonb(e)) from (
     select id,title,kind,revision,author,updated_at,trashed,requested_at,left(body,180) as preview
     from app_private.context_entries where space_id=sid and
       trashed=(agent.id is null and coalesce((args->>'trash')::boolean,false))
       and strpos(lower(title||' '||body||' '||kind),lower(coalesce(args->>'query','')))>0
     order by requested_at desc nulls last,updated_at desc,id limit 25 offset page_start
   ) e),'[]'));
 end if;
 if op='create' then
   insert into app_private.context_entries(space_id,title,body,kind,author)
   values(sid,args->>'title',args->>'body',coalesce(args->>'kind','note'),actor) returning * into item;
 else
   select * into item from app_private.context_entries where id=eid and space_id=sid for update;
   if not found or (agent.id is not null and item.trashed) then return denied; end if;
   if op='get' then return to_jsonb(item)-'requested_by'; end if;
   if op='history' and agent.id is null then
     return jsonb_build_object('versions',coalesce((select jsonb_agg(snapshot order by revision desc) from
       (select * from app_private.context_versions where entry_id=eid order by revision desc limit 10 offset page_start) v),'[]'));
   end if;
   if item.revision is distinct from (args->>'revision')::integer then return '{"error":"conflict"}'; end if;
   if op='request_delete' and agent.id is not null then
     update app_private.context_entries set requested_by=agent.id,requested_at=now() where id=eid;
     return jsonb_build_object('status','pending_owner_confirmation','title',item.title,'revision',item.revision,
       'url','https://orbit-foundation.timeline-7xu.pages.dev/context');
   end if;
   if op='dismiss' and agent.id is null then
     update app_private.context_entries set requested_by=null,requested_at=null where id=eid;
     return '{"dismissed":true}';
   end if;
   if op='update' and not item.trashed then
     item.title:=coalesce(args->>'title',item.title);
     item.body:=coalesce(args->>'body',item.body);
     item.kind:=coalesce(args->>'kind',item.kind);
   elsif agent.id is null and op in ('trash','restore') and item.trashed=(op='restore')
     and (args->>'confirm')=item.id::text then
     item.trashed:=(op='trash');
   else return denied;
   end if;
   update app_private.context_entries set title=item.title,body=item.body,kind=item.kind,trashed=item.trashed,
     revision=revision+1,author=actor,updated_at=now(),requested_by=null,requested_at=null
     where id=eid returning * into item;
 end if;
 insert into app_private.context_versions values(item.id,item.revision,to_jsonb(item)-'requested_by');
 return to_jsonb(item)-'requested_by';
exception when unique_violation then return '{"error":"conflict"}';
when check_violation or not_null_violation or invalid_text_representation then return '{"error":"invalid_input"}';
end;
$$;
revoke all on function public.orbit_context(uuid,text,jsonb,text,bytea) from public;
grant execute on function public.orbit_context(uuid,text,jsonb,text,bytea) to authenticated,anon;
notify pgrst,'reload schema';
commit;
