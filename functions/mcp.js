import {onRequest as assistantRequest} from './api/assistant.js';

const orbitOrigin = 'https://orbit-foundation.timeline-7xu.pages.dev';
const supportedVersions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const identifier = {type:'string', pattern:'^[a-zA-Z0-9_-]{1,128}$'};
const tools = [
  {
    name:'list_timeline',
    description:'List goals, milestones and tasks in an authorized Orbit workspace.',
    inputSchema:{type:'object', properties:{workspace:identifier, offset:{type:'integer', minimum:0, maximum:5000}},required:['workspace'],additionalProperties:false},
    annotations:{readOnlyHint:true}
  },
  {
    name:'add_timeline_task',
    description:'Add one task to a TimeLine goal. Read the goal revision first. Reuse the same taskId for a retry of the same requested task.',
    inputSchema:{type:'object',properties:{workspace:identifier,goal:identifier,taskId:identifier,title:{type:'string',minLength:1,maxLength:200},revision:{type:'integer',minimum:1}},required:['workspace','goal','taskId','title','revision'],additionalProperties:false},
    annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true}
  }
];
const headers = {'Cache-Control':'private, no-store'};

export async function onRequest({request, env}) {
  if (new URL(request.url).origin !== orbitOrigin) return new Response(null,{status:404,headers});
  const origin = request.headers.get('Origin');
  if (origin && origin !== orbitOrigin) return new Response(null,{status:403,headers});
  if (request.method !== 'POST') return new Response(null,{status:405,headers:{...headers,Allow:'POST'}});
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return new Response(null,{status:415,headers});
  const version = request.headers.get('MCP-Protocol-Version');
  if (version && !supportedVersions.includes(version)) return new Response(null,{status:400,headers});
  const rpc = await request.json().catch(()=>null);
  const error = (code,message,id=null) => Response.json({jsonrpc:'2.0',id,error:{code,message}},{headers});
  if (!rpc || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') return error(-32600,'Invalid Request');
  if (!Object.hasOwn(rpc,'id')) return new Response(null,{status:202,headers});
  const result = payload => Response.json({jsonrpc:'2.0',id:rpc.id,result:payload},{headers});
  if (rpc.method === 'initialize') {
    const requested = rpc.params?.protocolVersion;
    return result({
      protocolVersion:supportedVersions.includes(requested)?requested:supportedVersions[0],
      capabilities:{tools:{}},
      serverInfo:{name:'orbit-timeline',version:'0.1.0'}
    });
  }
  if (rpc.method === 'ping') return result({});
  if (rpc.method === 'tools/list') return result({tools});
  if (rpc.method !== 'tools/call') return error(-32601,'Method not found',rpc.id);
  const {name,arguments: args} = rpc.params ?? {};
  if (!tools.some(tool=>tool.name===name) || !args || typeof args !== 'object' || Array.isArray(args)) {
    return error(-32602,'Unknown tool or invalid arguments',rpc.id);
  }
  const action = name === 'list_timeline' ? 'list' : 'add_task';
  const upstream = await assistantRequest({env,request:new Request(orbitOrigin+'/api/assistant',{
    method:'POST',
    headers:{Authorization:request.headers.get('Authorization')||'','Content-Type':'application/json'},
    body:JSON.stringify({...args,action})
  })});
  const payload = await upstream.json();
  if (!upstream.ok) {
    const message = payload.error || (upstream.status===403?'The grant does not allow this action or workspace.':'Orbit rejected the request.');
    return result({isError:true,content:[{type:'text',text:message}]});
  }
  return result({content:[{type:'text',text:JSON.stringify(payload)}]});
}
