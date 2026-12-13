// Canonical conversation capabilities for the existing host. This module does not listen on a port.
import fs from 'node:fs';import path from 'node:path';import {createHash,timingSafeEqual} from 'node:crypto';
import {Worker} from 'node:worker_threads';import {fileURLToPath} from 'node:url';
import {createCanonicalEnvelopeCapability,capabilityTimeout} from './canonical-envelope.mjs';
import {createRecordTransport} from '../conversation-transport.mjs';
import {createConversationHostIntegration} from './conversation-host.mjs';
const sha=x=>createHash('sha256').update(x).digest();
function tokenDigest(file){
 if(typeof file!=='string'||!path.isAbsolute(file))throw Error('Absolute private token path required');
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);let b;
 try{const s=fs.fstatSync(fd);if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o777)!==0o600||s.size<32||s.size>256)throw Error('Private token owner/mode/size rejected');b=fs.readFileSync(fd);const t=b.toString('ascii').trim();if(!/^[A-Za-z0-9_-]{43,128}$/.test(t))throw Error('Private token encoding rejected');return sha(t);}
 finally{b?.fill(0);fs.closeSync(fd);}
}
export const PUBLICATION_WORKER_FILE=fileURLToPath(new URL('./publication-worker.mjs',import.meta.url));
export const PUBLICATION_TIMEOUT_MS_DEFAULT=180000;
export const PUBLICATION_CHILD_TIMEOUT_MS_DEFAULT=60000;
export const PUBLICATION_MAX_PENDING_DEFAULT=8;
export const PUBLICATION_MAX_PENDING_LIMIT=64;
export const PUBLICATION_MAX_WORKERS=1;
// Only paths, pins and the payload cross the thread boundary. Keys, tokens and
// private directories stay where the existing host put them.
export function publicationWorkerConfig(config){
 return {own:config.own,peers:config.peers??[],agent_root:config.agent_root,
   state_dir:config.state_dir,bridge:config.bridge,signer:config.signer};
}
// Two budgets, deliberately different: one canonical command may take child_timeout_ms,
// the whole publication may take total_ms. The child deadline fires first so the worker
// can record its own diagnostic; the total deadline only ever withdraws the caller.
export function publicationDeadlines({publication_timeout_ms,command_timeout_ms}={}){
 const total=capabilityTimeout(publication_timeout_ms===undefined?PUBLICATION_TIMEOUT_MS_DEFAULT:publication_timeout_ms);
 const child=capabilityTimeout(command_timeout_ms===undefined?PUBLICATION_CHILD_TIMEOUT_MS_DEFAULT:command_timeout_ms);
 if(child>=total)throw Error('Canonical command budget must be smaller than the total publication deadline');
 return {total_ms:total,child_timeout_ms:child};
}
// Request-path publication: the capability is only touched to prove the lane is
// admitted; the publication itself runs in the worker so the loop stays free.
export function createAsyncPublisher({receiverLane,publishFor,configFor,queue}){
 if(typeof receiverLane!=='string'||!receiverLane)throw Error('Receiver lane required');
 if(typeof publishFor!=='function'||typeof configFor!=='function')throw Error('Admitted carrier lookup required');
 if(!queue||typeof queue.enqueue!=='function'||!Number.isSafeInteger(queue.total_ms))throw Error('Publication queue required');
 return async ({sender,recipient,payload})=>{
  if(recipient!==receiverLane||!publishFor(sender))throw Error('Unadmitted canonical carrier');
  const bytes=Buffer.from(JSON.stringify(payload));
  if(bytes.length===0||bytes.length>4*1024*1024)throw Error('Rail payload size rejected');
  return queue.enqueue({config:configFor(sender),recipient,payload_b64u:bytes.toString('base64url'),
    subject:'Conversation record from canonical '+sender,child_timeout_ms:queue.child_timeout_ms});
 };
}
// Exactly one publication runs at a time. A job holds the slot until its worker has
// actually exited, so a withdraw-of-caller on the total deadline can never let the next
// job overlap a child that is still running. Pending depth is bounded and an excess
// request is rejected before its payload is retained.
export function createPublicationQueue({workerFile=PUBLICATION_WORKER_FILE,publication_timeout_ms,
  command_timeout_ms,maxPending=PUBLICATION_MAX_PENDING_DEFAULT,maxWorkers=PUBLICATION_MAX_WORKERS}={}){
 if(typeof workerFile!=='string'||!path.isAbsolute(workerFile))throw Error('Absolute publication worker file required');
 if(maxWorkers!==PUBLICATION_MAX_WORKERS)throw Error('Single publication slot required; maxWorkers above 1 is not implemented');
 if(!Number.isSafeInteger(maxPending)||maxPending<1||maxPending>PUBLICATION_MAX_PENDING_LIMIT)
  throw Error('Publication pending capacity outside the validated range');
 const {total_ms,child_timeout_ms}=publicationDeadlines({publication_timeout_ms,command_timeout_ms});
 const waiting=[];
 let running=false,active=0,peak=0,completed=0,rejected=0;
 const stats=()=>({active,peak,completed,rejected,pending:waiting.length,max_pending:maxPending,
   max_workers:PUBLICATION_MAX_WORKERS,total_ms,child_timeout_ms,slot_held_until_exit:true});
 function pump(){
  if(running||waiting.length===0)return;
  const item=waiting.shift();running=true;active=1;peak=Math.max(peak,1);
  let callerSettled=false;
  const settle=(fn,value)=>{if(callerSettled)return;callerSettled=true;fn(value);};
  // A reported outcome does not prove the worker has exited. Keep its deadline
  // until release so a lingering handle cannot hold the only slot forever.
  const release=()=>{if(!running)return;clearTimeout(timer);running=false;active=0;completed+=1;pump();};
  let worker,timer;
  try{worker=new Worker(workerFile,{workerData:item.job,env:{},argv:[]});}
  catch(error){error.worker_outcome=false;settle(item.reject,error);release();return;}
  timer=setTimeout(()=>{
   const error=Object.assign(Error('Publication outcome unresolved; the retained claim is authoritative and replay remains prohibited'),
     {diagnostic:{timeout:true,total_ms,child_timeout_ms,operation_id:item.job?.operation_id??null,
       worker_exited:false}});
   settle(item.reject,error);
   worker.terminate().catch(()=>{});
  },total_ms);
  worker.once('message',message=>{
   if(message?.ok===true&&message.receipt)return settle(item.resolve,message.receipt);
   const detail=message?.error??{};
   const error=Error(detail.message??'Publication worker reported no outcome');
   if(detail.name&&detail.name!=='Error')error.name=detail.name;
   error.diagnostic=detail.diagnostic??null;error.worker_outcome=false;
   settle(item.reject,error);
  });
  worker.once('error',error=>{error.worker_outcome=false;settle(item.reject,error);});
  worker.once('exit',code=>{
   if(!callerSettled){
    const error=Error('Publication worker exited without an outcome');
    error.diagnostic={exit_code:code,total_ms,child_timeout_ms};error.worker_outcome=false;
    settle(item.reject,error);
   }
   release();
  });
 }
 function enqueue(job){
  if(waiting.length>=maxPending){
   rejected+=1;
   return Promise.reject(Object.assign(Error('Publication queue is full; nothing was retained and nothing will be replayed'),
     {diagnostic:{pending:waiting.length,max_pending:maxPending,rejected:true}}));
  }
  return new Promise((resolve,reject)=>{waiting.push({job,resolve,reject});pump();});
 }
 return Object.freeze({enqueue,stats,workerFile,total_ms,child_timeout_ms,deadlines:{total_ms,child_timeout_ms}});
}

