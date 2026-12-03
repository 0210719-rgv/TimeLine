import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const children = { milestones: 'milestone', tasks: 'task', subtasks: 'task' };
const statusMap = { planned: 'open', active: 'in_progress', open: 'open', in_progress: 'in_progress', waiting: 'waiting', blocked: 'blocked', completed: 'completed', cancelled: 'cancelled' };
const priorityMap = { low: 'low', medium: 'normal', normal: 'normal', high: 'high', critical: 'urgent', urgent: 'urgent' };
const auxiliary = ['ideas','resources','decisions','reviews'];
const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s+'T00:00:00Z')) && new Date(s+'T00:00:00Z').toISOString().slice(0,10) === s;
const hash = data => createHash('sha256').update(data).digest('hex');

export function planImport(files) {
  const errors = [], warnings = [], items = [], dependencies = [], seen = new Set(), extra = {};
  const counts = {goal:0,milestone:0,task:0,subtask:0};
  const config = files['config.json'];
  if (!config || typeof config !== 'object' || Array.isArray(config)) errors.push({code:'INVALID_CONFIG'});
  else for (const key of ['users','domains','bases','statuses','priorities']) if (!Array.isArray(config[key])) errors.push({code:'INVALID_CONFIG_COLLECTION',field:key});
  const userIds = new Set((Array.isArray(config?.users)?config.users:[]).map(u=>u?.id).filter(Boolean));
  const goalFiles = Object.keys(files).filter(k=>/^goals\/[^/]+\.json$/.test(k)).sort();
  if (!goalFiles.length) errors.push({code:'NO_GOAL_FILES'});
  function walk(raw, kind, parent, root, source, path, isSubtask=false) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { errors.push({code:'INVALID_ITEM',source,path}); return; }
    const id = raw.id;
    if (typeof id !== 'string' || !id.trim()) {errors.push({code:'MISSING_ID',source,path});return;}
    if (seen.has(id)) {errors.push({code:'DUPLICATE_ID',source,path});return;}
    seen.add(id); counts[isSubtask?'subtask':kind]++;
    if (typeof raw.title !== 'string' || !raw.title.trim() || raw.title.length>300) errors.push({code:'INVALID_TITLE',source,path});
    const status = Object.hasOwn(statusMap,raw.status) ? statusMap[raw.status] : null, priority = raw.priority == null ? 'normal' : Object.hasOwn(priorityMap,raw.priority) ? priorityMap[raw.priority] : null;
    if (!status) errors.push({code:'UNMAPPED_STATUS',source,path});
    if (!priority) errors.push({code:'UNMAPPED_PRIORITY',source,path});
    for (const key of ['startDate','targetDate','completedDate']) if (raw[key] != null && raw[key]!=='' && !validDate(raw[key])) errors.push({code:'INVALID_DATE',source,path,field:key});
    const ownerIds = [...new Set([...(Array.isArray(raw.ownerIds)?raw.ownerIds:[]),...(Array.isArray(raw.participantIds)?raw.participantIds:[]),...(Array.isArray(raw.assignedTo)?raw.assignedTo:typeof raw.assignedTo==='string'?[raw.assignedTo]:[]),...(typeof raw.finalOwnerId==='string'?[raw.finalOwnerId]:[])])];
    if (ownerIds.some(u=>!userIds.has(u))) warnings.push({code:'UNRESOLVED_LEGACY_USER',source,path});
    const metadata = Object.fromEntries(Object.entries(raw).filter(([k])=>!Object.hasOwn(children,k)));
    items.push({legacyId:id,kind,parentLegacyId:parent,rootGoalLegacyId:root??id,title:raw.title,status:status??null,priority:priority??null,targetDate:raw.targetDate||null,description:typeof raw.summary==='string'?raw.summary:'',legacyUserIds:ownerIds,source,path,metadata});
    if (raw.dependencies!=null && !Array.isArray(raw.dependencies)) errors.push({code:'INVALID_DEPENDENCIES',source,path});
    for (const prerequisite of Array.isArray(raw.dependencies)?raw.dependencies:[]) {
      if (typeof prerequisite!=='string'||!prerequisite.trim()) errors.push({code:'INVALID_DEPENDENCY_REFERENCE',source,path});
      else dependencies.push({itemLegacyId:id,prerequisiteLegacyId:prerequisite});
    }
    for(const [key,childKind] of Object.entries(children)){
      if(raw[key]!=null&&!Array.isArray(raw[key])) errors.push({code:'INVALID_CHILD_COLLECTION',source,path,field:key});
      for(const [i,child] of (Array.isArray(raw[key])?raw[key]:[]).entries()) walk(child,childKind,id,root??id,source,`${path}.${key}[${i}]`,key==='subtasks');
    }
  }
  for(const file of goalFiles){
    if(!Array.isArray(files[file])){errors.push({code:'INVALID_GOAL_COLLECTION',source:file});continue;}
    files[file].forEach((raw,i)=>walk(raw,'goal',null,null,file,`[${i}]`));
  }
  const adjacency = new Map(), edgeKeys=new Set();
  for(const e of dependencies){
    const k=JSON.stringify([e.itemLegacyId,e.prerequisiteLegacyId]);
    if(edgeKeys.has(k)) errors.push({code:'DUPLICATE_DEPENDENCY'}); edgeKeys.add(k);
    if(!seen.has(e.prerequisiteLegacyId)) errors.push({code:'UNRESOLVED_DEPENDENCY'});
    if(e.itemLegacyId===e.prerequisiteLegacyId) errors.push({code:'SELF_DEPENDENCY'});
    if(!adjacency.has(e.itemLegacyId)) adjacency.set(e.itemLegacyId,[]);
    adjacency.get(e.itemLegacyId).push(e.prerequisiteLegacyId);
  }
  const done=new Set(), visiting=new Set();
  function cyclic(id){if(visiting.has(id))return true;if(done.has(id))return false;visiting.add(id);for(const n of adjacency.get(id)??[])if(cyclic(n))return true;visiting.delete(id);done.add(id);return false;}
  if([...seen].some(cyclic))errors.push({code:'DEPENDENCY_CYCLE'});
  for(const name of auxiliary){const key=name+'.json'; if(!Array.isArray(files[key]))errors.push({code:'INVALID_AUXILIARY_COLLECTION',source:key}); else extra[name]=files[key];}
  const fingerprints=Object.fromEntries(Object.keys(files).sort().map(k=>[k,hash(JSON.stringify(files[k]))]));
  const report={schemaVersion:1,readyForMapping:errors.length===0,readyForDatabaseImport:false,counts,dependencies:dependencies.length,auxiliaryCounts:Object.fromEntries(Object.entries(extra).map(([k,v])=>[k,v.length])),errors,warnings,requires:['Explicit workspace and project mapping','Legacy user to authenticated UUID mapping','Auxiliary record schema and policies','Transactional import and reconciliation']};
  return {report,plan:{schemaVersion:1,fingerprints,config,items,dependencies,auxiliary:extra,unmappedFiles:Object.fromEntries(Object.entries(files).filter(([k])=>k!=='config.json'&&!goalFiles.includes(k)&&!auxiliary.some(a=>k===a+'.json')))}};
}
export async function readSource(dir){
  const files={}; const goals=await readdir(join(dir,'goals'),{withFileTypes:true});
  for(const file of ['config.json',...auxiliary.map(x=>x+'.json'),...goals.filter(x=>x.isFile()&&x.name.endsWith('.json')).map(x=>'goals/'+x.name)]) files[file]=JSON.parse(await readFile(join(dir,file),'utf8'));
  return files;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    const [dir,...args]=process.argv.slice(2);
    if(!dir||(args.length&&!(args.length===2&&args[0]==='--private-output')))throw Error('Usage: node src/import-plan.mjs /path/to/data [--private-output /private/path/plan.json]');
    const result=planImport(await readSource(dir));
    console.log(JSON.stringify(result.report,null,2));
    if(!result.report.readyForMapping)process.exitCode=1;
    else if(args.length)await writeFile(resolve(args[1]),JSON.stringify(result.plan,null,2)+'\n',{flag:'wx',mode:0o600});
  }catch(e){console.error('Import planning failed. Check source files, JSON syntax, or output permissions.');process.exitCode=1;}
}
