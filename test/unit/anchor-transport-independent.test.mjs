import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';

const target=process.env.PB_ANCHOR_TRANSPORT_TARGET || fileURLToPath(new URL('../../agent/conversation-transport.mjs',import.meta.url));
if(!target||!path.isAbsolute(target))throw Error('Supply frozen transport absolute path');
const base=process.env.PB_ANCHOR_REVIEW_ROOT || tmpdir();
if(!base||!path.isAbsolute(base))throw Error('Supply retained private fixture directory');
const sourceHash=()=>createHash('sha256').update(fs.readFileSync(target)).digest('hex');
const before=sourceHash();
const {createRecordTransport}=await import(pathToFileURL(target));
const scope={actors:['private-review-fixture'],verifier:true,write_outbox:true,anchor_read:true,anchor_write:true};
const digest=n=>n.toString(16).padStart(64,'0');
function fixture(){
 const root=fs.mkdtempSync(path.join(base,'anchor-regression-'));
 return {root,transport:createRecordTransport({root,verifierSha256:'f'.repeat(64)})};
}
// Opaque inert storage bytes only. These fixtures never invoke the helper,
// claim a valid signature, submit a timestamp, or touch the live delivery view.
const request=d=>Buffer.from(JSON.stringify({version:'PB-ANCHOR-REQUEST-1',digest_alg:'SHA-256',digest_hex:d,covers:{kind:'private-storage-fixture'}}));

test('new append emits the host event once; identical replay and conflict do not',()=>{
 const {root,transport:t}=fixture();let count=0;
 t.events.on('anchor-request-available',()=>count++);
 const key={kind:'anchor_request',digest_hex:digest(1)},bytes=request(key.digest_hex);
 assert.equal(t.append(key,bytes,scope).status,201);
 assert.equal(count,1,'host scheduler must receive its existing named event');
 assert.equal(t.append(key,bytes,scope).status,200);
 assert.equal(count,1,'idempotent replay must not resubmit');
 assert.throws(()=>t.append(key,Buffer.from('different'),scope),e=>e.status===409);
 assert.equal(count,1);
 assert.deepEqual(fs.readFileSync(path.join(root,'anchors/requests',key.digest_hex+'.json')),bytes);
});

test('ordinary and upgraded proof names are listed and resolve to their exact bytes',()=>{
 const {root,transport:t}=fixture(),folder=path.join(root,'anchors/proofs');
 fs.mkdirSync(folder,{recursive:true});const d=digest(2);
 const ordinary=Buffer.from('ordinary inert proof fixture'),upgraded=Buffer.from('upgraded inert proof fixture');
 fs.writeFileSync(path.join(folder,d+'.ots'),ordinary,{flag:'wx'});
 fs.writeFileSync(path.join(folder,d+'.upgraded-20261212000000.ots'),upgraded,{flag:'wx'});
 const result=t.list({collection:'anchor-proofs',limit:128},scope);
 assert.equal(result.entries.length,2,'existing upgraded proof format must remain discoverable');
 assert.equal(result.next_cursor,null);
 const readbacks=result.entries.map(key=>t.read(key,scope).toString());
 assert.deepEqual(readbacks.sort(),[ordinary.toString(),upgraded.toString()].sort());
});

test('129 proofs paginate without missing or duplicate keys',()=>{
 const {root,transport:t}=fixture(),folder=path.join(root,'anchors/proofs');
 fs.mkdirSync(folder,{recursive:true});
 for(let n=1;n<=129;n++)fs.writeFileSync(path.join(folder,digest(n)+'.ots'),String(n),{flag:'wx'});
 const keys=[],cursors=new Set();let cursor;
 do{
  const page=t.list({collection:'anchor-proofs',limit:128,cursor},scope);
  assert.ok(page.entries.length<=128);keys.push(...page.entries);cursor=page.next_cursor;
  if(cursor!==null){assert.ok(!cursors.has(cursor));cursors.add(cursor);}
 }while(cursor!==null);
 assert.equal(keys.length,129);assert.equal(new Set(keys.map(k=>k.digest_hex)).size,129);
 assert.deepEqual(keys.map(k=>Number(t.read(k,scope))).sort((a,b)=>a-b),Array.from({length:129},(_,i)=>i+1));
});

test('non-verifier writes, traversal and proof symlinks remain rejected',()=>{
 const {root,transport:t}=fixture(),d=digest(3);
 assert.throws(()=>t.append({kind:'anchor_request',digest_hex:d},request(d),{...scope,verifier:false}),e=>e.status===403);
 assert.throws(()=>t.append({kind:'anchor_request',digest_hex:'../escape'},request(d),scope));
 const folder=path.join(root,'anchors/proofs');fs.mkdirSync(folder,{recursive:true});
 const outside=path.join(root,'outside-fixture');fs.writeFileSync(outside,'not a proof',{flag:'wx'});
 fs.symlinkSync(outside,path.join(folder,d+'.ots'));
 assert.throws(()=>t.read({kind:'anchor_proof',digest_hex:d,suffix:'.ots'},scope));
 assert.throws(()=>t.read({kind:'anchor_proof',digest_hex:d,suffix:'../escape'},scope));
});

test('frozen source stayed unchanged during independent checks',()=>{
 assert.equal(sourceHash(),before);console.log(JSON.stringify({source:target,sha256:before}));
});
