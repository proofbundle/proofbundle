import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';

import {digest, hash, hex, signEnvelope} from '../../agent/conversation-wire.mjs';
import {PQ_DIALOGUE, PQ_VERIFIER_FILE, PQ_VERIFIER_TRANSPORT, sealPQDialogue} from '../../agent/pq-dialogue.mjs';
import {packConversationRecord} from '../../agent/rail/conversation-codec.mjs';
import {createReadableRecordReader} from '../../agent/rail/readable-records.mjs';
import {keyPairFromSeed, sign} from '../../crypto/ed25519.mjs';
import {mldsaKeygen, mldsaSign} from '../../crypto/mldsa.mjs';
import {mlkemKeygen} from '../../crypto/mlkem.mjs';
import {randomBytes} from '../../crypto/random.mjs';
import {canonicalizeObject} from '../../src/canonical/canonical-json.mjs';

const mdsa = 'ML-DSA-65';
const b64u = bytes => Buffer.from(bytes).toString('base64url');
const recipient = 'fixture-recipient';
const sender = 'fixture-sender';
const body = {text: 'Synthetic verified message'};
const localBody = {text: 'Synthetic local outgoing copy'};

function fixture(t, {prefix = 'valid', storeDelivery = true, storeLocal = false, laterDamage = false} = {}) {
  const root = mkdtempSync(join(tmpdir(), 'pb-readable-integrity-'));
  for (const folder of ['verdicts', 'inbox', 'inbox/' + recipient]) {
    mkdirSync(join(root, folder), {mode: 0o700});
  }
  const put = (name, bytes) => writeFileSync(join(root, name), bytes, {flag: 'wx', mode: 0o600});
  const putJSON = (name, value) => put(name, canonicalizeObject(value));

  // Match the conversation-host fixture's dual-signed verifier wire format.
  // All private fixture keys are generated in memory and discarded after the test.
  const ed = keyPairFromSeed(randomBytes(32));
  const pq = mldsaKeygen(randomBytes(32), mdsa);
  const senderEd = keyPairFromSeed(randomBytes(32));
  const recipientEd = keyPairFromSeed(randomBytes(32));
  const verifierKem = mlkemKeygen(randomBytes(64));
  const recipientKem = mlkemKeygen(randomBytes(64));
  t.after(() => {
    for (const bytes of [ed.secretKey, pq.privateKey, senderEd.secretKey, recipientEd.secretKey,
      verifierKem.decapsKey, recipientKem.decapsKey]) bytes.fill(0);
  });

  const identity = {
    version: 'PB-VERIFIER-1', kx: 'x25519-hkdf-sha256-chacha20poly1305-v1',
    x25519_public_hex: digest(randomBytes(32)), mldsa_parameter: mdsa,
    ed25519_custody_spki_hex: '302a300506032b6570032100' + hex(ed.publicKey),
    ed25519_custody_public_key_raw_b64u: b64u(ed.publicKey),
    custody_signer_id: 'fixture-verifier', mldsa65_public_b64u: b64u(pq.publicKey),
  };
  function signVerifier(value) {
    const message = Buffer.concat([Buffer.from(value.version + '\0'), canonicalizeObject(value)]);
    return {...value, signatures: {
      domain: value.version,
      ed25519: {signer_id: identity.custody_signer_id, public_key_raw_b64u: b64u(ed.publicKey),
        signature_b64u: b64u(sign(message, ed.secretKey))},
      mldsa65: {parameter: mdsa, public_key_sha256: digest(pq.publicKey),
        signature_b64u: b64u(mldsaSign(pq.privateKey, message, randomBytes(32), mdsa))},
    }};
  }
  const verifier = signVerifier(identity);
  const pin = hash(identity);
  putJSON('verifier.json', verifier);
  putJSON(PQ_VERIFIER_FILE, signVerifier({version: PQ_VERIFIER_TRANSPORT, verifier_sha256: pin,
    transport: PQ_DIALOGUE, receive_public_hex: hex(verifierKem.encapsKey)}));

  const actors = {[sender]: hex(senderEd.publicKey), [recipient]: hex(recipientEd.publicKey)};
  const envelope = signEnvelope({actors, actor_id: sender, actor_session_id: 'sender-session',
    dialogue_transport: PQ_DIALOGUE}, {sign: bytes => sign(bytes, senderEd.secretKey)}, verifier,
  body, [recipient], 0, 'genesis', hex(verifierKem.encapsKey));
  const envelopeHash = hash(envelope);
  const ciphertext = sealPQDialogue(canonicalizeObject(body), recipientKem.encapsKey);
  const targetSeq = prefix === 'none' ? 0 : 1;
  const base = {version: 'PB-VERDICT-1', verifier_x25519_public_hex: verifier.x25519_public_hex,
    from: sender, to: [recipient], envelope_seq: envelope.seq, envelope_hash: envelopeHash,
    dialogue_transport: PQ_DIALOGUE, verifier_mlkem_public_sha256: digest(verifierKem.encapsKey)};
  const previous = targetSeq === 0 ? null : signVerifier({...base, seq: 0, prev_hash: 'genesis',
    envelope_hash: digest(Buffer.from('other message')), outcome: 'RECIPIENT_UNREGISTERED', relay: []});
  if (prefix === 'valid') putJSON('verdicts/0.json', previous);
  if (prefix === 'tampered') putJSON('verdicts/0.json', {...previous, outcome: 'VERIFIED'});
  const verdict = signVerifier({...base, seq: targetSeq, prev_hash: previous ? hash(previous) : 'genesis',
    outcome: 'VERIFIED', plaintext_sha256: hash(body), relay: [{
      recipient, status: 'delivered', file: 'inbox/' + recipient + '/' + targetSeq + '.json',
      mode: 're-encrypted-pq', transport: PQ_DIALOGUE, session_id: 'recipient-session',
      enc_pubkey: hex(recipientKem.encapsKey), payload_sha256: hash(ciphertext),
    }]});
  const delivery = {version: 'PB-RELAY-1', status: 'delivered', recipient, verdict, envelope,
    reencrypted_payload: ciphertext};
  if (storeDelivery) {
    putJSON('verdicts/' + targetSeq + '.json', verdict);
    putJSON('inbox/' + recipient + '/' + targetSeq + '.json', delivery);
  }
  if (laterDamage) put('verdicts/' + (targetSeq + 1) + '.json', '{incomplete');
  if (storeLocal) {
    const db = new DatabaseSync(join(root, 'fixture.sqlite'));
    try {
      db.exec('CREATE TABLE outgoing (id INTEGER, body TEXT, envelope BLOB, envelope_hash TEXT, verdict_seq INTEGER, outcome TEXT)');
      db.prepare('INSERT INTO outgoing VALUES (?, ?, ?, ?, ?, ?)').run(7, JSON.stringify(localBody),
        canonicalizeObject(envelope), envelopeHash, 9, 'RECIPIENT_UNREGISTERED');
    } finally {db.close();}
  }
  putJSON('config.json', {bus: '.', database: 'fixture.sqlite', conversation_id: 'fixture-conversation',
    agent_id: sender, agent_session_id: 'sender-session', actor_id: recipient, actor_session_id: 'recipient-session',
    actors, verifier_pin: pin, dialogue_transport: PQ_DIALOGUE,
    signing_seed_file: 'unused-fixture-path', mlkem_receive_key_file: 'unused-fixture-path'});

  let payload, opens = 0;
  const reader = createReadableRecordReader({
    canonicalConfigurations: [], conversationConfigs: [join(root, 'config.json')],
    openRecord: () => ({payload: canonicalizeObject(payload)}),
    loadRecordActor(config) {
      assert.equal(config.actor_id, recipient);
      opens++;
      return {receivePublic: hex(recipientKem.encapsKey), receiveKey: recipientKem.decapsKey.slice()};
    },
  });
  function read(key = {kind: 'delivery', recipient, seq: targetSeq}, value = delivery) {
    payload = packConversationRecord(key, Buffer.from(canonicalizeObject(value)));
    return reader.read({seq: 42, hash: 'a'.repeat(64), src: 'fixture-carrier', to: ['fixture-host'],
      kind: 'sealed-envelope', body: 'already authenticated carrier fixture'});
  }
  return {read, delivery, envelope, envelopeHash, targetSeq, verdict, get opens() {return opens;}};
}

