const origin='https://orbit-foundation.timeline-7xu.pages.dev'
const client='Iv23liu5FW13uHtgLI9q'
const callback=origin+'/api/github/callback'
const enc=new TextEncoder()
const b64=data=>btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const digest=x=>crypto.subtle.digest('SHA-256',enc.encode(x))
export async function onRequest({request,env}){
 const url=new URL(request.url)
 const headers=new Headers({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','Content-Type':'application/json'})
 const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers})
 const fail=()=>reply({error:'Reconnect GitHub'},401)
 if(url.origin!==origin)return reply({},404)
 if(url.pathname==='/api/github/callback'){
   const p=new URLSearchParams()
   for(const name of ['code','state'])p.set(name,url.searchParams.get(name)||'')
   headers.set('Location',origin+'/integrations#github=1&'+p)
   return new Response(null,{status:303,headers})
 }
 if(request.method!=='POST'||request.headers.get('Origin')!==origin)return reply({},403)
 const secret=env.ORBIT_GITHUB_CLIENT_SECRET
 if(!secret)return reply({},503)
 let phase=502
 try{
   const auth=request.headers.get('Authorization')||''
   if(!/^Bearer [\w.-]+$/.test(auth))return fail()
   const user=await fetch('https://ksxojcfueketjgfohfjw.supabase.co/auth/v1/user',{redirect:'error',headers:{Authorization:auth,apikey:env.SUPABASE_PUBLISHABLE_KEY}})
   if(!user.ok)return fail()
   phase=520
   const {id}=await user.json()
   phase=521
   const claims=JSON.parse(new TextDecoder().decode(decode(auth.split('.')[1])))
   if(!id||claims.sub!==id||!claims.session_id)return fail()
   phase=522
   const key=await crypto.subtle.importKey('raw',await digest('orbit-github-v1:'+secret),'AES-GCM',false,['encrypt','decrypt'])
   const cookie=(name,v,age)=>headers.append('Set-Cookie','__Host-orbit-'+name+'='+v+'; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age='+age)
   const params=(name,iv)=>({name:'AES-GCM',iv,additionalData:enc.encode(JSON.stringify([name,id,claims.session_id]))})
   async function save(name,data,age){
     const iv=crypto.getRandomValues(new Uint8Array(12))
     const payload=enc.encode(JSON.stringify({...data,until:Date.now()+age*1000}))
     cookie(name,b64(iv)+'.'+b64(await crypto.subtle.encrypt(params(name,iv),key,payload)),age)
   }
   async function read(name){
     try{
       const prefix='__Host-orbit-'+name+'='
       const value=request.headers.get('Cookie').split(/;\s*/).find(x=>x.startsWith(prefix)).slice(prefix.length)
       const [iv,body]=value.split('.').map(decode)
       const data=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(params(name,iv),key,body)))
       if(data.until>Date.now())return data
     }catch{}
   }
   phase=523
   const {action,repo,state,code}=await request.json()
   phase=524
   if(action==='start'){
     const nonce=crypto.randomUUID(), verifier=b64(crypto.getRandomValues(new Uint8Array(32)))
     await save('flow',{nonce,verifier},600)
     return reply({url:'https://github.com/login/oauth/authorize?'+new URLSearchParams({client_id:client,redirect_uri:callback,state:nonce,code_challenge:b64(await digest(verifier)),code_challenge_method:'S256',prompt:'select_account'})})
   }
   const gh=(path,token)=>fetch('https://api.github.com'+path,{redirect:'error',headers:{Authorization:'Bearer '+token,'User-Agent':'Orbit-Workspace',Accept:'application/vnd.github+json'}})
   if(action==='finish'){
     const flow=await read('flow')
     if(!flow||flow.nonce!==state||!code)return fail()
     cookie('flow','',0)
     const response=await fetch('https://github.com/login/oauth/access_token',{method:'POST',redirect:'error',headers:{Accept:'application/json'},body:new URLSearchParams({client_id:client,client_secret:secret,code,redirect_uri:callback,code_verifier:flow.verifier})})
     const {access_token:token,expires_in:ttl}=await response.json()
     if(!response.ok||!token)return fail()
     const profile=await gh('/user',token)
     if(!profile.ok)return fail()
     const {login}=await profile.json()
     await save('github',{login,token},Math.min(ttl||3600,3600))
     return reply({login})
   }
   const account=await read('github')
   if(action==='status')return reply({login:account?.login||null})
   if(!account)return fail()
   if(action==='disconnect'){cookie('github','',0);return reply({})}
   if(action!=='issues'||!/^[-\w.]+\/[-\w.]+$/.test(repo)||repo.split('/').some(s=>/^\.+$/.test(s)))return reply({},400)
   const res=await gh('/repos/'+repo+'/issues?state=open&per_page=50&sort=updated',account.token)
   if(!res.ok)return reply({},res.status)
   return reply((await res.json()).map(({number,title,pull_request})=>({number,title,pull_request:!!pull_request})))
 }catch{return reply({},phase)}
}
