import test from 'node:test';
import assert from 'node:assert/strict';
import {dependencySchedule,effectiveGoals,validateDependencies} from '../src/timeline-dependencies.mjs';
import {planTimeline} from '../src/timeline-plan.mjs';
const fixture=()=>[{id:'legal',title:'Authorization',tasks:[{id:'permit',title:'Permit',status:'planned',targetDate:'2026-12-10'}]},
 {id:'business',title:'Business',milestones:[{id:'sales',title:'First sales',status:'planned',startDate:'2026-12-12',targetDate:'2026-12-14',dependencies:['permit'],tasks:[]},{id:'follow',title:'Follow-up',status:'planned',startDate:'2026-12-15',targetDate:'2026-12-16',dependencies:['sales']}] }];
test('pending cross-goal prerequisite rolls overdue dates without mutating baseline, preserves duration and cascades',()=>{
 const goals=fixture(), before=structuredClone(goals);
 const s=dependencySchedule(goals,'2026-12-19');
 assert.deepEqual(s.get('sales').blockedBy,['permit']);
 assert.equal(s.get('sales').startDate,'2026-12-20');
 assert.equal(s.get('sales').targetDate,'2026-12-22');
 assert.equal(s.get('follow').startDate,'2026-12-23');
 assert.equal(s.get('follow').targetDate,'2026-12-24');
 assert.deepEqual(goals,before);
 assert.equal(effectiveGoals(goals,'2026-12-20')[1].milestones[0].startDate,'2026-12-21');
});
test('actual completion releases the blocked item and anchors the delayed schedule without daily drift',()=>{
 const goals=fixture();Object.assign(goals[0].tasks[0],{status:'completed',completedDate:'2026-12-21'});
 const s=dependencySchedule(goals,'2026-12-25');
 assert.deepEqual(s.get('sales').blockedBy,[]);assert.equal(s.get('sales').recentlyUnblocked,true);
 assert.equal(s.get('sales').startDate,'2026-12-22');assert.equal(s.get('sales').targetDate,'2026-12-24');
 assert.equal(dependencySchedule(goals,'2026-12-30').get('sales').startDate,'2026-12-22');
});
test('missing or archived prerequisites stay blocked; undated items get a computed start',()=>{
 const goals=fixture();goals[1].milestones[0].startDate=null;goals[1].milestones[0].targetDate=null;
 assert.equal(dependencySchedule(goals,'2026-12-19').get('sales').startDate,'2026-12-20');
 goals[0].tasks=[];const s=dependencySchedule(goals,'2026-12-19');assert.equal(s.get('sales').invalid,true);assert.deepEqual(s.get('sales').blockedBy,['permit']);
});
test('prevent circular, self, ancestor, and dangling dependencies',()=>{
 const goals=fixture();validateDependencies(goals,'sales',['permit']);
 goals[0].tasks[0].dependencies=['follow'];
 assert.throws(()=>validateDependencies(goals,'permit',['follow']),/Circular/);
 assert.throws(()=>validateDependencies(goals,'sales',['sales']),/hierarchy/);
 assert.throws(()=>validateDependencies(goals,'sales',['business']),/hierarchy/);
 assert.throws(()=>validateDependencies(goals,'sales',['missing']),/missing/);
 assert.equal(dependencySchedule(goals,'2026-12-19').get('sales').invalid,true);
});
test('plan_timeline returns effective dates and original dates, with blocked/unblocked status',async()=>{
 const goals=fixture();const invoke=async()=>({workspace:'w',goals});
 const plan=await planTimeline(invoke,{},'token',{asOf:'2026-12-19',from:'2026-12-20',to:'2026-12-25',includeCandidates:true});
 const sales=plan.scheduled.find(item=>item.id==='sales');
 assert.equal(sales.targetDate,'2026-12-22');assert.equal(sales.originalTargetDate,'2026-12-14');assert.deepEqual(sales.blockedBy,['permit']);
 Object.assign(goals[0].tasks[0],{status:'completed',completedDate:'2026-12-19'});
 const updated=await planTimeline(invoke,{},'token',{asOf:'2026-12-19',from:'2026-12-20',to:'2026-12-25',includeCandidates:true});
 assert.ok(updated.recentlyUnblocked.some(item=>item.id==='sales'));
});
