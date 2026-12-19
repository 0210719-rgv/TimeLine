export const deviceFields = [['name','Name'],['category','Category'],['type','Type'],['priority','Priority'],['status','Availability'],['measures','What it measures'],['use','How to use'],['comparison','Comparison / limitations'],['frequency','Frequency'],['notes','Notes'],['photoUrl','Photo reference']];
export const availability = ['Have / available','Need / pending','Research later','Optional'];
export const priorities = ['High','Medium','Low'];
export function deviceRows(rows) {
  return rows.filter(r=>!r.archived&&r.body?.kind==='measurement-map-item'&&r.body.item&&typeof r.body.item.name==='string');
}
export function parseInventory(raw) {
  if (!raw || !Array.isArray(raw.items) || !raw.items.length || raw.items.length>500) throw Error('Choose a Measurement Map JSON backup (1–500 items).');
  const seen=new Set();
  return raw.items.map(item=>{
    if (!item||typeof item.id!=='string'||!item.id.trim()||item.id.length>196||seen.has(item.id)||typeof item.name!=='string'||!item.name.trim()||typeof item.status!=='string') throw Error('Invalid or duplicate inventory item.');
    seen.add(item.id);
    if (JSON.stringify(item).length>11000000) throw Error('An inventory item exceeds the storage limit.');
    return {document_id:'map-'+item.id,revision:0,body:{kind:'measurement-map-item',item}};
  });
}
export function inventoryFilter(rows,{search='',category='',priority='',status=''}={}) {
  const q=search.trim().toLowerCase();
  return deviceRows(rows).filter(({body:{item:i}})=>(!category||i.category===category)&&(!priority||i.priority===priority)&&(!status||i.status===status)&&(!q||[i.name,i.category,i.type,i.measures,i.use,i.comparison,i.frequency,i.notes,...(Array.isArray(i.deviceOptions)?i.deviceOptions.map(o=>o?.name):[])].some(v=>String(v??'').toLowerCase().includes(q))));
}
export function imageSource(item) {
  return [item.photo,item.photoUrl].find(v=>typeof v==='string'&&/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(v))||'';
}
export function externalUrl(value) {
  try { const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''; } catch{return '';}
}
export function editDevice(item,edits) {
  const out={...item};
  for(const [key] of deviceFields) if(Object.hasOwn(edits,key))out[key]=String(edits[key]??'').trim();
  if(!out.name||!out.status)throw Error('Name and availability are required.');
  if(Object.hasOwn(edits,'photo'))out.photo=edits.photo;
  return out;
}
export function backupSource(raw){return raw?.appState??raw?.app?.data??raw;}
export function researchDocuments(raw){
  const source=backupSource(raw),docs=[];
  if(typeof source?.planMarkdown==='string'&&source.planMarkdown.trim())docs.push({document_id:'legacy-plan',revision:0,body:{kind:'longevity-plan',markdown:source.planMarkdown}});
  if(source?.analyses&&Array.isArray(source.analyses.items)&&Array.isArray(source.analyses.categories))docs.push({document_id:'legacy-analyses',revision:0,body:{kind:'longevity-analyses',data:source.analyses}});
  return docs;
}
export function dailySeries(rows,key){
  return rows.filter(r=>!r.archived&&r.body?.kind==='personal-daily'&&typeof r.body.fields?.date==='string'&&typeof r.body.fields[key]==='number'&&Number.isFinite(r.body.fields[key])).map(r=>({date:r.body.fields.date,value:r.body.fields[key]})).sort((a,b)=>a.date.localeCompare(b.date));
}
const node=(tag,txt='',className='')=>{const n=document.createElement(tag);n.textContent=txt;if(className)n.className=className;return n;};
const button=(label,action)=>{const b=node('button',label);b.type='button';b.onclick=action;return b;};
const select=(label,values,initial='')=>{const wrap=node('label',label), input=node('select');for(const value of values){const o=node('option',value||'All');o.value=value;input.append(o);}input.value=initial;wrap.append(input);return {wrap,input};};
const field=(label,value,area=false)=>{const wrap=node('label',label),input=node(area?'textarea':'input');input.value=value??'';wrap.append(input);return {wrap,input};};
const link=(label,url)=>{const a=node('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;};
function download(name,obj){const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));const a=node('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function createInventory({getScope,save,reload}) {
  let rows=[],busy=false,ready=false,pending=[],generation=0,editing=null;
  const panel=node('section','','map-panel longevity-view'), heading=node('header','','map-heading'),title=node('div');
  title.append(node('h2','Measurement Map'),node('p','Devices, clinical studies, lab tests and functional measurements.'));
  const add=button('+ Add item',()=>openEditor());const refresh=button('Refresh',()=>reload());heading.append(title,add,refresh);
  const summary=node('div','','map-summary'),filters=node('div','','map-filters'),search=field('Search','');search.input.type='search';search.input.placeholder='Search device, test, notes…';
  const category=select('Category',['']),priority=select('Priority',['']),status=select('Availability',['']);
  filters.append(search.wrap,category.wrap,priority.wrap,status.wrap);
  const archivedToggle=node('input');archivedToggle.type='checkbox';const archivedLabel=node('label','Show archived');archivedLabel.prepend(archivedToggle);archivedToggle.oninput=render;filters.append(archivedLabel);
  const notice=node('p','','map-status');notice.setAttribute('role','status');
  const grid=node('div','','map-grid'),editor=node('form','','map-editor');editor.hidden=true;
  const data=node('details','','map-backup'),file=node('input');file.type='file';file.accept='.json,application/json';file.setAttribute('aria-label','Measurement Map backup');
  const importBtn=button('Import missing items',importItems), exportBtn=button('Export map',()=>{const items=deviceRows(rows).map(r=>r.body.item);download('measurement-map.json',{schemaVersion:1,items});});
  importBtn.disabled=true;data.append(node('summary','Import / export inventory'),node('p','Choose your original measurement-map.json file. Existing records and archived items are never overwritten.'),file,importBtn,exportBtn);
  panel.append(heading,summary,filters,notice,editor,grid,data);
  for(const input of [search.input,category.input,priority.input,status.input])input.addEventListener('input',render);
  const scope=()=>getScope();
  const current=(g,w)=>g===generation&&scope()===w&&!!w;
  function lock(v){busy=v;add.disabled=v||!ready;refresh.disabled=v;file.disabled=v||!ready;importBtn.disabled=v||!ready||!pending.length;exportBtn.disabled=v||!ready;for(const b of editor.querySelectorAll('button'))b.disabled=v;}
  function setOptions(input,values){const before=input.value;input.replaceChildren();for(const v of ['',...new Set(values.filter(Boolean))]){const o=node('option',v||'All');o.value=v;input.append(o);}input.value=Array.from(input.options).some(o=>o.value===before)?before:'';}
  function showMessage(s){notice.textContent=s;}
  function render(){
    const active=deviceRows(rows);
    summary.replaceChildren();for(const [label,count] of [['Total',active.length],['Available',active.filter(r=>r.body.item.status==='Have / available').length],['Pending',active.filter(r=>r.body.item.status==='Need / pending').length]]){const tile=node('div','','map-stat');tile.append(node('span',label),node('strong',ready?String(count):'—'));summary.append(tile);}
    grid.replaceChildren();
    if(!ready){grid.append(node('p','Inventory has not loaded. Refresh to retry.','map-empty'));return;}
    const filter={search:search.input.value,category:category.input.value,priority:priority.input.value,status:status.input.value};const found=inventoryFilter(rows,filter);if(archivedToggle.checked)found.push(...rows.filter(r=>r.archived&&inventoryFilter([{...r,archived:false}],filter).length));
    if(!found.length){grid.append(node('p',active.length?'No items match these filters.':'No inventory items yet. Import your original backup below.','map-empty'));return;}
    for(const row of found)grid.append(card(row));
  }
  function card(row){
    const item=row.body.item,el=node('article','','map-card'),photo=node('div','','map-photo'),source=imageSource(item);
    if(source){const img=node('img');img.src=source;img.alt=item.name;img.loading='lazy';img.onerror=()=>photo.replaceChildren(node('span','No preview'));photo.append(img);}else{photo.append(node('span',item.type||'Measurement'),node('strong',item.name));}
    const content=node('div','','map-card-content'),meta=node('div','','map-meta');
    meta.append(node('span',item.category||'Uncategorized'),node('span',item.priority||'No priority'));
    const state=node('span',item.status||'Unknown','map-availability');state.dataset.available=String(item.status==='Have / available');
    content.append(meta,node('h3',item.name),state);
    const info=node('div','','map-info'),tabs=node('div','','map-info-tabs'),detail=node('div','','map-info-detail');
    const sections=[['Measures','measures'],['How to use','use'],['Compare','comparison'],['Frequency','frequency'],['Notes','notes']];
    function setInfo(key){for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.key===key));detail.textContent=item[key]||'No information recorded.';}
    for(const [label,key] of sections){const b=button(label,()=>setInfo(key));b.dataset.key=key;tabs.append(b);}info.append(tabs,detail);setInfo('measures');content.append(info);
    if(Array.isArray(item.deviceOptions)&&item.deviceOptions.length){const details=node('details','','map-options');details.append(node('summary',item.deviceOptions.length+' device options'));for(const option of item.deviceOptions){if(!option||typeof option!=='object')continue;const o=node('article','','map-option');o.append(node('strong',String(option.name||'Option')+(option.selected?' · Selected':'')));for(const key of ['cost','currency','quality','accuracy','ease','dataExport','availability','privacy','notes'])if(option[key]!==undefined&&option[key]!==null&&option[key]!=='')o.append(node('p',key+': '+String(option[key])));for(const [key,label] of [['url','Product details'],['imageSearchUrl','Image reference']]){const u=externalUrl(option[key]);if(u)o.append(link(label,u));}details.append(o);}content.append(details);}
    const ref=externalUrl(item.photoUrl);if(ref&&!source)content.append(link('Open photo reference',ref));
    if(row.archived)content.append(node('p','Archived'),button('Restore item',()=>persist({...row,archived:false})));else content.append(button('Edit item',()=>openEditor(row)));el.append(photo,content);return el;
  }
  function openEditor(row=null){
    if(!ready||busy||!scope())return;
    editing=row;const item=row?.body.item||{id:crypto.randomUUID(),status:availability[1],priority:'Medium',type:'Device'};editor.replaceChildren(node('h3',row?'Edit '+item.name:'Add measurement item'));editor.hidden=false;
    const fields={};for(const [key,label] of deviceFields){let f;if(key==='status'||key==='priority'){const vals=key==='status'?availability:priorities;f=select(label,[...new Set([...vals,item[key]].filter(Boolean))],item[key]);}else f=field(label,item[key],['measures','use','comparison','frequency','notes'].includes(key));fields[key]=f.input;editor.append(f.wrap);}
    const optionSection=node('details','','map-option-editor');optionSection.append(node('summary','Edit device options'));const optionFields=['name','cost','currency','quality','accuracy','ease','dataExport','availability','privacy','notes','url','imageSearchUrl'];const options=Array.isArray(item.deviceOptions)?structuredClone(item.deviceOptions):[];
    const optionRows=node('div');function drawOptions(){optionRows.replaceChildren();options.forEach((option,index)=>{const box=node('article','','map-option');box.append(node('h4','Option '+(index+1)));for(const key of optionFields){const f=field(key,option[key],key==='notes');f.input.oninput=()=>{option[key]=key==='cost'&&typeof option[key]==='number'&&f.input.value!==''&&Number.isFinite(Number(f.input.value))?Number(f.input.value):f.input.value;};box.append(f.wrap);}const selected=node('input');selected.type='checkbox';selected.checked=!!option.selected;selected.onchange=()=>{option.selected=selected.checked;};const selectedLabel=node('label','Selected');selectedLabel.prepend(selected);box.append(selectedLabel,button('Remove option',()=>{options.splice(index,1);drawOptions();}));optionRows.append(box);});}
    optionSection.append(optionRows,button('+ Add option',()=>{options.push({id:crypto.randomUUID(),name:'',selected:false});drawOptions();}));drawOptions();editor.append(optionSection);
    let photoEdit;const photoFile=node('input');photoFile.type='file';photoFile.accept='image/png,image/jpeg,image/webp,image/gif';const photoLabel=node('label','Replace photo');photoLabel.append(photoFile);editor.append(photoLabel);photoFile.onchange=()=>{const f=photoFile.files[0],g=generation,w=scope();if(!f)return;if(f.size>4000000||!/^image\/(png|jpeg|webp|gif)$/.test(f.type)){showMessage('Choose a PNG, JPEG, WebP or GIF under 4 MB.');photoFile.value='';return;}const reader=new FileReader();reader.onload=()=>{if(current(g,w)&&editing===row)photoEdit=reader.result;};reader.readAsDataURL(f);};
    const controls=node('div','','map-actions'),submit=node('button','Save item');submit.type='submit';controls.append(submit,button('Cancel',closeEditor));if(row)controls.append(button('Archive',async()=>{if(!confirm('Archive this inventory item?'))return;await persist({...row,archived:true});}));editor.append(controls);
    editor.onsubmit=async e=>{e.preventDefault();if(busy)return;try{const edits=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]));if(photoEdit!==undefined)edits.photo=photoEdit;const updated=editDevice(item,edits);if(options.some(o=>!String(o.name||'').trim()))throw Error('Each device option needs a name.');if(Object.hasOwn(item,'deviceOptions')||options.length)updated.deviceOptions=options;await persist({document_id:row?.document_id||'map-'+item.id,revision:row?.revision??0,body:{...row?.body,kind:'measurement-map-item',item:updated}});}catch(e){showMessage(e.message);}};
    editor.scrollIntoView({block:'start',behavior:'smooth'});
  }
  function closeEditor(){editing=null;editor.hidden=true;editor.replaceChildren();editor.onsubmit=null;}
  async function persist(row){const w=scope(),g=generation;if(!w||busy||!ready)return;lock(true);try{await save(w,row);if(!current(g,w))return;closeEditor();showMessage('Saved to Orbit.');await reload();}catch{if(current(g,w))showMessage('Could not confirm save. Your draft remains; refresh before retrying.');}finally{if(current(g,w))lock(false);}}
  file.onchange=async()=>{pending=[];lock(false);const f=file.files[0],w=scope(),g=generation;if(!f)return;try{if(f.size>30000000)throw Error('Backup exceeds 30 MB.');const records=parseInventory(JSON.parse(await f.text()));if(!current(g,w)||file.files[0]!==f)return;pending=records;showMessage(records.length+' items ready. Import adds missing items only.');}catch(e){if(current(g,w))showMessage(e.message);}finally{if(current(g,w))lock(false);}};
  async function importItems(){const w=scope(),g=generation;if(!w||busy||!ready||!pending.length)return;lock(true);let added=0,skipped=0;const known=new Set(rows.map(r=>r.document_id));try{for(const r of pending){if(!current(g,w))return;if(known.has(r.document_id)){skipped++;continue;}await save(w,r);known.add(r.document_id);added++;}if(current(g,w)){pending=[];file.value='';showMessage(added+' imported · '+skipped+' already present.');await reload();}}catch{if(current(g,w))showMessage('Import stopped after '+added+' items. Refresh, then retry the backup.');}finally{if(current(g,w))lock(false);}}
  return {panel,setRows(newRows){rows=newRows;ready=true;for(const [input,key] of [[category.input,'category'],[priority.input,'priority'],[status.input,'status']])setOptions(input,deviceRows(rows).map(r=>r.body.item[key]));lock(busy);render();},clear(){generation++;rows=[];pending=[];busy=false;ready=false;file.value='';search.input.value='';archivedToggle.checked=false;for(const el of [category.input,priority.input,status.input])setOptions(el,[]);showMessage('');closeEditor();lock(false);render();},error(){ready=false;lock(false);showMessage('Could not load private inventory. Refresh to retry.');render();}};
}
export function createDashboard(navigate) {
  const panel=node('section','','longevity-dashboard');let records=[],analyses=[];
  function render(){
    panel.replaceChildren();const cards=node('div','','longevity-dashboard-counts');
    for(const [kind,title] of [['daily','Daily logs'],['food','Food entries'],['measurement','Measurements'],['recipe','Recipe experiments']]){
      const b=button('',()=>navigate(kind));b.className='longevity-counter';b.append(node('span',title),node('strong',String(records.filter(r=>!r.archived&&r.body?.kind==='personal-'+kind).length)));cards.append(b);
    }
    const analysis=button('',()=>navigate('analyses'));analysis.className='longevity-counter';analysis.append(node('span','Analyses done'),node('strong',analyses.filter(x=>x.status==='done').length+' / '+analyses.length));cards.append(analysis);panel.append(cards);
    const charts=node('div','','longevity-charts');
    for(const [label,keys] of [['Weight trend',['weight']],['Sleep hours',['sleepHours']],['Energy vs Stress',['energy','stress']],['Pain trend',['pain']]]){
      const chart=node('article','','longevity-chart');chart.append(node('h3',label));const series=keys.map(key=>dailySeries(records,key));if(!series.some(s=>s.length)){chart.append(node('p','No recorded values yet.','map-empty'));}else{
        const canvas=node('canvas');canvas.width=640;canvas.height=220;canvas.setAttribute('role','img');canvas.setAttribute('aria-label',label+' recorded values: '+series.map((s,i)=>keys[i]+': '+s.map(p=>p.date+' '+p.value).join(', ')).join('; '));chart.append(canvas);const ctx=canvas.getContext('2d');const all=series.flat();const low=Math.min(...all.map(p=>p.value)),high=Math.max(...all.map(p=>p.value)),dates=[...new Set(all.map(p=>p.date))].sort(),span=high-low||1;ctx.font='13px system-ui';ctx.fillStyle='#a5b3ca';ctx.strokeStyle='#354258';for(let i=0;i<4;i++){const y=26+i*49;ctx.beginPath();ctx.moveTo(48,y);ctx.lineTo(618,y);ctx.stroke();ctx.fillText((high-(high-low)*i/3).toFixed(1),4,y+4);}
        for(let i=0;i<series.length;i++){const pts=series[i].map(p=>[48+(dates.length===1?280:dates.indexOf(p.date)*570/(dates.length-1)),26+((high-p.value)/span)*147]);ctx.strokeStyle=ctx.fillStyle=['#83b2ff','#f0a66b'][i];ctx.lineWidth=3;ctx.beginPath();pts.forEach(([x,y],j)=>j?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();for(const [x,y] of pts){ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();}}
        ctx.fillStyle='#a5b3ca';ctx.fillText(dates[0],48,207);if(dates.length>1)ctx.fillText(dates.at(-1),535,207);chart.append(node('p',keys.join(' · '),'map-status'));
      }charts.append(chart);
    }panel.append(charts);
  }
  return {panel,setRows(rows){records=rows;analyses=rows.find(r=>!r.archived&&r.body?.kind==='longevity-analyses')?.body.data?.items||[];render();},clear(){records=[];analyses=[];render();}};
}
export function createResearch({getScope,save,reload}){
  const plan=node('section','','longevity-view research-panel'),analyses=node('section','','longevity-view research-panel');
  let rows=[],generation=0,busy=false,ready=false,planRow=null,analysisRow=null;
  const planEditor=node('textarea');planEditor.rows=14;planEditor.setAttribute('aria-label','Plan Markdown');
  const planPreview=node('article','','plan-preview'),planStatus=node('p','','map-status');planStatus.setAttribute('role','status');
  const savePlan=button('Save plan',async()=>{if(!ready)return;await persist({document_id:planRow?.document_id||'legacy-plan',revision:planRow?.revision??0,body:{...planRow?.body,kind:'longevity-plan',markdown:planEditor.value}},planStatus);});
  plan.append(node('h2','Plan files'),node('p','Your research plan, stored privately in Orbit.'),planEditor,savePlan,planStatus,node('h3','Preview'),planPreview);function preview(){planPreview.replaceChildren();for(const line of planEditor.value.split('\n')){const heading=line.match(/^(#{1,6})\s+(.*)$/);if(heading)planPreview.append(node('h'+Math.min(heading[1].length+1,6),heading[2]));else if(line.trim())planPreview.append(node('p',line));}}planEditor.oninput=preview;
  const filters=node('div','','map-filters'),search=field('Search',''),status=select('Status',['','pending','in_progress','done','discarded']),priority=select('Priority',['','high','medium','low','none']),category=select('Category',['']);
  filters.append(search.wrap,status.wrap,priority.wrap,category.wrap);const counts=node('div','','map-summary'),list=node('div','','research-list'),analysisStatus=node('p','','map-status');analysisStatus.setAttribute('role','status');
  analyses.append(node('h2','Analyses to track'),counts,filters,analysisStatus,list);
  for(const input of [search.input,status.input,priority.input,category.input])input.oninput=renderAnalyses;
  function renderAnalyses(){
    const data=analysisRow?.body.data,items=Array.isArray(data?.items)?data.items:[],categories=Array.isArray(data?.categories)?data.categories:[];
    counts.replaceChildren();for(const key of ['pending','in_progress','done','discarded']){const s=node('div','','map-stat');s.append(node('span',key.replace('_',' ')),node('strong',String(items.filter(x=>x.status===key).length)));counts.append(s);}
    const before=category.input.value;category.input.replaceChildren();for(const value of ['',...categories.map(c=>String(c.id||c.code||c.name||'')).filter(Boolean)]){const opt=node('option',value?String(categories.find(c=>String(c.id||c.code||c.name)===value)?.name||value):'All');opt.value=value;category.input.append(opt);}category.input.value=Array.from(category.input.options).some(o=>o.value===before)?before:'';
    list.replaceChildren();
    if(!ready||!items.length){list.append(node('p',ready?'Import the original personal backup in Data & Sync to recover your analyses.':'Analyses have not loaded.','map-empty'));return;}
    const q=search.input.value.toLowerCase();items.forEach((item,index)=>{
      const cat=String(item.categoryId||item.category||item.categoryCode||'');if(category.input.value&&category.input.value!==cat||status.input.value&&status.input.value!==item.status||priority.input.value&&priority.input.value!==(item.priority||'none')||q&&!JSON.stringify(item).toLowerCase().includes(q))return;
      const card=node('details','','research-item');card.append(node('summary',String(item.name||item.title||'Analysis')+' · '+String(item.status||'pending')));
      const st=select('Status',['pending','in_progress','done','discarded'],item.status||'pending'),pr=select('Priority',['none','low','medium','high'],item.priority||'none'),date=field('Target date',item.targetDate||'');date.input.type='date';const notes=field('Notes',item.notes||'',true);
      card.append(st.wrap,pr.wrap,date.wrap,notes.wrap);
      if(Array.isArray(item.results)&&item.results.length){const results=node('details');results.append(node('summary','Result history ('+item.results.length+')'),node('pre',JSON.stringify(item.results,null,2),'plan-preview'));card.append(results);}
      card.append(button('Save analysis',async()=>{if(!ready||busy)return;const modified=structuredClone(data);modified.items[index]={...item,status:st.input.value,priority:pr.input.value,targetDate:date.input.value,notes:notes.input.value};await persist({...analysisRow,body:{...analysisRow.body,data:modified}},analysisStatus);}));list.append(card);
    });if(!list.children.length)list.append(node('p','No analyses match the filters.'));
  }
  async function persist(row,feedback){const w=getScope(),g=generation;if(!w||busy||!ready)return;busy=true;savePlan.disabled=true;try{await save(w,row);if(g!==generation||getScope()!==w)return;feedback.textContent='Saved to Orbit.';await reload();}catch{if(g===generation&&getScope()===w)feedback.textContent='Save was not confirmed. Refresh before retrying.';}finally{if(g===generation&&getScope()===w){busy=false;savePlan.disabled=!ready;}}}
  return {plan,analyses,setRows(newRows){rows=newRows;ready=true;const next=rows.find(r=>!r.archived&&r.body?.kind==='longevity-plan');if(!planRow||next?.revision!==planRow.revision||next?.document_id!==planRow.document_id){planEditor.value=next?.body.markdown||'';preview();}planRow=next;analysisRow=rows.find(r=>!r.archived&&r.body?.kind==='longevity-analyses');savePlan.disabled=busy;renderAnalyses();},clear(){generation++;rows=[];ready=false;busy=false;planRow=null;analysisRow=null;planEditor.value='';planPreview.textContent='';planStatus.textContent='';analysisStatus.textContent='';search.input.value='';status.input.value='';priority.input.value='';category.input.value='';savePlan.disabled=true;renderAnalyses();},error(){ready=false;savePlan.disabled=true;planStatus.textContent='Could not load private plan.';analysisStatus.textContent='Could not load private analyses.';}};
}
