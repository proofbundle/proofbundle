import test from 'node:test';
import assert from 'node:assert/strict';
import {keyPairFromSeed,sign} from '../../crypto/ed25519.mjs';
import {sha256hex} from '../../crypto/sha256.mjs';
import {busCanonical,busSigningBytes} from '../../agent/rail/crypto.mjs';
import {inspectRegisteredRecord,verifyRegisteredRecord} from '../../agent/rail/record-verifier.mjs';

const seed=new Uint8Array(32).fill(7);
const publicHex=Buffer.from(keyPairFromSeed(seed).publicKey).toString('hex');
const registry={fixture:{ed25519:publicHex}};
function record(){
 const r={src:'fixture',seq:1,body:'public fixture',body_sha256:sha256hex(new TextEncoder().encode('public fixture')),alg:{sig:'sig.ed25519.v1'}};
 r.sig=[{lane:r.src,alg:'sig.ed25519.v1',pub:publicHex,value:Buffer.from(sign(busSigningBytes(r),seed)).toString('hex')}];
 r.hash=sha256hex(new TextEncoder().encode(busCanonical(r)));
 return r;
}
test('a pinned valid signature is admitted',()=>{
 assert.equal(verifyRegisteredRecord(record(),registry),true);
 assert.deepEqual(inspectRegisteredRecord(record(),registry),{ok:true,code:'accepted',reason:null});
});
test('missing sender policy holds the record without claiming a bad signature',()=>{
 const result=inspectRegisteredRecord(record(),{});
 assert.equal(result.ok,false);assert.equal(result.code,'sender-policy-missing');
});
test('missing sender signature has its own reason',()=>{
 const r=record();r.sig=[];
 assert.equal(inspectRegisteredRecord(r,registry).code,'sender-signature-missing');
});
test('a newly declared PQ key needs a registry entry before admission',()=>{
 const r=record();r.alg.sig_pq='sig.ml-dsa-65.v1';
 assert.equal(inspectRegisteredRecord(r,registry).code,'pq-policy-missing');
 assert.equal(verifyRegisteredRecord(r,registry),false);
});
test('record and signed-routing mutations are rejected',()=>{
 for(const change of [{body:'altered'},{seq:2},{subject:'added'},{to:['other']},{reply_to:5}]){
  const r={...record(),...change};
  assert.equal(inspectRegisteredRecord(r,registry).code,'signature-or-record-rejected');
 }
});
test('PQ policy never permits classical fallback after activation',()=>{
 const policy={fixture:{...registry.fixture,mldsa65:'ab'.repeat(1952),dual_from_seq:1}};
 assert.equal(inspectRegisteredRecord(record(),policy).ok,false);
});
