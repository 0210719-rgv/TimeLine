begin;

create function public.orbit_assistant_tool(broker_key text, token_hash_input bytea, operation text, input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  connection public.orbit_assistant_connections;
  goal public.timeline_documents;
  saved public.timeline_documents;
  task_list jsonb;
  task_id text := input->>'taskId';
  title text := btrim(input->>'title');
  page_offset integer;
begin
  if app_private.is_orbit_assistant_broker(broker_key) is not true then
    raise exception 'Broker access required' using errcode = '42501';
  end if;
  select c.* into connection from public.orbit_assistant_connections c
  join app_private.orbit_assistant_credentials t on t.connection_id = c.id
  where t.token_hash = token_hash_input and t.kind = 'access_token'
    and t.expires_at > clock_timestamp() and c.revoked_at is null
  for share of c;
  if connection.id is null then return jsonb_build_object('error','invalid_token'); end if;
  if input ? 'workspace' and input->>'workspace' is distinct from connection.workspace_id::text then
    return jsonb_build_object('error','forbidden');
  end if;
  -- Existing permission checks and audit use the verified connection owner.
  perform set_config('request.jwt.claims', jsonb_build_object('sub',connection.user_id,'role','authenticated')::text,true);
  perform set_config('request.jwt.claim.sub',connection.user_id::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  if not app_private.can_access(connection.workspace_id) or public.orbit_has_access('timeline') is not true then
    return jsonb_build_object('error','forbidden');
  end if;
  if operation = 'list_timeline' then
    page_offset := coalesce((input->>'offset')::integer,0);
    if page_offset not between 0 and 5000 then return jsonb_build_object('error','invalid_input'); end if;
    return (
      select jsonb_build_object('workspace',connection.workspace_id,'offset',page_offset,
        'goals',coalesce(jsonb_agg(jsonb_build_object('id',d.document_id,'revision',d.revision,
        'title',d.body->'title','status',d.body->'status','targetDate',d.body->'targetDate',
        'tasks',d.body->'tasks','milestones',d.body->'milestones') order by d.document_id),'[]'::jsonb))
      from (select document_id,revision,body from public.timeline_documents
        where workspace_id = connection.workspace_id and collection='goals' and not archived
        order by document_id limit 25 offset page_offset) d
    );
  end if;
  if operation <> 'add_timeline_task' or operation is null then return jsonb_build_object('error','invalid_input'); end if;
  if not connection.can_add_task or not app_private.can_access(connection.workspace_id,true) then
    return jsonb_build_object('error','forbidden');
  end if;
  if task_id is null or task_id !~ '^[A-Za-z0-9_-]{1,128}$' or coalesce(length(title),0) not between 1 and 200 then
    return jsonb_build_object('error','invalid_input');
  end if;
  select * into goal from public.timeline_documents
    where workspace_id=connection.workspace_id and collection='goals' and document_id=input->>'goal' and not archived
    for update;
  if goal.document_id is null then return jsonb_build_object('error','not_found'); end if;
  task_list := coalesce(goal.body->'tasks','[]'::jsonb);
  if jsonb_typeof(task_list) <> 'array' then return jsonb_build_object('error','conflict'); end if;
  if exists(select from jsonb_array_elements(task_list) t where t->>'id'=task_id) then
    if exists(select from jsonb_array_elements(task_list) t where t->>'id'=task_id and t->>'title'=title) then
      return jsonb_build_object('id',task_id,'revision',goal.revision);
    end if;
    return jsonb_build_object('error','conflict');
  end if;
  if goal.revision is distinct from (input->>'revision')::bigint then return jsonb_build_object('error','conflict'); end if;
  select * into saved from public.save_timeline_document(connection.workspace_id,'goals',goal.document_id,
    jsonb_set(goal.body,'{tasks}',task_list || jsonb_build_array(jsonb_build_object('id',task_id,'title',title,'status','planned'))),
    goal.revision,false);
  return jsonb_build_object('id',task_id,'revision',saved.revision);
end;
$$;
revoke all on function public.orbit_assistant_tool(text,bytea,text,jsonb) from public, anon, authenticated;
grant execute on function public.orbit_assistant_tool(text,bytea,text,jsonb) to anon;
commit;
