// Publication worker boundary v2: the HTTP loop must stay responsive, the queue must
// be bounded, and a caller-level withdrawal must never let the next job overlap a child
// that is still running. Fixtures only: real spawnSync children, no keys, no provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const withDeadline = (promise, ms, label) => Promise.race([promise,
  delay(ms).then(() => { throw Error(label + ' did not settle within ' + ms + 'ms'); })]);

const until = async (predicate, ms = 4000) => {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > ms) throw Error('condition not reached in ' + ms + 'ms');
    await delay(10);
  }
};
import {
  createPublicationQueue, createAsyncPublisher, publicationWorkerConfig, publicationDeadlines,
  PUBLICATION_WORKER_FILE, PUBLICATION_TIMEOUT_MS_DEFAULT, PUBLICATION_CHILD_TIMEOUT_MS_DEFAULT,
} from '../../agent/rail/conversation-runtime.mjs';

const root = mkdtempSync(join(tmpdir(), 'pb-publication-worker-'));

// The child records its own start/end, so overlap is measured on real processes.
function childScript() {
  const file = join(root, 'child.mjs');
  writeFileSync(file, `
import {appendFileSync} from 'node:fs';
const [log, id, ms] = process.argv.slice(2);
const mark = (event) => appendFileSync(log, JSON.stringify({id, event, at: Date.now()}) + '\\n');
process.on('SIGTERM', () => {});
mark('start');
setTimeout(() => { mark('end'); process.exit(0); }, Number(ms));
`);
  return file;
}
const child = childScript();

function marks(log) {
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
}

// A stub worker whose publication really blocks in spawnSync, like the capability does.
function blockingWorker() {
  const file = join(root, 'blocking-worker.mjs');
  writeFileSync(file, `
import {parentPort, workerData} from 'node:worker_threads';
import {spawnSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
const job = workerData ?? {};
if (job.spawn_log) appendFileSync(job.spawn_log, JSON.stringify({operation_id: job.operation_id, at: Date.now()}) + '\\n');
if (job.mode === undefined || job.mode === 'ok') { parentPort.postMessage({ok: true, receipt: {seq: 7, hash: 'a'.repeat(64), operation_id: job.operation_id}}); }
else if (job.mode === 'error') { parentPort.postMessage({ok: false, error: {name: 'Error', message: 'Canonical capability refused', diagnostic: {status: 1, error_code: null, timeout: false}}}); }
else if (job.mode === 'exit') { process.exit(3); }
else if (job.mode === 'child') { spawnSync(process.execPath, [job.child, job.child_log, job.operation_id, String(job.ms)], {timeout: job.child_timeout_ms}); parentPort.postMessage({ok: true, receipt: {seq: 1, hash: 'b'.repeat(64)}}); }
else { parentPort.postMessage({ok: false, error: {message: 'unknown stub mode'}}); }
`);
  return file;
}
const blocking = blockingWorker();
const short = { publication_timeout_ms: 5000, command_timeout_ms: 4000 };

test('a real blocked child cannot overlap the next job after the caller is withdrawn', async () => {
  const log = join(root, 'children-overlap.jsonl');
  const queue = createPublicationQueue({ workerFile: blocking, publication_timeout_ms: 1000, command_timeout_ms: 600 });
  const first = queue.enqueue({ mode: 'child', child, child_log: log, ms: 1500, operation_id: 'one' });
  const second = queue.enqueue({ mode: 'child', child, child_log: log, ms: 100, operation_id: 'two' });
  await assert.rejects(first, error => {
    assert.match(error.message, /unresolved/);
    assert.equal(error.diagnostic.timeout, true);
    assert.equal(error.diagnostic.worker_exited, false, 'the caller is withdrawn before the worker exits');
    return true;
  });
  const receipt = await withDeadline(second, 4000, 'queued job after a withdrawn publication');
  assert.equal(receipt.seq, 1);
  const events = marks(log);
  const endOne = events.find(m => m.id === 'one' && m.event === 'end').at;
  const startTwo = events.find(m => m.id === 'two' && m.event === 'start').at;
  assert.ok(startTwo >= endOne, `second child started ${startTwo - endOne}ms before the first ended`);
});

