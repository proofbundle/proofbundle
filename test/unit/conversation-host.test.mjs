// Portable fixtures for the existing conversation host boundary. Generated keys,
// real Ed25519 + ML-DSA-65 signatures, no host accounts or live rail state.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConversationHostIntegration } from '../../agent/rail/conversation-host.mjs';
import { createRecordTransport } from '../../agent/conversation-transport.mjs';
import { packConversationRecord } from '../../agent/rail/conversation-codec.mjs';
import { hash } from '../../agent/conversation-wire.mjs';
import { keyPairFromSeed, sign } from '../../crypto/ed25519.mjs';
import { mldsaKeygen, mldsaSign } from '../../crypto/mldsa.mjs';
import { sha256 } from '../../crypto/sha256.mjs';
import { canonicalizeObject } from '../../src/canonical/canonical-json.mjs';
import { randomBytes } from '../../crypto/random.mjs';

const SPKI = '302a300506032b6570032100';
const ML = 'ML-DSA-65';
const KX = 'x25519-hkdf-sha256-chacha20poly1305-v1';
const digest = bytes => Buffer.from(sha256(bytes)).toString('hex');
const b64u = bytes => Buffer.from(bytes).toString('base64url');

// A verifier identity signed exactly as the wire module expects: Ed25519 over
// `PB-VERIFIER-1\0` + canonical body, plus an ML-DSA-65 countersignature.
function signedVerifier({ signerId = 'fixture-verifier' } = {}) {
  const ed = keyPairFromSeed(randomBytes(32));
  const pq = mldsaKeygen(randomBytes(32), ML);
  const body = {
    version: 'PB-VERIFIER-1',
    x25519_public_hex: digest(randomBytes(32)),
    kx: KX,
    mldsa_parameter: ML,
    ed25519_custody_spki_hex: SPKI + Buffer.from(ed.publicKey).toString('hex'),
    ed25519_custody_public_key_raw_b64u: b64u(ed.publicKey),
    custody_signer_id: signerId,
    mldsa65_public_b64u: b64u(pq.publicKey),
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
  const pin = hash(Object.fromEntries(Object.entries(document).filter(([key]) => key !== 'signatures')));
  return { document, pin, ed, pq };
}

// Existing transport scope shape, as the host passes it through.
function scopes() {
  return new Map([
    ['alice', { actors: ['alice'], write_outbox: true }],
    ['verifier', { actors: ['alice', 'bob'], verifier: true }],
    ['bob', { actors: ['bob'] }],
  ]);
}

// The rail is the host's own authenticated publish/read boundary. It records what
// the host asked it to publish so a test can inspect the sender the host derived.
function rail(receiverLane) {
  const deliveries = new Map();
  const published = [];
  let sequence = 0;
  const publishAuthenticated = async ({ sender, recipient, payload }) => {
    sequence += 1;
    published.push({ sender, recipient, payload });
    deliveries.set(sequence, {
      record: { seq: sequence, kind: 'sealed-envelope', hash: digest(Buffer.from(JSON.stringify(payload))), src: sender, to: [recipient] },
      payload,
    });
    return { seq: sequence };
  };
  const boundary = { hook: null, publishAuthenticated, deliveries, published };
  boundary.readAuthenticatedDelivery = async seq => {
    const delivery = deliveries.get(seq);
    return boundary.hook ? boundary.hook(delivery) : delivery;
  };
  return boundary;
}

async function harness({ overrideVerifier, overrideTransportPin, lanes = scopes() } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'pb-conversation-host-'));
  const signed = signedVerifier();
  const transport = createRecordTransport({ root, verifierSha256: overrideTransportPin ?? signed.pin });
  const server = http.createServer((req, res) => { res.writeHead(500); res.end(); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const boundary = rail('verifier');
  const authenticate = req => {
    const header = String(req.headers.authorization ?? '');
    const lane = header.startsWith('Bearer ') ? header.slice(7) : '';
    return lanes.has(lane) ? lane : null;
  };
  const handler = createConversationHostIntegration({
    transport,
    verifierDocument: overrideVerifier ?? signed.document,
    verifierPin: signed.pin,
    origin,
    receiverLane: 'verifier',
    scopeByLane: lanes,
    authenticate,
    publishAuthenticated: boundary.publishAuthenticated,
    readAuthenticatedDelivery: boundary.readAuthenticatedDelivery,
  });
  server.removeAllListeners('request');
  server.on('request', (req, res) => { Promise.resolve(handler(req, res)).catch(() => { res.writeHead(500); res.end(); }); });
  const close = async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); };
  return { root, transport, server, origin, boundary, signed, lanes, close };
}

