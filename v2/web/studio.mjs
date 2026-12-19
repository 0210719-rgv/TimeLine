import {topics,equipment} from './catalogue.mjs';
import {deviceRows,parseInventory} from './longevity.mjs';

export function catalogueRow(){
  const categories=topics.map(({code,name,description})=>({id:code,code,name,description}));
  const items=topics.flatMap(c=>c.items.map((x,i)=>({...x,id:c.code+'-'+i,categoryId:c.code,status:'pending',priority:'none'})));
  return {document_id:'legacy-analyses',revision:0,body:{kind:'longevity-analyses',data:{categories,items}}};
}

export function profileSource(raw,id){
  if(!raw?.profileData)return raw;
  if(!id||!Object.hasOwn(raw.profileData,id))throw Error('Select your profile first.');
  const data=raw.profileData[id];
  if(!data||typeof data!=='object')throw Error('Invalid profile.');
  return {appState:data};
}

const metrics={
  BodyMass:['Weight','kg'], RestingHeartRate:['Resting pulse','count/min'],
  HeartRateVariabilitySDNN:['HRV','ms'], OxygenSaturation:['Oxygen saturation','%'],
  RespiratoryRate:['Breathing rate','count/min'],BodyFatPercentage:['Body fat','%'],
  VO2Max:['Cardio fitness','mL/min·kg'], WalkingHeartRateAverage:['Walking pulse','count/min']
};
// Keep only the last observation per local day and metric. Never sum overlapping sources.
export async function healthDays(file,current=()=>true){
  const days=new Map(), reader=file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let buffer='',closed=false;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(!current())throw Error('Import cancelled.');
      if(done)break;
      buffer+=value;
      if(buffer.includes('</HealthData>'))closed=true;
      const end=buffer.lastIndexOf('>');
      if(end<0){if(buffer.length>1000000)throw Error('Choose an unzipped Apple Health XML file.');continue;}
      for(const [record,attrs] of buffer.slice(0,end+1).matchAll(/<Record\s+([^>]+)>/g)){
        const key=attrs.match(/\btype="HKQuantityTypeIdentifier(\w+)"/)?.[1];
        if(!Object.hasOwn(metrics,key))continue;
        const attr=name=>attrs.match(new RegExp('\\b'+name+'="([^"]*)"'))?.[1]||'';
        const stamp=attr('startDate'),date=stamp.slice(0,10),source=attr('sourceName').slice(0,120);
        const timestamp=stamp.slice(0,10)+'T'+stamp.slice(11,19)+stamp.slice(20,23)+':'+stamp.slice(23);
        if(!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d [+-]\d{4}$/.test(stamp)||!Number.isFinite(Date.parse(timestamp)))continue;
        const raw=attr('value'),unit=attr('unit');
        if(!raw.trim()||!Number.isFinite(+raw)||+raw<0)continue;
        let n=+raw;
        if(key==='BodyMass'&&unit==='lb')n*=0.45359237;
        else if(unit!==metrics[key][1])continue;
        if(unit==='%'&&n<=1)n*=100;
        if(unit==='%'&&n>100)continue;
        const id='apple-'+date+'-'+key;
        if(!days.has(id)||Date.parse(timestamp)>Date.parse(days.get(id).timestamp))
          days.set(id,{id,date,timestamp,source,type:metrics[key][0],value:+n.toFixed(4),unit:metrics[key][1],raw,originalUnit:unit});
      }
      buffer=buffer.slice(end+1);
    }
  }finally{await reader.cancel();}
  if(!closed||!days.size)throw Error('No supported readings in a complete Apple Health export.xml.');
  return [...days.values()].sort((a,b)=>b.timestamp.localeCompare(a.timestamp));
}

