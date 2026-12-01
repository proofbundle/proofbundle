#!/usr/bin/env node
// 2026-12-01_pb-bus-submit-and-wait.mjs, written by claude-opus-5-5 (swarm-hold lane) on 2026-12-01. Built and tested; not installed.
// The agent side of the hold: an action is proposed to the browser verifier BEFORE it runs, and runs only on VERIFIED.
//   1. seal the proposed action (tool, input, cwd, digests of the files it names) as a PB-AGENT-1 envelope from this agent:
//      payload encrypted to <bus>/verifier.json x25519_public_hex (x25519-hkdf-sha256-chacha20poly1305-v1, AAD = kx_salt), signed
//      Ed25519 over canonical_json(envelope with signature null); lineage: first prev_hash 'genesis' seq 0, next prev_hash =
//      hex sha256(canonical_json(previous accepted envelope incl. signature)), seq + 1 (same rule as agent/envelope.mjs and
//      pb_verifier.classify). recipients = [this agent's own id]: classify() requires every recipient to be a registered agent
//      and the verifier has no agent id; the payload is readable only with the verifier's X25519 key.
//   2. write it to <bus>/outbox/ atomically (written whole under <bus>/staging/<agent>/, then hard-linked into outbox/; nothing
//      is overwritten; the staging copy stays);
//   3. wait with fs.watch on <bus>/verdicts/ (no polling) up to the timeout for the PB-VERDICT-1 naming this envelope's hash;
//   4. verify that verdict's Ed25519 (custody) and ML-DSA-65 signatures against verifier.json, whose own two signatures are
//      verified and whose keys are pinned at first use in this agent's state; check envelope hash, sender, seq, plaintext
//      SHA-256 and the link to the previous verdict file;
//   5. exit 0 only on VERIFIED.
// Exit codes: 0 VERIFIED · 2 usage/configuration · 3 NO_VERDICT (timeout) · 4 any other verifier outcome · 5 VERDICT_UNVERIFIABLE
//             · 6 NO_VERIFIER / VERIFIER_INVALID / VERIFIER_CHANGED · 7 SUBMIT_ERROR.
// Keys: the agent holds its own seed in the pb-act layout <home>/keys/<agent>/ed25519.seed (+ mldsa65.seed, as pb-act keygen
// writes them; home = PB_ACT_HOME or ~/.proofbundle/pb-act, so an existing pb-act agent key is used as is). The browser learns only
// the public key: `register-request` writes <bus>/registrations/<agent>__<session>.json (PB-AGENT-REGISTRATION-1, state packet
// signed by the agent key exactly as register_agent() signs one), and the operator picks that file in the client
// (pb_verifier.register_from_file / register_agent_public).
// State and own ledger: <home>/bus-submit/<agent>/state.sqlite (append-only tables; the write transaction is the per-agent lock).
// Crypto: the repository's from-scratch modules (PB_REPO, default ~/src/proofbundle): ed25519, ml-dsa-65, x25519, hkdf,
// chacha20-poly1305, sha256, sha3-384, blake3. No node:crypto, no network, no server, nothing left running.
//   node 2026-12-01_pb-bus-submit-and-wait.mjs keygen --agent ID [--home DIR]
//   node 2026-12-01_pb-bus-submit-and-wait.mjs register-request --agent ID --session S --bus DIR [--home DIR] [--model M] [--provider P]
//   node 2026-12-01_pb-bus-submit-and-wait.mjs submit --agent ID --bus DIR [--home DIR] [--timeout SECONDS] [--action-file F]   (else JSON on stdin)
//   node 2026-12-01_pb-bus-submit-and-wait.mjs status --agent ID --bus DIR [--home DIR]
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { DatabaseSync } from 'node:sqlite'; import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = process.env.PB_REPO || path.join(os.homedir(), 'src', 'proofbundle');
const imp = p => import(pathToFileURL(path.join(REPO, p)).href);
const ed = await imp('crypto/ed25519.mjs');
const { mldsaVerify } = await imp('crypto/mldsa.mjs');
const { x25519Keygen, x25519Shared } = await imp('crypto/x25519.mjs');
const { hkdfSha256 } = await imp('crypto/hkdf.mjs');
const { chacha20poly1305Seal } = await imp('crypto/chacha20-poly1305.mjs');
const { sha256 } = await imp('crypto/sha256.mjs');
const { sha3_384 } = await imp('crypto/keccak.mjs');
const { blake3 } = await imp('crypto/blake3.mjs');

