import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {canonicalizeObject} from '../../src/canonical/canonical-json.mjs';
import {EventEmitter} from 'node:events';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {attachAnchorHelper} from '../../agent/rail/anchor-helper.mjs';

const until=async check=>{const start=Date.now();while(!check()){
 if(Date.now()-start>5000)throw Error('Helper test deadline');await delay(10);
}};
const nativePQ=Number(process.versions.node.split('.')[0])>=24;

test('two upgrades in the same second preserve separate working copies',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pb-anchor-upgrade-'));
 const helper=fileURLToPath(new URL('../../agent/rail/anchor-command.mjs',import.meta.url));
 const freeze=path.join(root,'fixed-clock.mjs'),ots=path.join(root,'fixture-ots');
 fs.writeFileSync(freeze,"const OriginalDate=Date;globalThis.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:['2026-12-12T09:28:00.000Z']));}};");
 fs.writeFileSync(ots,'#!'+process.execPath+'\nprocess.exit(0);\n',{mode:0o700});
 const digest='a'.repeat(64),uri=Buffer.from('https://fixture.invalid');
 const proof=Buffer.concat([Buffer.from('004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e892940108','hex'),
  Buffer.from(digest,'hex'),Buffer.from('0083dfe30d2ef90c8e','hex'),Buffer.from([uri.length+1,uri.length]),uri]);
 const proofs=path.join(root,'anchors/proofs');fs.mkdirSync(proofs,{recursive:true});
 const original=path.join(proofs,digest+'.ots');fs.writeFileSync(original,proof);
 for(let i=0;i<2;i++) {
  const run=spawnSync(process.execPath,['--import',freeze,helper,'upgrade',root],{
   env:{...process.env,PB_OTS:ots,TMPDIR:root,PB_VERIFIER_SHA256:'b'.repeat(64)},encoding:'utf8',timeout:15000});
  assert.equal(run.status,0,run.stderr);
 }
 const copies=fs.readdirSync(path.join(root,'anchors/helper/upgrade'));
 assert.equal(copies.length,2);assert.notEqual(copies[0],copies[1]);
 for(const copy of copies)assert.deepEqual(fs.readFileSync(path.join(root,'anchors/helper/upgrade',copy)),proof);
 assert.deepEqual(fs.readFileSync(original),proof);
});
function fixture(source) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pb-anchor-events-'));
 const helper=path.join(root,'helper.mjs');fs.writeFileSync(helper,source);
 const events=new EventEmitter(), observed=[];
 const config={helper,sha256:createHash('sha256').update(source).digest('hex'),timeout_ms:2000,kill_grace_ms:100,
  ots_command:process.execPath,tmpdir:root};
 return {root,helper,events,observed,config,transport:{root,events,capability:{verifier_sha256:'a'.repeat(64)}},
  options:{initial:false,onEvent:r=>observed.push(r)}};
}

