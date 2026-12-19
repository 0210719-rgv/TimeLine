import {validateDependencies} from './timeline-dependencies.mjs';
const idPattern = '^[a-zA-Z0-9_-]{1,128}$';
const id = {type:'string',pattern:idPattern};
const revision = {type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER};
const nullableId = {type:['string','null'],pattern:idPattern};
const position = {type:'integer',minimum:0,maximum:100000};
const title = {type:'string',minLength:1,maxLength:200};
const summary = {type:'string',maxLength:4000};
const date = {type:['string','null'],format:'date'};
const dates = {startDate:date,targetDate:date};
const participantIds = {type:'array',items:id,maxItems:50,uniqueItems:true};
const metadata = {dependencies:participantIds,notes:{type:"string",maxLength:32000},tags:{type:"array",items:title,maxItems:50,uniqueItems:true},priority:{type:"string",enum:["low","medium","high","critical"]}};
const taskFields = {...metadata,title,summary,...dates,assignedTo:participantIds,finalOwnerId:nullableId,priority:{type:'string',enum:['low','medium','high','critical']}};
const contentFields = {title,summary,...dates};
const peopleFields = {ownerIds:participantIds,participantIds};
const goalFields = {...metadata,...contentFields,...peopleFields};
const goalEditFields = {domain:id,bases:participantIds,category:summary,...goalFields,periodLabel:{type:'string',minLength:1,maxLength:80}};
const placement = {milestoneId:nullableId,parentTaskId:nullableId,position};
const goal = {goal:id,revision};
const task = {...goal,taskId:id};
const milestone = {...goal,milestoneId:id};
const domain = {domainId:id,revision};
const domainFields = {name:{type:'string',minLength:1,maxLength:100},
  emoji:{type:'string',maxLength:32},color:{type:'string',pattern:'^#[0-9a-fA-F]{6}$'}};

function tool(name,description,required,properties,{readOnly=false,destructive=false}={}){
  return {name,description,inputSchema:{type:'object',properties:{workspace:id,...properties},required,additionalProperties:false},
    annotations:{readOnlyHint:readOnly,...(!readOnly?{destructiveHint:destructive}: {})}};
}

export const addTask = tool('add_timeline_task',
  'Add a task to a goal. Reuse its stable taskId on retry. For dates, notes, milestone or subtask placement, grant editing access. Read the goal revision first.',
  ['goal','taskId','title','revision'],{...task,...taskFields,...placement});

export const editingTools = [
  tool('create_timeline_goal','Create a goal with optional dates, notes and participants. Check list_timeline for duplicates, list_timeline_domains for domain IDs. Reuse the same goal ID on retry. Provide a known start or target date for timeline visibility. If both are unknown, explain that the goal will only appear in Manage records. Requires create goals permission.',
    ['goal','title','domain'],{goal:id,...goalEditFields,status:{type:'string',enum:['planned','active']}}),
  tool('get_timeline_goal','Read one complete goal including tasks, dates and notes. Read before editing to preserve existing notes.',
    ['goal'],{goal:id},{readOnly:true}),
  tool('edit_timeline_task','Edit a task or subtask title, description, priority, assignees, dates, prerequisites or notes. Dependencies are workspace item IDs; pass [] to clear. Notes replace the full text, so read get_timeline_goal before appending. Use null to clear a date. Read the goal revision first.',
    ['goal','taskId','revision'],{...task,...taskFields}),
  tool('move_timeline_task','Move a task within or between goals, milestones or parent tasks. The destination defaults to the current goal. Omit position to append, or supply a zero-based position. When changing goals, provide both current revisions.',
    ['goal','taskId','revision'],{...task,...placement,targetGoal:id,targetRevision:revision}),
  tool('edit_timeline_goal','Edit an existing goal title, description, notes, dates, prerequisites, period, owners or participants. Read the goal revision first.',
    ['goal','revision'],{...goal,...goalEditFields}),
  tool('add_timeline_milestone','Add a milestone with a stable ID and optional dates, owners and participants to an existing goal. Read the goal revision first.',
    ['goal','milestoneId','title','revision'],{...milestone,...goalFields}),
  tool('edit_timeline_milestone','Edit a milestone title, description, dates, prerequisites, owners or participants. Read the goal revision first.',
    ['goal','milestoneId','revision'],{...milestone,...goalFields}),
  tool('list_timeline_participants','Read assignable TimeLine participants and their configuration revision.',[],{},{readOnly:true}),
  tool('add_timeline_participant','Add a person or assistant as an assignable participant. This does not grant workspace access. Read the participant configuration revision first.',
    ['participantId','name','revision'],{participantId:id,revision,...domainFields,kind:{type:'string',enum:['person','assistant']}}),
  tool('list_timeline_domains','Read workspace domain IDs, labels, colors, and the configuration revision.',[],{},{readOnly:true}),
  tool('add_timeline_domain','Add a domain with a stable ID. Read the configuration revision with list_timeline_domains first.',
    ['domainId','name','revision'],{...domain,...domainFields}),
  tool('edit_timeline_domain','Rename a domain or change its icon or color. Domain IDs stay stable. Read the configuration revision first.',
    ['domainId','revision'],{...domain,...domainFields}),
  tool('delete_timeline_domain','Delete an unused domain. Domains referenced by records must be cleared or reassigned first. Ask the user before deleting.',
    ['domainId','revision'],domain,{destructive:true})
];

