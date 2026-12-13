import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {createRailIndex} from './live-index.mjs';
import {runConformance} from './conformance.mjs';
import {sha256hex} from '../../crypto/sha256.mjs';
import {createActivityIndex} from './activity-index.mjs';
import {createFileActivityIndex} from './file-activity-index.mjs';
import {makeConversationHandler} from './conversation-runtime.mjs';
import {attachAnchorHelper} from './anchor-helper.mjs';
import {createAsyncReadableReader,readAdmittedRailMessage} from './readable-runtime.mjs';
import {readableRequestAllowed} from './readable-records.mjs';
import {makeConformanceHost} from './conformance-host.mjs';
import {conformanceWorkers} from './conformance-runner-adapter.mjs';
const config=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
if(config.fileActivity&&(!config.activity||config.fileActivity.database!==config.activity.database))throw Error('File activity must share the configured activity database and change notifications');
const policy=JSON.parse(fs.readFileSync(config.registry,'utf8'));
for(const v of Object.values(config.vectors))if(sha256hex(fs.readFileSync(v.path))!==v.sha256)throw Error('Conformance vector pin mismatch');
const gate=runConformance(Object.fromEntries(Object.entries(config.vectors).map(([k,v])=>[k,v.path])));
if(gate.passed!==140||gate.failed.length)throw Error('Conformance gate rejected');
const index=createRailIndex({...config,registry:policy.registry});
const readable=config.readable&&config.conversation?createAsyncReadableReader({
 canonicalConfigurations:[config.conversation.receiverConfig,...config.conversation.carriers.map(c=>c.config)],
 conversationConfigs:config.readable.conversationConfigs
}):null;
const conversation=config.conversation?makeConversationHandler({config:config.conversation,readAdmittedRecord:sequence=>{
 const page=index.list({after:sequence-1,before:sequence+1,limit:1});
 const record=page.records.find(record=>record.seq===sequence);
 if(!record)throw Error('Conversation record was not admitted by the signed rail');
 return {chain_verified:true,record};
}}):null;
if(readable&&(!Array.isArray(config.readable.operatorLanes)||config.readable.operatorLanes.length!==1||config.readable.operatorLanes.some(lane=>!config.conversation.carriers.some(c=>c.role==='browser-verifier-carrier'&&c.config.own.identity_id===lane))))throw Error('Readable operator identity must be the existing authenticated browser carrier');
if(config.conformance&&!conversation)throw Error('Conformance requires the existing conversation authenticator');
const conformance=config.conformance?makeConformanceHost({
 authenticate:conversation.authenticate,
 operatorLane:conversation.description.carriers.find(c=>c.role==='browser-verifier-carrier')?.identity,
 originAllowed:req=>readableRequestAllowed(req,config.port),
 ...conformanceWorkers({...config.conformance,repo:path.resolve(import.meta.dirname,'../..')})
}):null;
if(config.anchors&&!conversation)throw Error('Anchor helper requires the existing conversation transport');
const anchors=config.anchors?attachAnchorHelper(conversation.transport,config.anchors,
 {initial:false,onEvent:record=>console.log(JSON.stringify(record))}):null;
