import test from 'node:test';
import assert from 'node:assert/strict';
import {editingTools,editTimeline,validEditInput,addTask} from '../src/timeline-edit.mjs';
const schema=name=>editingTools.find(t=>t.name===name).inputSchema;
const name='create_timeline_goal';
const args={goal:'example',domain:'finance',title:'Example',ownerIds:['a'],startDate:'2026-12-01',targetDate:'2027-01-02',notes:'reference'};
const config={documents:[{body:{domains:[{id:'finance'}],users:[{id:'a'}]}}]};
test('goal creation validates calendar, participants, domain and allowed fields',async()=>{
  for(const bad of [{tasks:[]},{targetDate:'2027-02-29'},{status:'completed'},{title:' '},{goal:'a b'}])
    assert.equal(validEditInput(schema(name),{...args,...bad}),false);
  for(const bad of [{domain:'missing'},{ownerIds:['missing']},{targetDate:'2026-01-01'}])
    assert.ok((await editTimeline(async op=>{assert.equal(op,'read_participants');return config},name,{...args,...bad})).error);
});
test('new goal uses separate create operation, keeps dates and notes, propagates refusal',async()=>{
  assert.ok(validEditInput(schema(name),args));
  const result=await editTimeline(async(op,ids,writes)=>{
    if(op==='read_participants')return config;
    assert.equal(op,'create_goal');
    assert.deepEqual(ids,['example']);
    assert.equal(writes[0].body.notes,args.notes);
    assert.equal(writes[0].body.targetDate,args.targetDate);
    assert.deepEqual(writes[0].body.tasks,[]);
    return {error:'forbidden'};
  },name,args);
  assert.equal(result.error,'forbidden');
});
test('task note and date round trip through full goal read',async()=>{
  const doc={id:'example',revision:1,body:{tasks:[]}};
  const request=async op=>{assert.ok(['read_goals','write_goals'].includes(op));return {documents:[doc]}};
  const task={goal:'example',taskId:'t',revision:1,title:'Example task',notes:'first',targetDate:'2027-01-01'};
  assert.ok(validEditInput(addTask.inputSchema,task));
  await editTimeline(request,'add_timeline_task',task);
  await editTimeline(request,'edit_timeline_task',{...task,notes:'first and second'});
  const read=await editTimeline(request,'get_timeline_goal',{goal:'example'});
  assert.equal(read.body.tasks.length,1);
  assert.equal(read.body.tasks[0].notes,'first and second');
  assert.equal(read.body.tasks[0].targetDate,task.targetDate);
});

test('milestone editing accepts prerequisites and refuses cyclic or missing links before writing',async()=>{
 const doc={id:'g',revision:2,body:{id:'g',milestones:[{id:'m',title:'Milestone',tasks:[]}],tasks:[{id:'t',title:'Task',dependencies:['m']}]}};
 const other={id:'other',tasks:[{id:'permit',title:'Permit'}]};
 let writes=0;
 const request=async op=>{if(op==='write_goals')writes++;return {documents:[structuredClone(doc)]};};
 const list=async()=>({goals:[doc.body,other]});
 const args={goal:'g',milestoneId:'m',revision:2,dependencies:['permit']};
 assert.ok(validEditInput(schema('edit_timeline_milestone'),args));
 assert.equal((await editTimeline(request,'edit_timeline_milestone',{...args,dependencies:['t']},list)).error,'invalid_dependency');
 assert.equal((await editTimeline(request,'edit_timeline_milestone',{...args,dependencies:['missing']},list)).error,'invalid_dependency');
 assert.equal(writes,0);
 await editTimeline(request,'edit_timeline_milestone',args,list);assert.equal(writes,1);
});
