const DATA_FILES = {
  config: 'data/config.json',
  goals: [
    'data/goals/business.json',
    'data/goals/personal.json',
    'data/goals/work.json',
    'data/goals/longevity.json',
    'data/goals/research.json',
    'data/goals/repos.json'
  ],
  ideas: 'data/ideas.json',
  resources: 'data/resources.json',
  decisions: 'data/decisions.json',
  reviews: 'data/reviews.json'
};

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const state = {
  config: null,
  goals: [],
  ideas: [],
  resources: [],
  decisions: [],
  reviews: [],
  view: 'timeline',
  selectedPeriod: null,
  showCompleted: true,
  filters: {
    user: 'all',
    domains: [],
    base: 'all',
    status: 'all',
    priority: 'all',
    search: ''
  }
};

const $ = (selector) => document.querySelector(selector);

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

async function loadJson(path, fallback) {
  try {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw new Error(`${path} returned ${response.status}`);
    return await response.json();
  } catch (error) {
    console.warn(`Could not load ${path}`, error);
    return fallback;
  }
}

async function loadData() {
  state.config = await loadJson(DATA_FILES.config, { users: [], domains: [], bases: [], statuses: [], priorities: [] });
  const goalSets = await Promise.all(DATA_FILES.goals.map((path) => loadJson(path, [])));
  state.goals = goalSets.flat().sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
  state.ideas = await loadJson(DATA_FILES.ideas, []);
  state.resources = await loadJson(DATA_FILES.resources, []);
  state.decisions = await loadJson(DATA_FILES.decisions, []);
  state.reviews = await loadJson(DATA_FILES.reviews, []);
  state.filters.domains = allDomainIds();
}

function byId(items) {
  return Object.fromEntries((items || []).map((item) => [item.id, item]));
}

function maps() {
  return {
    users: byId(state.config.users),
    domains: byId(state.config.domains),
    bases: byId(state.config.bases)
  };
}

function allDomainIds() {
  return (state.config?.domains || []).map((domain) => domain.id);
}

function isDomainSelected(domainId) {
  return state.filters.domains.includes(domainId);
}

function setAllDomainsSelected() {
  state.filters.domains = allDomainIds();
  syncDomainSelect();
}

function toggleDomain(domainId) {
  const selected = new Set(state.filters.domains);
  if (selected.has(domainId)) selected.delete(domainId);
  else selected.add(domainId);
  state.filters.domains = Array.from(selected);
  syncDomainSelect();
}

function captureScrollState() {
  return {
    timeline: document.querySelector('.timeline-scroll')?.scrollLeft ?? null,
    month: document.querySelector('.month-scroll')?.scrollLeft ?? null,
    windowX: window.scrollX,
    windowY: window.scrollY
  };
}

function restoreScrollState(scrollState) {
  requestAnimationFrame(() => {
    if (scrollState.timeline !== null) {
      const timeline = document.querySelector('.timeline-scroll');
      if (timeline) timeline.scrollLeft = scrollState.timeline;
    }
    if (scrollState.month !== null) {
      const month = document.querySelector('.month-scroll');
      if (month) month.scrollLeft = scrollState.month;
    }
    window.scrollTo(scrollState.windowX, scrollState.windowY);
  });
}

function renderWithScrollPreserved() {
  const scrollState = captureScrollState();
  render();
  restoreScrollState(scrollState);
}

function populateSelect(selectId, items, mapper) {
  const select = $(selectId);
  if (!select) return;
  const current = select.value || 'all';
  select.innerHTML = '<option value="all">All</option>' + (items || []).map(mapper).join('');
  select.value = [...select.options].some((option) => option.value === current) ? current : 'all';
}

function populateDomainSelect() {
  const select = $('#filter-domain');
  if (!select) return;
  select.multiple = true;
  select.size = 1;
  select.title = 'Hold Command/Ctrl or use the domain sidebar to select multiple domains';
  select.innerHTML = (state.config.domains || [])
    .map((domain) => `<option value="${domain.id}">${domain.emoji} ${escapeHtml(domain.name)}</option>`)
    .join('');
  syncDomainSelect();
}

function syncDomainSelect() {
  const select = $('#filter-domain');
  if (!select) return;
  Array.from(select.options).forEach((option) => {
    option.selected = isDomainSelected(option.value);
  });
}

