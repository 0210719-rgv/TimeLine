import {createStudio,catalogueRow,profileSource} from './studio.mjs';
import {createInventory,createDashboard,createResearch,researchDocuments} from './longevity.mjs';
import {createApi,projectContext} from './api.mjs';
import {configuration} from './config.mjs';
import {dependencyIndex, dependencySchedule, effectiveGoals, prerequisites, validateDependencies} from './timeline-dependencies.mjs';
const todayLocal=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Dublin'});
const $ = s=>document.querySelector(s);
const status = s=>$('#status').textContent=s;
let api, rows=[], active=null, workspace=null, loadVersion=0;
const login=$('#login'), app=$('#app'), dialog=$('#editor'), edit=$('#edit');
const field=n=>edit.elements.namedItem(n);
const roadmap=$('#roadmap'), manager=$('#record-manager'), switchView=$('#switch-view');
let preferenceUserId=null, showingCompleted, roadmapPlanningDate;
function completedPreferenceKey(){
  return preferenceUserId&&workspace ? 'orbit:timeline:show-completed:'+preferenceUserId+':'+workspace : null;
}
function restoreCompletedPreference(){
  showingCompleted=undefined;
  const key=completedPreferenceKey();
  if(!key)return;
  try{
    const saved=localStorage.getItem(key);
    if(saved==='true'||saved==='false')showingCompleted=saved==='true';
  }catch{}
}
function sendRoadmap(background=false){
  if(roadmap?.contentWindow && workspace && rows.some(row=>row.collection==='config'&&!row.archived)){
    roadmapPlanningDate=todayLocal();
    const goals=effectiveGoals(rows.filter(r=>r.collection==='goals'&&!r.archived).map(r=>r.body),roadmapPlanningDate);
    const effective=new Map(goals.map(goal=>[goal.id,goal]));
    const projected=rows.map(row=>row.collection==='goals'&&!row.archived?{...row,body:effective.get(row.body.id)}:row);
    roadmap.contentWindow.postMessage({type:'timeline-data',rows:projected,showCompleted:showingCompleted,refreshDetail:true,background:background===true},location.origin);
  }
}
function showRoadmap(){
  if(!roadmap)return;
  manager.hidden=true;roadmap.hidden=false;switchView.textContent='Manage records';
  if(!roadmap.getAttribute('src'))roadmap.src='/roadmap.html';
  else sendRoadmap();
}
if(roadmap){
  roadmap.addEventListener('load',()=>{
    const doc=roadmap.contentDocument;
    if(doc)doc.addEventListener('click',editTile,true);
    sendRoadmap();
  });
  switchView.onclick=()=>{
    if(roadmap.hidden)showRoadmap();
    else{roadmap.hidden=true;manager.hidden=false;switchView.textContent='Back to timeline';}
  };
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||event.source!==roadmap.contentWindow||!workspace)return;
    const message=event.data;
    if(message?.type==='timeline-ready')sendRoadmap();
    if(message?.type==='timeline-show-completed'&&typeof message.value==='boolean'){
      showingCompleted=message.value;
      const key=completedPreferenceKey();
      if(key)try{localStorage.setItem(key,String(showingCompleted));}catch{}
    }
    if(message?.type==='timeline-section')handleSection(message);
    if(message?.type==='timeline-edit'){
      const row=rows.find(r=>r.collection==='goals'&&r.document_id===message.id&&!r.archived);
      const requested=message.assignments===true?'assignments':message.field;
      try{
        if(!row)throw Error('This goal is no longer available. Refresh TimeLine.');
        if(['taskAssignments','milestoneAssignments','assignments'].includes(requested)){
          openPeople(row,message.assignments===true?'all':requested);
          return;
        }
        if(!open(row,message.work))return;
        if(['title','summary','status','startDate','targetDate','periodLabel'].includes(requested))field(requested).focus();
      }catch(error){window.alert('Unable to open the editor. '+error.message);}
    }
    if(message?.type==='timeline-goal-status')void changeRoadmapGoalStatus(message,event.source);
    if(message?.type==='timeline-new'){
      const config=rows.find(r=>r.collection==='config')?.body;
      const id=crypto.randomUUID(),year=new Date().getFullYear();
      open({document_id:id,collection:'goals',revision:0,body:{id,title:'',summary:'',status:'planned',priority:'medium',periodLabel:String(year),domain:config?.domains?.[0]?.id||'',milestones:[],tasks:[],bases:[],ownerIds:[],participantIds:[]}});
    }
  });
}
async function changeRoadmapGoalStatus(message,recipient){
  const currentWorkspace=workspace;
  const row=rows.find(r=>r.collection==='goals'&&r.document_id===message.id&&!r.archived);
  const milestones=row?.body.milestones;
  const record=message.milestoneId===undefined?row?.body:
    Array.isArray(milestones)?milestones.find(item=>item.id===message.milestoneId):undefined;
  const completed=record?.status==='completed'||(!record?.status&&Boolean(record?.completedDate));
  const reply=error=>recipient.postMessage({type:'timeline-goal-status-result',id:message.id,milestoneId:message.milestoneId,error},location.origin);
  if(!record||typeof message.completed!=='boolean'||completed===message.completed){
    reply('The goal changed. Refresh TimeLine and try again.');
    return;
  }
  try{
    const status=message.completed?'completed':'active';
    const body=message.milestoneId===undefined?{...row.body,status,completedDate:message.completed?todayLocal():null}:{...row.body,
      milestones:milestones.map(item=>item===record?{...item,status,
        completedDate:message.completed?todayLocal():null}:item)};
    await api.save(currentWorkspace,{...row,body});
  }catch(error){
    reply(error.message);
    return;
  }
  if(workspace!==currentWorkspace)return;
  try{
    await load();
  }catch{
    reply('Status saved. Refresh TimeLine to see the change.');
  }
}
const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=value??'';return el;};
try {api=createApi({...configuration,storage:sessionStorage});status('Sign in to your private workspace.');} catch(e){status(e.message);login.hidden=true;}
const recovery=$('#recovery'), forgot=$('#forgot');
const register=$('#register'), registerLink=$('#register-link');
const accountsEnabled=configuration.accountsEnabled===true;
let registering=false, timelineAccess=false, fieldAccess=false, longevityAccess=false, remoteCatalog=null;
const fieldWorkspace=$('#field-workspace'), fieldFrame=$('#field-frame');
let fieldRevision=null, fieldGeneration=0;
function closeField(){fieldGeneration++;fieldFrame.removeAttribute('src');fieldRevision=null;fieldWorkspace.hidden=true;}
window.addEventListener('message',async event=>{
  if(event.origin!==location.origin||event.source!==fieldFrame.contentWindow||!signedIn||!fieldAccess||!workspace)return;
  const message=event.data;
  if(message?.type!=='orbit-field-request'||typeof message.requestId!=='string')return;
  const source=event.source, currentWorkspace=workspace, generation=fieldGeneration;
  const currentSession=()=>signedIn&&fieldAccess&&workspace===currentWorkspace&&source===fieldFrame.contentWindow&&generation===fieldGeneration;
  const reply=(ok,result,error)=>{if(currentSession())source.postMessage({type:'orbit-field-response',requestId:message.requestId,ok,result,error},location.origin);};
  try{
    if(message.action==='load'){
      const documents=await api.appDocuments(workspace,'field');
      const current=documents.find(row=>row.document_id==='current'&&!row.archived);
      if(currentSession())fieldRevision=current?.revision??0;reply(true,current?.body??null);return;
    }
    if(message.action!=='save'||fieldRevision===null||!message.document||typeof message.document!=='object')throw Error('Open the cloud workspace before saving');
    const saved=await api.saveAppDocument(workspace,'field',{document_id:'current',body:message.document,revision:fieldRevision});
    const row=Array.isArray(saved)?saved[0]:saved;
    if(!row||!Number.isSafeInteger(row.revision))throw Error('Unable to verify saved revision');
    if(currentSession())fieldRevision=row.revision;reply(true,null);
  }catch(error){reply(false,null,error.message);}
});
// The first native Longevity module is a private journal. The legacy app and
// its backups are intentionally untouched until an explicit migration is tested.
// Portable journal backup format. Only explicit note fields are imported;
// unrelated profile data, sync settings and credentials are never copied.
function parseJournalBackup(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Choose a supported JSON backup.');
  if(input.profileData)throw Error('Use personal records below to choose a profile before importing.');
  const native=input.format==='orbit-journal-v1';
  const entries=native?input.entries:(input.appState?.dailyLogs??input.app?.data?.dailyLogs??input.dailyLogs);
  if(!Array.isArray(entries)||entries.length>250)throw Error('Choose a journal backup with up to 250 entries.');
  const clean=[];
  for(const entry of entries){
    if(!entry||typeof entry!=='object')continue;
    const note=native?entry.note:entry.notes;
    if(typeof note!=='string'||!note.trim())continue;
    if(note.length>10000)throw Error('One entry exceeds the 10,000 character limit.');
    const rawDate=native?entry.createdAt:(entry.createdAt??entry.date);
    const date=typeof rawDate==='string'&&rawDate.length<=40&&Number.isFinite(Date.parse(rawDate))?new Date(rawDate).toISOString():null;
    clean.push({note:note.trim(),createdAt:date});
  }
  return clean;
}
async function journalBackupId(entry){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([entry.note,entry.createdAt])));
  return 'import-'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