// Raw request so Host, Origin and Sec-Fetch-Site can be set exactly.
function request(origin, { method = 'POST', path = '/api/conversations/transport', headers = {}, body } = {}) {
  const url = new URL(path, origin);
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname, method, headers },
      res => { const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let value; try { value = JSON.parse(text); } catch { value = text; }
        resolve({ status: res.statusCode, body: value });
      }); });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

const appendHeaders = origin => ({ Host: new URL(origin).host, Authorization: 'Bearer alice', 'Content-Type': 'application/json' });
const appendBody = (name = 'fixture.json', text = '{"message":"exact"}\n') => {
  const key = { kind: 'outbox', name };
  return { key, json: JSON.stringify({ op: 'append', key, bytes_b64u: b64u(Buffer.from(text)) }) };
};
const outboxFiles = root => { try { return readdirSync(join(root, 'outbox')); } catch { return []; } };

test('creation requires a genuinely dual-signed verifier document and a matching transport pin', async () => {
  const signed = signedVerifier();
  const { document, pin } = signed;
  // Real signature check: flip a byte in each signature and the identity pin.
  const tamperedEd = JSON.parse(JSON.stringify(document));
  tamperedEd.signatures.ed25519.signature_b64u = b64u(new Uint8Array(64));
  const tamperedPq = JSON.parse(JSON.stringify(document));
  tamperedPq.signatures.mldsa65.signature_b64u = b64u(new Uint8Array(3309));
  for (const [label, document] of [['ed25519', tamperedEd], ['ml-dsa-65', tamperedPq]]) {
    const root = mkdtempSync(join(tmpdir(), 'pb-host-refuse-'));
    const transport = createRecordTransport({ root, verifierSha256: pin });
    assert.throws(() => createConversationHostIntegration({
      transport, verifierDocument: document, verifierPin: pin,
      origin: 'http://127.0.0.1:1', receiverLane: 'verifier', scopeByLane: scopes(),
      authenticate: () => 'alice', publishAuthenticated: async () => ({ seq: 1 }),
      readAuthenticatedDelivery: async () => null,
    }), /verifier/i, label + ' signature must be verified, not trusted');
  }

  // A transport that advertises a different verifier pin must be refused.
  const root = mkdtempSync(join(tmpdir(), 'pb-host-pin-'));
  const other = createRecordTransport({ root, verifierSha256: 'f'.repeat(64) });
  assert.throws(() => createConversationHostIntegration({
    transport: other, verifierDocument: document, verifierPin: pin,
    origin: 'http://127.0.0.1:1', receiverLane: 'verifier', scopeByLane: scopes(),
    authenticate: () => 'alice', publishAuthenticated: async () => ({ seq: 1 }),
    readAuthenticatedDelivery: async () => null,
  }), /Transport verifier pin differs/);

  // Exact origin, and the host capabilities are mandatory.
  const transport = createRecordTransport({ root, verifierSha256: pin });
  assert.throws(() => createConversationHostIntegration({
    transport, verifierDocument: document, verifierPin: pin,
    origin: 'http://127.0.0.1:1/', receiverLane: 'verifier', scopeByLane: scopes(),
    authenticate: () => 'alice', publishAuthenticated: async () => ({ seq: 1 }),
    readAuthenticatedDelivery: async () => null,
  }), /Exact application origin required/);
  assert.throws(() => createConversationHostIntegration({
    transport, verifierDocument: document, verifierPin: pin,
    origin: 'http://127.0.0.1:1', receiverLane: 'verifier', scopeByLane: scopes(),
    authenticate: undefined, publishAuthenticated: async () => ({ seq: 1 }),
    readAuthenticatedDelivery: async () => null,
  }), /Existing authenticated host and rail capabilities required/);
});

test('authorization refuses a wrong host, a foreign origin, a cross-site request and an unknown lane', async () => {
  const h = await harness();
  const body = appendBody().json;
  try {
    const cases = [
      ['wrong host', { ...appendHeaders(h.origin), Host: 'other.example' }, /Host rejected/],
      ['foreign origin', { ...appendHeaders(h.origin), Origin: 'https://evil.example' }, /Origin rejected/],
      ['cross-site', { ...appendHeaders(h.origin), 'Sec-Fetch-Site': 'cross-site' }, /Cross-site request rejected/],
      ['unknown lane', { ...appendHeaders(h.origin), Authorization: 'Bearer nobody' }, /Authenticated lane required/],
      ['no credentials', { ...appendHeaders(h.origin), Authorization: '' }, /Authenticated lane required/],
    ];
    for (const [label, headers, pattern] of cases) {
      const res = await request(h.origin, { headers, body });
      assert.equal(res.status, 403, label);
      assert.match(res.body.error, pattern, label);
    }
    // Nothing was published and nothing was materialized by any refusal.
    assert.equal(h.boundary.published.length, 0);
    assert.deepEqual(outboxFiles(h.root), []);
  } finally { await h.close(); }
});

