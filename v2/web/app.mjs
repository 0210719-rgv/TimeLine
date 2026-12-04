import {createApi} from './api.mjs';
import {configuration} from './config.mjs';
const $ = s=>document.querySelector(s);
const status = s=>$('#status').textContent=s;
let api, rows=[], active=null, workspace=null, loadVersion=0;
const login=$('#login'), app=$('#app'), dialog=$('#editor'), edit=$('#edit');
const field=n=>edit.elements.namedItem(n);
const roadmap=$('#roadmap'), manager=$('#record-manager'), switchView=$('#switch-view');
function sendRoadmap(){
  if(roadmap?.contentWindow && workspace && rows.some(row=>row.collection==='config'&&!row.archived)) roadmap.contentWindow.postMessage({type:'timeline-data',rows},location.origin);
}
function showRoadmap(){
  if(!roadmap)return;
  manager.hidden=true;roadmap.hidden=false;switchView.textContent='Manage records';
  if(!roadmap.getAttribute('src'))roadmap.src='/roadmap.html';
  else sendRoadmap();
}
if(roadmap){
  roadmap.addEventListener('load',sendRoadmap);
  switchView.onclick=()=>{
    if(roadmap.hidden)showRoadmap();
    else{roadmap.hidden=true;manager.hidden=false;switchView.textContent='Back to timeline';}
  };
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||event.source!==roadmap.contentWindow||!workspace)return;
    const message=event.data;
    if(message?.type==='timeline-ready')sendRoadmap();
    if(message?.type==='timeline-edit'){
      const row=rows.find(r=>r.collection==='goals'&&r.document_id===message.id&&!r.archived);
      if(row)open(row);
    }
    if(message?.type==='timeline-new'){
      const config=rows.find(r=>r.collection==='config')?.body;
      const id=crypto.randomUUID(),year=new Date().getFullYear();
      open({document_id:id,collection:'goals',revision:0,body:{id,title:'',summary:'',status:'planned',priority:'medium',periodLabel:String(year),domain:config?.domains?.[0]?.id||'',milestones:[],tasks:[],bases:[],ownerIds:[],participantIds:[]}});
    }
  });
}
const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=value??'';return el;};
try {api=createApi({...configuration,storage:sessionStorage});status('Sign in to your private workspace.');} catch(e){status(e.message);login.hidden=true;}
const recovery=$('#recovery'), forgot=$('#forgot');
const register=$('#register'), registerLink=$('#register-link');
const accountsEnabled=configuration.accountsEnabled===true;
let registering=false, timelineAccess=false, fieldAccess=false, remoteCatalog=null;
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
const home=$('#orbit-home'), orbitLogin=$('#orbit-login'), orbitLogout=$('#orbit-logout');
const plans=$('#orbit-plans'), appInfo=$('#orbit-app-info');
const catalog=[{id:'timeline',name:'TimeLine',description:'Plan projects, milestones and goals.'},{id:'longevity',name:'Longevity Research',description:'Research, journal and track your progress.'},{id:'field',name:'Field',description:'Organize ideas on an infinite canvas.'}];
function renderPlans(){
  const selected=new URLSearchParams(location.search).get('app');
  const offers=remoteCatalog?remoteCatalog.plans.map(plan=>({id:plan.id,name:plan.name,description:remoteCatalog.planApps.filter(item=>item.plan_id===plan.id).map(item=>remoteCatalog.apps.find(app=>app.id===item.app_id)?.name).filter(Boolean).join(', ')})):[...catalog,{id:'all-apps',name:'All apps',description:'TimeLine, Longevity Research and Field.'}];
  const grid=$('#plan-list');grid.replaceChildren();
  for(const offer of offers){const card=text('article','');card.className='app-card';card.dataset.app=offer.id;const heading=text('div','');heading.className='app-card-header';const icon=text('span',({'timeline':'↗','longevity':'♡','field':'✳','all-apps':'◎'})[offer.id]);icon.className='app-icon';icon.setAttribute('aria-hidden','true');heading.append(icon,text('h2',offer.name));const state=text('p',offer.id===selected?'Selected plan · Coming soon':'Coming soon');state.className='app-state';card.append(heading,text('p',offer.description),state);grid.append(card);}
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
  if(!signedIn||!timelineAccess)return;
  const goals=rows.filter(r=>r.collection==='goals'&&!r.archived);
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
  const selectedApp=catalog.find(item=>route==='/'+item.id);
  const planRoute=route==='/plans';
  for(const link of document.querySelectorAll('.nav-links a')){
    if(link.getAttribute('href')===(route||'/'))link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }
  const recovering=Boolean(recoveryToken);
  const showLogin=!signedIn&&!recovering&&(Boolean(selectedApp)||signingIn||registering);
  home.hidden=recovering||showLogin||Boolean(selectedApp)||planRoute;
  plans.hidden=recovering||showLogin||!planRoute;
  appInfo.hidden=recovering||showLogin||!selectedApp||(timeline&&timelineAccess)||showField;
  if(!plans.hidden)renderPlans();
  if(!appInfo.hidden){$('#app-info-title').textContent=selectedApp.name;$('#app-info-description').textContent=selectedApp.description;$('#app-info-plan').href='/plans?app='+selectedApp.id;appInfo.querySelector('.orbit-muted').textContent=timeline?'This application requires TimeLine access.':route==='/field'&&remoteCatalog?.apps.some(app=>app.id==='field'&&app.available)?'This application requires Field access.':'This app is not yet integrated with Orbit.';}
  register.hidden=!(accountsEnabled&&showLogin&&registering);
  login.hidden=!showLogin||!register.hidden;
  forgot.hidden=login.hidden;registerLink.hidden=!accountsEnabled||login.hidden;
  app.hidden=!(signedIn&&timeline&&timelineAccess&&!recovering);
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
async function load(){if(!workspace)return;const v=++loadVersion;const next=await api.documents(workspace);if(v!==loadVersion)return;rows=next;render();sendRoadmap();renderHome();status(`${rows.length} records loaded from Supabase`);}
function render(){const root=$('#records');root.replaceChildren();const q=$('#search').value.toLowerCase();const list=rows.filter(r=>r.collection===$('#collection').value&&(!r.archived||$('#archived').checked)&&JSON.stringify(r.body).toLowerCase().includes(q)).sort((a,b)=>(a.body.targetDate||'9999').localeCompare(b.body.targetDate||'9999'));for(const r of list){const card=document.createElement('article');card.append(text('h3',r.body.title||r.document_id),text('p',r.body.summary),text('p',[r.body.status,r.body.targetDate,r.archived?'Archived':null].filter(Boolean).join(' · ')));if(r.collection==='goals')card.append(text('p',`${r.body.milestones?.length||0} milestones · ${r.body.tasks?.length||0} tasks`));const button=text('button','Open');button.onclick=()=>open(r);card.append(button);root.append(card);}if(!list.length)root.append(text('p','No records in this collection.'));}
function syncFields(){field('title').value=active.body.title||'';field('summary').value=active.body.summary||'';field('status').value=active.body.status||'';field('targetDate').value=active.body.targetDate||'';field('json').value=JSON.stringify(active.body,null,2);}
function open(row){active=structuredClone(row);syncFields();$('#archive').hidden=!row.revision;$('#archive').textContent=row.archived?'Restore':'Archive';$('#edit-error').textContent='';dialog.showModal();}
function logout(){api.signOut();++loadVersion;rows=[];workspace=null;active=null;timelineAccess=false;fieldAccess=false;closeField();if(dialog.open)dialog.close();edit.reset();$('#records').replaceChildren();$('#workspace').replaceChildren();app.hidden=true;if(roadmap){roadmap.removeAttribute('src');roadmap.hidden=true;manager.hidden=false;document.body.classList.remove('signed-in');}login.hidden=false;login.reset();register.reset();status('Signed out.');}
login.onsubmit=async e=>{e.preventDefault();const button=login.querySelector('button[type=submit]')||login.querySelector('button');button.disabled=true;try{await api.signIn(login.elements.email.value,login.elements.password.value);const workspaces=await api.workspaces();$('#workspace').replaceChildren();for(const w of workspaces){const o=text('option',w.name);o.value=w.id;$('#workspace').append(o);}if(!workspaces.length){logout();status('No workspace membership yet. Contact the workspace owner.');return;}workspace=workspaces[0].id;finishCredentialForm(login);app.hidden=false;document.body.classList.add('signed-in');showRoadmap();await load();}catch(e){logout();status(e.message);}finally{button.disabled=false;}};
const loginObserver=new MutationObserver(()=>{forgot.hidden=login.hidden;});
loginObserver.observe(login,{attributes:true,attributeFilter:['hidden']});
async function enterWorkspace(){
  if(accountsEnabled){
    [timelineAccess,fieldAccess]=await Promise.all([api.hasAppAccess('timeline'),api.hasAppAccess('field')]);
    await api.ensureWorkspace();
  }else timelineAccess=true;
  const memberships=await api.workspaces();
  if(!memberships.length)throw Error('No workspace membership yet. Contact the workspace owner.');
  $('#workspace').replaceChildren();
  for(const w of memberships){const option=text('option',w.name);option.value=w.id;$('#workspace').append(option);}
  workspace=memberships[0].id;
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
$('#logout').onclick=()=>{logout();signedIn=false;renderRoute();};$('#refresh').onclick=()=>load().catch(e=>status(e.message));$('#workspace').onchange=()=>{closeField();workspace=$('#workspace').value;rows=[];if(roadmap)roadmap.src='/roadmap.html';render();load().catch(e=>status(e.message));};for(const id of ['collection','search','archived'])$('#'+id).oninput=render;
$('#new').onclick=()=>{const id=crypto.randomUUID();open({document_id:id,collection:$('#collection').value,revision:0,body:{id,title:'',summary:'',status:'planned'}});};
$('#cancel').onclick=()=>dialog.close();$('#apply-json').onclick=()=>{try{const body=JSON.parse(field('json').value);if(!body||Array.isArray(body)||body.id!==active.document_id)throw Error('Document ID must not change');active.body=body;syncFields();$('#edit-error').textContent='';}catch(e){$('#edit-error').textContent=e.message;}};
async function save(archive){const buttons=[...edit.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{const body={...active.body,title:field('title').value.trim(),summary:field('summary').value,status:field('status').value,targetDate:field('targetDate').value||null};if(!body.title)throw Error('Title is required');await api.save(workspace,{...active,body,archived:archive});dialog.close();await load();}catch(e){$('#edit-error').textContent=e.message;status(e.message);}finally{buttons.forEach(b=>b.disabled=false);}}
edit.onsubmit=e=>{e.preventDefault();save(active.archived??false);};$('#archive').onclick=()=>save(!active.archived);
if(api&&!recoveryToken){
  const button=login.querySelector('button[type=submit]');button.disabled=true;
  try{if(await api.restoreSession())await enterWorkspace();}
  catch(error){logout();signedIn=false;renderRoute();status('Please sign in again.');}
  finally{button.disabled=false;}
}
if(api&&accountsEnabled){try{remoteCatalog=await api.getCatalog();if(!plans.hidden)renderPlans();if(!home.hidden)renderHome();}catch{status('The Orbit catalog is temporarily unavailable.');}}

