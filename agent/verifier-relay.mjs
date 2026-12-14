// Verifier-governed agent relay and evidence ledger for ProofBundle.
//
// One verifier authority registers agents, custodies key material, decrypts and
// adjudicates submitted payloads, signs typed decisions, maintains incremental
// SHA-256 and BLAKE3 Merkle roots, and delivers per-recipient sealed envelopes.
// No daemon is required: state lives in SQLite under BEGIN IMMEDIATE
// transactions, so the CLI, swarm workers, and optional endpoints share one
// contract. Private key bytes never enter model prompts or ledger records.
//
// Signature policy: dual post-quantum (ML-DSA-65 FIPS 204 + SLH-DSA-SHA2-128f
// FIPS 205) is mandatory for all new identities, envelopes, verdicts, and
// acknowledgements. Ed25519 is deprecated and accepted only when the caller
// explicitly passes allowLegacyEd25519 for historical record verification.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mlkemKeygen, mlkemEncapsulate, mlkemDecapsulate } from '../crypto/mlkem.mjs';
import { mldsaKeygen, mldsaSign, mldsaVerify } from '../crypto/mldsa.mjs';
import { keygen as slhKeygen, signFips as slhSign, verifyFips as slhVerify } from '../crypto/slh-dsa.mjs';
import { keyPairFromSeed, sign as edSign, verify as edVerify } from '../crypto/ed25519.mjs';
import { chacha20poly1305Seal, chacha20poly1305Open } from '../crypto/chacha20-poly1305.mjs';
import { hkdfSha256 } from '../crypto/hkdf.mjs';
import { sha256, sha256hex } from '../crypto/sha256.mjs';
import { sha3_384 } from '../crypto/keccak.mjs';
import { blake3 } from '../crypto/blake3.mjs';
import { randomBytes, randomUUID } from '../crypto/random.mjs';
import { canonicalizeObject } from '../src/canonical/canonical-json.mjs';
import { stampDigests, serializeOts } from '../cli/ots.mjs';
import { sealClientReceipt, verifyClientReceipt } from './client-verifier.mjs';

export const RELAY_SCHEMA = 'PB-VERIFIER-RELAY-2';
export const VERDICT_SCHEMA = 'PB-VERDICT-2';
export const RELAY_SCHEMA_V3 = 'PB-VERIFIER-RELAY-3';
export const VERDICT_SCHEMA_V3 = 'PB-VERDICT-3';
const HASH64_RE = /^[0-9a-f]{64}$/;
const schemasFor = (envelope) => envelope?.v === 3
  ? { relay: RELAY_SCHEMA_V3, verdict: VERDICT_SCHEMA_V3 }
  : { relay: RELAY_SCHEMA, verdict: VERDICT_SCHEMA };
export const SIGNATURE_SUITE = 'pqc-dual:ml-dsa-65+slh-dsa-sha2-128f';
export const DEFAULT_RELAY_DIR = process.env.PB_RELAY_DIR || 'proofbundle-relay';
export const MAX_PAYLOAD_BYTES = 1024 * 1024;
export const ALLOWED_KINDS = new Set([
  'handshake', 'task', 'task-result', 'message', 'tool-event', 'memory-note', 'ack', 'genesis',
]);

// Mirrors proofbundle_safety_policy.json (non_weaponization_void_by_construct_20260508).
const VOID_PATTERNS = [
  /autonomous weapon/i, /weaponized drone/i, /kill[- ]chain/i,
  /targeting or engagement system/i, /chemical, biological, radiological, nuclear/i,
];

const utc = () => new Date().toISOString();
const hex = (bytes) => Buffer.from(bytes).toString('hex');
const unhex = (value, expected) => {
  const pattern = expected === undefined ? /^([0-9a-f]{2})*$/ : new RegExp(`^[0-9a-f]{${expected * 2}}$`);
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error('Invalid hex encoding');
  return Uint8Array.from(Buffer.from(value, 'hex'));
};
const enc = (value) => new TextEncoder().encode(value);
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(dir);
  requireValue(st.isDirectory() && !st.isSymbolicLink() && st.uid === process.getuid(), 'Relay directory rejected');
  fs.chmodSync(dir, 0o700);
}

function writeSecret(file, bytes) {
  const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.writeFileSync(fd, Buffer.from(bytes)); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
}

function readSecret(file, length) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const st = fs.fstatSync(fd);
    requireValue(st.isFile() && st.uid === process.getuid() && (st.mode & 0o777) === 0o600 && st.size === length,
      'Relay secret file rejected');
    return new Uint8Array(fs.readFileSync(fd));
  } finally { fs.closeSync(fd); }
}

function wipeKeys(keys) {
  keys.mldsaSeed?.fill(0); keys.mldsaPriv?.fill(0);
  keys.slhSeed?.fill(0); keys.slhPriv?.fill(0);
  keys.kemSeed?.fill(0); keys.kemPriv?.fill(0);
  keys.edSeed?.fill(0);
}

// Loads seeds from 0600 custody files for a single operation, then zeroes them.
function deriveKeys(dir, { legacyEd25519 = false } = {}) {
  const mldsaSeed = readSecret(path.join(dir, 'mldsa65.seed'), 32);
  const slhSeed = readSecret(path.join(dir, 'slhdsa128f.seed'), 48);
  const kemSeed = readSecret(path.join(dir, 'mlkem768.seed'), 64);
  const keys = { mldsaSeed, slhSeed, kemSeed };
  try {
    const pq = mldsaKeygen(mldsaSeed, 'ML-DSA-65');
    const slh = slhKeygen(slhSeed);
    const kem = mlkemKeygen(kemSeed, 'ML-KEM-768');
    keys.mldsaPriv = pq.privateKey; keys.mldsaPub = pq.publicKey;
    keys.slhPriv = slh.secretKey; keys.slhPub = slh.publicKey;
    keys.kemPriv = kem.decapsKey; keys.kemPub = kem.encapsKey;
    if (legacyEd25519 && fs.existsSync(path.join(dir, 'ed25519.seed'))) {
      keys.edSeed = readSecret(path.join(dir, 'ed25519.seed'), 32);
      keys.edPub = keyPairFromSeed(keys.edSeed).publicKey;
    }
    return keys;
  } catch (error) { wipeKeys(keys); throw error; }
}

