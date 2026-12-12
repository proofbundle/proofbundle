import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createPublicKey,verify as oracleVerify,createCipheriv} from 'node:crypto';
import {seal,open,verifyEnvelope,authenticatedRecord,verifyRecord} from '../../agent/rail/crypto.mjs';
import {mlkemKeygen} from '../../crypto/mlkem.mjs';
import {mldsaKeygen} from '../../crypto/mldsa.mjs';
import {keyPairFromSeed} from '../../crypto/ed25519.mjs';
import {chacha20poly1305Seal} from '../../crypto/chacha20-poly1305.mjs';
const random=n=>new Uint8Array(randomBytes(n));
const pq=mldsaKeygen(random(32),'ML-DSA-65'),ed=keyPairFromSeed(random(32)),kem=mlkemKeygen(random(64));
const sender={id:'fixture-sender',ed25519:ed.publicKey,ed25519Seed:ed.secretKey,mldsa65:pq.publicKey,mldsa65Private:pq.privateKey};
const recipient={id:'fixture-recipient',mlkem768:kem.encapsKey,mlkem768Private:kem.decapsKey};
const payload=new TextEncoder().encode('sender-owned message');
const envelope=seal(payload,sender,recipient,random);
test('recipient opens sender dual-signed envelope',()=>assert.deepEqual(open(envelope,sender,recipient),payload));
test('every envelope field is bound; unknown fields rejected',()=>{
 for(const k of Object.keys(envelope)){const e={...envelope,[k]:envelope[k]+'00'};assert.equal(verifyEnvelope(e,sender,recipient),false,k);}
 assert.equal(verifyEnvelope({...envelope,extra:'ignored?'},sender,recipient),false);
});
test('registered sender and recipient bindings reject impersonation',()=>{
 assert.equal(verifyEnvelope(envelope,{...sender,id:'other'},recipient),false);
 assert.equal(verifyEnvelope(envelope,sender,{...recipient,mlkem768:mlkemKeygen(random(64)).encapsKey}),false);
 assert.throws(()=>seal(payload,{...sender,mldsa65Private:undefined},recipient,random));
 assert.throws(()=>seal(payload,sender,{...recipient,mlkem768:undefined},random));
});
test('bus sender assertion, recipient, chain tip and envelope cannot be substituted',()=>{
 const tip={seq:0,hash:'0'.repeat(64)},r=authenticatedRecord(envelope,sender,recipient,{seq:1,prev_hash:tip.hash});
 assert.equal(verifyRecord(r,sender,recipient,tip),true);
 for(const change of [{from:'glm'},{to:['other']},{seq:2},{prev_hash:'1'.repeat(64)},{envelope:{...envelope,frm:'glm'}}])assert.equal(verifyRecord({...r,...change},sender,recipient,tip),false);
 assert.equal(verifyRecord(r,sender,recipient,{seq:1,hash:r.hash}),false);
});
test('OpenSSL independently verifies ML-DSA-65 signature',()=>{
 const fields=['profile','frm','to','id','ts','senderKeyId','recipientKeyId','kem','nonce','ct','tag'];
 const msg=Buffer.from(JSON.stringify(fields.map(k=>[k,envelope[k]])));
 const key=createPublicKey({format:'der',type:'spki',key:Buffer.concat([Buffer.from('308207b2300b0609608648016503040312038207a100','hex'),Buffer.from(sender.mldsa65)])});
 assert.equal(oracleVerify(null,msg,key,Buffer.from(envelope.mldsa65,'hex')),true);
});
test('AEAD bytes match independent ChaCha20-Poly1305 implementation',()=>{
 const key=random(32),nonce=random(12),aad=random(21),p=random(83);
 const ours=chacha20poly1305Seal(key,nonce,p,aad),oracle=createCipheriv('chacha20-poly1305',key,nonce,{authTagLength:16});oracle.setAAD(aad,{plaintextLength:p.length});
 assert.deepEqual(Buffer.from(ours.ciphertext),Buffer.concat([oracle.update(p),oracle.final()]));assert.deepEqual(Buffer.from(ours.tag),oracle.getAuthTag());
});

test('dual signatures extend existing bus format and bind sequence and recovery boundary',async()=>{
 const {signBusRecord,verifyBusRecord,busSigningBytes}=await import('../../agent/rail/crypto.mjs');
 const {spawnSync}=await import('node:child_process');
 const r=signBusRecord({src:sender.id,to:[recipient.id],seq:11571,prev_hash:'a'.repeat(64),ts:'2026-12-11T12:49:16.513Z',alg:{chain:'chain.prevhash-json.v1',hash:'hash.sha256.v1'},body:'Unicode: \u{1f600} é',foreign_lines:[{offset:123,bytes:293,sha256:'b'.repeat(64)}]},sender,random);
 const reference=spawnSync('python3',['-c',"import sys,json; r=json.load(sys.stdin);sys.stdout.buffer.write(json.dumps({k:v for k,v in r.items() if k not in ('sig','hash')},sort_keys=True,separators=(',',':'),ensure_ascii=False).encode())"],{input:JSON.stringify(r)});
 assert.equal(reference.status,0);assert.deepEqual(Buffer.from(busSigningBytes(r)),reference.stdout);assert.equal(verifyBusRecord(r,sender),true);
 for(const change of [{seq:11572},{prev_hash:'c'.repeat(64)},{foreign_lines:[]},{sig:r.sig.slice(0,1)},{src:'glm'}])assert.equal(verifyBusRecord({...r,...change},sender),false);
});

test('rail record hash survives record and envelope key-order changes',()=>{
 const r=authenticatedRecord(envelope,sender,recipient,{seq:1,prev_hash:'0'.repeat(64)});
 const reversed=Object.fromEntries(Object.entries(r).reverse());reversed.envelope=Object.fromEntries(Object.entries(r.envelope).reverse());
 assert.equal(verifyRecord(reversed,sender,recipient,{seq:0,hash:'0'.repeat(64)}),true);
 assert.equal(authenticatedRecord(reversed.envelope,sender,recipient,{seq:1,prev_hash:'0'.repeat(64)}).hash,r.hash);
});
