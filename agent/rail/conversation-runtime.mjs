// Canonical conversation capabilities for the existing host. This module does not listen on a port.
import fs from 'node:fs';import path from 'node:path';import {createHash,timingSafeEqual} from 'node:crypto';
import {createCanonicalEnvelopeCapability} from './canonical-envelope.mjs';
import {createRecordTransport} from '../conversation-transport.mjs';
import {createConversationHostIntegration} from './conversation-host.mjs';
const sha=x=>createHash('sha256').update(x).digest();
function tokenDigest(file){
 if(typeof file!=='string'||!path.isAbsolute(file))throw Error('Absolute private token path required');
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);let b;
 try{const s=fs.fstatSync(fd);if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o777)!==0o600||s.size<32||s.size>256)throw Error('Private token owner/mode/size rejected');b=fs.readFileSync(fd);const t=b.toString('ascii').trim();if(!/^[A-Za-z0-9_-]{43,128}$/.test(t))throw Error('Private token encoding rejected');return sha(t);}
 finally{b?.fill(0);fs.closeSync(fd);}
}
export function makeHostCapabilities({receiverConfig,carriers,readAdmittedRecord}){
 if(typeof readAdmittedRecord!=='function')throw Error('Host canonical chain admission callback required');
 const receiver=createCanonicalEnvelopeCapability(receiverConfig),byLane=new Map(),scopeByLane=new Map(),tokens=[];
 if(!Array.isArray(carriers)||carriers.length!==2||carriers.filter(c=>c.role==='browser-verifier-carrier').length!==1||carriers.filter(c=>c.role==='provider-carrier').length!==1)throw Error('One browser carrier and one provider carrier required');
 for(const c of carriers){
  const cap=createCanonicalEnvelopeCapability(c.config),lane=cap.own.id;
  if(lane===receiver.own.id||byLane.has(lane))throw Error('Distinct canonical carrier identity required');
  const peer=receiver.peers.find(p=>p.id===lane),back=cap.peers.find(p=>p.id===receiver.own.id);
  if(!peer||peer.binding_sha256!==cap.own.binding_sha256||!back||back.binding_sha256!==receiver.own.binding_sha256)throw Error('Carrier/receiver binding pins disagree');
  const token=tokenDigest(c.tokenFile);if(tokens.some(t=>timingSafeEqual(t.digest,token)))throw Error('Distinct carrier authentication tokens required');
  tokens.push({lane,digest:token});byLane.set(lane,cap);
  scopeByLane.set(lane,{actors:[lane],verifier:c.role==='browser-verifier-carrier',write_outbox:true});
 }
 const authenticate=async req=>{
  const h=req.headers?.authorization;if(typeof h!=='string'||!/^Bearer [A-Za-z0-9_-]{43,128}$/.test(h))return null;
  const digest=sha(h.slice(7));let lane=null;for(const t of tokens)if(timingSafeEqual(t.digest,digest))lane=t.lane;return lane;
 };
 const publishAuthenticated=async({sender,recipient,payload})=>{
  if(recipient!==receiver.own.id||!byLane.has(sender))throw Error('Unadmitted canonical carrier');
  return byLane.get(sender).publish(recipient,Buffer.from(JSON.stringify(payload)),{subject:'Conversation record from canonical '+sender});
 };
 const readAuthenticatedDelivery=async seq=>{
  if(!Number.isSafeInteger(seq)||seq<1)throw Error('Invalid canonical sequence');
  // The existing host owns chain admission. Merely locating a record is insufficient.
  const admitted=await readAdmittedRecord(seq);
  if(admitted?.chain_verified!==true||admitted.record?.seq!==seq||!byLane.has(admitted.record?.src))throw Error('Canonical chain admission required');
  const delivery=receiver.openRecord(admitted.record);
  return {record:delivery.record,payload:JSON.parse(Buffer.from(delivery.payload).toString('utf8'))};
 };
 return Object.freeze({receiverLane:receiver.own.id,scopeByLane,authenticate,publishAuthenticated,readAuthenticatedDelivery,
  description:{receiver:receiver.own.id,carriers:carriers.map(c=>({identity:c.config.own.identity_id,role:c.role})),private_keys_exported:false,browser_transport_persistent:false}});
}
export function makeConversationHandler({config,readAdmittedRecord}){
 const caps=makeHostCapabilities({...config,readAdmittedRecord});
 const verifierDocument=JSON.parse(fs.readFileSync(config.verifierDocumentFile));
 const transport=createRecordTransport({root:config.deliveryRoot,activityRoot:config.activityRoot,verifierSha256:config.verifierPin});
 return {handler:createConversationHostIntegration({...caps,transport,verifierDocument,verifierPin:config.verifierPin,origin:config.origin}),description:caps.description};
}
