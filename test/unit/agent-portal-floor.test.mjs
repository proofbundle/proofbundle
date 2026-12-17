// 2026-12-17. Runs the agent portal from the built page (real pb_core crypto, the inserted pb_local_identity
// PQ functions, the portal script) and checks the floor at every checkpoint, the verifier outcomes, the
// handshake between two agents in two separate page instances, ML-KEM-sealed messages, and key lookup.
import test from 'node:test'; import assert from 'node:assert/strict';
import { load_page } from '../support/page-harness.mjs';
import * as slh from '../../crypto/slh-dsa.mjs';
const PAGE = process.env.PB_PAGE || new URL('../../index.html', import.meta.url).pathname;
const clone = (x) => JSON.parse(JSON.stringify(x));

test('SLH-DSA embedded in pb_core matches the repo module byte for byte', () => {
  const { core } = load_page(PAGE), S = core['crypto/slh-dsa.mjs'];
  const seed = Uint8Array.from({ length: 48 }, (_, i) => i), msg = new TextEncoder().encode('proofbundle');
  const a = S.keygen(seed), b = slh.keygen(seed);
  assert.deepEqual(Array.from(a.publicKey), Array.from(b.publicKey));
  const sa = S.sign_fips(msg, a.secretKey, { deterministic: true }), sb = slh.signFips(msg, b.secretKey, { deterministic: true });
  assert.equal(sa.length, 17088); assert.deepEqual(Array.from(sa), Array.from(sb));
  assert.equal(S.verify_fips(sa, msg, a.publicKey), true);
  sa[100] ^= 1; assert.equal(S.verify_fips(sa, msg, a.publicKey), false);
});

test('agent keys: the public key record carries four keys and three signatures that verify', async () => {
  const { P } = load_page(PAGE);
  const k = await P.keys({ agent_id: 'claude-code', session_id: 's1', model: 'm', provider: 'p' });
  assert.match(k.key_id, /^[0-9a-f]{32}$/);
  assert.equal(k.ml_dsa_65_public_hex.length, 1952 * 2); assert.equal(k.slh_dsa_sha2_128f_public_hex.length, 32 * 2); assert.equal(k.ml_kem_768_encaps_hex.length, 1184 * 2);
  const pub = P.publish_record('claude-code', 's1'), rec = clone(pub.record);
  const v = P.verify_key_record(rec); assert.equal(v.ok, true, v.why.join('; '));
  assert.deepEqual(clone(v.signatures), { ed25519: true, ml_dsa_65: true, slh_dsa_sha2_128f: true });
  const bad = clone(rec); bad.body.ml_kem_768_encaps_hex = '00' + bad.body.ml_kem_768_encaps_hex.slice(2);
  const vb = P.verify_key_record(bad); assert.equal(vb.ok, false); assert.ok(vb.why.some((w) => /slh_dsa|ml_dsa|ed25519|digests/.test(w)));
  // lookup by agent id, by key id, and by the published link (new page instance = another browser)
  assert.equal((await P.lookup('claude-code'))[0].verified.ok, true);
  assert.equal((await P.lookup(k.key_id))[0].verified.ok, true);
  const other = load_page(PAGE).P, r = await other.lookup(pub.link);
  assert.equal(r.length, 1); assert.equal(r[0].verified.ok, true); assert.equal(r[0].source, 'record link');
});