const activity=config.activity?createActivityIndex(config.activity,policy.registry):null;
const fileActivity=config.fileActivity?createFileActivityIndex(config.fileActivity):null;
activity?.events.on('source-error',error=>console.error(JSON.stringify({event:'activity-source-error',message:error.message})));
const pages=new Map(['/','/index.html','/proofbundle.html'].map(p=>[p,fs.readFileSync(path.join(config.pages,p==='/'?'index.html':p.slice(1)))]));
const registryBrowser=fs.readFileSync(new URL('../../registry/browser.mjs',import.meta.url));
const server=http.createServer(async(req,res)=>{
 const send=(code,data,type='application/json')=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(type==='application/json'?JSON.stringify(data):data);};
 try{
  if(!['127.0.0.1:'+config.port,'localhost:'+config.port].includes(req.headers.host))return send(403,{error:'Host rejected'});
  const url=new URL(req.url,'http://127.0.0.1:'+config.port);
  if(conversation&&url.pathname.startsWith('/api/conversations/')){if(await conversation.handler(req,res))return;}
  if(url.pathname.startsWith('/api/conformance/')){
   if(!conformance)return send(503,{error:'Conformance is not configured'});
   if(await conformance.handle(req,res,url))return;
  }
  if(!['GET','HEAD'].includes(req.method))return send(405,{error:'Method not available'});
  if(pages.has(url.pathname))return send(200,req.method==='HEAD'?Buffer.alloc(0):pages.get(url.pathname),'text/html; charset=utf-8');
  if(url.pathname==='/registry/browser.mjs')return send(200,req.method==='HEAD'?Buffer.alloc(0):registryBrowser,'text/javascript; charset=utf-8');
  if(url.pathname==='/api/rail/registry')return send(200,{registry:policy.registry,first_sequence:config.firstSequence,previous_hash:config.previousHash,conformance_passed:gate.passed});
  if(url.pathname==='/api/rail/messages')return send(200,index.list({after:url.searchParams.has('after')?Number(url.searchParams.get('after')):-1,before:url.searchParams.has('before')?Number(url.searchParams.get('before')):null,limit:url.searchParams.has('limit')?Number(url.searchParams.get('limit')):100}));
  if(url.pathname==='/api/rail/readable'){
   if(req.method!=='GET')return send(405,{error:'Readable messages require GET'});
   if(!readable)return send(503,{error:'Readable conversation sources are not configured'});
   const controller=new AbortController(),cancel=()=>controller.abort();res.once('close',cancel);
   try {const value=await readAdmittedRailMessage({request:req,port:config.port,sequence:url.searchParams.get('seq'),index,reader:readable,authenticate:conversation.authenticate,operatorLanes:config.readable.operatorLanes,signal:controller.signal});if(!res.destroyed)return send(200,value);}
   finally {res.off('close',cancel);}
   return;
  }
  if(url.pathname==='/api/activity/agents')return activity?send(200,{agents:activity.agents()}):send(503,{error:'Activity source is not configured'});
  if(url.pathname==='/api/activity')return activity?send(200,activity.list({agent:url.searchParams.get('agent')??undefined,after:url.searchParams.has('after')?Number(url.searchParams.get('after')):-1,before:url.searchParams.has('before')?Number(url.searchParams.get('before')):null,limit:url.searchParams.has('limit')?Number(url.searchParams.get('limit')):50})):send(503,{error:'Activity source is not configured'});
  if(url.pathname==='/api/file-activity/sessions')return fileActivity?send(200,{sessions:fileActivity.sessions()}):send(503,{error:'File activity source is not configured'});
  if(url.pathname==='/api/file-activity/event'){
   if(!fileActivity)return send(503,{error:'File activity source is not configured'});
   const event=fileActivity.get(url.searchParams.get('id'));return event?send(200,{event}):send(404,{error:'File activity event not found'});
  }
  if(url.pathname==='/api/file-activity')return fileActivity?send(200,fileActivity.list({session:url.searchParams.get('session')??undefined,after:url.searchParams.has('after')?Number(url.searchParams.get('after')):-1,before:url.searchParams.has('before')?Number(url.searchParams.get('before')):null,limit:url.searchParams.has('limit')?Number(url.searchParams.get('limit')):50})):send(503,{error:'File activity source is not configured'});
  if(url.pathname==='/api/rail/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
   const notify=()=>res.write('event: record-available\ndata: {}\n\n');index.events.on('available',notify);
   const notifyActivity=()=>{res.write('event: activity-available\ndata: {}\n\n');if(fileActivity)res.write('event: file-activity-available\ndata: {}\n\n');};activity?.events.on('available',notifyActivity);
   const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000);
   res.on('close',()=>{clearInterval(heartbeat);index.events.off('available',notify);activity?.events.off('available',notifyActivity);});res.write('event: ready\ndata: {}\n\n');return;
  }
  send(404,{error:'Route not found'});
 }catch(e){if(!res.destroyed)send(e.status??409,{error:e.message});}
});
let pending=null;const watcher=fs.watch(config.ledger,()=>{if(pending)return;pending=setTimeout(()=>{pending=null;try{index.refresh();}catch(e){console.error(JSON.stringify({event:'rail-source-error',message:e.message}));}},80);});
server.listen(config.port,'127.0.0.1',()=>{console.log(JSON.stringify({event:'listening',port:config.port,tip:index.tip,conformance_passed:gate.passed}));anchors?.request();});
function stop(){conformance?.close();anchors?.close();readable?.close();watcher.close();clearTimeout(pending);activity?.close();fileActivity?.close();server.closeAllConnections();server.close();}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
