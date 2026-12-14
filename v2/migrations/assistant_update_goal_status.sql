begin;

-- Existing assistant grants do not imply permission to update goals or milestones.
alter table public.orbit_assistant_connections
  add column can_update_goal_status boolean not null default false;

create function public.issue_orbit_assistant_code_v3(
  broker_key text, owner_id uuid, workspace uuid, client text, allow_task boolean, allow_status boolean, allow_goal_status boolean,
  redirect_target text, pkce_challenge text, code_hash bytea
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare connection uuid;
begin
  if app_private.is_orbit_assistant_broker(broker_key) is not true then
    raise exception 'Broker access required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.workspace_members m where m.workspace_id = workspace and m.user_id = owner_id
  ) then raise exception 'Workspace membership required' using errcode = '42501'; end if;
  if pkce_challenge is null or pkce_challenge !~ '^[A-Za-z0-9_-]{43}$'
    or redirect_target is null or redirect_target !~ '^https://' then
    raise exception 'Invalid authorization parameters' using errcode = '22023';
  end if;
  insert into public.orbit_assistant_connections(user_id,workspace_id,client_id,can_add_task,can_update_task_status,can_update_goal_status)
    values(owner_id,workspace,client,coalesce(allow_task,false),coalesce(allow_status,false),coalesce(allow_goal_status,false)) returning id into connection;
  insert into app_private.orbit_assistant_credentials(token_hash,connection_id,kind,redirect_uri,code_challenge,expires_at)
    values(code_hash,connection,'authorization_code',redirect_target,pkce_challenge,clock_timestamp()+interval '5 minutes');
  return connection;
end;
$$;
revoke all on function public.issue_orbit_assistant_code_v3(text,uuid,uuid,text,boolean,boolean,boolean,text,text,bytea) from public, anon, authenticated;
grant execute on function public.issue_orbit_assistant_code_v3(text,uuid,uuid,text,boolean,boolean,boolean,text,text,bytea) to anon;

