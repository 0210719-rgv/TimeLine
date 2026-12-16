export const orbitOrigin = 'https://orbit-foundation.timeline-7xu.pages.dev';
export const resource = orbitOrigin+'/mcp';
export const metadataUrl = orbitOrigin+'/.well-known/oauth-protected-resource/mcp';
const claude = {id:'orbit-claude-preview',name:'claude',callbacks:['https://claude.ai/api/mcp/auth_callback','https://claude.com/api/mcp/auth_callback']};
const grok = {id:'https://grok.com/oauth/mcp-client.json',name:'grok',callbacks:['https://grok.com/connectors-oauth-exchange-code/','https://console.x.ai/connectors-oauth-exchange-code/']};
const chatgpt = {id:'https://chatgpt.com/oauth/client.json',name:'chatgpt',callbacks:['https://chatgpt.com/connector_platform_oauth_redirect']};
const clients = [claude,grok,chatgpt];
const findClient = id => clients.find(client=>client.id===id);
const challengePattern = /^[A-Za-z0-9_-]{43}$/;
const encoder = new TextEncoder();
const jsonHeaders = {'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
export const reply = (value,status=200,headers={})=>Response.json(value,{status,headers:{...jsonHeaders,...headers}});
const b64 = bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const digest = value=>crypto.subtle.digest('SHA-256',encoder.encode(value));
const hash = async value=>'\\x'+Array.from(new Uint8Array(await digest(value)),byte=>byte.toString(16).padStart(2,'0')).join('');
const random = prefix=>prefix+b64(crypto.getRandomValues(new Uint8Array(32)));
export const configured = env=>Boolean(env.ORBIT_ASSISTANT_BROKER_KEY && env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY);
export const unauthorized = ()=>reply({error:'invalid_token'},401,{'WWW-Authenticate':'Bearer resource_metadata="'+metadataUrl+'"'});
export const protectedResource = {resource,authorization_servers:[orbitOrigin],bearer_methods_supported:['header'],scopes_supported:['timeline']};
export const issuer = {
 issuer:orbitOrigin,authorization_endpoint:orbitOrigin+'/oauth/authorize',
 token_endpoint:orbitOrigin+'/oauth/token',registration_endpoint:orbitOrigin+'/oauth/register',
 response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],
 code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none'],
 scopes_supported:['timeline'],client_id_metadata_document_supported:true,authorization_response_iss_parameter_supported:true
};
function validAuthorization(params) {
 const client=findClient(params.get('client_id'));
 return client?.callbacks.includes(params.get('redirect_uri'))
   && params.get('response_type')==='code' && params.get('code_challenge_method')==='S256'
   && challengePattern.test(params.get('code_challenge')||'') && (params.get('state')||'').length<=2048
   && (!params.has('resource') || params.get('resource')===resource)
   && (!params.get('scope') || params.get('scope')==='timeline');
}
async function database(env,path,{data,bearer,privileged=false}={}) {
 const key=env.SUPABASE_PUBLISHABLE_KEY;
 const response=await fetch(env.SUPABASE_URL+path,{
   method:data===undefined?'GET':'POST',redirect:'manual',
   headers:{apikey:key,Authorization:'Bearer '+(bearer||key),'Content-Type':'application/json'},
   ...(data===undefined?{}:{body:JSON.stringify(privileged?{...data,broker_key:env.ORBIT_ASSISTANT_BROKER_KEY}:data)})
 });
 if(!response.ok)throw Object.assign(new Error('Database rejected the request'),{status:response.status});
 return response.json();
}
const broker = (env,name,data)=>database(env,'/rest/v1/rpc/'+name,{data,privileged:true});
export async function oauth({request,env}) {
 const url=new URL(request.url);
 if(url.origin!==orbitOrigin)return reply({},404);
 if(!configured(env))return reply({error:'temporarily_unavailable'},503);
 try {
   if(url.pathname==='/oauth/register'&&request.method==='POST') {
     const client=await request.json();
     const registered=Array.isArray(client.redirect_uris) && client.redirect_uris.length && clients.find(entry=>client.redirect_uris.every(uri=>entry.callbacks.includes(uri)));
     if(!registered||
       !['none',undefined].includes(client.token_endpoint_auth_method))return reply({error:'invalid_client_metadata'},400);
     return reply({client_id:registered.id,redirect_uris:client.redirect_uris,token_endpoint_auth_method:'none',
       grant_types:['authorization_code','refresh_token'],response_types:['code'],scope:'timeline'},201);
   }
   if(url.pathname==='/oauth/authorize'&&request.method==='GET'){
     if(!validAuthorization(url.searchParams))return reply({error:'invalid_request'},400);
     return new Response(null,{status:303,headers:{...jsonHeaders,Location:orbitOrigin+'/integrations?assistant='+findClient(url.searchParams.get('client_id')).name+'&'+url.searchParams}});
   }
   if(url.pathname==='/oauth/consent'&&request.method==='POST'){
     if(request.headers.get('Origin')!==orbitOrigin)return reply({},403);
     const body=await request.json();
     const params=new URLSearchParams(body.authorization);
     if(!validAuthorization(params))return reply({error:'invalid_request'},400);
     const bearer=request.headers.get('Authorization')?.match(/^Bearer ([\w.-]+)$/)?.[1];
     if(!bearer)return unauthorized();
     const user=await database(env,'/auth/v1/user',{bearer});
     if(!user?.id)return unauthorized();
     const next=new URL(params.get('redirect_uri'));
     next.searchParams.set('iss',orbitOrigin);
     if(params.has('state'))next.searchParams.set('state',params.get('state'));
     if(body.deny===true){next.searchParams.set('error','access_denied');return reply({url:next.href});}
     if(typeof body.workspace!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(body.workspace))return reply({},400);
     if(await database(env,'/rest/v1/rpc/orbit_has_access',{bearer,data:{app:'timeline'}})!==true)return reply({},403);
     const code=random('oc_');
     const create=body.createGoals===true;
     const expanded=create||body.editTimeline===true||body.manageDomains===true;
     await broker(env,create?'issue_orbit_assistant_code_v5':expanded?'issue_orbit_assistant_code_v4':body.updateGoalStatus===true?'issue_orbit_assistant_code_v3':'issue_orbit_assistant_code_v2',{
       owner_id:user.id,workspace:body.workspace,client:findClient(params.get('client_id')).id,allow_task:body.write===true,
       allow_status:body.updateStatus===true,
       ...(expanded||body.updateGoalStatus===true?{allow_goal_status:body.updateGoalStatus===true}:{}),
       ...(create?{allow_create:true}:{}),
       ...(expanded?{allow_edit:body.editTimeline===true,allow_domains:body.manageDomains===true}:{}),
       redirect_target:params.get('redirect_uri'),pkce_challenge:params.get('code_challenge'),code_hash:await hash(code)
     });
     next.searchParams.set('code',code);
     return reply({url:next.href});
   }
   if(url.pathname==='/oauth/token'&&request.method==='POST'){
     const form=new URLSearchParams(await request.text());
     const type=form.get('grant_type');
     const client=findClient(form.get('client_id'));
     if(!client || (form.has('resource')&&form.get('resource')!==resource))return reply({error:'invalid_client'},400);
     if(!['authorization_code','refresh_token'].includes(type))return reply({error:'unsupported_grant_type'},400);
     const previous=form.get(type==='authorization_code'?'code':'refresh_token');
     const expectedPrefix=type==='authorization_code'?'oc_':'or_';
     if(!previous||!previous.startsWith(expectedPrefix)||previous.length!==46)return reply({error:'invalid_grant'},400);
     const verifier=form.get('code_verifier')||'';
     if(type==='authorization_code'&&(!client.callbacks.includes(form.get('redirect_uri'))||!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)))return reply({error:'invalid_grant'},400);
     const access=random('oa_'),refresh=random('or_');
     const connection=await broker(env,'exchange_orbit_assistant_credential',{
       previous_hash:await hash(previous),credential_kind:type,client:client.id,redirect_target:form.get('redirect_uri'),
       pkce_challenge:type==='authorization_code'?b64(await digest(verifier)):null,access_hash:await hash(access),refresh_hash:await hash(refresh)
     });
     if(!connection)return reply({error:'invalid_grant'},400);
     return reply({access_token:access,refresh_token:refresh,token_type:'Bearer',expires_in:3600,scope:'timeline'});
   }
   return reply({},404);
 } catch(error) {
   return reply({error:'request_failed'},[400,401,403].includes(error.status)?error.status:502);
 }
}
export async function invoke(env,token,operation,input) {
 if(!/^oa_[A-Za-z0-9_-]{43}$/.test(token))return {error:'invalid_token'};
 return broker(env,'orbit_assistant_tool',{token_hash_input:await hash(token),operation,input});
}

export async function editDocuments(env,token,workspace,operation,ids,writes) {
 if(!/^oa_[A-Za-z0-9_-]{43}$/.test(token))return {error:'invalid_token'};
 if(operation==='create_goal')return broker(env,'orbit_assistant_create_goal',{
   token_hash_input:await hash(token),requested_workspace:workspace??null,payload:writes[0].body
 });
 return broker(env,'orbit_assistant_edit_documents',{
   token_hash_input:await hash(token),requested_workspace:workspace??null,operation,ids,writes
 });
}

export async function invokeContext(env,token,op,args){
 return broker(env,'orbit_context',{w:null,op,args,token_hash_input:await hash(token)});
}
