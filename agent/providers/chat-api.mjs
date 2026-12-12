// Direct API transport for registered ProofBundle provider actors.
// Live MiMo CLI/tool continuation evidence: test/live/chat-api-mimo-20261212.json.
// DeepSeek live execution remains untested; unit tests use simulated responses.
import { readFile, mkdir, realpath, open } from 'node:fs/promises';
import { realpathSync, constants } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { isAbsolute, join, sep } from 'node:path';
import { CONVERSATION, MAX_RECORD, hash, isHash } from '../conversation-wire.mjs';
import { createActivity } from '../provider-activity.mjs';

const endpoints = {
  deepseek: 'https://api.deepseek.com/chat/completions',
  mimo: 'https://api.xiaomimimo.com/v1/chat/completions',
};

function endpointFor(config) {
  if (config.base_url === undefined) return endpoints[config.provider];
  const url = new URL(config.base_url);
  const hosts = config.provider === 'mimo'
    ? ['api.xiaomimimo.com','token-plan-cn.xiaomimimo.com','token-plan-sgp.xiaomimimo.com','token-plan-ams.xiaomimimo.com']
    : ['api.deepseek.com'];
  if (url.protocol !== 'https:' || !hosts.includes(url.hostname) || url.port ||
      url.username || url.password || url.search || url.hash || !['/v1','/v1/'].includes(url.pathname))
    throw Error('Unsupported provider base URL');
  return url.origin + '/v1/chat/completions';
}

async function credentialFor(config, environment) {
  if (config.api_key_file !== undefined) {
    if (config.api_key_env !== undefined || !isAbsolute(config.api_key_file))
      throw Error('Select one credential source with an absolute file path');
    let handle;
    try {
      handle = await open(config.api_key_file, constants.O_RDONLY | constants.O_NOFOLLOW);
      const stat = await handle.stat();
      if (!stat.isFile() || (stat.mode & 0o777) !== 0o600 || stat.uid !== process.getuid() || stat.size > 8192)
        throw Error('Credential file rejected');
      const bytes = await handle.readFile();
      try {
        const key = bytes.toString('utf8').trim();
        if (!key || /\s/.test(key)) throw Error('Credential file rejected');
        return key;
      } finally { bytes.fill(0); }
    } catch { throw Error('Provider credential file is unavailable or has invalid ownership, permissions or content'); }
    finally { await handle?.close(); }
  }
  const name = config.api_key_env ?? (config.provider === 'mimo' ? 'MIMO_API_KEY' : 'DEEPSEEK_API_KEY');
  if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw Error('Invalid credential environment variable name');
  const key = environment[name];
  if (!key) throw Error('Provider credential is not configured: ' + name);
  return key;
}

export function validateArguments(value, schema, depth = 0) {
  if (!schema || typeof schema !== 'object' || depth > 24) throw Error('Invalid tool argument schema');
  const supported = ['type','properties','required','additionalProperties','items','enum','minimum','maximum','minLength','maxLength','minItems','maxItems','description','title'];
  if (Object.keys(schema).some(key => !supported.includes(key))) throw Error('Unsupported tool argument schema keyword');
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const validType = schema.type === 'integer' ? Number.isSafeInteger(value) :
    schema.type === 'number' ? typeof value === 'number' && Number.isFinite(value) : type === schema.type;
  if (!validType) throw Error('Tool argument type mismatch');
  if (schema.enum && !schema.enum.some(item => JSON.stringify(item) === JSON.stringify(value))) throw Error('Tool argument is outside its enum');
  if (type === 'object') {
    const properties = schema.properties ?? {};
    if ((schema.required ?? []).some(key => !Object.hasOwn(value, key))) throw Error('Required tool argument missing');
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) validateArguments(item, properties[key], depth + 1);
      else if (schema.additionalProperties === false) throw Error('Unknown tool argument');
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') validateArguments(item, schema.additionalProperties, depth + 1);
    }
  } else if (type === 'array') {
    if (value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity)) throw Error('Tool argument array size mismatch');
    if (schema.items) for (const item of value) validateArguments(item, schema.items, depth + 1);
  } else if (type === 'string') {
    if (value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? Infinity)) throw Error('Tool argument string size mismatch');
  } else if (type === 'number') {
    if (value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity)) throw Error('Tool argument number outside bounds');
  }
}