create or replace function public.orbit_assistant_tool(broker_key text, token_hash_input bytea, operation text, input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  connection public.orbit_assistant_connections;
  goal public.timeline_documents;
  saved public.timeline_documents;
  task_list jsonb;
  task_id text := input->>'taskId';
  title text := btrim(input->>'title');
  page_offset integer;
  milestone_id text := input->>'milestoneId';
  requested_status text := input->>'status';
  task_path text[];
  matching_paths jsonb;
  existing_task jsonb;
  new_task jsonb;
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
  if operation in ('update_timeline_task_status','update_timeline_goal_status','update_timeline_milestone_status') then
    if not (case when operation='update_timeline_task_status'
      then connection.can_update_task_status else connection.can_update_goal_status end)
       or not app_private.can_access(connection.workspace_id,true) then
      return jsonb_build_object('error','forbidden');
    end if;
    if (operation='update_timeline_task_status' and coalesce(task_id,'') !~ '^[A-Za-z0-9_-]{1,128}
       or coalesce(input->>'goal','') !~ '^[A-Za-z0-9_-]{1,128}$'
       or requested_status is null or requested_status not in ('active','planned','completed')
       or jsonb_typeof(input->'revision') is distinct from 'number'
       or coalesce(input->>'revision','') !~ '^[1-9][0-9]{0,15}$' then
      return jsonb_build_object('error','invalid_input');
    end if;
    select * into goal from public.timeline_documents
      where workspace_id=connection.workspace_id and collection='goals'
        and document_id=input->>'goal' and not archived
      for update;
    if goal.document_id is null then return jsonb_build_object('error','not_found'); end if;
    if operation='update_timeline_goal_status' then
      task_id := goal.document_id;
      task_path := array[]::text[];
    elsif operation='update_timeline_milestone_status' then
      task_id := milestone_id;
      select coalesce(jsonb_agg(jsonb_build_array('milestones',(m.ord-1)::text)),'[]'::jsonb)
        into matching_paths
        from jsonb_array_elements(case jsonb_typeof(goal.body->'milestones')
          when 'array' then goal.body->'milestones' else '[]'::jsonb end) with ordinality m(value,ord)
        where m.value->>'id'=milestone_id;
    else
    -- Match by stable ID across goal tasks and milestone tasks, never by title.
    select coalesce(jsonb_agg(to_jsonb(matches.path)), '[]'::jsonb) into matching_paths
    from (
      select array['tasks',(task.ord-1)::text] as path
      from jsonb_array_elements(case jsonb_typeof(goal.body->'tasks')
        when 'array' then goal.body->'tasks' else '[]'::jsonb end) with ordinality task(value,ord)
      where task.value->>'id'=task_id
      union all
      select array['milestones',(milestone.ord-1)::text,'tasks',(task.ord-1)::text]
      from jsonb_array_elements(case jsonb_typeof(goal.body->'milestones')
        when 'array' then goal.body->'milestones' else '[]'::jsonb end) with ordinality milestone(value,ord)
      cross join lateral jsonb_array_elements(case jsonb_typeof(milestone.value->'tasks')
        when 'array' then milestone.value->'tasks' else '[]'::jsonb end) with ordinality task(value,ord)
      where task.value->>'id'=task_id
    ) matches;
    end if;
    if operation<>'update_timeline_goal_status' then
    if jsonb_array_length(matching_paths)=0 then return jsonb_build_object('error','not_found'); end if;
    if jsonb_array_length(matching_paths)<>1 then return jsonb_build_object('error','conflict'); end if;
    select array_agg(part order by ord) into task_path
      from jsonb_array_elements_text(matching_paths->0) with ordinality p(part,ord);
    end if;
    existing_task := case when cardinality(task_path)=0 then goal.body else goal.body #> task_path end;
    if existing_task->>'status' = requested_status then
      return jsonb_build_object('id',task_id,'status',requested_status,'completedDate',
        existing_task->'completedDate','revision',goal.revision);
    end if;
    if goal.revision is distinct from (input->>'revision')::bigint then
      return jsonb_build_object('error','conflict');
    end if;
    new_task := existing_task || jsonb_build_object('status',requested_status,'completedDate',
      case when requested_status='completed' then (clock_timestamp() at time zone 'UTC')::date else null end);
    select * into saved from public.save_timeline_document(connection.workspace_id,'goals',goal.document_id,
      case when cardinality(task_path)=0 then new_task else jsonb_set(goal.body,task_path,new_task,false) end,goal.revision,false);
    return jsonb_build_object('id',task_id,'status',requested_status,'completedDate',
      new_task->'completedDate','revision',saved.revision);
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
)
       or (operation='update_timeline_milestone_status' and coalesce(milestone_id,'') !~ '^[A-Za-z0-9_-]{1,128}
       or coalesce(input->>'goal','') !~ '^[A-Za-z0-9_-]{1,128}$'
       or requested_status is null or requested_status not in ('active','planned','completed')
       or jsonb_typeof(input->'revision') is distinct from 'number'
       or coalesce(input->>'revision','') !~ '^[1-9][0-9]{0,15}$' then
      return jsonb_build_object('error','invalid_input');
    end if;
    select * into goal from public.timeline_documents
      where workspace_id=connection.workspace_id and collection='goals'
        and document_id=input->>'goal' and not archived
      for update;
    if goal.document_id is null then return jsonb_build_object('error','not_found'); end if;
    -- Match by stable ID across goal tasks and milestone tasks, never by title.
    select coalesce(jsonb_agg(to_jsonb(matches.path)), '[]'::jsonb) into matching_paths
    from (
      select array['tasks',(task.ord-1)::text] as path
      from jsonb_array_elements(case jsonb_typeof(goal.body->'tasks')
        when 'array' then goal.body->'tasks' else '[]'::jsonb end) with ordinality task(value,ord)
      where task.value->>'id'=task_id
      union all
      select array['milestones',(milestone.ord-1)::text,'tasks',(task.ord-1)::text]
      from jsonb_array_elements(case jsonb_typeof(goal.body->'milestones')
        when 'array' then goal.body->'milestones' else '[]'::jsonb end) with ordinality milestone(value,ord)
      cross join lateral jsonb_array_elements(case jsonb_typeof(milestone.value->'tasks')
        when 'array' then milestone.value->'tasks' else '[]'::jsonb end) with ordinality task(value,ord)
      where task.value->>'id'=task_id
    ) matches;
    if jsonb_array_length(matching_paths)=0 then return jsonb_build_object('error','not_found'); end if;
    if jsonb_array_length(matching_paths)<>1 then return jsonb_build_object('error','conflict'); end if;
    select array_agg(part order by ord) into task_path
      from jsonb_array_elements_text(matching_paths->0) with ordinality p(part,ord);
    existing_task := goal.body #> task_path;
    if existing_task->>'status' = requested_status then
      return jsonb_build_object('id',task_id,'status',requested_status,'completedDate',
        existing_task->'completedDate','revision',goal.revision);
    end if;
    if goal.revision is distinct from (input->>'revision')::bigint then
      return jsonb_build_object('error','conflict');
    end if;
    new_task := existing_task || jsonb_build_object('status',requested_status,'completedDate',
      case when requested_status='completed' then (clock_timestamp() at time zone 'UTC')::date else null end);
    select * into saved from public.save_timeline_document(connection.workspace_id,'goals',goal.document_id,
      jsonb_set(goal.body,task_path,new_task,false),goal.revision,false);
    return jsonb_build_object('id',task_id,'status',requested_status,'completedDate',
      new_task->'completedDate','revision',saved.revision);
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
)
       or coalesce(input->>'goal','') !~ '^[A-Za-z0-9_-]{1,128}$'
       or requested_status is null or requested_status not in ('active','planned','completed')
       or jsonb_typeof(input->'revision') is distinct from 'number'
       or coalesce(input->>'revision','') !~ '^[1-9][0-9]{0,15}$' then
      return jsonb_build_object('error','invalid_input');
    end if;
    select * into goal from public.timeline_documents
      where workspace_id=connection.workspace_id and collection='goals'
        and document_id=input->>'goal' and not archived
      for update;
    if goal.document_id is null then return jsonb_build_object('error','not_found'); end if;
    -- Match by stable ID across goal tasks and milestone tasks, never by title.
    select coalesce(jsonb_agg(to_jsonb(matches.path)), '[]'::jsonb) into matching_paths
    from (
      select array['tasks',(task.ord-1)::text] as path
      from jsonb_array_elements(case jsonb_typeof(goal.body->'tasks')
        when 'array' then goal.body->'tasks' else '[]'::jsonb end) with ordinality task(value,ord)
      where task.value->>'id'=task_id
      union all
      select array['milestones',(milestone.ord-1)::text,'tasks',(task.ord-1)::text]
      from jsonb_array_elements(case jsonb_typeof(goal.body->'milestones')
        when 'array' then goal.body->'milestones' else '[]'::jsonb end) with ordinality milestone(value,ord)
      cross join lateral jsonb_array_elements(case jsonb_typeof(milestone.value->'tasks')
        when 'array' then milestone.value->'tasks' else '[]'::jsonb end) with ordinality task(value,ord)
      where task.value->>'id'=task_id
    ) matches;
    if jsonb_array_length(matching_paths)=0 then return jsonb_build_object('error','not_found'); end if;
    if jsonb_array_length(matching_paths)<>1 then return jsonb_build_object('error','conflict'); end if;
    select array_agg(part order by ord) into task_path
      from jsonb_array_elements_text(matching_paths->0) with ordinality p(part,ord);
    existing_task := goal.body #> task_path;
    if existing_task->>'status' = requested_status then
      return jsonb_build_object('id',task_id,'status',requested_status,'completedDate',
        existing_task->'completedDate','revision',goal.revision);
    end if;
    if goal.revision is distinct from (input->>'revision')::bigint then
      return jsonb_build_object('error','conflict');
    end if;
    new_task := existing_task || jsonb_build_object('status',requested_status,'completedDate',
      case when requested_status='completed' then (clock_timestamp() at time zone 'UTC')::date else null end);
    select * into saved from public.save_timeline_document(connection.workspace_id,'goals',goal.document_id,
      jsonb_set(goal.body,task_path,new_task,false),goal.revision,false);
    return jsonb_build_object('id',task_id,'status',requested_status,'completedDate',
      new_task->'completedDate','revision',saved.revision);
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
