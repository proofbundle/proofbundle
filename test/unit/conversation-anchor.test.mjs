// Anchor transport and endpoint surface: opaque request bytes -> typed record -> read back,
// with traversal, overwrite and unregistered-sender rejection intact. Fixtures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRecordTransport } from '../../agent/conversation-transport.mjs';
import { packConversationRecord, unpackConversationRecord } from '../../agent/rail/conversation-codec.mjs';
import { createConversationHostIntegration } from '../../agent/rail/conversation-host.mjs';
import { hash } from '../../agent/conversation-wire.mjs';
import { keyPairFromSeed, sign } from '../../crypto/ed25519.mjs';
import { mldsaKeygen, mldsaSign } from '../../crypto/mldsa.mjs';
import { sha256 } from '../../crypto/sha256.mjs';
import { canonicalizeObject } from '../../src/canonical/canonical-json.mjs';
import { randomBytes } from '../../crypto/random.mjs';

const SPKI = '302a300506032b6570032100';
const ML = 'ML-DSA-65';
const b64u = b => Buffer.from(b).toString('base64url');
const digest = b => Buffer.from(sha256(b)).toString('hex');
const REQUEST = 'PB-ANCHOR-REQUEST-1';

function signedVerifier({ signerId = 'fixture-verifier' } = {}) {
  const ed = keyPairFromSeed(randomBytes(32));
  const pq = mldsaKeygen(randomBytes(32), ML);
  const body = {
    version: 'PB-VERIFIER-1', x25519_public_hex: digest(randomBytes(32)),
    kx: 'x25519-hkdf-sha256-chacha20poly1305-v1', mldsa_parameter: ML,
    ed25519_custody_spki_hex: SPKI + Buffer.from(ed.publicKey).toString('hex'),
    ed25519_custody_public_key_raw_b64u: b64u(ed.publicKey),
    custody_signer_id: signerId, mldsa65_public_b64u: b64u(pq.publicKey),
  };
  const message = Buffer.concat([Buffer.from('PB-VERIFIER-1\0'), Buffer.from(canonicalizeObject(body))]);
  const document = {
    ...body,
    signatures: {
      domain: 'PB-VERIFIER-1',
      ed25519: { signer_id: signerId, public_key_raw_b64u: b64u(ed.publicKey), signature_b64u: b64u(sign(message, ed.secretKey)) },
      mldsa65: { parameter: ML, public_key_sha256: digest(pq.publicKey), signature_b64u: b64u(mldsaSign(pq.privateKey, message, randomBytes(32), ML)) },
    },
  };
  return { document, pin: hash(Object.fromEntries(Object.entries(document).filter(([k]) => k !== 'signatures'))), ed, pq };
}

function anchorScope(extra = {}) {
  return Object.freeze({ actors: Object.freeze(['alice']), verifier: true, write_outbox: true, anchor_write: true, anchor_read: true, ...extra });
}

const OPAQUE_REQUEST_BODY = {
  version: REQUEST, digest_alg: 'SHA-256', covers: { kind: 'verdict-chain-head', verdict_seq: 3 },
  also_covers: [], chain_position: null, requested_at: '2026-12-12T08:00:00.000Z',
  client: 'proofbundle-client v12', verifier_x25519_public_hex: 'a'.repeat(64),
  signatures: {
    domain: REQUEST,
    ed25519: { signer_id: 'verifier', public_key_raw_b64u: b64u(randomBytes(32)), signature_b64u: b64u(randomBytes(64)) },
    mldsa65: { parameter: ML, public_key_sha256: 'b'.repeat(64), signature_b64u: b64u(randomBytes(3309)) },
  },
};
// One exact byte string per fixture digest, so repeated calls compare the same bytes.
function anchorBody(digestHex, covers) {
  const body = { ...OPAQUE_REQUEST_BODY, digest_hex: digestHex };
  if (covers) body.covers = covers;
  body.reply = 'anchors/proofs/' + digestHex + '.ots';
  return JSON.stringify(body);
}

test('a NEW anchor request append is materialized and emits anchor-request-available once', async () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-anchor-'));
  const events = [];
  const transport = createRecordTransport({ root, verifierSha256: 'f'.repeat(64) });
  transport.events.on('anchor-request-available', key => events.push(key));
  const d = 'c'.repeat(64);
  const key = { kind: 'anchor_request', digest_hex: d };
  const first = transport.append(key, Buffer.from(anchorBody(d)), anchorScope());
  assert.equal(first.status, 201);
  assert.equal(events.length, 1);
  assert.equal(events[0].digest_hex, d);
  assert.equal(readFileSync(join(root, 'anchors', 'requests', d + '.json'), 'utf8'), anchorBody(d));
  const second = transport.append(key, Buffer.from(anchorBody(d)), anchorScope());
  assert.equal(second.status, 200);
  assert.equal(second.existing, true);
  assert.equal(events.length, 1, 'a repeat 200 does not re-emit anchor-request-available');
});

test('a conflicting anchor request for the same digest is refused and does not emit', () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-anchor-conflict-'));
  const events = [];
  const transport = createRecordTransport({ root, verifierSha256: 'f'.repeat(64) });
  transport.events.on('anchor-request-available', key => events.push(key));
  const d = 'd'.repeat(64);
  transport.append({ kind: 'anchor_request', digest_hex: d }, Buffer.from(anchorBody(d)), anchorScope());
  assert.throws(
    () => transport.append({ kind: 'anchor_request', digest_hex: d }, Buffer.from('{"tampered":true}'), anchorScope()),
    error => error.status === 409,
  );
  assert.equal(events.length, 1, 'no duplicate trigger on a refused overwrite');
});

