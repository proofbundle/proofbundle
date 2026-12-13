import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO = resolve(HERE, '..');
const ARCHIVE_TABLES = ['results_digest.clean.tsv', 'results_sig.tsv', 'results_test.tsv'];
const PINNED_INPUTS = new Map([
  ['vectors.jsonl.gz', '84aad149a7776b5a04588460be5220d8f896714d2f74bf5df06cfd7e30384a66'],
  ['results_digest.clean.tsv', 'c184c4f9e9aa2fd2539d68ea3145de369b991b0943196b92bfe3e8c94467075a'],
  ['results_sig.tsv', '7e694896383b2a877e03834271e23aa4f964968a5354cc467f8a6c5b290a2da5'],
  ['results_test.tsv', 'a29773f08a9462fe0ccfc8edb335e6802cf2df25eeff1cbc09323c92fe23341d'],
]);
const PINNED_DEFINITION_SHA256 = '256de0b9fa36d8e0e56ffc52a836a56caa4bc265dba89dd78642e5b5e83d177f';

async function sha256(path) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest('hex');
}

export async function runArchiveConformance({
  repo = DEFAULT_REPO, archive = process.env.PROOFBUNDLE_CONFORMANCE_ARCHIVE, output,
  definition = resolve(repo, 'conformance/pb-1.0.0/definition_2026-11-02_17822-cases.json'),
  keyfileIndex = process.env.PROOFBUNDLE_KEYFILE_INDEX, workers = Math.min(4, availableParallelism()),
  signal, onProgress, onlyProvider,
} = {}) {
  if (!archive) throw new TypeError('Configure archive or PROOFBUNDLE_CONFORMANCE_ARCHIVE');
  if (!keyfileIndex) throw new TypeError('Configure keyfileIndex or PROOFBUNDLE_KEYFILE_INDEX');
  if (!output) throw new TypeError('A new output directory is required');
  if (!Number.isInteger(workers) || workers < 1 || workers > 16) {
    throw new RangeError('workers must be an integer from 1 to 16');
  }
  signal?.throwIfAborted();
  const required = ['impl_manifest.json', 'harness_digest.mjs', 'harness_sig.mjs', 'vectors.jsonl.gz', ...ARCHIVE_TABLES];
  await Promise.all([access(definition), access(keyfileIndex), ...required.map(name => access(resolve(archive, name)))]);
  await Promise.all([...PINNED_INPUTS].map(async ([name, expected]) => {
    if (await sha256(resolve(archive, name)) !== expected) throw new Error('Archive input digest mismatch: ' + name);
  }));
  if (await sha256(definition) !== PINNED_DEFINITION_SHA256) throw new Error('Verifier definition digest mismatch');

  const executionArgs = [
    '-n', '12', 'ionice', '-c2', '-n7', 'python3', '-B', resolve(HERE, 'archive-provider-replay.py'),
    '--archive', resolve(archive), '--corrected', resolve(HERE, 'archive-signature-adapter.mjs'),
    '--definition', resolve(definition), '--node', process.execPath, '--keyfile-index', resolve(keyfileIndex),
    '--output', resolve(output), '--workers', String(workers),
  ];
  for (const id of onlyProvider ?? []) executionArgs.push('--only-provider', id);
  const started = performance.now();
  const proc = spawn('nice', executionArgs, { signal, stdio: ['ignore', 'pipe', 'pipe'] });
  let errors = '';
  proc.stderr.setEncoding('utf8').on('data', chunk => { errors = (errors + chunk).slice(-4000); });
  const exited = new Promise((resolveExit, reject) => {
    proc.once('error', reject);
    proc.once('close', (code, stopSignal) => resolveExit({ code, stopSignal }));
  });
  // Abort can reject before readline stops receiving. Keep the rejection handled.
  exited.catch(() => {});
  const lines = createInterface({ input: proc.stdout });
  try {
    for await (const line of lines) {
      const event = JSON.parse(line);
      if (event.type !== 'complete') onProgress?.(event);
    }
    const { code, stopSignal } = await exited;
    if (code !== 0) throw new Error(`Archive replay exited (${code ?? stopSignal}) ${errors.trim()}`);
  } catch (error) {
    proc.kill();
    throw error;
  }
  const summary = JSON.parse(await readFile(resolve(output, 'summary.json'), 'utf8'));
  return { ...summary, output: resolve(output), elapsedMs: Math.round(performance.now() - started) };
}
