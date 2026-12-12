// Registry policy is supplied by the host, never taken from the bus record.
import {verify as edVerify} from '../../crypto/ed25519.mjs';
import {mldsaVerify} from '../../crypto/mldsa.mjs';
import {sha256hex} from '../../crypto/sha256.mjs';
import {busCanonical,busSigningBytes} from './crypto.mjs';
const bytes=(s,n)=>{if(typeof s!=='string'||!new RegExp('^[0-9a-f]{'+n*2+'}$').test(s))throw Error('Invalid public encoding');return new Uint8Array(Buffer.from(s,'hex'));};
export function verifyRegisteredRecord(record,registry){
 try{
  const entry=Object.hasOwn(registry,record.src)?registry[record.src]:null;
  if(!entry||!Number.isSafeInteger(record.seq)||record.seq<1||!Array.isArray(record.sig))return false;
  if(entry.dual_from_seq!==undefined&&(!Number.isSafeInteger(entry.dual_from_seq)||entry.dual_from_seq<1))return false;
  // Presence of a PQ key alone never invents the activation sequence.
  if(entry.mldsa65!==undefined&&entry.dual_from_seq===undefined)return false;
  const requirePQ=entry.dual_from_seq!==undefined&&record.seq>=entry.dual_from_seq;
  const signatures=new Map();
  for(const s of record.sig){if(s.lane!==record.src||signatures.has(s.alg)||!['sig.ed25519.v1','sig.ml-dsa-65.v1'].includes(s.alg))return false;signatures.set(s.alg,s);}
  const ed=signatures.get('sig.ed25519.v1'),pq=signatures.get('sig.ml-dsa-65.v1');
  if(!ed||record.alg?.sig!=='sig.ed25519.v1'||ed.pub!==entry.ed25519)return false;
  const message=busSigningBytes(record);
  if(!edVerify(bytes(ed.value,64),message,bytes(entry.ed25519,32)))return false;
  if(requirePQ||record.alg?.sig_pq!==undefined||pq){
   if(!pq||!entry.mldsa65||record.alg?.sig_pq!=='sig.ml-dsa-65.v1'||pq.pub!==entry.mldsa65||!mldsaVerify(bytes(entry.mldsa65,1952),message,bytes(pq.value,3309),'ML-DSA-65'))return false;
  }
  return record.hash===sha256hex(new TextEncoder().encode(busCanonical(Object.fromEntries(Object.entries(record).filter(([key])=>key!=='hash')))));
 }catch{return false;}
}

// A missing local key policy is distinct from a failed cryptographic check.
// Both prevent admission; neither may be silently treated as a valid record.
export function inspectRegisteredRecord(record,registry){
 if(!record||typeof record.src!=='string')return {ok:false,code:'malformed-record',reason:'invalid sender record'};
 const entry=Object.hasOwn(registry,record.src)?registry[record.src]:null;
 if(!entry)return {ok:false,code:'sender-policy-missing',reason:'sender is absent from this registry snapshot'};
 if(!Array.isArray(record.sig)||record.sig.length===0)return {ok:false,code:'sender-signature-missing',reason:'missing sender signature'};
 const declaresPQ=record.alg?.sig_pq!==undefined||record.sig.some(s=>s?.alg==='sig.ml-dsa-65.v1');
 if(declaresPQ&&!entry.mldsa65)return {ok:false,code:'pq-policy-missing',reason:'sender post-quantum key is absent from this registry snapshot'};
 if(verifyRegisteredRecord(record,registry))return {ok:true,code:'accepted',reason:null};
 return {ok:false,code:'signature-or-record-rejected',reason:'registered signature or record check failed'};
}