function fail(code){throw new Error(code);}

export function validEditInput(schema,args){
  if(schema.required.some(key=>!Object.hasOwn(args,key)))return false;
  return Object.entries(args).every(([key,value])=>{
    const rule=schema.properties[key];
    if(!rule)return false;
    if(value===null)return Array.isArray(rule.type)&&rule.type.includes('null');
    if(rule.type==='array')return Array.isArray(value)&&value.length<=rule.maxItems&&new Set(value).size===value.length&&value.every(item=>typeof item==='string'&&validEditInput({required:[],properties:{item:rule.items}},{item}));
    if(rule.type==='integer')return Number.isSafeInteger(value)&&value>=rule.minimum&&value<=rule.maximum;
    if(typeof value!=='string'||value.trim().length<(rule.minLength??0)||value.length>(rule.maxLength??Infinity))return false;
    if(rule.pattern&&!new RegExp(rule.pattern).test(value))return false;
    if(rule.enum&&!rule.enum.includes(value))return false;
    if(rule.format==='date'){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
      const parsed=new Date(value);
      return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
    }
    return true;
  });
}

function updateFields(record,input,fields,requireChange=true){
  const supplied=Object.keys(fields).filter(key=>Object.hasOwn(input,key));
  if(requireChange&&!supplied.length)fail('invalid_input');
  for(const key of supplied)record[key]=typeof input[key]==='string'?input[key].trim():input[key];
  if(Object.hasOwn(input,'dependencies'))delete record.dependsOn;
  if(record.startDate&&record.targetDate&&record.startDate>record.targetDate)fail('invalid_date_range');
}

function getItems(record,key){
  if(record[key]==null)record[key]=[];
  if(!Array.isArray(record[key]))fail('invalid_record');
  return record[key];
}

function findTask(goal,taskId){
  const roots=[getItems(goal,'tasks'),...getItems(goal,'milestones').map(item=>getItems(item,'tasks'))];
  let found;
  for(let index=0;index<roots.length;index++){
    const items=roots[index];
    for(const [position,item] of items.entries()){
      if(item.id===taskId){
        if(found)fail('ambiguous_id');
        found={items,position,item};
      }
      if(Array.isArray(item.subtasks))roots.push(item.subtasks);
    }
  }
  return found;
}

function getMilestone(goal,id){
  const matches=getItems(goal,'milestones').filter(item=>item.id===id);
  if(matches.length>1)fail('ambiguous_id');
  return matches[0];
}

