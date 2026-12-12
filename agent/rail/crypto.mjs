// Working successor to rail/crypto.py. Existing from-scratch ProofBundle primitives.
// No ambient key store, fallback, key generation or provider crypto. Caller owns keys.
import {mlkemEncapsulate,mlkemDecapsulate} from '../../crypto/mlkem.mjs';
import {mldsaSign,mldsaVerify} from '../../crypto/mldsa.mjs';
import {sign,verify} from '../../crypto/ed25519.mjs';
import {chacha20poly1305Seal,chacha20poly1305Open} from '../../crypto/chacha20-poly1305.mjs';
import {hkdfSha256} from '../../crypto/hkdf.mjs';
import {sha256hex} from '../../crypto/sha256.mjs';
const enc=new TextEncoder();
export const PROFILE='PB-RAIL-MLKEM768-MLDSA65-ED25519-CHACHA20POLY1305-2';
const fields=['profile','frm','to','id','ts','senderKeyId','recipientKeyId','kem','nonce'];
const bodyFields=[...fields,'ct','tag'];
const allFields=[...bodyFields,'ed25519','mldsa65'];
const hex=b=>Buffer.from(b).toString('hex');
function bytes(s,n){if(typeof s!=='string'||!/^([0-9a-f]{2})*$/.test(s)||n!==undefined&&s.length!==n*2)throw Error('Invalid encoded bytes');return new Uint8Array(Buffer.from(s,'hex'));}
function ordered(o,keys){return enc.encode(JSON.stringify(keys.map(k=>{if(typeof o[k]!=='string')throw Error('Missing or invalid '+k);return [k,o[k]];})));}
function exact(o,keys){if(!o||Object.keys(o).sort().join('|')!==[...keys].sort().join('|'))throw Error('Unexpected envelope fields');}
function keyId(ed,pq){return sha256hex(enc.encode(JSON.stringify([hex(ed),hex(pq)])));}
function headerCheck(e,sender,recipient){
 if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(e.frm)||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(e.to)||e.ct.length>8388608)throw Error('Invalid lane or payload size');
 if(e.profile!==PROFILE)throw Error('Required post-quantum profile missing');
 if(e.frm!==sender.id||e.to!==recipient.id)throw Error('Identity mismatch');
 if(e.senderKeyId!==keyId(sender.ed25519,sender.mldsa65)||e.recipientKeyId!==sha256hex(recipient.mlkem768))throw Error('Registered key mismatch');
 bytes(e.kem,1088);bytes(e.nonce,12);bytes(e.tag,16);bytes(e.ct);bytes(e.ed25519,64);bytes(e.mldsa65,3309);
 if(!/^[0-9a-f]{64}$/.test(e.id)||!Number.isFinite(Date.parse(e.ts)))throw Error('Invalid message identity or timestamp');
}
export function seal(payload,sender,recipient,random){
 const k=mlkemEncapsulate(recipient.mlkem768,random(32),'ML-KEM-768');
 const e={profile:PROFILE,frm:sender.id,to:recipient.id,id:hex(random(32)),ts:new Date().toISOString(),senderKeyId:keyId(sender.ed25519,sender.mldsa65),recipientKeyId:sha256hex(recipient.mlkem768),kem:hex(k.ciphertext),nonce:hex(random(12))};
 const aad=ordered(e,fields),key=hkdfSha256(k.sharedSecret,32,new Uint8Array(32),aad);
 try{const c=chacha20poly1305Seal(key,bytes(e.nonce,12),payload,aad);e.ct=hex(c.ciphertext);e.tag=hex(c.tag);const msg=ordered(e,bodyFields);e.ed25519=hex(sign(msg,sender.ed25519Seed));e.mldsa65=hex(mldsaSign(sender.mldsa65Private,msg,random(32),'ML-DSA-65'));headerCheck(e,sender,recipient);if(!verifyEnvelope(e,sender,recipient))throw Error('Signing key mismatch');return e;}finally{key.fill(0);k.sharedSecret.fill(0);}
}
export function verifyEnvelope(e,sender,recipient){
 try{exact(e,allFields);headerCheck(e,sender,recipient);const msg=ordered(e,bodyFields);return verify(bytes(e.ed25519,64),msg,sender.ed25519)&&mldsaVerify(sender.mldsa65,msg,bytes(e.mldsa65,3309),'ML-DSA-65');}catch{return false;}
}
export function open(e,sender,recipient){
 if(!verifyEnvelope(e,sender,recipient))throw Error('Sender envelope authentication failed');
 const secret=mlkemDecapsulate(recipient.mlkem768Private,bytes(e.kem,1088),'ML-KEM-768'),aad=ordered(e,fields),key=hkdfSha256(secret,32,new Uint8Array(32),aad);
 try{return chacha20poly1305Open(key,bytes(e.nonce,12),bytes(e.ct),bytes(e.tag,16),aad);}finally{secret.fill(0);key.fill(0);}
}
// The bus retains the sender envelope unchanged. Sequence allocation is relay-owned;
// it cannot change the signed sender, recipient, message ID or encrypted body.
export function authenticatedRecord(envelope,sender,recipient,{seq,prev_hash}){
 if(!Number.isSafeInteger(seq)||seq<1||!/^([0-9a-f]{64})$/.test(prev_hash))throw Error('Invalid chain position');
 if(!verifyEnvelope(envelope,sender,recipient))throw Error('Sender envelope authentication failed');
 const record={v:2,seq,prev_hash,from:envelope.frm,to:[envelope.to],envelope:JSON.parse(JSON.stringify(envelope))};
 record.hash=sha256hex(enc.encode(busCanonical(record)));return record;
}
export function verifyRecord(r,sender,recipient,tip){
 try{exact(r,['v','seq','prev_hash','from','to','envelope','hash']);if(r.v!==2||r.seq!==tip.seq+1||r.prev_hash!==tip.hash||r.from!==r.envelope.frm||!Array.isArray(r.to)||r.to.length!==1||r.to[0]!==r.envelope.to)return false;return authenticatedRecord(r.envelope,sender,recipient,r).hash===r.hash;}catch{return false;}
}

