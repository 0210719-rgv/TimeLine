import {mkdir,copyFile,writeFile,readFile,mkdtemp,cp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const base=dirname(fileURLToPath(import.meta.url));
const output=resolve(base,'dist');
const url=process.env.SUPABASE_URL||'',key=process.env.SUPABASE_PUBLISHABLE_KEY||'';
if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!key.startsWith('sb_publishable_'))throw Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (publishable key only).');
await mkdir(output,{recursive:true});
for(const name of ['index.html','style.css','app.mjs','longevity.mjs','studio.mjs','catalogue.mjs'])await copyFile(resolve(base,'web',name),resolve(output,name));
await writeFile(resolve(output,'orbit-logo.png'),Buffer.from((await readFile(resolve(base,'web/orbit-logo.base64'),'utf8')).trim(),'base64'));
await copyFile(resolve(base,'src/api.mjs'),resolve(output,'api.mjs'));
await copyFile(resolve(base,'src/timeline-edit.mjs'),resolve(output,'timeline-edit.mjs'));
await copyFile(resolve(base,'src/timeline-dependencies.mjs'),resolve(output,'timeline-dependencies.mjs'));
await writeFile(resolve(output,'config.mjs'),`export const configuration = ${JSON.stringify({url,key,accountsEnabled:process.env.ORBIT_ACCOUNTS_ENABLED==='1'})};\n`);
if(process.env.ORBIT_ACCOUNTS_ENABLED==='1'){
  const fieldSource=await mkdtemp(resolve(tmpdir(),'orbit-field-'));
  const commit='8452ec78a3527c3183bf5754f0e144be11a67576';
  try{
    execFileSync('git',['clone','--branch','orbit-integration','--single-branch','https://github.com/0210719-rgv/dashboards.git',fieldSource],{stdio:'inherit'});
    execFileSync('git',['checkout','--detach',commit],{cwd:fieldSource,stdio:'inherit'});
    execFileSync('npm',['ci','--no-audit','--no-fund'],{cwd:fieldSource,stdio:'inherit'});
    execFileSync('npm',['run','typecheck'],{cwd:fieldSource,stdio:'inherit'});
    execFileSync('npm',['exec','--','vite','build','apps/web','--base=/field-app/'],{cwd:fieldSource,stdio:'inherit'});
    await cp(resolve(fieldSource,'apps/web/dist'),resolve(output,'field-app'),{recursive:true});
  }finally{await rm(fieldSource,{recursive:true,force:true});}
}
await writeFile(resolve(output,'_headers'),'/*\n  Cache-Control: no-store\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: SAMEORIGIN\n  Content-Security-Policy: default-src \'self\'; connect-src \'self\' https://api.github.com '+url+'; script-src \'self\'; img-src \'self\' data: blob:; style-src \'self\'; style-src-attr \'unsafe-inline\'; frame-src \'self\'; frame-ancestors \'self\'; base-uri \'none\'; form-action \'self\'\n');