test('the slot stays held until the real worker exit, not until the caller is withdrawn', async () => {
  const log = join(root, 'children-single.jsonl');
  const queue = createPublicationQueue({ workerFile: blocking, publication_timeout_ms: 800, command_timeout_ms: 500 });
  const first = queue.enqueue({ mode: 'child', child, child_log: log, ms: 1200, operation_id: 'only' });
  await assert.rejects(first, /unresolved/);
  assert.equal(queue.stats().active, 1, 'active stays 1 while the worker has not exited');
  await delay(700);
  assert.equal(queue.stats().active, 0, 'the slot is released only after the real exit');
  assert.deepEqual(marks(log).map(m => m.event), ['start', 'end']);
});

test('pending capacity is bounded and excess is rejected before any payload is retained', async () => {
  const log = join(root, 'children-bound.jsonl');
  const queue = createPublicationQueue({ workerFile: blocking, maxPending: 2, publication_timeout_ms: 5000, command_timeout_ms: 4000 });
  const job = n => ({ mode: 'child', child, child_log: log, ms: 300, operation_id: n });
  const accepted = [queue.enqueue(job('held')), queue.enqueue(job('second')), queue.enqueue(job('third'))];
  const overflow = [queue.enqueue(job('overflow-4')), queue.enqueue(job('overflow-5'))];
  for (const rejected of overflow) {
    await assert.rejects(rejected, error => {
      assert.match(error.message, /queue is full/);
      assert.equal(error.diagnostic.rejected, true);
      assert.equal(error.diagnostic.max_pending, 2);
      return true;
    });
  }
  assert.equal(queue.stats().pending, 2, 'pending depth never exceeded the capacity');
  assert.equal(queue.stats().rejected, 2);
  await withDeadline(Promise.all(accepted), 8000, 'bounded pending jobs');
  await until(() => queue.stats().completed === 3);
});

test('a worker that cannot be constructed releases its slot', async () => {
  const queue = createPublicationQueue({ workerFile: join(root, 'missing-worker.mjs'), ...short });
  await assert.rejects(queue.enqueue({ operation_id: 'nofile' }), error => {
    assert.equal(error.worker_outcome, false);
    return true;
  });
  await until(() => queue.stats().completed === 1);
  assert.equal(queue.stats().active, 0);
});

test('a job that cannot be structured-cloned releases its slot', async () => {
  const queue = createPublicationQueue({ workerFile: blocking, ...short });
  await assert.rejects(queue.enqueue({ mode: 'ok', operation_id: 'clone', fn: () => 1 }), error => {
    assert.equal(error.worker_outcome, false);
    return true;
  });
  await until(() => queue.stats().completed === 1);
  assert.equal(queue.stats().active, 0);
  const receipt = await queue.enqueue({ mode: 'ok', operation_id: 'after-clone' });
  assert.equal(receipt.seq, 7, 'the queue still works after a clone failure');
});

test('the child budget is smaller than the total deadline and is what the worker receives', async () => {
  assert.throws(() => publicationDeadlines({ publication_timeout_ms: 60000, command_timeout_ms: 60000 }), /smaller than the total/);
  assert.deepEqual(publicationDeadlines({}), { total_ms: PUBLICATION_TIMEOUT_MS_DEFAULT, child_timeout_ms: PUBLICATION_CHILD_TIMEOUT_MS_DEFAULT });
  const spawnLog = join(root, 'boundary-jobs.jsonl');
  const queue = createPublicationQueue({ workerFile: blocking, publication_timeout_ms: 9000, command_timeout_ms: 2000 });
  await queue.enqueue({ mode: 'ok', operation_id: 'op-budget', child_timeout_ms: queue.child_timeout_ms, spawn_log: spawnLog });
  assert.equal(queue.child_timeout_ms, 2000);
  assert.equal(queue.total_ms, 9000);
  assert.equal(readFileSync(spawnLog, 'utf8').trim().split('\n').length, 1);
});

test('the event loop keeps ticking and other work proceeds while a publication blocks', async () => {
  const queue = createPublicationQueue({ workerFile: blocking, ...short });
  let ticks = 0;
  const ticker = setInterval(() => { ticks += 1; }, 20);
  const finished = [];
  const slow = queue.enqueue({ mode: 'child', child, child_log: join(root, 'children-loop.jsonl'), ms: 400, operation_id: 'slow' }).then(() => finished.push('slow'));
  const fast = queue.enqueue({ mode: 'ok', operation_id: 'fast' }).then(() => finished.push('fast'));
  await delay(120);
  const during = ticks;
  await Promise.all([slow, fast]);
  clearInterval(ticker);
  assert.ok(during >= 4, 'timer callbacks ran while a real child was blocked, saw ' + during);
  assert.deepEqual(finished, ['slow', 'fast']);
  assert.equal(queue.stats().peak, 1);
});

