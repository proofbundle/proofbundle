// Canonical identity key-use boundary for the existing signed, encrypted rail.
// Signing keys remain inside pb-canonical-sign; no signing seed is exported.
import fs from 'node:fs';
import path from 'node:path';
import {homedir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {PROFILE,verifyEnvelope,verifyBusRecord,open as openEnvelope} from './crypto.mjs';
import {mlkemEncapsulate,mlkemCheckDecapsulationKey} from '../../crypto/mlkem.mjs';
import {chacha20poly1305Seal} from '../../crypto/chacha20-poly1305.mjs';
import {hkdfSha256} from '../../crypto/hkdf.mjs';
import {sha256hex} from '../../crypto/sha256.mjs';
import {sha3_384} from '../../crypto/keccak.mjs';
import {mldsaVerify} from '../../crypto/mldsa.mjs';
import {canonicalizeObject} from '../../src/canonical/canonical-json.mjs';
import {verifyPQRegistration} from '../conversation-wire.mjs';

const encoder=new TextEncoder(),hex=b=>Buffer.from(b).toString('hex');
const idPattern=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/,hashPattern=/^[a-f0-9]{64}$/;
const headerFields=['profile','frm','to','id','ts','senderKeyId','recipientKeyId','kem','nonce'];
const bodyFields=[...headerFields,'ct','tag'];
const MAX_PAYLOAD=4*1024*1024;
const ordered=(value,keys)=>encoder.encode(JSON.stringify(keys.map(k=>[k,value[k]])));
const requireValue=(condition,message)=>{if(!condition)throw Error(message);};

function boundedFile(file,limit,secret=false) {
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try {
    const s=fs.fstatSync(fd);
    requireValue(s.isFile()&&s.size<=limit,'Canonical material type or size rejected');
    if(secret)requireValue(s.uid===process.getuid()&&(s.mode&0o777)===0o600,'Canonical private key owner or mode rejected');
    const bytes=Buffer.alloc(s.size+1);let used=0;
    while(used<bytes.length){const n=fs.readSync(fd,bytes,used,bytes.length-used,null);if(!n)break;used+=n;}
    requireValue(used===s.size,'Canonical material changed during read');
    return bytes.subarray(0,used);
  } finally {fs.closeSync(fd);}
}

export function readCanonicalEnvelopeBinding(selection) {
  requireValue(selection&&idPattern.test(selection.identity_id??'')&&
    typeof selection.session_id==='string'&&selection.session_id.length>0&&
    hashPattern.test(selection.state_packet_sha256??'')&&hashPattern.test(selection.binding?.sha256??'')&&
    typeof selection.binding?.path==='string'&&path.isAbsolute(selection.binding.path),'Explicit canonical binding pins required');
  const bytes=boundedFile(selection.binding.path,1024*1024);
  requireValue(sha256hex(bytes)===selection.binding.sha256,'Canonical public binding pin mismatch');
  const doc=JSON.parse(bytes),packet=doc.state_packet,b=packet?.body,i=doc.identity;
  requireValue(doc.version==='PB-AGENT-REGISTRATION-1'&&i?.id===selection.identity_id&&
    i.session_id===selection.session_id&&i.algorithm==='Ed25519'&&
    b?.canonical_state_packet_sha256===selection.state_packet_sha256&&
    b.public_key_raw_b64u===i.public_key_raw_b64u,'Canonical public identity/session/state mismatch');
  const ed=Buffer.from(i.public_key_raw_b64u??'','base64url');
  requireValue(ed.length===32&&ed.toString('base64url')===i.public_key_raw_b64u&&
    i.fingerprint_sha256===sha256hex(ed),'Canonical Ed25519 public encoding mismatch');
  const kemHex=verifyPQRegistration(packet,selection.identity_id,hex(ed),selection.session_id);
  requireValue(b.additional_signing_keys?.length===1&&packet.additional_signatures?.length===1,'Canonical ML-DSA binding required');
  const pk=b.additional_signing_keys[0],sig=packet.additional_signatures[0];
  requireValue(pk.algorithm==='ML-DSA-65'&&pk.registry_algorithm==='sig.ml-dsa-65.v1'&&
    /^[a-f0-9]{3904}$/.test(pk.public_key_hex??'')&&sig.pub===pk.public_key_hex&&
    sig.lane===selection.identity_id&&sig.alg==='sig.ml-dsa-65.v1'&&
    /^[a-f0-9]{6618}$/.test(sig.value??''),'Canonical ML-DSA public binding rejected');
  const pq=Buffer.from(pk.public_key_hex,'hex');
  requireValue(pk.public_key_sha256===sha256hex(pq)&&
    mldsaVerify(pq,sha3_384(canonicalizeObject(b)),Buffer.from(sig.value,'hex'),'ML-DSA-65'),
    'Canonical ML-DSA binding signature rejected');
  return Object.freeze({id:selection.identity_id,session_id:selection.session_id,
    state_packet_sha256:selection.state_packet_sha256,binding_sha256:selection.binding.sha256,
    ed25519:ed,mldsa65:pq,mlkem768:Buffer.from(kemHex,'hex')});
}

// Same envelope bytes and algorithms as crypto.mjs seal(), with an external
// signature capability replacing its in-memory signing-key arguments.
export function sealCanonicalPayload(payload,sender,recipient,dualSign,random=randomBytes) {
  requireValue(payload instanceof Uint8Array&&payload.length<=MAX_PAYLOAD,'Rail payload size rejected');
  const kem=mlkemEncapsulate(recipient.mlkem768,random(32),'ML-KEM-768');
  const e={profile:PROFILE,frm:sender.id,to:recipient.id,id:hex(random(32)),ts:new Date().toISOString(),
    senderKeyId:sha256hex(encoder.encode(JSON.stringify([hex(sender.ed25519),hex(sender.mldsa65)]))),
    recipientKeyId:sha256hex(recipient.mlkem768),kem:hex(kem.ciphertext),nonce:hex(random(12))};
  const aad=ordered(e,headerFields),key=hkdfSha256(kem.sharedSecret,32,new Uint8Array(32),aad);
  try {
    const sealed=chacha20poly1305Seal(key,Buffer.from(e.nonce,'hex'),payload,aad);
    e.ct=hex(sealed.ciphertext);e.tag=hex(sealed.tag);
    const result=dualSign(ordered(e,bodyFields));
    requireValue(result?.identity_id===sender.id&&result.session_id===sender.session_id&&
      Array.isArray(result.signatures)&&result.signatures.length===2,'Canonical signature identity/session mismatch');
    const signatures=new Map(result.signatures.map(s=>[s.alg,s]));
    requireValue(signatures.size===2,'Duplicate canonical signature');
    for(const [algorithm,field,publicKey] of [['sig.ed25519.v1','ed25519',sender.ed25519],['sig.ml-dsa-65.v1','mldsa65',sender.mldsa65]]) {
      const s=signatures.get(algorithm);
      requireValue(s?.lane===sender.id&&s.pub===hex(publicKey),'Canonical signature key mismatch');e[field]=s.value;
    }
    requireValue(verifyEnvelope(e,sender,recipient),'Canonical envelope signature rejected');
    return e;
  } finally {key.fill(0);kem.sharedSecret.fill(0);}
}

export const CAPABILITY_TIMEOUT_MS_DEFAULT=60000;
export const CAPABILITY_TIMEOUT_MS_MIN=100;
export const CAPABILITY_TIMEOUT_MS_MAX=600000;
export function capabilityTimeout(value) {
  if(value===undefined)return CAPABILITY_TIMEOUT_MS_DEFAULT;
  requireValue(Number.isSafeInteger(value)&&value>=CAPABILITY_TIMEOUT_MS_MIN&&value<=CAPABILITY_TIMEOUT_MS_MAX,
    'Canonical capability timeout outside the validated range');
  return value;
}
function run(command,args,input=Buffer.alloc(0),timeout) {
  const p=spawnSync(command,args,{input,encoding:null,maxBuffer:128*1024,timeout:capabilityTimeout(timeout)});
  if(p.error||p.status!==0) {
    const error=Error('Canonical capability refused'+(p.error?': '+p.error.code:''));
    error.diagnostic={status:p.status,signal:p.signal,error_code:p.error?.code??null,
      stdout:p.stdout?.toString('utf8')??'',stderr:p.stderr?.toString('utf8')??''};
    if(p.error?.code==='ETIMEDOUT')error.diagnostic.timeout=true;
    throw error;
  }
  return p.stdout;
}

export function createCanonicalEnvelopeCapability(config) {
  const own=readCanonicalEnvelopeBinding(config.own),peers=new Map();
  requireValue(path.isAbsolute(config.agent_root??'')&&path.isAbsolute(config.own.state_packet_path??''),
    'Canonical custody root and state packet path required');
  const root=fs.realpathSync(config.agent_root),directory=path.join(root,own.id),st=fs.lstatSync(directory);
  requireValue(st.isDirectory()&&!st.isSymbolicLink()&&st.uid===process.getuid()&&(st.mode&0o077)===0,
    'Canonical identity directory rejected');
  requireValue(sha256hex(boundedFile(config.own.state_packet_path,1024*1024))===own.state_packet_sha256,'Canonical state packet pin mismatch');
  for(const selection of config.peers??[]) {
    const peer=readCanonicalEnvelopeBinding(selection);
    requireValue(peer.id!==own.id&&!peers.has(peer.id),'Duplicate or self peer binding');peers.set(peer.id,peer);
  }
  const signer=config.signer??path.join(process.env.PB_ROOT??path.join(homedir(),'pb'),'bin','pb-canonical-sign');
  const signerArgs=['--identity',own.id,'--state-packet',config.own.state_packet_path,'--agent-root',root];
  const publicInfo=JSON.parse(run(signer,['public',...signerArgs]));
  requireValue(publicInfo.identity_id===own.id&&publicInfo.session_id===own.session_id&&
    publicInfo.public_key_raw_hex===hex(own.ed25519)&&publicInfo.state_packet_sha256===own.state_packet_sha256,
    'Canonical signer disagrees with admitted binding');
  const peerFor=id=>{const peer=peers.get(id);requireValue(peer,'Unregistered encrypted peer');return peer;};
  function seal(recipient,payload,{timeout_ms}={}) {
    requireValue(sha256hex(boundedFile(config.own.state_packet_path,1024*1024))===own.state_packet_sha256,'Canonical state packet pin changed');
    return sealCanonicalPayload(payload,own,peerFor(recipient),bytes=>JSON.parse(run(signer,['dual-sign',...signerArgs],bytes,timeout_ms)));
  }
  function open(envelope,sender) {
    const peer=peerFor(sender);
    requireValue(verifyEnvelope(envelope,peer,own),'Sender envelope authentication failed');
    let encoded,secret;
    try {
      encoded=boundedFile(path.join(directory,'pq.priv.key'),4802,true);
      const text=encoded.toString('ascii').trim();
      requireValue(/^[a-fA-F0-9]{4800}$/.test(text),'Canonical ML-KEM private encoding rejected');
      secret=Buffer.from(text,'hex');
      requireValue(mlkemCheckDecapsulationKey(secret,'ML-KEM-768')&&
        secret.subarray(1152,2336).equals(own.mlkem768),'Canonical ML-KEM key differs from admitted receive key');
      return openEnvelope(envelope,peer,{...own,mlkem768Private:secret});
    } finally {encoded?.fill(0);secret?.fill(0);}
  }
  function openRecord(record) {
    const peer=peerFor(record?.src),binding=record.canonical_binding;
    requireValue(record.kind==='sealed-envelope'&&record.to?.length===1&&record.to[0]===own.id&&
      binding?.identity_id===peer.id&&binding.session_id===peer.session_id&&
      binding.state_packet_sha256===peer.state_packet_sha256&&binding.public_binding_sha256===peer.binding_sha256&&
      typeof record.body==='string'&&record.body.length<12*1024*1024&&
      sha256hex(encoder.encode(record.body))===record.body_sha256&&verifyBusRecord(record,peer),
      'Canonical sealed record rejected');
    return {record,payload:open(JSON.parse(record.body),peer.id)};
  }
  function publish(recipient,payload,{subject='sealed conversation record',reply_to,operation_id,timeout_ms}={}) {
    requireValue(payload instanceof Uint8Array&&payload.length<=MAX_PAYLOAD,'Rail payload size rejected');
    requireValue(typeof subject==='string'&&subject.length<=500&&!subject.includes('\0'),'Sealed record subject rejected');
    requireValue(reply_to===undefined||Number.isSafeInteger(reply_to)&&reply_to>0,'Invalid reply sequence');
    requireValue(path.isAbsolute(config.state_dir??''),'Canonical encrypted working directory required');
    const working=fs.realpathSync(config.state_dir),s=fs.lstatSync(working);
    requireValue(s.isDirectory()&&s.uid===process.getuid()&&(s.mode&0o077)===0,'Canonical encrypted working directory rejected');
    const space=fs.statfsSync(working);
    requireValue(space.bavail*space.bsize>=4*1024**3+payload.length*3,'Encrypted publication paused at capacity reserve');
    const claim={sender:own.id,recipient,sender_binding:own.binding_sha256,
      recipient_binding:peerFor(recipient).binding_sha256,payload_sha256:sha256hex(payload),subject,reply_to:reply_to??null};
    const op=operation_id??sha256hex(canonicalizeObject(claim));
    requireValue(hashPattern.test(op),'Canonical publication operation ID required');
    const folder=path.join(working,op);
    try {fs.mkdirSync(folder,{mode:0o700});}
    catch(error){if(error.code==='EEXIST')throw Error('Publication already claimed; inspect retained operation '+op+' before any replay');throw error;}
    const workingFd=fs.openSync(working,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);
    try{fs.fsyncSync(workingFd);}finally{fs.closeSync(workingFd);}
    const save=(name,value)=>{
      const fd=fs.openSync(path.join(folder,name),fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
      try{fs.writeFileSync(fd,JSON.stringify(value));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
      const parent=fs.openSync(folder,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);
      try{fs.fsyncSync(parent);}finally{fs.closeSync(parent);}
    };
    save('claim.json',{operation_id:op,...claim});
    const envelope=seal(recipient,payload,{timeout_ms}),file=path.join(folder,'sealed.json');save('sealed.json',envelope);
    const argv=['send','--identity',own.id,'--state-packet',config.own.state_packet_path,'--public-binding',config.own.binding.path,
      '--agent-root',root,'--to',recipient,'--kind','sealed-envelope','--subject',subject,'--body-file',file,'--ref',op];
    if(reply_to!==undefined)argv.push('--reply-to',String(reply_to));
    let output;
    try{output=run(config.bridge??path.join(process.env.PB_ROOT??path.join(homedir(),'pb'),'bin','pb-canonical-bridge'),argv,Buffer.alloc(0),timeout_ms).toString('utf8');}
    catch(error){save('outcome-unresolved.json',{operation_id:op,diagnostic:error.diagnostic??{message:error.message}});throw error;}
    const seq=/^seq (\d+)\s/m.exec(output),digest=/^hash\s+([a-f0-9]{64})$/m.exec(output);
    requireValue(seq&&digest&&Number.isSafeInteger(Number(seq[1])),'Publication outcome requires receipt recovery; do not replay');
    const receipt={seq:Number(seq[1]),hash:digest[1],envelope_path:file,operation_id:op};save('receipt.json',receipt);return receipt;
  }
  const copyPublic=entry=>({...entry,ed25519:Buffer.from(entry.ed25519),mldsa65:Buffer.from(entry.mldsa65),mlkem768:Buffer.from(entry.mlkem768)});
  return Object.freeze({own:copyPublic(own),peers:[...peers.values()].map(copyPublic),seal,open,openRecord,publish});
}
