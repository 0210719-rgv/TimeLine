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
    save(workspace,row){return request('/rest/v1/rpc/save_timeline_document',{method:'POST',body:{w:workspace,c:row.collection,d:row.document_id,payload:row.body,expected_revision:row.revision??0,archive_document:row.archived??false}});}
  };
}
