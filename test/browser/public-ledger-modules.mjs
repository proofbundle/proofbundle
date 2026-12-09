// Test the public modules in Chromium's plain ESM environment without a Node shim.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { keyPairFromSeed } from '../../crypto/ed25519.mjs';
import { bytesToHex as hex } from '../../src/encoding/hex.mjs';
import { sha256 } from '../../crypto/sha256.mjs';
import { stampDigests, serializeOts } from '../../cli/ots.mjs';
import { createSnapshot, createInclusionProof, encodeCheckpoint,
  operatorTrust, signRecord } from '../../src/ledger/public-ledger.mjs';
import { importCheckpointProof } from '../../src/ledger/checkpoint-ots.mjs';

const { chromium } = await import(process.env.PB_PLAYWRIGHT_MODULE || 'playwright-core');
const repo = fileURLToPath(new URL('../..', import.meta.url));
const witness = JSON.parse(await readFile(join(repo, 'formal/si-second/source-record/witness.json'), 'utf8'));
const ledgerId = 'browser-module-fixture';
const ed25519Seed = new Uint8Array(32).fill(1);
const mldsa65Seed = new Uint8Array(32).fill(2);
const actorSeed = new Uint8Array(32).fill(3);
const trust = operatorTrust(ledgerId, ed25519Seed, mldsa65Seed);
const records = [signRecord({ version: 'PB-PUBLIC-RECORD-1', ledger_id: ledgerId,
  visibility: 'public', kind: 'identity', issuer: 'browser-fixture',
  ed25519_public_hex: hex(keyPairFromSeed(actorSeed).publicKey) }, actorSeed)];
const snapshot = createSnapshot({ ledgerId, records, witness, ed25519Seed, mldsa65Seed });
const inclusion = createInclusionProof(snapshot, trust, 0);
const uri = Buffer.from('https://fixture.calendar.opentimestamps.org');
const response = Uint8Array.from(Buffer.concat([Buffer.of(0), Buffer.from('83dfe30d2ef90c8e', 'hex'),
  Buffer.of(uri.length + 1, uri.length), uri]));
const { proofs } = await stampDigests([sha256(encodeCheckpoint(snapshot.checkpoint))], {
  calendars: [uri.toString()], fetchImpl: async () => ({ ok: true, arrayBuffer: async () => response.buffer }),
});
const pending = importCheckpointProof(snapshot.checkpoint, serializeOts(proofs[0]), trust);

const browser = await chromium.launch({ headless: true, executablePath: process.env.PB_CHROME || '/usr/bin/google-chrome',
  args: ['--disable-dev-shm-usage', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] });
try {
  const origin = 'https://public-ledger-fixture.invalid';
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  await page.route('**/*', route => {
    const uri = new URL(route.request().url());
    if (uri.origin !== origin) return route.abort();
    if (uri.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<title>Ledger module fixture</title>' });
    if (/^\/(src|cli|crypto)\/[a-zA-Z0-9_./-]+\.mjs$/.test(uri.pathname) && !uri.pathname.includes('..')) {
      return route.fulfill({ contentType: 'text/javascript', path: join(repo, uri.pathname) });
    }
    return route.abort();
  });
  await page.goto(origin);
  const result = await page.evaluate(async ({ snapshot, trust, inclusion, pending }) => {
    const ledger = await import('/src/ledger/public-ledger.mjs');
    const ots = await import('/src/ledger/checkpoint-ots.mjs');
    return { no_node_process: typeof process === 'undefined',
      witness_nat: ledger.verifySnapshot(snapshot, trust).si_second_nat,
      inclusion_index: ledger.verifyInclusionProof(inclusion, trust).seq,
      timestamp: (await ots.verifyCheckpointProof(pending, trust)).status };
  }, { snapshot, trust, inclusion, pending });
  assert.deepEqual(result, { no_node_process: true, witness_nat: 9192631770,
    inclusion_index: 0, timestamp: 'calendar-pending' });
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
