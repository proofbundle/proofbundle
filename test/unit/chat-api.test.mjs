// SIMULATED PROVIDER TESTS. Live DeepSeek and MiMo behavior remains UNVERIFIED.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { completeConversation, validateArguments, executeTool } from '../../agent/providers/chat-api.mjs';

const job = { schema: 'PB-CONVERSATION-1', mode: 'verifier-restored',
  context: [{role:'user', text:'earlier\r\n'}, {role:'assistant', text:'reply é'}],
  request: {text:'current\n\t漢字'} };

for (const provider of ['deepseek','mimo']) {
  test(provider + ' sends exact history and returns only the completed public answer', async () => {
    let request;
    const result = await completeConversation(job, {provider, model:'explicit-fixture'}, {
      environment: {DEEPSEEK_API_KEY:'fixture', MIMO_API_KEY:'fixture'},
      fetch: async (url, init) => {
        request = {url, ...init};
        return new Response(JSON.stringify({choices:[{finish_reason:'stop', message:{
          content:'Exact\r\nanswer', reasoning_content:'PRIVATE_FIXTURE'}}]}));
      },
    });
    assert.deepEqual(JSON.parse(request.body).messages, [
      {role:'user',content:'earlier\r\n'}, {role:'assistant',content:'reply é'},
      {role:'user',content:'current\n\t漢字'},
    ]);
    assert.equal(request.redirect, 'error');
    assert.deepEqual(result, {provider, mode:'verifier-restored',conversation_ref:null,text:'Exact\r\nanswer'});
    assert.equal(JSON.stringify(result).includes('PRIVATE_FIXTURE'),false);
  });
}

test('missing credentials and incomplete responses are explicit failures', async () => {
  const config = {provider:'mimo',model:'fixture'};
  await assert.rejects(completeConversation(job,config,{environment:{}}), /credential/);
  const options = {environment:{MIMO_API_KEY:'fixture'}, fetch:async()=>new Response(JSON.stringify({
    choices:[{finish_reason:'length',message:{content:'partial'}}]}))};
  await assert.rejects(completeConversation(job,config,options), /completed/);
  options.fetch = async()=>new Response('sensitive provider error',{status:401});
  await assert.rejects(completeConversation(job,config,options), /^Error: Provider request failed with HTTP 401$/);
});

test('tool calls execute through configured handlers and return matched results to the same conversation', async () => {
  const events = [], requests = []; let round = 0;
  const result = await completeConversation(job, {
    provider:'mimo', model:'fixture', tools:[{type:'function',function:{name:'read_file',parameters:{type:'object'}}}],
  }, {
    environment:{MIMO_API_KEY:'fixture'}, onEvent:e=>events.push(e),
    executeTool:async(name,args)=>{assert.equal(name,'read_file');assert.deepEqual(args,{path:'README.md'});return {text:'contents'};},
    fetch:async(url,init)=>{
      requests.push(JSON.parse(init.body));
      return new Response(JSON.stringify({choices:[round++ === 0
        ? {finish_reason:'tool_calls',message:{content:null,tool_calls:[{id:'call-1',type:'function',function:{name:'read_file',arguments:'{"path":"README.md"}'}}]}}
        : {finish_reason:'stop',message:{content:'Finished'}}]}));
    },
  });
  assert.equal(result.text,'Finished');
  assert.deepEqual(events.map(e=>[e.type,e.id]),[['tool_call','call-1'],['tool_result','call-1']]);
  assert.deepEqual(requests[1].messages.at(-1),{role:'tool',tool_call_id:'call-1',content:'{"text":"contents"}'});
});

test('an unconfigured tool never reaches the executor', async () => {
  let executed=false;
  await assert.rejects(completeConversation(job,{provider:'deepseek',model:'fixture'}, {
    environment:{DEEPSEEK_API_KEY:'fixture'}, executeTool:()=>{executed=true;},
    fetch:async()=>new Response(JSON.stringify({choices:[{finish_reason:'tool_calls',message:{tool_calls:[
      {id:'x',type:'function',function:{name:'unknown',arguments:'{}'}}]}}]})),
  }), /unconfigured/);
  assert.equal(executed,false);
});