export const KX = 'x25519-hkdf-sha256-chacha20poly1305-v1', SPKI_ED = '302a300506032b6570032100', ML = 'ML-DSA-65';
export const ADVANCING = new Set(['VERIFIED', 'RECIPIENT_UNREGISTERED', 'DECRYPT_FAILED']); // outcomes after which the verifier's lineage for this agent has advanced
export const EXIT = { VERIFIED: 0, USAGE: 2, NO_VERDICT: 3, OUTCOME: 4, VERDICT_UNVERIFIABLE: 5, VERIFIER: 6, SUBMIT_ERROR: 7 };
const te = new TextEncoder();
const hex = b => Buffer.from(b).toString('hex'), unhex = s => new Uint8Array(Buffer.from(s, 'hex'));
const b64u = b => Buffer.from(b).toString('base64url'), unb64u = s => new Uint8Array(Buffer.from(String(s), 'base64url'));
const rand = n => { const b = new Uint8Array(n); globalThis.crypto.getRandomValues(b); return b; };
const shaHex = b => hex(sha256(b instanceof Uint8Array ? b : te.encode(b)));
const LONE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
// RFC 8785 canonical JSON over JSON-shaped values (what pb_verifier recomputes with canonical_json after parsing the file)
export function canon(v) {
  if (v === null) return 'null'; if (v === true) return 'true'; if (v === false) return 'false';
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new RangeError('non-finite number'); return Object.is(v, -0) ? '0' : String(v); }
  if (typeof v === 'string') { if (LONE.test(v)) throw new RangeError('unpaired surrogate'); return JSON.stringify(v); }
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (typeof v === 'object') return '{' + Object.keys(v).sort().map(k => { if (LONE.test(k)) throw new RangeError('unpaired surrogate in key'); return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
  throw new TypeError('not a JSON value: ' + typeof v);
}
const jsonShape = v => JSON.parse(JSON.stringify(v === undefined ? null : v));
export const envelopeHash = env => shaHex(canon(env));

const AGENT_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/, SESSION_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/;
export const defaultHome = () => process.env.PB_ACT_HOME || path.join(os.homedir(), '.proofbundle', 'pb-act');
function keyDir(home, agent) { if (!AGENT_RE.test(agent || '')) throw new UsageError('agent id must match ' + AGENT_RE.source + ' (pb-act rule)'); return path.join(home, 'keys', agent); }
class UsageError extends Error {}
export function keygen({ home = defaultHome(), agent }) {
  const d = keyDir(home, agent), f = path.join(d, 'ed25519.seed');
  if (fs.existsSync(f)) return { state: 'keys already exist; nothing overwritten', dir: d, ...publicOf(loadSeed(home, agent)) };
  fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  fs.writeFileSync(f, hex(rand(32)) + '\n', { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(path.join(d, 'mldsa65.seed'), hex(rand(32)) + '\n', { mode: 0o600, flag: 'wx' });
  return { state: 'generated (pb-act layout: ed25519.seed, mldsa65.seed, mode 0600)', dir: d, ...publicOf(loadSeed(home, agent)) };
}
function loadSeed(home, agent) {
  const f = path.join(keyDir(home, agent), 'ed25519.seed');
  if (!fs.existsSync(f)) throw new UsageError('no key for ' + agent + ' at ' + f + '; run keygen (or pb-act keygen) first');
  const seed = unhex(fs.readFileSync(f, 'utf8').trim()); if (seed.length !== 32) throw new UsageError('ed25519.seed is not 32 bytes of hex');
  return seed;
}
function publicOf(seed) { const pub = ed.keyPairFromSeed(seed).publicKey, spki = SPKI_ED + hex(pub); return { public_key_raw_b64u: b64u(pub), fingerprint_sha256: shaHex(pub), spki_hex: spki, key_fingerprint: shaHex(unhex(spki)).slice(0, 32) }; }

// the request the operator imports in the client: identity + state packet signed exactly as register_agent() signs one
export function registrationRequest({ home = defaultHome(), agent, session, model = null, provider = null }) {
  if (!SESSION_RE.test(session || '')) throw new UsageError('--session must match ' + SESSION_RE.source);
  const seed = loadSeed(home, agent), p = publicOf(seed), at = new Date().toISOString();
  const body = { schema: 'ProofBundleAgentStatePacket/v1', agent_id: agent, session_id: session, model, provider, registered_at: at, public_key_raw_b64u: p.public_key_raw_b64u, metadata_basis: 'Supplied by the agent process in a PB-AGENT-REGISTRATION-1 request', continuity_evidence: null };
  const state_packet = { body, digest_alg: 'SHA3-384', signature_algorithm: 'Ed25519', signature_b64u: b64u(ed.sign(sha3_384(te.encode(canon(body))), seed)) };
  return { version: 'PB-AGENT-REGISTRATION-1', identity: { id: agent, session_id: session, algorithm: 'Ed25519', public_key_raw_b64u: p.public_key_raw_b64u, fingerprint_sha256: p.fingerprint_sha256, registered_at: at }, state_packet, key_custody: 'seed held by the agent process in ' + path.join(keyDir(home, agent), 'ed25519.seed') + '; never sent' };
}
export function writeRegistrationRequest(opts) {
  const req = registrationRequest(opts), dir = path.join(opts.bus, 'registrations'), file = path.join(dir, opts.agent + '__' + opts.session + '.json');
  fs.mkdirSync(dir, { recursive: true }); const text = JSON.stringify(req, null, 1) + '\n'; fs.writeFileSync(file, text, { flag: 'wx' });
  return { file, sha256: shaHex(text), request_sha256: shaHex(canon(req)), fingerprint_sha256: req.identity.fingerprint_sha256 };
}

// digests of the files an action names (pb-act's three digests), capped so a hook does not stall on a huge file
const PATH_KEYS = ['file_path', 'notebook_path', 'path', 'source', 'destination', 'target'];
export function fileDigests(input, cwd, maxBytes = Number(process.env.PB_HASH_MAX_BYTES || 16 * 1024 * 1024)) {
  const names = [];
  if (input && typeof input === 'object') { for (const k of PATH_KEYS) if (typeof input[k] === 'string') names.push(input[k]); if (Array.isArray(input.paths)) for (const p of input.paths) if (typeof p === 'string') names.push(p); }
  return [...new Set(names)].map(n => {
    const p = path.resolve(cwd || process.cwd(), n.replace(/^~(?=\/|$)/, os.homedir()));
    try { const st = fs.statSync(p);
      if (!st.isFile()) return { path: p, exists: true, kind: st.isDirectory() ? 'directory' : 'other' };
      if (st.size > maxBytes) return { path: p, exists: true, kind: 'file', bytes: st.size, digests: null, note: 'larger than ' + maxBytes + ' bytes; not hashed before the action' };
      const b = fs.readFileSync(p); return { path: p, exists: true, kind: 'file', bytes: b.length, sha256: hex(sha256(b)), sha3_384: hex(sha3_384(b)), blake3: hex(blake3(b)) };
    } catch (e) { return { path: p, exists: false, error: e.code || String(e.message).slice(0, 80) }; }
  });
}

// verifier.json: both self-signatures, then the pin
export function readVerifier(bus) {
  const f = path.join(bus, 'verifier.json'); if (!fs.existsSync(f)) return { outcome: 'NO_VERIFIER', reasons: ['no verifier.json in ' + bus + ' (the browser verifier has not published to this folder)'] };
  let doc; try { doc = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return { outcome: 'VERIFIER_INVALID', reasons: ['verifier.json is not JSON'] }; }
  const { signatures, ...body } = doc, msg = te.encode('PB-VERIFIER-1\0' + canon(body)), bad = [];
  try {
    if (doc.version !== 'PB-VERIFIER-1' || doc.kx !== KX || doc.mldsa_parameter !== ML) bad.push('version/kx/mldsa_parameter');
    if (signatures?.ed25519?.public_key_raw_b64u !== doc.ed25519_custody_public_key_raw_b64u) bad.push('Ed25519 signer is not the custody key named in the file');
    if (!ed.verify(unb64u(signatures.ed25519.signature_b64u), msg, unb64u(doc.ed25519_custody_public_key_raw_b64u))) bad.push('Ed25519 self-signature fails');
    if (!mldsaVerify(unb64u(doc.mldsa65_public_b64u), msg, unb64u(signatures.mldsa65.signature_b64u), ML, {})) bad.push('ML-DSA-65 self-signature fails');
    if (!/^[0-9a-f]{64}$/.test(doc.x25519_public_hex || '')) bad.push('x25519_public_hex');
  } catch (e) { bad.push('verifier.json check threw: ' + e.message); }
  if (bad.length) return { outcome: 'VERIFIER_INVALID', reasons: bad };
  const keys = { ed25519_custody_public_key_raw_b64u: doc.ed25519_custody_public_key_raw_b64u, mldsa65_public_b64u: doc.mldsa65_public_b64u, x25519_public_hex: doc.x25519_public_hex };
  return { outcome: 'OK', doc, keys, verifier_id: shaHex(canon(keys)) };
}

// verdict checks: both signatures under the pinned keys, binding to this envelope, link to the previous verdict file
export function checkVerdict(rec, v, expect, vdir) {
  const problems = []; let chain = 'not checked';
  try {
    const { signatures, ...body } = rec, msg = te.encode('PB-VERDICT-1\0' + canon(body));
    if (rec.version !== 'PB-VERDICT-1' || signatures?.domain !== 'PB-VERDICT-1') problems.push('not a PB-VERDICT-1 record');
    if (signatures?.ed25519?.public_key_raw_b64u !== v.keys.ed25519_custody_public_key_raw_b64u) problems.push('Ed25519 signer is not the pinned custody key');
    else if (!ed.verify(unb64u(signatures.ed25519.signature_b64u), msg, unb64u(v.keys.ed25519_custody_public_key_raw_b64u))) problems.push('Ed25519 signature fails');
    const mlpub = unb64u(v.keys.mldsa65_public_b64u);
    if (signatures?.mldsa65?.public_key_sha256 !== shaHex(mlpub)) problems.push('ML-DSA-65 key is not the pinned key');
    else if (!mldsaVerify(mlpub, msg, unb64u(signatures.mldsa65.signature_b64u), ML, {})) problems.push('ML-DSA-65 signature fails');
    if (rec.verifier_x25519_public_hex !== v.keys.x25519_public_hex) problems.push('verdict names another verifier X25519 key');
    if (rec.envelope_hash !== expect.envelope_hash) problems.push('envelope_hash differs');
    if (rec.from !== expect.agent) problems.push('from differs');
    if (rec.envelope_seq !== expect.seq) problems.push('envelope_seq differs');
    if (rec.outcome === 'VERIFIED' && expect.plaintext_sha256 && rec.plaintext_sha256 !== expect.plaintext_sha256) problems.push('plaintext_sha256 differs from the action this agent sealed');
    if (rec.seq === 0) chain = rec.prev_hash === 'genesis' ? 'seq 0, prev genesis' : 'seq 0 without genesis';
    else { const pf = path.join(vdir, (rec.seq - 1) + '.json');
      if (!fs.existsSync(pf)) chain = 'previous verdict file absent';
      else { const ph = shaHex(canon(JSON.parse(fs.readFileSync(pf, 'utf8')))); chain = ph === rec.prev_hash ? 'links to verdicts/' + (rec.seq - 1) + '.json' : 'BREAK: prev_hash is not sha256(canonical(verdicts/' + (rec.seq - 1) + '.json))'; } }
    if (chain.startsWith('BREAK') || chain === 'seq 0 without genesis') problems.push(chain);
  } catch (e) { problems.push('verdict check threw: ' + e.message); }
  return { ok: problems.length === 0, problems, chain };
}

function openState(home, agent) {
  const d = path.join(home, 'bus-submit', agent); fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(d, 'state.sqlite'));
  db.exec(`create table if not exists pins(what text primary key, value text not null, pinned_at text not null);
create table if not exists submissions(id integer primary key, verifier_id text not null, bus text not null, envelope_seq integer not null, prev_hash text not null, envelope_hash text not null unique, plaintext_sha256 text not null, outbox_file text not null, verdicts_before integer not null, tool text, harness text, submitted_at text not null, test_tamper text);
create table if not exists outcomes(id integer primary key, envelope_hash text not null, outcome text not null, verdict_seq integer, verdict_file text, verdict_sha256 text, signatures_ok integer, chain text, reasons_json text, recorded_at text not null);
create trigger if not exists pins_no_update before update on pins begin select raise(abort,'append-only'); end;
create trigger if not exists pins_no_delete before delete on pins begin select raise(abort,'append-only'); end;
create trigger if not exists sub_no_update before update on submissions begin select raise(abort,'append-only'); end;
create trigger if not exists sub_no_delete before delete on submissions begin select raise(abort,'append-only'); end;
create trigger if not exists out_no_update before update on outcomes begin select raise(abort,'append-only'); end;
create trigger if not exists out_no_delete before delete on outcomes begin select raise(abort,'append-only'); end;`);
  return db;
}
const verdictNames = vdir => (fs.existsSync(vdir) ? fs.readdirSync(vdir) : []).filter(n => /^(0|[1-9]\d*)\.json$/.test(n));
function findVerdict(vdir, envelope_hash, from) {
  for (const n of verdictNames(vdir).map(n => Number(n.slice(0, -5))).filter(s => s >= from).sort((a, b) => a - b)) {
    try { const text = fs.readFileSync(path.join(vdir, n + '.json'), 'utf8'), rec = JSON.parse(text); if (rec.envelope_hash === envelope_hash) return { rec, text, file: path.join(vdir, n + '.json') }; } catch {}
  }
  return null;
}
// next (seq, prev_hash): after the newest own submission that advanced the verifier's lineage or is still undetermined
function nextLineage(db, v, bus) {
  const vdir = path.join(bus, 'verdicts'), subs = db.prepare('select * from submissions where verifier_id=? order by id').all(v.verifier_id);
  let tip = null; const resolved = [];
  for (const s of subs) {
    let o = db.prepare('select outcome from outcomes where envelope_hash=? order by id desc limit 1').get(s.envelope_hash)?.outcome;
    if (!o || o === 'NO_VERDICT') {
      const f = findVerdict(path.join(s.bus, 'verdicts'), s.envelope_hash, s.verdicts_before);
      if (f) { const c = checkVerdict(f.rec, v, { envelope_hash: s.envelope_hash, agent: f.rec.from, seq: s.envelope_seq, plaintext_sha256: s.plaintext_sha256 }, path.join(s.bus, 'verdicts'));
        o = c.ok ? f.rec.outcome : 'VERDICT_UNVERIFIABLE';
        db.prepare('insert into outcomes(envelope_hash,outcome,verdict_seq,verdict_file,verdict_sha256,signatures_ok,chain,reasons_json,recorded_at) values(?,?,?,?,?,?,?,?,?)').run(s.envelope_hash, o, f.rec.seq, f.file, shaHex(f.text), c.ok ? 1 : 0, c.chain, JSON.stringify(['determined after this agent stopped waiting; the action was not taken', ...(f.rec.reasons || []), ...c.problems]), new Date().toISOString());
        resolved.push({ envelope_seq: s.envelope_seq, outcome: o }); }
      else o = null; // still undetermined: the verifier will take it in seq order, so the next envelope chains after it
    }
    if (o === null || ADVANCING.has(o)) tip = s;
  }
  return { seq: tip ? tip.envelope_seq + 1 : 0, prev_hash: tip ? tip.envelope_hash : 'genesis', late_determinations: resolved };
}

export async function submitAndWait({ bus, agent, home = defaultHome(), timeoutMs = 30000, harness = 'cli', tool = null, input = null, cwd = process.cwd(), context = null, testTamper = null }) {
  const t0 = Date.now(), R = (outcome, extra = {}) => ({ result: 'PB-BUS-SUBMIT-1', outcome, exit_code: outcome === 'VERIFIED' ? EXIT.VERIFIED : outcome === 'NO_VERDICT' ? EXIT.NO_VERDICT : outcome === 'VERDICT_UNVERIFIABLE' ? EXIT.VERDICT_UNVERIFIABLE : ['NO_VERIFIER', 'VERIFIER_INVALID', 'VERIFIER_CHANGED'].includes(outcome) ? EXIT.VERIFIER : outcome === 'SUBMIT_ERROR' ? EXIT.SUBMIT_ERROR : EXIT.OUTCOME, agent, bus, elapsed_ms: Date.now() - t0, ...extra });
  if (!bus || !fs.existsSync(bus)) return { ...R('NO_VERIFIER', { reasons: ['bus folder ' + bus + ' does not exist'] }) };
  bus = fs.realpathSync(bus);
  let seed; try { seed = loadSeed(home, agent); } catch (e) { return R('SUBMIT_ERROR', { reasons: [e.message] }); }
  const v = readVerifier(bus); if (v.outcome !== 'OK') return R(v.outcome, { reasons: v.reasons });
  const db = openState(home, agent); db.exec('pragma busy_timeout = ' + Math.max(60000, 2 * timeoutMs));
  db.exec('begin immediate');
  let watcher = null, timer = null;
  try {
    const pinKey = 'verifier:' + bus, pin = db.prepare('select value from pins where what=?').get(pinKey);
    if (!pin) db.prepare('insert into pins values(?,?,?)').run(pinKey, v.verifier_id, new Date().toISOString());
    else if (pin.value !== v.verifier_id) { db.exec('commit'); return R('VERIFIER_CHANGED', { reasons: ['verifier.json in ' + bus + ' holds keys ' + v.verifier_id.slice(0, 16) + '…, not the keys this agent pinned at first use (' + pin.value.slice(0, 16) + '…); refusing'] }); }
    const lin = nextLineage(db, v, bus), p = publicOf(seed);
    const proposal = jsonShape({ schema: 'PB-ACTION-PROPOSAL-1', harness, tool, input, cwd, files: fileDigests(input, cwd), context, agent_id: agent, host: os.hostname(), pid: process.pid, proposed_at: new Date().toISOString() });
    const plaintext = te.encode(canon(proposal)), plaintext_sha256 = shaHex(plaintext);
    const eph = x25519Keygen(rand(32)), shared = x25519Shared(eph.privateKey, unhex(v.keys.x25519_public_hex));
    if (shared.every(x => x === 0)) throw new Error('low-order verifier key');
    const salt = rand(32), nonce = rand(12), key = hkdfSha256(shared, 32, salt, te.encode(KX)), s = chacha20poly1305Seal(key, nonce, plaintext, salt);
    const env = { version: 'PB-AGENT-1', seq: lin.seq, prev_hash: lin.prev_hash, merkle_root: null, timestamp: new Date().toISOString(), from: { agent_id: agent, pubkey: p.spki_hex, key_fingerprint: p.key_fingerprint }, payload_type: 'action-proposal',
      payload: { encoding: 'canonical-json', encrypted: true, kx: KX, ciphertext: hex(Buffer.concat([Buffer.from(s.ciphertext), Buffer.from(s.tag)])), encapsulated_key: hex(eph.publicKey), nonce: hex(nonce), kx_salt: hex(salt), body: null }, prediction: null, signature: null, recipients: [agent] };
    env.signature = hex(ed.sign(te.encode(canon(env)), seed));
    if (testTamper === 'ciphertext') env.payload.ciphertext = (env.payload.ciphertext[0] === '0' ? '1' : '0') + env.payload.ciphertext.slice(1);   // test only: changed after signing
    else if (testTamper === 'signature') env.signature = (env.signature[0] === '0' ? '1' : '0') + env.signature.slice(1);
    else if (testTamper) throw new UsageError('--test-tamper is ciphertext or signature');
    const eh = envelopeHash(env), name = agent + '-' + env.seq + '-' + eh.slice(0, 16) + '.json', text = JSON.stringify(env) + '\n';
    const vdir = path.join(bus, 'verdicts'), odir = path.join(bus, 'outbox'), sdir = path.join(bus, 'staging', agent);
    for (const d of [vdir, odir, sdir]) fs.mkdirSync(d, { recursive: true });
    const before = verdictNames(vdir).length;
    db.prepare('insert into submissions(verifier_id,bus,envelope_seq,prev_hash,envelope_hash,plaintext_sha256,outbox_file,verdicts_before,tool,harness,submitted_at,test_tamper) values(?,?,?,?,?,?,?,?,?,?,?,?)').run(v.verifier_id, bus, env.seq, env.prev_hash, eh, plaintext_sha256, path.join(odir, name), before, tool, harness, new Date().toISOString(), testTamper);
    const expect = { envelope_hash: eh, agent, seq: env.seq, plaintext_sha256 };
    const got = await new Promise((resolve, reject) => {
      let done = false;
      const consider = n => { if (done || !/^(0|[1-9]\d*)\.json$/.test(n) || Number(n.slice(0, -5)) < before) return;
        let t, rec; try { t = fs.readFileSync(path.join(vdir, n), 'utf8'); rec = JSON.parse(t); } catch { return; } // not yet whole: the next event re-reads it
        if (rec.envelope_hash !== eh) return; done = true; resolve({ rec, text: t, file: path.join(vdir, n) }); };
      const scan = () => { for (const n of verdictNames(vdir)) consider(n); };
      try { watcher = fs.watch(vdir, (_e, n) => { if (n) consider(String(n)); else scan(); }); } catch (e) { reject(e); return; }
      timer = setTimeout(() => { scan(); if (!done) { done = true; resolve(null); } }, timeoutMs);
      const st = path.join(sdir, name); fs.writeFileSync(st, text, { flag: 'wx' });
      try { fs.linkSync(st, path.join(odir, name)); } catch (e) { if (e.code === 'EEXIST') { reject(new Error('outbox/' + name + ' already exists')); return; } fs.writeFileSync(path.join(odir, name), text, { flag: 'wx' }); }
      scan();
    });
    const base = { seq: env.seq, prev_hash: env.prev_hash, envelope_hash: eh, plaintext_sha256, outbox_file: path.join(odir, name), late_determinations: lin.late_determinations, test_tamper: testTamper };
    if (!got) { db.prepare('insert into outcomes(envelope_hash,outcome,reasons_json,recorded_at) values(?,?,?,?)').run(eh, 'NO_VERDICT', JSON.stringify(['no verdict within ' + timeoutMs + ' ms; envelope left in outbox/']), new Date().toISOString()); db.exec('commit');
      return R('NO_VERDICT', { ...base, reasons: ['no verdict naming envelope ' + eh.slice(0, 16) + '… within ' + timeoutMs + ' ms; the envelope stays in outbox/ and the action is not taken'] }); }
    const c = checkVerdict(got.rec, v, expect, vdir), outcome = c.ok ? got.rec.outcome : 'VERDICT_UNVERIFIABLE';
    db.prepare('insert into outcomes(envelope_hash,outcome,verdict_seq,verdict_file,verdict_sha256,signatures_ok,chain,reasons_json,recorded_at) values(?,?,?,?,?,?,?,?,?)').run(eh, outcome, got.rec.seq, got.file, shaHex(got.text), c.ok ? 1 : 0, c.chain, JSON.stringify([...(got.rec.reasons || []), ...c.problems]), new Date().toISOString());
    db.exec('commit');
    return R(outcome, { ...base, verdict_file: got.file, verdict_seq: got.rec.seq, verdict_outcome: got.rec.outcome, verdict_sha256: shaHex(got.text), verdict_checks: { ed25519_and_mldsa65_verified: c.ok, problems: c.problems, chain: c.chain }, reasons: got.rec.reasons || [] });
  } catch (e) {
    try { db.exec('rollback'); } catch {}
    if (e instanceof UsageError) throw e;
    return R('SUBMIT_ERROR', { reasons: [String(e.stack || e.message).slice(0, 600)] });
  } finally { if (watcher) watcher.close(); if (timer) clearTimeout(timer); db.close(); }
}

function args(argv) { const o = {}; for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const k = argv[i].slice(2); o[k] = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : true; } return o; }
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2], o = args(process.argv.slice(3)), home = o.home || defaultHome(), say = s => process.stderr.write('[pb-bus-submit ' + (o.agent || '?') + '] ' + s + '\n');
  try {
    if (cmd === 'keygen') { const r = keygen({ home, agent: o.agent }); say(r.state + ' · ' + r.dir + ' · key fingerprint ' + r.fingerprint_sha256); console.log(JSON.stringify(r)); }
    else if (cmd === 'register-request') { if (!o.bus) throw new UsageError('--bus DIR'); const r = writeRegistrationRequest({ home, agent: o.agent, session: o.session, bus: o.bus, model: o.model || null, provider: o.provider || null }); say('registration request written ' + r.file + ' · sha256 ' + r.sha256 + ' · key fingerprint ' + r.fingerprint_sha256 + ' · the operator registers it in the client'); console.log(JSON.stringify(r)); }
    else if (cmd === 'submit') {
      const a = JSON.parse(o['action-file'] ? fs.readFileSync(o['action-file'], 'utf8') : fs.readFileSync(0, 'utf8'));
      const r = await submitAndWait({ bus: o.bus, agent: o.agent, home, timeoutMs: Number(o.timeout || 30) * 1000, harness: a.harness || 'cli', tool: a.tool ?? null, input: a.input ?? null, cwd: a.cwd || process.cwd(), context: a.context ?? null, testTamper: o['test-tamper'] || null });
      say(r.outcome + ' · seq ' + r.seq + ' · envelope ' + String(r.envelope_hash || '').slice(0, 16) + '… · ' + r.elapsed_ms + ' ms' + (r.verdict_seq !== undefined ? ' · verdict ' + r.verdict_seq + ' signatures ' + (r.verdict_checks.ed25519_and_mldsa65_verified ? 'Ed25519+ML-DSA-65 verified' : 'NOT verified: ' + r.verdict_checks.problems.join('; ')) + ' · chain ' + r.verdict_checks.chain : '') + (r.reasons?.length ? ' · ' + r.reasons.slice(-1)[0] : ''));
      console.log(JSON.stringify(r)); process.exitCode = r.exit_code;
    }
    else if (cmd === 'status') { const v = readVerifier(fs.realpathSync(o.bus)); if (v.outcome !== 'OK') { say(v.outcome + ' ' + v.reasons.join('; ')); process.exitCode = EXIT.VERIFIER; } else { const db = openState(home, o.agent); db.exec('begin immediate'); const n = nextLineage(db, v, fs.realpathSync(o.bus)); db.exec('commit'); const rows = db.prepare('select s.envelope_seq, s.envelope_hash, s.tool, o.outcome from submissions s left join outcomes o using(envelope_hash) order by s.id, o.id').all(); console.log(JSON.stringify({ verifier_id: v.verifier_id, next: n, submissions: rows })); } }
    else { process.stderr.write(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).join('\n') + '\n'); process.exitCode = EXIT.USAGE; }
  } catch (e) { say((e instanceof UsageError ? 'usage: ' : 'error: ') + e.message); process.exitCode = e instanceof UsageError ? EXIT.USAGE : EXIT.SUBMIT_ERROR; }
}
