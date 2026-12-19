import {dependencySchedule} from './timeline-dependencies.mjs';
const dayMs = 86400000;
const kinds = ['goal', 'milestone', 'task', 'subtask'];

function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
}

function ids(value) {
  return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
}

function collect(record, kind, goalId, owners, dependencies, output) {
  const localOwners = [...ids(record.assignedTo), ...ids(record.ownerIds), ...ids(record.participantIds),
    ...ids([record.finalOwnerId])];
  const required = [...new Set([...dependencies, ...ids(record.dependencies), ...ids(record.dependsOn)])];
  const item = {...record, kind, goalId, owners: localOwners.length ? localOwners : owners, required};
  output.push(item);
  for (const [field, childKind] of [['milestones', 'milestone'], ['tasks', 'task'], ['subtasks', 'subtask']]) {
    if (!Array.isArray(record[field])) continue;
    for (const child of record[field]) {
      if (child && typeof child === 'object') collect(child, childKind, goalId, item.owners, required, output);
    }
  }
}

function done(item) {
  return item?.status === 'completed' || (!item?.status && day(item?.completedDate) !== null);
}

function compact(item, blockedBy) {
  return {
    id: item.id, goalId: item.goalId, kind: item.kind, title: item.title,
    status: item.status ?? null, priority: item.priority ?? null,
    startDate: item.startDate ?? null, targetDate: item.targetDate ?? null,
    ...(blockedBy.length ? {blockedBy} : {})
  };
}

export async function planTimeline(invoke, env, token, input) {
  const {asOf, from, to, workspace, owner, kinds: requestedKinds = kinds,
    includeOverdue = false, includeCandidates = false, limit = 20} = input;
  const today = day(asOf), first = day(from), last = day(to);
  if ([today, first, last].includes(null) || last < first || last - first > 92 * dayMs ||
      !Array.isArray(requestedKinds) || !requestedKinds.length || requestedKinds.some(kind => !kinds.includes(kind)) ||
      typeof includeOverdue !== 'boolean' || typeof includeCandidates !== 'boolean' ||
      (owner !== undefined && (typeof owner !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(owner))) ||
      !Number.isInteger(limit) || limit < 1 || limit > 50) return {error: 'invalid_input'};

  const records = [], goals=[];
  let workspaceId;
  let capped = false;
  for (let offset = 0; offset <= 5000; offset += 25) {
    const page = await invoke(env, token, 'list_timeline', {offset, ...(workspace === undefined ? {} : {workspace})});
    if (page.error) return page;
    if (!Array.isArray(page.goals)) return {error: 'invalid_response'};
    workspaceId = page.workspace;
    for (const goal of page.goals){goals.push(goal);collect(goal, 'goal', goal.id, [], [], records);}
    if (page.goals.length < 25) break;
    capped = offset === 5000;
  }
  const byId = new Map(records.filter(item => item.id).map(item => [item.id, item]));
  const schedule=dependencySchedule(goals,asOf);
  const matched = {scheduled: [], overdue: [], availableToAdvance: [], recentlyUnblocked: []};
  const recently = today - 7 * dayMs;
  for (const item of records) {
    if (done(item) || ['cancelled', 'canceled', 'archived'].includes(item.status) ||
        !requestedKinds.includes(item.kind) || (owner !== undefined && !item.owners.includes(owner))) continue;
    const adjusted=schedule.get(item.id);
    const planned=adjusted?.adjusted?{...item,startDate:adjusted.startDate,targetDate:adjusted.targetDate}:item;
    const due = day(planned.targetDate), start = day(planned.startDate);
    const blockedBy = item.required.filter(id => !done(byId.get(id)));
    const entry = compact(planned, blockedBy);
    if(adjusted?.adjusted){entry.originalStartDate=item.startDate??null;entry.originalTargetDate=item.targetDate??null;entry.shiftDays=adjusted.shiftDays;}
    if(adjusted?.invalid)entry.dependencyNeedsAttention=true;
    if ((due !== null && due >= first && due <= last) || (start !== null && start >= first && start <= last)) {
      matched.scheduled.push(entry);
    }
    if (includeOverdue && due !== null && due < today) matched.overdue.push(entry);
    if (!includeCandidates || blockedBy.length || adjusted?.invalid || ['paused', 'revised'].includes(item.status)) continue;
    if (due !== null && due > last && ((start !== null && start <= today) || (start === null && item.status === 'active'))) {
      matched.availableToAdvance.push(entry);
    }
    if (item.required.some(id => {
      const completed = day(byId.get(id)?.completedDate);
      return completed !== null && completed >= recently && completed <= today;
    })) matched.recentlyUnblocked.push(entry);
  }

  const counts = {};
  const priority = {critical: 0, high: 1, medium: 2, low: 3};
  for (const [section, items] of Object.entries(matched)) {
    counts[section] = items.length;
    items.sort((a, b) => (a.targetDate ?? a.startDate ?? '9999').localeCompare(b.targetDate ?? b.startDate ?? '9999') ||
      (priority[a.priority] ?? 4) - (priority[b.priority] ?? 4));
    matched[section] = items.slice(0, limit);
  }
  return {workspace: workspaceId, asOf, from, to, ...matched, counts, ...(capped ? {partial: true} : {})};
}
