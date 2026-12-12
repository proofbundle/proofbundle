// Preserve the existing conversation transport request inside a rail payload.
// This codec grants no authority and writes no records. The receiving host must
// derive the existing transport scope from the authenticated sending lane.
import {TRANSPORT_SCHEMA} from '../conversation-transport.mjs';
const MAX=4*1024*1024;
const own=(o,k)=>Object.hasOwn(o,k);
function exact(value,keys){return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>own(value,k));}
function keyValid(key){
 if(!key||typeof key!=='object'||Array.isArray(key))return false;
 const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9._@:+-]{0,159}$/.test(s);
 const seq=n=>Number.isSafeInteger(n)&&n>=0;
 if(key.kind==='outbox')return exact(key,['kind','name'])&&typeof key.name==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}\.json$/.test(key.name);
 if(key.kind==='delivery')return exact(key,['kind','recipient','seq'])&&id(key.recipient)&&seq(key.seq);
 if(key.kind==='verdict')return exact(key,['kind','seq'])&&seq(key.seq);
 if(['binding','registration'].includes(key.kind))return exact(key,['kind','agent_id'])&&id(key.agent_id);
 if(['verifier','capability'].includes(key.kind))return exact(key,['kind']);
 // Anchors: signed requests and the proofs that answer them. No authority beyond
 // the exact digest in the key; the transport enforces who may write which kind.
 const isHash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
 if(key.kind==='anchor_request')return exact(key,['kind','digest_hex'])&&isHash(key.digest_hex);
 if(key.kind==='anchor_proof')return false; // proofs are read-only on this transport; only requests are appended
 // Activity is provider-appended in the existing transport, not an append API.
 return false;
}
export function packConversationRecord(key,bytes){
 if(!keyValid(key)||!Buffer.isBuffer(bytes)||bytes.length===0||bytes.length>MAX)throw Error('Invalid conversation transport record');
 const body=JSON.stringify({op:'append',key,bytes_b64u:bytes.toString('base64url')});
 const payload={subject:TRANSPORT_SCHEMA,body,reply_to:null};
 if(Buffer.byteLength(JSON.stringify(payload))>MAX)throw Error('Record exceeds encrypted rail payload capacity');
 return payload;
}
export function unpackConversationRecord(payload){
 if(!exact(payload,['subject','body','reply_to'])||payload.subject!==TRANSPORT_SCHEMA||payload.reply_to!==null||typeof payload.body!=='string'||Buffer.byteLength(JSON.stringify(payload))>MAX)throw Error('Invalid conversation rail payload');
 let request;try{request=JSON.parse(payload.body);}catch{throw Error('Invalid conversation transport request');}
 if(!exact(request,['op','key','bytes_b64u'])||request.op!=='append'||!keyValid(request.key)||typeof request.bytes_b64u!=='string'||!(/^[A-Za-z0-9_-]+$/).test(request.bytes_b64u))throw Error('Invalid conversation transport request');
 const bytes=Buffer.from(request.bytes_b64u,'base64url');
 if(bytes.length===0||bytes.length>MAX||bytes.toString('base64url')!==request.bytes_b64u)throw Error('Invalid conversation record encoding');
 return {key:request.key,bytes};
}