test('configured tool argument types, required fields and bounds are enforced', () => {
  const schema = {type:'object',required:['path','limit'],additionalProperties:false,
    properties:{path:{type:'string',minLength:1},limit:{type:'integer',minimum:1,maximum:5}}};
  validateArguments({path:'README.md',limit:2},schema);
  for (const args of [{path:'x'},{path:'x',limit:'2'},{path:'x',limit:9},{path:'x',limit:2,extra:true}])
    assert.throws(()=>validateArguments(args,schema), /Tool argument|tool argument/);
});

test('local tool executor passes arguments as JSON stdin without shell interpolation', async () => {
  const result = await executeTool({cwd:process.cwd(),argv:[process.execPath,'-e',
    'let s="";process.stdin.on("data",c=>s+=c);process.stdin.on("end",()=>process.stdout.write(JSON.stringify(JSON.parse(s))));']},
    {text:'$(not-a-command); `literal`'});
  assert.equal(result.exit_code,0);
  assert.deepEqual(JSON.parse(result.stdout),{text:'$(not-a-command); `literal`'});
});


test('interruption between tool calls prevents starting the remaining tools',async()=>{
  const controller=new AbortController(),executed=[];
  await assert.rejects(completeConversation(job,{
    provider:'mimo',model:'fixture',tools:[{type:'function',function:{name:'work',parameters:{type:'object'}}}],
  },{
    environment:{MIMO_API_KEY:'fixture'},signal:controller.signal,
    fetch:async()=>new Response(JSON.stringify({choices:[{finish_reason:'tool_calls',message:{tool_calls:
      ['first','second'].map(id=>({id,type:'function',function:{name:'work',arguments:'{}'}}))}}]})),
    executeTool:async()=>{executed.push('work');controller.abort();return {exit_code:0};},
  }),/interrupted/);
  assert.deepEqual(executed,['work']);
});

test('MiMo Token Plan reads an owner-only credential file and uses the selected endpoint', async()=>{
 const fs=await import('node:fs/promises');
 const dir=await fs.mkdtemp(join(tmpdir(),'provider-credential-fixture-'));
 const file=dir+'/credential';await fs.writeFile(file,'fixture-token-plan-key\n',{mode:0o600});
 const config={provider:'mimo',model:'mimo-v2.6-pro',base_url:'https://token-plan-sgp.xiaomimimo.com/v1',api_key_file:file};
 let calls=0;
 const options={environment:{},fetch:async(url,request)=>{
  calls++;assert.equal(url,'https://token-plan-sgp.xiaomimimo.com/v1/chat/completions');assert.equal(request.headers.Authorization,'Bearer fixture-token-plan-key');
  return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'fixture complete'}}]}));
 }};
 assert.equal((await completeConversation(job,config,options)).text,'fixture complete');
 await fs.chmod(file,0o644);await assert.rejects(completeConversation(job,config,options),/credential file/);assert.equal(calls,1);
 await fs.chmod(file,0o600);await fs.symlink(file,dir+'/link');await assert.rejects(completeConversation(job,{...config,api_key_file:dir+'/link'},options),/credential file/);
 await assert.rejects(completeConversation(job,{...config,api_key_env:'MIMO_API_KEY'},options),/one credential source/);
 assert.equal(calls,1);
});

test('provider base URL rejects credential forwarding to unrelated or insecure endpoints', async()=>{
 let calls=0;const options={environment:{MIMO_API_KEY:'fixture'},fetch:()=>{calls++;throw Error('must not fetch');}};
 for(const base_url of ['https://example.com/v1','http://token-plan-sgp.xiaomimimo.com/v1','https://user@token-plan-sgp.xiaomimimo.com/v1','https://token-plan-sgp.xiaomimimo.com/v1?redirect=1'])
  await assert.rejects(completeConversation(job,{provider:'mimo',model:'fixture',base_url},options),/Unsupported provider/);
 assert.equal(calls,0);
});