/* Reuse the original roadmap interface with authenticated records supplied by the app. */
const root=resolve(base,'..');
const originalHtml=await readFile(resolve(root,'index.html'),'utf8');
const roadmapHtml=originalHtml.replace('<title>TimeLine</title>','<title>TimeLine 2.0 Roadmap</title>');
await writeFile(resolve(output,'roadmap.html'),roadmapHtml);
await mkdir(resolve(output,'src'),{recursive:true});
const assets=[...roadmapHtml.matchAll(/(?:href|src)="(src\/[^"]+\.(?:css|js))"/g)].map(match=>match[1]);
for(const name of assets){
  let source=await readFile(resolve(root,name),'utf8');
  if(name==='src/app-v2.js'){
    const start=source.indexOf('async function loadJson(');
    const end=source.indexOf('function byId(',start);
    if(start<0||end<0||!source.includes('init();'))throw Error('Legacy roadmap adapter needs updating');
    source=source.slice(0,start)+`function loadData(rows){
  const active=rows.filter(row=>!row.archived);
  state.config=active.find(row=>row.collection==='config')?.body || {users:[],domains:[],bases:[],statuses:[],priorities:[]};
  for(const name of ['goals','ideas','resources','decisions','reviews']){
    state[name]=active.filter(row=>row.collection===name).map(row=>row.body);
  }
  state.goals.sort((a,b)=>(a.startDate||'').localeCompare(b.startDate||''));
}
function safeColor(value){return /^#[0-9a-f]{3,8}$/i.test(value||'')?value:'#64748b';}
`+source.slice(end);
    source=source.replace('state.showCompleted = event.currentTarget.checked;', `state.showCompleted = event.currentTarget.checked;
    parent.postMessage({type:'timeline-show-completed',value:state.showCompleted},location.origin);`);
    const init=source.indexOf('async function init()');
    if(init<0)throw Error('Legacy roadmap initialization missing');
    source=source.slice(0,init)+`let initialized=false;
window.addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==parent)return;
  if(event.data?.type==='timeline-goal-status-result'){
    const button=[...document.querySelectorAll('[data-goal-status-id]')].find(candidate=>
      candidate.dataset.goalStatusId===event.data.id&&candidate.dataset.milestoneId===event.data.milestoneId);
    if(button?.dataset.goalStatusId===event.data.id){
      button.disabled=false;
      $('#goal-status-feedback').textContent=event.data.error;
    }
    return;
  }
  if(event.data?.type!=='timeline-data'||!Array.isArray(event.data.rows))return;
  const detailPanel=$('#detail-panel');
  const detailId=event.data.background&&detailPanel?.classList.contains('open')
    ?detailPanel.querySelector('[data-goal-status-id]')?.dataset.goalStatusId:undefined;
  const previousGoal=state.goals.find(goal=>goal.id===detailId);
  loadData(event.data.rows);
  if(!initialized){
    if(typeof event.data.showCompleted==='boolean')state.showCompleted=event.data.showCompleted;
    state.filters.domains=allDomainIds();
    setupFilters();setupNavigation();
    document.querySelector('.new-goal-button')?.addEventListener('click',()=>parent.postMessage({type:'timeline-new'},location.origin));
    initialized=true;
  }else refreshUserFilter();
  renderWithScrollPreserved();
  if(detailId){
    const goal=state.goals.find(candidate=>candidate.id===detailId);
    if(!goal)closeDetail();
    else if(JSON.stringify(previousGoal)!==JSON.stringify(goal)||event.data.refreshDetail){
      const scrollTop=detailPanel.scrollTop;
      openDetail(goal);
      detailPanel.scrollTop=scrollTop;
    }
  }else if(!event.data.background)closeDetail();
});
parent.postMessage({type:'timeline-ready'},location.origin);
`;
    source=source.replace("  wireMilestoneDetailItems();",`  const editButton=document.createElement('button');
  editButton.type='button';editButton.className='nav-button';editButton.textContent='Edit goal';
  editButton.addEventListener('click',()=>parent.postMessage({type:'timeline-edit',id:goal.id},location.origin));
  function sectionAction(section,label,index){
    const button=document.createElement('button');
    button.type='button';button.className='nav-button';button.textContent=label;
    button.onclick=e=>{e.stopPropagation();parent.postMessage({type:'timeline-section',id:goal.id,section,index},location.origin);};
    return button;
  }
  const content=$('#detail-content');
  const ideas=state.ideas.filter(item=>item.relatedGoals?.includes(goal.id));
  const ideaTitle=document.createElement('h3');ideaTitle.textContent='Ideas';
  const ideaList=document.createElement('ul');ideaList.className='task-list';
  for(const idea of ideas){const li=document.createElement('li');li.textContent=idea.title;ideaList.append(li);}
  content.append(ideaTitle,ideaList);
  for(const heading of content.querySelectorAll('h3')){
    const section=new Map([['Related bases','bases'],['Tasks','tasks'],['Milestones','milestones'],['Linked resources','resources'],['Decisions','decisions'],['Notes','notes'],['Ideas','ideas']]).get(heading.textContent.trim());
    if(!section)continue;
    const list=heading.nextElementSibling;
    if(section==='notes')list.style.whiteSpace='pre-wrap';
    const items={resources:linkedResources,decisions:linkedDecisions,ideas}[section];
    items?.forEach((item,i)=>{
      const li=list.children[i];
      if(!li)return;
      const button=sectionAction(section,item.title,item.id);
      button.style.cssText='width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere';
      if(li.firstElementChild)li.firstElementChild.replaceWith(button);else li.replaceChildren(button);
    });
    const add=sectionAction(section,section==='bases'?'Edit' :'+');
    if(section!=='bases'){add.title='Add '+section;add.setAttribute('aria-label',add.title);add.style.cssText='min-width:44px;min-height:44px;padding:0;font-size:22px;vertical-align:middle';}
    add.style.marginLeft='12px';heading.append(add);
  }
  const statusButton=document.createElement('button');
  statusButton.type='button';
  statusButton.className='nav-button';
  statusButton.dataset.goalStatusId=goal.id;
  statusButton.textContent=isCompleted(goal)?'Reopen':'Mark as done';
  for(const item of $('#detail-content').querySelectorAll('[data-goal-edit]')){
    const button=document.createElement('button');
    button.type='button';
    button.className='goal-field-button';
    button.append(...item.childNodes);
    item.append(button);
    button.addEventListener('click',()=>parent.postMessage({type:'timeline-edit',id:goal.id,field:item.dataset.goalEdit},location.origin));
  }
  const feedback=document.createElement('p');
  feedback.hidden=true;
  feedback.setAttribute('role','status');
  feedback.id='goal-status-feedback';
  statusButton.addEventListener('click',()=>{
    statusButton.disabled=true;
    feedback.hidden=false;
    feedback.textContent='Saving…';
    parent.postMessage({type:'timeline-goal-status',id:goal.id,completed:!isCompleted(goal)},location.origin);
  });
  const actions=document.createElement('div');
  actions.className='timeline-view-actions';
  const peopleButton=document.createElement('button');
  peopleButton.type='button';
  peopleButton.className='nav-button';
  peopleButton.textContent='Edit assignments';
  peopleButton.addEventListener('click',()=>parent.postMessage({type:'timeline-edit',id:goal.id,assignments:true},location.origin));
  actions.append(statusButton,editButton,peopleButton);
  $('#detail-content').prepend(actions,feedback);
  function appendDependencyState(element,item){
    const state=item?.dependencyState;if(!state)return;
    const badge=document.createElement('p');badge.className='dependency-state';
    badge.textContent=state.invalid?'Dependency needs attention':state.blockedBy.length?'Blocked · '+state.blockedBy.length+' prerequisite(s)':state.recentlyUnblocked?'Recently unblocked':'Adjusted schedule';
    if(state.shiftDays)badge.textContent+=' · moved '+state.shiftDays+' day(s)';
    element.append(badge);
  }
  appendDependencyState(actions,goal);
  function appendWorkEdit(item,kind,id){
    const button=document.createElement('button');
    button.type='button';
    const title=item.querySelector('strong');
    if(!title)return;
    item.classList.add('editable-work');
    button.className='work-title';
    button.textContent=title.textContent;
    button.setAttribute('aria-label','Edit '+kind+' '+title.textContent);
    button.addEventListener('keydown',event=>event.stopPropagation());
    button.addEventListener('click',event=>{
      event.stopPropagation();
      parent.postMessage({type:'timeline-edit',id:goal.id,work:{kind,id}},location.origin);
    });
    title.replaceChildren(button);
    const found=kind==='milestone'?goal.milestones.find(x=>x.id===id):taskEntries(goal).find(x=>x.task.id===id)?.task;
    appendDependencyState(item,found);
    if(kind==='milestone'){
      const edit=document.createElement('button');edit.type='button';edit.className='nav-button';edit.textContent='Edit milestone';
      edit.addEventListener('keydown',event=>event.stopPropagation());
      edit.addEventListener('click',event=>{event.stopPropagation();parent.postMessage({type:'timeline-edit',id:goal.id,work:{kind,id}},location.origin);});
      item.append(edit);
    }
  }
  for(const item of $('#detail-content').querySelectorAll('[data-edit-task-id]')){
    if(item.dataset.editTaskId)appendWorkEdit(item,'task',item.dataset.editTaskId);
  }
  for(const item of document.querySelectorAll('#detail-content .milestone-list li')){
    const milestone=(goal.milestones||[]).find(candidate=>candidate.id===item.dataset.detailItemId);
    if(!milestone)continue;
    item.removeAttribute('role');
    item.removeAttribute('tabindex');
    const hint=item.querySelector('.detail-item-hint');
    if(hint){
      const navigate=document.createElement('button');
      navigate.type='button';
      navigate.className='nav-button';
      navigate.textContent='Show on timeline';
      navigate.addEventListener('keydown',event=>event.stopPropagation());
      hint.replaceWith(navigate);
    }
    const button=document.createElement('button');
    button.type='button';
    button.className='nav-button';
    button.dataset.goalStatusId=goal.id;
    button.dataset.milestoneId=milestone.id;
    button.textContent=isCompleted(milestone)?'Reopen milestone':'Mark milestone as done';
    button.addEventListener('keydown',event=>event.stopPropagation());
    button.addEventListener('click',event=>{
      event.stopPropagation();
      button.disabled=true;
      feedback.hidden=false;
      feedback.textContent='Saving…';
      parent.postMessage({type:'timeline-goal-status',id:goal.id,milestoneId:milestone.id,completed:!isCompleted(milestone)},location.origin);
    });
    item.append(button);
    if(milestone.id)appendWorkEdit(item,'milestone',milestone.id);
  }
  wireMilestoneDetailItems();`);
    source=source.replace('      if (goal) openDetail(goal);', `      if (!goal) return;
      openDetail(goal);
      if (item.dataset.itemType === 'milestone') {
        const button = [...document.querySelectorAll('[data-milestone-id]')].find(
          candidate => candidate.dataset.milestoneId === item.dataset.itemId
        );
        button?.focus();
      }`);
    for(const field of ['domain.id','domain.emoji','u.id','u.emoji','b.id','b.emoji','s','p','goal.id','item.goal.id','base.emoji',"goal.emoji || ''","base?.emoji || ''","idea.emoji || '💡'"]){
      // Escape document-controlled template values in markup.
      source=source.replaceAll('${'+field+'}','${escapeHtml('+field+')}');
    }
    source=source.replaceAll('${domain.color}','${safeColor(domain.color)}').replaceAll('${user.color}','${safeColor(user.color)}');
    // Keep literal IDs in non-markup date keys.
    source=source.replaceAll('${escapeHtml(goal.id)}::','${goal.id}::');
  }
  if(name==='src/month-icons-fix.js'){
    const start=source.indexOf('const GOAL_FILES_FOR_ICONS');
    const end=source.indexOf('function enhanceMonthItems()');
    source=`const goalIconMap=new Map();
window.addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==parent||event.data?.type!=='timeline-data')return;
  goalIconMap.clear();
  for(const row of event.data.rows||[])if(row.collection==='goals'&&!row.archived)goalIconMap.set(row.document_id,row.body.emoji||'•');
  enhanceMonthItems();
});
`+source.slice(end);
    source=source.replace('loadGoalIcons();','');
  }
  if(name==='src/domain-icon-normalizer.js'){
    source=source.replace(/label\.innerHTML = `[\s\S]*?`;/,`const iconEl=document.createElement('span'); iconEl.className='domain-icon'; iconEl.setAttribute('aria-hidden','true'); iconEl.textContent=icon;
const nameEl=document.createElement('span'); nameEl.className='domain-name'; nameEl.textContent=name; label.replaceChildren(iconEl,nameEl);`);
  }
  await writeFile(resolve(output,name),source);
}
