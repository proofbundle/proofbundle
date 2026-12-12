// Portable, deterministic registration-transition tests.
//
// No real session registrations, host paths or user records are used: every key and every
// packet here is generated from fixed seeds at run time. The functions under test are the
// ACTUAL embedded ones, sliced out of the shipped HTML artifact, never a copy.
//
// Portability: the repository root and the HTML artifact are parameters, not constants.
//   PB_REPO_ROOT        default: two levels above this file (works when installed in test/unit)
//   PB_TRANSITION_HTML  default: <repo>/index.html
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const REPO = process.env.PB_REPO_ROOT || path.resolve(new URL('../..', import.meta.url).pathname);
const HTML = process.env.PB_TRANSITION_HTML || path.join(REPO, 'index.html');
const sha256hex = b => createHash('sha256').update(b).digest('hex');
const hex = b => Buffer.from(b).toString('hex');
const b64u = b => Buffer.from(b).toString('base64url');
const utf8 = s => new TextEncoder().encode(s);

const { keyPairFromSeed, sign: edSign } = await import(path.join(REPO, 'crypto/ed25519.mjs'));
const { mldsaKeygen, mldsaSign } = await import(path.join(REPO, 'crypto/mldsa.mjs'));
const { mlkemKeygen } = await import(path.join(REPO, 'crypto/mlkem.mjs'));
const { sha3_384 } = await import(path.join(REPO, 'crypto/keccak.mjs'));
const { canonicalizeObject } = await import(path.join(REPO, 'src/canonical/canonical-json.mjs'));
const canon = o => Buffer.from(canonicalizeObject(o)).toString('utf8');
const chash = o => sha256hex(Buffer.from(canon(o)));

// ---- deterministic fixtures ---------------------------------------------------------
const AGENT = 'fixture-agent', SESSION = 'fixture-session-1', REGISTERED_AT = '2026-01-01T00:00:00.000Z';
const edSeed = new Uint8Array(32).fill(0x11);
const pqSeed = new Uint8Array(32).fill(0x22);
const kemSeed = new Uint8Array(64).fill(0x33);

const ed = keyPairFromSeed(edSeed);
const pq = mldsaKeygen(pqSeed, 'ML-DSA-65');
const kem = mlkemKeygen(kemSeed, 'ML-KEM-768');
const KEM_HEX = hex(kem.encapsKey), KEM_SHA = sha256hex(kem.encapsKey);

function packetText({withEk}) {
  const packet = { agent_id: AGENT, session_id: SESSION,
    mlkem: { param_set: 'ML-KEM-768', encaps_key_sha256: KEM_SHA, round_trip_ok: true } };
  if (withEk) packet.mlkem.ek_sha256 = KEM_SHA;
  return JSON.stringify(packet, null, 2);
}

function registration({dialogue, packet}) {
  const body = {
    schema: 'ProofBundleAgentStatePacket/v1', agent_id: AGENT, session_id: SESSION,
    public_key_raw_b64u: b64u(ed.publicKey),
    canonical_state_packet_sha256: sha256hex(Buffer.from(packet)),
    registered_at: REGISTERED_AT,
    additional_signing_keys: [{ algorithm: 'ML-DSA-65', registry_algorithm: 'sig.ml-dsa-65.v1',
      public_key_hex: hex(pq.publicKey), public_key_sha256: sha256hex(pq.publicKey) }],
  };
  if (dialogue) body.dialogue = { transport: 'PB-DIALOGUE-MLKEM-2', receive_public_hex: KEM_HEX };
  const digest = sha3_384(Buffer.from(canon(body)));
  return { version: 'PB-AGENT-REGISTRATION-1',
    identity: { id: AGENT, session_id: SESSION, algorithm: 'Ed25519',
      public_key_raw_b64u: b64u(ed.publicKey), fingerprint_sha256: sha256hex(ed.publicKey) },
    state_packet: { body, digest_alg: 'SHA3-384', signature_algorithm: 'Ed25519',
      signature_b64u: b64u(edSign(digest, ed.secretKey)),
      additional_signatures: [{ alg: 'sig.ml-dsa-65.v1', lane: AGENT, pub: hex(pq.publicKey),
        value: hex(mldsaSign(pq.privateKey, digest, new Uint8Array(32), 'ML-DSA-65')) }] } };
}

const oldPacket = packetText({ withEk: false });
const newPacket = packetText({ withEk: true });
const oldReg = registration({ dialogue: false, packet: oldPacket });
const newReg = registration({ dialogue: true, packet: newPacket });

