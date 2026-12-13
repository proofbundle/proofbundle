import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import test from 'node:test';
import {makeConformanceHost} from '../../agent/rail/conformance-host.mjs';
import {makeRegistryCatalogQuery} from '../../agent/rail/registry-catalog.mjs';

async function fixture(t,runArchive,readProof,ensureCapacity,registryQuery) {
  const handler=makeConformanceHost({
    authenticate:req=>req.headers['x-fixture-identity'], operatorLane:'browser',
    originAllowed:req=>req.headers.origin===undefined,
    runArchive, readProof, ensureCapacity, registryQuery, listAlgorithms:()=>['SHA-256'],
    runRoundtrip:async()=>({status:'PASS',elapsedMs:1,checks:[{operation:'Digest',passed:true}],privatePath:'excluded'}),
  });
  const server=http.createServer((req,res)=>handler.handle(req,res,new URL(req.url,'http://localhost')));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{handler.close();server.closeAllConnections();server.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  return async (path,{identity='browser',method='GET',body,origin:requestOrigin}={})=>{
    const headers={};
    if (identity) headers['x-fixture-identity']=identity;
    if (body!==undefined) headers['Content-Type']='application/json';
    if (requestOrigin) headers.origin=requestOrigin;
    const response=await fetch(origin+'/api/conformance/'+path,{method,headers,
      body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,body:await response.json()};
  };
}
test('browser carrier only, exact methods and fixed request schema',async t=>{
  const call=await fixture(t,()=>{throw Error('unexpected execution');});
  assert.equal((await call('algorithms',{identity:null})).status,401);
  assert.equal((await call('algorithms',{identity:'provider'})).status,403);
  assert.equal((await call('algorithms',{origin:'https://elsewhere.example'})).status,403);
  assert.equal((await call('runs',{method:'GET'})).status,405);
  assert.equal((await call('runs',{method:'POST',body:{suite:'archive',path:'/tmp'}})).status,400);
  assert.deepEqual((await call('algorithms')).body,{algorithms:['SHA-256']});
  assert.equal((await call('roundtrips',{method:'POST',body:{algorithm:'unlisted'}})).status,400);
  assert.deepEqual((await call('roundtrips',{method:'POST',body:{algorithm:'SHA-256'}})).body,
    {result:{algorithm:'SHA-256',status:'PASS',checks:[{check:'Digest',passed:true}],elapsed_ms:1}});
});

test('registry browse requires the browser carrier and validates queries before loading data',async t=>{
  let reads=0;
  const registryQuery=makeRegistryCatalogQuery({load:()=>{
    reads++;
    return {source:{id:'archive'},entries:[{id:'test-sha256',name:'SHA-256',kind:'hash'}],
      namespaceBindings:[],relationships:[],references:[]};
  }});
  const call=await fixture(t,()=>{throw Error('unexpected execution');},undefined,undefined,registryQuery);
  assert.equal((await call('registry',{identity:null})).status,401);
  assert.equal((await call('registry',{identity:'provider'})).status,403);
  assert.equal((await call('registry',{origin:'https://elsewhere.example'})).status,403);
  assert.equal((await call('registry',{method:'POST'})).status,405);
  assert.equal((await call('registry?mode=search&limit=101')).status,400);
  assert.equal((await call('registry?mode=search&limit=1&limit=2')).status,400);
  assert.equal((await call('registry?mode=summary&archive=arbitrary')).status,400);
  assert.equal(reads,0);
  const page=await call('registry?mode=search&q=SHA-256&kind=hash');
  assert.equal(page.body.records[0].id,'test-sha256');
  assert.equal((await call('registry?mode=record&id=missing')).status,404);
  assert.equal((await call('algorithms?q=SHA-256')).status,400);
  assert.equal(reads,1);
});
test('one archive run survives its start request and accepts scoped cancellation',async t=>{
  const call=await fixture(t,({signal,onProgress})=>new Promise((resolve,reject)=>{
    onProgress({completed:3,total:5});
    signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true});
  }));
  const start=await call('runs',{method:'POST',body:{suite:'archive'}});
  assert.equal(start.status,202);
  const url='runs/'+start.body.run.id;
  assert.deepEqual((await call(url)).body.run.progress,{completed:3,total:5});
  assert.equal((await call('runs',{method:'POST',body:{suite:'archive'}})).status,409);
  assert.equal((await call(url+'/cancel',{method:'POST',body:{},identity:'provider'})).status,403);
  assert.equal((await call(url+'/cancel',{method:'POST',body:{}})).status,200);
  assert.equal((await call(url)).body.run.state,'cancelled');
});
test('archives with findings complete with explicit counts and exclude runner paths',async t=>{
  const call=await fixture(t,async()=>({elapsedMs:5,output:'/ignored-path',historical:{cases:2,pass:1,fail:1,error:0},
    replayed:{cases:2,pass:1,fail:0,error:1}}));
  const response=await call('runs',{method:'POST',body:{suite:'archive'}});
  const final=await call('runs/'+response.body.run.id);
  assert.equal(final.body.run.state,'completed_with_findings');
  assert.deepEqual(final.body.run.result,{elapsed_ms:5,historical:{cases:2,pass:1,fail:1,error:0},replayed:{cases:2,pass:1,fail:0,error:1}});
});
test('attestation exposes only its declared proof through the authenticated route',async t=>{
  const call=await fixture(t,async()=>({
    historical:{cases:1,pass:1,fail:0,error:0},replayed:{cases:1,pass:1,fail:0,error:0},
    attestation:{status:'PENDING',manifest_sha256:'a'.repeat(64),commitment:'b'.repeat(64),
      pending_calendars:2,bitcoin_attestations:[],members:[{file:'summary.json',bytes:12,sha256:'c'.repeat(64)}]},
  }),async(id,file)=>{
    assert.match(id,/^[a-f0-9-]{36}$/);
    assert.equal(file,'summary.json');
    return {proof_base64:'fixture-proof',manifest_base64:'fixture-manifest'};
  });
  const start=await call('runs',{method:'POST',body:{suite:'archive'}});
  const run=(await call('runs/'+start.body.run.id)).body.run;
  assert.equal(run.result.attestation.pending_calendars,2);
  const path=run.result.attestation.members[0].proof_reference.replace('/api/conformance/','');
  assert.equal((await call(path,{identity:'provider'})).status,403);
  assert.equal((await call(path.replace('summary.json','result.json'))).status,404);
  assert.deepEqual((await call(path)).body,{file:'summary.json',proof_base64:'fixture-proof',manifest_base64:'fixture-manifest'});
});

test('output reserve rejects a run before dispatch',async t=>{
  let calls=0;
  const call=await fixture(t,()=>{calls++;},undefined,()=>{
    throw Object.assign(Error('Conformance output requires a 4 GiB free-space reserve'),{status:507});
  });
  assert.equal((await call('runs',{method:'POST',body:{suite:'archive'}})).status,507);
  assert.equal((await call('roundtrips',{method:'POST',body:{algorithm:'SHA-256'}})).status,507);
  assert.equal(calls,0);
});