function refreshUserFilter() {
  populateSelect('#filter-user', state.config.users, (u) => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.emoji || '')} ${escapeHtml(u.name)}</option>`);
  state.filters.user = $('#filter-user')?.value || 'all';
}

function setupFilters() {
  refreshUserFilter();
  populateDomainSelect();
  populateSelect('#filter-base', state.config.bases, (b) => `<option value="${b.id}">${b.emoji} ${escapeHtml(b.name)}</option>`);
  populateSelect('#filter-status', state.config.statuses, (s) => `<option value="${s}">${escapeHtml(s)}</option>`);
  populateSelect('#filter-priority', state.config.priorities, (p) => `<option value="${p}">${escapeHtml(p)}</option>`);

  [
    ['#filter-user', 'user'],
    ['#filter-base', 'base'],
    ['#filter-status', 'status'],
    ['#filter-priority', 'priority']
  ].forEach(([selector, key]) => {
    const element = $(selector);
    element?.addEventListener('change', () => {
      state.filters[key] = element.value;
      renderWithScrollPreserved();
    });
  });

  $('#filter-domain')?.addEventListener('change', (event) => {
    state.filters.domains = Array.from(event.target.selectedOptions).map((option) => option.value);
    renderWithScrollPreserved();
  });

  $('#filter-search')?.addEventListener('input', (event) => {
    state.filters.search = event.target.value.trim().toLowerCase();
    renderWithScrollPreserved();
  });
}

function setupNavigation() {
  document.querySelectorAll('.nav-button').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.nav-button').forEach((item) => item.classList.remove('active'));
      button.classList.add('active');
      state.view = button.dataset.view;
      state.selectedPeriod = null;
      render();
    });
  });

  $('#close-detail')?.addEventListener('click', closeDetail);
  $('#panel-backdrop')?.addEventListener('click', closeDetail);
}

function goalMatches(goal) {
  const f = state.filters;
  const text = [goal.title, goal.summary, goal.notes, goal.category, goal.domain, ...(goal.tags || [])]
    .join(' ')
    .toLowerCase();

  if (f.user !== 'all') {
    const people = new Set([...(goal.ownerIds || []), ...(goal.participantIds || [])]);
    for (const milestone of goal.milestones || []) {
      for (const id of [...(milestone.ownerIds || []), ...(milestone.participantIds || [])]) people.add(id);
    }
    if (!people.has(f.user) && !taskEntries(goal).some(({ task }) => taskMatchesUser(task))) return false;
  }
  if (!state.filters.domains.includes(goal.domain)) return false;
  if (f.base !== 'all' && !(goal.bases || []).includes(f.base)) return false;
  if (f.status !== 'all' && goal.status !== f.status) return false;
  if (f.priority !== 'all' && goal.priority !== f.priority) return false;
  if (f.search && !text.includes(f.search)) return false;
  return true;
}

function filteredGoals() {
  return state.goals.filter(goalMatches);
}

function render() {
  renderDomainSidebar();
  const root = $('#view-root');
  if (!root) return;

  if (state.view === 'timeline') renderTimeline(root);
  if (state.view === 'bases') renderBases(root);
  if (state.view === 'dashboard') renderDashboard(root);
  if (state.view === 'knowledge') renderKnowledge(root);
  if (state.view === 'ideas') renderIdeas(root);
  syncDomainSelect();
}

function renderDomainSidebar() {
  const list = $('#domain-list');
  if (!list) return;

  list.innerHTML = `
    <div class="domain-select-summary">
      <button type="button" class="domain-mini-action" data-domain-action="all">All</button>
      <span>${state.filters.domains.length}/${allDomainIds().length} selected</span>
    </div>
    ${(state.config.domains || []).map((domain) => {
      const selected = isDomainSelected(domain.id);
      return `
        <div class="domain-item ${selected ? 'selected' : 'excluded'}" data-domain="${domain.id}" title="Toggle ${escapeHtml(domain.name)}">
          <span>${domain.emoji} ${escapeHtml(domain.name)}</span>
          <span class="domain-dot" style="background:${domain.color}"></span>
        </div>
      `;
    }).join('')}
  `;

  list.querySelector('[data-domain-action="all"]')?.addEventListener('click', (event) => {
    event.stopPropagation();
    setAllDomainsSelected();
    renderWithScrollPreserved();
  });

  document.querySelectorAll('.domain-item').forEach((item) => {
    item.addEventListener('click', () => {
      toggleDomain(item.dataset.domain);
      renderWithScrollPreserved();
    });
  });
}

function renderTimeline(root) {
  if (state.selectedPeriod) {
    renderExpandedPeriod(root, state.selectedPeriod);
    return;
  }

  const matchingGoals = filteredGoals();
  const periods = timelinePeriods(matchingGoals);
  const goals = matchingGoals.filter(showTimelineItem);

  root.innerHTML = `
    <div class="view-header">
      <div>
        <h2>Timeline</h2>
        <p>Global roadmap by strategic periods. Click a period to expand into monthly execution.</p>
      </div>
      <div class="timeline-view-actions">
        ${renderCompletedFilter()}
        <span class="chip">${goals.length} goals</span>
      </div>
    </div>
    <div class="timeline-scroll">
      <div class="timeline-grid">
        ${periods.map((period) => renderPeriodColumn(period, goals.filter((goal) => goalBelongsToPeriod(goal, period)))).join('')}
      </div>
    </div>
  `;

  document.querySelectorAll('.year-button').forEach((button) => {
    button.addEventListener('click', () => {
      state.selectedPeriod = button.dataset.period;
      render();
    });
  });
  wireGoalCards();
  wireCompletedFilter(root);
}

function isCompleted(item) {
  return item.status === 'completed' || (!item.status && Boolean(item.completedDate));
}

function showTimelineItem(item) {
  return state.showCompleted || !isCompleted(item);
}

function renderCompletedFilter() {
  return `<label class="timeline-completed-filter"><input type="checkbox" id="show-completed" ${state.showCompleted ? 'checked' : ''}> Show completed</label>`;
}

function wireCompletedFilter(root) {
  root.querySelector('#show-completed')?.addEventListener('change', (event) => {
    state.showCompleted = event.currentTarget.checked;
    renderWithScrollPreserved();
    root.querySelector('#show-completed')?.focus({ preventScroll: true });
  });
}

function renderDoneBadge() {
  return '<span class="chip done-badge">✓ Done</span>';
}

function tasksForGoal(goal) {
  return [...(goal.tasks || []), ...(goal.milestones || []).flatMap((milestone) => milestone.tasks || [])];
}

function taskEntries(goal) {
  function flatten(tasks, type) {
    return tasks.flatMap((task) => [
      { task, type },
      ...flatten(task.subtasks || [], 'subtask')
    ]);
  }
  return flatten(tasksForGoal(goal), 'task');
}

function workAssignmentIds(goal) {
  const milestonePeople = (goal.milestones || []).flatMap((milestone) => [...(milestone.ownerIds || []), ...(milestone.participantIds || [])]);
  const people = new Set();
  for (const { task } of taskEntries(goal)) {
    for (const id of task.assignedTo || []) people.add(id);
    if (task.finalOwnerId) people.add(task.finalOwnerId);
  }
  return { tasks: [...people], milestones: [...new Set(milestonePeople)] };
}

function workAssignmentNames(goal, users) {
  const { tasks, milestones } = workAssignmentIds(goal);
  const names = (ids) => ids.map((id) => users[id]?.name || id).join(', ');
  return { tasks: names(tasks), milestones: names(milestones) };
}

function taskMatchesUser(task) {
  const user = state.filters.user;
  return user === 'all' || (task.assignedTo || []).includes(user) || task.finalOwnerId === user;
}

function taskAssigneeLabel(task, users) {
  const people = [...new Set([...(task.assignedTo || []), task.finalOwnerId].filter(Boolean))]
    .map((id) => users[id]?.name || id).join(', ');
  return people ? `Assigned to ${people}` : 'Unassigned';
}

function renderTaskList(goals, { undatedOnly = false } = {}) {
  const users = maps().users;
  const items = goals.flatMap((goal) => taskEntries(goal)
    .filter(({ task }) => taskMatchesUser(task) && showTimelineItem(task))
    .filter(({ task }) => !undatedOnly || (!task.startDate && !task.targetDate))
    .map(({ task }) => {
      return `<article class="stat-card">
        <h3>${escapeHtml(task.title || task.id)}</h3>
        <p>${escapeHtml(goal.title)} · ${escapeHtml(taskAssigneeLabel(task, users))}</p>
        <p>${escapeHtml(task.targetDate ? 'Due ' + task.targetDate : task.startDate ? 'Starts ' + task.startDate : 'No date')}${isCompleted(task) ? ' · Done' : ''}</p>
      </article>`;
    }));
  const title = undatedOnly ? 'Tasks without dates' : 'Tasks';
  if (undatedOnly && !items.length) return '';
  return `<h3>${title}</h3><div class="card-grid">${items.join('') || '<p class="goal-summary">No tasks match these filters.</p>'}</div>`;
}

function sortPeriods(a, b) {
  const firstYear = (value) => Number(String(value).match(/\d{4}/)?.[0] || 9999);
  return firstYear(a) - firstYear(b);
}

function timelinePeriods(goals) {
  const periods = new Set(goals.map((goal) => goal.periodLabel));
  const coveredYears = new Set([...periods].flatMap(yearsFromPeriod));
  for (const goal of goals) {
    for (const date of [goal.startDate, goal.targetDate]) {
      const year = yearOfDate(date);
      if (year && !coveredYears.has(year)) periods.add(String(year));
    }
  }
  return [...periods].sort(sortPeriods);
}

function goalBelongsToPeriod(goal, period) {
  return goal.periodLabel === period || goalOverlapsPeriod(goal, period);
}

function renderPeriodColumn(period, goals) {
  return `
    <section class="year-column">
      <button class="year-button" data-period="${escapeHtml(period)}">${escapeHtml(period)}</button>
      ${goals.map((goal) => renderGoalCard(goal, period)).join('') || '<div class="empty-state">No goals</div>'}
    </section>
  `;
}

function dateAccentColor(record) {
  const identity = String(record.id || record.title || '');
  let hash = 2166136261;
  for (const character of identity) {
    hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  }
  return `hsl(${(hash >>> 0) % 360} 76% 65%)`;
}

function renderGoalCard(goal, period) {
  const m = maps();
  const baseChips = (goal.bases || []).slice(0, 2).map((id) => {
    const base = m.bases[id];
    return `<span class="chip" title="${escapeHtml(base?.name || id)}">${base?.emoji || ''} ${escapeHtml(base?.name || id)}</span>`;
  }).join('');

  const owners = goal.ownerIds || [];
  const mainOwner = owners[0];
  const assignments = workAssignmentIds(goal);
  const people = new Set([...owners, ...(goal.participantIds || []), ...assignments.tasks, ...assignments.milestones]);
  const userBubbles = [...people].map((id) => {
    const user = m.users[id];
    const name = user?.name || id;
    const label = id === mainOwner ? name + ' · Main goal owner' : name;
    const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
    const color = /^#[0-9a-f]{3,8}$/i.test(user?.color || '') ? user.color : '#64748b';
    return `<span class="user-bubble${id === mainOwner ? ' user-bubble-main' : ''}" style="background:${color}" role="img" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${escapeHtml(user?.emoji || initials)}</span>`;
  }).join('');

  const milestones = goal.milestones || [];
  const completed = milestones.filter(isCompleted).length;
  const workPeople = workAssignmentNames(goal, m.users);
  const tasks = tasksForGoal(goal);
  const years = yearsFromPeriod(period);
  const startAccent = years.includes(yearOfDate(goal.startDate)) ? ' has-start-date' : '';
  const targetAccent = years.includes(yearOfDate(goal.targetDate)) ? ' has-target-date' : '';
  const dates = [
    goal.startDate && `Start ${escapeHtml(goal.startDate)}`,
    goal.targetDate && `Target ${escapeHtml(goal.targetDate)}`
  ].filter(Boolean);

  return `
    <article class="goal-card${startAccent}${targetAccent}${isCompleted(goal) ? ' is-completed' : ''}" style="--date-accent:${dateAccentColor(goal)}" data-goal-id="${goal.id}">
      <h3 class="goal-title">${goal.emoji || ''} ${escapeHtml(goal.title)}</h3>
      <p class="goal-summary">${escapeHtml(goal.summary || '')}</p>
      ${dates.length ? `<p class="goal-summary">${dates.join(' · ')}</p>` : ''}
      <div class="chips">
        ${isCompleted(goal) ? renderDoneBadge() : `<span class="chip">${escapeHtml(goal.status)}</span>`}
        <span class="chip">${escapeHtml(goal.priority)}</span>
        ${baseChips}
      </div>
      <div class="user-bubbles" aria-label="Goal, task and milestone participants">${userBubbles}</div>
      ${workPeople.tasks ? `<p class="goal-summary">Task assignees · ${escapeHtml(workPeople.tasks)}</p>` : ''}
      ${workPeople.milestones ? `<p class="goal-summary">Milestone owners and participants · ${escapeHtml(workPeople.milestones)}</p>` : ''}
      ${milestones.length ? `<p class="goal-summary">Milestones: ${completed}/${milestones.length}</p>` : ''}
      ${tasks.length ? `<p class="goal-summary">Tasks done: ${tasks.filter(isCompleted).length}/${tasks.length}</p>` : ''}
    </article>
  `;
}

function renderExpandedPeriod(root, period) {
  const goals = filteredGoals().filter((goal) => goalBelongsToPeriod(goal, period));
  const months = buildMonthsForPeriod(period, goals);
  const itemsByMonth = buildMonthlyItems(goals, months);

  root.innerHTML = `
    <div class="year-expanded">
      <div class="view-header">
        <div>
          <h2>${escapeHtml(period)}</h2>
          <p>Monthly execution view. Multi-year periods show every month across the full range.</p>
        </div>
        <div class="timeline-view-actions">
          ${renderCompletedFilter()}
          <button class="nav-button" id="back-to-global">← Global timeline</button>
        </div>
      </div>
      <div class="month-scroll">
        <div class="month-grid">
          ${months.map((month) => renderMonthColumn(month, itemsByMonth[month.key] || [])).join('')}
        </div>
      </div>
      ${renderTaskList(goals, { undatedOnly: true })}
    </div>
  `;

  wireCompletedFilter(root);
  $('#back-to-global')?.addEventListener('click', () => {
    state.selectedPeriod = null;
    render();
  });

  document.querySelectorAll('.month-item').forEach((item) => {
    item.addEventListener('click', () => {
      const goal = state.goals.find((candidate) => candidate.id === item.dataset.goalId);
      if (goal) openDetail(goal);
    });
  });
}

function yearsFromPeriod(period) {
  const found = String(period).match(/\d{4}/g) || [];
  const years = found.map(Number);
  if (!years.length) return [];
  const start = Math.min(...years);
  const end = years.length > 1 ? Math.max(...years) : start;
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function buildMonthsForPeriod(period, goals) {
  let years = yearsFromPeriod(period);
  if (!years.length) {
    years = [...new Set(goals.flatMap((goal) => [goal.startDate, goal.targetDate].filter(Boolean).map((date) => Number(date.slice(0, 4)))))].sort();
  }

  return years.flatMap((year) => MONTH_NAMES.map((name, index) => {
    const month = String(index + 1).padStart(2, '0');
    return {
      key: `${year}-${month}`,
      year,
      month,
      short: `${name} ${year}`,
      name
    };
  }));
}

function yearOfDate(date) {
  return Number(String(date || '').match(/^\d{4}(?=-)/)?.[0] || 0);
}

function goalOverlapsPeriod(goal, period) {
  const years = yearsFromPeriod(period);
  if (!years.length) return false;
  const startYear = yearOfDate(goal.startDate);
  const targetYear = yearOfDate(goal.targetDate);
  return years.some((year) => year === startYear || year === targetYear || (startYear && targetYear && year >= startYear && year <= targetYear));
}

function buildMonthlyItems(goals, months) {
  const output = Object.fromEntries(months.map((month) => [month.key, []]));

  goals.forEach((goal) => {
    const addDateItems = (record, type) => {
      if (!showTimelineItem(record)) return;
      const startMonth = record.startDate?.slice(0, 7);
      const targetMonth = record.targetDate?.slice(0, 7);
      for (const key of new Set([startMonth, targetMonth])) {
        if (!key || !Object.hasOwn(output, key)) continue;
        output[key].push({
          record, type, goal,
          start: key === startMonth ? record.startDate : '',
          target: key === targetMonth ? record.targetDate : ''
        });
      }
    };

    addDateItems(goal, 'goal');

    (goal.milestones || []).forEach((milestone) => {
      addDateItems(milestone, 'milestone');
    });

    for (const { task, type } of taskEntries(goal)) {
      if (taskMatchesUser(task)) addDateItems(task, type);
    }
  });

  return output;
}

function renderMonthColumn(month, items) {
  return `
    <section class="month-card">
      <h3>${escapeHtml(month.short)}</h3>
      ${items.map(renderMonthlyDateCard).join('') || '<p class="goal-summary">No items this month.</p>'}
    </section>
  `;
}

function renderMonthlyDateCard(item) {
  const {record, start, target, type} = item;
  const completed = isCompleted(record);
  const startAccent = start ? ' has-start-date' : '';
  const targetAccent = target ? ' has-target-date' : '';
  const dates = [start, target].filter(Boolean);
  const kind = start && target ? 'Start &amp; Target' : start ? 'Start' : 'Target';
  return `
    <div class="month-item${startAccent}${targetAccent}${completed ? ' is-completed' : ''}" style="--date-accent:${dateAccentColor(record)}" data-goal-id="${item.goal.id}" data-item-id="${escapeHtml(record.id || '')}" data-item-type="${escapeHtml(type)}" data-target-date="${escapeHtml(target)}">
      <span class="month-item-kind">${kind}</span>
      <strong>${iconForItemType(type)} ${escapeHtml(record.title)}</strong><br />
      <small>${escapeHtml([...new Set(dates)].join(' → '))} · ${escapeHtml(item.goal.domain)}</small>
      ${completed ? renderDoneBadge() : ''}
    </div>
  `;
}

function iconForItemType(type) {
  return {
    goal: '▶',
    milestone: '◆',
    task: '☐',
    subtask: '◦'
  }[type] || '•';
}

function wireGoalCards() {
  document.querySelectorAll('.goal-card').forEach((card) => {
    card.addEventListener('click', () => {
      const goal = state.goals.find((candidate) => candidate.id === card.dataset.goalId);
      if (goal) openDetail(goal);
    });
  });
}

function openDetail(goal) {
  const m = maps();
  const panel = $('#detail-panel');
  const backdrop = $('#panel-backdrop');
  const people = [...new Set([...(goal.ownerIds || []), ...(goal.participantIds || [])])]
    .map((id) => m.users[id]?.name)
    .filter(Boolean)
    .join(', ');
  const workPeople = workAssignmentNames(goal, m.users);
  const bases = (goal.bases || []).map((id) => m.bases[id]).filter(Boolean);
  const linkedResources = state.resources.filter((resource) => (resource.relatedGoals || []).includes(goal.id));
  const linkedDecisions = state.decisions.filter((decision) => (decision.relatedGoals || []).includes(goal.id));

  $('#detail-content').innerHTML = `
    <h2 class="detail-title" data-goal-edit="title">${goal.emoji || ''} ${escapeHtml(goal.title)}</h2>
    <p data-goal-edit="summary">${escapeHtml(goal.summary || '') || 'Add summary'}</p>
    <div class="chips">
      <span class="chip">${escapeHtml(goal.domain)}</span>
      <span class="chip">${escapeHtml(goal.category || '')}</span>
      <span class="chip" data-goal-edit="status">${escapeHtml(goal.status)}</span>
      <span class="chip">${escapeHtml(goal.priority)}</span>
    </div>
    <div class="detail-meta">
      <div data-goal-edit="startDate"><span>Start date</span>${escapeHtml(goal.startDate || '—')}</div>
      <div data-goal-edit="targetDate"><span>Target date</span>${escapeHtml(goal.targetDate || '—')}</div>
      <div data-goal-edit="assignments"><span>Goal owners and participants</span>${escapeHtml(people || '—')}</div>
      ${workPeople.tasks ? `<div data-goal-edit="taskAssignments"><span>Task assignees</span>${escapeHtml(workPeople.tasks)}</div>` : ''}
      ${workPeople.milestones ? `<div data-goal-edit="milestoneAssignments"><span>Milestone owners and participants</span>${escapeHtml(workPeople.milestones)}</div>` : ''}
      <div data-goal-edit="periodLabel"><span>Period</span>${escapeHtml(goal.periodLabel || '—')}</div>
    </div>
    <h3>Related bases</h3>
    <div class="chips">${bases.map((base) => `<span class="chip">${base.emoji} ${escapeHtml(base.name)}</span>`).join('') || '<span class="chip">No bases</span>'}</div>
    <h3>Milestones</h3>
    <ul class="milestone-list">${(goal.milestones || []).map((milestone) => renderMilestoneDetail(goal, milestone)).join('') || '<li>No milestones yet.</li>'}</ul>
    <h3>Tasks</h3>
    <ul class="task-list">${taskEntries(goal).map(({ task }) => `<li data-edit-task-id="${escapeHtml(task.id || '')}"><strong>${escapeHtml(task.title)}</strong><br><small>${escapeHtml(taskAssigneeLabel(task, m.users))} · ${escapeHtml(task.status)} · target ${escapeHtml(task.targetDate || '—')}</small></li>`).join('') || '<li>No tasks yet.</li>'}</ul>
    <h3>Linked resources</h3>
    <ul class="task-list">${linkedResources.map((resource) => `<li><strong>${escapeHtml(resource.title)}</strong><br><small>${escapeHtml(resource.resourceType)} · ${escapeHtml(resource.status)}</small><p>${escapeHtml(resource.summary || '')}</p></li>`).join('') || '<li>No resources linked yet.</li>'}</ul>
    <h3>Decisions</h3>
    <ul class="task-list">${linkedDecisions.map((decision) => `<li><strong>${escapeHtml(decision.title)}</strong><br><small>${escapeHtml(decision.date)}</small><p>${escapeHtml(decision.summary || '')}</p></li>`).join('') || '<li>No decisions linked yet.</li>'}</ul>
    <h3>Notes</h3>
    <p>${escapeHtml(goal.notes || 'No notes yet.')}</p>
  `;

  wireMilestoneDetailItems();
  panel?.classList.add('open');
  panel?.setAttribute('aria-hidden', 'false');
  if (backdrop) backdrop.hidden = false;
}

function renderMilestoneDetail(goal, milestone) {
  const users = maps().users;
  const people = [...new Set([...(milestone.ownerIds || []), ...(milestone.participantIds || [])])]
    .map((id) => users[id]?.name || id).join(', ');
  const targetDate = milestone.targetDate || '';
  const isClickable = Boolean(targetDate);
  return `
    <li class="${isClickable ? 'detail-clickable' : ''}" data-detail-item-id="${escapeHtml(milestone.id || '')}" data-goal-id="${escapeHtml(goal.id)}" data-target-date="${escapeHtml(targetDate)}" ${isClickable ? 'tabindex="0" role="button"' : ''}>
      <strong>${escapeHtml(milestone.title)}</strong><br>
      <small>${escapeHtml(milestone.status)} · target ${escapeHtml(targetDate || '—')}</small>
      ${people ? `<p>Milestone owners and participants · ${escapeHtml(people)}</p>` : ''}
      <p>${escapeHtml(milestone.summary || '')}</p>
      ${isClickable ? '<span class="detail-item-hint">Click to open this milestone in timeline</span>' : ''}
    </li>
  `;
}

function wireMilestoneDetailItems() {
  document.querySelectorAll('#detail-content .milestone-list li.detail-clickable').forEach((item) => {
    item.addEventListener('click', () => navigateToMilestone(item));
    item.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      navigateToMilestone(item);
    });
  });
}

function navigateToMilestone(detailItem) {
  const targetDate = detailItem.dataset.targetDate;
  const goalId = detailItem.dataset.goalId;
  const detailItemId = detailItem.dataset.detailItemId || '';
  if (!targetDate || !goalId) return;

  const year = targetDate.slice(0, 4);
  const monthKey = targetDate.slice(0, 7);
  closeDetail();
  state.view = 'timeline';
  state.selectedPeriod = year;
  render();

  setTimeout(() => {
    const goalSelector = `.month-item[data-goal-id="${CSS.escape(goalId)}"]`;
    const exactSelector = detailItemId ? `${goalSelector}[data-item-id="${CSS.escape(detailItemId)}"][data-target-date="${CSS.escape(targetDate)}"]` : '';
    const candidates = Array.from(document.querySelectorAll(goalSelector));
    const match = (exactSelector ? document.querySelector(exactSelector) : null)
      || candidates.find((item) => (item.dataset.targetDate || '').startsWith(monthKey))
      || candidates.find((item) => (item.querySelector('small')?.textContent || '').includes(monthKey))
      || candidates[0];
    if (!match) return;

    document.querySelectorAll('.detail-navigation-target').forEach((item) => item.classList.remove('detail-navigation-target'));
    match.classList.add('detail-navigation-target');
    match.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'center' });
    setTimeout(() => match.classList.remove('detail-navigation-target'), 2600);
  }, 100);
}

function closeDetail() {
  $('#detail-panel')?.classList.remove('open');
  $('#detail-panel')?.setAttribute('aria-hidden', 'true');
  const backdrop = $('#panel-backdrop');
  if (backdrop) backdrop.hidden = true;
}

function renderBases(root) {
  const goals = filteredGoals();
  root.innerHTML = `
    <div class="view-header"><div><h2>Bases</h2><p>See how each civilization base is covered by the roadmap.</p></div></div>
    <div class="card-grid">
      ${(state.config.bases || []).map((base) => {
        const related = goals.filter((goal) => (goal.bases || []).includes(base.id));
        return `<article class="base-card"><h3>${base.emoji} ${escapeHtml(base.name)}</h3><p class="goal-summary">${escapeHtml(base.description)}</p><span class="chip">${related.length} goals</span><ul class="task-list">${related.slice(0, 6).map((goal) => `<li>${goal.emoji || ''} ${escapeHtml(goal.periodLabel)} · ${escapeHtml(goal.title)}</li>`).join('') || '<li>No goals yet.</li>'}</ul></article>`;
      }).join('')}
    </div>
  `;
}

function renderDashboard(root) {
  const goals = filteredGoals();
  const baseCounts = Object.fromEntries((state.config.bases || []).map((base) => [base.id, 0]));
  const domainCounts = {};

  goals.forEach((goal) => {
    (goal.bases || []).forEach((id) => { baseCounts[id] = (baseCounts[id] || 0) + 1; });
    domainCounts[goal.domain] = (domainCounts[goal.domain] || 0) + 1;
  });

  const overdue = getOverdueMilestones(goals);

  root.innerHTML = `
    <div class="view-header"><div><h2>Dashboard</h2><p>Coverage, neglected areas and execution signals.</p></div></div>
    <div class="card-grid">
      <article class="stat-card"><h3>${goals.length}</h3><p>Total goals</p></article>
      <article class="stat-card"><h3>${state.ideas.length}</h3><p>Inbox ideas</p></article>
      <article class="stat-card"><h3>${state.resources.length}</h3><p>Resources</p></article>
      <article class="stat-card"><h3>${overdue.length}</h3><p>Overdue milestones</p></article>
    </div>
    ${renderTaskList(goals)}
    <h3>Goals by base</h3>
    <div class="card-grid">${(state.config.bases || []).map((base) => `<article class="stat-card"><h3>${base.emoji} ${baseCounts[base.id] || 0}</h3><p>${escapeHtml(base.name)}</p></article>`).join('')}</div>
    <h3>Goals by domain</h3>
    <div class="card-grid">${Object.entries(domainCounts).map(([domain, count]) => `<article class="stat-card"><h3>${count}</h3><p>${escapeHtml(domain)}</p></article>`).join('')}</div>
  `;
}

function getOverdueMilestones(goals) {
  const today = new Date().toISOString().slice(0, 10);
  return goals.flatMap((goal) => (goal.milestones || []).map((milestone) => ({ ...milestone, goal })))
    .filter((milestone) => milestone.targetDate && milestone.targetDate < today && !milestone.completedDate && milestone.status !== 'completed');
}

function renderKnowledge(root) {
  root.innerHTML = `
    <div class="view-header"><div><h2>Knowledge Log</h2><p>Books, notes, suppliers, products, papers, courses and useful references.</p></div></div>
    <div class="card-grid">${state.resources.map((resource) => `<article class="resource-card"><h3>${resource.resourceType === 'book' ? '📘' : '📎'} ${escapeHtml(resource.title)}</h3><p class="goal-summary">${escapeHtml(resource.summary || '')}</p><div class="chips"><span class="chip">${escapeHtml(resource.resourceType)}</span><span class="chip">${escapeHtml(resource.status)}</span></div></article>`).join('') || '<div class="empty-state">No resources yet.</div>'}</div>
  `;
}

function renderIdeas(root) {
  root.innerHTML = `
    <div class="view-header"><div><h2>Ideas Inbox</h2><p>Unclassified ideas before deciding whether they become goals, milestones, tasks or resources.</p></div></div>
    <div class="card-grid">${state.ideas.map((idea) => `<article class="idea-card"><h3>${idea.emoji || '💡'} ${escapeHtml(idea.title)}</h3><p class="goal-summary">${escapeHtml(idea.summary || '')}</p><div class="chips"><span class="chip">${escapeHtml(idea.status)}</span><span class="chip">${escapeHtml(idea.decisionStatus || 'needs-review')}</span><span class="chip">${escapeHtml(idea.suggestedDomain || '')}</span></div></article>`).join('') || '<div class="empty-state">No ideas yet.</div>'}</div>
  `;
}

async function init() {
  await loadData();
  setupFilters();
  setupNavigation();
  render();
}

init();
