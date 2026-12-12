// Deterministic synthetic identities; live canonical registration is a separate check.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomBytes,createPublicKey,verify as opensslVerify} from 'node:crypto';
import {keyPairFromSeed,sign} from '../../crypto/ed25519.mjs';
import {mldsaKeygen,mldsaSign} from '../../crypto/mldsa.mjs';
import {mlkemKeygen} from '../../crypto/mlkem.mjs';
import {sha256hex} from '../../crypto/sha256.mjs';
import {sha3_384} from '../../crypto/keccak.mjs';
import {canonicalizeObject} from '../../src/canonical/canonical-json.mjs';
import {seal,open,verifyEnvelope,signBusRecord} from '../../agent/rail/crypto.mjs';
import {sealCanonicalPayload,readCanonicalEnvelopeBinding,createCanonicalEnvelopeCapability} from '../../agent/rail/canonical-envelope.mjs';

const hex=b=>Buffer.from(b).toString('hex'),b64=b=>Buffer.from(b).toString('base64url');
function keys(n,id) {
  const ed=keyPairFromSeed(new Uint8Array(32).fill(n)),pq=mldsaKeygen(new Uint8Array(32).fill(n+1),'ML-DSA-65'),kem=mlkemKeygen(new Uint8Array(64).fill(n+2));
  return {id,session_id:id+'-session',ed25519:ed.publicKey,ed25519Seed:ed.secretKey,
    mldsa65:pq.publicKey,mldsa65Private:pq.privateKey,mlkem768:kem.encapsKey,mlkem768Private:kem.decapsKey};
}
const a=keys(17,'fixture-a'),b=keys(19,'fixture-b');
function signatures(actor,bytes) {
  return {identity_id:actor.id,session_id:actor.session_id,signatures:[
    {alg:'sig.ed25519.v1',lane:actor.id,pub:hex(actor.ed25519),value:hex(sign(bytes,actor.ed25519Seed))},
    {alg:'sig.ml-dsa-65.v1',lane:actor.id,pub:hex(actor.mldsa65),value:hex(mldsaSign(actor.mldsa65Private,bytes,randomBytes(32),'ML-DSA-65'))}]};
}
function fixture({wrongPrivate=false,bridgeFails=false}={}) {
  const root=fs.mkdtempSync(path.join(process.env.TMPDIR||os.tmpdir(),'pb-canonical-envelope-'));
  const selections={};
  for(const actor of [a,b]) {
    const dir=path.join(root,actor.id);fs.mkdirSync(dir,{mode:0o700});
    const state=path.join(dir,'state.json');fs.writeFileSync(state,JSON.stringify({fixture:true,id:actor.id}));
    const stateHash=sha256hex(fs.readFileSync(state));
    const body={schema:'ProofBundleAgentStatePacket/v1',agent_id:actor.id,session_id:actor.session_id,
      public_key_raw_b64u:b64(actor.ed25519),canonical_state_packet_sha256:stateHash,
      dialogue:{transport:'PB-DIALOGUE-MLKEM-2',receive_public_hex:hex(actor.mlkem768)},
      additional_signing_keys:[{algorithm:'ML-DSA-65',registry_algorithm:'sig.ml-dsa-65.v1',
        public_key_hex:hex(actor.mldsa65),public_key_sha256:sha256hex(actor.mldsa65)}]};
    const pre=sha3_384(canonicalizeObject(body)),signed=signatures(actor,pre);
    const doc={version:'PB-AGENT-REGISTRATION-1',identity:{id:actor.id,session_id:actor.session_id,algorithm:'Ed25519',
      public_key_raw_b64u:b64(actor.ed25519),fingerprint_sha256:sha256hex(actor.ed25519)},
      state_packet:{body,digest_alg:'SHA3-384',signature_algorithm:'Ed25519',signature_b64u:b64(Buffer.from(signed.signatures[0].value,'hex')),
        additional_signatures:[signed.signatures[1]]}};
    const file=path.join(dir,'binding.json');fs.writeFileSync(file,JSON.stringify(doc));
    fs.writeFileSync(path.join(dir,'pq.priv.key'),hex(wrongPrivate&&actor===b?a.mlkem768Private:actor.mlkem768Private),{mode:0o600});
    selections[actor.id]={identity_id:actor.id,session_id:actor.session_id,state_packet_path:state,state_packet_sha256:stateHash,
      binding:{path:file,sha256:sha256hex(fs.readFileSync(file))}};
  }
  const signer=path.join(root,'fixture-signer.mjs');
  fs.writeFileSync(signer,`#!/usr/bin/env node
import fs from 'node:fs';
import {keyPairFromSeed,sign} from ${JSON.stringify(new URL('../../crypto/ed25519.mjs',import.meta.url).href)};
import {mldsaKeygen,mldsaSign} from ${JSON.stringify(new URL('../../crypto/mldsa.mjs',import.meta.url).href)};
const selections=${JSON.stringify(selections)},hex=b=>Buffer.from(b).toString('hex');
const args=process.argv.slice(2),id=args[args.indexOf('--identity')+1],entry=selections[id],n=id==='fixture-a'?17:19;
const ed=keyPairFromSeed(new Uint8Array(32).fill(n)),pq=mldsaKeygen(new Uint8Array(32).fill(n+1),'ML-DSA-65');
if(args[0]==='public')console.log(JSON.stringify({identity_id:id,session_id:entry.session_id,public_key_raw_hex:hex(ed.publicKey),state_packet_sha256:entry.state_packet_sha256}));
else {const bytes=fs.readFileSync(0);console.log(JSON.stringify({identity_id:id,session_id:entry.session_id,signatures:[
{alg:'sig.ed25519.v1',lane:id,pub:hex(ed.publicKey),value:hex(sign(bytes,ed.secretKey))},
{alg:'sig.ml-dsa-65.v1',lane:id,pub:hex(pq.publicKey),value:hex(mldsaSign(pq.privateKey,bytes,new Uint8Array(32),'ML-DSA-65'))}]}));}
`,{mode:0o700});
  const bridge=path.join(root,'fixture-bridge.mjs'),count=path.join(root,'bridge-calls.jsonl');
  fs.writeFileSync(bridge,`#!/usr/bin/env node
import fs from 'node:fs';fs.appendFileSync(${JSON.stringify(count)},JSON.stringify(process.argv.slice(2))+'\\n');
${bridgeFails?'process.exitCode=75;':"console.log('seq 42  kind=sealed-envelope');console.log('hash        '+ 'a'.repeat(64));"}
`,{mode:0o700});
  const state=path.join(root,'operations');fs.mkdirSync(state,{mode:0o700});
  const config=actor=>({own:selections[actor.id],peers:[selections[actor===a?b.id:a.id]],agent_root:root,state_dir:state,signer,bridge});
  return {root,selections,config,count};
}