test('an independent HTTP request is served while a publication is still blocked', async () => {
  const queue = createPublicationQueue({ workerFile: blocking, ...short });
  const blocked = queue.enqueue({ mode: 'child', child, child_log: join(root, 'children-http.jsonl'), ms: 500, operation_id: 'http' });
  const server = http.createServer((req, res) => { res.writeHead(200); res.end('ready'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    await delay(80);
    const started = Date.now();
    const response = await fetch(origin + '/fast');
    const body = await response.text();
    const elapsed = Date.now() - started;
    assert.equal(body, 'ready');
    assert.ok(elapsed < 200, 'independent request took ' + elapsed + 'ms while a child was blocked');
  } finally {
    await blocked;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('a worker receipt resolves the publication', async () => {
  const queue = createPublicationQueue({ workerFile: blocking, ...short });
  const receipt = await queue.enqueue({ mode: 'ok', operation_id: 'op-ok' });
  assert.deepEqual(receipt, { seq: 7, hash: 'a'.repeat(64), operation_id: 'op-ok' });
});

// MiMo's live review found that caller settlement used to clear the only
// watchdog, leaving a reporting worker with a referenced handle alive forever.
for (const mode of ['success', 'error']) {
  test(`a worker that reports ${mode} and stays alive cannot wedge later jobs`, async () => {
    const file = join(root, `report-then-stay-${mode}.mjs`);
    writeFileSync(file, `
import {parentPort, workerData} from 'node:worker_threads';
if (workerData.mode === 'error') parentPort.postMessage({ok:false,error:{message:'reported failure'}});
else parentPort.postMessage({ok:true,receipt:{seq:9,hash:'c'.repeat(64)}});
if (workerData.stay) setInterval(() => {}, 1000);
`);
    const queue = createPublicationQueue({workerFile:file, publication_timeout_ms:500, command_timeout_ms:300});
    const first = queue.enqueue({mode,stay:true});
    if (mode === 'error') await assert.rejects(first, /reported failure/);
    else assert.equal((await first).seq, 9);
    assert.equal(queue.stats().active, 1, 'the reporting worker still owns the slot');
    const second = await withDeadline(queue.enqueue({mode:'success',stay:false}), 2500, 'job after a reporting worker');
    assert.equal(second.seq, 9);
    await until(() => queue.stats().completed === 2);
    assert.equal(queue.stats().active, 0);
    assert.equal(queue.stats().pending, 0);
    assert.equal(queue.stats().peak, 1);
  });
}

test('a worker error propagates its message and diagnostic unchanged', async () => {
  const queue = createPublicationQueue({ workerFile: blocking, ...short });
  await assert.rejects(queue.enqueue({ mode: 'error', operation_id: 'op-err' }), error => {
    assert.equal(error.message, 'Canonical capability refused');
    assert.deepEqual(error.diagnostic, { status: 1, error_code: null, timeout: false });
    assert.equal(error.worker_outcome, false);
    return true;
  });
});

test('a worker that exits without a message can never look successful', async () => {
  const queue = createPublicationQueue({ workerFile: blocking, ...short });
  await assert.rejects(queue.enqueue({ mode: 'exit', operation_id: 'op-exit' }), error => {
    assert.match(error.message, /exited without an outcome/);
    assert.equal(error.diagnostic.exit_code, 3);
    assert.equal(error.worker_outcome, false);
    return true;
  });
});

test('a hang is withdrawn as unresolved without an automatic retry', async () => {
  const spawnLog = join(root, 'spawns-hang.jsonl');
  const queue = createPublicationQueue({ workerFile: blocking, publication_timeout_ms: 1000, command_timeout_ms: 600 });
  await assert.rejects(queue.enqueue({ mode: 'child', child, child_log: join(root, 'children-hang.jsonl'), ms: 4000, operation_id: 'op-hang', spawn_log: spawnLog }), error => {
    assert.match(error.message, /unresolved/);
    assert.equal(error.diagnostic.operation_id, 'op-hang');
    return true;
  });
  const spawns = readFileSync(spawnLog, 'utf8').trim().split('\n').filter(Boolean);
  assert.equal(spawns.length, 1, 'exactly one worker spawn, no replay');
});

test('only paths and the payload cross the thread boundary', async () => {
  const spawnLog = join(root, 'jobshape.jsonl');
  const queue = createPublicationQueue({ workerFile: blocking, ...short });
  const trimmed = publicationWorkerConfig({
    own: { identity_id: 'fixture-lane' }, peers: [], agent_root: '/tmp/root', state_dir: '/tmp/state',
    bridge: '/tmp/bridge', signer: '/tmp/signer', tokenFile: '/tmp/private/token', token: 'A'.repeat(64),
    private_key_path: '/tmp/private/pq.priv.key',
  });
  assert.deepEqual(Object.keys(trimmed).sort(), ['agent_root', 'bridge', 'own', 'peers', 'signer', 'state_dir']);
  assert.ok(!/token/i.test(JSON.stringify(trimmed)));
  await queue.enqueue({ config: trimmed, mode: 'ok', operation_id: 'op-shape', spawn_log: spawnLog });
  const job = JSON.parse(readFileSync(spawnLog, 'utf8').trim());
  const serialized = JSON.stringify(job);
  assert.ok(!/[0-9a-f]{4800}/i.test(serialized), 'no ML-KEM private key hex');
  assert.ok(!/[0-9a-f]{3904}/i.test(serialized), 'no ML-DSA blob');
  assert.ok(!/"(token|token_file|tokenFile)"/.test(serialized), 'no carrier token');
});

test('the real worker reports a missing configuration instead of publishing', async () => {
  const queue = createPublicationQueue({ workerFile: PUBLICATION_WORKER_FILE, ...short });
  await assert.rejects(queue.enqueue({ recipient: 'x', payload_b64u: Buffer.from('{}').toString('base64url'), child_timeout_ms: 1000 }),
    /Publication worker config required/);
  await until(() => queue.stats().completed === 1);
  assert.equal(queue.stats().active, 0);
});

test('the deadlines, capacity and slot count are validated, not taken on trust', () => {
  assert.throws(() => createPublicationQueue({ workerFile: blocking, publication_timeout_ms: 999999 }), /outside the validated range/);
  assert.throws(() => createPublicationQueue({ workerFile: blocking, command_timeout_ms: 0 }), /outside the validated range/);
  assert.throws(() => createPublicationQueue({ workerFile: 'relative/worker.mjs' }), /Absolute publication worker file/);
  assert.throws(() => createPublicationQueue({ workerFile: blocking, maxPending: 0 }), /pending capacity outside the validated range/);
  assert.throws(() => createPublicationQueue({ workerFile: blocking, maxPending: 65 }), /pending capacity outside the validated range/);
  assert.throws(() => createPublicationQueue({ workerFile: blocking, maxWorkers: 4 }), /Single publication slot required/);
});

test('the request path never runs the synchronous capability', async () => {
  const queue = createPublicationQueue({ workerFile: blocking, ...short });
  let syncCalls = 0;
  const syncCapability = { publish() { syncCalls += 1; throw Error('sync publish ran on the request thread'); } };
  const publish = createAsyncPublisher({
    receiverLane: 'fixture-receiver',
    publishFor: lane => (lane === 'fixture-lane' ? syncCapability : null),
    configFor: () => ({ own: {}, peers: [], agent_root: '/tmp', state_dir: '/tmp', bridge: '/tmp', signer: '/tmp' }),
    queue,
  });
  const receipt = await publish({ sender: 'fixture-lane', recipient: 'fixture-receiver', payload: { op: 'append', n: 1 } });
  assert.equal(syncCalls, 0, 'the synchronous capability must not run in the request path');
  assert.equal(receipt.seq, 7);
  await assert.rejects(publish({ sender: 'stranger', recipient: 'fixture-receiver', payload: {} }), /Unadmitted canonical carrier/);
  await assert.rejects(publish({ sender: 'fixture-lane', recipient: 'elsewhere', payload: {} }), /Unadmitted canonical carrier/);
  await assert.rejects(publish({ sender: 'fixture-lane', recipient: 'fixture-receiver', payload: { big: 'x'.repeat(4 * 1024 * 1024 + 8) } }), /Rail payload size rejected/);
});