export const signals={
  scale:'Weight','tape-measure':'Circumference','bp-monitor':'Blood pressure|Pulse',abpm:'Blood pressure|24-hour BP',
  'pulse-oximeter':'Oxygen saturation|Pulse',wearable:'Pulse|Steps|Sleep|HRV','chest-strap':'Pulse|HRV',
  glucometer:'Blood glucose',cgm:'Interstitial glucose',ecg:'Electrical activity|Pulse',
  'stress-test':'Exercise response|Pulse',cpet:'Oxygen uptake|Exercise response|Pulse',
  dexa:'Bone density|Body composition','sleep-study':'Sleep|Breathing|Oxygen saturation',
  'blood-panel':'Blood biomarkers','air-monitor':'CO₂|Air temperature|Humidity',
  thermometer:'Body temperature','kitchen-scale':'Food mass','grip-dynamometer':'Grip strength',
  'lux-meter':'Light',spirometer:'Airflow','rmr-test':'Resting metabolism','lactate-meter':'Lactate'
};
export function coverage(rows){
  const active=deviceRows(rows).map(r=>r.body.item);
  const list=equipment.filter(x=>!rows.some(r=>r.body?.item?.id===x.id||r.document_id==='map-'+x.id));
  const all=[...active,...list].map(x=>({...x,keys:(typeof x.signals==='string'?x.signals:(Object.hasOwn(signals,x.id)?signals[x.id]:'')).split('|').map(s=>s.trim()).filter(Boolean)}));
  const have=new Set(all.filter(x=>x.status==='Have / available').flatMap(x=>x.keys));
  return all.map(x=>({...x,extra:x.keys.filter(k=>!have.has(k)),shared:x.keys.filter(k=>have.has(k))}));
}

const el=(tag,t='',cls='')=>{const n=document.createElement(tag);n.textContent=t;n.className=cls;return n;};
const btn=(label,fn,cls='')=>{const b=el('button',label,cls);b.type='button';b.onclick=fn;return b;};
const input=(label,type='number')=>{const n=el('input');n.type=type;n.placeholder=label;n.setAttribute('aria-label',label);if(type==='number'){n.step='any';n.min='0';n.inputMode='decimal';}return n;};
const box=(...children)=>{const n=el('div','','ls-row');n.append(...children);return n;};
const note=t=>el('p',t,'ls-note');
const local=()=>new Date().toLocaleDateString('sv-SE');
const sites=[['Neck',45],['Chest',83],['Waist',125],['Hips',155],['Left upper arm',93,116],['Right upper arm',93,34],['Left thigh',192,94],['Right thigh',192,56]];
export function review(raw){
  const list=JSON.parse(raw)?.measurements;
  if(!Array.isArray(list)||!list.length||list.length>30)throw Error('Choose 1–30 readings.');
  return list.map(({date,type,value,unit})=>{
    if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
        !Number.isFinite(value)||[type,unit].some(s=>typeof s!=='string'||!s.trim()||s.length>90))throw Error('Check the date, label, number and unit of each reading.');
    return {date,type:type.trim(),value,unit:unit.trim(),notes:'Reviewed import'};
  });
}

