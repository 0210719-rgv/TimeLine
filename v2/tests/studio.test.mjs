import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogueRow,coverage,profileSource,healthDays,review} from '../web/studio.mjs';
import {researchDocuments} from '../web/longevity.mjs';
test('clean catalogue without saved results',()=>{
 const data=catalogueRow().body.data;
 assert.equal(data.items.length,201);assert.equal(data.categories.length,16);
 assert.ok(data.items.every(i=>i.name&&i.status==='pending'&&!i.results&&!i.notes));
 assert.equal(new Set(data.items.map(i=>i.id)).size,201);
});
test('profiles cannot silently import the active or other profile',()=>{
 const raw={appState:{planMarkdown:'private'},profileData:{a:{dailyLogs:[{}]},b:{analyses:{items:Array(203).fill({name:'Test'}),categories:[]}}}};
 assert.throws(()=>profileSource(raw));assert.throws(()=>profileSource(raw,'__proto__'));
 assert.deepEqual(researchDocuments(profileSource(raw,'a')),[]);
 const docs=researchDocuments(profileSource(raw,'b'));assert.equal(docs.length,1);assert.equal(docs[0].body.data.items.length,203);
});
test('overlap honors ownership, custom records and archives',()=>{
 const items=coverage([]);assert.equal(items.length,23);assert.equal(items.flatMap(x=>x.deviceOptions).length,69);
 const row={body:{kind:'measurement-map-item',item:{id:'wearable',name:'Watch',status:'Have / available'}}};
 const list=coverage([row]);assert.equal(list.length,23);assert.deepEqual(list.find(x=>x.id==='bp-monitor').extra,['Blood pressure']);
 assert.equal(coverage([{...row,archived:true}]).length,22);
});
const rec=(v,t)=>'<Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Scale" unit="lb" value="'+v+'" startDate="2026-12-19 '+t+':00:00 +0000"/>';
test('Apple Health preview respects day, source, units, duplicates and truncation',async()=>{
 const xml='<HealthData>'+rec(100,15)+rec(150,12)+rec(100,15)+'</HealthData>';
 const rows=await healthDays(new Blob([xml]));
 assert.equal(rows.length,1);assert.equal(rows[0].value,45.3592);assert.equal(rows[0].source,'Scale');
 assert.equal(rows[0].id,'apple-2026-12-19-BodyMass');
 await assert.rejects(healthDays(new Blob([xml.slice(0,-1)])));
 await assert.rejects(healthDays(new Blob([xml]),()=>false));
});
test('connector review keeps only the validated measurement',()=>{
 const parse=x=>review(JSON.stringify({measurements:[{date:'2026-02-28',value:33,type:'Neck',unit:'cm',hidden:'x',...x}]}));
 assert.equal(parse({})[0].hidden,undefined);assert.throws(()=>parse({date:'2026-02-30'}));assert.throws(()=>parse({value:'33'}));assert.throws(()=>parse({unit:''}));
});