const longevityPanel=text('section','');longevityPanel.hidden=true;longevityPanel.className='app-card';longevityPanel.dataset.app='longevity';
const journalTitle=text('h2','Longevity Research · Private journal');
const journalIntro=text('p','Your Orbit journal is saved privately in your cloud workspace. Your original Longevity app and its existing data are unchanged.');
const journalLegacy=text('a','Open original Longevity Research');journalLegacy.href='https://0210719-rgv.github.io/longevity-research-system/';journalLegacy.target='_blank';journalLegacy.rel='noopener noreferrer';
const journalForm=document.createElement('form');
const journalLabel=text('label','Journal entry');const journalInput=document.createElement('textarea');journalInput.required=true;journalInput.maxLength=10000;journalInput.rows=6;journalInput.id='orbit-journal-entry';journalLabel.htmlFor=journalInput.id;journalLabel.append(journalInput);
const journalSave=text('button','Save entry');journalSave.type='submit';journalSave.disabled=true;
const journalCancel=text('button','Cancel edit');journalCancel.type='button';journalCancel.hidden=true;
const journalStatus=text('p','');journalStatus.setAttribute('role','status');
const journalSearch=document.createElement('input');journalSearch.type='search';journalSearch.placeholder='Search journal';journalSearch.setAttribute('aria-label','Search journal');journalSearch.oninput=()=>renderJournal();const journalList=text('div','');const journalReload=text('button','Refresh journal');journalReload.type='button';
journalForm.append(journalLabel,journalSave,journalCancel);longevityPanel.append(journalTitle,journalIntro,journalLegacy,journalForm,journalReload,journalStatus,journalSearch,journalList);
$('#orbit-app-info').after(longevityPanel);
const journalBackup=document.createElement('details');journalBackup.append(text('summary','Journal backup and migration'));
journalBackup.append(text('p','Export a copy of your Orbit journal, or choose an original Longevity JSON backup to transfer daily note text only. Other records and settings stay in the original app. No file is uploaded until you confirm.'));
const backupFile=document.createElement('input');backupFile.type='file';backupFile.accept='.json,application/json';backupFile.setAttribute('aria-label','Choose journal backup');
const backupPreview=text('p','');backupPreview.setAttribute('role','status');
const backupImport=text('button','Import notes');backupImport.type='button';backupImport.disabled=true;
const backupExport=text('button','Export journal');backupExport.type='button';
journalBackup.append(backupFile,backupPreview,backupImport,backupExport);longevityPanel.append(journalBackup);
let pendingNotes=[];
function clearBackup(){pendingNotes=[];backupFile.value='';backupPreview.textContent='';backupImport.disabled=true;}
backupFile.onchange=async()=>{clearPending();const file=backupFile.files?.[0];if(!file)return;const w=workspace,g=journalGeneration;try{if(file.size>5000000)throw Error('Backup exceeds 5 MB. Export a smaller backup.');const parsed=parseJournalBackup(JSON.parse(await file.text()));if(!journalCurrent(g,w)||backupFile.files?.[0]!==file)return;pendingNotes=parsed;backupPreview.textContent=parsed.length+' eligible notes. Import adds missing notes only; existing notes are not replaced.';backupImport.disabled=!parsed.length;}catch(error){if(journalCurrent(g,w))backupPreview.textContent=error.message;}};
function clearPending(){pendingNotes=[];backupPreview.textContent='';backupImport.disabled=true;}
backupExport.onclick=async()=>{if(!signedIn||!longevityAccess||journalWorkspace!==workspace||journalBusy)return;const w=workspace,g=journalGeneration;backupExport.disabled=true;try{const rows=await api.appDocuments(w,'longevity');if(!journalCurrent(g,w))return;const entries=rows.filter(row=>!row.archived&&row.body?.kind==='journal'&&typeof row.body.note==='string').map(row=>({note:row.body.note,createdAt:row.body.createdAt??null}));const url=URL.createObjectURL(new Blob([JSON.stringify({format:'orbit-journal-v1',entries},null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='orbit-journal-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);backupPreview.textContent='Exported '+entries.length+' entries.';}catch{if(journalCurrent(g,w))backupPreview.textContent='Could not export a complete backup. Retry when connected.';}finally{backupExport.disabled=false;}};
backupImport.onclick=async()=>{if(!pendingNotes.length||journalBusy||!signedIn||!longevityAccess||journalWorkspace!==workspace)return;const w=workspace,g=journalGeneration,notes=pendingNotes.slice();journalBusy=true;backupImport.disabled=true;journalSave.disabled=true;journalReload.disabled=true;let added=0,skipped=0;try{const existing=await api.appDocuments(w,'longevity');if(!journalCurrent(g,w))return;const known=new Set(existing.map(row=>row.document_id));for(const row of existing){if(row.body?.kind==='journal'&&typeof row.body.note==='string')known.add(await journalBackupId({note:row.body.note.trim(),createdAt:row.body.createdAt&&Number.isFinite(Date.parse(row.body.createdAt))?new Date(row.body.createdAt).toISOString():null}));}for(const entry of notes){if(!journalCurrent(g,w))return;const id=await journalBackupId(entry);if(!journalCurrent(g,w))return;if(known.has(id)){skipped++;continue;}await api.saveAppDocument(w,'longevity',{document_id:id,revision:0,body:{kind:'journal',note:entry.note,createdAt:entry.createdAt}});known.add(id);added++;}if(journalCurrent(g,w)){clearBackup();backupPreview.textContent=added+' added, '+skipped+' already present.';await loadJournal();}}catch{if(journalCurrent(g,w))backupPreview.textContent=added+' added before an interruption. Refresh and retry; existing imports are not overwritten.';}finally{if(journalCurrent(g,w)){journalBusy=false;journalSave.disabled=false;journalReload.disabled=false;backupImport.disabled=!pendingNotes.length;}}};

let journalGeneration=0,journalWorkspace=null,journalRows=[],journalEditing=null,journalBusy=false;
function clearJournal(){clearTracker();showLongevityView('overview');clearBackup();journalGeneration++;journalWorkspace=null;journalRows=[];journalEditing=null;journalBusy=false;journalSearch.value='';journalInput.value='';journalList.replaceChildren();journalStatus.textContent='';journalSave.disabled=true;journalReload.disabled=false;journalSave.textContent='Save entry';journalCancel.hidden=true;longevityPanel.hidden=true;}
function journalCurrent(g,w){return g===journalGeneration&&w===workspace&&signedIn&&longevityAccess&&journalWorkspace===w;}
function resetJournalEdit(){journalEditing=null;journalInput.value='';journalSave.textContent='Save entry';journalCancel.hidden=true;}
journalCancel.onclick=resetJournalEdit;
function renderJournal(){updateLongevityMetrics();journalList.replaceChildren();const matches=journalRows.filter(row=>row.body.note.toLowerCase().includes(journalSearch.value.trim().toLowerCase()));for(const row of matches){const entry=text('article','');entry.className='app-card';entry.append(text('p',row.body.note),text('small',new Date(row.updated_at).toLocaleString()));const change=text('button','Edit');change.type='button';change.onclick=()=>{journalEditing=row;journalInput.value=row.body.note;journalSave.textContent='Save changes';journalCancel.hidden=false;journalInput.focus();};entry.append(change);journalList.append(entry);}if(!matches.length)journalList.append(text('p',journalRows.length?'No matching entries.':'No journal entries yet.'));}
async function loadJournal(){if(!signedIn||!longevityAccess||!workspace||longevityPanel.hidden)return;const w=workspace,g=++journalGeneration;journalWorkspace=w;journalBusy=true;journalSave.disabled=true;journalReload.disabled=true;journalStatus.textContent='Loading private journal…';try{const result=await api.appDocuments(w,'longevity');if(!journalCurrent(g,w))return;journalRows=result.filter(row=>!row.archived&&row.body?.kind==='journal'&&typeof row.body.note==='string');renderJournal();const fresh=journalEditing&&journalRows.find(row=>row.document_id===journalEditing.document_id);journalStatus.textContent=fresh&&fresh.revision!==journalEditing.revision?'Entry changed remotely. Copy your draft, then select the updated entry before editing.':'Synced with Orbit.';}catch{if(journalCurrent(g,w))journalStatus.textContent='Could not load journal. Try refreshing.';}finally{if(journalCurrent(g,w)){journalBusy=false;journalSave.disabled=false;journalReload.disabled=false;}}}
journalReload.onclick=()=>{if(!journalBusy)loadJournal();};
journalForm.onsubmit=async event=>{event.preventDefault();if(journalBusy||!signedIn||!longevityAccess||!workspace||journalWorkspace!==workspace)return;const note=journalInput.value.trim();if(!note)return;const w=workspace,g=journalGeneration,previous=journalEditing;const id=previous?.document_id||crypto.randomUUID();journalBusy=true;journalSave.disabled=true;journalReload.disabled=true;journalStatus.textContent='Saving…';try{await api.saveAppDocument(w,'longevity',{document_id:id,revision:previous?.revision??0,body:{kind:'journal',note,createdAt:previous?.body.createdAt||new Date().toISOString()}});if(!journalCurrent(g,w))return;resetJournalEdit();await loadJournal();}catch{if(journalCurrent(g,w))journalStatus.textContent='Save was not confirmed. Your text remains here; refresh to check for conflicts before retrying.';}finally{if(journalCurrent(g,w)){journalBusy=false;journalSave.disabled=false;journalReload.disabled=false;}}};

// Native personal record modules. No interpretation or recommendation is generated.
const trackerSchemas={
  daily:{title:'Daily baseline log',legacy:'dailyLogs',fields:[['date','Date','date'],['weight','Weight','number'],['sleepHours','Sleep hours','number'],['sleepQuality','Sleep quality','number'],['energy','Energy','number'],['stress','Stress','number'],['steps','Steps','number'],['pain','Pain','number'],['physicalLoad','Activity','text'],['notes','Notes','textarea']]},
  food:{title:'7-Day Food Log',legacy:'foodLogs',fields:[['day','Day / date','text'],['time','Time','time'],['place','Place','text'],['description','Meal','text'],['quantity','Quantity','text'],['hungerBefore','Hunger before','number'],['energyAfter','Energy after','number'],['hungerLater','Hunger later','number'],['context','Notes','textarea']]},
  recipe:{title:'Recipe experiment',legacy:'recipeExperiments',fields:[['name','Recipe name','text'],['function','Expected function','text'],['ingredients','Ingredients','textarea'],['protein','Protein','number'],['carbs','Carbohydrates','number'],['fiber','Fiber','number'],['sugar','Sugar','number'],['fat','Fat','number'],['result','Personal notes','textarea']]},
  appointment:{title:'Appointments and reminders',legacy:'appointments',fields:[['name','Title','text'],['date','Date','date'],['time','Time','time'],['place','Location','text'],['status','Status','text'],['notes','Personal notes','textarea']]},
  measurement:{title:'Personal measurements',legacy:'measurements',fields:[['date','Date','date'],['type','Label','text'],['value','Value','number'],['unit','Unit','text'],['notes','Notes','textarea']]}
};
function cleanTrackerRecord(kind,raw){
  const schema=trackerSchemas[kind];if(!schema||!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid record.');
  const fields={};for(const [key,label,type] of schema.fields){const value=raw[key];if(value===null||value===undefined||value==='')continue;
    if(type==='number'){if(typeof value!=='number'&&!(/^[-+]?\d+(?:\.\d+)?$/.test(String(value))))throw Error('Invalid number: '+label);const n=Number(value);if(!Number.isFinite(n))throw Error('Invalid number: '+label);fields[key]=n;}
    else{if(typeof value!=='string'||value.length>10000)throw Error('Invalid '+label);if(type==='date'&&!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Invalid date');if(type==='time'&&!/^\d{2}:\d{2}(:\d{2})?$/.test(value))throw Error('Invalid time');fields[key]=value.trim();}
  }
  if(!Object.keys(fields).length)throw Error('Enter at least one field.');return {kind:'personal-'+kind,fields};
}
function parseTrackerBackup(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Choose a supported JSON backup.');
  const source=raw.appState??raw.app?.data??raw;const rows=[];
  for(const [kind,schema] of Object.entries(trackerSchemas)){const list=source[schema.legacy];if(list===undefined)continue;if(!Array.isArray(list))throw Error('Invalid backup collection.');
    if(list.length+rows.length>250)throw Error('Choose a backup with at most 250 personal records.');for(const record of list)rows.push(cleanTrackerRecord(kind,record));
  }return rows;
}
async function trackerBackupId(body){const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)));return 'personal-import-'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');}
const trackerPanel=text('section','');trackerPanel.id='orbit-personal-records';trackerPanel.className='app-card';trackerPanel.append(text('h2','Personal records'),text('p','Keep your own activity, meals, recipes, measurements and appointments together. These are personal records, not medical advice.'));
const trackerSelect=document.createElement('select');trackerSelect.setAttribute('autocomplete','off');trackerSelect.setAttribute('aria-label','Personal record type');for(const [id,schema] of Object.entries(trackerSchemas)){const opt=text('option',schema.title);opt.value=id;trackerSelect.append(opt);}
const trackerForm=document.createElement('form');trackerForm.className='personal-record-form';const trackerFields=text('div','');trackerFields.className='personal-record-fields';const trackerSave=text('button','Save record');trackerSave.type='submit';trackerSave.disabled=true;const trackerCancel=text('button','Cancel edit');trackerCancel.type='button';trackerCancel.hidden=true;trackerForm.append(trackerFields,trackerSave,trackerCancel);
const trackerStatus=text('p','');trackerStatus.setAttribute('role','status');const trackerRowsEl=text('div','');trackerRowsEl.className='personal-record-list';
const trackerReload=text('button','Refresh records');trackerReload.type='button';
const trackerSearch=document.createElement('input');trackerSearch.type='search';trackerSearch.placeholder='Search personal records';trackerSearch.setAttribute('aria-label','Search personal records');
const trackerArchiveLabel=text('label','Show archived');const trackerArchiveToggle=document.createElement('input');trackerArchiveToggle.type='checkbox';trackerArchiveToggle.setAttribute('aria-label','Show archived records');trackerArchiveLabel.prepend(trackerArchiveToggle);
const trackerCounts=text('div','');trackerCounts.className='personal-record-counts';
trackerPanel.append(trackerCounts,trackerSelect,trackerForm,trackerReload,trackerStatus,trackerSearch,trackerArchiveLabel,trackerRowsEl);
const trackerMigration=document.createElement('details');trackerMigration.append(text('summary','Personal records & analysis backups'),text('p','Choose a JSON backup to preview daily activity, food, recipe and measurement records. Only the displayed field types are copied. Archived records are excluded from export. Other records and settings remain in the original app.'));
const trackerFile=document.createElement('input');trackerFile.type='file';trackerFile.accept='.json,application/json';trackerFile.setAttribute('aria-label','Choose personal records backup');const trackerPreview=text('p','');trackerPreview.setAttribute('role','status');const trackerImport=text('button','Import personal records');trackerImport.type='button';trackerImport.disabled=true;const trackerExport=text('button','Export personal records');trackerExport.type='button';trackerMigration.append(trackerFile,trackerPreview,trackerImport,trackerExport);trackerPanel.append(trackerMigration);longevityPanel.append(trackerPanel);trackerSearch.oninput=()=>renderTracker();trackerArchiveToggle.onchange=()=>renderTracker();

longevityPanel.id='longevity-workspace';longevityPanel.className='longevity-workspace';
const longevityHero=text('header','');longevityHero.className='longevity-hero';
const longevityBrand=text('div','');longevityBrand.className='longevity-brand';const longevityIcon=text('span','♡');longevityIcon.className='longevity-icon';longevityIcon.setAttribute('aria-hidden','true');
const longevityHeadline=text('div','');const longevityEyebrow=text('p','YOUR PRIVATE WELLNESS SPACE');longevityEyebrow.className='longevity-eyebrow';journalTitle.textContent='Longevity Research System';journalTitle.className='longevity-title';longevityHeadline.append(longevityEyebrow,journalTitle);longevityBrand.append(longevityIcon,longevityHeadline);
journalIntro.textContent='Baseline, daily logs, food experiments, measurements, plans and charts.';journalIntro.className='longevity-subtitle';
const longevityPrivacy=text('span','● Private workspace');longevityPrivacy.className='longevity-privacy';longevityHero.append(longevityBrand,journalIntro,longevityPrivacy);
const longevityTabs=text('nav','');longevityTabs.className='longevity-tabs';longevityTabs.setAttribute('aria-label','Longevity sections');
const overview=text('section','');overview.className='longevity-overview';
const overviewTitle=text('h2','Your space today');const overviewLead=text('p','Choose where to start. Your records stay in your Orbit account.');overviewLead.className='longevity-muted';
const overviewGrid=text('div','');overviewGrid.className='longevity-overview-grid';overview.append(overviewTitle,overviewLead,overviewGrid);
function overviewCard(icon,title,description,target,action,metric){const button=text('button','');button.type='button';button.className='longevity-shortcut';const mark=text('span',icon);mark.className='longevity-shortcut-icon';mark.setAttribute('aria-hidden','true');const titleEl=text('strong',title);const detail=text('span',description);detail.className='longevity-muted';const arrow=text('span','›');arrow.className='longevity-arrow';arrow.setAttribute('aria-hidden','true');button.append(mark,titleEl,detail,arrow);if(metric)button.append(metric);button.onclick=()=>{showLongevityView(target);if(action)action();};overviewGrid.append(button);}
const journalMetric=text('span','');journalMetric.className='longevity-metric';const recordsMetric=text('span','');recordsMetric.className='longevity-metric';
overviewCard('✎','Journal','Capture a thought or everyday reflection.','journal',()=>journalInput.focus(),journalMetric);
overviewCard('▦','Personal records','Activity, meals, recipes and measurements.','records',null,recordsMetric);
overviewCard('◷','Appointments','Keep track of dates and personal reminders.','records',()=>{trackerSelect.value='appointment';trackerResetForm();renderTracker();});
overviewCard('↔','Data & backups','Import or export your records.','data');
const journalView=text('section','');journalView.className='longevity-view';const journalTop=text('header','');journalTop.className='longevity-section-heading';const journalHeadText=text('div','');journalHeadText.append(text('h2','Your journal'),text('p','A little space for your thoughts.'));journalReload.classList.add('longevity-secondary');journalReload.textContent='Refresh';journalTop.append(journalHeadText,journalReload);
const journalComposer=text('div','');journalComposer.className='longevity-composer';journalInput.rows=4;journalInput.placeholder='What would you like to remember today?';journalComposer.append(journalForm);journalSave.classList.add('longevity-primary');journalCancel.classList.add('longevity-secondary');journalStatus.classList.add('longevity-status');journalList.classList.add('longevity-list');journalView.append(journalTop,journalComposer,journalStatus,journalSearch,journalList);
const dataView=text('section','');dataView.className='longevity-view longevity-data';const dataIntro=text('p','Your existing app and backup files are unchanged. Transfer only records you choose.');dataView.append(text('h2','Your data'),dataIntro,journalBackup,trackerMigration,journalLegacy);journalLegacy.classList.add('longevity-legacy-link');
trackerPanel.className='longevity-view';trackerSave.classList.add('longevity-primary');trackerReload.classList.add('longevity-secondary');trackerReload.textContent='Refresh';trackerStatus.classList.add('longevity-status');
const longevityScope=()=>signedIn&&longevityAccess&&workspace&&trackerWorkspace===workspace?workspace:null;
const longevitySave=(w,row)=>api.saveAppDocument(w,'longevity',row);
const inventoryModule=createInventory({getScope:longevityScope,save:longevitySave,reload:()=>loadTracker()});
const researchModule=createResearch({getScope:longevityScope,save:longevitySave,reload:()=>loadTracker()});
const dashboardModule=createDashboard(view=>showLongevityView(view));
const studio=createStudio({scope:longevityScope,save:longevitySave,reload:loadTracker,go:showLongevityView});
const researchHint=text('p','');researchHint.className='ls-note';
researchModule.analyses.prepend(researchHint);
const profilePicker=document.createElement('select');
profilePicker.setAttribute('aria-label','Backup profile');profilePicker.hidden=true;
const onlyResearch=text('label','Analyses only');
const onlyCheck=document.createElement('input');onlyCheck.type='checkbox';onlyResearch.prepend(onlyCheck);
trackerPreview.before(profilePicker,onlyResearch);dataView.prepend(studio.sync);
const longevityViews={overview,body:studio.body,journal:journalView,records:trackerPanel,inventory:inventoryModule.panel,data:dataView,plan:researchModule.plan,analyses:researchModule.analyses};
let activeLongevityView='overview';const longevityTabButtons={};
function showLongevityView(view){
  const recordKind=Object.hasOwn(trackerSchemas,view)?view:null;
  const actual=recordKind?'records':view;
  if(!Object.hasOwn(longevityViews,actual))return;
  if(recordKind&&trackerSelect.value!==recordKind){trackerSelect.value=recordKind;trackerResetForm();renderTracker();}
  activeLongevityView=view;
  const group=['analyses','recipe','plan','appointment','data'].includes(view)?'analyses':view==='inventory'?'inventory':view==='body'||view==='measurement'?'body':'overview';
  studio.research.hidden=group!=='analyses';
  studio.devices.hidden=group!=='inventory';
  for(const [id,panel] of Object.entries(longevityViews))panel.hidden=id!==actual;
  for(const [id,button] of Object.entries(longevityTabButtons))button.setAttribute('aria-pressed',String(id===group));
}
for(const [id,label] of [['overview','Today'],['body','My Body'],['analyses','Research'],['inventory','Devices']]){const button=text('button',label);button.type='button';button.setAttribute('aria-pressed','false');button.onclick=()=>showLongevityView(id);longevityTabButtons[id]=button;longevityTabs.append(button);}
overview.replaceChildren(studio.today,dashboardModule.panel);
journalTitle.textContent='Longevity';longevityEyebrow.textContent='ORBIT   /   RESEARCH';
longevityHero.replaceChildren(longevityBrand,longevityPrivacy);
longevityPanel.replaceChildren(longevityHero,longevityTabs,studio.notice,studio.research,studio.devices,studio.body,overview,researchModule.plan,researchModule.analyses,journalView,trackerPanel,inventoryModule.panel,dataView);showLongevityView('overview');
function updateLongevityMetrics(){journalMetric.textContent=journalRows.length?journalRows.length+' entries':'Start writing';recordsMetric.textContent=trackerRows.filter(row=>!row.archived).length+' records';}

let trackerWorkspace=null,trackerGeneration=0,trackerRows=[],trackerEditing=null,trackerBusy=false,trackerPending=[],trackerInputs={};
function trackerCurrent(g,w){return g===trackerGeneration&&w===workspace&&signedIn&&longevityAccess&&trackerWorkspace===w;}
function trackerResetForm(){trackerEditing=null;trackerFields.replaceChildren();trackerInputs={};for(const [key,label,type] of trackerSchemas[trackerSelect.value].fields){const wrap=text('label',label),input=document.createElement(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;if(type==='number')input.step='any';if(type==='textarea')input.rows=2;input.name=key;input.setAttribute('aria-label',label);if(type==='text'||type==='textarea')input.maxLength=10000;wrap.append(input);trackerFields.append(wrap);trackerInputs[key]=input;}trackerSave.textContent='Save record';trackerCancel.hidden=true;}
function clearTracker(){studio.clear();profilePicker.replaceChildren();profilePicker.hidden=true;onlyCheck.checked=false;researchHint.textContent="";inventoryModule.clear();researchModule.clear();dashboardModule.clear();trackerGeneration++;trackerWorkspace=null;trackerRows=[];trackerPending=[];trackerBusy=false;trackerSearch.value='';trackerArchiveToggle.checked=false;trackerCounts.replaceChildren();trackerFile.value='';trackerPreview.textContent='';trackerRowsEl.replaceChildren();trackerStatus.textContent='';trackerImport.disabled=true;trackerSave.disabled=true;trackerReload.disabled=false;trackerSelect.disabled=false;trackerFile.disabled=false;trackerExport.disabled=true;trackerResetForm();}
function renderTracker(){
  updateLongevityMetrics();trackerRowsEl.replaceChildren();trackerCounts.replaceChildren();
  for(const [id,schema] of Object.entries(trackerSchemas)){const count=trackerRows.filter(row=>row.body.kind==='personal-'+id&&!row.archived).length;const button=text('button',schema.title+' · '+count);button.type='button';button.onclick=()=>{if(trackerBusy)return;trackerSelect.value=id;trackerResetForm();showLongevityView(id);renderTracker();};trackerCounts.append(button);}
  const kind=trackerSelect.value,query=trackerSearch.value.trim().toLowerCase();
  const records=trackerRows.filter(row=>row.body?.kind==='personal-'+kind&&(!row.archived||trackerArchiveToggle.checked)&&Object.values(row.body.fields).some(value=>String(value??'').toLowerCase().includes(query)));
  for(const row of records){const card=text('article','');const fields=row.body.fields;const title=fields.name||fields.description||fields.type||fields.date||fields.day||'Personal record';card.append(text('h3',title));if(row.archived)card.append(text('p','Archived'));for(const [key,label] of trackerSchemas[kind].fields){if(fields[key]!==undefined&&fields[key]!==null)card.append(text('p',label+': '+String(fields[key])));}
    const editButton=text('button','Edit');editButton.type='button';editButton.disabled=row.archived;editButton.onclick=()=>{if(trackerBusy||row.archived)return;trackerEditing=row;for(const [key,input] of Object.entries(trackerInputs))input.value=fields[key]??'';trackerSave.textContent='Save changes';trackerCancel.hidden=false;};
    const archiveButton=text('button',row.archived?'Restore':'Archive');archiveButton.type='button';archiveButton.onclick=async()=>{if(!signedIn||!longevityAccess||trackerBusy||trackerWorkspace!==workspace)return;if(!confirm(row.archived?'Restore this record?':'Archive this record? You can restore it later.'))return;const w=workspace,g=trackerGeneration;trackerSetBusy(true);try{await api.saveAppDocument(w,'longevity',{document_id:row.document_id,revision:row.revision,body:row.body,archived:!row.archived});if(!trackerCurrent(g,w))return;trackerResetForm();await loadTracker();}catch{if(trackerCurrent(g,w))trackerStatus.textContent='Unable to update record. Refresh and retry.';}finally{if(trackerCurrent(g,w))trackerSetBusy(false);}};card.append(editButton,archiveButton);trackerRowsEl.append(card);}
  if(!records.length)trackerRowsEl.append(text('p','No matching records.'));
}
function trackerSetBusy(value){trackerBusy=value;trackerSave.disabled=value;trackerReload.disabled=value;trackerExport.disabled=value;trackerSelect.disabled=value;trackerFile.disabled=profilePicker.disabled=onlyCheck.disabled=value;trackerImport.disabled=value||!trackerPending.length;}
async function loadTracker(){if(!signedIn||!longevityAccess||!workspace||longevityPanel.hidden)return;const w=workspace,g=++trackerGeneration;const firstLoad=trackerWorkspace!==w;trackerWorkspace=w;if(firstLoad)trackerResetForm();trackerSetBusy(true);trackerStatus.textContent='Loading…';try{const results=await api.appDocuments(w,'longevity');if(!trackerCurrent(g,w))return;if(firstLoad)trackerResetForm();const starter=!results.some(r=>r.body?.kind==='longevity-analyses'||r.document_id==='legacy-analyses');
const visible=starter?[...results,catalogueRow()]:results;
researchHint.textContent=starter?'Starter catalogue · 201 topics. To keep historical statuses, import your personal backup before editing. Saving an analysis creates your private catalogue.':'';
inventoryModule.setRows(results);researchModule.setRows(visible);dashboardModule.setRows(visible);studio.setRows(results);trackerRows=results.filter(row=>typeof row.body?.kind==='string'&&row.body.kind.startsWith('personal-')&&row.body.fields&&typeof row.body.fields==='object');renderTracker();trackerStatus.textContent='Synced with Orbit.';}catch{if(trackerCurrent(g,w)){trackerStatus.textContent='Could not load records. Refresh to retry.';studio.error();inventoryModule.error();researchModule.error();}}finally{if(trackerCurrent(g,w))trackerSetBusy(false);}}
trackerResetForm();trackerSelect.onchange=()=>{trackerResetForm();showLongevityView(trackerSelect.value);renderTracker();};trackerCancel.onclick=trackerResetForm;trackerReload.onclick=()=>{if(!trackerBusy)loadTracker();};
trackerForm.onsubmit=async event=>{event.preventDefault();if(!signedIn||!longevityAccess||trackerBusy||trackerWorkspace!==workspace)return;const w=workspace,g=trackerGeneration,previous=trackerEditing;let body;try{body=cleanTrackerRecord(trackerSelect.value,Object.fromEntries(Object.entries(trackerInputs).map(([key,input])=>[key,input.value])));}catch(error){trackerStatus.textContent=error.message;return;}trackerSetBusy(true);try{await api.saveAppDocument(w,'longevity',{document_id:previous?.document_id||crypto.randomUUID(),revision:previous?.revision??0,body});if(!trackerCurrent(g,w))return;trackerResetForm();await loadTracker();}catch{if(trackerCurrent(g,w))trackerStatus.textContent='Save failed or record changed. Your draft is still here.';}finally{if(trackerCurrent(g,w))trackerSetBusy(false);}};
let previewVersion=0;
async function previewBackup(reset=false){
  const version=++previewVersion;
  trackerPending=[];trackerImport.disabled=true;trackerPreview.textContent='';
  if(reset){profilePicker.hidden=true;profilePicker.replaceChildren();}
  const file=trackerFile.files?.[0],w=workspace,g=trackerGeneration;
  const current=()=>trackerCurrent(g,w)&&version===previewVersion&&trackerFile.files?.[0]===file;
  if(!file)return;
  try{
    if(file.size>5000000)throw Error('Backup exceeds 5 MB.');
    const raw=JSON.parse(await file.text());
    if(!current())return;
    if(raw.profileData&&reset){
      profilePicker.hidden=false;profilePicker.add(new Option('Choose your profile',''));
      for(const [i,id] of Object.keys(raw.profileData).entries()){
        const p=Array.isArray(raw.profiles)?raw.profiles.find(x=>x.id===id):raw.profiles?.[id];
        profilePicker.add(new Option('Profile '+(i+1)+' · '+(p?.name||p?.label||id),id));
      }
    }
    const source=profileSource(raw,profilePicker.value);
    const research=researchDocuments(source),analysis=research.find(x=>x.body.kind==='longevity-analyses');
    trackerPending=onlyCheck.checked?(analysis?[analysis]:[]):[...parseTrackerBackup(source),...research];
    trackerPreview.textContent=(analysis?analysis.body.data.items.length+' analyses · ':'')+trackerPending.length+' records or documents. Existing documents are skipped, including any saved catalogue.';
    trackerImport.disabled=!trackerPending.length;
  }catch(error){if(current())trackerPreview.textContent=error.message;}
}
trackerFile.onchange=()=>previewBackup(true);
profilePicker.onchange=onlyCheck.onchange=()=>previewBackup();
trackerImport.onclick=async()=>{if(!signedIn||!longevityAccess||trackerBusy||trackerWorkspace!==workspace||!trackerPending.length)return;const w=workspace,g=trackerGeneration;trackerSetBusy(true);let added=0,skipped=0;try{const existing=await api.appDocuments(w,'longevity');if(!trackerCurrent(g,w))return;const known=new Set(existing.map(row=>row.document_id));for(const row of existing){if(row.body?.kind?.startsWith('personal-')&&row.body.fields)known.add(await trackerBackupId(cleanTrackerRecord(row.body.kind.slice(9),row.body.fields)));}for(const body of trackerPending.slice()){const id=body.document_id||await trackerBackupId(body);if(!trackerCurrent(g,w))return;if(known.has(id)){skipped++;continue;}await api.saveAppDocument(w,'longevity',{document_id:id,revision:0,body:body.body||body});known.add(id);added++;}if(trackerCurrent(g,w)){trackerPending=[];profilePicker.replaceChildren();profilePicker.hidden=true;trackerFile.value='';trackerPreview.textContent=added+' added, '+skipped+' already present.';await loadTracker();}}catch{if(trackerCurrent(g,w))trackerPreview.textContent=added+' added before an interruption. Refresh and retry; existing records are not replaced.';}finally{if(trackerCurrent(g,w))trackerSetBusy(false);}};
trackerExport.onclick=async()=>{if(!signedIn||!longevityAccess||trackerBusy||trackerWorkspace!==workspace)return;const w=workspace,g=trackerGeneration;trackerExport.disabled=true;try{const rows=await api.appDocuments(w,'longevity');if(!trackerCurrent(g,w))return;const output={};for(const [kind,schema] of Object.entries(trackerSchemas))output[schema.legacy]=rows.filter(row=>!row.archived&&row.body?.kind==='personal-'+kind).map(row=>row.body.fields);const plan=rows.find(r=>!r.archived&&r.body?.kind==='longevity-plan');const analyses=rows.find(r=>!r.archived&&r.body?.kind==='longevity-analyses');if(plan)output.planMarkdown=plan.body.markdown;if(analyses)output.analyses=analyses.body.data;const url=URL.createObjectURL(new Blob([JSON.stringify(output,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='orbit-personal-records.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);trackerPreview.textContent='Exported active personal records.';}catch{if(trackerCurrent(g,w))trackerPreview.textContent='Could not export a complete backup. Retry when connected.';}finally{if(trackerCurrent(g,w))trackerExport.disabled=trackerBusy;}};

const home=$('#orbit-home'), orbitLogin=$('#orbit-login'), orbitLogout=$('#orbit-logout');
const plans=$('#orbit-plans'), appInfo=$('#orbit-app-info');
const accountPanel=text('section','');accountPanel.id='orbit-account';accountPanel.hidden=true;
const accountHeading=text('h1','Your Orbit account'),accountIdentity=text('p',''),accountStatus=text('p',''),accountAccess=text('div',''),accountGrants=text('div',''),accountRefresh=text('button','Refresh account');accountRefresh.type='button';accountStatus.setAttribute('role','status');accountAccess.className='orbit-grid';accountGrants.className='orbit-grants';
const accountPlans=text('a','Explore plans');accountPlans.href='/plans';accountPlans.dataset.route='';accountPlans.className='orbit-button';
accountPanel.append(accountHeading,accountIdentity,accountStatus,accountRefresh,text('h2','Your applications'),accountAccess,text('h2','Your plans and access'),accountGrants,accountPlans);appInfo.after(accountPanel);
let accountGeneration=0,accountData=null,accountLoading=false;
const appAccess=id=>({timeline:timelineAccess,field:fieldAccess,longevity:longevityAccess})[id]===true;
function grantActive(grant){const now=Date.now();return !grant.revoked_at&&Date.parse(grant.starts_at)<=now&&(!grant.ends_at||Date.parse(grant.ends_at)>now);}
function clearAccount(){accountGeneration++;accountData=null;accountLoading=false;accountIdentity.textContent='';accountStatus.textContent='';accountAccess.replaceChildren();accountGrants.replaceChildren();accountRefresh.disabled=false;}
function renderAccount(){
  accountIdentity.textContent=accountData?.email||'Your signed-in Orbit account';accountAccess.replaceChildren();accountGrants.replaceChildren();
  for(const item of catalog){const card=text('article','');card.className='app-card';card.dataset.app=item.id;card.append(text('h2',item.name),text('p',appAccess(item.id)?'Access active':'Not included in your active plans'));const link=text('a',appAccess(item.id)?'Open app':'View plan');link.className='orbit-button';link.href=appAccess(item.id)?'/'+item.id:'/plans?app='+item.id;link.dataset.route='';card.append(link);accountAccess.append(card);}
  if(accountData){for(const grant of accountData.grants){const card=text('article','');const title=remoteCatalog?.plans.find(p=>p.id===grant.plan_id)?.name||grant.plan_id;const source=({legacy:'Existing access',complimentary:'Complimentary access',trial:'Trial',subscription:'Subscription'})[grant.source]||'Access';card.append(text('h3',title),text('p',(grantActive(grant)?'Active · ':'Inactive · ')+source),text('p',grant.ends_at?'Ends '+new Date(grant.ends_at).toLocaleDateString():'No end date recorded'));accountGrants.append(card);}if(!accountData.grants.length)accountGrants.append(text('p','No plans granted yet.'));}else accountGrants.append(text('p','Plan information is not loaded.'));
}
async function loadAccount(){if(!signedIn||accountLoading)return;const generation=++accountGeneration;accountLoading=true;accountRefresh.disabled=true;accountStatus.textContent='Loading account…';try{const [person,grants,...access]=await Promise.all([api.account(),api.accessGrants(),...['timeline','field','longevity'].map(id=>api.hasAppAccess(id))]);if(generation!==accountGeneration||!signedIn)return;accountData={email:person.email,grants};const previouslyTimeline=timelineAccess;[timelineAccess,fieldAccess,longevityAccess]=access;if(!timelineAccess){rows=[];active=null;++loadVersion;if(dialog.open)dialog.close();$('#records').replaceChildren();roadmap?.removeAttribute('src');}else if(!previouslyTimeline){await load();if(generation!==accountGeneration||!signedIn)return;}if(!fieldAccess)closeField();if(!longevityAccess)clearJournal();renderAccount();accountStatus.textContent='Access verified. Billing and checkout are not enabled.';}catch{if(generation===accountGeneration&&signedIn)accountStatus.textContent='Account details unavailable. Please refresh.';}finally{if(generation===accountGeneration){accountLoading=false;accountRefresh.disabled=false;}}}
accountRefresh.onclick=loadAccount;
// Integration requests are drafts only. They never authorize third-party access.
const integrationsPanel=text('section','');integrationsPanel.id='orbit-integrations';integrationsPanel.className='orbit-context';integrationsPanel.hidden=true;
const integrationsGrid=text('div','');integrationsGrid.className='orbit-grid';
const integrationsStatus=text('p','GitHub connection status is shown on its card.');integrationsStatus.setAttribute('role','status');
integrationsPanel.append(text('h1','Orbit Integrations'),text('p','Choose the information you want to connect. Each service requires its own authorization; changes here do not grant access.'),integrationsStatus,integrationsGrid);
accountPanel.after(integrationsPanel);
const integrationProviders=[
  {id:'slack',name:'Slack',icon:'S',description:'Project discussions and decisions.',permissions:['Selected channels: read messages','Selected channels: read thread replies']},
  {id:'github',name:'GitHub',icon:'GH',description:'Repository activity, issues and pull requests.',permissions:['Selected repositories: read metadata','Selected repositories: read issues and pull requests']},
  {id:'email',name:'Email',icon:'@',description:'Find relevant correspondence and follow-ups.',permissions:['Selected folders or labels: read messages']},
  {id:'calendar',name:'Calendar',icon:'◷',description:'Upcoming commitments and project deadlines.',permissions:['Selected calendars: read events','Selected calendars: read availability']}
];
const integrationSelections=new Map();
let githubReturn=null;
if(location.pathname==='/integrations'&&location.hash.startsWith('#github=1&')){
  const p=new URLSearchParams(location.hash.slice(1));
  githubReturn={action:'finish',code:p.get('code'),state:p.get('state')};
  history.replaceState(null,'',location.pathname);
}
let githubPending;
function githubReader(card) {
  const form = document.createElement('form');
  const repository = document.createElement('input');
  repository.placeholder = 'owner/repository';
  repository.required = true;
  repository.autocapitalize = 'none';
  const repoLabel = text('label', 'Repository');
  repoLabel.append(repository);
  const token = document.createElement('input');
  token.type = 'password';
  token.autocomplete = 'off';
  const tokenLabel = text('label', 'Fine-grained token (private repositories only)');
  tokenLabel.append(token);
  const submit = text('button', 'Read open issues and pull requests');
  submit.type = 'submit';
  const status = text('p', '');
  status.setAttribute('role','status');
  const list = text('ul','');
  let connected=false;
  if(location.origin==='https://orbit-foundation.timeline-7xu.pages.dev'){
    const button=text('button','Connect GitHub');
    button.type='button';button.disabled=true;
    const label=text('p','Checking GitHub connection…');
    const install=text('a','Select repositories on GitHub ↗');
    install.href='https://github.com/apps/orbit-workspace-rgv/installations/new';
    install.target='_blank';install.rel='noopener noreferrer';
    card.append(label,button,install);
    async function run(body){
      button.disabled=true;
      try{
        const res=await api.github(body);
        if(res.status===503){label.textContent='GitHub sign-in is awaiting server configuration.';button.hidden=true;install.hidden=true;return}
        if(!res.ok){
          const reason=({401:'Session or authorization expired. Sign in again.',403:'Request origin rejected.',404:'Connection service unavailable on this domain.',502:'The connection service could not complete the request.'})[res.status]||'Service unavailable.';
          label.textContent='GitHub · '+body.action+' ('+res.status+') '+reason;
          return;
        }
        if(!res.headers.get('content-type')?.includes('application/json')){label.textContent='GitHub service returned a page instead of data.';return}
        const result=await res.json();
        if(!signedIn||!card.isConnected)return;
        if(result.url){location.assign(result.url);return}
        connected=!!result.login;
        tokenLabel.hidden=connected;
        token.value='';
        label.textContent=connected?'Connected as @'+result.login+' for up to one hour.':'Use your own GitHub account for read-only access.';
        button.textContent=connected?'Disconnect this session':'Connect GitHub';
        list.replaceChildren();status.textContent='';
      }catch{label.textContent=typeof api.github==='function'?'GitHub request could not finish. Check your connection and sign in again.':'Reload Orbit to update the connection client.'}
      finally{button.disabled=false}
    }
    button.onclick=()=>run({action:connected?'disconnect':'start'});
    if(githubReturn){
      const body=githubReturn;githubReturn=null;
      githubPending=run(body).finally(()=>{githubPending=null});
    }else if(githubPending)githubPending.then(()=>{if(card.isConnected)run({action:'status'})});
    else run({action:'status'});
  }
  form.append(repoLabel,tokenLabel,submit);
  card.append(text('p','If using a token instead, grant read access to Issues and Pull requests for the selected repository. The token is used for this request only.'), form,status,list);
  form.onsubmit = async event => {
    event.preventDefault();
    if (!signedIn || submit.disabled) return;
    list.replaceChildren();
    const repo = repository.value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || repo.split('/').some(part => part === '.' || part === '..')) {
      status.textContent = 'Enter a repository as owner/name.';
      return;
    }
    const headers = {Accept:'application/vnd.github+json'};
    if (token.value) {
      if (!token.value.trim().startsWith('github_pat_')) {
        status.textContent = 'Use a fine-grained GitHub token.';
        return;
      }
      headers.Authorization = 'Bearer ' + token.value.trim();
    }
    token.value = '';
    submit.disabled = true;
    status.textContent = 'Reading GitHub…';
    try {
      const response = connected ? await api.github({action:'issues',repo}) : await fetch('https://api.github.com/repos/' + repo + '/issues?state=open&per_page=50&sort=updated', {headers,redirect:'error',cache:'no-store',credentials:'omit'});
      if (!response.ok) throw Error(response.status === 404 ? 'Check the repository name and access.' : 'GitHub returned ' + response.status + '. Check permissions or try again later.');
      const rows = await response.json();
      if (!card.isConnected || !signedIn) return;
      for (const row of rows) {
        const link = text('a',(row.pull_request ? 'PR' : 'Issue') + ' #' + row.number + ' · ' + row.title);
        link.href = 'https://github.com/' + repo + (row.pull_request ? '/pull/' : '/issues/') + Number(row.number);
        const item = text('li',''); item.append(link); list.append(item);
      }
      status.textContent = rows.length ? 'Showing ' + rows.length + ' recently updated open items.' : 'No open issues or pull requests.';
    } catch (error) {status.textContent = error.message;}
    finally {delete headers.Authorization; submit.disabled = false;}
  };
}
function renderIntegrations(){
  integrationsGrid.replaceChildren();
  if(!signedIn)return;
  for(const provider of integrationProviders){
    const card=text('article','');card.className='app-card';card.dataset.app=provider.id;
    const heading=text('div','');heading.className='app-card-header';
    const icon=text('span',provider.icon);icon.className='app-icon';icon.setAttribute('aria-hidden','true');
    heading.append(icon,text('h2',provider.name));
    if(provider.id==='github'){card.append(heading);githubReader(card);integrationsGrid.append(card);continue;}
    const badge=text('p','Not connected');badge.className='orbit-muted';
    card.append(heading,badge,text('p',provider.description),text('h3','Proposed read permissions'));
    for(const permission of provider.permissions){
      const label=document.createElement('label');label.style.display='flex';label.style.alignItems='center';label.style.gap='.65rem';
      const box=document.createElement('input');box.type='checkbox';box.checked=integrationSelections.get(provider.id)?.has(permission)||false;const span=text('span',permission);
      box.onchange=()=>{const selected=integrationSelections.get(provider.id)||new Set();if(box.checked)selected.add(permission);else selected.delete(permission);integrationSelections.set(provider.id,selected);updateIntegrationStatus();};
      label.append(box,span);card.append(label);
    }
    card.append(text('p','Authorization pending · no write permissions'));
    integrationsGrid.append(card);
  }
  if(location.origin==='https://orbit-foundation.timeline-7xu.pages.dev'){
    const card=text('article','');
    card.className='app-card';
    const feedback=text('p','');
    feedback.setAttribute('role','status');
    const authorization=new URLSearchParams(location.search);
    const platforms={
      'orbit-claude-preview':{name:'Claude',callbacks:['https://claude.ai/api/mcp/auth_callback','https://claude.com/api/mcp/auth_callback']},
      'https://chatgpt.com/oauth/client.json':{name:'ChatGPT',callbacks:['https://chatgpt.com/connector_platform_oauth_redirect']},
      'https://grok.com/oauth/mcp-client.json':{name:'Grok',callbacks:['https://grok.com/connectors-oauth-exchange-code/','https://console.x.ai/connectors-oauth-exchange-code/']}
    };
    const platform=platforms[authorization.get('client_id')];
    if(authorization.has('assistant')&&platform){
      const selector=$('#workspace').cloneNode(true);
      selector.removeAttribute('id');
      selector.setAttribute('aria-label','TimeLine workspace');
      selector.value=workspace||'';
      const write=document.createElement('input');
      write.type='checkbox';
      const label=text('label','Allow '+platform.name+' to add tasks');
      label.prepend(write);
      const updateStatus=document.createElement('input');
      updateStatus.type='checkbox';
      const statusLabel=text('label','Allow '+platform.name+' to update task status');
      statusLabel.prepend(updateStatus);
      const updateGoalStatus=document.createElement('input');
      updateGoalStatus.type='checkbox';
      const goalStatusLabel=text('label','Allow '+platform.name+' to update goal and milestone status');
      goalStatusLabel.prepend(updateGoalStatus);
      const editTimeline=document.createElement('input');
      editTimeline.type='checkbox';
      const editLabel=text('label','Allow '+platform.name+' to edit and move TimeLine work');
      editLabel.prepend(editTimeline);
      const createGoals=document.createElement('input');
      createGoals.type='checkbox';
      const createLabel=text('label','Allow '+platform.name+' to create TimeLine goals');
      createLabel.prepend(createGoals);
      const manageDomains=document.createElement('input');
      manageDomains.type='checkbox';
      const domainsLabel=text('label','Allow '+platform.name+' to manage workspace domains and participants');
      domainsLabel.prepend(manageDomains);
      const approve=text('button','Connect '+platform.name);
      const deny=text('button','Deny');
      approve.disabled=!selector.options.length;
      const decide=async denied=>{
        approve.disabled=true;
        deny.disabled=true;
        try{
          const next=await api.assistantConsent({authorization:authorization.toString(),workspace:selector.value,write:write.checked,updateStatus:updateStatus.checked,updateGoalStatus:updateGoalStatus.checked,createGoals:createGoals.checked,editTimeline:editTimeline.checked,manageDomains:manageDomains.checked,deny:denied});
          const target=new URL(next.url);
          if(!platform.callbacks.includes(target.origin+target.pathname))throw Error('Unexpected callback');
          location.assign(target.href);
        }catch(error){feedback.textContent=error.message;approve.disabled=!selector.options.length;deny.disabled=false;}
      };
      approve.onclick=()=>decide(false);
      deny.onclick=()=>decide(true);
      card.append(text('h2','Connect '+platform.name+' to TimeLine'),text('p',platform.name+' can read goals, milestones and tasks in the workspace you select. Write permissions are optional and can be enabled separately. Manage or revoke the connection here.'),selector,label,statusLabel,goalStatusLabel,editLabel,createLabel,domainsLabel,approve,deny,feedback);
    }else{
      const list=text('ul','');
      card.append(text('h2','Assistant connections'),feedback,list);
      feedback.textContent='Checking connections…';
      api.assistantConnections().then(connections=>{
        if(!card.isConnected)return;
        feedback.textContent=connections.length?'':'No assistant connections.';
        for(const connection of connections){
          const item=text('li',(platforms[connection.client_id]?.name||'Assistant')+' · '+(['Read',...(connection.can_add_task?['add tasks']:[]),...(connection.can_update_task_status?['update task status']:[]),...(connection.can_update_goal_status?['update goal and milestone status']:[]),...(connection.can_edit_timeline?['edit TimeLine work']:[]),...(connection.can_create_goals?['create goals']:[]),...(connection.can_manage_domains?['manage domains and participants']:[])].join(' · ')));
          const revoke=text('button','Disconnect');
          revoke.onclick=async()=>{
            revoke.disabled=true;
            try{
              await api.revokeAssistant(connection.id);
              item.remove();
              feedback.textContent='Connection revoked.';
            }catch{feedback.textContent='Could not revoke the connection.';revoke.disabled=false;}
          };
          item.append(revoke);
          list.append(item);
        }
      }).catch(()=>{if(card.isConnected)feedback.textContent='Assistant connections are unavailable.';});
    }
    integrationsGrid.prepend(card);
  }
  updateIntegrationStatus();
}
function updateIntegrationStatus(){const count=[...integrationSelections.values()].reduce((sum,set)=>sum+set.size,0);integrationsStatus.textContent=count?count+' proposed permissions selected · draft only; no external access granted.':'GitHub supports on-demand reads. Select proposed permissions for other services.';}
function clearIntegrationDraft(){integrationSelections.clear();integrationsGrid.replaceChildren();integrationsStatus.textContent='GitHub connection status is shown on its card.';}
const navMenu=document.createElement('details');navMenu.className='orbit-switcher';const navSummary=text('summary','Apps');navMenu.append(navSummary);const navItems=text('div','');navItems.className='orbit-switcher-items';navMenu.append(navItems);
for(const [label,path] of [['TimeLine','/timeline'],['Longevity','/longevity'],['Field','/field'],['Context','/context'],['Integrations','/integrations'],['My account','/account']]){const link=text('a',label);link.href=path;link.dataset.route='';link.onclick=()=>{navMenu.open=false;};navItems.append(link);}
$('.nav-links').append(navMenu);

const contextPanel=text('section','');contextPanel.id='orbit-context';contextPanel.hidden=true;contextPanel.className='orbit-context';const contextTitle=text('h1','Orbit Context');const contextIntro=text('p','A private view of your existing TimeLine projects, decisions and references.');const contextStatus=text('p','');contextStatus.setAttribute('role','status');const contextSearch=document.createElement('input');contextSearch.type='search';contextSearch.placeholder='Search project context';contextSearch.setAttribute('aria-label','Search project context');const contextResults=text('div','');contextResults.className='orbit-grid';contextPanel.append(contextTitle,contextIntro,contextSearch,contextStatus,contextResults);accountPanel.after(contextPanel);
const contextKind=document.createElement('select');contextKind.setAttribute('aria-label','Context type');
for(const [id,label] of [['all','All context'],['goals','Goals'],['task','Tasks'],['milestone','Milestones'],['ideas','Ideas'],['resources','Resources'],['decisions','Decisions'],['reviews','Reviews']]){const option=text('option',label);option.value=id;contextKind.append(option);}
const contextRefresh=text('button','Refresh context');contextRefresh.type='button';
contextSearch.after(contextKind,contextRefresh);
const projection=text('details','');
projection.append(text('summary','TimeLine references'),contextIntro,contextSearch,contextKind,contextRefresh,contextStatus,contextResults);
contextPanel.append(projection);
let knowledgeRoot;
let contextRemote=null,contextVersion=0;
function renderContext(){
  contextResults.replaceChildren();
  if(!signedIn||!timelineAccess){contextStatus.textContent='TimeLine access is required.';return;}
  const query=contextSearch.value.trim().toLowerCase(),kind=contextKind.value;
  const items=contextRemote?.workspace===workspace?contextRemote.items:projectContext(rows);
  const visible=items.filter(item=>(kind==='all'||item.kind===kind)&&[item.title,item.summary,item.kind].some(value=>String(value??'').toLowerCase().includes(query)));
  const taskCount=visible.filter(item=>item.kind==='task').length;
  const milestoneCount=visible.filter(item=>item.kind==='milestone').length;
  contextStatus.textContent=visible.length+' context items · '+taskCount+' tasks · '+milestoneCount+' milestones';
  for(const item of visible){const card=text('article','');card.className='app-card';card.dataset.app='timeline';card.append(text('p',item.kind),text('h2',item.title),text('p',item.summary));const link=text('a','Open TimeLine');link.href=item.href;link.dataset.route='';card.append(link);contextResults.append(card);}
}
contextKind.onchange=renderContext;
contextRefresh.onclick=async()=>{
  if(!signedIn||!timelineAccess||!workspace)return;
  const current=workspace,version=++contextVersion;contextRefresh.disabled=true;contextStatus.textContent='Refreshing context…';
  try{const items=await api.context(current);if(version!==contextVersion||!signedIn||current!==workspace)return;contextRemote={workspace:current,items};renderContext();}
  catch{if(version===contextVersion&&signedIn&&current===workspace){contextStatus.textContent='Unable to refresh context. Try again.';}}
  finally{if(version===contextVersion)contextRefresh.disabled=false;}
};
contextSearch.oninput=renderContext;


const catalog=[{id:'timeline',name:'TimeLine',description:'Plan projects, milestones and goals.'},{id:'longevity',name:'Longevity Research',description:'Research, journal and track your progress.'},{id:'field',name:'Field',description:'Organize ideas on an infinite canvas.'}];
let planView=0;
async function renderPlans(){
  const view=++planView;
  const query=new URLSearchParams(location.search);
  const grid=$('#plan-list'),notice=$('#plan-notice'),tools=$('#plan-tools');
  const returned=query.get('payment')==='returned';
  tools.replaceChildren();
  notice.textContent=returned?'Back from checkout. Check your account for confirmed access.':
    query.get('payment')==='cancelled'?'Checkout cancelled. You can resume your selection below.':'';
  function link(label,path){
    const a=text('a',label);a.href=path;a.dataset.route='';a.className='orbit-button';return a;
  }
  if(signedIn)tools.append(link('My account','/account'));
  function action(label,fn){
    const b=text('button',label);b.type='button';b.className='orbit-button';b.onclick=async()=>{
      if(!signedIn){signingIn=true;renderRoute();return;}
      b.disabled=true;
      try{
        const result=await fn();
        if(view!==planView||plans.hidden||!signedIn)return;
        if(!/^https:\/\/(checkout|billing)\.stripe\.com\//.test(result.url))throw Error();
        location.assign(result.url);
      }catch(err){
        b.disabled=false;
        notice.textContent=err.message==='conflict'?'Check your existing access or resume your previous checkout. A different plan may take 35 minutes to become available.':'Unable to open billing. Please check your account before retrying.';
        notice.scrollIntoView({block:'nearest'});
      }
    };return b;
  }
  const bundle={id:'all-apps',name:'All apps',description:'Plan projects, track your progress and map ideas together.'};
  const items=[bundle,...catalog];
  const features={
    'all-apps':['Every feature in all three apps','One subscription and renewal','Save €6 over 12 months'],
    timeline:['Goals, milestones and subtasks','Dates and participant assignments','Notes, decisions and linked resources'],
    longevity:['Private cloud journal','Personal progress tracking','Journal backup and import'],
    field:['Infinite canvas','Arrange ideas visually','Save your canvas to Orbit']
  };
  const terms=$('#plan-terms');
  terms.textContent='';
  function draw(data,individual=false){
    grid.replaceChildren();
    for(const item of items){
      const id=item.id,all=id==='all-apps';
      const card=text('article','');card.className='app-card';card.dataset.app=id;
      if(query.get('app')===id)card.classList.add('chosen');
      const heading=text('div','');heading.className='app-card-header';
      const icon=text('span',({timeline:'↗',longevity:'♡',field:'✳','all-apps':'◎'})[id]);
      icon.className='app-icon';icon.setAttribute('aria-hidden','true');
      heading.append(icon,text('h2',item.name));
      const amount=text('div','');amount.className='plan-price';
      if(all)amount.append(text('s','€14.50'));
      amount.append(text('strong',all?'€14':id==='field'?'€0.50':'€7'),text('span','/ month'));
      const label=text('small',all?'Bundle · Save €0.50/month':'Individual app');
      const list=text('ul','');
      for(const line of features[id])list.append(text('li',line));
      const covered=signedIn&&(all?catalog.every(a=>appAccess(a.id)):appAccess(id));
      const price=data?.plans?.[id];
      let control;
      if(covered)control=link(all?'View my apps':'Open '+item.name,all?'/account':'/'+id);
      else if(all&&individual)control=action('Manage subscriptions',()=>api.billing('portal'));
      else if(price&&price.amount===(all?1400:id==='field'?50:700)&&price.interval==='month'){
        control=action(!signedIn?'Sign in to subscribe':data.live?all?'Get all apps':'Subscribe':'Test checkout',()=>api.billing('checkout',{plan:id,price:price.price}));
      }else control=text('span',!data?'Checking availability…':data.error?'Checkout unavailable':'Coming soon');
      control.classList.add('plan-action');
      card.append(label,heading,amount,text('p',item.description),control,list);
      if(covered)card.append(text('small','✓ You have access'));
      grid.append(card);
    }
  }
  draw(null);
  try{
    const r=await fetch('/billing/prices',{cache:'no-store'});
    if(!r.ok)throw Error();
    const data=await r.json();
    if(view!==planView||plans.hidden)return;
    const configured=Object.keys(data.plans).length>0;
    terms.textContent=!configured?'Monthly prices in euros. New subscriptions open soon.':
      data.live?'Subscriptions renew monthly until cancelled. Review the total in Stripe Checkout.':'Sandbox · No real charges or paid access.';
    draw(data);
    if(signedIn&&configured){
      const state=await api.billing('status');
      if(view!==planView||plans.hidden)return;
      if(state.customer){
        tools.append(action('Manage billing',()=>api.billing('portal')));
        draw(data,state.individual);
      }
    }
  }catch{if(view===planView)draw({error:true});}
}
let signedIn=false, signingIn=false;
function navigate(path){
  history.pushState(null,'',path);
  signingIn=false;registering=false;
  renderRoute();
}
function renderHome(){
  $('#orbit-heading').textContent=signedIn?'Your workspace':'Your apps';
  $('#orbit-intro').textContent=signedIn?'Continue where you left off.':'Explore the apps in Orbit.';
  const summary=$('#timeline-summary');summary.replaceChildren();
  const fieldCard=document.querySelector('[data-app="field"]');
  const fieldAvailable=remoteCatalog?.apps.some(app=>app.id==='field'&&app.available);
  fieldCard.querySelector('.app-state').textContent=fieldAccess?'Cloud workspace · private':fieldAvailable?'Available with Field access':'Integration planned';
  const fieldLink=fieldCard.querySelector('.orbit-button');
  fieldLink.firstChild.textContent=fieldAccess?'Open Field ':'Explore Field ';
  const longevityCard=document.querySelector('[data-app="longevity"]');
  const longevityAvailable=remoteCatalog?.apps.some(app=>app.id==='longevity'&&app.available);
  longevityCard.querySelector('.app-state').textContent=longevityAccess?'Guided measurements, research and device coverage':longevityAvailable?'Journal and personal records available':'Integration planned';
  longevityCard.querySelector('.orbit-button').firstChild.textContent=longevityAccess?'Open Longevity ':'Explore Longevity ';
  const timelineLink=document.querySelector('[data-app="timeline"] .orbit-button');timelineLink.firstChild.textContent=timelineAccess?'Open TimeLine ':'Explore TimeLine ';
  if(!signedIn||!timelineAccess)return;
  const goals=rows.filter(r=>r.collection==='goals'&&!r.archived);
  const dependencyItems=dependencyIndex(goals.map(r=>r.body));
  const schedule=dependencySchedule(goals.map(r=>r.body),todayLocal());
  for(const [id,result] of schedule){
    const entry=dependencyItems.get(id);
    if(!result.recentlyUnblocked||entry.item.status==='completed')continue;
    const link=text('a','');link.append(text('span','Unblocked · '+entry.item.title));
    link.href='/timeline?goal='+encodeURIComponent(entry.goal.id);link.dataset.route='';summary.append(link);
  }
  const count=text('p','');count.className='goal-count';count.append(text('strong',String(goals.length)),text('span','goals in your workspace'));summary.append(count);
  const upcoming=goals.filter(r=>r.body.targetDate&&r.body.status!=='completed').sort((a,b)=>a.body.targetDate.localeCompare(b.body.targetDate)).slice(0,3);
  for(const row of upcoming){
    const link=text('a','');link.append(text('span',row.body.title||row.document_id),text('time',row.body.targetDate));link.lastElementChild.dateTime=row.body.targetDate;
    link.href='/timeline?goal='+encodeURIComponent(row.document_id);link.dataset.route='';summary.append(link);
  }
}
function renderRoute(){
  const route=location.pathname.replace(/\/$/,'');
  const timeline=route==='/timeline';
  const showField=route==='/field'&&signedIn&&fieldAccess&&!recoveryToken;
  const showLongevity=route==='/longevity'&&signedIn&&longevityAccess&&!recoveryToken;
  const selectedApp=catalog.find(item=>route==='/'+item.id);
  const planRoute=route==='/plans';
  const accountRoute=route==='/account';
  const contextRoute=route==='/context';const integrationsRoute=route==='/integrations';
  for(const link of document.querySelectorAll('.nav-links a')){
    if(link.getAttribute('href')===(route||'/'))link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }
  const recovering=Boolean(recoveryToken);
  const showLogin=!signedIn&&!recovering&&(Boolean(selectedApp)||accountRoute||contextRoute||integrationsRoute||signingIn||registering);
  home.hidden=recovering||showLogin||Boolean(selectedApp)||planRoute||accountRoute||contextRoute||integrationsRoute;
  integrationsPanel.hidden=!(integrationsRoute&&signedIn&&!recovering);if(!integrationsPanel.hidden)renderIntegrations();
  contextPanel.hidden=!(contextRoute&&signedIn&&!recovering);if(!contextPanel.hidden){
    renderContext();
    if(!knowledgeRoot){knowledgeRoot=text('div','');knowledgeRoot.className='kb';contextTitle.after(knowledgeRoot);mountKnowledge(knowledgeRoot)}
  }else{knowledgeRoot?.remove();knowledgeRoot=null}
  accountPanel.hidden=!(accountRoute&&signedIn&&!recovering);if(!accountPanel.hidden){renderAccount();if(!accountData&&!accountLoading)loadAccount();}
  plans.hidden=recovering||showLogin||!planRoute;
  appInfo.hidden=recovering||showLogin||!selectedApp||(timeline&&timelineAccess)||showField||showLongevity;
  if(!plans.hidden)renderPlans();
  if(!appInfo.hidden){$('#app-info-title').textContent=selectedApp.name;$('#app-info-description').textContent=selectedApp.description;$('#app-info-plan').href='/plans?app='+selectedApp.id;appInfo.querySelector('.orbit-muted').textContent=timeline?'This application requires TimeLine access.':route==='/field'&&remoteCatalog?.apps.some(app=>app.id==='field'&&app.available)?'This application requires Field access.':route==='/longevity'&&remoteCatalog?.apps.some(app=>app.id==='longevity'&&app.available)?'This application requires Longevity access.':'This app is not yet integrated with Orbit.';}
  register.hidden=!(accountsEnabled&&showLogin&&registering);
  login.hidden=!showLogin||!register.hidden;
  forgot.hidden=login.hidden;registerLink.hidden=!accountsEnabled||login.hidden;
  app.hidden=!(signedIn&&timeline&&timelineAccess&&!recovering);
  longevityPanel.hidden=!showLongevity;
  $('#status').hidden=showLongevity;
  if(showLongevity&&journalWorkspace!==workspace)loadJournal();
  if(showLongevity&&trackerWorkspace!==workspace)loadTracker();
  fieldWorkspace.hidden=!showField;
  if(showField&&!fieldFrame.getAttribute('src'))fieldFrame.src='/field-app/index.html';
  orbitLogin.hidden=signedIn||recovering;
  orbitLogout.hidden=!signedIn;
  document.body.classList.toggle('signed-in',!app.hidden);
  if(!app.hidden){
    showRoadmap();
    const goal=new URLSearchParams(location.search).get('goal');
    const row=rows.find(r=>r.collection==='goals'&&r.document_id===goal&&!r.archived);
    if(row&&!dialog.open)open(row);
  }
  if(!home.hidden)renderHome();
}
document.addEventListener('click',event=>{
  const link=event.target.closest('a[data-route]');
  if(!link||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();navigate(link.getAttribute('href'));
});
window.addEventListener('popstate',()=>{signingIn=false;registering=false;renderRoute();});
orbitLogin.onclick=()=>{signingIn=true;registering=false;renderRoute();};
registerLink.onclick=()=>{registering=true;renderRoute();};
$('#register-back').onclick=()=>{registering=false;signingIn=true;renderRoute();};
for(const toggle of document.querySelectorAll('[data-password-toggle]')){
  const input=document.getElementById(toggle.dataset.passwordToggle);
  const label=toggle.getAttribute('aria-label');
  const setVisible=visible=>{
    input.type=visible?'text':'password';
    toggle.textContent=visible?'Hide':'Show';
    toggle.setAttribute('aria-pressed',String(visible));
    toggle.setAttribute('aria-label',visible?label.replace('Show','Hide'):label);
  };
  toggle.onclick=()=>setVisible(input.type==='password');
  input.form.addEventListener('reset',()=>setVisible(false));
  input.form.addEventListener('submit',()=>setVisible(false),{capture:true});
}
function finishCredentialForm(form){
  form.hidden=true;
  // Give password managers the successful form transition before clearing it.
  requestAnimationFrame(()=>requestAnimationFrame(()=>form.reset()));
}
if(!api) forgot.hidden=true;
const callback=new URLSearchParams(location.hash.slice(1));
let recoveryToken=callback.get('type')==='recovery'?callback.get('access_token'):null;
if(callback.has('access_token')||callback.has('error')) history.replaceState(null,'',location.pathname+location.search);
if(recoveryToken&&api){login.hidden=true;forgot.hidden=true;recovery.hidden=false;status('Choose a new Orbit password.');}
else if(callback.has('error')) status('Recovery link expired or invalid. Enter your email to request a fresh link.');
else if(callback.get('type')==='signup'){signingIn=true;status('Email verified. Sign in to your Orbit account.');}
register.onsubmit=async event=>{
  event.preventDefault();if(!accountsEnabled)return;
  const {email,password,confirm}=register.elements;
  if(password.value!==confirm.value){status('Passwords must match.');return;}
  const button=register.querySelector('button[type=submit]');button.disabled=true;
  try{await api.signUp(email.value,password.value,location.origin+location.pathname+location.search);finishCredentialForm(register);registering=false;signingIn=true;renderRoute();status('Check your email for an account confirmation link.');}
  catch(error){status(error.message);}
  finally{button.disabled=false;}
};
forgot.onclick=async()=>{
  if(!login.elements.email.reportValidity())return;
  forgot.disabled=true;
  try{await api.recoverPassword(login.elements.email.value,accountsEnabled?location.origin+location.pathname+location.search:undefined);status('If the account exists, a recovery email has been sent.');}
  catch(e){status('Unable to request recovery. Please try again later.');}
  finally{forgot.disabled=false;}
};
recovery.onsubmit=async e=>{
  e.preventDefault();
  const password=recovery.elements.password.value;
  if(password!==recovery.elements.confirm.value){status('Passwords must match.');return;}
  const button=recovery.querySelector('button[type=submit]')||recovery.querySelector('button');button.disabled=true;
  try{await api.resetPassword(recoveryToken,password);recoveryToken=null;finishCredentialForm(recovery);signingIn=true;renderRoute();status('Password updated. Sign in with your new password.');}
  catch(e){status(e.message);}
  finally{button.disabled=false;}
};
async function load({background=false}={}){
  const currentWorkspace=workspace;
  if(!currentWorkspace)return;
  const version=background?loadVersion:++loadVersion;
  const next=await api.documents(currentWorkspace);
  if(version!==loadVersion||currentWorkspace!==workspace)return;
  if(!background)++loadVersion;
  if(background&&next.length===rows.length&&next.every((row,index)=>{
    const previous=rows[index];
    return row.collection===previous.collection&&row.document_id===previous.document_id&&
      row.revision===previous.revision&&row.archived===previous.archived;
  })){if(roadmapPlanningDate!==todayLocal()){sendRoadmap(true);renderHome();}return;}
  contextVersion++;contextRemote=null;contextRefresh.disabled=false;
  rows=next;if(dialog.open)renderTaskAssignees();render();sendRoadmap(background);renderHome();
  if(!contextPanel.hidden)renderContext();
  status(`${rows.length} records loaded from Supabase`);
}

let syncingTimeline=false;
async function syncTimeline(){
  if(dialog.open||roadmap?.contentDocument?.querySelector('#inline-editor[data-dirty]')||syncingTimeline||!signedIn||!timelineAccess||!workspace||document.hidden||
    (app.hidden&&home.hidden&&contextPanel.hidden))return;
  syncingTimeline=true;
  try{await load({background:true});}
  catch{} // Retry on the next visible refresh.
  finally{syncingTimeline=false;}
}
window.setInterval(syncTimeline,15000);
window.addEventListener('focus',syncTimeline);
window.addEventListener('online',syncTimeline);
document.addEventListener('visibilitychange',syncTimeline);
const participantForm=document.createElement('form');
const participantName=document.createElement('input');
participantName.required=true;
participantName.maxLength=120;
const participantLabel=text('label','Participant name');
participantLabel.append(participantName);
const participantKind=document.createElement('select');
participantKind.setAttribute('aria-label','Participant type');
for(const [value,name] of [['person','Person'],['assistant','Assistant']]){
  const option=text('option',name);
  option.value=value;
  participantKind.append(option);
}
const participantSubmit=text('button','Add participant');
const participantFeedback=text('p','');
participantFeedback.setAttribute('role','status');
const participantPanel=document.createElement('details');
participantForm.append(participantLabel,participantKind,participantSubmit,participantFeedback);
participantPanel.append(text('summary','Register a participant'),participantForm);
$('#records').before(participantPanel);
participantForm.onsubmit=async event=>{
  event.preventDefault();
  const currentWorkspace=workspace;
  const config=rows.find(row=>row.collection==='config'&&!row.archived);
  const name=participantName.value.trim();
  if(!currentWorkspace||!config||!name||participantSubmit.disabled)return;
  const users=config.body.users??[];
  if(users.some(person=>person.name.trim().toLowerCase()===name.toLowerCase())){
    participantFeedback.textContent='This participant is already registered.';
    return;
  }
  const participant={id:crypto.randomUUID(),name,kind:participantKind.value,emoji:'',color:'#64748b'};
  participantSubmit.disabled=true;
  try{
    await api.save(currentWorkspace,{...config,body:{...config.body,users:[...users,participant]}});
    if(currentWorkspace!==workspace)return;
    participantForm.reset();
    participantFeedback.textContent='Participant registered.';
    await load({background:true});
  }catch(error){if(currentWorkspace===workspace)participantFeedback.textContent=error.message;}
  finally{participantSubmit.disabled=false;}
};
function render(){const root=$('#records');root.replaceChildren();const q=$('#search').value.toLowerCase();const list=rows.filter(r=>r.collection===$('#collection').value&&(!r.archived||$('#archived').checked)&&JSON.stringify(r.body).toLowerCase().includes(q)).sort((a,b)=>(a.body.targetDate||'9999').localeCompare(b.body.targetDate||'9999'));for(const r of list){const card=document.createElement('article');card.append(text('h3',r.body.title||r.document_id),text('p',r.body.summary),text('p',[r.body.status,r.body.targetDate,r.archived?'Archived':null].filter(Boolean).join(' · ')));if(r.collection==='goals')card.append(text('p',`${r.body.milestones?.length||0} milestones · ${r.body.tasks?.length||0} tasks`));const button=text('button','Open');button.onclick=()=>open(r);card.append(button);root.append(card);}if(!list.length)root.append(text('p','No records in this collection.'));}
let activeWork=null;
const taskAssignees = document.createElement('details');
field('json').closest('details').before(taskAssignees);
import {editGoals} from './timeline-edit.mjs';

const extra=text('section','');
extra.className='record-options';
taskAssignees.after(extra);
let applyOptions, editorWorkspace;
function visitWork(goal,fn){
  function walk(parent,key,kind){
    for(const item of parent[key]||[]){
      fn(item,parent,key,kind);
      walk(item,kind==='task'?'subtasks':'tasks','task');
    }
  }
  walk(goal,'milestones','milestone');
  walk(goal,'tasks','task');
}
function newWork(row,kind,parent=row.body){
  const draft=structuredClone(row);
  const target=parent===row.body?draft.body:findEditableWork(draft.body,parent);
  if(!target)throw Error('Parent no longer available');
  const id=crypto.randomUUID();
  const key=kind==='milestone'?'milestones':parent.kind==='task'?'subtasks':'tasks';
  (target[key]??=[]).push({id,title:'',status:'planned',[kind==='task'?'subtasks':'tasks']:[]});
  open(draft,{kind,id});
  $('#edit-heading').textContent=key==='subtasks'?'New subtask':'New '+kind;
  field('title').focus();
}
function handleSection(message){
  const row=rows.find(r=>r.collection==='goals'&&!r.archived&&r.document_id===message.id);
  if(!row||dialog.open)return;
  if(roadmap.contentDocument?.querySelector('#inline-editor[data-dirty],#inline-editor[data-saving]')){
    window.alert('Save or cancel your changes first.');return;
  }
  const {section,index}=message;
  if(['tasks','milestones'].includes(section))return newWork(row,section.slice(0,-1));
  if(section==='notes'||section==='bases'){
    open(row);
    const input=extra.querySelector('[data-name="'+section+'"]');
    if(section==='notes')input.value+=(input.value?'\n\n':'')+todayLocal()+' · ';
    input.focus();return;
  }
  if(!['resources','decisions','ideas'].includes(section))return;
  const existing=rows.find(r=>r.collection===section&&r.document_id===index&&!r.archived);
  if(index){if(existing)open(existing);return;}
  const id=crypto.randomUUID();
  open({collection:section,document_id:id,revision:0,body:{id,title:'',date:todayLocal(),relatedGoals:[row.document_id]}});
  $('#edit-heading').textContent='New '+section.slice(0,-1);
}
function optionsFor(record){
  extra.replaceChildren();
  editorWorkspace=workspace;
  const readers=[];
  const config=rows.find(r=>r.collection==='config'&&!r.archived)?.body||{};
  function input(label,type,value,container=extra){
    const wrapper=text('label',label);
    const el=text(['select','textarea'].includes(type)?type:'input','');
    if(el.tagName==='INPUT')el.type=type;
    el.value=value??'';
    wrapper.append(el);container.append(wrapper);
    return el;
  }
  function bind(key,label,type='text',choices=null){
    const initial=record[key]??'';
    const el=input(label,type,initial);
    el.dataset.name=key;
    if(choices){
      el.add(new Option('Choose…',''));
      for(const entry of choices)el.add(new Option(entry.name||entry.title||entry.id,entry.id));
      if(initial&&![...el.options].some(o=>o.value===initial))el.add(new Option(initial,initial));
      el.value=initial;
    }
    const before=el.value;
    readers.push(item=>{if(el.value!==before)item[key]=el.value;});
    return el;
  }
  function links(key,label,choices){
    const box=text('details','');box.append(text('summary',label));extra.append(box);
    box.dataset.name=key;box.tabIndex=-1;
    const ids=new Set(record[key]||[]);
    for(const entry of choices){
      const check=input(entry.title||entry.name||entry.id,'checkbox','',box);
      check.checked=ids.has(entry.id);
      check.onchange=()=>check.checked?ids.add(entry.id):ids.delete(entry.id);
    }
    if(!choices.length)box.append(text('p','No records available.'));
    readers.push(item=>{if(record[key]||ids.size)item[key]=[...ids];});
  }
  function action(label,run){
    const b=text('button',label);b.type='button';b.onclick=run;extra.append(b);
  }
  const available=c=>rows.filter(r=>!r.archived&&r.collection===c).map(r=>r.body);
  let move;
  if(active.collection==='goals'){
    const statusControl=field('status');
    const choices=text('select','');
    choices.name='status';
    const current=record.status??'';
    for(const value of new Set([current,...(config.statuses||[]),'planned','active','completed'])){
      choices.add(new Option(value||'Unspecified',value));
    }
    statusControl.replaceWith(choices);
    bind('priority','Priority','select',['low','medium','high','critical'].map(id=>({id})));
    if(!activeWork){
      const domain=bind('domain','Domain','select',config.domains||[]);
      domain.required=true;
      if(!active.revision&&!domain.value&&domain.options.length>1)domain.selectedIndex=1;
      bind('category','Category');
      links('bases','Related bases',config.bases||[]);
    }
    const allGoals=rows.filter(r=>r.collection==='goals'&&!r.archived&&r.document_id!==active.document_id).map(r=>r.body).concat(active.body);
    const indexed=dependencyIndex(allGoals);
    const initialDependencies=prerequisites(record);
    const initialSet=new Set(initialDependencies);
    const selected=new Set(initialDependencies);
    const dependencyBox=text('details','');dependencyBox.dataset.name='dependencies';
    const dependencyHeading=text('summary','');dependencyBox.append(dependencyHeading);extra.append(dependencyBox);
    const schedule=dependencySchedule(allGoals,todayLocal()).get(record.id);
    const note=text('p','Dates in this form are your original plan. TimeLine and the planning connector automatically show adjusted dates based on prerequisite completion.');
    dependencyBox.append(note);
    if(schedule?.blockedBy.length)dependencyBox.append(text('p','Blocked by: '+schedule.blockedBy.map(id=>indexed.get(id)?.item.title||id).join(', ')));
    if(schedule?.adjusted)dependencyBox.append(text('p','Effective schedule: '+(schedule.startDate||'—')+' to '+(schedule.targetDate||'—')));
    const search=input('Find prerequisite','search','',dependencyBox);
    const list=text('div','');list.className='dependency-options';dependencyBox.append(list);
    function drawDependencies(){
      dependencyHeading.textContent='Prerequisites ('+selected.size+')';
      const entries=[...indexed.values()].filter(entry=>entry.item.id!==record.id&&!entry.ancestors.some(a=>a.id===record.id)&&!indexed.get(record.id)?.ancestors.some(a=>a.id===entry.item.id));
      for(const id of selected)if(!entries.some(entry=>entry.item.id===id))entries.unshift({item:{id,title:id+' (unavailable)'},kind:'missing',goal:{title:''}});
      list.replaceChildren();
      for(const entry of entries){
        const label=entry.kind+' · '+entry.item.title+(entry.goal.id!==entry.item.id?' — '+entry.goal.title:'');
        if(!selected.has(entry.item.id)&&!label.toLowerCase().includes(search.value.toLowerCase()))continue;
        const check=input(label,'checkbox','',list);check.checked=selected.has(entry.item.id);
        check.onchange=()=>{check.checked?selected.add(entry.item.id):selected.delete(entry.item.id);dependencyHeading.textContent='Prerequisites ('+selected.size+')';};
      }
    }
    search.oninput=drawDependencies;drawDependencies();
    dependencyBox.open=selected.size>0;
    readers.push(item=>{if(selected.size!==initialSet.size||[...selected].some(id=>!initialSet.has(id))){item.dependencies=[...selected];delete item.dependsOn;}});
    const tags=input('Tags, separated by commas','text',(record.tags||[]).join(', '));
    const initial=tags.value;
    readers.push(item=>{if(tags.value!==initial)item.tags=[...new Set(tags.value.split(',').map(t=>t.trim()).filter(Boolean))];});
    if(activeWork?.kind==='task'){
      const goals=rows.filter(r=>r.collection==='goals'&&!r.archived&&r.document_id!==active.document_id);
      const dest=input('Goal','select');
      const parent=input('Place under','select');
      const position=input('Position (first is 1)','number');
      position.min=1;
      for(const row of [active,...goals])dest.add(new Option(row.body.title,row.document_id));
      let placements,original,index;
      function populate(){
        const row=[active,...goals][dest.selectedIndex];
        placements=[{node:row.body,args:{},label:'Goal directly'}];
        const blocked=new Set([record]);
        visitWork(row.body,(node,p,key,kind)=>{
          if(node===record){original=p;index=p[key].indexOf(node);}
          if(blocked.has(p)||node===record){blocked.add(node);return;}
          placements.push({node,args:kind==='task'?{parentTaskId:node.id}:{milestoneId:node.id},label:kind+' · '+node.title});
        });
        parent.replaceChildren(...placements.map((x,i)=>new Option(x.label,String(i))));
        parent.selectedIndex=Math.max(0,placements.findIndex(x=>x.node===original));
        position.value='';
      }
      dest.onchange=populate;populate();
      move=(source)=>{
        const choice=placements[parent.selectedIndex];
        const args={taskId:record.id,...choice.args};
        if(position.value)args.position=Number(position.value)-1;
        if(!dest.selectedIndex&&choice.node===original&&(args.position==null||args.position===index))return;
        const target=dest.selectedIndex?structuredClone(goals[dest.selectedIndex-1]):source;
        editGoals('move_timeline_task',args,source,target);
        if(source!==target)return target;
      };
    }
    if(activeWork){
      for(const c of ['resources','decisions','ideas'])links(c.slice(0,-1)+'Ids','Linked '+c,available(c));
    }
  }else if(['decisions','resources','ideas','reviews'].includes(active.collection)){
    const statusInput=text('input','');statusInput.name='status';field('status').replaceWith(statusInput);
    bind('date','Date','date');
    if(active.collection==='resources'){
      bind('url','URL','url');bind('resourceType','Resource type');
    }
    links('relatedGoals','Related goals',available('goals'));
  }
  if(typeof record.notes==='string'||record.notes==null){
    const notes=bind('notes','Notes','textarea');
    notes.rows=4;
    action('Add dated note',()=>{notes.value+=(notes.value?'\n\n':'')+todayLocal()+' · ';notes.focus();});
  }
  applyOptions=(item,source)=>{readers.forEach(read=>read(item));return move?.(source);};
}
function workActions(record){
  if(active.collection!=='goals'||!active.revision||active.archived)return;
  const actions=text('div','');actions.className='toolbar';
  extra.append(actions);
  function add(name,run){
    const b=text('button',name);b.type='button';
    b.onclick=()=>{if(edit.reportValidity())save(false,run);};
    actions.append(b);
  }
  const kind=activeWork?.kind;
  const parent=kind?{kind,id:record.id}:undefined;
  add(kind==='task'?'Save & add subtask':'Save & add task',{create:'task',parent});
  if(!kind)add('Save & add milestone',{create:'milestone'});
  add('Save & duplicate',{duplicate:true});
  if(kind)add('Archive '+kind,{remove:true});
  else for(const entry of record.archivedWork||[])add('Restore '+entry.item.title,{restore:entry.item.id});
}
function transformWork(source,op){
  const goal=source.body;
  if(op.restore){
    const archived=goal.archivedWork;
    const index=archived.findIndex(e=>e.item.id===op.restore);
    if(index<0)throw Error('Archived record not found');
    const [entry]=archived.splice(index,1);
    const parent=entry.parent?findEditableWork(goal,entry.parent):goal;
    if(!parent)throw Error('Restore the parent first.');
    const ids=new Set();
    visitWork(goal,item=>ids.add(item.id));
    const check=item=>{if(ids.has(item.id))throw Error('This item ID is already in use');};
    check(entry.item);
    visitWork({[entry.kind+'s']:[entry.item]},check);
    (parent[entry.key]??=[]).splice(entry.index,0,entry.item);
  }
  if(!op.remove&&!op.duplicate)return;
  let item=goal,container;
  if(activeWork){
    item=findEditableWork(goal,{kind:activeWork.kind,id:activeWork.record.id});
    visitWork(goal,(child,p,key,kind)=>{
      if(child!==item)return;
      container=p[key];
      if(op.remove){
        const index=container.indexOf(child);
        (goal.archivedWork??=[]).push({item,kind,key,index,parent:p===goal?null:{id:p.id,kind:key==='tasks'?'milestone':'task'}});
        container.splice(index,1);
      }
    });
    if(!container)throw Error('Work item unavailable');
  }
  if(op.duplicate){
    const copy=structuredClone(item);
    const reset=node=>{node.id=crypto.randomUUID();node.status='planned';delete node.completedDate;delete node.archivedWork;};
    reset(copy);copy.title+=' (copy)';
    visitWork(container?{[activeWork.kind+'s']:[copy]}:copy,child=>{if(child!==copy)reset(child);});
    if(container)container.push(copy);
    else return {body:copy,document_id:copy.id,collection:'goals',revision:0,archived:false};
  }
}

function editTile(event){
  const tile=event.target.closest('#detail-content [data-goal-edit], #detail-content .work-title');
  if(!tile)return;
  const key=tile.dataset.goalEdit;
  const titles={startDate:'Start date',targetDate:'Target date',periodLabel:'Period',assignments:'Goal owners and participants',taskAssignments:'Task assignees',milestoneAssignments:'Milestone owners and participants'};
  const card=tile.closest('li.editable-work');
  if(!card&&!['title','summary','status'].includes(key)&&!Object.hasOwn(titles,key))return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const detail=tile.closest('#detail-content');
  const previous=detail.querySelector('#inline-editor');
  if(previous?.dataset.saving)return;
  if(previous?.dataset.dirty){
    previous.querySelector('[role="alert"]').textContent='Save or cancel your changes first.';
    previous.scrollIntoView({block:'nearest'});
    return;
  }
  previous?.remove();
  if(card||['title','summary','status'].includes(key)){
    const goalId=detail.querySelector('[data-goal-status-id]')?.dataset.goalStatusId;
    const goal=rows.find(r=>r.collection==='goals'&&!r.archived&&r.document_id===goalId);
    const work=card?(card.dataset.editTaskId?{kind:'task',id:card.dataset.editTaskId}:{kind:'milestone',id:card.dataset.detailItemId}):null;
    try{
      if(!goal||!open(goal,work))throw Error('Refresh TimeLine to load this item.');
      if(!work)field(key).focus();
    }catch(error){window.alert(error.message);}
    return;
  }
  const panel=text('section','');
  panel.id='inline-editor';
  panel.className='month-card';
  const heading=text('h3',titles[key]);
  const feedback=text('p','');
  feedback.setAttribute('role','alert');
  const cancel=text('button','Cancel');
  cancel.type='button';
  cancel.className='nav-button';
  cancel.onclick=()=>{panel.remove();tile.querySelector('button')?.focus();};
  panel.append(heading,feedback,cancel);
  tile.closest('.detail-meta').after(panel);
  try{
    const id=detail.querySelector('[data-goal-status-id]')?.dataset.goalStatusId;
    const row=rows.find(r=>r.collection==='goals'&&!r.archived&&r.document_id===id);
    if(!row)throw Error('Goal unavailable. Refresh TimeLine.');
    const current=workspace;
    const draft=structuredClone(row);
    const fields=text('div','');
    const saveButton=text('button','Save');
    saveButton.type='button';
    saveButton.className='nav-button';
    feedback.before(fields);
    cancel.before(saveButton);
    const dirty=()=>{panel.dataset.dirty='true';};
    let input;
    if(['startDate','targetDate','periodLabel'].includes(key)){
      input=text('input','');
      input.type=key==='periodLabel'?'text':'date';
      input.maxLength=80;
      input.className='nav-button';
      input.setAttribute('aria-label',titles[key]);
      input.value=draft.body[key]??'';
      input.oninput=dirty;
      fields.append(input);
    }else{
      renderPeople(draft,null,fields,key,dirty);
      for(const button of fields.querySelectorAll('button')){
        const name=button.textContent;
        const paint=()=>{
          const selected=button.getAttribute('aria-pressed')==='true';
          button.className=selected?'nav-button active':'nav-button';
          button.textContent=(selected?'✓ ':'')+name;
        };
        paint();
        button.addEventListener('click',paint);
      }
      if(!fields.querySelector('button'))throw Error('No matching participants available.');
    }
    saveButton.onclick=async()=>{
      if(current!==workspace||panel.dataset.saving)return;
      if(input){
        const value=input.value.trim();
        if(!input.reportValidity())return;
        if(key==='periodLabel'&&!value){feedback.textContent='Period is required.';return;}
        draft.body[key]=value||null;
        const {startDate,targetDate}=draft.body;
        if(key!=='periodLabel'&&startDate&&targetDate&&startDate>targetDate){
          feedback.textContent='Target date must be on or after the start date.';
          return;
        }
      }
      panel.dataset.saving='true';
      const controls=panel.querySelectorAll('input,button');
      controls.forEach(control=>control.disabled=true);
      feedback.textContent='Saving…';
      try{await api.save(current,draft);}
      catch(error){
        delete panel.dataset.saving;
        controls.forEach(control=>control.disabled=false);
        feedback.textContent=error.message;
        return;
      }
      panel.remove();
      if(workspace===current)try{await load({background:true});}catch{status('Saved. Refresh TimeLine to see the change.');}
    };
    (input||fields.querySelector('button')).focus({preventScroll:true});
  }catch(error){
    feedback.textContent=error.message;
    panel.querySelectorAll('button').forEach(button=>button.disabled=button!==cancel);
  }
  panel.scrollIntoView({block:'nearest'});
}
function openPeople(row,group){
  const current=workspace;
  const draft=structuredClone(row);
  const panel=document.createElement('dialog');
  const heading=text('h2',({all:'Edit assignments',assignments:'Goal owners and participants',milestoneAssignments:'Milestone owners and participants',taskAssignments:'Task assignees'})[group]);
  panel.setAttribute('aria-label',heading.textContent);
  const fields=document.createElement('div');
  renderPeople(draft,null,fields,group,()=>{});
  const saveButton=text('button','Save'),cancel=text('button','Cancel'),feedback=text('p','');
  feedback.setAttribute('role','alert');
  const actions=document.createElement('div');
  actions.className='toolbar';
  actions.append(saveButton,cancel);
  panel.append(heading,text('p',draft.body.title),fields,feedback,actions);
  if(!fields.childElementCount){
    feedback.textContent='No matching assignments available.';
    saveButton.disabled=true;
  }
  cancel.onclick=()=>panel.close();
  panel.onclose=()=>panel.remove();
  panel.oncancel=e=>{if(cancel.disabled)e.preventDefault();};
  saveButton.onclick=async()=>{
    if(workspace!==current){panel.close();return;}
    const controls=[...panel.querySelectorAll('button,select')];
    controls.forEach(control=>control.disabled=true);
    try{
      await api.save(current,draft);
    }catch(error){
      feedback.textContent=error.message;
      controls.forEach(control=>control.disabled=false);
      return;
    }
    panel.close();
    if(workspace===current)try{await load({background:true});}catch{status('Assignments saved. Refresh TimeLine to see them.');}
  };
  document.body.append(panel);
  panel.showModal();
  fields.querySelector('button')?.focus();
}
function renderTaskAssignees(){
  const summary=text('summary','People and assignments');
  taskAssignees.replaceChildren(summary);
  renderPeople(active,activeWork,taskAssignees,'all',()=>{field('json').value=JSON.stringify(active.body,null,2);});
  taskAssignees.hidden=taskAssignees.children.length===1;
}
function renderPeople(active,activeWork,container,requested,sync){
  const roster=rows.find(row=>row.collection==='config'&&!row.archived)?.body.users??[];
  const renderPicker=(record,key,caption,group)=>{
    if(requested!=='all'&&group!==requested)return;
    const picker=document.createElement('fieldset');
    picker.className='assignment-picker';
    picker.dataset.assignmentGroup=group;
    picker.append(text('legend',requested==='taskAssignments'?caption.replace(/^Task assignees · /,''):caption));

    if(key==='finalOwnerId'){
      const select=document.createElement('select');
      select.setAttribute('aria-label',caption);
      const none=text('option','None');
      none.value='';
      select.append(none);
      for(const participant of roster){
        const option=text('option',participant.name);
        option.value=participant.id;
        select.append(option);
      }
      if(record[key]&&!roster.some(person=>person.id===record[key])){
        const current=text('option',record[key]);
        current.value=record[key];
        select.append(current);
      }
      select.value=record[key]??'';
      select.onchange=()=>{record[key]=select.value||null;sync();};
      picker.append(select);
    }else{
      const selected=new Set(record[key]??[]);
      for(const participant of roster){
        const button=text('button',participant.name);
        button.type='button';
        button.setAttribute('aria-pressed',String(selected.has(participant.id)));
        button.onclick=()=>{
          if(selected.has(participant.id))selected.delete(participant.id);
          else selected.add(participant.id);
          button.setAttribute('aria-pressed',String(selected.has(participant.id)));
          record[key]=[...selected];
          sync();
        };
        picker.append(button);
      }
      if(!roster.length)picker.append(text('p','No participants registered.'));
    }
    container.append(picker);
  };
  const renderTasks=items=>{
    for(const task of items??[]){
      renderPicker(task,'assignedTo','Task assignees · '+(task.title||task.id),'taskAssignments');
      renderTasks(task.subtasks);
    }
  };
  if(activeWork?.kind==='task'){
    renderPicker(activeWork.record,'assignedTo','Task assignees','taskAssignments');
    renderPicker(activeWork.record,'finalOwnerId','Final owner','taskAssignments');
  }else if(activeWork?.kind==='milestone'){
    renderPicker(activeWork.record,'ownerIds','Milestone owners','milestoneAssignments');
    renderPicker(activeWork.record,'participantIds','Milestone participants','milestoneAssignments');
  }else if(active.collection==='goals'){
    renderPicker(active.body,'ownerIds','Goal owners','assignments');
    renderPicker(active.body,'participantIds','Goal participants','assignments');
    for(const milestone of active.body.milestones??[]){
      const title=milestone.title||milestone.id;
      renderPicker(milestone,'ownerIds','Milestone owners · '+title,'milestoneAssignments');
      renderPicker(milestone,'participantIds','Milestone participants · '+title,'milestoneAssignments');
      renderTasks(milestone.tasks);
    }
    renderTasks(active.body.tasks);
  }
}
function findEditableWork(body,work){
  if(!work?.id)return null;
  const milestones=body.milestones??[];
  if(work.kind==='milestone')return milestones.find(item=>item.id===work.id);
  if(work.kind!=='task')return null;
  const tasks=[...(body.tasks??[]),...milestones.flatMap(item=>item.tasks??[])];
  while(tasks.length){
    const task=tasks.pop();
    if(task.id===work.id)return task;
    tasks.push(...(task.subtasks??[]));
  }
  return null;
}
function syncFields(){
  const record=activeWork?.record??active.body;
  renderTaskAssignees();
  optionsFor(record);workActions(record);
  for(const key of ['title','summary','status','startDate','targetDate','periodLabel'])field(key).value=record[key]||'';
  field('startDate').closest('label').hidden=active.collection!=='goals';
  field('periodLabel').closest('label').hidden=Boolean(activeWork)||active.collection!=='goals';
  field('json').closest('details').hidden=Boolean(activeWork);
  field('json').value=JSON.stringify(active.body,null,2);
}
function open(row,work){
  const draft=structuredClone(row);
  const record=work?findEditableWork(draft.body,work):null;
  if(work&&!record){status('This item is no longer available. Refresh TimeLine and try again.');return false;}
  active=draft;
  activeWork=record?{kind:work.kind,record}:null;
  syncFields();
  $('#edit-heading').textContent=activeWork?(activeWork.kind==='milestone'?'Edit milestone':'Edit task'):'Edit record';
  taskAssignees.open=Boolean(activeWork);
  $('#archive').hidden=Boolean(activeWork)||!row.revision;
  $('#archive').textContent=row.archived?'Restore':'Archive';
  $('#edit-error').textContent='';
  dialog.showModal();
  return true;
}
function logout(){clearIntegrationDraft();contextVersion++;contextRemote=null;contextRefresh.disabled=false;contextKind.value='all';contextSearch.value='';contextResults.replaceChildren();contextStatus.textContent='';clearAccount();api.signOut();++loadVersion;rows=[];workspace=null;preferenceUserId=null;showingCompleted=undefined;active=null;timelineAccess=false;fieldAccess=false;longevityAccess=false;closeField();clearJournal();if(dialog.open)dialog.close();edit.reset();$('#records').replaceChildren();$('#workspace').replaceChildren();app.hidden=true;if(roadmap){roadmap.removeAttribute('src');roadmap.hidden=true;manager.hidden=false;document.body.classList.remove('signed-in');}login.hidden=false;login.reset();register.reset();status('Signed out.');}
login.onsubmit=async e=>{e.preventDefault();const button=login.querySelector('button[type=submit]')||login.querySelector('button');button.disabled=true;try{await api.signIn(login.elements.email.value,login.elements.password.value);const workspaces=await api.workspaces();$('#workspace').replaceChildren();for(const w of workspaces){const o=text('option',w.name);o.value=w.id;$('#workspace').append(o);}if(!workspaces.length){logout();status('No workspace membership yet. Contact the workspace owner.');return;}workspace=workspaces[0].id;finishCredentialForm(login);app.hidden=false;document.body.classList.add('signed-in');showRoadmap();await load();}catch(e){logout();status(e.message);}finally{button.disabled=false;}};
const loginObserver=new MutationObserver(()=>{forgot.hidden=login.hidden;});
loginObserver.observe(login,{attributes:true,attributeFilter:['hidden']});
async function enterWorkspace(){
  if(accountsEnabled){
    [timelineAccess,fieldAccess,longevityAccess]=await Promise.all([api.hasAppAccess('timeline'),api.hasAppAccess('field'),api.hasAppAccess('longevity')]);
    await api.ensureWorkspace();
  }else timelineAccess=true;
  const [memberships,person]=await Promise.all([api.workspaces(),api.account().catch(()=>null)]);
  if(!memberships.length)throw Error('No workspace membership yet. Contact the workspace owner.');
  $('#workspace').replaceChildren();
  for(const w of memberships){const option=text('option',w.name);option.value=w.id;$('#workspace').append(option);}
  workspace=memberships[0].id;
  preferenceUserId=person?.id??null;
  restoreCompletedPreference();
  if(timelineAccess)await load();else status('Your Orbit account is ready. Explore the application plans.');
  signedIn=true;renderRoute();
}
login.onsubmit=async event=>{
  event.preventDefault();const button=login.querySelector('button[type=submit]');button.disabled=true;
  try{await api.signIn(login.elements.email.value,login.elements.password.value);await enterWorkspace();finishCredentialForm(login);}
  catch(error){logout();signedIn=false;signingIn=true;renderRoute();status(error.message);}
  finally{button.disabled=false;}
};
orbitLogout.onclick=()=>{logout();signedIn=false;navigate('/');};
renderRoute();
$('#logout').onclick=()=>{logout();signedIn=false;renderRoute();};$('#refresh').onclick=()=>load().catch(e=>status(e.message));$('#workspace').onchange=()=>{closeField();clearJournal();workspace=$('#workspace').value;restoreCompletedPreference();rows=[];if(roadmap)roadmap.src='/roadmap.html';render();load().catch(e=>status(e.message));};for(const id of ['collection','search','archived'])$('#'+id).oninput=render;
$('#new').onclick=()=>{const id=crypto.randomUUID();open({document_id:id,collection:$('#collection').value,revision:0,body:{id,title:'',summary:'',status:'planned'}});};
$('#cancel').onclick=()=>dialog.close();$('#apply-json').onclick=()=>{try{const body=JSON.parse(field('json').value);if(!body||Array.isArray(body)||body.id!==active.document_id)throw Error('Document ID must not change');active.body=body;syncFields();$('#edit-error').textContent='';}catch(e){$('#edit-error').textContent=e.message;}};
async function save(archive,op={}){
  if(editorWorkspace!==workspace||!active||edit.dataset.busy)return;
  edit.dataset.busy="1";
  const current=workspace;
  const buttons=[...edit.querySelectorAll('button')];
  buttons.forEach(button=>button.disabled=true);
  try{
    const original=activeWork?.record??active.body;
    const updated={...original,title:field('title').value.trim(),summary:field('summary').value,status:field('status').value,targetDate:field('targetDate').value||null};
    if(!updated.title)throw Error('Title is required');
    if(active.collection==='goals'&&(field('startDate').value||Object.hasOwn(original,'startDate')))updated.startDate=field('startDate').value||null;
    if(!activeWork&&active.collection==='goals'&&(field('periodLabel').value||Object.hasOwn(original,'periodLabel'))){
      updated.periodLabel=field('periodLabel').value.trim();
      if(original.periodLabel&&!updated.periodLabel)throw Error('Period is required');
    }
    if((updated.startDate!==original.startDate||updated.targetDate!==original.targetDate)&&updated.startDate&&updated.targetDate&&updated.startDate>updated.targetDate)throw Error('Target date must be on or after the start date');
    if(updated.status!==(original.status??'')&&active.collection==='goals')updated.completedDate=updated.status==='completed'?todayLocal():null;
    const source=structuredClone(active);
    source.archived=archive;
    const item=activeWork?findEditableWork(source.body,{kind:activeWork.kind,id:original.id}):source.body;
    Object.assign(item,updated);
    const target=applyOptions(item,source);
    if(target&&Object.keys(op).length)throw Error('Save the move before doing another action.');
    const copy=transformWork(source,op);
    if(source.collection==='goals'&&!source.archived){
      const fresh=await api.documents(current);
      if(current!==workspace)throw Error('Workspace changed.');
      const drafts=[source,...(target?[target]:[])];
      const originalGoals=fresh.filter(r=>r.collection==='goals'&&!r.archived).map(r=>r.body);
      const old=dependencyIndex(originalGoals);
      const proposed=originalGoals.filter(g=>!drafts.some(d=>d.document_id===g.id)).concat(drafts.map(d=>d.body));
      const changed=dependencyIndex(proposed);
      for(const [id,entry] of changed){
        const before=old.get(id);
        const links=prerequisites(entry.item);
        if(links.length&&(!before||JSON.stringify(links)!==JSON.stringify(prerequisites(before.item))||JSON.stringify(entry.ancestors.map(a=>a.id))!==JSON.stringify(before.ancestors.map(a=>a.id))))validateDependencies(proposed,id,links);
      }
    }
    if(target)await api.saveMove(current,[source,target]);
    else await api.save(current,source);
    dialog.close();
    if(current!==workspace)return;
    try{
      await load({background:true});
      if(copy)open(copy);
      if(op.create)newWork(rows.find(r=>r.collection==='goals'&&r.document_id===source.document_id),op.create,op.parent);
    }catch(error){status('Saved. Refresh TimeLine. '+error.message);}
  }catch(error){$('#edit-error').textContent=error.message;status(error.message);}
  finally{delete edit.dataset.busy;buttons.forEach(button=>button.disabled=false);}
}
dialog.addEventListener("cancel",e=>{if(edit.dataset.busy)e.preventDefault();});
edit.onsubmit=e=>{e.preventDefault();save(active.archived??false);};$('#archive').onclick=()=>save(!active.archived);
if(api&&!recoveryToken){
  const button=login.querySelector('button[type=submit]');button.disabled=true;
  try{if(await api.restoreSession())await enterWorkspace();}
  catch(error){logout();signedIn=false;renderRoute();status('Please sign in again.');}
  finally{button.disabled=false;}
}
if(api&&accountsEnabled){try{remoteCatalog=await api.getCatalog();if(!plans.hidden)renderPlans();if(!home.hidden)renderHome();}catch{status('The Orbit catalog is temporarily unavailable.');}}



function mountKnowledge(root){
 const make=(tag,label,attrs={})=>Object.assign(text(tag,label),attrs);
 const row=(...children)=>{const div=make('div','',{className:'kb-row'});div.append(...children);return div};
 const panel=make('div'),tools=make('div'),msg=make('p','','');
 msg.setAttribute('role','status');
 const picker=make('select'),spaces=make('select'),q=make('input','',{placeholder:'Search this space',type:'search'});
 for(const option of $('#workspace').options)picker.append(option.cloneNode(true));
 picker.value=workspace;
 for(const [el,label] of [[picker,'Workspace'],[spaces,'Knowledge space'],[q,'Search this space']])el.setAttribute('aria-label',label);
 let offset=0,trash=false,busy=false;
 const run=async fn=>{
   if(busy||!root.isConnected)return;
   busy=true;root.inert=true;msg.textContent='Working…';
   try{await fn();msg.textContent=''}
   catch(e){msg.textContent=e.message==='conflict'?'Version changed or space name taken. Copy your draft before reloading.':'Could not complete this action. Check access and try again.'}
   finally{root.inert=false;busy=false}
 };
 const btn=(label,fn)=>make('button',label,{type:'button',onclick:()=>run(fn)});
 const call=async(op,args={})=>{
   if(!root.isConnected)throw Error();
   const data=await api.knowledge(picker.value,op,{space:spaces.value||null,...args});
   if(data.error)throw Error(data.error);
   return data;
 };
 const show=(...nodes)=>{panel.replaceChildren(...nodes);panel.scrollIntoView({block:'nearest'})};
 const select=(options,value)=>{const el=make('select');for(const [v,label] of options)el.append(make('option',label,{value:v}));el.value=value;return el};
 async function access(){
   const {permissions}=await call('grants');
   const links=(await api.assistantConnections()).filter(c=>c.workspace_id===picker.value);
   show(text('h3','Assistant access'),text('p','Permissions apply to this space only. Connect through Orbit Integrations first. Only you can move entries to Trash.'),btn('Back',list));
   if(!links.length)panel.append(text('p','No active connections for this workspace.'));
   for(const c of links){
     const level=select([['off','No access'],['read','Read'],['edit','Read and edit'],['request_delete','Edit and request deletion']],permissions[c.id]||'off');
     level.setAttribute('aria-label','Access for '+c.client_id);
     panel.append(row(text('strong',c.client_id+' · '+c.id.slice(-6)+' · '+new Date(c.created_at).toLocaleString()),level,btn('Apply',async()=>{await call('grant',{connection:c.id,permission:level.value});await access()})));
   }
 }
 async function edit(id){
   const item=id?await call('get',{id}):{};
   const ref={id,revision:item.revision};
   const title=make('input','',{placeholder:'Title',value:item.title||'',maxLength:200});
   const body=make('textarea','',{placeholder:'What should the next person or assistant know?',value:item.body||'',rows:9,maxLength:16000});
   const kind=select('note decision procedure handoff lesson reference question summary fact preference problem'.split(' ').map(k=>[k,k]),item.kind||'note');
   const actions=row(),history=make('div');
   show(text('h3',id?'Entry · v'+item.revision:'New entry'),actions,history);
   for(const [name,field] of [['Title',title],['Type',kind],['Content',body]]){
     const label=text('label',name);label.append(field);panel.insertBefore(label,actions);field.disabled=!!item.trashed;
   }
   if(!item.trashed)actions.append(btn('Save',async()=>{
     if(!title.value.trim()||!body.value.trim()){title.required=body.required=true;(title.value.trim()?body:title).reportValidity();return}
     await call(id?'update':'create',{...ref,title:title.value,kind:kind.value,body:body.value});q.value='';offset=0;await list()
   }));
   actions.append(btn('Cancel',list));
   if(!id)return;
   async function versions(start){
     const data=await call('history',{id,offset:start});
     history.replaceChildren();
     for(const v of data.versions){
       const d=make('details');d.append(text('summary','v'+v.revision+' · '+v.author+' · '+v.title),text('pre',v.body));history.append(d)
     }
     if(start)history.append(btn('Newer',()=>versions(start-10)));
     if(data.versions.length===10)history.append(btn('Older',()=>versions(start+10)));
   }
   actions.append(btn('History',()=>versions(0)));
   if(item.requested_at)panel.prepend(row(text('strong','Deletion requested'),btn('Dismiss',async()=>{await call('dismiss',ref);await list()})));
   const action=item.trashed?'Restore':'Move to Trash';
   actions.append(btn(action,async()=>{
     if(!window.confirm(action+' — “'+item.title+'” (v'+item.revision+') in '+spaces.selectedOptions[0].textContent+'?'))return;
     await call(item.trashed?'restore':'trash',{...ref,confirm:id});await list()
   }))
 }
 async function list(){
   const {entries}=await call('search',{query:q.value,offset,trash});
   const search=()=>{offset=0;return list()};
   q.onkeydown=e=>{if(e.key==='Enter')run(search)};
   show(row(q,btn('Search',search),btn(trash?'Back to entries':'Trash',()=>{trash=!trash;q.value='';return search()})),
     text('h3',trash?'Trash':'Entries'));
   if(!trash)panel.append(row(btn('+ New entry',()=>edit()),btn('Assistant access',access)));
   if(!entries.length)panel.append(text('p','No entries here yet.'));
   for(const e of entries){
     const b=btn('',()=>edit(e.id));b.className='kb-entry';
     b.append(text('small',(e.requested_at?'Review deletion · ':'')+e.kind+' · '+e.author+' · v'+e.revision),text('strong',e.title),text('span',e.preview));panel.append(b)
   }
   if(offset)panel.append(btn('Previous',()=>{offset-=25;return list()}));
   if(entries.length===25)panel.append(btn('Next',()=>{offset+=25;return list()}))
 }
 async function reset(){offset=0;trash=false;q.value='';show();if(spaces.value)await list()}
 async function loadSpaces(id){
   spaces.replaceChildren();show();
   const data=await call('spaces');
   for(const s of data.spaces)spaces.append(make('option',s.name,{value:s.id}));
   if(id)spaces.value=id;
   spaces.hidden=!data.spaces.length;
   await reset();
   if(!spaces.value)show(text('p','Create a private space to start collecting decisions, lessons and handoffs.'))
 }
 picker.onchange=()=>run(()=>loadSpaces());spaces.onchange=()=>run(reset);
 tools.append(row(picker,spaces,btn('+ Space',async()=>{
   const name=window.prompt('Name your private space')?.trim();
   if(name)await loadSpaces((await call('new_space',{name})).id)
 })));
 root.append(text('p','Private knowledge spaces · Share selected spaces with assistants through Orbit MCP. Keep passwords and API keys out of entries.'),tools,msg,panel);
 run(()=>loadSpaces());
}