export async function executeTool(handler, args, {signal,timeout = 30000} = {}) {
  if (!handler || !Array.isArray(handler.argv) || !handler.argv.length ||
      !handler.argv.every(x => typeof x === 'string' && !x.includes('\0')) ||
      !isAbsolute(handler.cwd ?? '')) throw Error('Tool requires configured argv and absolute working directory');
  return new Promise((resolve, reject) => {
    const child = spawn(handler.argv[0], handler.argv.slice(1), {
      cwd: handler.cwd, stdio: ['pipe','pipe','pipe'], timeout, signal,
    });
    let size = 0, exceeded = false;
    const stdout = [], stderr = [];
    const collect = destination => chunk => {
      size += chunk.length;
      if (size > MAX_RECORD) { exceeded = true; child.kill(); return; }
      destination.push(chunk);
    };
    child.stdout.on('data', collect(stdout)); child.stderr.on('data', collect(stderr));
    child.on('error', reject);
    child.on('close', (code, signal) => exceeded ? reject(Error('Tool output exceeds limit')) : resolve({
      stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8'),
      exit_code: code, signal,
    }));
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(args));
  });
}

export async function completeConversation(job, config, options = {}) {
  const fetchApi = options.fetch ?? fetch;
  const environment = options.environment ?? process.env;
  if (job?.schema !== CONVERSATION || job.mode !== 'verifier-restored' ||
      typeof job.request?.text !== 'string' || !job.request.text.length || !Array.isArray(job.context))
    throw Error('Invalid verified conversation input');
  if (!Object.hasOwn(endpoints, config.provider) || typeof config.model !== 'string' || !config.model.trim())
    throw Error('Specify provider deepseek or mimo and an explicit model');
  const endpoint = endpointFor(config);
  const key = await credentialFor(config, environment);
  const messages = job.context.map(turn => {
    if (!['user', 'assistant'].includes(turn.role) || typeof turn.text !== 'string')
      throw Error('Invalid verified history turn');
    return { role: turn.role, content: turn.text };
  });
  messages.push({ role: 'user', content: job.request.text });
  const definitions = config.tools ?? [];
  if (!Array.isArray(definitions) || definitions.some(t => t.type !== 'function' ||
      typeof t.function?.name !== 'string' || t.function.parameters?.type !== 'object'))
    throw Error('Tools must define named functions with object parameters');
  const names = definitions.map(t => t.function.name);
  if (new Set(names).size !== names.length) throw Error('Tool names must be unique');
  const rounds = config.max_tool_rounds ?? 16;
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 64) throw Error('Tool round limit must be 1..64');
  const timeoutMs = config.timeout_ms ?? 150000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 900000) throw Error('Provider timeout_ms must be 1000..900000');
  const deadline = Date.now() + timeoutMs;
  const seenCalls = new Set();
  for (let round = 0; round < rounds; round++) {
  if (options.signal?.aborted) throw Error('Provider action interrupted');
  if (Date.now() >= deadline) throw Error('Provider action time limit reached');
  const body = JSON.stringify({ model: config.model, messages, stream: false,
    ...(definitions.length ? {tools:definitions} : {}) });
  if (Buffer.byteLength(body) > MAX_RECORD) throw Error('Provider context exceeds input limit');
  const response = await fetchApi(endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.any([
      AbortSignal.timeout(Math.max(1,deadline - Date.now())), ...(options.signal?[options.signal]:[])]),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body,
  });
  if (!response.ok) throw Error('Provider request failed with HTTP ' + response.status);
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_RECORD) throw Error('Provider response exceeds output limit');
    chunks.push(chunk);
  }
  const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const choice = result.choices?.[0];
  const calls = choice?.message?.tool_calls;
  if (calls?.length) {
    if (choice.finish_reason !== 'tool_calls' || !Array.isArray(calls)) throw Error('Incomplete provider tool request');
    const admitted = calls.map(call => {
      if (call.type !== 'function' || typeof call.id !== 'string' || !call.id || seenCalls.has(call.id) ||
          !names.includes(call.function?.name)) throw Error('Invalid, duplicate or unconfigured provider tool call');
      seenCalls.add(call.id);
      const args = JSON.parse(call.function.arguments);
      if (!args || typeof args !== 'object' || Array.isArray(args)) throw Error('Tool arguments must be an object');
      validateArguments(args, definitions.find(tool => tool.function.name === call.function.name).function.parameters);
      return {call, args};
    });
    messages.push({role:'assistant', content:choice.message.content ?? null,
      // Provider continuation state remains in memory and goes back only to that
      // provider. It is never copied into the public activity or reply.
      ...(typeof choice.message.reasoning_content === 'string' ? {reasoning_content:choice.message.reasoning_content} : {}),
      tool_calls:admitted.map(({call}) => ({id:call.id,type:'function',function:{name:call.function.name,arguments:call.function.arguments}}))});
    for (const {call, args} of admitted) {
      if (options.signal?.aborted) throw Error('Provider action interrupted');
      if (Date.now() >= deadline) throw Error('Provider action time limit reached');
      const handler = config.handlers?.[call.function.name];
      if (!options.executeTool && !handler) throw Error('No executor configured for requested tool');
      await options.onEvent?.({type:'tool_call',id:call.id,name:call.function.name,arguments:args});
      let output;
      try { output = await (options.executeTool ? options.executeTool(call.function.name,args) :
        executeTool(handler,args,{signal:options.signal,timeout:Math.max(1,Math.min(30000,deadline-Date.now()))})); }
      catch (error) { output = {error:String(error.message)}; }
      await options.onEvent?.({type:'tool_result',id:call.id,name:call.function.name,result:output});
      const content = JSON.stringify(output ?? null);
      if (Buffer.byteLength(content) > MAX_RECORD) throw Error('Tool result exceeds input limit');
      messages.push({role:'tool',tool_call_id:call.id,content});
    }
    continue;
  }
  if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string' || !choice.message.content.length)
    throw Error('Provider did not return a completed assistant message');
  return { provider: config.provider, mode: job.mode, conversation_ref: null, text: choice.message.content };
  }
  throw Error('Provider action exceeded tool round limit');
}