test('every checkpoint meets the floor: SLH-DSA, ML-DSA-65 + Ed25519, three digests, chain, Merkle root, OpenTimestamps', async () => {
  const seen = [];
  const fake_calendar = async (url, init) => { seen.push(String(url)); return new Response(Uint8Array.from([0xf0, 0x10, ...new Uint8Array(16), 0x08, 0x00, 0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e, 0x05, 0x04, 0x74, 0x65, 0x73, 0x74])); };
  const { P } = load_page(PAGE, { ots_submit: fake_calendar });
  await P.keys({ agent_id: 'codex', session_id: 's1' });
  await P.act({ agent_id: 'codex', session_id: 's1', action: 'note', input: 'first', checkpoint: false });
  await P.act({ agent_id: 'codex', session_id: 's1', action: 'hash-text', input: 'hello', checkpoint: false });
  const last = await P.act({ agent_id: 'codex', session_id: 's1', action: 'custom.deploy-preview', input: { ref: 'abc' } });
  assert.equal(last.envelope.payload.body.result, null); assert.equal(last.envelope.payload.body.executed_by, 'declared by the agent');
  const log = clone(P.export_log('codex', 's1'));
  assert.equal(log.steps.length, 4); assert.equal(log.steps[0].action, 'keys.created', 'making the keys is itself an attested step'); assert.equal(log.checkpoints.length, 2);
  const cp = log.checkpoints[1];
  assert.deepEqual(cp.body.covers, { from_seq: 1, to_seq: 3, steps_total: 4 });
  assert.equal(cp.signatures.slh_dsa_sha2_128f.length, 17088 * 2); assert.ok(cp.signatures.ml_dsa_65.length > 0 && cp.signatures.ed25519.length === 128);
  assert.ok(cp.digests.sha256 && cp.digests.sha3_384.length === 96 && cp.digests.blake3.length === 64);
  assert.equal(cp.timestamp.state, 'submitted'); assert.equal(cp.timestamp.digest_hex, cp.body.merkle.root_hex);
  const cal = seen.filter((u) => !u.includes('/api/'));
  assert.equal(cal.length >= 2, true); assert.ok(cal.every((u) => u.endsWith('/digest')));
  assert.ok(seen.some((u) => u.endsWith('/api/keys')), 'the key record is offered to the registry at creation');
  assert.equal(cp.body.prev_checkpoint_sha256, log.checkpoints[0].digests.sha256);
  const v = P.verify_checkpoint(cp, log.key_record, log.steps); assert.equal(v.ok, true, v.why.join('; '));
  // any edit is caught
  const t1 = clone(log.steps); t1[2].envelope.payload.body.input = 'changed';
  assert.equal(P.verify_checkpoint(cp, log.key_record, t1).ok, false);
  const t2 = clone(log.steps); t2.splice(1, 1);
  assert.equal(P.verify_checkpoint(cp, log.key_record, t2).ok, false);
  const t3 = clone(cp); t3.body.merkle.root_hex = '00'.repeat(32);
  assert.equal(P.verify_checkpoint(t3, log.key_record, log.steps).ok, false);
  const t4 = clone(cp); t4.signatures.slh_dsa_sha2_128f = '00' + t4.signatures.slh_dsa_sha2_128f.slice(2);
  const v4 = P.verify_checkpoint(t4, log.key_record, log.steps); assert.equal(v4.ok, false); assert.equal(v4.signatures.slh_dsa_sha2_128f, false);
});

test('no calendar reachable: the checkpoint keeps a pending .ots over the Merkle root and says so', async () => {
  const { P } = load_page(PAGE);
  await P.keys({ agent_id: 'kimi', session_id: 's1' });
  const s = await P.act({ agent_id: 'kimi', session_id: 's1', action: 'note', input: 'offline' });
  const t = s.checkpoint_record.timestamp;
  assert.equal(t.state, 'queued'); assert.ok(t.pending_ots_b64u.length > 40); assert.equal(t.digest_hex, s.checkpoint_record.body.merkle.root_hex);
  assert.ok(t.calendars.every((c) => c.ok === false));
});

test('two agents in two browsers: handshake, verifier outcomes, ML-KEM-sealed message', async () => {
  const A = load_page(PAGE).P, B = load_page(PAGE).P;
  await A.keys({ agent_id: 'agent-a', session_id: 's' }); await B.keys({ agent_id: 'agent-b', session_id: 's' });
  const offer = await A.offer({ agent_id: 'agent-a', session_id: 's' });
  // tampered or junk tokens get a determinate rejection and nothing is stored
  assert.equal((await B.admit('garbage', { agent_id: 'agent-b', session_id: 's' })).outcome, 'rejected_malformed');
  const env = A.from_token(offer.token); env.payload.body.note = 'changed';
  assert.equal((await B.admit(A.to_token(env), { agent_id: 'agent-b', session_id: 's' })).outcome, 'rejected_signature');
  assert.equal(B.peers('agent-b', 's').length, 0);
  const acc = await B.admit(offer.link, { agent_id: 'agent-b', session_id: 's' });
  assert.equal(acc.outcome, 'admitted_delivered'); assert.equal(acc.peer.agent_id, 'agent-a');
  const done = await A.admit(acc.link, {});
  assert.equal(done.outcome, 'admitted_delivered'); assert.equal(done.peer.status, 'established');
  // B sends to A; only A can open it
  const msg = await B.send({ agent_id: 'agent-b', session_id: 's', to: 'agent-a', text: 'hello from b' });
  const wire = A.from_token(msg.token);
  assert.equal(JSON.stringify(wire).includes('hello from b'), false);
  assert.equal(wire.payload.body.seal, 'ML-KEM-768 + HKDF-SHA256 + AES-256-GCM');
  const got = await A.admit(msg.token, {});
  assert.equal(got.outcome, 'admitted_delivered'); assert.equal(got.delivered.text, 'hello from b');
  assert.equal((await A.admit(msg.token, {})).outcome, 'admitted_duplicate');
  const third = load_page(PAGE).P; await third.keys({ agent_id: 'agent-c', session_id: 's' });
  assert.match((await third.admit(msg.token, {})).outcome, /^rejected_/);
  // both sides' handshakes are covered by signed, timestamped checkpoints that verify
  for (const [P, id] of [[A, 'agent-a'], [B, 'agent-b']]) {
    const log = clone(P.export_log(id, 's')), cp = log.checkpoints[log.checkpoints.length - 1];
    const v = P.verify_checkpoint(cp, log.key_record, log.steps); assert.equal(v.ok, true, v.why.join('; '));
  }
});
