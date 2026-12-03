// Pure, deterministic first-pass rules. All inputs are authorized workspace records.
// A deadline is a calendar date, not an instant; caller supplies the workspace's local date.
const closed=new Set(['completed','cancelled']);
const rank={urgent:0,high:1,normal:2,low:3};
export function buildBriefing(items,dependencies,today,horizonDays=7){
  if(typeof today!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(today)||!Number.isInteger(horizonDays)||horizonDays<0||horizonDays>365)throw Error('Invalid briefing date or horizon');
  const end=new Date(today+'T00:00:00Z');if(Number.isNaN(+end)||end.toISOString().slice(0,10)!==today)throw Error('Invalid date');end.setUTCDate(end.getUTCDate()+horizonDays);const horizon=end.toISOString().slice(0,10);
  const byId=new Map(items.map(x=>[x.id,x]));if(byId.size!==items.length)throw Error('Duplicate item ID');
  const deps=new Map();for(const d of dependencies){if(!deps.has(d.itemId))deps.set(d.itemId,[]);deps.get(d.itemId).push(d.prerequisiteId);}
  const sort=(a,b)=>(a.targetDate??'9999-12-31').localeCompare(b.targetDate??'9999-12-31')||(rank[a.priority]??4)-(rank[b.priority]??4)||a.id.localeCompare(b.id);
  const active=items.filter(x=>!closed.has(x.status));
  const enriched=active.map(x=>({...x,unresolvedPrerequisites:(deps.get(x.id)??[]).filter(id=>byId.get(id)?.status!=='completed')}));
  const actionable=enriched.filter(x=>['open','in_progress'].includes(x.status)&&!x.unresolvedPrerequisites.length&&['task','follow_up','decision'].includes(x.kind));
  return {asOf:today,horizon,overdue:enriched.filter(x=>x.targetDate&&x.targetDate<today).sort(sort),dueSoon:enriched.filter(x=>x.targetDate&&x.targetDate>=today&&x.targetDate<=horizon).sort(sort),blocked:enriched.filter(x=>x.status==='blocked'||x.unresolvedPrerequisites.length).sort(sort),awaiting:enriched.filter(x=>x.status==='waiting').sort(sort),actionable:actionable.sort(sort)};
}