async function main() {
  if (!process.argv[2]) throw Error('Supply the provider configuration JSON path');
  const config = JSON.parse(await readFile(process.argv[2], 'utf8'));
  const chunks = []; let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_RECORD) throw Error('Adapter input exceeds limit');
    chunks.push(chunk);
  }
  const job = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!isAbsolute(config.state_dir ?? '') || !isHash(job.request?.envelope_hash) ||
      ![job.conversation_id,job.agent_id,job.agent_session_id].every(x=>typeof x==='string'&&x.length))
    throw Error('Configure an absolute activity state directory and supply a registered request');
  await mkdir(config.state_dir,{recursive:true,mode:0o700});
  const state=await realpath(config.state_dir);
  const folder=join(state,hash([job.conversation_id,job.agent_id,job.agent_session_id]));
  await mkdir(folder,{recursive:true,mode:0o700});
  let mirror=null;
  if(job.activity_export_dir){
    const destination=await realpath(job.activity_export_dir);
    if(destination===state||destination.startsWith(state+sep)||state.startsWith(destination+sep))
      throw Error('Activity export must be separate from private adapter state');
    mirror=join(destination,job.request.envelope_hash+'.jsonl');
  }
  const activity=createActivity(join(folder,job.request.envelope_hash+'.jsonl'),job,mirror,config.provider);
  const controller=new AbortController();
  const interrupt=()=>controller.abort();
  process.once('SIGTERM',interrupt);process.once('SIGINT',interrupt);
  try {
    activity.append({type:'turn.started'});
    const result=await completeConversation(job,config,{signal:controller.signal,onEvent:event=>activity.append({
      type:event.type==='tool_call'?'item.started':'item.completed',
      item:{id:event.id,type:'tool_call',tool:event.name,
        ...(event.type==='tool_call'?{arguments:event.arguments,status:'in_progress'}:
          {result:event.result,status:event.result?.error || event.result?.signal ||
            (event.result?.exit_code !== undefined && event.result.exit_code !== 0)?'failed':'completed'})},
    })});
    activity.append({type:'item.completed',item:{type:'agent_message',text:result.text}});
    activity.append({type:'turn.completed'});activity.close();
    process.stdout.write(JSON.stringify({...result,activity:activity.descriptor()})+'\n');
  }catch(error){
    try{activity.append({type:'turn.failed',message:error.message});}catch{}finally{activity.close();}
    process.stdout.write(JSON.stringify({failed:true,activity:activity.descriptor()})+'\n');
    throw error;
  }finally{process.off('SIGTERM',interrupt);process.off('SIGINT',interrupt);}
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href)
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
