import fs from 'node:fs';
import assert from 'node:assert/strict';
// Run against a local server serving this checkout and an already running QA Chrome.
// Usage: node test/browser/custody-persistence.mjs SITE_URL CDP_PORT OUTPUT_DIRECTORY
// A fresh browser context contains synthetic actions only. Context and receipts are retained.
import path from 'node:path';
const [site, port, output] = process.argv.slice(2);
if (!site || !/^\d+$/.test(port || '') || !output) throw new Error('SITE_URL, CDP_PORT and OUTPUT_DIRECTORY are required');
const url = new URL(site);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw new Error('Use an isolated local QA server');
const base = path.resolve(output) + path.sep;
fs.mkdirSync(base, {recursive:true});
const expectedHtml = new URL('../../index.html', import.meta.url);

const version=await(await fetch('http://127.0.0.1:' + port + '/json/version')).json();
const ws=new WebSocket(version.webSocketDebuggerUrl);
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
let counter=0;const waiting=new Map();
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++counter;const timer=setTimeout(()=>{waiting.delete(id);reject(Error('Timeout '+method));},120000);waiting.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
ws.onmessage=e=>{const r=JSON.parse(e.data),p=waiting.get(r.id);if(p){waiting.delete(r.id);clearTimeout(p.timer);r.error?p.reject(Error(r.error.message)):p.resolve(r.result);}};
const served=Buffer.from(await(await fetch(site)).arrayBuffer());assert(served.equals(fs.readFileSync(expectedHtml)),'Server must serve exact staged bytes');
const results=[];
const note=(name,value)=>{results.push({name,...value});fs.appendFileSync(base+'checks.jsonl',JSON.stringify(results.at(-1))+'\n');console.log(name+' '+JSON.stringify(value));};
const context=await send('Target.createBrowserContext');
note('isolated QA context',{browserContextId:context.browserContextId,operator_browser:false});
async function tab(){const target=await send('Target.createTarget',{url:site,browserContextId:context.browserContextId});const {sessionId}=await send('Target.attachToTarget',{targetId:target.targetId,flatten:true});
const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true,timeout:110000},sessionId);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
for(let i=0;i<100;i++){if(await ev("typeof aletheia==='object'&&typeof pb_local_identity==='object'").catch(()=>false))break;await new Promise(r=>setTimeout(r,250));}
await ev('(async()=>{await pb_local_identity.use_signing_key();await aletheia_ready;await aletheia.flush();return true})()');return{ev,targetId:target.targetId,sessionId};}
const read=async t=>t.ev(`(async()=>{const x=await aletheia.read_snapshot();return {chain:x.state.chain,events:x.events.map(e=>({sequence:e.sequence,hash:e.record_sha256})),retained:x.retained.map(r=>({reason:r.reason,chain:r.state?.chain})),artifact_ids:x.artifacts.map(a=>a.id),chain_ok:(await verify_chain(x.state.chain)).ok,events_ok:(await aletheia.verify_events(x.events)).ok}})()`);
try{
 const A=await tab();
 const identityRaces=await A.ev(`(async()=>{const outcomes=[];for(let i=0;i<10;i++){for(const conflict of [false,true]){const id='custody-race:'+i+':'+conflict;const a={id,identity:{public_key_raw_b64u:'fixture-A-'+i},marker:'first'};const b=conflict?{id,identity:{public_key_raw_b64u:'fixture-B-'+i},marker:'second'}:{...a};const pair=await Promise.allSettled([pb_local_identity.keep_identity(a),pb_local_identity.keep_identity(b)]);outcomes.push({conflict,both_fulfilled:pair.every(x=>x.status==='fulfilled'),same_winner:pair.every(x=>x.status==='fulfilled')&&JSON.stringify(pair[0].value)===JSON.stringify(pair[1].value)});}}return outcomes})()`);
 assert(identityRaces.every(x=>x.both_fulfilled&&x.same_winner));note('concurrent identity inserts return the stored winner',{trials:identityRaces.length,all_passed:true});
 await A.ev("(async()=>{await chain_append('guard-fixture','first','Public fixture');await persist_state();await aletheia.flush()})()");
 const B=await tab();
 await A.ev("(async()=>{await chain_append('guard-fixture','second','Public fixture');await persist_state();await aletheia.flush()})()");
 const before=await read(A);assert.equal(before.chain.length,2);
 let refusal=await B.ev("persist_state().then(()=>({rejected:false}),e=>({rejected:true,error:e.message}))");assert(refusal.rejected);assert.deepEqual((await read(A)).chain,before.chain);note('stale workspace write preserves winner',refusal);
 refusal=await B.ev("library_tx('readwrite',s=>s.put({id:'stale-artifact',name:'fixture'})).then(()=>({rejected:false}),e=>({rejected:true,error:e.message}))");assert(refusal.rejected);assert(!(await read(A)).artifact_ids.includes('stale-artifact'));note('stale library transaction rolls back artifact',refusal);
 refusal=await B.ev("aletheia.retain('stale-custody-fixture',null,{fixture:true}).then(()=>({rejected:false}),e=>({rejected:true,error:e.message}))");assert(refusal.rejected);const after=await read(A);assert.deepEqual(after.chain,before.chain);assert.deepEqual(after.events,before.events);note('stale custody event rolls back head and history',refusal);
 await A.ev("(async()=>{window.confirm=()=>true;await clear_ledger();await aletheia.flush()})()");
 const reset=await read(A);assert.equal(reset.chain.length,0);assert(reset.retained.some(r=>r.reason==='ledger-reset'&&r.chain?.length===2));note('explicit reset retains original chain atomically',{chain_length:reset.chain.length,original_retained:true,events:reset.events.length});
 const C=await tab();const concurrent=await Promise.all([A.ev("aletheia.retain('concurrent-A',null,{fixture:true}).then(()=>({ok:true}),e=>({ok:false,error:e.message}))"),C.ev("aletheia.retain('concurrent-C',null,{fixture:true}).then(()=>({ok:true}),e=>({ok:false,error:e.message}))")]);
 const D=await tab(),current=await read(D);assert(concurrent.some(x=>x.ok));assert(current.events.every((e,i)=>e.sequence===i+1));note('concurrent event writers retain sequential history',{outcomes:concurrent,events:current.events.length});
 await D.ev("(async()=>{const db=await new Promise((r,j)=>{const q=indexedDB.open('aletheia-proofbundle-custody-v1');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});await new Promise((r,j)=>{const tx=db.transaction('meta','readwrite');tx.objectStore('meta').delete('event-head');tx.oncomplete=r;tx.onerror=()=>j(tx.error)});db.close();await aletheia.retain('legacy-head-recovery',null,{fixture:true})})()");
 const legacy=await read(D);assert.equal(legacy.events.length,current.events.length+1);note('legacy missing head recovered from actual last event',{events:legacy.events.length});

const restored=await D.ev(`(async()=>{
 await chain_append('archive-fixture','saved','First native action');await persist_state();await aletheia.flush();
 window.test_archive=await build_archive_bundle(pb_state,'SHA3-256',_current_key.alg,_current_key);
 const saved=JSON.stringify(test_archive.payload.state.chain);
 await chain_append('archive-fixture','later','Second native action');await persist_state();await aletheia.flush();
 const before=await aletheia.read_snapshot();await aletheia.restore_archive(test_archive);await aletheia.flush();
 const after=await aletheia.read_snapshot();await aletheia.verify_events(after.events);
 return{saved_chain_restored:JSON.stringify(after.state.chain)===saved,previous_retained:after.retained.some(r=>r.reason==='pre-restoration'&&JSON.stringify(r.state?.chain)===JSON.stringify(before.state.chain)),import_retained:after.retained.some(r=>r.reason==='imported-archive'),native_chain_ok:(await verify_chain(after.state.chain)).ok,event_count:after.events.length};})()`);
assert(Object.entries(restored).filter(([k])=>k!=='event_count').every(([,v])=>v));note('sealed archive restores shorter chain and retains prior state',restored);
const tamper=await D.ev(`(async()=>{const prior=JSON.stringify((await aletheia.read_snapshot()).state.chain);pb_state.chain[0].note='changed without new hash';let rejected=false;try{await persist_state()}catch{rejected=true}const db=await new Promise((r,j)=>{const q=indexedDB.open('aletheia-proofbundle-custody-v1');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});const actual=await new Promise((r,j)=>{const q=db.transaction('meta').objectStore('meta').get('workspace');q.onsuccess=()=>r(JSON.stringify(q.result.state.chain));q.onerror=()=>j(q.error)});db.close();return{rejected,preserved:actual===prior}})()`);assert(tamper.rejected&&tamper.preserved);note('same hash with changed historical entry is refused',tamper);

 const result={passed:true,scope:'Real browser IndexedDB transactions; isolated QA context; synthetic public actions; confirm injected only for explicit reset test',browserContextId:context.browserContextId,results};fs.writeFileSync(base+'result.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});
}catch(e){note('FAIL',{error:e.message});process.exitCode=1;}finally{ws.close();}
