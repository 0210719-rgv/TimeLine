const previewOrigin = 'https://orbit-foundation.timeline-7xu.pages.dev';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const toBase64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const fromBase64 = value => Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), char => char.charCodeAt(0));

export async function onRequest({request, env}) {
  const reply = (data, status = 200) => Response.json(data, { status, headers: {'Cache-Control':'private, no-store'} });
  if (new URL(request.url).origin !== previewOrigin) return reply({}, 404);
  if (request.method !== 'POST') return reply({}, 405);
  if (!env.ORBIT_ASSISTANT_KEY || env.ORBIT_ASSISTANT_KEY.length < 32) return reply({error:'Assistant access is disabled'}, 503);
  const authorization = request.headers.get('Authorization') || '';
  if (!authorization.startsWith('Bearer ')) return reply({}, 401);
  const bearer = authorization.slice(7);
  const body = await request.json().catch(() => null);
  if (!body || !validId(body.workspace)) return reply({error:'Workspace required'}, 400);
  const {workspace, action} = body;
  try {
    const hash = await crypto.subtle.digest('SHA-256', encoder.encode(env.ORBIT_ASSISTANT_KEY));
    const key = await crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt','decrypt']);
    let orbitToken = bearer;
    if (action === 'grant') {
      if (request.headers.get('Origin') !== previewOrigin) return reply({}, 403);
    } else {
      try {
        const [prefix, iv, encrypted] = bearer.split('.');
        if (prefix !== 'orbit_assistant') return reply({}, 401);
        const clear = await crypto.subtle.decrypt({name:'AES-GCM', iv:fromBase64(iv)}, key, fromBase64(encrypted));
        const grant = JSON.parse(decoder.decode(clear));
        if (grant.until <= Date.now() || grant.workspace !== workspace) return reply({}, 403);
        if (action === 'add_task' && !grant.write) return reply({}, 403);
        orbitToken = grant.token;
      } catch {
        return reply({}, 401);
      }
    }

    const supabase = async (path, data) => {
      const response = await fetch(env.SUPABASE_URL + path, {
        method: data === undefined ? 'GET' : 'POST',
        redirect:'manual',
        headers:{Authorization:'Bearer '+orbitToken, apikey:env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type':'application/json'},
        ...(data === undefined ? {} : {body:JSON.stringify(data)})
      });
      if (!response.ok) throw Object.assign(new Error('Supabase request failed'), {status:response.status});
      return response.json();
    };
    await supabase('/auth/v1/user');
    if (!await supabase('/rest/v1/rpc/orbit_has_access',{app:'timeline'})) return reply({},403);
    const memberships = await supabase('/rest/v1/workspaces?select=id&id=eq.' + workspace);
    if (!memberships.some(row => row.id === workspace)) return reply({},403);
    if (action === 'grant') {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const claims = JSON.parse(decoder.decode(fromBase64(orbitToken.split('.')[1])));
      const until = Math.min(Date.now()+15*60*1000, claims.exp*1000);
      if (!Number.isFinite(until) || until <= Date.now()) return reply({},401);
      const data = encoder.encode(JSON.stringify({workspace, until, write:body.write === true, token:orbitToken}));
      const encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv},key,data);
      return reply({token:'orbit_assistant.'+toBase64(iv)+'.'+toBase64(encrypted), expiresAt:new Date(until).toISOString()});
    }
    const goalsPath = '/rest/v1/timeline_documents?workspace_id=eq.' + workspace + '&collection=eq.goals&archived=eq.false';
    if (action === 'list') {
      const offset = body.offset ?? 0;
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 5000) return reply({},400);
      const goals = await supabase(goalsPath+'&select=document_id,revision,body&order=document_id&limit=25&offset='+offset);
      const task = value => ({id:value.id,title:value.title,status:value.status,date:value.dueDate||value.targetDate||value.date});
      const tasks = values => Array.isArray(values) ? values.filter(value => value && !value.archived).map(task) : [];
      return reply({goals:goals.map(goal=>({
        ...task(goal.body), id:goal.document_id, revision:goal.revision, 
        tasks:tasks(goal.body.tasks),
        milestones:Array.isArray(goal.body.milestones) ? goal.body.milestones.filter(item=>item && !item.archived).map(item=>({...task(item),tasks:tasks(item.tasks)})) : []
      })),nextOffset:goals.length===25?offset+25:null});
    }
    if (action !== 'add_task') return reply({},400);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length>200 || !validId(body.goal) || !validId(body.taskId) || !Number.isSafeInteger(body.revision) || body.revision < 1) return reply({},400);
    const [goal] = await supabase(goalsPath+'&document_id=eq.'+body.goal+'&select=body,revision');
    if (!goal) return reply({},404);
    const tasks = goal.body.tasks ?? [];
    if (!Array.isArray(tasks)) return reply({},409);
    const existing = tasks.find(item=>item?.id===body.taskId);
    if (existing) return existing.title===title ? reply({id:body.taskId,revision:goal.revision}) : reply({},409);
    if (goal.revision!==body.revision) return reply({error:'Goal changed. Read it again before retrying.'},409);
    const saved = await supabase('/rest/v1/rpc/save_timeline_document',{
      w:workspace,c:'goals',d:body.goal,expected_revision:body.revision,archive_document:false,
      payload:{...goal.body,tasks:[...tasks,{id:body.taskId,title,status:'planned'}]}
    });
    return reply({id:body.taskId,revision:(Array.isArray(saved)?saved[0]:saved)?.revision},201);
  } catch (error) {
    const status = [401,403,409].includes(error.status) ? error.status : 502;
    return reply({error:'Orbit could not complete the request'},status);
  }
}
