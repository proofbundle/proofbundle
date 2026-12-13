import {randomUUID} from 'node:crypto';
import {makeRegistryCatalogQuery} from './registry-catalog.mjs';

const base = '/api/conformance/';
const runPath = /^\/api\/conformance\/runs\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(\/cancel)?$/;
const validID = v => typeof v==='string' && v.length>0 && v.length<=96 && !/[\x00-\x1f\x7f]/.test(v);
const proofPath = /^\/api\/conformance\/proofs\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/(matrix\.tsv|provider-results\.ndjson|summary\.json|result\.json|result-custody\.json)$/;
const integer = n => Number.isSafeInteger(n) && n >= 0;
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const fault = (status, message) => Object.assign(Error(message), {status});

function json(res, status, content) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(content));
}

async function input(req, fields) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? ''))
    throw fault(415, 'JSON content type required');
  const text = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length>4096) throw fault(413, 'Conformance request exceeds the body limit');
    text.push(chunk);
  }
  let value;
  try { value=JSON.parse(Buffer.concat(text).toString('utf8')); }
  catch { throw fault(400, 'Invalid JSON'); }
  if (!exact(value,fields)) throw fault(400, 'Unexpected conformance request fields');
  return value;
}

function counts(value) {
  if (!value || !['cases','pass','fail','error'].every(key=>integer(value[key]))) throw Error('Unexpected runner counters');
  if (value.pass+value.fail+value.error!==value.cases) throw Error('Runner counters do not add up');
  return Object.fromEntries(['cases','pass','fail','error'].map(key=>[key,value[key]]));
}

