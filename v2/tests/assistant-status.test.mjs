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
  for (const name of ['list_timeline','add_timeline_task','update_timeline_task_status'])
    assert(result.tools.some(t=>t.name===name));
  assert(result.tools.find(t=>t.name==='update_timeline_task_status').inputSchema.properties.status.enum.includes('completed'));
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

test('MCP exposes and routes both creation tools to the structure broker',async t=>{
  const {result}=await (await rpc('tools/list')).json();
  const calls=[
    ['create_timeline_goal',{goal:'g',title:'Fixture',domain:'business'}],
    ['create_timeline_milestone',{goal:'g',milestoneId:'m',title:'Milestone',revision:1}]
  ];
  for (const [name,args] of calls) {
    const tool=result.tools.find(t=>t.name===name);
    assert.deepEqual(tool.inputSchema.required.sort(),Object.keys(args).sort());
    assert.equal(tool.annotations.idempotentHint,true);
  }
  let index=0;
  t.mock.method(globalThis,'fetch',async(url,request)=>{
    assert.equal(url,env.SUPABASE_URL+'/rest/v1/rpc/orbit_assistant_create_structure');
    const {operation,input}=JSON.parse(request.body);
    assert.deepEqual([operation,input],calls[index++]);
    return Response.json({id:input.milestoneId??input.goal,created:true});
  });
  for (const [name,arguments_] of calls) {
    const reply=await (await rpc('tools/call',{name,arguments:arguments_})).json();
    assert.equal(JSON.parse(reply.result.content[0].text).created,true);
  }
  assert.equal(index,2);
});

test('creation permission uses a new issuer only after explicit opt-in',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,request)=>{
    if(url.endsWith('/auth/v1/user'))return Response.json({id:'fixture-user'});
    if(url.endsWith('/orbit_has_access'))return Response.json(true);
    const {allow_task,allow_status,allow_goal_status}=JSON.parse(request.body);
    calls.push([url.split('/').pop(),allow_task,allow_status,allow_goal_status]);
    return Response.json('fixture-connection');
  });
  const authorization=new URLSearchParams({
    client_id:'https://chatgpt.com/oauth/client.json',
    redirect_uri:'https://chatgpt.com/connector_platform_oauth_redirect',
    response_type:'code',code_challenge_method:'S256',code_challenge:'a'.repeat(43)
  });
  for (const options of [{createStructure:'true'},{updateGoalStatus:true},{createStructure:true},{createStructure:true,write:true,updateStatus:true,updateGoalStatus:true}]){
    const req=new Request(orbitOrigin+'/oauth/consent',{
      method:'POST',headers:{Origin:orbitOrigin,Authorization:'Bearer fixture-token'},
      body:JSON.stringify({authorization:authorization.toString(),workspace:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',...options})
    });
    assert.equal((await oauth({request:req,env})).status,200);
  }
  assert.deepEqual(calls,[
    ['issue_orbit_assistant_code_v2',false,false,undefined],
    ['issue_orbit_assistant_code_v3',false,false,true],
    ['issue_orbit_assistant_code_v4',false,false,false],
    ['issue_orbit_assistant_code_v4',true,true,true]
  ]);
});
