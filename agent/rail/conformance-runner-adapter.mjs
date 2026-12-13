import fs from 'node:fs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {runArchiveConformance} from '../../conformance/archive-execution.mjs';
import {runRoundtripInWorker} from '../../conformance/individual-roundtrip-worker.mjs';
import {listRoundtripAlgorithms} from '../../conformance/individual-roundtrip.mjs';
import {attestConformanceResult} from '../../conformance/conformance-custody.mjs';

function directory(location, privateOutput=false) {
  if (typeof location!=='string' || !path.isAbsolute(location)) throw Error('Absolute conformance directory required');
  const real=fs.realpathSync(location), status=fs.statSync(real);
  if (!status.isDirectory() || privateOutput && (status.uid!==process.getuid() || (status.mode&0o077)!==0))
    throw Error('Conformance directory owner or mode rejected');
  return real;
}
const combined=(signal,ms)=>AbortSignal.any([signal,AbortSignal.timeout(ms)]);
const reserve=4n*1024n**3n;

function assertCapacity(outputRoot) {
  const {bavail,bsize}=fs.statfsSync(outputRoot,{bigint:true});
  if (bavail*bsize<reserve)
    throw Object.assign(Error('Conformance output requires a 4 GiB free-space reserve'),{status:507});
}

export function conformanceWorkers(config) {
  const repo=directory(config.repo), archive=directory(config.archive),
    outputRoot=directory(config.outputRoot,true), workers=config.workers??2;
  const recoveredEcdhRepo=config.recoveredEcdhRepo?directory(config.recoveredEcdhRepo):undefined;
  const recoveredSubkeyRepo=config.recoveredSubkeyRepo?directory(config.recoveredSubkeyRepo):undefined;
  const vectors=config.roundtripVectors?directory(config.roundtripVectors):undefined;
  if (!Number.isInteger(workers) || workers<1 || workers>4) throw Error('Conformance worker count must be 1–4');
  const keyfileIndex=config.keyfileIndex??process.env.PROOFBUNDLE_KEYFILE_INDEX;
  if (typeof keyfileIndex!=='string' || !path.isAbsolute(keyfileIndex)) throw Error('An absolute keyfile-index path is required');
  async function custody(id, signal, result) {
    if (signal.aborted) return {status:'CANCELLED'};
    try {
      assertCapacity(outputRoot);
      const {status,manifestSha256,commitment,pendingCalendars,bitcoinAttestations,members}=await attestConformanceResult({
        output:path.join(outputRoot,id), result, signal:combined(signal,45000), min:2, timeout:15000,
      });
      return {status,manifest_sha256:manifestSha256,commitment,
        pending_calendars:pendingCalendars.length,bitcoin_attestations:bitcoinAttestations,
        members:members.map(({path,bytes,sha256})=>({file:path,bytes,sha256}))};
    } catch {
      return {status:signal.aborted?'CANCELLED':'UNAVAILABLE'};
    }
  }
  return Object.freeze({
    ensureCapacity:()=>assertCapacity(outputRoot),
    async runArchive({id,signal,onProgress}) {
      assertCapacity(outputRoot);
      const value=await runArchiveConformance({repo,archive,keyfileIndex,
        output:path.join(outputRoot,id),workers,signal:combined(signal,3600000),onProgress});
      return {...value,attestation:await custody(id,signal)};
    },
    async runRoundtrip({id,algorithm,signal}) {
      assertCapacity(outputRoot);
      const value=await runRoundtripInWorker({algorithm,repo,recoveredEcdhRepo,recoveredSubkeyRepo,vectors,signal:combined(signal,120000)});
      return {...value,attestation:await custody(id,signal,value)};
    },
    async readProof(id,member) {
      const directory=path.join(outputRoot,id);
      const [proof,manifest]=await Promise.all([
        readFile(path.join(directory,member+'.ots')),readFile(path.join(directory,'result-custody.json')),
      ]);
      if (proof.length>65536 || manifest.length>65536) throw Error('Proof response exceeds local limit');
      return {proof_base64:proof.toString('base64'),manifest_base64:manifest.toString('base64')};
    },
    listAlgorithms:()=>listRoundtripAlgorithms({repo}),
  });
}