function transition() {
  const body = {
    schema: 'ProofBundleAgentRegistrationTransition/v1', agent_id: AGENT, session_id: SESSION,
    old_registration_sha256: chash(oldReg), new_registration_sha256: chash(newReg),
    old_canonical_packet_sha256: sha256hex(Buffer.from(oldPacket)),
    new_canonical_packet_sha256: newReg.state_packet.body.canonical_state_packet_sha256,
    mlkem_public_key_sha256: KEM_SHA,
  };
  const digest = sha3_384(Buffer.from(canon(body)));
  return { version: 'PB-AGENT-REGISTRATION-TRANSITION-1',
    old_registration: oldReg, new_registration: newReg, old_state_packet_utf8: oldPacket, body,
    signatures: [
      { alg: 'sig.ed25519.v1', lane: AGENT, pub: hex(ed.publicKey), value: hex(edSign(digest, ed.secretKey)) },
      { alg: 'sig.ml-dsa-65.v1', lane: AGENT, pub: hex(pq.publicKey),
        value: hex(mldsaSign(pq.privateKey, digest, new Uint8Array(32), 'ML-DSA-65')) } ] };
}

// ---- load the actual embedded functions ---------------------------------------------
const html = fs.readFileSync(HTML, 'utf8');
const slice = (start, end) => {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, 'anchor missing: ' + start.slice(0, 40));
  return html.slice(a, b);
};
let core = slice('<!-- PB NATIVE CRYPTO START -->', '<!-- PB NATIVE CRYPTO END -->');
core = core.slice(core.indexOf('<script>') + 8, core.lastIndexOf('</script>'));
const helpers = slice('function b64u_decode(s) {', '/* SHA-256') + slice('function parse_native_json(text)', '/* Merkle tree');
const dialogue = slice('window.pb_dialogue_pq=(()=>{', 'window.pb_native_basis=');
const registrationBlock = slice("const PQ_ALG='ML-DSA-65'", 'async function register_from_file(input){');

function context() {
  const store = new Map();
  const ctx = vm.createContext({ window: {}, TextEncoder, TextDecoder, Uint8Array, DataView, console, atob,
    crypto: globalThis.crypto, store, setTimeout, clearTimeout });
  vm.runInContext(core + helpers + dialogue, ctx);
  vm.runInContext(`const REGISTRATION='PB-AGENT-REGISTRATION-1',SAFE_ID=/^[A-Za-z0-9][A-Za-z0-9._@:+-]{0,159}$/;
  const ed=pb_core['crypto/ed25519.mjs'],mldsa=pb_core['crypto/mldsa.mjs'],pq=window.pb_dialogue_pq;
  const utf8=s=>new TextEncoder().encode(s),sha_hex=b=>pb_core['crypto/sha256.mjs'].sha256hex(b),chash=o=>sha_hex(utf8(canonical_json(o))),hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
  async function identity_record(id){return store.has(id)?JSON.parse(store.get(id)):undefined;}
  const pb_local_identity={async keep_identity(r){if(!store.has(r.id))store.set(r.id,JSON.stringify(r));return JSON.parse(store.get(r.id));}};
  ${registrationBlock}
  globalThis.register=register_agent_public;globalThis.transition=register_agent_transition;
  globalThis.validate=(q,b)=>validate_registration_transition(JSON.parse(JSON.stringify(q)),JSON.parse(JSON.stringify(b)));
  globalThis.effective=(b,r)=>effective_registration(JSON.parse(JSON.stringify(b)),JSON.parse(JSON.stringify(r)));
  globalThis.setLedger=function(persisted){ledger_ensure=async()=>({state:'appended',persisted});};
  globalThis.setChain=function(key,fp,mode,readable){const c=[{action:LEDGER_ACTION,ref:key,note:fp,seq:0,hash:'h'}];
    ledger_chain=()=>c;globalThis.verify_chain=async()=>({ok:mode==='ok'});
    ledger_read_custody=async()=>readable?({state:'ok',chain:c}):({state:'locked'});};
  `, ctx);
  return { ctx, store };
}

async function seeded() {
  const x = context();
  await x.ctx.register(JSON.stringify(oldReg));
  assert.equal(x.store.size, 1, 'predecessor registration stored');
  x.base = JSON.parse([...x.store.values()][0]);
  return x;
}
const clone = v => JSON.parse(JSON.stringify(v));
const rows = x => [...x.store.values()].map(JSON.parse);