function destination(goal,args){
  if(args.parentTaskId&&args.milestoneId)fail('invalid_input');
  const parent=args.parentTaskId?findTask(goal,args.parentTaskId)?.item:
    args.milestoneId?getMilestone(goal,args.milestoneId):goal;
  if(!parent)fail('destination_not_found');
  return getItems(parent,args.parentTaskId?'subtasks':'tasks');
}

function insert(items,item,position=items.length){
  if(position>items.length)fail('invalid_position');
  items.splice(position,0,item);
}

export function editGoals(name,args,source,target){
  const record=source.body;
  if(name==='edit_timeline_goal')return updateFields(record,args,goalEditFields);
  if(name==='add_timeline_milestone'||name==='edit_timeline_milestone'){
    const existing=getMilestone(record,args.milestoneId);
    if(name==='edit_timeline_milestone'){
      if(!existing)fail('not_found');
      return updateFields(existing,args,goalFields);
    }
    if(existing)fail('id_exists');
    const item={id:args.milestoneId,status:'planned',tasks:[]};
    updateFields(item,args,goalFields);
    getItems(record,'milestones').push(item);
    return;
  }
  const found=findTask(record,args.taskId);
  if(name==='add_timeline_task'){
    if(found)fail('id_exists');
    const item={id:args.taskId,status:'planned',subtasks:[]};
    updateFields(item,args,taskFields);
    insert(destination(record,args),item,args.position);
    return;
  }
  if(!found)fail('not_found');
  if(name==='edit_timeline_task')return updateFields(found.item,args,taskFields);
  if(name==='update_timeline_task_status'){
    if(found.item.status!==args.status){
      found.item.status=args.status;
      found.item.completedDate=args.status==='completed'?new Date().toISOString().slice(0,10):null;
    }
    return;
  }

  // Detach first, so a task cannot be moved inside its own subtree.
  if(target!==source){
    const moving=[found.item];
    for(let index=0;index<moving.length;index++){
      const item=moving[index];
      if(findTask(target.body,item.id))fail('id_exists');
      if(Array.isArray(item.subtasks))moving.push(...item.subtasks);
    }
  }
  found.items.splice(found.position,1);
  insert(destination(target.body,args),found.item,args.position);
}

function editDomains(name,args,document){
  const domains=getItems(document.body,'domains');
  const index=domains.findIndex(entry=>entry.id===args.domainId);
  if(name==='add_timeline_domain'){
    if(index>=0)fail('id_exists');
    const domain={id:args.domainId,emoji:'',color:'#64748b'};
    updateFields(domain,args,domainFields);
    domains.push(domain);
    return;
  }
  if(index<0)fail('not_found');
  if(name==='delete_timeline_domain'){
    domains.splice(index,1);
    return;
  }
  updateFields(domains[index],args,domainFields);
}