export function createStudio({scope,save,reload,go}){
  const today=el('section','','ls-grid'),body=el('section','','ls-card'),devices=el('section','','ls-card'),
    sync=el('section','','ls-card'),notice=el('p','','ls-notice'),research=el('div','','ls-row');
  notice.setAttribute('role','status');
  let rows=[],epoch=0,ready=false,busy=false,part=0,selected='wearable',option=0,range=30,scan=0;
  const jump=(label,id)=>btn(label,()=>go(id),'ls-soft');
  research.append(jump('Analyses','analyses'),jump('Plan','plan'),jump('Experiments','recipe'),jump('Appointments','appointment'),jump('Import & export','data'));
  async function write(docs,message,after){
    const w=scope(),e=epoch;
    if(!w||!ready||busy||!docs.length)return;
    busy=true;let count=0;
    const current=()=>e===epoch&&scope()===w;
    try{
      for(const doc of docs){
        if(!current())return;
        notice.textContent='Saving '+(count+1)+' of '+docs.length+'…';
        await save(w,doc);count++;
      }
      if(!current())return;
      after?.();notice.textContent=message;
      await reload();
    }catch{
      if(current()){await reload();if(current())notice.textContent=count+' saved. Check the latest records and retry missing entries.';}
    }finally{if(e===epoch)busy=false;}
  }
  const personal=(fields,id=crypto.randomUUID())=>({document_id:id,revision:0,body:{kind:'personal-measurement',fields}});
  const readings=()=>rows.filter(r=>!r.archived&&r.body?.kind==='personal-measurement').map(r=>r.body.fields).filter(Boolean);
  function home(){
    today.replaceChildren();
    const quick=el('article','','ls-card'),daily=el('article','','ls-card');
    quick.append(el('small',new Date().toLocaleDateString('en-IE',{weekday:'long',day:'numeric',month:'long'}).toUpperCase()),el('h2','Today'));
    const logged=rows.filter(r=>!r.archived&&r.body?.kind?.startsWith('personal-')&&[r.body.fields?.date,r.body.fields?.day].includes(local()));
    const count=new Set(readings().filter(x=>x.date===local()&&sites.some(([s])=>s===x.type)&&x.unit==='cm').map(x=>x.type)).size;
    quick.append(note(logged.length+' dated records today · '+count+' of 8 body sites recorded'));
    const bar=el('progress');bar.max=8;bar.value=count;bar.setAttribute('aria-label','Body sites today');
    quick.append(bar,box(jump(count?'Continue measurements':'Start measurements','body'),jump('Daily log','daily'),jump('Meal','food'),jump('Journal','journal')));
    const pick=el('select'),value=input('Reading'),form=el('form','','ls-row');
    pick.setAttribute('aria-label','Quick measurement');
    const choices=[['Weight','kg'],['Waist','cm'],['Sleep','h'],['Resting pulse','bpm'],['Steps','steps'],['Energy','/10'],['Stress','/10']];
    choices.forEach(([k,u],i)=>pick.add(new Option(k+' · '+u,i)));
    const submit=btn('Save');submit.type='submit';value.required=true;
    pick.onchange=()=>{value.value='';value.max=([5,6].includes(+pick.value)?10:+pick.value===2?24:1e8);value.step=+pick.value===4?'1':'any';};pick.onchange();
    form.append(pick,value,submit);
    form.onsubmit=e=>{
      e.preventDefault();const [type,unit]=choices[pick.value],n=value.valueAsNumber;
      if(!Number.isFinite(n)||(n===0&&[0,1,3].includes(+pick.value)))return notice.textContent='Check the reading.';
      const key=['weight',null,'sleepHours',null,'steps','energy','stress'][pick.value],time=new Date().toISOString();
      const doc=key?{document_id:crypto.randomUUID(),revision:0,body:{kind:'personal-daily',fields:{date:local(),[key]:n,notes:'Manual · '+time+' · '+unit}}}:personal({type,unit,date:local(),value:n,notes:'Manual · '+time});
      write([doc],type+' saved.');
    };
    daily.append(el('small','QUICK ENTRY'),el('h2','Log a reading'),form,box(jump('Measurement history','measurement'),jump('Apple Health & backups','data')));
    const reviewBox=el('details'),draft=el('textarea'),summary=el('div');
    draft.setAttribute('aria-label','Paste prepared measurements');draft.maxLength=30000;
    draft.placeholder='Paste the JSON from your assistant';
    draft.oninput=()=>summary.replaceChildren();
    reviewBox.append(el('summary','Review readings'),note('Ask the Orbit connector for the Longevity import format. Paste the prepared JSON below.'),draft,btn('Preview',()=>{
      summary.replaceChildren();
      try{
        const known=new Set(readings().map(r=>JSON.stringify([r.date,r.type,r.value,r.unit])));
        const docs=[];
        for(const x of review(draft.value)){
          const key=JSON.stringify([x.date,x.type,x.value,x.unit]);
          summary.append(note(x.date+' · '+x.type+' · '+x.value+' '+x.unit+(known.has(key)?' · duplicate skipped':'')));
          if(!known.has(key))docs.push(personal(x));
          known.add(key);
        }
        if(docs.length)summary.append(btn('Save '+docs.length+' readings',()=>write(docs,'Reviewed readings saved.')));
      }catch{summary.append(note('Expected 1–30 readings with a date, type, numeric value and unit.'));}
    }),summary);
    daily.append(reviewBox);
    today.append(quick,daily);
    const latest=readings().filter(x=>x.type&&x.date&&Number.isFinite(x.value)).sort((a,b)=>String(b.date).localeCompare(a.date));
    if(latest.length){
      const recent=el('article','','ls-card ls-recent');recent.append(el('small','LATEST MEASUREMENTS'));
      const types=new Set();
      for(const r of latest){
        const key=r.type+' · '+(r.unit||'');
        if(types.has(key))continue;
        types.add(key);
        const cell=el('div');cell.append(note(r.type),el('strong',r.value+' '+(r.unit||'')),note(r.date));recent.append(cell);
        if(types.size===6)break;
      }
      today.append(recent);
    }
  }
  function guide(){
    body.replaceChildren();
    const figure=el('div','','ls-figure');
    figure.innerHTML='<svg viewBox="0 0 150 330" aria-hidden="true"><path fill="#294776" stroke="#729ad0" stroke-width="1.6" d="M75 5 C49 5 58 36 66 40 L65 49 40 59 Q30 63 28 91 L11 161 Q9 179 21 175 L47 96 Q56 118 45 145 Q36 163 49 225 L53 303 43 315 Q42 323 65 320 L75 180 85 320 Q108 323 107 315 L97 303 101 225 Q114 163 105 145 Q94 118 103 96 L129 175 Q141 179 139 161 L122 91 Q120 63 110 59 L85 49 84 40 C92 36 101 5 75 5Z"/></svg>';
    const menu=el('div','','ls-sites'),detail=el('div'),[name,y,x]=sites[part],history=readings().filter(r=>r.type===name&&r.unit==='cm').sort((a,b)=>String(b.date).localeCompare(a.date));
    const band=el('span','','ls-band');band.style.top=y/330*100+'%';band.style.left=(x||75)/150*100+'%';band.style.width=x?'17%':part===0?'22%':'49%';figure.append(band);
    sites.forEach(([label],i)=>{
      const done=readings().some(r=>r.date===local()&&r.type===label&&r.unit==='cm');
      const b=btn((done?'✓ ':'')+label,()=>{part=i;guide();},'ls-soft');b.setAttribute('aria-pressed',String(i===part));menu.append(b);
    });
    const v=input('Centimetres'),form=el('form','','ls-row'),next=btn('Save & next');next.type='submit';v.min='0.01';v.required=true;
    form.append(v,next);
    form.onsubmit=e=>{
      e.preventDefault();const start=part;
      write([personal({date:local(),type:name,value:v.valueAsNumber,unit:'cm',notes:'Tape · manual · '+new Date().toISOString()})],name+' saved in cm.',()=>{
        const missing=sites.map((_,i)=>(i+start+1)%sites.length).find(i=>i!==start&&!readings().some(r=>r.date===local()&&r.type===sites[i][0]&&r.unit==='cm'));
        part=missing??0;if(missing===undefined)notice.textContent='All eight sites recorded today.';
      });
    };
    detail.append(el('small','TAPE SESSION   /   '+(part+1)+' OF 8'),el('h2',name),note('Front view · your left is on the right. Use the same reference point each time.'),menu,form,note('Manual entry in cm · Bluetooth is not connected.'),jump('All measurements','measurement'));
    if(history.length){detail.append(el('h3','Recent readings'));history.slice(0,4).forEach(r=>detail.append(note(r.date+' · '+r.value+' cm')));}
    const layout=el('div','','ls-guide');layout.append(figure,detail);body.append(layout);
  }
  function compare(){
    devices.replaceChildren();
    const all=coverage(rows),own=all.filter(i=>i.status==='Have / available'),covered=new Set(own.flatMap(i=>i.keys));
    const item=all.find(i=>i.id===selected)||all[0];
    devices.append(el('small','MEASUREMENT COVERAGE'),el('h2',own.length+' available · '+covered.size+' signals covered'),note('Typical capabilities by category. Verify the exact model, accuracy and export support. Estimates are historical, not live prices.'));
    if(!item)return;
    const selector=el('select');selector.setAttribute('aria-label','Compare device');
    all.forEach(i=>selector.add(new Option(i.name+' · '+(own.includes(i)?'Owned':i.extra.length+' new'),i.id,false,i===item)));
    selector.onchange=()=>{selected=selector.value;option=0;compare();};
    const row=rows.find(r=>r.body?.item?.id===item.id);
    const update=changes=>{
      const {keys,extra,shared,...original}=item;
      const next={...original,...changes};
      return write([row?{...row,body:{...row.body,item:next}}:parseInventory({items:[next]})[0]],'Device updated.');
    };
    devices.append(box(selector,btn(own.includes(item)?'Mark as needed':'Mark as owned',()=>update({status:own.includes(item)?'Need / pending':'Have / available'}))));
    const others=new Set(own.filter(o=>o.id!==item.id).flatMap(o=>o.keys));
    devices.append(note('Adds  ·  '+(item.keys.filter(k=>!others.has(k)).join(', ')||'—')),note('Overlap  ·  '+(item.keys.filter(k=>others.has(k)).join(', ')||'—')));
    const options=item.deviceOptions||[],pick=el('select');pick.setAttribute('aria-label','Model and price reference');
    if(!options[option])option=0;
    options.forEach((o,i)=>pick.add(new Option(o.name+(o.cost?' · '+(o.currency||'')+o.cost+' estimate':''),i,false,i===option)));
    pick.onchange=()=>{option=+pick.value;compare();};
    const model=options[option];
    if(model){
      const price=input('Price EUR'),target=input('Target EUR'),shop=input('Seller','text'),history=model.quotes||[];
      price.min='0.01';target.min='0.01';price.required=shop.required=true;shop.maxLength=100;target.value=model.targetEUR||'';
      const form=el('form','','ls-row'),add=btn('Log price');add.type='submit';form.append(price,shop,target,add);
      form.onsubmit=e=>{
        e.preventDefault();if(!shop.value.trim())return;
        const copy=structuredClone(options);copy[option].targetEUR=target.valueAsNumber||null;
        copy[option].quotes=[{date:local(),seller:shop.value.trim(),eur:price.valueAsNumber},...history];update({deviceOptions:copy});
      };
      devices.append(el('h3','Price history'),pick,form);
      if(history.length){
        const lowest=Math.min(...history.map(q=>q.eur));
        devices.append(note('Lowest €'+lowest+(model.targetEUR?' · Target €'+model.targetEUR:'')+(history[0].eur<=model.targetEUR?' · Target reached':'')+(history[1]&&history[1].eur>history[0].eur?' · Down €'+(history[1].eur-history[0].eur).toFixed(2):'')));
        for(const q of history.slice(0,5))devices.append(note(q.date+' · '+q.seller+' · €'+q.eur));
      }
    }
    const budget=input('Budget EUR'),matches=el('div');
    const shortlist=el('details');shortlist.append(el('summary','Find options within budget'),budget,matches);
    budget.oninput=()=>{
      matches.replaceChildren();
      if(!(budget.valueAsNumber>0))return;
      const candidates=all.filter(d=>!own.includes(d)&&d.extra.length).flatMap(d=>(d.deviceOptions||[]).map((o,i)=>({
        d,i,o,price:o.quotes?.[0]?.eur??(['€','EUR'].includes(o.currency)?Number(o.cost):NaN)
      }))).filter(x=>x.price>0&&x.price<=budget.valueAsNumber).sort((a,b)=>b.d.extra.length-a.d.extra.length||a.price-b.price);
      matches.append(note('Sorted by potential new signals, then price. Check validation and model support before buying.'));
      for(const {d,i,o,price} of candidates)matches.append(box(btn(o.name,()=>{selected=d.id;option=i;compare();devices.scrollIntoView();},'ls-soft'),note('€'+price+(o.quotes?.length?' logged':' estimate')+' · '+d.extra.join(', '))));
      if(!candidates.length)matches.append(note('No priced options adding new signals in this budget.'));
    };
    devices.append(shortlist);
    const matrix=el('details'),search=input('Find a signal or device','search'),list=el('div');
    matrix.append(el('summary','Compare all categories ('+all.length+')'),search,list);
    const draw=()=>{
      list.replaceChildren();
      for(const d of all.filter(i=>(i.name+' '+i.keys.join(' ')).toLowerCase().includes(search.value.toLowerCase()))){
        const b=btn(d.name,()=>{selected=d.id;option=0;compare();devices.scrollIntoView();},'ls-soft');
        list.append(box(b,note(own.includes(d)?'Owned · '+d.keys.join(', '):'New · '+(d.extra.join(', ')||'—')+'   /   Shared · '+(d.shared.join(', ')||'—'))));
      }
    };search.oninput=draw;draw();devices.append(matrix);
    const hits=all.flatMap(d=>(d.deviceOptions||[]).filter(o=>o.targetEUR&&o.quotes?.[0]?.eur<=o.targetEUR).map(o=>o.name));
    if(hits.length)devices.prepend(note('Targets reached · '+hits.join(', ')));
  }
  function apple(){
    scan++;sync.replaceChildren();
    const file=input('Apple Health XML','file'),msg=note('Unzip the Apple Health export and choose export.xml. Only the latest daily reading per supported metric is kept. Existing days for that metric are skipped.'),
      preview=el('div'),period=el('select');file.accept='.xml';
    period.setAttribute('aria-label','Date range from latest reading');
    for(const n of [7,30,90,365,0])period.add(new Option(n?'Last '+n+' days in file':'All dates',n,false,n===range));
    sync.append(el('h2','Apple Health'),msg,note(Object.values(metrics).map(x=>x[0]).join(' · ')),box(file,period),preview);
    let data=[];
    function show(){
      preview.replaceChildren();if(!data.length)return;
      const existing=new Set(rows.map(r=>r.document_id)),cutoff=Date.parse(data[0].date)-(range-1)*86400000;
      const fresh=data.filter(x=>(!range||Date.parse(x.date)>=cutoff)&&!existing.has(x.id));
      preview.append(note(fresh.length+' new readings. Only reviewed selections are sent to Orbit.'));
      const checks=[];
      for(const type of new Set(fresh.map(x=>x.type))){
        const group=fresh.filter(x=>x.type===type),field=el('label'),check=input(type,'checkbox');
        field.append(check,document.createTextNode(' '+type+' · '+group.length+' · latest '+group[0].value+' '+group[0].unit+' ('+group[0].date+')'));checks.push([check,group]);preview.append(field);
      }
      if(fresh.length)preview.append(btn('Import selected readings',()=>{
        const chosen=checks.flatMap(([check,group])=>check.checked?group:[]);
        if(!chosen.length)return notice.textContent='Select at least one metric.';
        if(!confirm('Save '+chosen.length+' readings including source names in your private Orbit workspace?'))return;
        write(chosen.map(x=>personal({date:x.date,type:x.type,unit:x.unit,value:x.value,notes:['Apple Health',x.source,x.timestamp,x.raw+' '+x.originalUnit].join(' · ')},x.id)),'Apple Health import complete.');
      }));
    }
    period.onchange=()=>{range=+period.value;show();};
    file.onchange=async()=>{
      const token=++scan;data=[];preview.replaceChildren();if(!file.files.length)return;
      msg.textContent='Reading locally…';
      try{const result=await healthDays(file.files[0],()=>token===scan);if(token!==scan)return;data=result;msg.textContent='Last reading per metric per day · '+data.at(-1).date+' to '+data[0].date;show();}
      catch(e){if(token===scan)msg.textContent=e.message;}
    };
  }
  function clear(){
    epoch++;scan++;ready=busy=false;rows=[];part=option=0;selected='wearable';range=30;
    for(const n of [today,body,devices,sync,notice])n.replaceChildren();
    today.append(note('Loading your records…'));
  }
  clear();
  return {today,body,devices,sync,notice,research,clear,error(){ready=false;notice.replaceChildren(note('Could not load your records.'),btn('Retry',reload));},
    setRows(data){
      rows=data;ready=true;
      if(!busy)part=sites.findIndex(([s])=>!readings().some(x=>x.type===s&&x.unit==='cm'&&x.date===local()));
      if(part<0)part=0;
      home();guide();compare();apple();
    }};
}