// ---- cases --------------------------------------------------------------------------
test('1 valid synthetic transition verifies against the actual embedded validator', async () => {
  const x = await seeded();
  const v = x.ctx.validate(transition(), x.base);
  assert.equal(v.next.i.id, AGENT);
  assert.equal(v.next.b.dialogue.transport, 'PB-DIALOGUE-MLKEM-2');
  assert.equal(v.fingerprint, chash(transition().body));
  // a predecessor that already has dialogue may not be re-transitioned
  const again = clone(transition());
  again.old_registration = newReg; again.old_state_packet_utf8 = newPacket;
  again.body.old_registration_sha256 = chash(newReg);
  again.body.old_canonical_packet_sha256 = sha256hex(Buffer.from(newPacket));
  const d = sha3_384(Buffer.from(canon(again.body)));
  again.signatures = [{ alg: 'sig.ed25519.v1', lane: AGENT, pub: hex(ed.publicKey), value: hex(edSign(d, ed.secretKey)) },
    { alg: 'sig.ml-dsa-65.v1', lane: AGENT, pub: hex(pq.publicKey), value: hex(mldsaSign(pq.privateKey, d, new Uint8Array(32), 'ML-DSA-65')) }];
  await assert.rejects(x.ctx.transition(JSON.stringify(again)), /previously absent/);
});

for (const [label, mutate] of [
  ['2 old packet byte change', r => { r.old_state_packet_utf8 += ' '; }],
  ['3 linkage change', r => { r.body.new_canonical_packet_sha256 = '00'.repeat(32); }],
  ['4 transition Ed signature', r => { r.signatures[0].value = '00'.repeat(64); }],
  ['5 transition PQ signature', r => { r.signatures[1].value = '00'.repeat(3309); }],
  ['6 missing transition signature', r => { r.signatures.pop(); }],
  ['7 old binding corruption', r => { r.old_registration.state_packet.signature_b64u = 'AA'; }],
  ['8 new binding corruption', r => { r.new_registration.state_packet.additional_signatures[0].value = '00'.repeat(3309); }],
  ['9 changed session', r => { r.new_registration.identity.session_id = 'another-session'; }],
  ['10 changed KEM key', r => { r.new_registration.state_packet.body.dialogue.receive_public_hex = '00'.repeat(1184); }],
]) {
  test(label + ' refuses before any write', async () => {
    const x = await seeded();
    const r = clone(transition()); mutate(r);
    const before = [...x.store.entries()];
    await assert.rejects(x.ctx.transition(JSON.stringify(r)));
    assert.deepEqual([...x.store.entries()], before);
  });
}

test('11 add-only, idempotent, inactive without a ledger receipt', async () => {
  const x = await seeded();
  const original = x.store.get(x.base.id);
  const r = await x.ctx.transition(JSON.stringify(transition()));
  assert.equal(r.state, 'stored; ledger receipt pending');
  assert.equal(x.store.size, 2);
  assert.equal(x.store.get(x.base.id), original);
  const again = await x.ctx.transition(JSON.stringify(transition()));
  assert.equal(again.key, r.key);
  assert.equal(x.store.size, 2);
  assert.equal((await x.ctx.effective(x.base, rows(x))).state_packet.body.dialogue, undefined);
});

test('12 a conflicting successor cannot overwrite the stored transition', async () => {
  const x = await seeded();
  await x.ctx.transition(JSON.stringify(transition()));
  const before = [...x.store.entries()];
  const r = clone(transition()); r.extra = 'distinct successor bytes';
  await assert.rejects(x.ctx.transition(JSON.stringify(r)), /different transition/);
  assert.deepEqual([...x.store.entries()], before);
});

test('13 effective admission needs a verified chain and authoritative readback', async () => {
  const x = await seeded();
  x.ctx.setLedger(true);
  const r = await x.ctx.transition(JSON.stringify(transition()));
  const all = rows(x);
  x.ctx.setChain(r.key, r.transition_sha256, 'ok', false);
  assert.equal((await x.ctx.effective(x.base, all)).state_packet.body.dialogue, undefined);
  x.ctx.setChain(r.key, r.transition_sha256, 'ok', true);
  assert.equal((await x.ctx.effective(x.base, all)).state_packet.body.dialogue.transport, 'PB-DIALOGUE-MLKEM-2');
  assert.equal(JSON.parse(x.store.get(x.base.id)).state_packet.body.dialogue, undefined);
});

test('14 an invalid chain yields null, never a successor', async () => {
  const x = await seeded();
  x.ctx.setLedger(true);
  const r = await x.ctx.transition(JSON.stringify(transition()));
  const all = rows(x);
  x.ctx.setChain(r.key, r.transition_sha256, 'bad', true);
  assert.equal(await x.ctx.effective(x.base, all), null);
});