// Compatibility with pb-lane-bus-v2's sorted JSON record-signing bytes.
// No floats, unsafe integers or unpaired surrogates are accepted in this profile.
export function busCanonical(value){
 if(value===null||typeof value==='boolean')return JSON.stringify(value);
 if(typeof value==='number'){if(!Number.isSafeInteger(value)||Object.is(value,-0))throw Error('Integer required');return String(value);}
 if(typeof value==='string'){if(!value.isWellFormed())throw Error('Invalid Unicode');return JSON.stringify(value);}
 if(Array.isArray(value))return '['+value.map(busCanonical).join(',')+']';
 if(value&&Object.getPrototypeOf(value)===Object.prototype){const compare=(a,b)=>{const x=Array.from(a,c=>c.codePointAt(0)),y=Array.from(b,c=>c.codePointAt(0));for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])return x[i]-y[i];return x.length-y.length;};return '{'+Object.keys(value).sort(compare).map(k=>busCanonical(k)+':'+busCanonical(value[k])).join(',')+'}';}
 throw Error('Unsupported JSON value');
}
export function busSigningBytes(record){return enc.encode(busCanonical(Object.fromEntries(Object.entries(record).filter(([k])=>k!=='sig'&&k!=='hash'))));}
export function signBusRecord(record,sender,random){
 if(record.src!==sender.id||!Number.isSafeInteger(record.seq)||record.seq<1)throw Error('Sender or sequence mismatch');
 const r=JSON.parse(JSON.stringify(record));delete r.hash;delete r.sig;
 r.alg={...r.alg,sig:'sig.ed25519.v1',sig_pq:'sig.ml-dsa-65.v1'};
 const msg=busSigningBytes(r);
 r.sig=[{alg:'sig.ed25519.v1',lane:sender.id,pub:hex(sender.ed25519),value:hex(sign(msg,sender.ed25519Seed))},{alg:'sig.ml-dsa-65.v1',lane:sender.id,pub:hex(sender.mldsa65),value:hex(mldsaSign(sender.mldsa65Private,msg,random(32),'ML-DSA-65'))}];
 r.hash=sha256hex(enc.encode(busCanonical(r)));
 if(!verifyBusRecord(r,sender))throw Error('Signing key mismatch');return r;
}
export function verifyBusRecord(r,sender){
 try{
  if(r.src!==sender.id||r.alg.sig!=='sig.ed25519.v1'||r.alg.sig_pq!=='sig.ml-dsa-65.v1'||!Array.isArray(r.sig)||r.sig.length!==2)return false;
  const msg=busSigningBytes(r),byAlg=new Map(r.sig.map(s=>[s.alg,s]));if(byAlg.size!==2)return false;
  for(const s of r.sig)if(s.lane!==sender.id)return false;
  const ed=byAlg.get('sig.ed25519.v1'),pq=byAlg.get('sig.ml-dsa-65.v1');
  if(ed.pub!==hex(sender.ed25519)||pq.pub!==hex(sender.mldsa65))return false;
  if(!verify(bytes(ed.value,64),msg,sender.ed25519)||!mldsaVerify(sender.mldsa65,msg,bytes(pq.value,3309),'ML-DSA-65'))return false;
  return r.hash===sha256hex(enc.encode(busCanonical(Object.fromEntries(Object.entries(r).filter(([k])=>k!=='hash')))));
 }catch{return false;}
}