test('the sender is derived from host authentication, never from the request body', async () => {
  const h = await harness();
  try {
    const { key, json } = appendBody();
    const withSender = JSON.stringify({ ...JSON.parse(json), sender: 'bob' });
    const refused = await request(h.origin, { headers: appendHeaders(h.origin), body: withSender });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /Invalid append request/);
    assert.equal(h.boundary.published.length, 0);

    const accepted = await request(h.origin, { headers: appendHeaders(h.origin), body: json });
    assert.equal(accepted.status, 201);
    assert.equal(h.boundary.published.length, 1);
    assert.equal(h.boundary.published[0].sender, 'alice');
    assert.equal(h.boundary.published[0].recipient, 'verifier');
    assert.deepEqual(h.boundary.published[0].payload, packConversationRecord(key, Buffer.from('{"message":"exact"}\n')));
    assert.equal(accepted.body.rail.sender, 'alice');

    // A second authenticated lane must publish as itself. A host that hardcoded
    // the first lane's name, or trusted any request field, fails here.
    const verdict = JSON.stringify({ op: 'append', key: { kind: 'verdict', seq: 1 }, bytes_b64u: b64u(Buffer.from(JSON.stringify({ v: 1 }))) });
    const asVerifier = await request(h.origin, { headers: { ...appendHeaders(h.origin), Authorization: 'Bearer verifier' }, body: verdict });
    assert.equal(asVerifier.status, 201);
    assert.equal(h.boundary.published.length, 2);
    assert.equal(h.boundary.published[1].sender, 'verifier');
    assert.equal(asVerifier.body.rail.sender, 'verifier');
  } finally { await h.close(); }
});

test('the append boundary enforces method, content type, size, key set and canonical bytes', async () => {
  const h = await harness();
  try {
    const capability = await request(h.origin, { method: 'GET', headers: { Authorization: 'Bearer alice' } });
    assert.equal(capability.status, 200);
    assert.equal(capability.body.schema, 'PB-CONVERSATION-TRANSPORT-1');
    assert.equal(capability.body.verifier_sha256, h.signed.pin);

    const put = await request(h.origin, { method: 'PUT', headers: appendHeaders(h.origin), body: '{}' });
    assert.equal(put.status, 405);

    const wrongType = await request(h.origin, { headers: { ...appendHeaders(h.origin), 'Content-Type': 'text/plain' }, body: appendBody().json });
    assert.equal(wrongType.status, 415);

    const extraKey = JSON.stringify({ ...JSON.parse(appendBody().json), extra: true });
    const extra = await request(h.origin, { headers: appendHeaders(h.origin), body: extraKey });
    assert.equal(extra.status, 400);
    assert.match(extra.body.error, /Invalid append request/);

    const padded = JSON.stringify({ op: 'append', key: { kind: 'outbox', name: 'x.json' }, bytes_b64u: Buffer.from('{}').toString('base64') });
    const noncanonical = await request(h.origin, { headers: appendHeaders(h.origin), body: padded });
    assert.equal(noncanonical.status, 400);
    assert.match(noncanonical.body.error, /Noncanonical bytes/);

    const huge = JSON.stringify({ op: 'append', key: { kind: 'outbox', name: 'huge.json' }, bytes_b64u: 'A'.repeat(6 * 1024 * 1024 + 1024) });
    const tooLarge = await request(h.origin, { headers: appendHeaders(h.origin), body: huge });
    assert.equal(tooLarge.status, 413);

    assert.equal(h.boundary.published.length, 0);
    assert.deepEqual(outboxFiles(h.root), []);
  } finally { await h.close(); }
});

test('a lane without outbox write permission cannot publish, and the scope decides what it may append', async () => {
  const h = await harness();
  try {
    const bobHeaders = { ...appendHeaders(h.origin), Authorization: 'Bearer bob' };
    const bobOutbox = await request(h.origin, { headers: bobHeaders, body: appendBody().json });
    assert.equal(bobOutbox.status, 403);
    assert.match(bobOutbox.body.error, /Sender cannot publish this record/);

    const verdict = JSON.stringify({ op: 'append', key: { kind: 'verdict', seq: 1 }, bytes_b64u: b64u(Buffer.from('{"verdict":true}\n')) });
    const aliceVerdict = await request(h.origin, { headers: appendHeaders(h.origin), body: verdict });
    assert.equal(aliceVerdict.status, 403);
    assert.match(aliceVerdict.body.error, /Sender cannot publish this record/);

    const verifierHeaders = { ...appendHeaders(h.origin), Authorization: 'Bearer verifier' };
    const verifierVerdict = await request(h.origin, { headers: verifierHeaders, body: verdict });
    assert.equal(verifierVerdict.status, 201);
    assert.equal(readFileSync(join(h.root, 'verdicts', '1.json'), 'utf8'), '{"verdict":true}\n');
    assert.equal(h.boundary.published.length, 1);
    assert.deepEqual(outboxFiles(h.root), []);
  } finally { await h.close(); }
});