test('canonical signer envelopes interoperate with the existing rail and independent OpenSSL',()=>{
  const payload=Buffer.from('canonical transport fixture');let preimage;
  const e=sealCanonicalPayload(payload,a,b,bytes=>{preimage=bytes;return signatures(a,bytes);});
  assert.deepEqual(Buffer.from(open(e,a,b)),payload);assert.equal(verifyEnvelope(e,a,b),true);
  const key=createPublicKey({format:'der',type:'spki',key:Buffer.concat([Buffer.from('308207b2300b0609608648016503040312038207a100','hex'),Buffer.from(a.mldsa65)])});
  assert.equal(opensslVerify(null,preimage,key,Buffer.from(e.mldsa65,'hex')),true);
  for(const field of Object.keys(e))assert.equal(verifyEnvelope({...e,[field]:e[field]+'00'},a,b),false,field);
});

test('canonical signatures cannot change sender session, key or required algorithm',()=>{
  for(const mutation of [r=>({...r,session_id:'wrong'}),r=>({...r,identity_id:b.id}),
    r=>({...r,signatures:r.signatures.slice(0,1)}),r=>({...r,signatures:[r.signatures[0],r.signatures[0]]}),
    r=>({...r,signatures:r.signatures.map(s=>({...s,lane:b.id}))})])
    assert.throws(()=>sealCanonicalPayload(Buffer.from('x'),a,b,bytes=>mutation(signatures(a,bytes))));
});