test('scope gates anchor writes and reads; verifier-only; traversal refused', () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-anchor-scope-'));
  const transport = createRecordTransport({ root, verifierSha256: 'f'.repeat(64) });
  const d = 'e'.repeat(64);
  const bytes = Buffer.from(anchorBody(d));
  assert.throws(
    () => transport.append({ kind: 'anchor_request', digest_hex: d }, bytes, anchorScope({ verifier: false })),
    error => error.status === 403,
  );
  assert.throws(
    () => transport.append({ kind: 'anchor_request', digest_hex: d }, bytes, anchorScope({ anchor_write: false })),
    error => error.status === 403,
  );
  assert.throws(
    () => transport.append({ kind: 'anchor_request', digest_hex: d }, bytes, anchorScope({ anchor_read: false })),
    error => error.status === 403,
  );
  assert.throws(
    () => transport.append({ kind: 'anchor_request', digest_hex: 'g'.repeat(64) + '/x' }, bytes, anchorScope()),
    /Invalid anchor digest/,
  );
  assert.throws(
    () => transport.read({ kind: 'anchor_proof', digest_hex: d, suffix: '../escape' }, anchorScope()),
    /Invalid anchor proof suffix/,
  );
});

test('codec validates anchor keys and round-trips a request', () => {
  const d = '0a'.repeat(32);
  const key = { kind: 'anchor_request', digest_hex: d };
  const bytes = Buffer.from(anchorBody(d));
  const payload = packConversationRecord(key, bytes);
  const opened = unpackConversationRecord(payload);
  assert.deepEqual(opened.key, key);
  assert.equal(opened.bytes.toString('utf8'), anchorBody(d));
  assert.throws(() => packConversationRecord({ kind: 'anchor_request', digest_hex: 'short' }, bytes));
  assert.throws(() => packConversationRecord({ kind: 'anchor_proof', digest_hex: d, suffix: 'x' }, bytes));
});

test('host append path admits a verifier scope and derives the sender from auth', async t => {
  const root = mkdtempSync(join(tmpdir(), 'pb-anchor-host-'));
  const signed = signedVerifier();
  const transport = createRecordTransport({ root, verifierSha256: signed.pin });
  const published = [];
  const deliveries = new Map();
  let seq = 0;
  const publishAuthenticated = async ({ sender, recipient, payload }) => {
    seq += 1;
    published.push({ sender, recipient, payload });
    deliveries.set(seq, { record: { seq, kind: 'sealed-envelope', hash: digest(Buffer.from(JSON.stringify(payload))), src: sender, to: [recipient] }, payload });
    return { seq };
  };
  const readAuthenticatedDelivery = async n => deliveries.get(n);
  const scopes = new Map([['verifier', anchorScope()], ['alice', anchorScope({ verifier: false, anchor_write: false, write_outbox: true })]]);
  let handler;
  // The HTTP path: append an anchor request as the verifier lane, then read it back.
  const server = await new Promise(resolve => {
    const s = http.createServer(async (req, res) => { await handler(req, res); });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  handler = createConversationHostIntegration({
    transport, verifierDocument: signed.document, verifierPin: signed.pin,
    origin, receiverLane: 'verifier', scopeByLane: scopes,
    authenticate: async req => (String(req.headers.authorization ?? '').endsWith('alice') ? 'alice' : 'verifier'),
    publishAuthenticated, readAuthenticatedDelivery,
  });
  const d = '1b'.repeat(32);
  const key = { kind: 'anchor_request', digest_hex: d };
  const body = JSON.stringify({ op: 'append', key, bytes_b64u: b64u(Buffer.from(anchorBody(d))) });
  const put = await fetch(origin + '/api/conversations/transport', {
    method: 'POST',
    headers: { Host: new URL(origin).host, Authorization: 'Bearer verifier', 'Content-Type': 'application/json' },
    body,
  });
  assert.equal(put.status, 201);
  assert.equal(published.length, 1);
  assert.equal(published[0].sender, 'verifier');
  const read = await fetch(origin + '/api/conversations/transport', {
    method: 'POST',
    headers: { Host: new URL(origin).host, Authorization: 'Bearer verifier', 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'read', key }),
  });
  assert.equal(read.status, 200);
  const got = await read.json();
  assert.equal(got.bytes_b64u, b64u(Buffer.from(anchorBody(d))));
});

test('proofs are readable through the transport and the pseudo-directory entries()', async () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-anchor-proof-'));
  const transport = createRecordTransport({ root, verifierSha256: 'f'.repeat(64) });
  const d = '2c'.repeat(32);
  mkdirSync(join(root, 'anchors', 'proofs'), { recursive: true });
  writeFileSync(join(root, 'anchors', 'proofs', d + '.ots'), Buffer.from('proof-bytes'));
  const bytes = transport.read({ kind: 'anchor_proof', digest_hex: d, suffix: '.ots' }, anchorScope());
  assert.deepEqual(bytes, Buffer.from('proof-bytes'));
  const entries = transport.list({ collection: 'anchor-proofs', limit: 10 }, anchorScope());
  assert.deepEqual(entries.entries, [{ kind: 'anchor_proof', digest_hex: d, suffix: '.ots' }]);
  assert.equal(entries.next_cursor, null);
});

