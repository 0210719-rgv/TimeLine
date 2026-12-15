begin;

alter table public.orbit_assistant_connections
  add column if not exists can_edit_timeline boolean not null default false,
  add column if not exists can_manage_domains boolean not null default false;

create or replace function public.issue_orbit_assistant_code_v4(
  broker_key text, owner_id uuid, workspace uuid, client text, allow_task boolean,
  allow_status boolean, allow_goal_status boolean, allow_edit boolean, allow_domains boolean,
  redirect_target text, pkce_challenge text, code_hash bytea
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare connection_id uuid;
begin
  connection_id := public.issue_orbit_assistant_code_v3(
    broker_key, owner_id, workspace, client, allow_task, allow_status,
    allow_goal_status, redirect_target, pkce_challenge, code_hash
  );
  update public.orbit_assistant_connections set
    can_edit_timeline=coalesce(allow_edit,false),
    can_manage_domains=coalesce(allow_domains,false)
  where id=connection_id;
  return connection_id;
end;
$$;
revoke all on function public.issue_orbit_assistant_code_v4(text,uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,text,text,bytea) from public, anon, authenticated;
grant execute on function public.issue_orbit_assistant_code_v4(text,uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,text,text,bytea) to anon;

-- Only the trusted Orbit broker submits document patches. Recheck access
-- at commit time, even when the broker has already read these documents.
create or replace function public.orbit_assistant_edit_documents(
  broker_key text, token_hash_input bytea, requested_workspace text,
  operation text, ids text[], writes jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  connection public.orbit_assistant_connections;
  collection_name text;
  document_row public.timeline_documents;
  write_row jsonb;
  removed_id text;
  documents jsonb := '[]'::jsonb;
begin
  if app_private.is_orbit_assistant_broker(broker_key) is not true then
    raise exception 'Broker access required' using errcode = '42501';
  end if;
  select c.* into connection from public.orbit_assistant_connections c
  join app_private.orbit_assistant_credentials t on t.connection_id=c.id
  where t.token_hash=token_hash_input and t.kind='access_token'
    and t.expires_at>clock_timestamp() and c.revoked_at is null
  for share of c;
  if connection.id is null then return jsonb_build_object('error','invalid_token'); end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',connection.user_id,'role','authenticated')::text,true);
  perform set_config('request.jwt.claim.sub',connection.user_id::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  if (requested_workspace is not null and requested_workspace<>connection.workspace_id::text)
    or app_private.can_access(connection.workspace_id) is not true
    or public.orbit_has_access('timeline') is not true then
    return jsonb_build_object('error','forbidden');
  end if;

  if operation in ('read_domains','write_domains','read_participants','write_participants') then
    collection_name := 'config';
    if ids is distinct from array['config'] then return jsonb_build_object('error','invalid_input'); end if;
  elsif operation in ('read_goals','write_goals','write_task_status') then
    collection_name := 'goals';
    if coalesce(cardinality(ids),0) not between 1 and 2 then return jsonb_build_object('error','invalid_input'); end if;
  else
    return jsonb_build_object('error','invalid_input');
  end if;

  if operation in ('read_domains','read_participants','read_goals') then
    select coalesce(jsonb_agg(jsonb_build_object('id',d.document_id,'revision',d.revision,'body',d.body)), '[]'::jsonb)
      into documents from public.timeline_documents d
      where d.workspace_id=connection.workspace_id and d.collection=collection_name
        and d.document_id=any(ids) and not d.archived;
    return jsonb_build_object('workspace',connection.workspace_id,'documents',documents);
  end if;

  if app_private.can_access(connection.workspace_id,true) is not true
    or (operation in ('write_domains','write_participants') and not connection.can_manage_domains)
    or (operation='write_goals' and not connection.can_edit_timeline)
    or (operation='write_task_status' and not connection.can_update_task_status) then
    return jsonb_build_object('error','forbidden');
  end if;
  if jsonb_typeof(writes) is distinct from 'array' or jsonb_array_length(writes)<>cardinality(ids) then
    return jsonb_build_object('error','invalid_input');
  end if;

  -- Locks are acquired in the same order for moves in either direction.
  for write_row in select value from jsonb_array_elements(writes) order by value->>'id' loop
    select * into document_row from public.timeline_documents d
      where d.workspace_id=connection.workspace_id and d.collection=collection_name
        and d.document_id=write_row->>'id' and d.document_id=any(ids) and not d.archived
      for update;
    if document_row.revision is distinct from (write_row->>'revision')::bigint
      or document_row.revision is null then
      raise exception 'Document changed' using errcode='40001';
    end if;
    if operation='write_domains' then
      for removed_id in
        select previous->>'id' from jsonb_array_elements(document_row.body->'domains') previous
        where not exists (select 1 from jsonb_array_elements(write_row->'body'->'domains') proposed
          where proposed->>'id'=previous->>'id')
      loop
        if exists (select 1 from public.timeline_documents d where d.workspace_id=connection.workspace_id
          and d.collection<>'config' and jsonb_path_exists(d.body,
            '$.** ? (@.domain == $id || @.domainId == $id || @.domains[*] == $id || @.domainIds[*] == $id)',
            jsonb_build_object('id',removed_id))) then
          raise exception 'Domain in use' using errcode='P0002';
        end if;
      end loop;
    end if;
    if document_row.body is distinct from write_row->'body' then
      select * into document_row from public.save_timeline_document(
        connection.workspace_id,collection_name,document_row.document_id,
        write_row->'body',document_row.revision,false
      );
    end if;
    documents := documents || jsonb_build_array(jsonb_build_object('id',document_row.document_id,'revision',document_row.revision));
  end loop;
  return jsonb_build_object('workspace',connection.workspace_id,'documents',documents);
exception
  when serialization_failure then return jsonb_build_object('error','conflict');
  when no_data_found then return jsonb_build_object('error','domain_in_use');
end;
$$;
revoke all on function public.orbit_assistant_edit_documents(text,bytea,text,text,text[],jsonb) from public, anon, authenticated;
grant execute on function public.orbit_assistant_edit_documents(text,bytea,text,text,text[],jsonb) to anon;

notify pgrst,'reload schema';
commit;
