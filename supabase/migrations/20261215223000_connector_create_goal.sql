begin;
alter table public.orbit_assistant_connections add column can_create_goals boolean not null default false;
grant select(can_create_goals) on public.orbit_assistant_connections to authenticated;
create or replace function public.issue_orbit_assistant_code_v5(
  broker_key text, owner_id uuid, workspace uuid, client text, allow_task boolean,
  allow_status boolean, allow_goal_status boolean, allow_edit boolean, allow_domains boolean, allow_create boolean,
  redirect_target text, pkce_challenge text, code_hash bytea
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare connection_id uuid;
begin
  connection_id := public.issue_orbit_assistant_code_v4(
    broker_key, owner_id, workspace, client, allow_task, allow_status,
    allow_goal_status, allow_edit, allow_domains, redirect_target, pkce_challenge, code_hash
  );
  update public.orbit_assistant_connections set
    can_create_goals=coalesce(allow_create,false)
  where id=connection_id;
  return connection_id;
end;
$$;
revoke all on function public.issue_orbit_assistant_code_v5(text,uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,boolean,text,text,bytea) from public, anon, authenticated;
grant execute on function public.issue_orbit_assistant_code_v5(text,uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,boolean,text,text,bytea) to anon;


create function public.orbit_assistant_create_goal(
  broker_key text, token_hash_input bytea, requested_workspace text, payload jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  connection public.orbit_assistant_connections;
  saved public.timeline_documents;
  goal_id text := payload->>'id';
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


  if connection.can_create_goals is not true or app_private.can_access(connection.workspace_id,true) is not true then
    return jsonb_build_object('error','forbidden');
  end if;
  if goal_id is null or goal_id !~ '^[A-Za-z0-9_-]{1,128}$'
    or payload->'tasks' is distinct from '[]'::jsonb or payload->'milestones' is distinct from '[]'::jsonb
    or coalesce(payload->>'status','') not in ('active','planned') then
    return jsonb_build_object('error','invalid_input');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(connection.workspace_id::text||goal_id,0));
  select * into saved from public.timeline_documents d where d.workspace_id=connection.workspace_id
    and d.collection='goals' and d.document_id=goal_id for update;
  if found then
    if saved.archived or saved.body is distinct from payload then return jsonb_build_object('error','id_exists'); end if;
    return jsonb_build_object('id',goal_id,'revision',saved.revision,'created',false);
  end if;
  select * into saved from public.save_timeline_document(connection.workspace_id,'goals',goal_id,payload,0,false);
  return jsonb_build_object('id',goal_id,'revision',saved.revision,'created',true);
exception when serialization_failure or unique_violation then return jsonb_build_object('error','conflict');
end;
$$;
revoke all on function public.orbit_assistant_create_goal(text,bytea,text,jsonb) from public,anon,authenticated;
grant execute on function public.orbit_assistant_create_goal(text,bytea,text,jsonb) to anon;
notify pgrst,'reload schema';
commit;