export async function editTimeline(request,name,args,listGoals){
  async function checkDependencies(drafts,itemId){
    if(!Object.hasOwn(args,'dependencies')||!args.dependencies.length)return null;
    if(!listGoals)return {error:'dependency_validation_unavailable'};
    const listing=await listGoals();if(listing.error)return listing;
    const goals=listing.goals.filter(goal=>!drafts.some(draft=>draft.id===goal.id)).concat(drafts);
    try{validateDependencies(goals,itemId,args.dependencies);}
    catch{return {error:'invalid_dependency'};}
    return null;
  }
  if(name==='create_timeline_goal'){
    const configResult=await request('read_participants',['config'],null);
    if(configResult.error)return configResult;
    const config=configResult.documents[0]?.body;
    if(!config?.domains?.some(d=>d.id===args.domain))return {error:'domain_not_found'};
    if(args.bases?.some(id=>!config.bases?.some(b=>b.id===id)))return {error:'base_not_found'};
    const people=[...(args.ownerIds??[]),...(args.participantIds??[])];
    if(people.some(id=>!config.users?.some(u=>u.id===id)))return {error:'participant_not_found'};
    if(args.startDate&&args.targetDate&&args.startDate>args.targetDate)return {error:'invalid_date_range'};
    const body={id:args.goal,status:args.status??'planned',priority:'medium',summary:'',
      tasks:[],milestones:[],ownerIds:[],participantIds:[],bases:[],tags:[]};
    updateFields(body,args,goalEditFields);
    const dependencyError=await checkDependencies([body],body.id);if(dependencyError)return dependencyError;
    return request('create_goal',[args.goal],[{body}]);
  }
  if(name==='get_timeline_goal'){
    const snapshot=await request('read_goals',[args.goal],null);
    return snapshot.error?snapshot:snapshot.documents[0]??{error:'not_found'};
  }
  const domains=name.endsWith('_domain')||name.endsWith('_domains');
  const isList=name==='list_timeline_domains';
  const participants=name.endsWith('_participant')||name.endsWith('_participants');
  const crossGoal=name==='move_timeline_task'&&args.targetGoal&&args.targetGoal!==args.goal;
  if(Boolean(crossGoal)!==Object.hasOwn(args,'targetRevision'))return {error:'invalid_input'};
  const scope=participants?'participants':domains?'domains':'goals';
  const ids=domains||participants?['config']:[args.goal,...(crossGoal?[args.targetGoal]:[])];
  const snapshot=await request('read_'+scope,ids,null);
  if(snapshot.error)return snapshot;
  const source=snapshot.documents.find(document=>document.id===ids[0]);
  const target=crossGoal?snapshot.documents.find(document=>document.id===ids[1]):source;
  if(!source||!target)return {error:'not_found'};
  if(name==='list_timeline_participants')return {workspace:snapshot.workspace,revision:source.revision,participants:source.body.users??[]};
  if(isList)return {workspace:snapshot.workspace,revision:source.revision,domains:source.body.domains??[]};
  if(source.revision!==args.revision||(crossGoal&&target.revision!==args.targetRevision))return {error:'conflict'};
  try{
    if(participants){
      const users=getItems(source.body,'users');
      if(users.some(user=>user.id===args.participantId))fail('id_exists');
      const participant={id:args.participantId,kind:args.kind??'person',emoji:'',color:'#64748b'};
      updateFields(participant,args,domainFields);
      users.push(participant);
    }else if(domains)editDomains(name,args,source);
    else{
      const ids=[...(args.assignedTo??[]),...(args.ownerIds??[]),...(args.participantIds??[]),...(args.finalOwnerId?[args.finalOwnerId]:[])];
      if(ids.length||args.domain||args.bases){
        const roster=await request('read_participants',['config'],null);
        if(roster.error)return roster;
        const config=roster.documents[0]?.body??{};
        if(args.domain&&!config.domains?.some(d=>d.id===args.domain))fail("invalid_input");
        if(args.bases?.some(id=>!config.bases?.some(b=>b.id===id)))fail("invalid_input");
        const users=roster.documents[0]?.body.users??[];
        if(ids.some(id=>!users.some(user=>user.id===id)))fail('participant_not_found');
      }
      editGoals(name,args,source,target);
      const dependencyError=await checkDependencies(snapshot.documents.map(d=>d.body),args.taskId??args.milestoneId??args.goal);
      if(dependencyError)return dependencyError;
    }
  }catch(error){
    const known=['invalid_input','invalid_date_range','invalid_record','ambiguous_id','destination_not_found','invalid_position','not_found','id_exists','participant_not_found'];
    if(known.includes(error.message))return {error:error.message};
    throw error;
  }
  const taskStatus=name==='update_timeline_task_status';
  const saved=await request(taskStatus?'write_task_status':'write_'+scope,ids,snapshot.documents);
  if(!taskStatus||saved.error)return saved;
  return {id:args.taskId,status:args.status,revision:saved.documents[0].revision,
    completedDate:findTask(source.body,args.taskId).item.completedDate??null};
}
