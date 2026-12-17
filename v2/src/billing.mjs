const ids=['timeline','field','longevity','all-apps'];
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const iso=s=>new Date(s*1000).toISOString();
const enc=new TextEncoder();
async function validSignature(header,body,secret,now){
  const parts=(header||'').split(',');
  const timestamp=parts.find(p=>p.startsWith('t='))?.slice(2);
  if(!/^\d+$/.test(timestamp)||Math.abs(now-Number(timestamp))>300)return false;
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  for(const p of parts.filter(p=>/^v1=[a-f0-9]{64}$/.test(p))){
    const bytes=Uint8Array.from(p.slice(3).match(/../g),v=>parseInt(v,16));
    if(await crypto.subtle.verify('HMAC',key,bytes,enc.encode(timestamp+'.'+body)))return true;
  }
  return false;
}
export async function billing(req,e,action,send=fetch){
 try {
  const origin=e.ORBIT_BILLING_ORIGIN,live=e.STRIPE_MODE==='live';
  const unavailable=()=>action==='prices'?reply({plans:{}}):reply({},503);
  if(!origin||new URL(req.url).origin!==origin||!origin.startsWith('https://')||
     !['live','test'].includes(e.STRIPE_MODE)||!e.STRIPE_SECRET_KEY?.startsWith('sk_'+e.STRIPE_MODE+'_')||
     !e.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_')||!e.SUPABASE_SERVICE_ROLE_KEY||
     !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(e.SUPABASE_URL))return unavailable();
  const prices=JSON.parse(e.ORBIT_STRIPE_PRICES);
  const offers=Object.keys(prices);
  if(!offers.length||offers.some(k=>!ids.includes(k)||!/^price_[a-zA-Z0-9]+$/.test(prices[k]))||
    new Set(Object.values(prices)).size!==offers.length)return unavailable();
  const now=Math.floor(Date.now()/1000);
  async function json(url,options){
    const r=await send(url,{...options,redirect:'error'});
    if(!r.ok)throw Error('Upstream unavailable');
    const raw=await r.text();return raw?JSON.parse(raw):null;
  }
  const stripe=(path,body,key)=>json('https://api.stripe.com/v1/'+path,{
    method:body?'POST':'GET',headers:{Authorization:'Bearer '+e.STRIPE_SECRET_KEY,
    'Stripe-Version':'2024-06-20',...(key?{'Idempotency-Key':key}:{})},
    body:body?new URLSearchParams(body):undefined});
  const db=(path,method='GET',body)=>json(e.SUPABASE_URL+'/rest/v1/'+path,{
    method,headers:{apikey:e.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+e.SUPABASE_SERVICE_ROLE_KEY,
    Prefer:'return=representation','Content-Type':'application/json'},body:JSON.stringify(body)});
  async function quote(plan){
    const p=await stripe('prices/'+prices[plan]);
    if(!p.active||p.livemode!==live||p.billing_scheme!=='per_unit'||p.transform_quantity||
       p.recurring?.usage_type!=='licensed'||p.recurring.interval_count!==1||
       p.currency!=='eur'||
       p.recurring.interval!=='month'||p.unit_amount!==(plan==='all-apps'?1400:plan==='field'?50:700))throw Error('Unsupported price');
    return {amount:p.unit_amount,interval:p.recurring.interval,price:p.id};
  }
  async function catalog(){
    const plans=Object.fromEntries(await Promise.all(offers.map(async k=>[k,await quote(k)])));
    const bundle=plans['all-apps'];
    if(bundle){
      const singles=ids.slice(0,3).map(k=>plans[k]);
      if(singles.some(p=>p?.interval!==bundle.interval)||
         bundle.amount>=singles.reduce((n,p)=>n+p.amount,0))throw Error('Invalid bundle');
    }
    return plans;
  }
  if(action==='prices'&&req.method==='GET'){
    const plans=await catalog();
    return reply({plans,live});
  }
  if(req.method!=='POST')return reply({},405);
  if(action==='webhook'){
    const raw=await req.text();
    if(!await validSignature(req.headers.get('stripe-signature'),raw,e.STRIPE_WEBHOOK_SECRET,now))return reply({},400);
    const event=JSON.parse(raw),obj=event.data.object;
    if(event.livemode!==live)return reply({},400);
    if(event.type==='checkout.session.completed'){
      const until=Number(obj.metadata?.orbit_lock);
      if(Number.isSafeInteger(until)&&until>now&&/^cus_\w+$/.test(obj.customer)&&obj.mode==='subscription'&&obj.payment_status==='paid')
        await db('orbit_billing?customer=eq.'+obj.customer+'&live=eq.'+live+'&reserved_until=eq.'+iso(until),'PATCH',{reserved_until:iso(now-1)});
      return reply({});
    }
    const sub=event.type.startsWith('customer.subscription.')?obj.id:
      event.type.startsWith('invoice.')?(obj.subscription||obj.parent?.subscription_details?.subscription):null;
    if(!/^sub_\w+$/.test(sub)||!/^cus_\w+$/.test(obj.customer))return reply({});
    const [account]=await db('orbit_billing?customer=eq.'+obj.customer+'&live=eq.'+live);
    if(!account)return reply({});
    const s=await stripe('subscriptions/'+sub+'?expand[]=latest_invoice');
    if(s.customer!==account.customer||s.livemode!==live||s.metadata?.orbit_user!==account.user_id)return reply({});
    const item=s.items.data[0],invoice=s.latest_invoice;
    const plan=offers.find(k=>prices[k]===item?.price.id);
    if(!live)return reply({});
    const paid=s.status==='active'&&invoice?.status==='paid'&&invoice.amount_paid>0&&
      s.current_period_end>now&&item?.quantity===1&&s.items.data.length===1&&
      invoice.lines.data.some(l=>l.price?.id===item.price.id&&l.period.end===s.current_period_end);
    if(paid&&!plan)return reply({},503);
    // Retain already-paid time through collection retries, never extend unpaid time.
    if(!paid&&!['canceled','unpaid','paused','incomplete_expired'].includes(s.status))return reply({});
    await db('rpc/orbit_sync_subscription','POST',{buyer:account.user_id,customer_id:s.customer,
      expected_version:account.version,subscription_id:sub,offer:paid?plan:null,
      period_start:paid?iso(s.current_period_start):null,period_end:paid?iso(s.current_period_end):null});
    return reply({});
  }
  if(!['checkout','portal','status'].includes(action)||req.headers.get('origin')!==origin)return reply({},403);
  const authorization=req.headers.get('authorization');
  if(!/^Bearer [\w.-]+$/.test(authorization))return reply({},401);
  const auth=await send(e.SUPABASE_URL+'/auth/v1/user',{headers:{authorization,apikey:e.SUPABASE_SERVICE_ROLE_KEY},redirect:'error'});
  if(!auth.ok)return reply({},401);
  const user=await auth.json();
  if(!user.email_confirmed_at||!user.id||user.is_anonymous)return reply({},403);
  const {plan,price}=action==='checkout'?await req.json():{};
  if(action==='checkout'&&(!offers.includes(plan)||prices[plan]!==price))return reply({},409);
  const filter='orbit_billing?user_id=eq.'+encodeURIComponent(user.id)+'&live=eq.'+live;
  let [account]=await db(filter);
  if(action==='status'){
    if(!account)return reply({customer:false});
    const rows=await db('orbit_access_grants?user_id=eq.'+user.id+'&source=eq.subscription&revoked_at=is.null');
    return reply({customer:true,individual:rows.some(g=>g.plan_id!=='all-apps'&&(!g.ends_at||Date.parse(g.ends_at)>Date.now()))});
  }
  const back=origin+'/plans';
  if(action==='portal'){
    if(!account)return reply({},404);
    const portal=await stripe('billing_portal/sessions',{customer:account.customer,return_url:back});
    return reply({url:portal.url});
  }
  if(plan==='all-apps')await catalog();else await quote(plan);
  const grants=await db('orbit_access_grants?user_id=eq.'+user.id+'&revoked_at=is.null');
  if(grants.some(g=>Date.parse(g.starts_at)<=Date.now()&&(!g.ends_at||Date.parse(g.ends_at)>Date.now())&&
    (g.plan_id===plan||g.plan_id==='all-apps'||(plan==='all-apps'&&g.source==='subscription'))))return reply({},409);
  if(!account){
    const c=await stripe('customers',{email:user.email,'metadata[orbit_user]':user.id},'orbit-'+user.id);
    [account]=await db('orbit_billing','POST',{user_id:user.id,live,customer:c.id});
  }
  const customer=account.customer;
  // Compare-and-swap before checking Stripe. Only one request may create a session.
  const held=await db(filter+'&reserved_until=lt.'+iso(now),'PATCH',{reserved_until:iso(now+2100)});
  if(!held.length){
    const sessions=await stripe('checkout/sessions?customer='+customer+'&status=open');
    const same=sessions.data.find(x=>x.metadata?.orbit_price===price&&x.client_reference_id===user.id);
    return same?reply({url:same.url}):reply({},409);
  }
  const release=()=>db(filter+'&reserved_until=eq.'+iso(now+2100),'PATCH',{reserved_until:iso(now-1)});
  const subs=await stripe('subscriptions?customer='+customer+'&status=all&limit=100');
  const conflict=subs.has_more||subs.data.some(s=>{
    if(['canceled','incomplete_expired'].includes(s.status))return false;
    const existing=offers.find(k=>prices[k]===s.items?.data?.[0]?.price?.id);
    return !existing||s.items.data.length!==1||existing===plan||existing==='all-apps'||plan==='all-apps';
  });
  if(conflict){await release();return reply({},409);}
  const session=await stripe('checkout/sessions',{customer,mode:'subscription',
    client_reference_id:user.id,'subscription_data[metadata][orbit_user]':user.id,
    'metadata[orbit_price]':price,'metadata[orbit_lock]':now+2100,'line_items[0][price]':price,'line_items[0][quantity]':'1',
    'payment_method_types[0]':'card',expires_at:now+2000,
    success_url:back+'?payment=returned',cancel_url:back+'?payment=cancelled'});
  return reply({url:session.url});
 }catch{return reply({},503);}
}

