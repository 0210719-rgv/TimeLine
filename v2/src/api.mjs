export function createApi({url,key,transport=fetch}) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || typeof key !== 'string' || !key.startsWith('sb_publishable_')) throw Error('A Supabase project URL and publishable key are required');
  let token = null;
  async function request(path,{method='GET',body,auth=true}={}) {
    if(auth&&!token) throw Error('Sign in first');
    const response=await transport(url+path,{method,headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:'no-store'});
    const result=await response.json().catch(()=>null);
    if (!response.ok) throw Error(result?.message || result?.msg || `Request failed (${response.status})`);
    return result;
  }
  return {
    async signIn(email,password) { const result=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password},auth:false}); token=result.access_token; return result.user; },
    async recoverPassword(email) { await request('/auth/v1/recover',{method:'POST',body:{email},auth:false}); },
    async resetPassword(accessToken,password) {
      if (!accessToken) throw Error('Open a fresh password recovery link.');
      token=accessToken;
      try { await request('/auth/v1/user',{method:'PUT',body:{password}}); }
      finally { token=null; }
    },
    signOut(){token=null;},
    workspaces(){return request('/rest/v1/workspaces?select=id,name&order=name');},
    async documents(workspace){
      const filter=encodeURIComponent(workspace); let rows=[];
      for(let offset=0;;offset+=500){const batch=await request(`/rest/v1/timeline_documents?workspace_id=eq.${filter}&select=collection,document_id,body,revision,archived&order=collection,document_id&limit=500&offset=${offset}`); rows.push(...batch); if(batch.length<500)return rows;}
    },
    save(workspace,row){return request('/rest/v1/rpc/save_timeline_document',{method:'POST',body:{w:workspace,c:row.collection,d:row.document_id,payload:row.body,expected_revision:row.revision??0,archive_document:row.archived??false}});}
  };
}