test('new requests coalesce behind one actual helper process',async()=>{
 const f=fixture(`import fs from 'node:fs';import path from 'node:path';
 const [mode,root]=process.argv.slice(2);if(mode!=='once')process.exit(2);
 const file=path.join(root,'runs.jsonl');
 fs.appendFileSync(file,JSON.stringify({phase:'start',pid:process.pid,at:Date.now()})+'\\n');
 setTimeout(()=>fs.appendFileSync(file,JSON.stringify({phase:'end',pid:process.pid,at:Date.now()})+'\\n'),150);
 `);
 const runner=attachAnchorHelper(f.transport,f.config,f.options);
 try {
  f.events.emit('anchor-request-available');f.events.emit('anchor-request-available');
  await until(()=>fs.existsSync(path.join(f.root,'runs.jsonl')));
  for(let i=0;i<8;i++)f.events.emit('anchor-request-available');
  await runner.idle();
  const rows=fs.readFileSync(path.join(f.root,'runs.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(rows.map(r=>r.phase),['start','end','start','end']);
  assert.ok(rows[2].at>=rows[1].at);assert.equal(runner.stats().runs,2);
 }finally{runner.close();}
});

test('pin failure refuses execution without a retry timer',async()=>{
 const f=fixture('throw Error("must not run");');
 const runner=attachAnchorHelper(f.transport,{...f.config,sha256:'0'.repeat(64)},f.options);
 f.events.emit('anchor-request-available');await runner.idle();
 assert.equal(runner.stats().runs,0);assert.equal(f.observed[0].state,'refused');
 runner.close();assert.equal(f.events.listenerCount('anchor-request-available'),0);
});

test('deadline terminates the helper and its OTS-like child before settling',async()=>{
 const f=fixture(`import {spawn} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';
 const root=process.argv[3];process.on('SIGTERM',()=>{});
 const child=spawn(process.execPath,['-e','process.on("SIGTERM",()=>{});setInterval(()=>{},1000)'],{stdio:'inherit'});
 fs.writeFileSync(path.join(root,'child.pid'),String(child.pid));setInterval(()=>{},1000);
 `);
 const runner=attachAnchorHelper(f.transport,{...f.config,timeout_ms:400},f.options);
 f.events.emit('anchor-request-available');await until(()=>fs.existsSync(path.join(f.root,'child.pid')));
 const pid=Number(fs.readFileSync(path.join(f.root,'child.pid'),'utf8'));
 await runner.idle();
 assert.ok(f.observed.some(r=>r.state==='deadline'));
 assert.ok(f.observed.some(r=>r.state==='exited'&&r.timed_out));
 if(process.platform==='linux')await until(()=>{
  try{return /^State:\s+Z/m.test(fs.readFileSync(`/proc/${pid}/status`,'utf8'));}
  catch(e){if(e.code==='ENOENT')return true;throw e;}
 });
 runner.close();
});

test('host shutdown cancels a queued followup and disconnects the trigger',async()=>{
 const f=fixture('setInterval(()=>{},1000);');
 const runner=attachAnchorHelper(f.transport,f.config,f.options);
 f.events.emit('anchor-request-available');await until(()=>runner.stats().active);
 f.events.emit('anchor-request-available');runner.close();await runner.idle();
 assert.equal(runner.stats().runs,1);assert.equal(runner.stats().closed,true);
 f.events.emit('anchor-request-available');await delay(30);assert.equal(runner.stats().runs,1);
});

test('the exact verified bytes execute even if the helper pathname is changed after launch',async()=>{
 const f=fixture(`import fs from 'node:fs';import path from 'node:path';
 fs.writeFileSync(path.join(process.argv[3],'executed'),'checked bytes');`);
 const original=fs.readFileSync(f.helper);
 const runner=attachAnchorHelper(f.transport,f.config,{...f.options,onEvent:r=>{
  f.observed.push(r);
  if(r.state==='started'){
   fs.writeFileSync(path.join(f.root,'helper-original.mjs'),original);
   fs.writeFileSync(f.helper,'throw Error("replaced pathname must not execute");');
  }
 }});
 runner.request();await runner.idle();runner.close();
 assert.equal(fs.readFileSync(path.join(f.root,'executed'),'utf8'),'checked bytes');
 assert.equal(f.observed.find(r=>r.state==='exited').code,0);
});

test('the child environment excludes unrelated parent values',async()=>{
 const f=fixture(`import fs from 'node:fs';import path from 'node:path';
 fs.writeFileSync(path.join(process.argv[3],'environment.json'),JSON.stringify({
  leaked:Object.hasOwn(process.env,'PB_ANCHOR_TEST_PRIVATE'),ots:process.env.PB_OTS,
  temp:process.env.TMPDIR}));`);
 const prior=process.env.PB_ANCHOR_TEST_PRIVATE;process.env.PB_ANCHOR_TEST_PRIVATE='synthetic-test-only';
 const runner=attachAnchorHelper(f.transport,f.config,f.options);
 try{runner.request();await runner.idle();}
 finally{runner.close();if(prior===undefined)delete process.env.PB_ANCHOR_TEST_PRIVATE;else process.env.PB_ANCHOR_TEST_PRIVATE=prior;}
 const result=JSON.parse(fs.readFileSync(path.join(f.root,'environment.json')));
 assert.equal(result.leaked,false);assert.equal(result.ots,fs.realpathSync(process.execPath));
 assert.equal(result.temp,fs.realpathSync(f.root));
});

test('replacing the root pathname refuses a new run',async()=>{
 const f=fixture('throw Error("replacement root must not execute");');
 const runner=attachAnchorHelper(f.transport,f.config,f.options);
 const source=fs.readFileSync(f.helper),retained=f.root+'-retained';
 fs.renameSync(f.root,retained);fs.mkdirSync(f.root);fs.writeFileSync(f.helper,source);
 runner.request();await runner.idle();runner.close();
 assert.equal(runner.stats().runs,0);assert.match(f.observed[0].message,/storage identity changed/);
});

test('the retained helper protocol runs once and refuses a symlinked anchor directory',async()=>{
 const helper=fileURLToPath(new URL('../../agent/rail/anchor-command.mjs',import.meta.url));
 const source=fs.readFileSync(helper),sha256=createHash('sha256').update(source).digest('hex');
 const f=fixture('unused');
 const runner=attachAnchorHelper(f.transport,{...f.config,helper,sha256,timeout_ms:15000},f.options);
 runner.request();await runner.idle();runner.close();
 assert.equal(f.observed.find(r=>r.state==='exited').code,0);
 const log=fs.readFileSync(path.join(f.root,'anchors/helper/helper-log.jsonl'),'utf8');
 assert.ok(log.includes('once done'));assert.ok(log.includes('"handled":0'));
 const bad=fixture('unused'),outside=fs.mkdtempSync(path.join(os.tmpdir(),'pb-anchor-outside-'));
 fs.symlinkSync(outside,path.join(bad.root,'anchors'));
 const refused=attachAnchorHelper(bad.transport,{...bad.config,helper,sha256,timeout_ms:15000},bad.options);
 refused.request();await refused.idle();refused.close();
 assert.notEqual(bad.observed.find(r=>r.state==='exited').code,0);
 assert.deepEqual(fs.readdirSync(outside),[]);
});


test('failed initialization closes its root descriptor',()=>{
 const f=fixture('unused'),before=fs.readdirSync('/proc/self/fd').length;
 for(let i=0;i<3;i++)assert.throws(()=>attachAnchorHelper(f.transport,{...f.config,tmpdir:path.join(f.root,'absent')},f.options));
 assert.equal(fs.readdirSync('/proc/self/fd').length,before);
});

function signedRequestsFixture({otsExitCode=0}={}){
 const f=fixture('unused'),ed=generateKeyPairSync('ed25519'),ml=generateKeyPairSync('ml-dsa-65');
 const sha=b=>createHash('sha256').update(b).digest('hex');
 const edRaw=ed.publicKey.export({format:'der',type:'spki'}).subarray(-32);
 const mlRaw=ml.publicKey.export({format:'der',type:'spki'}).subarray(-1952);
 const b64=b=>b.toString('base64url');
 const signed=(body,domain)=>{const msg=Buffer.concat([Buffer.from(domain+'\0'),Buffer.from(canonicalizeObject(body))]);
  return {...body,signatures:{domain,ed25519:{public_key_raw_b64u:b64(edRaw),signature_b64u:b64(sign(null,msg,ed.privateKey))},
   mldsa65:{public_key_sha256:sha(mlRaw),signature_b64u:b64(sign(null,msg,ml.privateKey))}}};};
 const identity={version:'PB-VERIFIER-1',x25519_public_hex:'b'.repeat(64),ed25519_custody_public_key_raw_b64u:b64(edRaw),mldsa65_public_b64u:b64(mlRaw)};
 fs.writeFileSync(path.join(f.root,'verifier.json'),JSON.stringify(signed(identity,'PB-VERIFIER-1')));
 f.transport.capability.verifier_sha256=sha(canonicalizeObject(identity));
 fs.mkdirSync(path.join(f.root,'anchors/requests'),{recursive:true});
 const request=d=>fs.writeFileSync(path.join(f.root,'anchors/requests',d+'.json'),JSON.stringify(signed({
  version:'PB-ANCHOR-REQUEST-1',digest_alg:'SHA-256',digest_hex:d,covers:{kind:'fixture'},
  verifier_x25519_public_hex:identity.x25519_public_hex},'PB-ANCHOR-REQUEST-1')));
 const helper=fileURLToPath(new URL('../../agent/rail/anchor-command.mjs',import.meta.url));
 const ots=path.join(f.root,'fixture-ots');
 // Synthetic pending proof exercises process I/O only; no calendar or Bitcoin claim.
 fs.writeFileSync(ots,`#!${process.execPath}
 const fs=require('node:fs'),crypto=require('node:crypto'),b=fs.readFileSync(0);
 fs.appendFileSync(${JSON.stringify(path.join(f.root,'stdin-observations.jsonl'))},JSON.stringify({bytes:b.length,hex:b.toString('hex'),args:process.argv.slice(2)})+'\\n');
 const uri=Buffer.from('https://fixture.invalid');
 process.stdout.write(Buffer.concat([Buffer.from('004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e892940108','hex'),crypto.createHash('sha256').update(b).digest(),Buffer.from('0083dfe30d2ef90c8e','hex'),Buffer.from([uri.length+1,uri.length]),uri]));
 process.exitCode=${otsExitCode};
 `,{mode:0o700});
 // These exercise real dual signatures, disk receipts, and a child process.
 // Keep their budget separate from the explicit short-deadline tests above.
 f.config={...f.config,helper,sha256:sha(fs.readFileSync(helper)),ots_command:ots,timeout_ms:120000};
 return {...f,request};
}

test('malformed and wrong retained inputs do not prevent the next signed request; OTS reads exact stdin bytes',{skip:!nativePQ&&'Anchor command requires Node 24 native ML-DSA; tested separately on Node 24'},async()=>{
 const f=signedRequestsFixture(),bad='1'.repeat(64),good='2'.repeat(64);
 fs.writeFileSync(path.join(f.root,'anchors/requests','0'.repeat(64)+'.json'),'null');
 f.request(bad);f.request(good);
 fs.mkdirSync(path.join(f.root,'anchors/helper'),{recursive:true});
 fs.writeFileSync(path.join(f.root,'anchors/helper',bad+'.digest'),'wrong bytes');
 const runner=attachAnchorHelper(f.transport,f.config,f.options);runner.request();await runner.idle();runner.close();
 assert.equal(f.observed.find(r=>r.state==='exited').code,0);
 const rows=fs.readFileSync(path.join(f.root,'stdin-observations.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 assert.equal(rows.length,1);assert.equal(rows[0].bytes,32);assert.equal(rows[0].hex,good);
 assert.ok(!rows[0].args.some(x=>x.endsWith('.digest')));
 assert.ok(fs.existsSync(path.join(f.root,'anchors/proofs',good+'.ots')));
 assert.ok(fs.readdirSync(path.join(f.root,'anchors/refused')).some(x=>x.startsWith('0'.repeat(64))));
 assert.match(fs.readFileSync(path.join(f.root,'anchors/helper/helper-log.jsonl'),'utf8'),/Retained input differs/);
});

test('a different self-signed verifier cannot replace the configured transport identity',{skip:!nativePQ&&'Anchor command requires Node 24 native ML-DSA; tested separately on Node 24'},async()=>{
 const f=signedRequestsFixture();f.request('3'.repeat(64));f.transport.capability.verifier_sha256='f'.repeat(64);
 const runner=attachAnchorHelper(f.transport,f.config,f.options);runner.request();await runner.idle();runner.close();
 assert.equal(f.observed.find(r=>r.state==='exited').code,0);
 assert.ok(!fs.existsSync(path.join(f.root,'stdin-observations.jsonl')));
 assert.equal(fs.readdirSync(path.join(f.root,'anchors/refused')).length,1);
 assert.ok(!fs.existsSync(path.join(f.root,'anchors/helper/verifier-pin.json')));
});

test('a valid proof on a nonzero OTS exit is retained without a second submission',{skip:!nativePQ&&'Node 24 native ML-DSA required'},async()=>{
 const f=signedRequestsFixture({otsExitCode:7}),d='4'.repeat(64);f.request(d);
 const runner=attachAnchorHelper(f.transport,f.config,f.options);runner.request();await runner.idle();runner.close();
 assert.equal(f.observed.find(r=>r.state==='exited').code,0);
 assert.equal(fs.readFileSync(path.join(f.root,'stdin-observations.jsonl'),'utf8').trim().split('\n').length,1);
 assert.ok(fs.existsSync(path.join(f.root,'anchors/proofs',d+'.ots')));
});
