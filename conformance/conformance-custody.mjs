import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { attestations, parseOts, serializeOts, stampDigests, walk } from '../cli/ots.mjs';

const ARCHIVE_OUTPUTS = ['matrix.tsv','provider-results.ndjson','summary.json'];
const MANIFEST = 'result-custody.json';
const TREE_MANIFEST = 'result-ots-tree.json';

async function fileDigest(path) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(path)) h.update(chunk);
  return h.digest();
}

async function writeOrConfirm(path, data) {
  try {
    await writeFile(path, data, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (!Buffer.from(data).equals(await readFile(path))) {
      throw new Error('Existing custody artifact has different bytes: ' + path);
    }
  }
}

function describeProof(serialized, knownDigest, commitment) {
  const proof = parseOts(serialized);
  if (proof.hashOp !== 'sha256' || !Buffer.from(proof.digest).equals(knownDigest)) {
    throw new Error('OpenTimestamps member digest mismatch');
  }
  if (![...walk(proof.timestamp)].some(({node}) => Buffer.from(node.msg).equals(commitment))) {
    throw new Error('OpenTimestamps member proof does not include the result commitment');
  }
  const attests = attestations(proof.timestamp);
  return {
    pendingCalendars: attests.filter(item => item.kind === 'pending').map(item => item.uri),
    bitcoinAttestations: attests.filter(item => item.kind === 'bitcoin').map(item => item.height),
  };
}

async function readJsonIfPresent(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

/** Seal a finalized archive replay, or an individual algorithm result, using the CLI's OTS custody implementation. */
export async function attestConformanceResult({
  output, result, signal, calendars, min = 1, timeout = 10000, fetchImpl = globalThis.fetch,
} = {}) {
  if (!output) throw new TypeError('A result directory is required');
  signal?.throwIfAborted();
  const directory = resolve(output);
  const files = result ? ['result.json'] : ARCHIVE_OUTPUTS;
  if (result) {
    if (result.schema !== 'proofbundle-individual-roundtrip/v1') {
      throw new TypeError('Expected an individual algorithm result');
    }
    try { await mkdir(directory); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    await writeOrConfirm(resolve(directory, files[0]), JSON.stringify(result, null, 2) + '\n');
  }
  const summary = result ?? JSON.parse(await readFile(resolve(directory, 'summary.json'), 'utf8'));
  if (!result && summary.schema !== 'proofbundle-implementation-matrix-replay/v1') {
    throw new TypeError('Expected a finalized archive replay');
  }
  const assets = await Promise.all(files.map(async name => {
    const path = resolve(directory, name);
    return { path: name, bytes: (await stat(path)).size, sha256: (await fileDigest(path)).toString('hex') };
  }));
  const manifest = resolve(directory, MANIFEST);
  const manifestBytes = Buffer.from(JSON.stringify({
    schema: 'proofbundle-conformance-custody/v1',
    resultSchema: summary.schema,
    ...(result ? { algorithm: result.algorithm } : { inputs: summary.vectorSources, executor: summary.executor }),
    files: assets,
  }, null, 2) + '\n');
  await writeOrConfirm(manifest, manifestBytes);
  const digest = createHash('sha256').update(manifestBytes).digest();
  const targets = [...assets, { path: MANIFEST, bytes: manifestBytes.length, sha256: digest.toString('hex') }];
  const treePath = resolve(directory, TREE_MANIFEST);
  let tree = await readJsonIfPresent(treePath);
  if (!tree) {
    signal?.throwIfAborted();
    const stamped = await stampDigests(targets.map(item => Buffer.from(item.sha256, 'hex')), {
      calendars, min, timeout,
      fetchImpl: (url, init) => fetchImpl(url, {
        ...init,
        signal: signal ? AbortSignal.any([signal, init.signal].filter(Boolean)) : init.signal,
      }),
    });
    signal?.throwIfAborted();
    const commitment=Buffer.from(stamped.commitment);
    const members=targets.map((target,index) => {
      const serialized=serializeOts(stamped.proofs[index]);
      const description=describeProof(serialized, Buffer.from(target.sha256,'hex'), commitment);
      return { ...target, proofBase64: Buffer.from(serialized).toString('base64'), ...description };
    });
    tree={schema:'proofbundle-conformance-ots-tree/v1', commitment:commitment.toString('hex'),members};
    try { await writeFile(treePath, JSON.stringify(tree,null,2)+'\n', {flag:'wx'}); }
    catch (error) {
      if (error.code!=='EEXIST') throw error;
      tree=await readJsonIfPresent(treePath);
    }
  }
  if (tree.schema!=='proofbundle-conformance-ots-tree/v1' || tree.members.length !== targets.length) {
    throw new Error('Unexpected result OTS member set');
  }
  const commitment=Buffer.from(tree.commitment,'hex');
  if (commitment.length!==32) throw new Error('Invalid result OTS commitment');
  let manifestProof;
  for (const [index,target] of targets.entries()) {
    const member=tree.members[index];
    if (member.path!==target.path || member.sha256!==target.sha256 || member.bytes!==target.bytes) {
      throw new Error('Requested result members differ from the original timestamp tree');
    }
    const serialized=Buffer.from(member.proofBase64,'base64');
    const description=describeProof(serialized,Buffer.from(target.sha256,'hex'),commitment);
    await writeOrConfirm(resolve(directory,target.path+'.ots'),serialized);
    if(target.path===MANIFEST) manifestProof=description;
  }
  return { manifest,manifestSha256:digest.toString('hex'),proof:manifest+'.ots',tree:treePath,
    commitment:commitment.toString('hex'), members:targets.map(target=>({...target,proof:target.path+'.ots'})),
    ...manifestProof,status:manifestProof.bitcoinAttestations.length?'BITCOIN_ATTESTATION_PRESENT':'PENDING' };
}
