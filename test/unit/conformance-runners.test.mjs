import assert from 'node:assert/strict';
import test from 'node:test';
import { runArchiveConformance } from '../../conformance/archive-execution.mjs';
import { listRoundtripAlgorithms, runAlgorithmRoundtrip } from '../../conformance/individual-roundtrip.mjs';
import { runRoundtripInWorker } from '../../conformance/individual-roundtrip-worker.mjs';
import { attestConformanceResult } from '../../conformance/conformance-custody.mjs';

test('round-trip list exposes each canonical registry ID exactly once', () => {
  const ids = listRoundtripAlgorithms().map(row => row.id);
  assert.equal(ids.length, new Set(ids).size);
  for (const id of ['SHA-256','Ed25519','ML-KEM-768','AES-256-GCM','X25519+ML-KEM-768']) {
    assert.ok(ids.includes(id), id);
  }
});

test('individual positive and rejection checks use the selected provider', async () => {
  for (const id of ['SHA-256','SHA-1','Ed25519','ML-KEM-768','AES-256-GCM','KMAC128','KMAC256']) {
    const row = await runAlgorithmRoundtrip({ algorithm: id });
    assert.equal(row.algorithm, id);
    assert.equal(row.status, 'PASS', JSON.stringify(row));
    assert.ok(row.checks.length > 0);
    assert.ok(row.checks.every(check => check.passed));
  }
});

test('worker completes one algorithm and accepts cancellation', async () => {
  assert.equal((await runRoundtripInWorker({algorithm:'AES-256-GCM'})).status,'PASS');
  const controller = new AbortController();
  const processing = runRoundtripInWorker({algorithm:'SHA-256', signal:controller.signal});
  controller.abort();
  await assert.rejects(processing, {name:'AbortError'});
});

test('archive configuration and cancellation are validated before file access', async () => {
  await assert.rejects(runArchiveConformance({archive:'', keyfileIndex:'index'}), /Configure archive/);
  await assert.rejects(runArchiveConformance({archive:'archive',keyfileIndex:'',output:'receipt'}), /keyfileIndex/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(runArchiveConformance({
    archive:'archive',keyfileIndex:'index',output:'receipt',signal:controller.signal,
  }), {name:'AbortError'});
});

test('custody cancellation avoids starting an OpenTimestamps submission', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(attestConformanceResult({
    output:'unused-receipt',signal:controller.signal,
    fetchImpl:() => assert.fail('unexpected network request'),
  }), {name:'AbortError'});
});