test('nothing is materialized when the admitted sender, record or payload differs', async () => {
  const h = await harness();
  try {
    const { key, json } = appendBody();
    const bytes = Buffer.from('{"message":"exact"}\n');
    const expectRefused = async (label, change, status, pattern) => {
      h.boundary.hook = change;
      const res = await request(h.origin, { headers: appendHeaders(h.origin), body: json });
      h.boundary.hook = null;
      assert.equal(res.status, status, label);
      assert.match(res.body.error, pattern, label);
      assert.deepEqual(outboxFiles(h.root), [], label + ': nothing may be materialized');
    };
    // The host's own append happened; only the receiving side may refuse.
    await expectRefused('foreign sender', d => ({ ...d, record: { ...d.record, src: 'bob' } }), 403, /Published sender differs/);
    await expectRefused('different payload bytes', d => ({ record: d.record, payload: packConversationRecord(key, Buffer.from('{"message":"other"}\n')) }), 403, /Published record differs/);
    await expectRefused('different payload key', d => ({ record: d.record, payload: packConversationRecord({ kind: 'outbox', name: 'other.json' }, bytes) }), 403, /Published record differs/);
    await expectRefused('sequence mismatch', d => ({ ...d, record: { ...d.record, seq: d.record.seq + 1 } }), 400, /Authenticated delivery does not match local recipient/);
    await expectRefused('wrong recipient', d => ({ ...d, record: { ...d.record, to: ['bob'] } }), 400, /Authenticated delivery does not match local recipient/);
    await expectRefused('wrong record kind', d => ({ ...d, record: { ...d.record, kind: 'msg' } }), 400, /Authenticated delivery does not match local recipient/);
    await expectRefused('malformed payload', d => ({ record: d.record, payload: { subject: 'PB-CONVERSATION-TRANSPORT-1', body: '{}', reply_to: null } }), 400, /Invalid conversation transport request/);
    assert.equal(h.boundary.published.length, 7);
  } finally { await h.close(); }
});

test('an accepted append materializes exact bytes once and a repeat is idempotent', async () => {
  const h = await harness();
  const { key, json } = appendBody();
  const bytes = Buffer.from('{"message":"exact"}\n');
  try {
    const first = await request(h.origin, { headers: appendHeaders(h.origin), body: json });
    assert.equal(first.status, 201);
    assert.deepEqual(readFileSync(join(h.root, 'outbox', 'fixture.json')), bytes);
    const second = await request(h.origin, { headers: appendHeaders(h.origin), body: json });
    assert.equal(second.status, 200);
    assert.equal(second.body.existing, true);
    assert.deepEqual(readFileSync(join(h.root, 'outbox', 'fixture.json')), bytes);
    assert.deepEqual(outboxFiles(h.root), ['fixture.json']);
    assert.equal(h.boundary.published.length, 2, 'the host publishes, the receiver decides');
  } finally { await h.close(); }
});

test('read and list use the authenticated lane scope only', async () => {
  const h = await harness();
  const { json } = appendBody();
  try {
    assert.equal((await request(h.origin, { headers: appendHeaders(h.origin), body: json })).status, 201);
    const read = JSON.stringify({ op: 'read', key: { kind: 'outbox', name: 'fixture.json' } });
    const alice = await request(h.origin, { headers: appendHeaders(h.origin), body: read });
    assert.equal(alice.status, 200);
    assert.equal(alice.body.bytes_b64u, b64u(Buffer.from('{"message":"exact"}\n')));

    const bobHeaders = { ...appendHeaders(h.origin), Authorization: 'Bearer bob' };
    const bobOutbox = await request(h.origin, { headers: bobHeaders, body: read });
    assert.equal(bobOutbox.status, 403);

    const foreignDelivery = JSON.stringify({ op: 'list', collection: 'deliveries', recipient: 'alice' });
    const bobDelivery = await request(h.origin, { headers: bobHeaders, body: foreignDelivery });
    assert.equal(bobDelivery.status, 403);
    assert.match(bobDelivery.body.error, /Delivery recipient is outside this session/);
  } finally { await h.close(); }
});
