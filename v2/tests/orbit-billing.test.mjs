import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {billing} from '../src/billing.mjs';
const origin='https://orbit.example';
const env={ORBIT_BILLING_ORIGIN:origin,STRIPE_MODE:'live',STRIPE_SECRET_KEY:'sk_live_example',
  STRIPE_WEBHOOK_SECRET:'whsec_example',ORBIT_STRIPE_PRICES:'{"timeline":"price_a"}',
  SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server'};
const call=(action,body,send,headers={},config=env)=>billing(new Request(origin+'/billing/'+action,
  body?{method:'POST',headers:{origin,authorization:'Bearer user',...headers},body}:{}),config,action,send);
const account={user_id:'buyer',customer:'cus_1',version:2};
const price={id:'price_a',active:true,livemode:true,billing_scheme:'per_unit',currency:'eur',unit_amount:700,
  recurring:{interval:'month',interval_count:1,usage_type:'licensed'}};
const checkout=JSON.stringify({plan:'timeline',price:'price_a',user_id:'attacker',amount:1});
function mock(calls,held=true){
 return async(url,opt)=>{
   calls.push([url,opt]);
   if(url.endsWith('/user'))return Response.json({id:'buyer',email_confirmed_at:'confirmed'});
   if(url.includes('/prices/'))return Response.json(price);
   if(url.includes('orbit_billing?'))return Response.json(opt.method==='PATCH'&&!held?[]:[account]);
   if(url.includes('orbit_access_grants'))return Response.json([]);
   if(url.includes('/subscriptions?'))return Response.json({data:[]});
   if(url.endsWith('/checkout/sessions'))return Response.json({url:'https://checkout.stripe.com/example'});
   if(url.includes('/checkout/sessions?'))return Response.json({data:[]});
   throw Error(url);
 };
}
test('disabled without settings and rejects cross-origin, unsigned or altered requests',async()=>{
 const calls=[],send=mock(calls);
 assert.deepEqual(await (await call('prices',null,send,{},{})).json(),{plans:{}});
 assert.equal((await call('checkout',checkout,send,{origin:'https://other.example'})).status,403);
 assert.equal((await call('checkout',checkout,send,{authorization:''})).status,401);
 assert.equal((await call('webhook','{}',send)).status,400);
 assert.equal(calls.length,0);
 assert.equal((await call('checkout',checkout.replace('price_a','price_b'),send)).status,409);
 assert.equal(calls.length,1);
});
test('checkout binds server identity, fixed price and return URL, blocks parallel attempts',async()=>{
 const calls=[];
 assert.equal((await call('checkout',checkout,mock(calls))).status,200);
 const params=calls.at(-1)[1].body;
 assert.equal(params.get('customer'),'cus_1');
 assert.equal(params.get('client_reference_id'),'buyer');
 assert.equal(params.get('line_items[0][price]'),'price_a');
 assert.equal(params.get('amount'),null);
 assert.equal(params.get('success_url'),origin+'/plans?payment=returned');
 assert.equal((await call('checkout',checkout,mock(calls,false))).status,409);
});
test('only signed notifications with verified live paid periods extend access',async()=>{
 const now=Math.floor(Date.now()/1000),end=now+3600;
 const raw=JSON.stringify({type:'invoice.paid',livemode:true,data:{object:{customer:'cus_1',subscription:'sub_1'}}});
 const signature=t=>({'stripe-signature':'t='+t+',v1='+createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(t+'.'+raw).digest('hex')});
 const writes=[];
 let status='active';
 const send=async(url,opt)=>{
   if(url.includes('orbit_billing?'))return Response.json([account]);
   if(url.includes('/subscriptions/sub_1'))return Response.json({customer:'cus_1',metadata:{orbit_user:'buyer'},
    livemode:true,status,current_period_start:now,current_period_end:end,items:{data:[{price,quantity:1}]},
    latest_invoice:{status:'paid',amount_paid:700,lines:{data:[{price,period:{end}}]}}});
   if(url.includes('orbit_sync_subscription'))writes.push(JSON.parse(opt.body));
   return new Response(null,{status:204});
 };
 assert.equal((await call('webhook',raw+' ',send,signature(now))).status,400);
 assert.equal((await call('webhook',raw,send,signature(now-350))).status,400);
 assert.equal((await call('webhook',raw,send,signature(now))).status,200);
 assert.equal(writes[0].offer,'timeline');
 status='past_due';await call('webhook',raw,send,signature(now));assert.equal(writes.length,1);
 status='canceled';await call('webhook',raw,send,signature(now));assert.equal(writes[1].offer,null);
});

const full={...env,ORBIT_STRIPE_PRICES:JSON.stringify({timeline:'price_a',field:'price_b',longevity:'price_c','all-apps':'price_d'})};
function catalogMock(existing,bundle=1400){
 const base=mock([]);
 return async(url,opt)=>{
   if(url.includes('/prices/')){
     const id=url.split('/').pop();
     return Response.json({...price,id,unit_amount:id==='price_d'?bundle:id==='price_b'?50:700});
   }
   if(url.includes('/subscriptions?'))return Response.json({data:existing.map(id=>({status:'active',items:{data:[{price:{id}}]}}))});
   return base(url,opt);
 };
}
test('distinct apps can coexist but bundle overlap and duplicate purchases are blocked',async()=>{
 const buy=(plan,price,existing)=>call('checkout',JSON.stringify({plan,price}),catalogMock(existing),{},full);
 assert.equal((await buy('field','price_b',[])).status,200);
 assert.equal((await buy('timeline','price_a',['price_b'])).status,200);
 assert.equal((await buy('timeline','price_a',['price_a'])).status,409);
 assert.equal((await buy('timeline','price_a',['price_d'])).status,409);
 assert.equal((await buy('all-apps','price_d',['price_c'])).status,409);
 assert.equal((await buy('all-apps','price_d',[])).status,200);
});
test('checkout rejects a mispriced bundle and publishes the agreed savings',async()=>{
 const r=await call('prices',null,catalogMock([]),{},full);
 const {plans}=await r.json();
 assert.equal(plans.timeline.amount+plans.field.amount+plans.longevity.amount-plans['all-apps'].amount,50);
 assert.equal(plans.field.amount,50);
 assert.equal((await call('checkout',JSON.stringify({plan:'all-apps',price:'price_d'}),catalogMock([],2100),{},full)).status,503);
});