function ensureKeys(dir, options = {}) {
  ensureDir(dir);
  const baseFiles = ['mldsa65.seed', 'slhdsa128f.seed', 'mlkem768.seed'];
  if (!baseFiles.every((f) => fs.existsSync(path.join(dir, f)))) {
    requireValue(!baseFiles.some((f) => fs.existsSync(path.join(dir, f))), 'Partial key directory requires manual recovery');
    writeSecret(path.join(dir, 'mldsa65.seed'), randomBytes(32));
    writeSecret(path.join(dir, 'slhdsa128f.seed'), randomBytes(48));
    writeSecret(path.join(dir, 'mlkem768.seed'), randomBytes(64));
  }
  if (!fs.existsSync(path.join(dir, 'mldsa87.seed'))) writeSecret(path.join(dir, 'mldsa87.seed'), randomBytes(32));
  const pub = deriveKeys(dir);
  try {
    return {
      suite: SIGNATURE_SUITE,
      mldsaPub: pub.mldsaPub, slhPub: pub.slhPub, kemPub: pub.kemPub,
      clientKeyPair(alg) {
        const seedFile = alg === 'ML-DSA-87' ? 'mldsa87.seed' : 'mldsa65.seed';
        const seed = readSecret(path.join(dir, seedFile), 32);
        try {
          const kp = mldsaKeygen(seed, alg);
          try {
            return {
              alg,
              pub: Buffer.from(kp.publicKey).toString('base64url'),
              priv: Buffer.from(kp.privateKey).toString('base64url'),
            };
          } finally { kp.publicKey.fill(0); kp.privateKey.fill(0); }
        } finally { seed.fill(0); }
      },
      signPqc(message) {
        const keys = deriveKeys(dir);
        try {
          return {
            mldsa65: hex(mldsaSign(keys.mldsaPriv, message, randomBytes(32), 'ML-DSA-65')),
            slhdsa128f: hex(slhSign(message, keys.slhPriv, { deterministic: false })),
          };
        } finally { wipeKeys(keys); }
      },
      decapsulate(ciphertext) {
        const keys = deriveKeys(dir);
        try { return mlkemDecapsulate(keys.kemPriv, ciphertext, 'ML-KEM-768'); }
        finally { wipeKeys(keys); }
      },
    };
  } finally { wipeKeys(pub); }
}

function verifyPqc(publicKeys, message, sig, { allowLegacyEd25519 = false, legacyEdPub = null } = {}) {
  if (!sig || typeof sig !== 'object') return false;
  if (sig.mldsa65 && sig.slhdsa128f) {
    try {
      return mldsaVerify(publicKeys.mldsaPub, message, unhex(sig.mldsa65, 3309), 'ML-DSA-65') &&
        slhVerify(unhex(sig.slhdsa128f, 17088), message, publicKeys.slhPub);
    } catch { return false; }
  }
  // Deprecated path: historical Ed25519-only records require explicit opt-in.
  if (allowLegacyEd25519 && legacyEdPub && sig.ed25519 && !sig.slhdsa128f) {
    try { return edVerify(unhex(sig.ed25519, 64), message, legacyEdPub); } catch { return false; }
  }
  return false;
}

function sealTo(kemPub, plaintext, aad) {
  const k = mlkemEncapsulate(kemPub, randomBytes(32), 'ML-KEM-768');
  const key = hkdfSha256(k.sharedSecret, 32, new Uint8Array(32), aad);
  try {
    const nonce = randomBytes(12);
    const sealed = chacha20poly1305Seal(key, nonce, plaintext, aad);
    return { kem: hex(k.ciphertext), nonce: hex(nonce), ct: hex(sealed.ciphertext), tag: hex(sealed.tag) };
  } finally { key.fill(0); k.sharedSecret.fill(0); }
}

function openSealed(decapsulate, sealed, aad) {
  const shared = decapsulate(unhex(sealed.kem, 1088));
  const key = hkdfSha256(shared, 32, new Uint8Array(32), aad);
  try {
    return chacha20poly1305Open(key, unhex(sealed.nonce, 12), unhex(sealed.ct), unhex(sealed.tag, 16), aad);
  } finally { key.fill(0); shared.fill(0); }
}

function digestsOf(bytes) {
  return { sha256: sha256hex(bytes), blake3: hex(blake3(bytes, 32)), sha3_384: hex(sha3_384(bytes)) };
}

// Incremental carry-stack Merkle tree: leaf = H(0x00 || digest), node = H(0x01 || left || right).
function merkleAppend(db, leafSha, leafBlake) {
  const get = db.prepare('SELECT sha256, blake3 FROM merkle_stack WHERE height = ?');
  const put = db.prepare('INSERT OR REPLACE INTO merkle_stack (height, sha256, blake3) VALUES (?, ?, ?)');
  const del = db.prepare('DELETE FROM merkle_stack WHERE height = ?');
  let s = unhex(leafSha, 32), b = unhex(leafBlake, 32), height = 0;
  while (true) {
    const row = get.get(height);
    if (!row) { put.run(height, hex(s), hex(b)); break; }
    s = sha256(concat(Uint8Array.of(1), unhex(row.sha256, 32), s));
    b = blake3(concat(Uint8Array.of(1), unhex(row.blake3, 32), b), 32);
    del.run(height);
    height += 1;
  }
}

function merkleTip(db) {
  const rows = db.prepare('SELECT height, sha256, blake3 FROM merkle_stack ORDER BY height DESC').all();
  if (!rows.length) return { sha256: sha256hex(new Uint8Array(0)), blake3: hex(blake3(new Uint8Array(0), 32)) };
  let s = unhex(rows[0].sha256, 32), b = unhex(rows[0].blake3, 32);
  for (let i = 1; i < rows.length; i++) {
    s = sha256(concat(Uint8Array.of(1), s, unhex(rows[i].sha256, 32)));
    b = blake3(concat(Uint8Array.of(1), b, unhex(rows[i].blake3, 32)), 32);
  }
  return { sha256: hex(s), blake3: hex(b) };
}

