// Exercise the shipped page's crypto and registration function. Storage is a
// simulated atomic add; browser IndexedDB acceptance is checked separately.
// This fixture supplies no action chain, so storing valid pins must leave the
// ledger receipt pending instead of claiming a completed registration.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

const html=fs.readFileSync(new URL('../../index.html',import.meta.url),'utf8');
function slice(text,start,end){const a=text.indexOf(start),b=text.indexOf(end,a);assert(a>=0&&b>a);return text.slice(a,b);}
let core=slice(html,'<!-- PB NATIVE CRYPTO START -->','<!-- PB NATIVE CRYPTO END -->');
core=core.slice(core.indexOf('<script>')+8,core.lastIndexOf('</script>'));
const helpers=slice(html,'function b64u_decode(s) {','/* SHA-256')+slice(html,'function parse_native_json(text)','/* Merkle tree');
const dialogue=slice(html,'window.pb_dialogue_pq=(()=>{','window.pb_native_basis=');
const registration=slice(html,"const PQ_ALG='ML-DSA-65'",'async function register_from_file(input){');
const store=new Map(),chain=[];
const ctx=vm.createContext({window:{},TextEncoder,TextDecoder,Uint8Array,DataView,console,atob,crypto:globalThis.crypto,store,chain,tick:()=>new Promise(r=>setImmediate(r))});
vm.runInContext(core+helpers+dialogue,ctx);
vm.runInContext(`
 const REGISTRATION='PB-AGENT-REGISTRATION-1',SAFE_ID=/^[A-Za-z0-9][A-Za-z0-9._@:+-]{0,159}$/;
 const ed=pb_core['crypto/ed25519.mjs'],mldsa=pb_core['crypto/mldsa.mjs'],pq=window.pb_dialogue_pq;
 const utf8=s=>new TextEncoder().encode(s),sha_hex=b=>pb_core['crypto/sha256.mjs'].sha256hex(b),chash=o=>sha_hex(utf8(canonical_json(o)));
 async function identity_record(id){await tick();return store.has(id)?JSON.parse(store.get(id)):undefined;}
 const pb_local_identity={async keep_identity(r){await tick();if(!store.has(r.id))store.set(r.id,JSON.stringify(r));return JSON.parse(store.get(r.id));}};
 async function chain_append(...args){chain.push(args);}
 ${registration}
 globalThis.register=register_agent_public;globalThis.canonical=o=>canonical_json(JSON.parse(o));
 globalThis.pqKey=()=>mldsa.mldsa_keygen(crypto.getRandomValues(new Uint8Array(32)),'ML-DSA-65');
 globalThis.pqSign=(key,bytes)=>mldsa.mldsa_sign(key,new Uint8Array(bytes),new Uint8Array(32),'ML-DSA-65');
 globalThis.kemKey=()=>pb_core['crypto/mlkem.mjs'].mlkem_keygen(crypto.getRandomValues(new Uint8Array(64)),'ML-KEM-768');
`,ctx);
const hex=b=>Buffer.from(b).toString('hex'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const canonical=o=>Buffer.from(ctx.canonical(JSON.stringify(o)));
const key=ctx.pqKey(),kem=ctx.kemKey(),ed=crypto.generateKeyPairSync('ed25519');
const raw=ed.publicKey.export({format:'der',type:'spki'}).subarray(-32);
let serial=0;
function request({id='fixture-'+(++serial),pq=true,dialogue,change}={}){
 const body={schema:'ProofBundleAgentStatePacket/v1',agent_id:id,session_id:'fixture-session',public_key_raw_b64u:raw.toString('base64url')};
 if(dialogue!==undefined)body.dialogue=dialogue;
 if(pq)body.additional_signing_keys=[{algorithm:'ML-DSA-65',registry_algorithm:'sig.ml-dsa-65.v1',public_key_hex:hex(key.public_key),public_key_sha256:sha(key.public_key)}];
 const digest=crypto.createHash('sha3-384').update(canonical(body)).digest();
 const state_packet={body,digest_alg:'SHA3-384',signature_algorithm:'Ed25519',signature_b64u:crypto.sign(null,digest,ed.privateKey).toString('base64url')};
 if(pq)state_packet.additional_signatures=[{alg:'sig.ml-dsa-65.v1',lane:id,pub:hex(key.public_key),value:hex(ctx.pqSign(key.private_key,digest))}];
 const q={version:'PB-AGENT-REGISTRATION-1',identity:{id,session_id:body.session_id,algorithm:'Ed25519',public_key_raw_b64u:body.public_key_raw_b64u,fingerprint_sha256:sha(raw)},state_packet};
 change?.(q);return q;
}
const register=q=>ctx.register(JSON.stringify(q));
test('both documents carry the same PQ registration policy',()=>assert.equal(slice(fs.readFileSync(new URL('../../proofbundle.html',import.meta.url),'utf8'),"const PQ_ALG='ML-DSA-65'",'async function register_from_file(input){'),registration));
test('declared PQ proof is verified before storage',async()=>{
 for(const change of [q=>delete q.state_packet.additional_signatures,q=>q.state_packet.additional_signatures[0].value='00'.repeat(3309),q=>q.state_packet.additional_signatures[0].alg='DILITHIUM2']){
  const before=store.size;await assert.rejects(register(request({change})),/post-quantum binding rejected/);assert.equal(store.size,before);
 }
});
test('PQ-pinned identity rejects a classic-only retry',async()=>{
 const q=request(),first=await register(q);assert.equal(first.state,'stored; ledger receipt pending');
 assert.equal(first.stored,'new');assert.equal(first.ledger.state,'unavailable');
 await assert.rejects(register(request({id:q.identity.id,pq:false})),/carries no post-quantum proof/);
 const retry=await register(q);assert.equal(retry.state,'stored; ledger receipt pending');
 assert.equal(retry.stored,'existing');assert.equal(retry.key,first.key);
});
test('existing ML-KEM policy validation survives PQ signing integration',async()=>{
 await assert.rejects(register(request({dialogue:{transport:'PB-DIALOGUE-MLKEM-2',receive_public_hex:'00'}})),/invalid ML-KEM dialogue policy/);
 const q=request({dialogue:{transport:'PB-DIALOGUE-MLKEM-2',receive_public_hex:hex(kem.encaps_key)}});
 const result=await register(q);assert.equal(result.state,'stored; ledger receipt pending');
 assert.equal(result.stored,'new');assert.equal(result.ledger.state,'unavailable');
 await assert.rejects(register(request({id:q.identity.id})),/different dialogue policy/);
});
test('concurrent different signing policy cannot replace first stored pins',async()=>{
 const id='concurrent-'+(++serial),dual=request({id}),classic=request({id,pq:false});
 const out=await Promise.allSettled([register(dual),register(classic)]);
 assert.equal(out.filter(r=>r.status==='fulfilled').length,1);
 assert.match(out.find(r=>r.status==='rejected').reason.message,/stored at the same time/);
});
