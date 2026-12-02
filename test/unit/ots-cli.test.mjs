// Built-in OpenTimestamps client (cli/ots.mjs). No network: the calendar is a stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto'; // independent reference for the test only
import { parseOts, serializeOts, stampDigests, upgrade, verify, attestations, describe, sha1, ripemd160, hex, unhex, MAGIC, OtsError } from '../../cli/ots.mjs';

const ref = (alg, b) => new Uint8Array(createHash(alg).update(b).digest());
const cat = (...a) => Uint8Array.from(a.flatMap((x) => [...x]));
const PENDING = unhex('83dfe30d2ef90c8e'), BITCOIN = unhex('0588960d73d71901');
const URI = 'https://stub.calendar.opentimestamps.org';
const uriBytes = new TextEncoder().encode(URI);

// Stub calendar: /digest answers "prepend P, sha256, pending"; /timestamp answers "append A, sha256, sha256, bitcoin 7".
const P = unhex('aa'.repeat(8)), A = unhex('bb'.repeat(32));
function stub({ confirmed = true } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push([init.method, url]);
    const reply = (bytes) => ({ ok: true, status: 200, arrayBuffer: async () => bytes.buffer });
    if (init.method === 'POST') return reply(cat([0xf1, P.length], P, [0x08, 0x00], PENDING, [uriBytes.length + 1, uriBytes.length], uriBytes));
    if (!confirmed) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    return reply(cat([0xf0, A.length], A, [0x08, 0x08, 0x00], BITCOIN, [1, 7]));
  };
  return { fetchImpl, calls };
}
const commitmentOf = (tip) => ref('sha256', cat(P, tip));
const rootOf = (tip) => ref('sha256', ref('sha256', cat(commitmentOf(tip), A)));
function header(merkleRoot) { const h = new Uint8Array(80); h.set(merkleRoot, 36); new DataView(h.buffer).setUint32(68, 1700000000, true); return h; }

test('legacy hashes match an independent implementation', () => {
  for (let n = 0; n < 200; n += 7) { const m = Uint8Array.from({ length: n }, (_, i) => (i * 31 + n) & 255); assert.equal(hex(sha1(m)), hex(ref('sha1', m))); assert.equal(hex(ripemd160(m)), hex(ref('ripemd160', m))); }
});

test('proofs made by the reference client parse and serialize back to the same bytes', () => {
  const dir = new URL('../../release/2026-12-01_client-v12/ots/', import.meta.url);
  const files = readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.ots'));
  assert.ok(files.length >= 1);
  for (const f of files) { const b = new Uint8Array(readFileSync(new URL(String(f), dir))); assert.deepEqual(serializeOts(parseOts(b)), b, String(f)); }
});

test('stamp: three files share one calendar submission and the calendar never sees a file digest', async () => {
  const { fetchImpl, calls } = stub();
  const digests = ['a', 'b', 'c'].map((s) => ref('sha256', new TextEncoder().encode(s)));
  const r = await stampDigests(digests, { calendars: [URI], fetchImpl });
  assert.equal(calls.length, 1);
  assert.ok(!digests.some((d) => hex(d) === hex(r.commitment)));
  for (const [i, p] of r.proofs.entries()) {
    const back = parseOts(serializeOts(p));
    assert.equal(hex(back.digest), hex(digests[i]));
    const pend = attestations(back.timestamp).filter((a) => a.kind === 'pending');
    assert.equal(pend.length, 1); assert.equal(pend[0].uri, URI); assert.equal(hex(pend[0].msg), hex(commitmentOf(r.commitment)));
  }
});

test('stamp fails when too few calendars accept', async () => {
  await assert.rejects(stampDigests([new Uint8Array(32)], { calendars: [URI], min: 1, fetchImpl: async () => ({ ok: false, status: 503, arrayBuffer: async () => new ArrayBuffer(0) }) }), OtsError);
});

test('upgrade then verify: pending stays pending on 404, becomes a Bitcoin attestation, and the header decides', async () => {
  const digest = ref('sha256', new TextEncoder().encode('record'));
  const { proofs, commitment } = await stampDigests([digest], { calendars: [URI], fetchImpl: stub().fetchImpl });
  const d = parseOts(serializeOts(proofs[0]));
  assert.equal((await upgrade(d, { fetchImpl: stub({ confirmed: false }).fetchImpl }))[0].status, 'pending');
  assert.equal((await verify(d, { fileDigest: digest })).bitcoin.length, 0);
  const rep = await upgrade(d, { fetchImpl: stub().fetchImpl });
  assert.deepEqual(rep.map((x) => [x.status, x.heights]), [['upgraded', [7]]]);
  const again = parseOts(serializeOts(d));
  const good = await verify(again, { fileDigest: digest, headers: new Map([[7, header(rootOf(commitment))]]) });
  assert.equal(good.digestMatches, true); assert.equal(good.bitcoin[0].status, 'confirmed'); assert.equal(good.bitcoin[0].time, '2023-11-14T22:13:20.000Z');
  const bad = await verify(again, { fileDigest: digest, headers: new Map([[7, header(new Uint8Array(32).fill(9))]]) });
  assert.equal(bad.bitcoin[0].status, 'MISMATCH');
  assert.equal((await verify(again, { fileDigest: ref('sha256', new Uint8Array(1)) })).digestMatches, false);
  assert.equal((await verify(again, {})).bitcoin[0].status, 'not checked');
  assert.match(describe(again), /bitcoin block 7/);
});

test('upgrade does not contact a calendar outside the whitelist', async () => {
  const evil = 'https://example.invalid/cal', u = new TextEncoder().encode(evil);
  const bytes = cat(MAGIC, [1, 0x08], new Uint8Array(32), [0x00], PENDING, [u.length + 1, u.length], u);
  const { fetchImpl, calls } = stub();
  assert.equal((await upgrade(parseOts(bytes), { fetchImpl }))[0].status, 'skipped');
  assert.equal(calls.length, 0);
});

test('malformed proofs are rejected', () => {
  const ok = cat(MAGIC, [1, 0x08], new Uint8Array(32), [0x00], PENDING, [uriBytes.length + 1, uriBytes.length], uriBytes);
  assert.doesNotThrow(() => parseOts(ok));
  const bad = { 'bad magic': cat([1], ok.slice(1)), truncated: ok.slice(0, ok.length - 3), 'trailing bytes': cat(ok, [0]), 'version 2': cat(MAGIC, [2], ok.slice(MAGIC.length + 1)), 'unknown op': cat(MAGIC, [1, 0x08], new Uint8Array(32), [0x55]), 'file hash is not a hash': cat(MAGIC, [1, 0xf2], new Uint8Array(32), [0x08]), 'empty append': cat(MAGIC, [1, 0x08], new Uint8Array(32), [0xf0, 0x00, 0x08]) };
  for (const [name, b] of Object.entries(bad)) assert.throws(() => parseOts(b), OtsError, name);
});