export function makeHostCapabilities({receiverConfig,carriers,readAdmittedRecord,publicationWorkerFile,publication_timeout_ms,command_timeout_ms}){
 if(typeof readAdmittedRecord!=='function')throw Error('Host canonical chain admission callback required');
 const receiver=createCanonicalEnvelopeCapability(receiverConfig),byLane=new Map(),scopeByLane=new Map(),tokens=[],configByLane=new Map();
 if(!Array.isArray(carriers)||carriers.length!==2||carriers.filter(c=>c.role==='browser-verifier-carrier').length!==1||carriers.filter(c=>c.role==='provider-carrier').length!==1)throw Error('One browser carrier and one provider carrier required');
 for(const c of carriers){
  const cap=createCanonicalEnvelopeCapability(c.config),lane=cap.own.id;
  if(lane===receiver.own.id||byLane.has(lane))throw Error('Distinct canonical carrier identity required');
  const peer=receiver.peers.find(p=>p.id===lane),back=cap.peers.find(p=>p.id===receiver.own.id);
  if(!peer||peer.binding_sha256!==cap.own.binding_sha256||!back||back.binding_sha256!==receiver.own.binding_sha256)throw Error('Carrier/receiver binding pins disagree');
  const token=tokenDigest(c.tokenFile);if(tokens.some(t=>timingSafeEqual(t.digest,token)))throw Error('Distinct carrier authentication tokens required');
  tokens.push({lane,digest:token});byLane.set(lane,cap);configByLane.set(lane,c.config);
  const verifier=c.role==='browser-verifier-carrier';
  scopeByLane.set(lane,{actors:[lane],verifier,write_outbox:true,anchor_read:verifier,anchor_write:verifier});
 }
 const authenticate=async req=>{
  const h=req.headers?.authorization;if(typeof h!=='string'||!/^Bearer [A-Za-z0-9_-]{43,128}$/.test(h))return null;
  const digest=sha(h.slice(7));let lane=null;for(const t of tokens)if(timingSafeEqual(t.digest,digest))lane=t.lane;return lane;
 };
 const queue=createPublicationQueue({workerFile:publicationWorkerFile??PUBLICATION_WORKER_FILE,
  publication_timeout_ms,command_timeout_ms});
 // The HTTP handler awaits this; the synchronous capability API is unchanged for CLI use.
 const publishAuthenticated=createAsyncPublisher({receiverLane:receiver.own.id,queue,
  publishFor:lane=>{if(!byLane.has(lane))throw Error('Unadmitted canonical carrier');return byLane.get(lane);},
  configFor:lane=>publicationWorkerConfig(configByLane.get(lane))});
 const readAuthenticatedDelivery=async seq=>{
  if(!Number.isSafeInteger(seq)||seq<1)throw Error('Invalid canonical sequence');
  // The existing host owns chain admission. Merely locating a record is insufficient.
  const admitted=await readAdmittedRecord(seq);
  if(admitted?.chain_verified!==true||admitted.record?.seq!==seq||!byLane.has(admitted.record?.src))throw Error('Canonical chain admission required');
  const delivery=receiver.openRecord(admitted.record);
  return {record:delivery.record,payload:JSON.parse(Buffer.from(delivery.payload).toString('utf8'))};
 };
 return Object.freeze({receiverLane:receiver.own.id,scopeByLane,authenticate,publishAuthenticated,readAuthenticatedDelivery,publication:queue,
  description:{receiver:receiver.own.id,carriers:carriers.map(c=>({identity:c.config.own.identity_id,role:c.role})),private_keys_exported:false,browser_transport_persistent:false,publication_mode:'worker',publication_total_ms:queue.total_ms,command_timeout_ms:queue.child_timeout_ms,pending_capacity:queue.stats().max_pending}});
}
export function makeConversationHandler({config,readAdmittedRecord}){
 const caps=makeHostCapabilities({...config,readAdmittedRecord});
 const verifierDocument=JSON.parse(fs.readFileSync(config.verifierDocumentFile));
 const transport=createRecordTransport({root:config.deliveryRoot,activityRoot:config.activityRoot,verifierSha256:config.verifierPin});
 return {handler:createConversationHostIntegration({...caps,transport,verifierDocument,verifierPin:config.verifierPin,origin:config.origin}),description:caps.description,transport,
   authenticate:caps.authenticate,scopeByLane:caps.scopeByLane};
}