export function makeConformanceHost({authenticate, operatorLane, originAllowed, runArchive, runRoundtrip, listAlgorithms, readProof, ensureCapacity=()=>{}, registryQuery=makeRegistryCatalogQuery()}) {
  if (typeof operatorLane!=='string' || !operatorLane || ![authenticate,originAllowed,runArchive,runRoundtrip,listAlgorithms].every(fn=>typeof fn==='function'))
    throw Error('Existing browser-carrier scope and fixed conformance runners required');
  const runs=new Map(), proofs=new Map();
  function publishProofs(id, attestation) {
    if (!attestation) return undefined;
    const members=attestation.members;
    if (!Array.isArray(members)) return attestation;
    const allowed=new Set(members.map(row=>row.file));
    proofs.set(id,allowed);
    if (proofs.size>128) proofs.delete(proofs.keys().next().value);
    return {...attestation,members:members.map(row=>({...row,
      proof_reference:base+'proofs/'+id+'/'+row.file}))};
  }
  let active=null, closed=false, algorithmQuery;
  const list=()=>algorithmQuery ??= Promise.resolve().then(listAlgorithms).then(values=>{
    if (!Array.isArray(values) || !values.length || values.length>2000 || values.some(v=>!validID(typeof v==='string'?v:v?.id)))
      throw Error('Invalid canonical algorithm list');
    return [...new Map(values.map(v=>[typeof v==='string'?v:v.id,typeof v==='string'?v:{
      id:v.id,family:typeof v.family==='string'?v.family.slice(0,64):null,
      registryStatus:typeof v.registryStatus==='string'?v.registryStatus.slice(0,64):null,
      exercise:typeof v.exercise==='string'?v.exercise.slice(0,160):null,
    }])).values()];
  }).catch(error=>{algorithmQuery=undefined;throw error;});
  const publicRun=({id,suite,state,startedAt,finishedAt,progress,result,error})=>({
    id,suite,state,started_at:startedAt,finished_at:finishedAt,progress,result,error
  });
  function start() {
    if (closed) throw fault(503,'Conformance service is stopping');
    if (active) throw fault(409,'A conformance operation is running');
    ensureCapacity();
    const id=randomUUID(), controller=new AbortController();
    const job={id,suite:'archive',state:'running',startedAt:new Date().toISOString(),
      finishedAt:null,progress:{completed:0,total:null},result:null,error:null,controller};
    runs.set(id,job); active=job;
    if (runs.size>32) runs.delete(runs.keys().next().value);
    Promise.resolve().then(()=>runArchive({
      id,signal:controller.signal,
      onProgress(value) {
        if (job.state!=='running' || !integer(value?.completed) || !integer(value.total) ||
            value.completed>value.total || value.completed<job.progress.completed) return;
        job.progress={completed:value.completed,total:value.total};
      },
    })).then(value=>{
      if (controller.signal.aborted) {job.state='cancelled';return;}
      const historical=counts(value.historical), replayed=counts(value.replayed);
      job.result={historical,replayed,elapsed_ms:integer(value.elapsedMs)?value.elapsedMs:null,attestation:publishProofs(id,value.attestation)};
      job.state=replayed.fail || replayed.error ? 'completed_with_findings' : 'passed';
    }).catch(()=>{
      job.state=controller.signal.aborted?'cancelled':'failed';
      if (job.state==='failed') job.error='The archive runner did not produce a verified result';
    }).finally(()=>{
      job.finishedAt=new Date().toISOString();
      if (active===job) active=null;
    });
    return job;
  }

  async function handle(req,res,url) {
    if (!url.pathname.startsWith(base)) return false;
    try {
      if (!originAllowed(req)) throw fault(403,'Origin rejected');
      const lane=await authenticate(req);
      if (!lane) throw fault(401,'Existing application authentication required');
      if (lane!==operatorLane) throw fault(403,'Conformance requires the configured browser carrier');
      if (closed) throw fault(503,'Conformance service is stopping');
      if (url.pathname===base+'registry') {
        if (req.method!=='GET') throw fault(405,'Registry browsing requires GET');
        json(res,200,await registryQuery(url.searchParams));
        return true;
      }
      if (url.search) throw fault(400,'Query parameters are not supported');
      const match=url.pathname.match(runPath), proof=url.pathname.match(proofPath);
      if (url.pathname===base+'runs') {
        if (req.method!=='POST') throw fault(405,'Archive runs require POST');
        const {suite}=await input(req,['suite']);
        if (suite!=='archive') throw fault(400,'Unsupported conformance suite');
        json(res,202,{run:publicRun(start())});
      } else if (match) {
        if (req.method!==(match[2]?'POST':'GET')) throw fault(405,'Method not available');
        const run=runs.get(match[1]);
        if (!run) throw fault(404,'Run not found');
        if (match[2]) {
          await input(req,[]);
          if (run.state==='running') {run.state='cancelling';run.controller.abort();}
        }
        json(res,200,{run:publicRun(run)});
      } else if (proof) {
        if (req.method!=='GET') throw fault(405,'Proof retrieval requires GET');
        if (typeof readProof!=='function'||!proofs.get(proof[1])?.has(proof[2])) throw fault(404,'Proof not found');
        json(res,200,{file:proof[2],...await readProof(proof[1],proof[2])});
      } else if (url.pathname===base+'algorithms') {
        if (req.method!=='GET') throw fault(405,'Algorithm listing requires GET');
        json(res,200,{algorithms:await list()});
      } else if (url.pathname===base+'roundtrips') {
        if (req.method!=='POST') throw fault(405,'Round trips require POST');
        const {algorithm}=await input(req,['algorithm']);
        if (!validID(algorithm)||!(await list()).some(v=>(typeof v==='string'?v:v.id)===algorithm))
          throw fault(400,'Unsupported algorithm');
        if (active) throw fault(409,'A conformance operation is running');
        ensureCapacity();
        const job={id:randomUUID(),controller:new AbortController()}; active=job;
        const cancel=()=>job.controller.abort();
        res.once('close',cancel);
        try {
          const result=await runRoundtrip({id:job.id,algorithm,signal:job.controller.signal});
          if (!result||!['PASS','FAIL','ERROR','UNAVAILABLE'].includes(result.status))
            throw Error('Unexpected round-trip status');
          const checks=(Array.isArray(result.checks)?result.checks:[]).slice(0,64).map((c,i)=>({
            check: (typeof c?.check==='string'?c.check:typeof c?.operation==='string'?c.operation:typeof c?.name==='string'?c.name:'Check '+(i+1)).slice(0,180),
            passed:typeof c?.passed==='boolean'?c.passed:typeof c?.ok==='boolean'?c.ok:null,
          }));
          if (!res.destroyed) json(res,200,{result:{algorithm,status:result.status,checks,
            elapsed_ms:integer(result.elapsedMs)?result.elapsedMs:null,attestation:publishProofs(job.id,result.attestation)}});
        } finally {res.off('close',cancel);if (active===job) active=null;}
      } else throw fault(404,'Conformance route not found');
    } catch (error) {
      if (!res.destroyed) json(res,error.status??500,{error:error.status?error.message:'Conformance operation failed'});
    }
    return true;
  }
  return Object.freeze({handle,close(){closed=true;active?.controller.abort();}});
}
