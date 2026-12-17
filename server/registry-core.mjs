// ProofBundle agent registry core (2026-12-17).
// Verifies agent key records, steps and checkpoints with the repository's own from-scratch crypto (the same rules
// the proofbundle.org page applies), keeps an append-only hash-chained ledger, and manages accounts.
// The server never holds an agent private key: agents create keys and sign in their own browser or runtime.
import fs from 'node:fs'; import path from 'node:path'; import { webcrypto } from 'node:crypto';
import { sha256 } from '../crypto/sha256.mjs';
import { sha3_384 } from '../crypto/keccak.mjs';
import { blake3 } from '../crypto/blake3.mjs';
import { verify as ed25519_verify } from '../crypto/ed25519.mjs';
import { mldsaVerify } from '../crypto/mldsa.mjs';
import { verifyFips as slh_verify } from '../crypto/slh-dsa.mjs';
import { pbkdf2Sha256 } from '../crypto/pbkdf2.mjs';
import { canonicalizeObject } from '../src/canonical/canonical-json.mjs';

export const KEY_SCHEMA = 'ProofBundleAgentKeyRecord/v1', CHECKPOINT_SCHEMA = 'ProofBundleAgentCheckpoint/v1';
const SPKI_PREFIX = '302a300506032b6570032100';
const enc = new TextEncoder(), dec = new TextDecoder();
export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (s) => Uint8Array.from(String(s).match(/../g) || [], (x) => parseInt(x, 16));
const as_json = (x) => x == null ? x : JSON.parse(JSON.stringify(x));
export const cj = (v) => dec.decode(canonicalizeObject(as_json(v)));
export const digests = (bytes) => ({ sha256: hex(sha256(bytes)), sha3_384: hex(sha3_384(bytes)), blake3: hex(blake3(bytes)) });
export const random_bytes = (n) => webcrypto.getRandomValues(new Uint8Array(n));
const same_digests = (a, b) => !!a && !!b && a.sha256 === b.sha256 && a.sha3_384 === b.sha3_384 && a.blake3 === b.blake3;
const key_id_of = (spki_hex) => hex(sha256(unhex(spki_hex))).slice(0, 32);
const b64u_decode = (s) => new Uint8Array(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64'));

/* RFC 6962 Merkle tree hash over SHA-256, identical to the page */
export function merkle_root(leaves_hex) {
  if (!leaves_hex.length) return hex(sha256(new Uint8Array(0)));
  const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
  const mth = (xs) => { if (xs.length === 1) return sha256(cat(Uint8Array.of(0), unhex(xs[0]))); let k = 1; while (k * 2 < xs.length) k *= 2; return sha256(cat(Uint8Array.of(1), mth(xs.slice(0, k)), mth(xs.slice(k)))); };
  return hex(mth(leaves_hex));
}
function verify_triple(bytes, sigs, body) {
  const out = { ed25519: false, ml_dsa_65: false, slh_dsa_sha2_128f: false };
  try { out.ed25519 = ed25519_verify(unhex(sigs.ed25519), bytes, unhex(body.ed25519_spki_hex.slice(24))) === true; } catch {}
  try { out.ml_dsa_65 = mldsaVerify(unhex(body.ml_dsa_65_public_hex), bytes, unhex(sigs.ml_dsa_65), 'ML-DSA-65') === true; } catch {}
  try { out.slh_dsa_sha2_128f = slh_verify(unhex(sigs.slh_dsa_sha2_128f), bytes, unhex(body.slh_dsa_sha2_128f_public_hex)) === true; } catch {}
  return out;
}
function verify_state_packet(reg) {
  try {
    const raw = b64u_decode(reg.identity.public_key_raw_b64u), sp = reg.state_packet;
    if (sp.body.public_key_raw_b64u !== reg.identity.public_key_raw_b64u) return false;
    return ed25519_verify(b64u_decode(sp.signature_b64u), sha3_384(enc.encode(cj(sp.body))), raw) === true;
  } catch { return false; }
}
export function verify_key_record(rec) {
  rec = as_json(rec); const why = [];
  if (!rec || !rec.body || rec.body.schema !== KEY_SCHEMA || !rec.signatures) return { ok: false, why: ['not a ProofBundle agent key record'] };
  const b = rec.body, bytes = enc.encode(cj(b));
  if (!new RegExp('^' + SPKI_PREFIX + '[0-9a-f]{64}$').test(b.ed25519_spki_hex || '')) why.push('Ed25519 key is not an SPKI');
  else if (b.key_id !== key_id_of(b.ed25519_spki_hex)) why.push('key_id is not SHA-256 of the Ed25519 SPKI');
  if (!/^[0-9a-f]{3904}$/.test(b.ml_dsa_65_public_hex || '')) why.push('ML-DSA-65 public key has the wrong size');
  if (!/^[0-9a-f]{64}$/.test(b.slh_dsa_sha2_128f_public_hex || '')) why.push('SLH-DSA-SHA2-128f public key has the wrong size');
  if (!/^[0-9a-f]{2368}$/.test(b.ml_kem_768_encaps_hex || '')) why.push('ML-KEM-768 encapsulation key has the wrong size');
  if (!same_digests(digests(bytes), rec.digests)) why.push('SHA-256 / SHA3-384 / BLAKE3 digests do not match the record');
  const sigs = why.length ? { ed25519: false, ml_dsa_65: false, slh_dsa_sha2_128f: false } : verify_triple(bytes, rec.signatures, b);
  if (!why.length) for (const [k, v] of Object.entries(sigs)) if (!v) why.push(k + ' signature does not verify');
  if (rec.registration && !why.length) {
    if (!verify_state_packet(rec.registration)) why.push('registration state packet does not verify');
    else if (SPKI_PREFIX + hex(b64u_decode(rec.registration.identity.public_key_raw_b64u)) !== b.ed25519_spki_hex) why.push('registration names a different key');
  }
  return { ok: why.length === 0, why: why.length ? why : ['Ed25519 + ML-DSA-65 hybrid and SLH-DSA-SHA2-128f signatures verify; SHA-256, SHA3-384 and BLAKE3 digests match'], signatures: sigs, key_id: b.key_id, agent_id: b.agent_id };
}
export function verify_envelope(envelope) {
  envelope = as_json(envelope);
  if (!envelope || envelope.version !== 'PB-AGENT-1' || typeof envelope.signature !== 'string' || !envelope.from || typeof envelope.from.pubkey !== 'string') return { ok: false, why: 'not a PB-AGENT-1 envelope' };
  if (!new RegExp('^' + SPKI_PREFIX + '[0-9a-f]{64}$').test(envelope.from.pubkey)) return { ok: false, why: 'sender key is not an Ed25519 SubjectPublicKeyInfo' };
  let ok = false;
  try { ok = ed25519_verify(unhex(envelope.signature), enc.encode(cj(Object.assign({}, envelope, { signature: null }))), unhex(envelope.from.pubkey.slice(24))) === true; } catch {}
  if (!ok) return { ok: false, why: 'signature does not verify under the sender key' };
  if (envelope.from.key_fingerprint !== key_id_of(envelope.from.pubkey)) return { ok: false, why: 'key fingerprint does not match the sender key' };
  const p = envelope.payload && envelope.payload.encrypted === false ? envelope.payload : null;
  if (p && p.plaintext_hash !== hex(sha256(enc.encode(cj(p.body))))) return { ok: false, why: 'payload hash does not match the payload' };
  return { ok: true, why: 'Ed25519 signature verified; fingerprint and payload hash match' };
}
export function verify_checkpoint(cp, key_record, steps = null) {
  cp = as_json(cp); key_record = as_json(key_record); steps = as_json(steps);
  const why = [], b = cp && cp.body;
  if (!b || b.schema !== CHECKPOINT_SCHEMA || !cp.signatures) return { ok: false, why: ['not a checkpoint'] };
  const kr = verify_key_record(key_record); if (!kr.ok) return { ok: false, why: ['key record: ' + kr.why.join('; ')] };
  if (key_record.body.key_id !== b.key_id) why.push('checkpoint names another key');
  const bytes = enc.encode(cj(b));
  if (!same_digests(digests(bytes), cp.digests)) why.push('checkpoint digests do not match');
  const sigs = verify_triple(bytes, cp.signatures, key_record.body);
  for (const [k, v] of Object.entries(sigs)) if (!v) why.push(k + ' signature does not verify');
  if (steps) {
    const covered = steps.filter((e) => e.seq <= b.covers.to_seq);
    if (covered.length !== b.merkle.leaf_count) why.push('step count differs from the Merkle leaf count');
    covered.forEach((e, i) => {
      const v = verify_envelope(e.envelope); if (!v.ok) why.push('step ' + e.seq + ': ' + v.why);
      if (e.envelope.from.pubkey !== key_record.body.ed25519_spki_hex) why.push('step ' + e.seq + ' signed by another key');
      if (digests(enc.encode(cj(e.envelope))).sha256 !== e.digests.sha256) why.push('step ' + e.seq + ' digest differs');
      if (e.envelope.seq !== i || e.envelope.prev_hash !== (i ? covered[i - 1].digests.sha256 : 'genesis')) why.push('hash chain breaks at step ' + e.seq);
    });
    if (merkle_root(covered.map((e) => e.digests.sha256)) !== b.merkle.root_hex) why.push('Merkle root does not match the steps');
  }
  if (cp.timestamp && cp.timestamp.digest_hex && cp.timestamp.digest_hex !== b.merkle.root_hex) why.push('OpenTimestamps proof is over another digest');
  return { ok: why.length === 0, why: why.length ? why : ['three signatures verify, digests match' + (steps ? ', hash chain and Merkle root match the steps' : '')], signatures: sigs };
}

/* ---- append-only, hash-chained ledger (JSONL). Each line: SHA-256, SHA3-384 and BLAKE3 over its canonical body, chained by prev_sha256. ---- */
export class Ledger {
  constructor(file) {
    this.file = file; fs.mkdirSync(path.dirname(file), { recursive: true });
    this.entries = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    const v = this.verify(); if (!v.ok) throw Error('ledger does not verify: ' + v.why);
  }
  append(kind, data) {
    const prev = this.entries.length ? this.entries[this.entries.length - 1].sha256 : 'genesis';
    const body = { seq: this.entries.length, at: new Date().toISOString(), kind, data, prev_sha256: prev };
    const e = Object.assign(body, digests(enc.encode(cj(body))));
    fs.appendFileSync(this.file, JSON.stringify(e) + '\n', { flag: 'a' });
    this.entries.push(e); return e;
  }
  verify() {
    let prev = 'genesis';
    for (const [i, e] of this.entries.entries()) {
      const { sha256: s, sha3_384: s3, blake3: b3, ...body } = e;
      if (body.seq !== i || body.prev_sha256 !== prev) return { ok: false, why: 'chain breaks at ' + i };
      if (!same_digests(digests(enc.encode(cj(body))), { sha256: s, sha3_384: s3, blake3: b3 })) return { ok: false, why: 'digest mismatch at ' + i };
      prev = s;
    }
    return { ok: true, entries: this.entries.length, head_sha256: prev, merkle_root: merkle_root(this.entries.map((e) => e.sha256)) };
  }
}

/* ---- the registry: accounts, sessions, agents, checkpoints, all rebuilt from the ledger ---- */
const PBKDF2_ITERATIONS = Number(process.env.PB_PBKDF2_ITERATIONS) || 100000;   // his pure-JS PBKDF2: about 3.6 s per sign-in at 100k on this container
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
export class Registry {
  constructor(data_dir) {
    this.ledger = new Ledger(path.join(data_dir, 'ledger.jsonl'));
    this.accounts = new Map(); this.by_email = new Map(); this.sessions = new Map(); this.agents = new Map(); this.checkpoints = new Map();
    for (const e of this.ledger.entries) this.apply(e);
  }
  apply(e) {
    const d = e.data;
    if (e.kind === 'account') { this.accounts.set(d.account_id, d); this.by_email.set(d.email, d.account_id); }
    if (e.kind === 'session') this.sessions.set(d.token_sha256, d);
    if (e.kind === 'session-end') this.sessions.delete(d.token_sha256);
    if (e.kind === 'agent') this.agents.set(d.key_record.body.key_id, d);
    if (e.kind === 'checkpoint') (this.checkpoints.get(d.key_id) || this.checkpoints.set(d.key_id, []).get(d.key_id)).push(d);
  }
  record(kind, data) { const e = this.ledger.append(kind, data); this.apply(e); return e; }
  create_account({ email, password, display_name = null }) {
    email = String(email || '').trim().toLowerCase();
    if (!EMAIL.test(email)) throw new UserError('Enter a valid email address');
    if (typeof password !== 'string' || password.length < 12 || password.length > 1024) throw new UserError('Password: 12 to 1024 characters');
    if (this.by_email.has(email)) throw new UserError('An account with that email already exists', 409);
    const salt = random_bytes(16), hash = pbkdf2Sha256(enc.encode(password), salt, PBKDF2_ITERATIONS, 32);
    const account_id = 'acct_' + hex(random_bytes(12));
    const name = display_name ? String(display_name).trim().slice(0, 80) : email.split('@')[0];
    this.record('account', { account_id, email, display_name: name, kdf: { alg: 'PBKDF2-HMAC-SHA256', iterations: PBKDF2_ITERATIONS, salt_hex: hex(salt) }, password_hash_hex: hex(hash), created_at: new Date().toISOString(), providers: [] });
    return this.sign_in({ email, password });
  }
  sign_in({ email, password }) {
    const id = this.by_email.get(String(email || '').trim().toLowerCase()), a = id && this.accounts.get(id);
    const salt = a ? unhex(a.kdf.salt_hex) : new Uint8Array(16), want = a ? unhex(a.password_hash_hex) : new Uint8Array(32);
    const got = pbkdf2Sha256(enc.encode(String(password || '')), salt, a ? a.kdf.iterations : PBKDF2_ITERATIONS, 32);
    let diff = a ? 0 : 1; for (let i = 0; i < 32; i++) diff |= got[i] ^ want[i];
    if (diff) throw new UserError('Email or password is not right', 401);
    const token = 'pbs_' + hex(random_bytes(32));
    this.record('session', { token_sha256: hex(sha256(enc.encode(token))), account_id: a.account_id, created_at: new Date().toISOString() });
    return { token, account: this.public_account(a) };
  }
  sign_out(token) { const t = hex(sha256(enc.encode(String(token)))); if (this.sessions.has(t)) this.record('session-end', { token_sha256: t, at: new Date().toISOString() }); }
  account_for(token) { if (!token) return null; const s = this.sessions.get(hex(sha256(enc.encode(String(token))))); return s ? this.accounts.get(s.account_id) : null; }
  public_account(a) { return { account_id: a.account_id, display_name: a.display_name, created_at: a.created_at, agents: [...this.agents.values()].filter((x) => x.account_id === a.account_id).map((x) => x.key_record.body.key_id) }; }
  /* An agent joins an account by proving it: a checkpoint, signed with all three of the agent's keys, that covers a
     step whose action is "registry.bind" and whose input names this account. The server never sees a private key. */
  register_agent(account, { key_record, steps, checkpoints }) {
    if (!account) throw new UserError('Sign in first', 401);
    const kr = verify_key_record(key_record); if (!kr.ok) throw new UserError('Key record refused: ' + kr.why.join('; '), 422);
    const key_id = key_record.body.key_id, existing = this.agents.get(key_id);
    if (existing && existing.account_id !== account.account_id) throw new UserError('That key is registered under another account', 409);
    if (!Array.isArray(steps) || !Array.isArray(checkpoints) || !checkpoints.length) throw new UserError('Send the agent steps and checkpoints, including the registry.bind step', 422);
    const bind = steps.find((e) => e && e.envelope && e.envelope.payload && e.envelope.payload.body && e.envelope.payload.body.action === 'registry.bind' && e.envelope.payload.body.input && e.envelope.payload.body.input.account_id === account.account_id);
    if (!bind) throw new UserError('No signed registry.bind step names this account', 422);
    const cp = checkpoints.find((c) => c && c.body && c.body.covers && c.body.covers.to_seq >= bind.seq);
    if (!cp) throw new UserError('No checkpoint covers the registry.bind step', 422);
    const v = verify_checkpoint(cp, key_record, steps); if (!v.ok) throw new UserError('Checkpoint refused: ' + v.why.join('; '), 422);
    if (!existing) this.record('agent', { account_id: account.account_id, account_name: account.display_name, key_record: as_json(key_record), bound_by_checkpoint_sha256: cp.digests.sha256, registered_at: new Date().toISOString() });
    const added = this.add_checkpoints(key_id, checkpoints, steps);
    return { key_id, agent_id: key_record.body.agent_id, account: this.public_account(account), checkpoints_added: added, verified: kr.why };
  }
  add_checkpoints(key_id, checkpoints, steps) {
    const a = this.agents.get(key_id); if (!a) throw new UserError('Unknown agent key id', 404);
    const have = new Set((this.checkpoints.get(key_id) || []).map((c) => c.checkpoint.digests.sha256)); let added = 0;
    for (const cp of checkpoints) {
      if (!cp || !cp.digests || have.has(cp.digests.sha256)) continue;
      const v = verify_checkpoint(cp, a.key_record, steps || null); if (!v.ok) throw new UserError('Checkpoint ' + (cp.body && cp.body.checkpoint_seq) + ' refused: ' + v.why.join('; '), 422);
      this.record('checkpoint', { key_id, checkpoint: as_json(cp), steps_checked: !!steps, received_at: new Date().toISOString() }); have.add(cp.digests.sha256); added++;
    }
    return added;
  }
  lookup(q) {
    q = String(q || '').trim(); if (!q) return [];
    return [...this.agents.values()].filter((a) => a.key_record.body.key_id === q.toLowerCase() || a.key_record.body.agent_id === q || a.account_name === q)
      .map((a) => ({ key_record: a.key_record, account_name: a.account_name, registered_at: a.registered_at, checkpoints: (this.checkpoints.get(a.key_record.body.key_id) || []).length, verified: verify_key_record(a.key_record) }));
  }
  directory() { return { schema: 'ProofBundleAgentRegistry/v1', generated_at: new Date().toISOString(), ledger: this.ledger.verify(), agents: [...this.agents.values()].map((a) => a.key_record) }; }
}
export class UserError extends Error { constructor(m, status = 400) { super(m); this.status = status; } }