test('PQ delivery verifies exactly the needed signed prefix, even with later malformed bytes', t => {
  const f = fixture(t, {laterDamage: true, storeLocal: true});
  const result = f.read();
  assert.deepEqual(result.content, body);
  assert.equal(result.verdict.hash, hash(f.verdict));
  assert.equal(result.verdict.plaintext_sha256, hash(body));
  assert.equal(result.source.envelope_hash, f.envelopeHash);
  assert.equal(result.source.rail_seq, 42);
  assert.equal(f.opens, 1);
});

test('a damaged or missing predecessor blocks decryption of a signed delivery', t => {
  for (const [prefix, error] of [['tampered', /Invalid verifier Ed25519 signature/], ['missing', /Missing verifier receipt 0/]]) {
    const f = fixture(t, {prefix});
    assert.throws(() => f.read(), error);
    assert.equal(f.opens, 0);
  }
});

test('a delivery must match its transport recipient, sequence and canonical bytes', t => {
  const f = fixture(t);
  assert.throws(() => f.read({kind: 'delivery', recipient: 'different-recipient', seq: f.targetSeq}),
    /exact delivery is not available/);
  assert.throws(() => f.read({kind: 'delivery', recipient, seq: f.targetSeq + 1}), /Delivery sequence differs/);
  assert.throws(() => f.read(undefined, {...f.delivery, incidental: 'different canonical bytes'}),
    /Stored delivery differs from the signed rail payload/);
});

test('only the outbox uses a labeled local copy when the exact verified delivery is absent', t => {
  const f = fixture(t, {prefix: 'none', storeDelivery: false, storeLocal: true});
  assert.throws(() => f.read(), /exact delivery is not available/);
  const result = f.read({kind: 'outbox', name: 'fixture.json'}, f.envelope);
  assert.equal(result.status, 'local_outgoing_copy');
  assert.deepEqual(result.content, localBody);
  assert.equal(result.recorded_outcome, 'RECIPIENT_UNREGISTERED');
  assert.equal(result.recorded_verdict_seq, 9);
  assert.equal(result.source.envelope_hash, f.envelopeHash);
  assert.equal(result.verdict, undefined);
  assert.equal(f.opens, 0);
});
