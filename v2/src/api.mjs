// Read-only context projection. No wellness data, tokens, or arbitrary document bodies.
export function projectContext(rows,{query='',kind='all'}={}) {
  const allowed=new Set(['goals','ideas','resources','decisions','reviews']);
  const items=[];
  const string=v=>typeof v==='string'?v:'';
  for(const row of Array.isArray(rows)?rows:[]){
    if(!row||row.archived||!allowed.has(row.collection))continue;
    const body=row.body||{};
    const href=row.collection==='goals'?'/timeline?goal='+encodeURIComponent(row.document_id):'/timeline';
    items.push({kind:row.collection,title:string(body.title)||string(body.name)||'Untitled record',summary:string(body.summary),href});
    if(row.collection!=='goals')continue;
    const add=(entry,kind,parent)=>{
      if(!entry||typeof entry!=='object'||entry.archived)return;
      const title=string(entry.title)||string(entry.name)||string(entry.label);
      if(!title.trim())return;
      items.push({kind,title,summary:[parent,entry.status,entry.targetDate||entry.dueDate||entry.date].map(string).filter(Boolean).join(' · '),href});
    };
    for(const task of Array.isArray(body.tasks)?body.tasks:[])add(task,'task',body.title);
    for(const milestone of Array.isArray(body.milestones)?body.milestones:[]){
      if(!milestone||milestone.archived)continue;
      add(milestone,'milestone',body.title);
      for(const task of Array.isArray(milestone.tasks)?milestone.tasks:[])add(task,'task',milestone.title||body.title);
    }
  }
  const q=string(query).trim().toLowerCase();
  return items.filter(item=>(kind==='all'||item.kind===kind)&&[item.title,item.summary,item.kind].some(v=>v.toLowerCase().includes(q)));
}

