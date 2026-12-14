begin;

-- Creation is separate from task creation and all status-update grants.
alter table public.orbit_assistant_connections
  add column can_create_structure boolean not null default false;

create function public.issue_orbit_assistant_code_v4(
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
  insert into public.orbit_assistant_connections(user_id,workspace_id,client_id,can_add_task,can_update_task_status,can_update_goal_status,can_create_structure)
    values(owner_id,workspace,client,coalesce(allow_task,false),coalesce(allow_status,false),coalesce(allow_goal_status,false),true) returning id into connection;
  insert into app_private.orbit_assistant_credentials(token_hash,connection_id,kind,redirect_uri,code_challenge,expires_at)
    values(code_hash,connection,'authorization_code',redirect_target,pkce_challenge,clock_timestamp()+interval '5 minutes');
  return connection;
end;
$$;
revoke all on function public.issue_orbit_assistant_code_v4(text,uuid,uuid,text,boolean,boolean,boolean,text,text,bytea) from public, anon, authenticated;
grant execute on function public.issue_orbit_assistant_code_v4(text,uuid,uuid,text,boolean,boolean,boolean,text,text,bytea) to anon;

create function public.orbit_assistant_create_structure(broker_key text, token_hash_input bytea, operation text, input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  connection public.orbit_assistant_connections;
  goal public.timeline_documents;
  saved public.timeline_documents;
  goal_id text := input->>'goal';
  item_id text := input->>'milestoneId';
  item_title text := btrim(input->>'title');
  domain_id text := input->>'domain';
  item_summary text := coalesce(input->>'summary','');
  from_date date;
  to_date date;
  expected bigint;
  items jsonb;
  record_body jsonb;
  matched jsonb;
  existing_count bigint;
  milestone boolean := operation = 'create_timeline_milestone';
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
  if not connection.can_create_structure
     or (input ? 'workspace' and input->>'workspace' is distinct from connection.workspace_id::text) then
    return jsonb_build_object('error','forbidden');
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',connection.user_id,'role','authenticated')::text,true);
  perform set_config('request.jwt.claim.sub',connection.user_id::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  if not app_private.can_access(connection.workspace_id,true) or public.orbit_has_access('timeline') is not true then
    return jsonb_build_object('error','forbidden');
  end if;
  if operation is null or operation not in ('create_timeline_goal','create_timeline_milestone')
     or jsonb_typeof(input) is distinct from 'object'
     or jsonb_typeof(input->'goal') is distinct from 'string' or goal_id !~ '^[A-Za-z0-9_-]{1,128}$'
     or jsonb_typeof(input->'title') is distinct from 'string' or length(item_title) not between 1 and 200
     or length(item_summary)>2000 or (input ? 'summary' and jsonb_typeof(input->'summary')<>'string')
     or (input ? 'startDate' and (jsonb_typeof(input->'startDate')<>'string' or input->>'startDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))
     or (input ? 'targetDate' and (jsonb_typeof(input->'targetDate')<>'string' or input->>'targetDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))
     or exists(select from jsonb_object_keys(case when jsonb_typeof(input)='object' then input else '{}'::jsonb end) k
       where k not in ('workspace','goal','title','summary','startDate','targetDate')
         and (case when milestone then k not in ('milestoneId','revision') else k<>'domain' end))
  then return jsonb_build_object('error','invalid_input'); end if;
  begin
    from_date := (input->>'startDate')::date;
    to_date := (input->>'targetDate')::date;
  exception when data_exception then
    return jsonb_build_object('error','invalid_input');
  end;
  if from_date>to_date then return jsonb_build_object('error','invalid_input'); end if;

  record_body := jsonb_build_object('id',case when milestone then item_id else goal_id end,
    'title',item_title,'summary',item_summary,'status','planned','startDate',from_date,
    'targetDate',to_date,'completedDate',null,'tasks','[]'::jsonb);
  if not milestone then
    if jsonb_typeof(input->'domain') is distinct from 'string' or domain_id !~ '^[A-Za-z0-9_-]{1,128}$'
      then return jsonb_build_object('error','invalid_input'); end if;
    record_body := record_body || jsonb_build_object('type','goal','domain',domain_id,'priority','medium',
      'milestones','[]'::jsonb,'bases','[]'::jsonb,'ownerIds','[]'::jsonb,'participantIds','[]'::jsonb);
    begin
      select * into saved from public.save_timeline_document(connection.workspace_id,'goals',goal_id,record_body,0,false);
      return jsonb_build_object('id',goal_id,'revision',saved.revision,'status','planned','created',true);
    exception when serialization_failure then
      -- A retry may arrive after the goal was edited; compare its creation record.
      select * into goal from public.timeline_documents where workspace_id=connection.workspace_id
        and collection='goals' and document_id=goal_id for update;
      select h.body into matched from public.timeline_document_history h
        where h.workspace_id=connection.workspace_id and h.collection='goals' and h.document_id=goal_id and h.revision=1;
      if goal.archived=false and matched=record_body then
        return jsonb_build_object('id',goal_id,'revision',goal.revision,'status',goal.body->>'status','created',false);
      end if;
      return jsonb_build_object('error','conflict');
    end;
  end if;

  if jsonb_typeof(input->'milestoneId') is distinct from 'string' or item_id !~ '^[A-Za-z0-9_-]{1,128}$'
     or jsonb_typeof(input->'revision') is distinct from 'number'
     or input->>'revision' !~ '^[1-9][0-9]{0,15}$' then
    return jsonb_build_object('error','invalid_input');
  end if;
  expected := (input->>'revision')::bigint;
  if expected>9007199254740991 then return jsonb_build_object('error','invalid_input'); end if;
  select * into goal from public.timeline_documents where workspace_id=connection.workspace_id
    and collection='goals' and document_id=goal_id and not archived for update;
  if goal.document_id is null then return jsonb_build_object('error','not_found'); end if;
  items := coalesce(nullif(goal.body->'milestones','null'::jsonb),'[]'::jsonb);
  if jsonb_typeof(items)<>'array' then return jsonb_build_object('error','conflict'); end if;
  select count(*), (jsonb_agg(m.value)->0) into existing_count, matched
    from jsonb_array_elements(items) m where m.value->>'id'=item_id;
  if existing_count>0 then
    if existing_count=1 and matched->>'title'=item_title and matched->>'summary'=item_summary
      and matched->'startDate'=record_body->'startDate' and matched->'targetDate'=record_body->'targetDate' then
      return jsonb_build_object('id',item_id,'goal',goal_id,'revision',goal.revision,'status',matched->>'status','created',false);
    end if;
    return jsonb_build_object('error','conflict');
  end if;
  if goal.revision<>expected or coalesce(goal.body->>'status','') in ('completed','cancelled','canceled') then
    return jsonb_build_object('error','conflict');
  end if;
  record_body := record_body || jsonb_build_object('type','milestone','images','[]'::jsonb,'ownerIds','[]'::jsonb);
  select * into saved from public.save_timeline_document(connection.workspace_id,'goals',goal_id,
    jsonb_set(goal.body,'{milestones}',items || jsonb_build_array(record_body)),goal.revision,false);
  return jsonb_build_object('id',item_id,'goal',goal_id,'revision',saved.revision,'status','planned','created',true);
end;
$$;
revoke all on function public.orbit_assistant_create_structure(text,bytea,text,jsonb) from public, anon, authenticated;
grant execute on function public.orbit_assistant_create_structure(text,bytea,text,jsonb) to anon;

commit;
