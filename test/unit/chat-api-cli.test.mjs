// Deterministic CLI integration tests use simulated HTTP responses.
// Separate real MiMo execution evidence: ../live/chat-api-mimo-20261212.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { loadActivity } from '../../agent/provider-activity.mjs';

const adapter=fileURLToPath(new URL('../../agent/providers/chat-api.mjs',import.meta.url));
for(const provider of ['deepseek','mimo'])test(provider+' CLI captures linked tool activity and a final reply',()=>{
  const root=mkdtempSync(join(tmpdir(),'pb-chat-api-cli-'));
  const mirror=join(root,'exports');mkdirSync(mirror);
  const preload=join(root,'fixture-fetch.mjs');
  writeFileSync(preload,`let round=0;globalThis.fetch=async(url,options)=>{
    const request=JSON.parse(options.body);
    if(round++===0)return new Response(JSON.stringify({choices:[{finish_reason:'tool_calls',message:{
      content:null,reasoning_content:'PRIVATE_FIXTURE',tool_calls:[{id:'tool-1',type:'function',function:{name:'echo',arguments:'{"value":"exact\\\\r\\\\n"}'}}]}}]}));
    if(request.messages.at(-1).tool_call_id!=='tool-1')throw Error('Missing matching tool result');
    if(request.messages.at(-2).reasoning_content!=='PRIVATE_FIXTURE')throw Error('Provider continuation state lost');
    return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'Finished exactly',reasoning_content:'PRIVATE_FIXTURE'}}]}));
  };`);
  const config={provider,model:'fixture',state_dir:join(root,'state'),tools:[{type:'function',function:{name:'echo',parameters:{
    type:'object',required:['value'],additionalProperties:false,properties:{value:{type:'string'}}}}}],
    handlers:{echo:{cwd:root,argv:[process.execPath,'-e','process.stdin.pipe(process.stdout)']}}};
  const configPath=join(root,'config.json');writeFileSync(configPath,JSON.stringify(config));
  const job={schema:'PB-CONVERSATION-1',mode:'verifier-restored',conversation_id:'fixture-room',agent_id:'fixture-agent',
    agent_session_id:'fixture-session',conversation_ref:null,context:[],activity_export_dir:mirror,
    request:{text:'Run echo',envelope_hash:'1'.repeat(64),receipt_hash:'2'.repeat(64),seq:3}};
  const env={...process.env,DEEPSEEK_API_KEY:'fixture',MIMO_API_KEY:'fixture'};
  const result=spawnSync(process.execPath,['--import',preload,adapter,configPath],{input:JSON.stringify(job),encoding:'utf8',env});
  assert.equal(result.status,0,result.stderr);
  const answer=JSON.parse(result.stdout);assert.equal(answer.text,'Finished exactly');assert.equal(answer.provider,provider);
  const activity=loadActivity(answer.activity,{...job,request_hash:job.request.envelope_hash});
  assert.equal(activity.provider,provider);
  assert.deepEqual(activity.events.filter(e=>e.item_type==='tool_call').map(e=>[e.event_type,e.item_id]),
    [['item.started','tool-1'],['item.completed','tool-1']]);
  assert.equal(JSON.stringify(activity).includes('PRIVATE_FIXTURE'),false);
  assert.equal(readFileSync(answer.activity.path,'utf8'),readFileSync(join(mirror,'1'.repeat(64)+'.jsonl'),'utf8'));
  const replay=spawnSync(process.execPath,['--import',preload,adapter,configPath],{input:JSON.stringify(job),encoding:'utf8',env});
  assert.notEqual(replay.status,0,'same request must not repeat tool execution');
});