function tipRecord(db) {
  return db.prepare('SELECT seq, record_sha256 FROM ledger ORDER BY seq DESC LIMIT 1').get()
    ?? { seq: 0, record_sha256: '0'.repeat(64) };
}

function appendMemory(db, agentId, eventKind, role, body) {
  const prev = db.prepare('SELECT mem_seq, entry_sha256 FROM memory WHERE agent_id = ? ORDER BY mem_seq DESC LIMIT 1').get(agentId)
    ?? { mem_seq: 0, entry_sha256: '0'.repeat(64) };
  const created = utc();
  const bodyJson = JSON.stringify(body);
  const core = {
    agent_id: agentId, mem_seq: prev.mem_seq + 1, event_kind: eventKind, role,
    body_sha256: sha256hex(enc(bodyJson)), prev_sha256: prev.entry_sha256, created_utc: created,
  };
  const entrySha = sha256hex(canonicalizeObject({ ...core, body }));
  db.prepare(`INSERT INTO memory (agent_id, mem_seq, event_kind, role, body_json, body_sha256, prev_sha256, entry_sha256, created_utc)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(agentId, core.mem_seq, eventKind, role, bodyJson, core.body_sha256, core.prev_sha256, entrySha, created);
  return { mem_seq: core.mem_seq, entry_sha256: entrySha };
}

async function commitRecord(db, verifier, { msgId, from, to, kind, outcome, envelopeSha, digests, envelope, verdict, payloadText = null, payloadEncoding = 'utf8', clientKeys = null }) {
  const prev = tipRecord(db);
  const created = utc();
  const completeVerdict = { ...verdict };
  if (envelope?.v === 3 && clientKeys) {
    const sealed = await sealClientReceipt({
      producerId: 'proofbundle-relay-verifier', kind: 'verdict',
      payload: {
        msg_id: msgId, from_agent: from, to_agent: to, kind, outcome,
        envelope_sha256: envelopeSha, plaintext_sha256: digests.sha256,
        plaintext_blake3: digests.blake3, plaintext_sha3_384: digests.sha3_384,
        prev_sha256: prev.record_sha256, created_utc: created,
      },
      key: clientKeys.primary, witnessKey: clientKeys.witness, createdAt: created,
    });
    completeVerdict.client_bundle = sealed.bundle;
  }
  const signedVerdict = { ...completeVerdict, verifier_sig: verifier.signPqc(canonicalizeObject(completeVerdict)) };
  const recordCore = {
    schema: schemasFor(envelope).relay, msg_id: msgId, from_agent: from, to_agent: to, kind, outcome,
    envelope_sha256: envelopeSha, plaintext_sha256: digests.sha256,
    plaintext_blake3: digests.blake3, plaintext_sha3_384: digests.sha3_384,
    verdict: signedVerdict, prev_sha256: prev.record_sha256, created_utc: created,
  };
  const recordSha = sha256hex(canonicalizeObject(recordCore));
  const leafSha = hex(sha256(concat(Uint8Array.of(0), unhex(recordSha, 32))));
  const leafBlake = hex(blake3(concat(Uint8Array.of(0), unhex(recordSha, 32)), 32));
  const info = db.prepare(`INSERT INTO ledger
    (msg_id, from_agent, to_agent, kind, outcome, envelope_sha256, plaintext_sha256, plaintext_blake3,
     plaintext_sha3_384, envelope_json, verdict_json, record_sha256, leaf_sha256, leaf_blake3, prev_sha256, created_utc,
     payload_text, payload_encoding)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(msgId, from, to, kind, outcome, envelopeSha, digests.sha256, digests.blake3, digests.sha3_384,
      JSON.stringify(envelope), JSON.stringify(signedVerdict), recordSha, leafSha, leafBlake, prev.record_sha256, created,
      payloadText, payloadEncoding);
  const seq = Number(info.lastInsertRowid);
  merkleAppend(db, leafSha, leafBlake);
  const root = merkleTip(db);
  appendMemory(db, from, `relay:${kind}`, 'relay', { seq, to, outcome, record_sha256: recordSha });
  if (to !== from && to !== 'all' && to !== 'verifier')
    appendMemory(db, to, `relay:${kind}`, 'relay', { seq, from, outcome, record_sha256: recordSha });
  return { seq, outcome, record_sha256: recordSha, merkle_sha256: root.sha256, merkle_blake3: root.blake3, verdict: signedVerdict };
}

export function openRelay(options = {}) {
  const rootDir = path.resolve(options.rootDir || process.env.PROOFBUNDLE_RELAY_DIR || DEFAULT_RELAY_DIR);
  const allowLegacyEd25519 = options.allowLegacyEd25519 === true;
  ensureDir(rootDir);
  ensureDir(path.join(rootDir, 'checkpoints'));
  const verifier = ensureKeys(path.join(rootDir, 'keys', 'relay'));
  const clientKeys = {
    primary: verifier.clientKeyPair('ML-DSA-87'),
    witness: verifier.clientKeyPair('ML-DSA-65'),
  };
  const db = new DatabaseSync(path.join(rootDir, 'relay.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS identities (
      agent_id TEXT PRIMARY KEY, display_name TEXT NOT NULL, provider TEXT, model TEXT,
      parent TEXT, role TEXT, aibom_json TEXT NOT NULL,
      mldsa65_pub TEXT NOT NULL, slhdsa128f_pub TEXT NOT NULL, mlkem768_pub TEXT NOT NULL,
      legacy_ed25519_pub TEXT, signature_suite TEXT NOT NULL, created_utc TEXT NOT NULL,
      genesis_json TEXT NOT NULL, genesis_sha256 TEXT NOT NULL, genesis_blake3 TEXT NOT NULL,
      genesis_sha3_384 TEXT NOT NULL, ots_json TEXT
    );
    CREATE TABLE IF NOT EXISTS ledger (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, msg_id TEXT NOT NULL UNIQUE,
      from_agent TEXT NOT NULL, to_agent TEXT NOT NULL, kind TEXT NOT NULL, outcome TEXT NOT NULL,
      envelope_sha256 TEXT NOT NULL, plaintext_sha256 TEXT NOT NULL, plaintext_blake3 TEXT NOT NULL,
      plaintext_sha3_384 TEXT NOT NULL, envelope_json TEXT NOT NULL, verdict_json TEXT NOT NULL,
      record_sha256 TEXT NOT NULL, leaf_sha256 TEXT NOT NULL, leaf_blake3 TEXT NOT NULL,
      prev_sha256 TEXT NOT NULL, created_utc TEXT NOT NULL,
      payload_text TEXT, payload_encoding TEXT NOT NULL DEFAULT 'utf8'
    );
    CREATE TABLE IF NOT EXISTS deliveries (
      seq INTEGER NOT NULL, recipient TEXT NOT NULL, aad TEXT NOT NULL,
      kem TEXT NOT NULL, nonce TEXT NOT NULL, ct TEXT NOT NULL, tag TEXT NOT NULL,
      delivered_utc TEXT, acked_utc TEXT, ack_json TEXT,
      PRIMARY KEY (seq, recipient)
    );
    CREATE TABLE IF NOT EXISTS merkle_stack (height INTEGER PRIMARY KEY, sha256 TEXT NOT NULL, blake3 TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS memory (
      agent_id TEXT NOT NULL, mem_seq INTEGER NOT NULL, event_kind TEXT NOT NULL, role TEXT NOT NULL,
      body_json TEXT NOT NULL, body_sha256 TEXT NOT NULL, prev_sha256 TEXT NOT NULL,
      entry_sha256 TEXT NOT NULL, created_utc TEXT NOT NULL, PRIMARY KEY (agent_id, mem_seq)
    );
    CREATE TABLE IF NOT EXISTS checkpoints (
      id INTEGER PRIMARY KEY AUTOINCREMENT, seq INTEGER NOT NULL, head_sha256 TEXT NOT NULL,
      merkle_sha256 TEXT NOT NULL, merkle_blake3 TEXT NOT NULL, checkpoint_json TEXT NOT NULL,
      ots_file TEXT, ots_status TEXT NOT NULL, created_utc TEXT NOT NULL
    );
  `);

  const ledgerCols = new Set(db.prepare('PRAGMA table_info(ledger)').all().map((c) => c.name));
  if (!ledgerCols.has('payload_text')) db.exec('ALTER TABLE ledger ADD COLUMN payload_text TEXT');
  if (!ledgerCols.has('payload_encoding')) db.exec("ALTER TABLE ledger ADD COLUMN payload_encoding TEXT NOT NULL DEFAULT 'utf8'");
  const identityCols = new Set(db.prepare('PRAGMA table_info(identities)').all().map((c) => c.name));
  if (!identityCols.has('last_receipt_sha256')) db.exec('ALTER TABLE identities ADD COLUMN last_receipt_sha256 TEXT');

  const agentKeys = (agentId) => {
    requireValue(ID_RE.test(agentId), 'Invalid agent identifier');
    return ensureKeys(path.join(rootDir, 'keys', 'agents', agentId));
  };
  const getIdentity = (agentId) => db.prepare('SELECT * FROM identities WHERE agent_id = ?').get(agentId);

  // Operator-readable custody: backfill plaintext for any pre-migration rows using local keys.
  const unbackfilled = db.prepare('SELECT seq, to_agent, envelope_json FROM ledger WHERE payload_text IS NULL').all();
  if (unbackfilled.length) {
    const fill = db.prepare('UPDATE ledger SET payload_text = ? WHERE seq = ?');
    for (const row of unbackfilled) {
      const env = JSON.parse(row.envelope_json);
      if (env.kem && env.ct) {
        try {
          const aad = canonicalizeObject({
            v: env.v, msg_id: env.msg_id, from: env.from, to: env.to, kind: env.kind,
            reply_to: env.reply_to ?? null, prev_head: env.prev_head, digests: env.digests,
          });
          const pt = openSealed(verifier.decapsulate, env, aad);
          if (digestsOf(pt).sha256 === env.digests?.sha256) {
            fill.run(new TextDecoder().decode(pt), row.seq);
            continue;
          }
        } catch {}
      }
      fill.run(JSON.stringify(env), row.seq);
    }
  }

  async function adjudicate(envelope) {
    const envelopeBytes = canonicalizeObject(envelope);
    const envelopeSha = sha256hex(envelopeBytes);
    const { msg_id: msgId, from, to, kind } = envelope;
    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db.prepare('SELECT seq, outcome, record_sha256, envelope_sha256, verdict_json FROM ledger WHERE msg_id = ?').get(msgId);
      if (existing) {
        db.exec('COMMIT');
        const root = merkleTip(db);
        if (existing.envelope_sha256 !== envelopeSha)
          return { seq: existing.seq, outcome: 'policy-denied', conflict: true, record_sha256: existing.record_sha256, ...root };
        return { seq: existing.seq, outcome: existing.outcome, replayed: true, record_sha256: existing.record_sha256, verdict: JSON.parse(existing.verdict_json), ...root };
      }
      const sender = getIdentity(from);
      const recipients = to === 'all'
        ? db.prepare("SELECT agent_id, mlkem768_pub FROM identities WHERE agent_id != 'verifier'").all()
        : [getIdentity(to)].filter(Boolean);
      let outcome = 'VERIFIED';
      let reason = null;
      let revisableBy = null;
      let plaintext = null;
      let payloadText = null;
      let digests = { sha256: envelope.digests?.sha256 ?? '', blake3: envelope.digests?.blake3 ?? '', sha3_384: envelope.digests?.sha3_384 ?? '' };

      const aad = canonicalizeObject({
        v: envelope.v, msg_id: msgId, from, to, kind, reply_to: envelope.reply_to ?? null,
        ...(envelope.v === 3 ? { parents: envelope.parents } : {}),
        prev_head: envelope.prev_head, digests: envelope.digests,
      });
      const signingBytes = concat(aad, unhex(envelope.kem, 1088), unhex(envelope.nonce, 12), unhex(envelope.ct), unhex(envelope.tag, 16));
      if ((envelope.v !== 2 && envelope.v !== 3) || !ID_RE.test(from) || !ALLOWED_KINDS.has(kind)) outcome = 'malformed';
      else if (!sender) outcome = 'lineage-invalid';
      else if (to !== 'all' && to !== 'verifier' && !getIdentity(to)) outcome = 'policy-denied';
      else if (!verifyPqc(
        { mldsaPub: unhex(sender.mldsa65_pub, 1952), slhPub: unhex(sender.slhdsa128f_pub, 32) },
        signingBytes, envelope.sig,
        { allowLegacyEd25519, legacyEdPub: sender.legacy_ed25519_pub ? unhex(sender.legacy_ed25519_pub, 32) : null },
      )) outcome = 'invalid-signature';
      else {
        try {
          plaintext = openSealed(verifier.decapsulate, envelope, aad);
          const actual = digestsOf(plaintext);
          if (actual.sha256 !== envelope.digests.sha256 || actual.blake3 !== envelope.digests.blake3 || actual.sha3_384 !== envelope.digests.sha3_384)
            outcome = 'malformed';
          else {
            digests = actual;
            const text = new TextDecoder().decode(plaintext);
            payloadText = text;
            if (VOID_PATTERNS.some((re) => re.test(text))) { outcome = 'policy-denied'; reason = 'void-by-construct domain'; }
          }
        } catch { outcome = 'malformed'; }
      }

      // v3 lineage: parents must be delivered receipts, the sender's ratchet must advance, no replayed header.
      if (outcome === 'VERIFIED' && envelope.v === 3 && kind !== 'ack') {
        if (!Array.isArray(envelope.parents) || envelope.parents.some((p) => typeof p !== 'string' || !HASH64_RE.test(p))) {
          outcome = 'malformed';
          reason = 'parents must be an array of 64-hex receipt digests';
          revisableBy = 'a well-formed parents array';
        } else {
          const parentStmt = db.prepare('SELECT outcome FROM ledger WHERE record_sha256 = ?');
          for (const p of envelope.parents) {
            const pr = parentStmt.get(p);
            if (!pr) {
              outcome = 'lineage-invalid';
              reason = `parent ${p.slice(0, 16)}… is not a receipt on this ledger`;
              revisableBy = 'a parent that is a delivered receipt on this ledger';
              break;
            }
            if (pr.outcome !== 'VERIFIED') {
              outcome = 'lineage-invalid';
              reason = `parent ${p.slice(0, 16)}… is a refused record; a refusal can never be a parent`;
              revisableBy = 'a delivered (VERIFIED) parent receipt';
              break;
            }
          }
          const last = sender.last_receipt_sha256;
          if (outcome === 'VERIFIED' && last && !envelope.parents.includes(last)) {
            outcome = 'lineage-invalid';
            reason = `ratchet: ${from}'s next message must carry its previous receipt ${last.slice(0, 16)}… as a parent`;
            revisableBy = `include the sender's previous delivered receipt ${last} in parents`;
          }
          if (outcome === 'VERIFIED' && db.prepare("SELECT seq FROM ledger WHERE envelope_sha256 = ? AND outcome = 'VERIFIED'").get(envelopeSha)) {
            outcome = 'lineage-invalid';
            reason = 'this header was already delivered (replay)';
            revisableBy = 'a new msg_id and fresh envelope';
          }
        }
      }

      // Bounded reply-chain loop refusal: two lanes cannot trade replies indefinitely without new input.
      if (outcome === 'VERIFIED' && kind === 'message' && envelope.reply_to !== null && envelope.reply_to !== undefined) {
        const pairRows = db.prepare(`SELECT seq, from_agent, to_agent, kind, envelope_json FROM ledger
          WHERE outcome = 'VERIFIED' AND ((from_agent = ? AND to_agent = ?) OR (from_agent = ? AND to_agent = ?))
          ORDER BY seq DESC LIMIT 12`).all(from, to, to, from);
        let replyDepth = 1;
        for (const r of pairRows) {
          if (r.kind === 'task' || r.kind === 'task-result' || r.kind === 'genesis') break;
          const prevReplyTo = JSON.parse(r.envelope_json).reply_to;
          if (prevReplyTo === null || prevReplyTo === undefined) break;
          replyDepth += 1;
        }
        if (replyDepth > 4) {
          outcome = 'policy-denied';
          reason = `loop-refusal: ${replyDepth}-deep reply chain between ${from} and ${to} without new input`;
          revisableBy = 'include a new evidence path, a task instruction, or input from the operator or a third lane';
        }
      }

      const verdict = {
        schema: schemasFor(envelope).verdict, msg_id: msgId, from, to, kind, outcome, reason,
        ...(revisableBy ? { revisable_by: revisableBy } : {}),
        envelope_sha256: envelopeSha, plaintext_sha256: digests.sha256,
        plaintext_blake3: digests.blake3, plaintext_sha3_384: digests.sha3_384,
        decided_utc: utc(),
      };
      const result = await commitRecord(db, verifier, { msgId, from, to, kind, outcome, envelopeSha, digests, envelope, verdict, payloadText, clientKeys });
      if (outcome === 'VERIFIED') {
        const insertDelivery = db.prepare('INSERT INTO deliveries (seq, recipient, aad, kem, nonce, ct, tag) VALUES (?, ?, ?, ?, ?, ?, ?)');
        for (const rcpt of recipients) {
          if (rcpt.agent_id === 'verifier') continue;
          const sealed = sealTo(unhex(rcpt.mlkem768_pub, 1184), plaintext, aad);
          insertDelivery.run(result.seq, rcpt.agent_id, hex(aad), sealed.kem, sealed.nonce, sealed.ct, sealed.tag);
        }
        if (envelope.v === 3 && kind !== 'ack') {
          db.prepare('UPDATE identities SET last_receipt_sha256 = ? WHERE agent_id = ?').run(result.record_sha256, from);
        }
      }
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  async function doSubmit({ from, to, kind, payload, msgId, replyTo = null, parents }) {
    const bytes = payload instanceof Uint8Array ? payload : enc(typeof payload === 'string' ? payload : JSON.stringify(payload));
    requireValue(bytes.length > 0 && bytes.length <= MAX_PAYLOAD_BYTES, 'Payload size rejected');
    requireValue(ID_RE.test(from) && (to === 'all' || ID_RE.test(to)), 'Invalid sender or recipient');
    requireValue(ALLOWED_KINDS.has(kind), 'Unsupported relay message kind');
    const senderKeys = agentKeys(from);
    const d = digestsOf(bytes);
    const senderRow = getIdentity(from);
    const ratchet = senderRow?.last_receipt_sha256 ?? null;
    const parentList = Array.isArray(parents) ? [...parents] : (ratchet && kind !== 'ack' ? [ratchet] : []);
    if (replyTo !== null && replyTo !== undefined) {
      const replyRow = db.prepare('SELECT record_sha256 FROM ledger WHERE seq = ?').get(replyTo);
      if (replyRow && !parentList.includes(replyRow.record_sha256)) parentList.push(replyRow.record_sha256);
    }
    if (msgId !== undefined && msgId !== null) {
      requireValue(typeof msgId === 'string' && msgId.length >= 1 && msgId.length <= 128, 'Invalid message id');
      const prior = db.prepare('SELECT seq, outcome, record_sha256, verdict_json, envelope_json, from_agent, to_agent, kind FROM ledger WHERE msg_id = ?').get(msgId);
      if (prior) {
        const priorEnv = JSON.parse(prior.envelope_json);
        const root = merkleTip(db);
        const same = prior.from_agent === from && prior.to_agent === to && prior.kind === kind &&
          (priorEnv.reply_to ?? null) === replyTo &&
          priorEnv.digests?.sha256 === d.sha256 && priorEnv.digests?.blake3 === d.blake3 && priorEnv.digests?.sha3_384 === d.sha3_384;
        if (!same) return { seq: prior.seq, outcome: 'policy-denied', conflict: true, record_sha256: prior.record_sha256, ...root };
        return { seq: prior.seq, outcome: prior.outcome, replayed: true, record_sha256: prior.record_sha256, verdict: JSON.parse(prior.verdict_json), ...root };
      }
    }
    const id = msgId || randomUUID();
    const header = {
      v: 3, msg_id: id, from, to, kind, reply_to: replyTo, parents: parentList, prev_head: tipRecord(db).record_sha256,
      digests: d,
    };
    const aad = canonicalizeObject(header);
    const sealed = sealTo(verifier.kemPub, bytes, aad);
    const signingBytes = concat(aad, unhex(sealed.kem, 1088), unhex(sealed.nonce, 12), unhex(sealed.ct), unhex(sealed.tag, 16));
    const sig = senderKeys.signPqc(signingBytes);
    return await adjudicate({ ...header, ...sealed, sig });
  }

  return {
    rootDir, db, verifier,
    status() {
      const tip = tipRecord(db);
      const root = merkleTip(db);
      return {
        schema: RELAY_SCHEMA, signature_suite: SIGNATURE_SUITE, legacy_ed25519: allowLegacyEd25519 ? 'verify-only' : 'deprecated-disabled',
        root_dir: rootDir, agents: Number(db.prepare('SELECT COUNT(*) AS n FROM identities').get().n),
        records: tip.seq, head_sha256: tip.record_sha256, ...root,
        verifier_mldsa65_sha256: sha256hex(verifier.mldsaPub), verifier_slhdsa128f: hex(verifier.slhPub),
        checkpoints: Number(db.prepare('SELECT COUNT(*) AS n FROM checkpoints').get().n),
      };
    },
    async registerAgent({ agentId, displayName, provider = null, model = null, parent = null, role = 'peer', aibom = {}, stampOts = true }) {
      requireValue(ID_RE.test(agentId), 'Invalid agent identifier');
      const keys = agentKeys(agentId);
      const existing = getIdentity(agentId);
      if (existing) {
        requireValue(existing.mldsa65_pub === hex(keys.mldsaPub) && existing.slhdsa128f_pub === hex(keys.slhPub), 'Registered key mismatch');
        return { agent_id: agentId, mldsa65_pub: existing.mldsa65_pub, slhdsa128f_pub: existing.slhdsa128f_pub, genesis_sha256: existing.genesis_sha256, replayed: true };
      }
      const created = utc();
      const genesis = {
        schema: 'PB-AGENT-GENESIS-2', agent_id: agentId, display_name: displayName || agentId,
        provider, model, parent, role, aibom, created_utc: created, signature_suite: SIGNATURE_SUITE,
        public_keys: { mldsa65: hex(keys.mldsaPub), slhdsa128f: hex(keys.slhPub), mlkem768: hex(keys.kemPub) },
      };
      const genesisBytes = canonicalizeObject(genesis);
      const d = digestsOf(genesisBytes);
      let ots = { status: 'skipped' };
      if (stampOts) {
        try {
          const stamped = await stampDigests([unhex(d.sha256, 32)], { min: 1, timeout: 10000 });
          ots = { status: 'submitted', commitment: hex(stamped.commitment), calendars: stamped.results, proof: serializeOts(stamped.proofs[0]) };
        } catch (error) { ots = { status: 'error', error: error.message }; }
      }
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(`INSERT INTO identities
          (agent_id, display_name, provider, model, parent, role, aibom_json, mldsa65_pub, slhdsa128f_pub, mlkem768_pub,
           legacy_ed25519_pub, signature_suite, created_utc, genesis_json, genesis_sha256, genesis_blake3, genesis_sha3_384, ots_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`)
          .run(agentId, genesis.display_name, provider, model, parent, role, JSON.stringify(aibom),
            hex(keys.mldsaPub), hex(keys.slhPub), hex(keys.kemPub), SIGNATURE_SUITE, created,
            new TextDecoder().decode(genesisBytes), d.sha256, d.blake3, d.sha3_384, JSON.stringify(ots));
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      const receipt = await doSubmit({ from: agentId, to: 'verifier', kind: 'genesis', payload: genesisBytes });
      return { agent_id: agentId, mldsa65_pub: hex(keys.mldsaPub), slhdsa128f_pub: hex(keys.slhPub), genesis_sha256: d.sha256, ots: { ...ots, proof: undefined }, receipt };
    },
    submitEnvelope: doSubmit,
    receive({ agentId, afterSeq = 0, limit = 50 }) {
      const identity = getIdentity(agentId);
      requireValue(identity, 'Unregistered recipient');
      const keys = agentKeys(agentId);
      const rows = db.prepare(`SELECT d.seq, d.aad, d.kem, d.nonce, d.ct, d.tag, d.delivered_utc, d.acked_utc,
          l.from_agent, l.to_agent, l.kind, l.envelope_sha256, l.plaintext_sha256, l.plaintext_blake3, l.plaintext_sha3_384,
          l.record_sha256, l.verdict_json, l.envelope_json
        FROM deliveries d JOIN ledger l ON l.seq = d.seq
        WHERE d.recipient = ? AND d.seq > ? ORDER BY d.seq ASC LIMIT ?`).all(agentId, afterSeq, Math.min(Math.max(limit, 1), 200));
      const mark = db.prepare('UPDATE deliveries SET delivered_utc = COALESCE(delivered_utc, ?) WHERE seq = ? AND recipient = ?');
      const root = merkleTip(db);
      const out = [];
      for (const row of rows) {
        const verdict = JSON.parse(row.verdict_json);
        requireValue((verdict.schema === VERDICT_SCHEMA || verdict.schema === VERDICT_SCHEMA_V3) && verdict.outcome === 'VERIFIED', 'Delivery lacks verified decision');
        requireValue(sha256hex(canonicalizeObject(JSON.parse(row.envelope_json))) === row.envelope_sha256, 'Retained envelope hash mismatch');
        const plaintext = openSealed(keys.decapsulate, row, unhex(row.aad));
        const actual = digestsOf(plaintext);
        requireValue(actual.sha256 === row.plaintext_sha256 && actual.blake3 === row.plaintext_blake3 && actual.sha3_384 === row.plaintext_sha3_384,
          'Delivered payload digest mismatch');
        mark.run(utc(), row.seq, agentId);
        out.push({
          seq: row.seq, msg_id: verdict.msg_id, from: row.from_agent, to: row.to_agent, kind: row.kind,
          record_sha256: row.record_sha256, merkle_sha256: root.sha256, merkle_blake3: root.blake3,
          text: new TextDecoder().decode(plaintext), delivered_utc: row.delivered_utc ?? utc(), acked_utc: row.acked_utc,
        });
      }
      return out;
    },
    async acknowledge({ agentId, seq }) {
      const row = db.prepare('SELECT record_sha256 FROM ledger WHERE seq = ?').get(seq);
      requireValue(row, 'Unknown ledger sequence');
      const delivery = db.prepare('SELECT acked_utc FROM deliveries WHERE seq = ? AND recipient = ?').get(seq, agentId);
      requireValue(delivery, 'Sequence not addressed to agent');
      if (delivery.acked_utc) return { seq, agent_id: agentId, replayed: true };
      const ackBody = { v: 3, schema: 'PB-RELAY-ACK-2', agent_id: agentId, seq, record_sha256: row.record_sha256, acked_utc: utc() };
      const sig = agentKeys(agentId).signPqc(canonicalizeObject(ackBody));
      const ackEnvelope = { ...ackBody, sig };
      const ackId = `ack-${agentId}-${seq}-${randomUUID()}`;
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('UPDATE deliveries SET acked_utc = ?, ack_json = ? WHERE seq = ? AND recipient = ?')
          .run(ackBody.acked_utc, JSON.stringify(ackEnvelope), seq, agentId);
        const result = await commitRecord(db, verifier, {
          msgId: ackId, from: agentId, to: 'verifier', kind: 'ack', outcome: 'VERIFIED',
          envelopeSha: sha256hex(canonicalizeObject(ackEnvelope)),
          digests: digestsOf(canonicalizeObject(ackBody)),
          envelope: ackEnvelope,
          verdict: { schema: VERDICT_SCHEMA, msg_id: ackId, from: agentId, to: 'verifier', kind: 'ack', outcome: 'VERIFIED', reason: null, decided_utc: utc() },
          payloadText: JSON.stringify(ackBody),
        });
        db.exec('COMMIT');
        return { seq, agent_id: agentId, ledger_seq: result.seq, record_sha256: result.record_sha256 };
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    recordMemory({ agentId, eventKind, role, body }) {
      requireValue(getIdentity(agentId), 'Unregistered agent');
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = appendMemory(db, agentId, eventKind, role, body);
        db.exec('COMMIT');
        return result;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    recallMemory({ agentId, maxItems = 12, maxBytes = 24576 }) {
      const rows = db.prepare('SELECT * FROM memory WHERE agent_id = ? ORDER BY mem_seq DESC LIMIT 200').all(agentId).reverse();
      let prev = '0'.repeat(64);
      for (const r of rows) {
        requireValue(r.prev_sha256 === prev, 'Memory chain discontinuity');
        const body = JSON.parse(r.body_json);
        const core = { agent_id: r.agent_id, mem_seq: r.mem_seq, event_kind: r.event_kind, role: r.role, body_sha256: r.body_sha256, prev_sha256: r.prev_sha256, created_utc: r.created_utc };
        requireValue(sha256hex(enc(r.body_json)) === r.body_sha256 && sha256hex(canonicalizeObject({ ...core, body })) === r.entry_sha256, 'Memory hash mismatch');
        prev = r.entry_sha256;
      }
      const chosen = [];
      let bytes = 0;
      for (let i = rows.length - 1; i >= 0 && chosen.length < maxItems; i--) {
        const size = Buffer.byteLength(rows[i].body_json);
        if (bytes + size > maxBytes) break;
        chosen.push({ mem_seq: rows[i].mem_seq, event_kind: rows[i].event_kind, role: rows[i].role, body: JSON.parse(rows[i].body_json), entry_sha256: rows[i].entry_sha256 });
        bytes += size;
      }
      chosen.reverse();
      return { agent_id: agentId, count: chosen.length, verified_through: prev, bytes, items: chosen };
    },
    async anchor() {
      const tip = tipRecord(db);
      const root = merkleTip(db);
      const checkpoint = {
        schema: 'PB-RELAY-CHECKPOINT-2', seq: tip.seq, head_sha256: tip.record_sha256,
        merkle_sha256: root.sha256, merkle_blake3: root.blake3, created_utc: utc(),
      };
      const checkpointJson = canonicalizeObject(checkpoint);
      const signed = { ...checkpoint, verifier_sig: verifier.signPqc(checkpointJson) };
      let otsStatus = 'error', otsFile = null, otsError = null;
      try {
        const stamped = await stampDigests([sha256(checkpointJson)], { min: 1, timeout: 15000 });
        otsFile = path.join(rootDir, 'checkpoints', `checkpoint-${tip.seq}-${root.sha256.slice(0, 12)}.ots`);
        fs.writeFileSync(otsFile, Buffer.from(serializeOts(stamped.proofs[0])), { flag: 'wx', mode: 0o600 });
        otsStatus = 'submitted';
      } catch (error) { otsError = error.message; }
      db.prepare(`INSERT INTO checkpoints (seq, head_sha256, merkle_sha256, merkle_blake3, checkpoint_json, ots_file, ots_status, created_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(tip.seq, tip.record_sha256, root.sha256, root.blake3, JSON.stringify(signed), otsFile, otsStatus, checkpoint.created_utc);
      return { ...checkpoint, ots_status: otsStatus, ots_file: otsFile, error: otsError };
    },
    async verify() {
      const rows = db.prepare('SELECT * FROM ledger ORDER BY seq ASC').all();
      let prev = '0'.repeat(64);
      const stack = [];
      for (const r of rows) {
        requireValue(r.prev_sha256 === prev, `Ledger chain break at seq ${r.seq}`);
        const envelope = JSON.parse(r.envelope_json);
        const verdict = JSON.parse(r.verdict_json);
        const { verifier_sig: vsig, ...vcore } = verdict;
        requireValue(verifyPqc({ mldsaPub: verifier.mldsaPub, slhPub: verifier.slhPub }, canonicalizeObject(vcore), vsig),
          `Verifier signature invalid at seq ${r.seq}`);
        const recordCore = {
          schema: schemasFor(envelope).relay, msg_id: r.msg_id, from_agent: r.from_agent, to_agent: r.to_agent, kind: r.kind,
          outcome: r.outcome, envelope_sha256: r.envelope_sha256, plaintext_sha256: r.plaintext_sha256,
          plaintext_blake3: r.plaintext_blake3, plaintext_sha3_384: r.plaintext_sha3_384,
          verdict, prev_sha256: r.prev_sha256, created_utc: r.created_utc,
        };
        const rsha = sha256hex(canonicalizeObject(recordCore));
        requireValue(rsha === r.record_sha256 && sha256hex(canonicalizeObject(envelope)) === r.envelope_sha256, `Record hash mismatch at seq ${r.seq}`);
        if (envelope.v === 3 && verdict.client_bundle) {
          const cv = await verifyClientReceipt(verdict.client_bundle, {
            expectedSigner: clientKeys.primary.pub, witnessSigner: clientKeys.witness.pub,
          });
          requireValue(cv.code === 'VERIFIED', `Client verify_bundle rejected receipt at seq ${r.seq}: ${cv.code}`);
        }
        requireValue(r.payload_text !== null && r.payload_text !== undefined, `Operator plaintext missing at seq ${r.seq}`);
        if (r.payload_encoding === 'utf8' && r.outcome === 'VERIFIED' && r.kind !== 'ack') {
          const pd = digestsOf(enc(r.payload_text));
          requireValue(pd.sha256 === r.plaintext_sha256 && pd.blake3 === r.plaintext_blake3 && pd.sha3_384 === r.plaintext_sha3_384,
            `Operator plaintext digest mismatch at seq ${r.seq}`);
        }
        const lsha = hex(sha256(concat(Uint8Array.of(0), unhex(rsha, 32))));
        const lblk = hex(blake3(concat(Uint8Array.of(0), unhex(rsha, 32)), 32));
        requireValue(lsha === r.leaf_sha256 && lblk === r.leaf_blake3, `Leaf mismatch at seq ${r.seq}`);
        let s = unhex(lsha, 32), b = unhex(lblk, 32), h = 0;
        while (stack[h]) {
          s = sha256(concat(Uint8Array.of(1), unhex(stack[h].s, 32), s));
          b = blake3(concat(Uint8Array.of(1), unhex(stack[h].b, 32), b), 32);
          stack[h] = null; h += 1;
        }
        stack[h] = { s: hex(s), b: hex(b) };
        prev = rsha;
      }
      const nonNull = stack.filter(Boolean);
      let s, b;
      if (nonNull.length) {
        s = nonNull.at(-1).s; b = nonNull.at(-1).b;
        for (let i = nonNull.length - 2; i >= 0; i--) {
          s = hex(sha256(concat(Uint8Array.of(1), unhex(s, 32), unhex(nonNull[i].s, 32))));
          b = hex(blake3(concat(Uint8Array.of(1), unhex(b, 32), unhex(nonNull[i].b, 32)), 32));
        }
      } else { s = sha256hex(new Uint8Array(0)); b = hex(blake3(new Uint8Array(0), 32)); }
      const tip = merkleTip(db);
      requireValue(s === tip.sha256 && b === tip.blake3, 'Merkle tip mismatch');
      return { ok: true, records: rows.length, head_sha256: prev, merkle_sha256: s, merkle_blake3: b };
    },
    tail({ limit = 30, agentId = null } = {}) {
      const n = Math.min(Math.max(1, limit), 500);
      const rows = agentId
        ? db.prepare('SELECT * FROM ledger WHERE from_agent = ? OR to_agent = ? ORDER BY seq DESC LIMIT ?').all(agentId, agentId, n)
        : db.prepare('SELECT * FROM ledger ORDER BY seq DESC LIMIT ?').all(n);
      return rows.reverse().map((r) => ({
        seq: r.seq, created_utc: r.created_utc, from: r.from_agent, to: r.to_agent, kind: r.kind,
        outcome: r.outcome, payload_text: r.payload_text, record_sha256: r.record_sha256,
      }));
    },
    exportPlaintext() {
      return db.prepare('SELECT seq, created_utc, from_agent, to_agent, kind, outcome, payload_text, plaintext_sha256, plaintext_blake3, plaintext_sha3_384, record_sha256, verdict_json FROM ledger ORDER BY seq ASC')
        .all()
        .map((r) => ({ ...r, verdict: JSON.parse(r.verdict_json), verdict_json: undefined }));
    },
    close() { db.close(); },
  };
}