test('public binding pins, actual Ed and PQ signatures and registered KEM are checked',()=>{
  const f=fixture(),selection=f.selections[a.id];
  assert.equal(readCanonicalEnvelopeBinding(selection).id,a.id);
  assert.throws(()=>readCanonicalEnvelopeBinding({...selection,state_packet_sha256:'0'.repeat(64)}),/mismatch/);
  assert.throws(()=>readCanonicalEnvelopeBinding({...selection,session_id:'other'}),/mismatch/);
  const changed=JSON.parse(fs.readFileSync(selection.binding.path));changed.state_packet.additional_signatures[0].value='0'.repeat(6618);
  const file=path.join(f.root,'changed-public-binding.json');fs.writeFileSync(file,JSON.stringify(changed));
  assert.throws(()=>readCanonicalEnvelopeBinding({...selection,binding:{path:file,sha256:sha256hex(fs.readFileSync(file))}}),/signature rejected/);
});

test('real subprocess signing and recipient key-use preserve old envelope compatibility',()=>{
  const f=fixture(),sender=createCanonicalEnvelopeCapability(f.config(a)),recipient=createCanonicalEnvelopeCapability(f.config(b));
  const payload=Buffer.from('actual fixture subprocess');
  const e=sender.seal(b.id,payload);assert.deepEqual(Buffer.from(recipient.open(e,a.id)),payload);
  assert.deepEqual(Buffer.from(recipient.open(seal(payload,a,b,randomBytes),a.id)),payload);
  sender.own.ed25519.fill(0);sender.peers[0].mlkem768.fill(0);
  assert.equal(verifyEnvelope(sender.seal(b.id,payload),a,b),true);
  assert.throws(()=>sender.seal('unknown',payload),/Unregistered/);
});

test('canonical sealed bus records bind sender session, recipient and exact payload',()=>{
  const f=fixture(),recipient=createCanonicalEnvelopeCapability(f.config(b));
  const payload=Buffer.from('record payload'),envelope=seal(payload,a,b,randomBytes),body=JSON.stringify(envelope);
  const selection=f.selections[a.id];
  const r=signBusRecord({src:a.id,to:[b.id],seq:5,prev_hash:'0'.repeat(64),kind:'sealed-envelope',body,body_sha256:sha256hex(Buffer.from(body)),
    canonical_binding:{identity_id:a.id,session_id:a.session_id,state_packet_sha256:selection.state_packet_sha256,public_binding_sha256:selection.binding.sha256}},a,randomBytes);
  assert.deepEqual(Buffer.from(recipient.openRecord(r).payload),payload);
  for(const change of [{src:b.id},{to:[a.id]},{body:body+' '},{canonical_binding:{...r.canonical_binding,session_id:'wrong'}}])
    assert.throws(()=>recipient.openRecord({...r,...change}));
});

test('wrong existing ML-KEM private material fails before plaintext is returned',()=>{
  const f=fixture({wrongPrivate:true}),recipient=createCanonicalEnvelopeCapability(f.config(b));
  assert.throws(()=>recipient.open(seal(Buffer.from('secret fixture'),a,b,randomBytes),a.id),/differs from admitted/);
});

test('publication retains its claim and ciphertext and never blindly repeats a bridge attempt',()=>{
  for(const bridgeFails of [false,true]) {
    const f=fixture({bridgeFails}),sender=createCanonicalEnvelopeCapability(f.config(a)),payload=Buffer.from('one operation');
    if(bridgeFails)assert.throws(()=>sender.publish(b.id,payload),/capability refused/);
    else assert.equal(sender.publish(b.id,payload).seq,42);
    assert.throws(()=>sender.publish(b.id,payload),/already claimed/);
    assert.equal(fs.readFileSync(f.count,'utf8').trim().split('\n').length,1);
    const operations=fs.readdirSync(f.config(a).state_dir);assert.equal(operations.length,1);
    assert.equal(fs.existsSync(path.join(f.config(a).state_dir,operations[0],'sealed.json')),true);
  }
});
