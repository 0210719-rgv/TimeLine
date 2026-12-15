import assert from 'node:assert/strict';
import test from 'node:test';
import {onRequest} from '../../functions/mcp.js';
import {oauth,orbitOrigin} from '../src/assistant-oauth.mjs';

const env={ORBIT_ASSISTANT_BROKER_KEY:'fixture-key',SUPABASE_URL:'https://database.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture-public-key'};
const bearer='oa_'+'a'.repeat(43);
const rpc = (method,params) => onRequest({env,request:new Request(orbitOrigin+'/mcp',{
  method:'POST',headers:{Authorization:'Bearer '+bearer,'Content-Type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})
})});

test('MCP exposes the task status update and preserves existing tools',async()=>{
  const {result}=await (await rpc('tools/list')).json();
  const catalog=new Map(result.tools.map(tool=>[tool.name,tool]));
  for(const name of ['list_timeline','add_timeline_task','edit_timeline_task','move_timeline_task',
    'add_timeline_milestone','list_timeline_participants','add_timeline_participant',
    'list_timeline_domains','delete_timeline_domain','update_timeline_goal_status','update_timeline_milestone_status']){
    assert(catalog.has(name), name);
  }
  assert(catalog.get('update_timeline_task_status').inputSchema.properties.status.enum.includes('completed'));
});

test('MCP passes a single task update to the broker and returns its result',async t=>{
  const args={goal:'g',taskId:'t',status:'completed',revision:2};
  t.mock.method(globalThis,'fetch',async(url,request)=>{
    assert.equal(url,env.SUPABASE_URL+'/rest/v1/rpc/orbit_assistant_tool');
    const body=JSON.parse(request.body);
    assert.equal(body.operation,'update_timeline_task_status');
    assert.deepEqual(body.input,args);
    return Response.json({id:'t',status:'completed',revision:3});
  });
  const reply=await (await rpc('tools/call',{name:'update_timeline_task_status',arguments:args})).json();
  const {followUp,...task}=JSON.parse(reply.result.content[0].text);
  assert.deepEqual(task,{id:'t',status:'completed',revision:3});
  assert.equal(followUp.goal,'g');
});

test('OAuth keeps add and status permissions independent and off by default',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,request)=>{
    if(url.endsWith('/auth/v1/user'))return Response.json({id:'fixture-user'});
    if(url.endsWith('/orbit_has_access'))return Response.json(true);
    assert(url.endsWith('/issue_orbit_assistant_code_v2'));
    const body=JSON.parse(request.body);
    calls.push([body.allow_task,body.allow_status]);
    return Response.json('fixture-connection');
  });
  const authorization=new URLSearchParams({
    client_id:'https://chatgpt.com/oauth/client.json',
    redirect_uri:'https://chatgpt.com/connector_platform_oauth_redirect',
    response_type:'code',code_challenge_method:'S256',code_challenge:'a'.repeat(43)
  });
  for (const options of [{},{write:true},{updateStatus:true},{write:true,updateStatus:true}]){
    const req=new Request(orbitOrigin+'/oauth/consent',{
      method:'POST',headers:{Origin:orbitOrigin,Authorization:'Bearer fixture-token'},
      body:JSON.stringify({authorization:authorization.toString(),workspace:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',...options})
    });
    assert.equal((await oauth({request:req,env})).status,200);
  }
  assert.deepEqual(calls,[[false,false],[true,false],[false,true],[true,true]]);
});
