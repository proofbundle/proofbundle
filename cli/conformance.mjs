import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { runArchiveConformance } from '../conformance/archive-execution.mjs';
import { listRoundtripAlgorithms } from '../conformance/individual-roundtrip.mjs';
import { runRoundtripInWorker } from '../conformance/individual-roundtrip-worker.mjs';
import { attestConformanceResult } from '../conformance/conformance-custody.mjs';

const help = `ProofBundle conformance

  proofbundle conformance list
  proofbundle conformance run [--archive DIRECTORY] [--output DIRECTORY] [--workers N]
  proofbundle roundtrip ALGORITHM [--output DIRECTORY]
  proofbundle conformance attest --output DIRECTORY

Runs retain their results and submit an OpenTimestamps commitment automatically.
Use --offline to retain a result for later submission with conformance attest.
Archive location and protected-file index can be configured with
PROOFBUNDLE_CONFORMANCE_ARCHIVE and PROOFBUNDLE_KEYFILE_INDEX.
Ctrl-C cancels the active run and preserves completed output.`;

function options(args) {
  return parseArgs({ args, allowPositionals: true, options: {
    output: { type: 'string' }, archive: { type: 'string' }, repo: { type: 'string' },
    definition: { type: 'string' }, 'keyfile-index': { type: 'string' },
    workers: { type: 'string' }, offline: { type: 'boolean', default: false },
    calendar: { type: 'string', multiple: true }, help: { type: 'boolean' },
  } });
}

function destination(value) {
  if (value) return resolve(value);
  const base = process.env.PROOFBUNDLE_RESULTS_DIR || join(
    process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'proofbundle', 'runs');
  return join(base, new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8));
}

export async function main(args, { log = console.log, progress = value => console.error(JSON.stringify(value)) } = {}) {
  const [command, ...rest] = args;
  if (!command || ['help', '--help', '-h'].includes(command)) { log(help); return 0; }
  if (!['list', 'run', 'roundtrip', 'attest'].includes(command)) throw new Error(help);
  const { values, positionals } = options(rest);
  if (values.help) { log(help); return 0; }
  if (positionals.length !== (command === 'roundtrip' ? 1 : 0)) throw new Error(help);
  if (command === 'list') {
    log(JSON.stringify(listRoundtripAlgorithms({ repo: values.repo }), null, 2));
    return 0;
  }
  if (command === 'attest' && (!values.output || values.offline)) throw new Error('Supply --output for the retained run.');
  const output = destination(values.output);
  const controller = new AbortController();
  const cancel = () => controller.abort(new Error('Run cancelled'));
  process.once('SIGINT', cancel);
  process.once('SIGTERM', cancel);
  let result;
  try {
    if (command === 'attest') {
      try { result = JSON.parse(await readFile(join(output, 'result.json'), 'utf8')); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    } else {
      await mkdir(dirname(output), { recursive: true });
      progress({ event: 'run-started', kind: command, output });
      if (command === 'run') {
        result = await runArchiveConformance({ repo: values.repo, archive: values.archive,
          definition: values.definition, keyfileIndex: values['keyfile-index'], output,
          ...(values.workers ? { workers: Number(values.workers) } : {}),
          signal: controller.signal, onProgress: progress });
      } else {
        await mkdir(output);
        result = await runRoundtripInWorker({ algorithm: positionals[0], repo: values.repo,
          signal: controller.signal });
        await writeFile(join(output, 'result.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      }
      progress({ event: 'run-completed', kind: command, output });
    }
    let timestamp = { status: 'retained', output };
    if (!values.offline) {
      progress({ event: 'timestamp-submitting', output });
      try {
        timestamp = await attestConformanceResult({ output,
          ...(result?.schema === 'proofbundle-individual-roundtrip/v1' ? { result } : {}),
          signal: controller.signal, calendars: values.calendar });
      } catch (error) {
        if (controller.signal.aborted) throw error;
        log(JSON.stringify({ result, output, timestamp: { status: 'submission_error', error: error.message } }, null, 2));
        return 3;
      }
    }
    log(JSON.stringify({ result, output, timestamp }, null, 2));
    if (command === 'attest') return 0;
    return result?.passed === false || ['FAIL', 'ERROR', 'UNAVAILABLE'].includes(result?.status) ? 1 : 0;
  } catch (error) {
    if (!controller.signal.aborted) throw error;
    log(JSON.stringify({ status: 'cancelled', output }, null, 2));
    return 130;
  } finally {
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
  }
}
