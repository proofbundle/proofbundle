// Local transport fixtures; these do not validate live model-provider behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { createRecordTransport, createTransportHandler } from '../../agent/conversation-transport.mjs';

function setup() {
  const root=mkdtempSync(join(tmpdir(),'pb-record-transport-'));
  const transport=createRecordTransport({root,verifierSha256:'1'.repeat(64)});
  const verifier={actors:['alice'],verifier:true},alice={actors:['alice'],write_outbox:true};
  return {root,transport,verifier,alice};
}

test('typed records preserve exact bytes and refuse conflicting overwrites',()=>{
  const {transport,verifier,alice}=setup(),key={kind:'delivery',recipient:'alice',seq:2};
  const bytes=Buffer.from('{"text":"exact\\r\\n"}\n');
  assert.equal(transport.append(key,bytes,verifier).status,201);
  assert.deepEqual(transport.read(key,alice),bytes);
  assert.equal(transport.append(key,bytes,verifier).status,200);
  assert.throws(()=>transport.append(key,Buffer.from('different'),verifier),e=>e.status===409);
  assert.deepEqual(transport.read(key,alice),bytes);
  assert.throws(()=>transport.read(key,{actors:['bob']}),e=>e.status===403);
  assert.throws(()=>transport.append({kind:'verdict',seq:2},bytes,alice),e=>e.status===403);
});

test('repeated conflicting appends leave no staging files or availability events',()=>{
  const {root,transport,verifier}=setup(),key={kind:'verdict',seq:3};
  const original=Buffer.from('{"original":true}\n');
  transport.append(key,original,verifier);
  let available=0;transport.events.on('available',()=>available++);
  for(let i=0;i<5;i++) {
    assert.throws(()=>transport.append(key,Buffer.from('conflict-'+i),verifier),e=>e.status===409);
    assert.deepEqual(readdirSync(join(root,'verdicts')),['3.json']);
    assert.deepEqual(transport.read(key,verifier),original);
  }
  assert.equal(transport.append(key,original,verifier).status,200);
  assert.deepEqual(readdirSync(join(root,'verdicts')),['3.json']);
  assert.equal(available,0);
});

test('directory traversal and symlink escapes cannot publish outside storage',()=>{
  const {root,transport,verifier}=setup();
  assert.throws(()=>transport.append({kind:'outbox',name:'../escape.json'},Buffer.from('{}'),verifier));
  const outside=mkdtempSync(join(tmpdir(),'pb-outside-'));
  symlinkSync(outside,join(root,'inbox'),'dir');
  assert.throws(()=>transport.append({kind:'delivery',recipient:'alice',seq:1},Buffer.from('{}'),verifier),e=>e.status===403);
  assert.throws(()=>readFileSync(join(outside,'alice','1.json')),e=>e.code==='ENOENT');
});

test('listing is ordered and bounded, with opaque continuation cursors',()=>{
  const {transport,verifier,alice}=setup();
  for(const seq of [10,1,3])transport.append({kind:'verdict',seq},Buffer.from('{}'),verifier);
  const first=transport.list({collection:'verdicts',limit:2},alice);
  assert.deepEqual(first.entries.map(x=>x.seq),[1,3]);assert.equal(first.next_cursor,'2');
  const second=transport.list({collection:'verdicts',cursor:first.next_cursor,limit:2},alice);
  assert.deepEqual(second.entries.map(x=>x.seq),[10]);assert.equal(second.next_cursor,null);
  assert.throws(()=>transport.list({collection:'outbox'},alice),e=>e.status===403);
});

test('HTTP boundary authorizes requests and transports exact base64url records',async()=>{
  const {transport,verifier}=setup();
  const handle=createTransportHandler({transport,authorize:req=>req.headers.authorization==='Bearer fixture'?verifier:null});
  const server=http.createServer(async(req,res)=>{if(!await handle(req,res)){res.writeHead(404);res.end();}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port+'/api/conversations/transport';
  try {
    assert.equal((await fetch(url)).status,403);
    const headers={Authorization:'Bearer fixture','Content-Type':'application/json'};
    const capability=await(await fetch(url,{headers})).json();
    assert.equal(capability.schema,'PB-CONVERSATION-TRANSPORT-1');assert.equal(capability.verifier_sha256,'1'.repeat(64));
    const key={kind:'outbox',name:'fixture.json'},bytes_b64u=Buffer.from('{"message":"exact"}\n').toString('base64url');
    const put=await fetch(url,{method:'POST',headers,body:JSON.stringify({op:'append',key,bytes_b64u})});
    assert.equal(put.status,201);await put.arrayBuffer();
    const get=await fetch(url,{method:'POST',headers,body:JSON.stringify({op:'read',key})});
    assert.deepEqual(await get.json(),{bytes_b64u});
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});

test('a new authorized inbox lists as empty without weakening recipient scope',()=>{
  const {transport,alice}=setup();
  assert.deepEqual(transport.list({collection:'deliveries',recipient:'alice'},alice),{entries:[],next_cursor:null});
  assert.throws(()=>transport.list({collection:'deliveries',recipient:'bob'},alice),e=>e.status===403);
  assert.throws(()=>transport.list({collection:'deliveries',recipient:'../escape'},alice));
});
