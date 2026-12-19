// Effective planning dates are derived, not written over the user's baseline dates.
// A pending prerequisite rolls forward at least to tomorrow; a completed one uses its actual completion date.
const DAY=86400000;
const parse=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(value).toJSON()?.slice(0,10)===value?Date.parse(value):null;
const format=value=>value===null?null:new Date(value).toISOString().slice(0,10);
const ids=value=>Array.isArray(value)?value.filter(id=>typeof id==='string'):[];
export const prerequisites=item=>[...new Set([...ids(item.dependencies),...ids(item.dependsOn)])];
const done=item=>item?.status==='completed'||(!item?.status&&parse(item?.completedDate)!==null);

export function dependencyIndex(goals){
  const index=new Map(), ambiguous=new Set();
  function visit(item,kind,goal,ancestors){
    if(!item||item.archived||typeof item.id!=='string')return;
    if(index.has(item.id))ambiguous.add(item.id);
    index.set(item.id,{item,kind,goal,ancestors,required:[...new Set([...ancestors.flatMap(prerequisites),...prerequisites(item)])]});
    for(const [key,childKind] of [['milestones','milestone'],['tasks','task'],['subtasks','subtask']])
      for(const child of Array.isArray(item[key])?item[key]:[])visit(child,childKind,goal,[...ancestors,item]);
  }
  for(const goal of goals)visit(goal,'goal',goal,[]);
  for(const id of ambiguous)index.delete(id);
  return index;
}

// Validate newly selected prerequisites against the entire authorized workspace.
export function validateDependencies(goals,itemId,selected){
  const index=dependencyIndex(goals), node=index.get(itemId);
  if(!node)throw Error('Work item is missing or has an ambiguous ID.');
  for(const id of selected){
    if(!index.has(id))throw Error('Prerequisite is missing or archived: '+id);
    if(id===itemId||node.ancestors.some(a=>a.id===id)||index.get(id).ancestors.some(a=>a.id===itemId))throw Error('Choose a prerequisite outside this item’s own hierarchy.');
  }
  const visiting=new Set(), visited=new Set();
  function check(id){
    if(visiting.has(id))throw Error('Circular dependency. Choose a different prerequisite.');
    if(visited.has(id)||!index.has(id))return;
    visiting.add(id);
    for(const dependency of index.get(id).required)check(dependency);
    visiting.delete(id);visited.add(id);
  }
  // Inherited edges can introduce a cycle in a descendant, not just the edited item.
  for(const [id,entry] of index)if(id===itemId||entry.ancestors.some(a=>a.id===itemId))check(id);
}

export function dependencySchedule(goals,asOf){
  const today=parse(asOf);if(today===null)throw Error('Invalid planning date');
  const index=dependencyIndex(goals), results=new Map(), visiting=new Set();
  function schedule(id){
    if(results.has(id))return results.get(id);
    const node=index.get(id);if(!node)return null;
    if(visiting.has(id))return {invalid:true,blockedBy:[id],startDate:null,targetDate:null};
    visiting.add(id);
    const {item,required}=node;
    const start=parse(item.startDate),target=parse(item.targetDate);
    let next=start??target, minimum=null, invalid=false;
    const blockedBy=[];
    for(const prereq of required){
      const dep=index.get(prereq)?.item;
      if(!done(dep))blockedBy.push(prereq);
      if(!dep){invalid=true;continue;}
      if(done(dep)){
        const finish=parse(dep.completedDate)??parse(dep.targetDate);
        if(finish!==null)minimum=Math.max(minimum??-Infinity,finish+DAY);
      }else{
        const planned=schedule(prereq);
        if(planned?.invalid)invalid=true;
        const finish=parse(planned?.targetDate)??parse(planned?.startDate)??today;
        minimum=Math.max(minimum??-Infinity,today+DAY,finish+DAY);
      }
    }
    if(!done(item)&&!invalid&&minimum!==null)next=Math.max(next??minimum,minimum);
    const shift=next!==null&&(start??target)!==null?next-(start??target):0;
    const scheduledStart=start===null?(target===null?next:null):start+shift;
    const result={blockedBy,invalid,startDate:format(scheduledStart),targetDate:format(target===null?null:target+shift),shiftDays:shift/DAY,adjusted:shift!==0||(start===null&&target===null&&next!==null),
      recentlyUnblocked:required.length>0&&blockedBy.length===0&&required.some(dep=>{const day=parse(index.get(dep)?.item.completedDate);return day!==null&&day>=today-7*DAY&&day<=today;})};
    visiting.delete(id);results.set(id,result);return result;
  }
  for(const id of index.keys())schedule(id);
  return results;
}

export function effectiveGoals(goals,asOf){
  const schedule=dependencySchedule(goals,asOf);
  const copy=structuredClone(goals);
  for(const [id,{item}] of dependencyIndex(copy)){
    const result=schedule.get(id);if(!result)continue;
    if(result.adjusted){item.startDate=result.startDate;item.targetDate=result.targetDate;}
    if(result.blockedBy.length||result.recentlyUnblocked||result.adjusted||result.invalid)item.dependencyState=result;
  }
  return copy;
}