for(const scenario of ['http-error','tool-error'])test('CLI retains linked activity after '+scenario,()=>{
  const root=mkdtempSync(join(tmpdir(),'pb-chat-api-failure-'));
  const preload=join(root,'fixture-fetch.mjs');
  writeFileSync(preload,scenario==='http-error'
    ? `globalThis.fetch=async()=>new Response('credential-like provider detail',{status:401});`
    : `let round=0;globalThis.fetch=async()=>new Response(JSON.stringify({choices:[round++===0?
      {finish_reason:'tool_calls',message:{tool_calls:[{id:'failed-tool',type:'function',function:{name:'fail',arguments:'{}'}}]}}:
      {finish_reason:'length',message:{content:'incomplete'}}]}));`);
  const config={provider:'mimo',model:'fixture',state_dir:join(root,'state'),
    tools:[{type:'function',function:{name:'fail',parameters:{type:'object',additionalProperties:false}}}],
    handlers:{fail:{cwd:root,argv:[process.execPath,'-e','process.stderr.write("handler failed");process.exit(7)']}}};
  const configPath=join(root,'config.json');writeFileSync(configPath,JSON.stringify(config));
  const job={schema:'PB-CONVERSATION-1',mode:'verifier-restored',conversation_id:'failure-room',agent_id:'fixture-agent',
    agent_session_id:'fixture-session',context:[],request:{text:'Exercise failure',envelope_hash:'3'.repeat(64),receipt_hash:'4'.repeat(64),seq:4}};
  const result=spawnSync(process.execPath,['--import',preload,adapter,configPath],{
    input:JSON.stringify(job),encoding:'utf8',env:{...process.env,MIMO_API_KEY:'fixture'}});
  assert.equal(result.status,1);
  const answer=JSON.parse(result.stdout);assert.equal(answer.failed,true);assert.equal(answer.text,undefined);
  const activity=loadActivity(answer.activity,{...job,request_hash:job.request.envelope_hash});
  assert.equal(activity.events.at(-1).event_type,'turn.failed');
  assert.equal(activity.events.some(e=>e.event_type==='turn.completed'),false);
  assert.equal((result.stdout+result.stderr+JSON.stringify(activity)).includes('credential-like provider detail'),false);
  if(scenario==='tool-error'){
    const completed=activity.events.find(e=>e.event_type==='item.completed'&&e.item_id==='failed-tool');
    assert.equal(completed.status,'failed');assert.equal(completed.result.exit_code,7);
    assert.equal(completed.result.stderr,'handler failed');
  }
});


test('interrupting an active CLI request closes and returns its partial activity',{timeout:10000},async()=>{
  const root=mkdtempSync(join(tmpdir(),'pb-chat-api-interrupt-'));
  const preload=join(root,'fixture-fetch.mjs');
  writeFileSync(preload,`globalThis.fetch=async(url,{signal})=>new Promise((resolve,reject)=>{
    const timer=setInterval(()=>{},1000);
    signal.addEventListener('abort',()=>{clearInterval(timer);reject(Error('Request interrupted'));},{once:true});
    process.stderr.write('FIXTURE_READY\\n');
  });`);
  const configPath=join(root,'config.json');
  writeFileSync(configPath,JSON.stringify({provider:'deepseek',model:'fixture',state_dir:join(root,'state')}));
  const job={schema:'PB-CONVERSATION-1',mode:'verifier-restored',conversation_id:'interrupted-room',agent_id:'fixture-agent',
    agent_session_id:'fixture-session',context:[],request:{text:'Wait',envelope_hash:'5'.repeat(64),receipt_hash:'6'.repeat(64),seq:5}};
  const child=spawn(process.execPath,['--import',preload,adapter,configPath],{env:{...process.env,DEEPSEEK_API_KEY:'fixture'},stdio:['pipe','pipe','pipe']});
  let stdout='',stderr='',interrupted=false;
  child.stdout.on('data',chunk=>{stdout+=chunk;});
  child.stderr.on('data',chunk=>{stderr+=chunk;if(!interrupted&&stderr.includes('FIXTURE_READY')){interrupted=true;child.kill('SIGTERM');}});
  const completion=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}));});
  const watchdog=setTimeout(()=>child.kill('SIGKILL'),5000);
  child.stdin.end(JSON.stringify(job));
  let result;try{result=await completion;}finally{clearTimeout(watchdog);}
  assert.equal(interrupted,true,stderr);assert.equal(result.code,1,stderr);assert.equal(result.signal,null);
  const answer=JSON.parse(stdout);assert.equal(answer.failed,true);
  const activity=loadActivity(answer.activity,{...job,request_hash:job.request.envelope_hash});
  assert.deepEqual(activity.events.map(e=>e.event_type),['turn.started','turn.failed']);
});