export function createApi({url,key,transport=fetch,storage=null}) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || typeof key !== 'string' || !key.startsWith('sb_publishable_')) throw Error('A Supabase project URL and publishable key are required');
  let token = null, refreshToken=null, expiresAt=0, pendingRefresh=null, generation=0;
  const storageKey='orbit-session:'+url;
  function clear(){token=null;refreshToken=null;expiresAt=0;generation++;try{storage?.removeItem(storageKey);}catch{}}
  function remember(result){
    if(!result?.access_token||!result?.refresh_token)throw Error('Invalid sign-in response');
    token=result.access_token;refreshToken=result.refresh_token;expiresAt=Date.now()+Number(result.expires_in||3600)*1000;
    try{storage?.setItem(storageKey,JSON.stringify({refreshToken}));}catch{}
  }
  async function refresh(){
    if(!refreshToken)throw Error('Sign in first');
    if(pendingRefresh)return pendingRefresh;
    const version=generation;
    pendingRefresh=(async()=>{
      try{const result=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:refreshToken},auth:false});if(version!==generation)throw Error('Session changed');remember(result);return true;}
      catch(error){if(version===generation)clear();throw error;}
      finally{pendingRefresh=null;}
    })();
    return pendingRefresh;
  }
  async function request(path,{method='GET',body,auth=true}={}) {
    if(auth&&(!token||Date.now()+30000>=expiresAt))await refresh();
    const response=await transport(url+path,{method,headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:'no-store'});
    const result=await response.json().catch(()=>null);
    if (!response.ok) throw Error(result?.message || result?.msg || `Request failed (${response.status})`);
    return result;
  }
  return {
    async billing(action,body={}){
      if(!['checkout','portal','status'].includes(action))throw Error('Invalid billing action');
      const version=generation;
      if(!token||Date.now()+30000>=expiresAt)await refresh();
      if(version!==generation)throw Error('Session changed');
      const r=await transport('/billing/'+action,{method:'POST',redirect:'error',cache:'no-store',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
      if(!r.ok||version!==generation)throw Error(r.status===409?'conflict':'Billing unavailable');
      return r.json();
    },
    async assistantConsent(body){
      const version=generation;
      if(!token||Date.now()+30000>=expiresAt)await refresh();
      if(version!==generation)throw Error('Session changed');
      const response=await transport('/oauth/consent',{method:'POST',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
      if(!response.ok)throw Error(response.status===503?'Assistant OAuth is awaiting server configuration.':'Orbit could not authorize this connection.');
      return response.json();
    },
    knowledge(w,op,args={}){return request('/rest/v1/rpc/orbit_context',{method:'POST',body:{w,op,args}});},
    assistantConnections(){return request('/rest/v1/orbit_assistant_connections?select=id,workspace_id,client_id,can_add_task,can_update_task_status,can_update_goal_status,can_edit_timeline,can_create_goals,can_manage_domains,created_at&revoked_at=is.null&order=created_at.desc');},
    revokeAssistant(connection){return request('/rest/v1/rpc/revoke_orbit_assistant_connection',{method:'POST',body:{connection}});},
    async github(body){
      const version=generation;
      if(!token||Date.now()+30000>=expiresAt)await refresh();
      if(version!==generation)throw Error('Session changed');
      return transport('/api/github/service',{method:'POST',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    },
    async signIn(email,password) { clear();const version=generation;const result=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password},auth:false});if(version!==generation)throw Error('Session changed');remember(result);return result.user; },
    async signUp(email,password,redirectTo){await request('/auth/v1/signup?redirect_to='+encodeURIComponent(redirectTo),{method:'POST',body:{email,password},auth:false});},
    async getCatalog(){const [apps,plans,planApps]=await Promise.all([
      request('/rest/v1/orbit_apps?select=id,name,description,route,available&order=id',{auth:false}),
      request('/rest/v1/orbit_plans?select=id,name,available&order=id',{auth:false}),
      request('/rest/v1/orbit_plan_apps?select=plan_id,app_id',{auth:false})
    ]);return {apps,plans,planApps};},
    account(){return request('/auth/v1/user');},
    async accessGrants(){return request('/rest/v1/orbit_access_grants?select=plan_id,source,starts_at,ends_at,revoked_at&order=starts_at.desc');},
    hasAppAccess(app){return request('/rest/v1/rpc/orbit_has_access',{method:'POST',body:{app}});},
    ensureWorkspace(){return request('/rest/v1/rpc/ensure_orbit_workspace',{method:'POST',body:{}});},
    async appDocuments(workspace,app){const filter='/rest/v1/orbit_app_documents?workspace_id=eq.'+encodeURIComponent(workspace)+'&app_id=eq.'+encodeURIComponent(app)+'&select=document_id,body,revision,archived,updated_at&order=updated_at.desc,document_id';const rows=[];for(let offset=0;;offset+=500){const batch=await request(filter+'&limit=500&offset='+offset);rows.push(...batch);if(batch.length<500)return rows;}},
    saveAppDocument(workspace,app,row){return request('/rest/v1/rpc/save_orbit_app_document',{method:'POST',body:{w:workspace,app,d:row.document_id,payload:row.body,expected_revision:row.revision??0,archive_document:row.archived??false}});},
    async restoreSession(){try{refreshToken=JSON.parse(storage?.getItem(storageKey)||'null')?.refreshToken||null;}catch{clear();}if(!refreshToken)return false;await refresh();return true;},
    async recoverPassword(email,redirectTo) { await request('/auth/v1/recover'+(redirectTo?'?redirect_to='+encodeURIComponent(redirectTo):''),{method:'POST',body:{email},auth:false}); },
    async resetPassword(accessToken,password) {
      if (!accessToken) throw Error('Open a fresh password recovery link.');
      clear();token=accessToken;expiresAt=Date.now()+60000;
      try { await request('/auth/v1/user',{method:'PUT',body:{password}}); }
      finally { clear(); }
    },
    signOut(){const previous=token;clear();if(previous)void transport(url+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:`Bearer ${previous}`},cache:'no-store'}).catch(()=>{});},
    workspaces(){return request('/rest/v1/workspaces?select=id,name&order=name');},
    async documents(workspace){
      const filter=encodeURIComponent(workspace); let rows=[];
      for(let offset=0;;offset+=500){const batch=await request(`/rest/v1/timeline_documents?workspace_id=eq.${filter}&select=collection,document_id,body,revision,archived&order=collection,document_id&limit=500&offset=${offset}`); rows.push(...batch); if(batch.length<500)return rows;}
    },
    async context(workspace,options={}){
      const version=generation;
      if(!await request('/rest/v1/rpc/orbit_has_access',{method:'POST',body:{app:'timeline'}}))throw Error('TimeLine access is required');
      if(version!==generation)throw Error('Session changed');
      const memberships=await request('/rest/v1/workspaces?select=id');
      if(version!==generation||!memberships.some(w=>w.id===workspace))throw Error('Workspace access is required');
      const filter=encodeURIComponent(workspace), rows=[];
      for(let offset=0;;offset+=500){
        const batch=await request('/rest/v1/timeline_documents?workspace_id=eq.'+filter+'&archived=eq.false&collection=in.(goals,ideas,resources,decisions,reviews)&select=collection,document_id,body,archived&order=collection,document_id&limit=500&offset='+offset);
        if(version!==generation)throw Error('Session changed');
        rows.push(...batch);if(batch.length<500)break;
      }
      return projectContext(rows,options);
    },
    saveMove(w,pair){return request('/rest/v1/rpc/save_timeline_move',{method:'POST',body:{w,documents:pair.map(({body,revision})=>({id:body.id,revision,body}))}});},
    save(workspace,row){return request('/rest/v1/rpc/save_timeline_document',{method:'POST',body:{w:workspace,c:row.collection,d:row.document_id,payload:row.body,expected_revision:row.revision??0,archive_document:row.archived??false}});}
  };
}

