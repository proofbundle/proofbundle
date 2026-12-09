// Public record and checkpoint verification. All inputs are public, including the SI witness.
import { canonicalizeObject } from '../canonical/canonical-json.mjs';
import { bytesToHex as hex, hexToBytes, isCanonicalHex } from '../encoding/hex.mjs';
import { concatBytes } from '../bytes/bytes.mjs';
import { sha256, sha256hex } from '../../crypto/sha256.mjs';
import { keyPairFromSeed, sign, verify } from '../../crypto/ed25519.mjs';
import { mldsaKeygen, mldsaSign, mldsaVerify } from '../../crypto/mldsa.mjs';
import { randomBytes } from '../../crypto/random.mjs';

export const RECORD_VERSION = 'PB-PUBLIC-RECORD-1';
export const LEDGER_VERSION = 'PB-PUBLIC-LEDGER-1';
export const CHECKPOINT_VERSION = 'PB-PUBLIC-CHECKPOINT-1';
export const INCLUSION_VERSION = 'PB-PUBLIC-INCLUSION-1';
export const MAX_ENTRIES = 100_000;
const ML = 'ML-DSA-65';
const text = new TextEncoder();
const identifier = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const emptyRoot = sha256hex(new Uint8Array());

export const SI_SECOND_SOURCE = Object.freeze({
  nat: 9192631770,
  source_manifest_sha256: '56d38ef9538d3c02491210de2220ec33b5b0277156e57f1bd04b13e4a84d9cef',
  kernel_sha256: '5338c042f45648a30020d5dc6e7386d56238b74201c96e163d52060e03f79625',
  lean_witness_sha256: '37790d3483194c03896fa58b4ce954d14c3f182a8f4ae67567789853f8a636c4',
  nat_ledger_sha256: '7c47adce7b5d4010674f06f31a68806a785a24337024c0a1789bc275c21ab10b',
});
const siSecondReference = Object.freeze({
  schema: 'PB-SI-SECOND-WITNESS-1',
  witness_sha256: '93eaba9a33faddba2ee2ecc45498dd6f5a496a2b6d67d43ae62121c1a0a1bd3d',
  receipt_sha256: '42e6c9491fab734d274b8edb8fa618fb016e42cfa98318334d470e81bb72e860',
});

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function exactKeys(value, fields) {
  return !!value && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
    Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}
const id = value => typeof value === 'string' && identifier.test(value);
const hexBytes = (value, bytes) => typeof value === 'string' && value.length === 2 * bytes && isCanonicalHex(value);
const digest = value => hexBytes(value, 32);
const seq = value => Number.isSafeInteger(value) && !Object.is(value, -0) && value >= 0 && value <= MAX_ENTRIES;
const hash = value => sha256hex(canonicalizeObject(value));
const signingBytes = (domain, value) => concatBytes(text.encode(domain + '\0'), canonicalizeObject(value));

export function bindSiSecond(witness) {
  check(hash(witness) === siSecondReference.witness_sha256, 'SI-second witness differs from the manifest-pinned source');
  const code = witness.periods;
  check(typeof code === 'string' && /^[01]{33}\.$/.test(code), 'Invalid SI-second positive-binary witness');
  // Pos.encode writes lower digits first. The terminator encodes the final Pos.one.
  const nat = Number(BigInt('0b1' + [...code.slice(0, -1)].reverse().join('')));
  check(nat === SI_SECOND_SOURCE.nat, 'SI-second witness does not decode to the formal Nat constant');
  return { ...SI_SECOND_SOURCE, reference: siSecondReference, witness };
}

function verifySiSecond(binding) {
  check(exactKeys(binding, [...Object.keys(SI_SECOND_SOURCE), 'reference', 'witness']), 'Invalid SI-second witness binding');
  const expected = bindSiSecond(binding.witness);
  check(hash(binding.reference) === hash(expected.reference) &&
    Object.keys(SI_SECOND_SOURCE).every(key => expected[key] === binding[key]), 'SI-second source linkage differs from the pinned witnesses');
}

function validateRecordBody(body) {
  const common = ['version', 'visibility', 'ledger_id', 'kind', 'issuer'];
  check(body && body.version === RECORD_VERSION && body.visibility === 'public' &&
    id(body.ledger_id) && id(body.issuer), 'Record must explicitly authorize public visibility and name its ledger and issuer');
  if (body.kind === 'identity') {
    check(exactKeys(body, [...common, 'ed25519_public_hex']) && hexBytes(body.ed25519_public_hex, 32),
      'Identity record requires exactly one public Ed25519 key');
  } else {
    check(body.kind === 'attestation' && exactKeys(body, [...common, 'subject', 'predicate', 'artifact_sha256']) &&
      id(body.subject) && id(body.predicate) && digest(body.artifact_sha256),
      'Attestation requires only a public subject, predicate and artifact SHA-256');
  }
}

export function signRecord(body, seed) {
  validateRecordBody(body);
  const publicHex = hex(keyPairFromSeed(seed).publicKey);
  if (body.kind === 'identity') check(body.ed25519_public_hex === publicHex, 'Identity key does not match the signing seed');
  return { body, signature: hex(sign(signingBytes(RECORD_VERSION, body), seed)) };
}

function validateRecord(record, ledgerId) {
  check(exactKeys(record, ['body', 'signature']) && hexBytes(record.signature, 64), 'Invalid public signed record');
  validateRecordBody(record.body);
  check(record.body.ledger_id === ledgerId, 'Record belongs to a different ledger');
  return record.body;
}

function verifyRecordSignature(record, publicHex) {
  check(verify(hexToBytes(record.signature), signingBytes(RECORD_VERSION, record.body), hexToBytes(publicHex)),
    'Invalid public record Ed25519 signature for ' + record.body.issuer);
}

function validateTrust(trust) {
  check(trust && id(trust.ledger_id) && hexBytes(trust.ed25519_public_hex, 32) &&
    hexBytes(trust.mldsa65_public_hex, 1952), 'Independently supply the ledger ID and both checkpoint public keys');
}

export function operatorTrust(ledgerId, ed25519Seed, mldsa65Seed) {
  check(id(ledgerId), 'Invalid ledger ID');
  const ml = mldsaKeygen(mldsa65Seed, ML);
  try {
    return { ledger_id: ledgerId, ed25519_public_hex: hex(keyPairFromSeed(ed25519Seed).publicKey),
      mldsa65_public_hex: hex(ml.publicKey) };
  } finally {
    ml.privateKey.fill(0);
  }
}

function validateCheckpointBody(body) {
  check(exactKeys(body, ['version', 'ledger_id', 'size', 'head_sha256', 'merkle_root_sha256',
    'previous_checkpoint_sha256', 'si_second']) && body.version === CHECKPOINT_VERSION && id(body.ledger_id) &&
    seq(body.size) && digest(body.merkle_root_sha256) &&
    (body.previous_checkpoint_sha256 === null || digest(body.previous_checkpoint_sha256)),
    'Invalid signed checkpoint fields');
  check(body.size === 0 ? body.head_sha256 === null && body.merkle_root_sha256 === emptyRoot &&
    body.previous_checkpoint_sha256 === null : digest(body.head_sha256), 'Invalid checkpoint head or empty Merkle root');
  verifySiSecond(body.si_second);
}

export function verifyCheckpoint(checkpoint, trust) {
  validateTrust(trust);
  check(exactKeys(checkpoint, ['body', 'signatures']) && exactKeys(checkpoint.signatures, ['ed25519', 'mldsa65']),
    'Invalid dual-signed checkpoint');
  const { body, signatures } = checkpoint;
  validateCheckpointBody(body);
  check(body.ledger_id === trust.ledger_id, 'Checkpoint ledger ID differs from trust configuration');
  const message = signingBytes(CHECKPOINT_VERSION, body);
  check(hexBytes(signatures.ed25519, 64) &&
    verify(hexToBytes(signatures.ed25519), message, hexToBytes(trust.ed25519_public_hex)),
    'ED25519 checkpoint signature is invalid');
  check(hexBytes(signatures.mldsa65, 3309) &&
    mldsaVerify(hexToBytes(trust.mldsa65_public_hex), message, hexToBytes(signatures.mldsa65), ML),
    'ML-DSA-65 checkpoint signature is invalid');
  return { checkpoint_sha256: hash(checkpoint), size: body.size, si_second_nat: body.si_second.nat };
}

export const encodeCheckpoint = checkpoint => canonicalizeObject(checkpoint);

function signCheckpoint(body, ed25519Seed, mldsa65Seed) {
  const { privateKey } = mldsaKeygen(mldsa65Seed, ML);
  try {
    const message = signingBytes(CHECKPOINT_VERSION, body);
    return { body, signatures: { ed25519: hex(sign(message, ed25519Seed)),
      mldsa65: hex(mldsaSign(privateKey, message, randomBytes(32), ML)) } };
  } finally {
    privateKey.fill(0);
  }
}

const leaf = entry => sha256(concatBytes(Uint8Array.of(0), canonicalizeObject(entry)));
const parent = (a, b) => sha256(concatBytes(Uint8Array.of(1), a, b));

function split(size) {
  let k = 1;
  while (k * 2 < size) k *= 2;
  return k;
}

function subtree(leaves, start, size) {
  if (size === 1) return leaves[start];
  const k = split(size);
  return parent(subtree(leaves, start, k), subtree(leaves, start + k, size - k));
}

function validateEntry(entry, ledgerId) {
  check(exactKeys(entry, ['seq', 'prev_hash', 'record']) && seq(entry.seq) &&
    (entry.seq === 0 ? entry.prev_hash === null : digest(entry.prev_hash)), 'Malformed public ledger entry');
  return validateRecord(entry.record, ledgerId);
}

function scan(entries, ledgerId) {
  check(Array.isArray(entries) && entries.length <= MAX_ENTRIES, 'Ledger entry count exceeds the supported limit');
  const identities = new Map(), keys = new Set(), attestations = new Set(), leaves = [];
  let head = null;
  for (const [index, entry] of entries.entries()) {
    const body = validateEntry(entry, ledgerId);
    check(entry.seq === index && entry.prev_hash === head, 'Broken public ledger sequence or previous hash at ' + index);
    if (body.kind === 'identity') {
      check(!identities.has(body.issuer) && !keys.has(body.ed25519_public_hex), 'Duplicate ledger identity or identity key');
      verifyRecordSignature(entry.record, body.ed25519_public_hex);
      identities.set(body.issuer, entry);
      keys.add(body.ed25519_public_hex);
    } else {
      const issuer = identities.get(body.issuer);
      check(issuer && identities.has(body.subject), 'Attestation issuer and subject must be registered earlier');
      const fingerprint = hash(body);
      check(!attestations.has(fingerprint), 'Duplicate public attestation');
      verifyRecordSignature(entry.record, issuer.record.body.ed25519_public_hex);
      attestations.add(fingerprint);
    }
    head = hash(entry);
    leaves.push(leaf(entry));
  }
  return { identities, leaves, head, root: leaves.length ? hex(subtree(leaves, 0, leaves.length)) : emptyRoot };
}

function checkExtension(snapshot, previous, trust) {
  const prior = verifySnapshot(previous, trust);
  check(snapshot.checkpoint.body.previous_checkpoint_sha256 === prior.checkpoint_sha256 &&
    snapshot.entries.length > previous.entries.length, 'Checkpoint must extend the supplied previous checkpoint');
  check(previous.entries.every((entry, index) => hash(entry) === hash(snapshot.entries[index])),
    'Checkpoint changed the previously signed ledger prefix');
}

export function createSnapshot({ ledgerId, records, witness, ed25519Seed, mldsa65Seed, previous = null }) {
  check(id(ledgerId) && Array.isArray(records) && records.length <= MAX_ENTRIES, 'Invalid public ledger ID or record count');
  let prev = null;
  const entries = records.map((record, seq) => {
    const entry = { seq, prev_hash: prev, record };
    prev = hash(entry);
    return entry;
  });
  const result = scan(entries, ledgerId);
  const body = {
    version: CHECKPOINT_VERSION, ledger_id: ledgerId, size: entries.length, head_sha256: result.head,
    merkle_root_sha256: result.root, previous_checkpoint_sha256: previous ? hash(previous.checkpoint) : null,
    si_second: bindSiSecond(witness),
  };
  validateCheckpointBody(body);
  const snapshot = { version: LEDGER_VERSION, entries, checkpoint: signCheckpoint(body, ed25519Seed, mldsa65Seed) };
  if (previous) checkExtension(snapshot, previous, operatorTrust(ledgerId, ed25519Seed, mldsa65Seed));
  return snapshot;
}

function inspectSnapshot(snapshot, trust) {
  check(exactKeys(snapshot, ['version', 'entries', 'checkpoint']) && snapshot.version === LEDGER_VERSION, 'Invalid public ledger snapshot');
  const summary = verifyCheckpoint(snapshot.checkpoint, trust);
  const state = scan(snapshot.entries, trust.ledger_id);
  const body = snapshot.checkpoint.body;
  check(summary.size === snapshot.entries.length && body.head_sha256 === state.head &&
    body.merkle_root_sha256 === state.root, 'Checkpoint does not commit to this ledger');
  return { summary, state };
}

export function verifySnapshot(snapshot, trust, { previous = null } = {}) {
  const { summary } = inspectSnapshot(snapshot, trust);
  if (previous) checkExtension(snapshot, previous, trust);
  return { ...summary, previous_checkpoint_verified: previous ? true :
    (snapshot.checkpoint.body.previous_checkpoint_sha256 === null ? null : false) };
}

function makePath(leaves, start, size, index) {
  if (size === 1) return [];
  const k = split(size);
  return index < k
    ? [...makePath(leaves, start, k, index), hex(subtree(leaves, start + k, size - k))]
    : [...makePath(leaves, start + k, size - k, index - k), hex(subtree(leaves, start, k))];
}

export function createInclusionProof(snapshot, trust, index) {
  const { state } = inspectSnapshot(snapshot, trust);
  check(seq(index) && index < state.leaves.length, 'Inclusion index is outside this checkpoint');
  const prove = entry => ({ entry, path: makePath(state.leaves, 0, state.leaves.length, entry.seq) });
  const entry = snapshot.entries[index], body = entry.record.body;
  const identities = body.kind === 'identity' ? [] : [...new Set([body.issuer, body.subject])]
    .map(name => prove(state.identities.get(name)));
  return { version: INCLUSION_VERSION, checkpoint: snapshot.checkpoint, ...prove(entry), identities };
}

function checkPath(witness, checkpoint) {
  const { entry, path } = witness;
  const body = validateEntry(entry, checkpoint.ledger_id);
  check(entry.seq < checkpoint.size && Array.isArray(path) && path.length <= 32 && path.every(digest),
    'Malformed inclusion path');
  let at = 0;
  const consume = () => {
    check(at < path.length, 'Inclusion path is incomplete');
    return hexToBytes(path[at++]);
  };
  function climb(size, index) {
    if (size === 1) return leaf(entry);
    const k = split(size);
    if (index < k) return parent(climb(k, index), consume());
    const branch = climb(size - k, index - k);
    return parent(consume(), branch);
  }
  check(hex(climb(checkpoint.size, entry.seq)) === checkpoint.merkle_root_sha256 && at === path.length,
    'Inclusion proof differs from the signed tree size, index or root');
  if (entry.seq === checkpoint.size - 1) {
    check(hash(entry) === checkpoint.head_sha256, 'Last inclusion entry differs from the signed chain head');
  }
  return body;
}

export function verifyInclusionProof(proof, trust) {
  check(exactKeys(proof, ['version', 'checkpoint', 'entry', 'path', 'identities']) &&
    proof.version === INCLUSION_VERSION && Array.isArray(proof.identities) && proof.identities.length <= 2,
    'Invalid public inclusion proof');
  const summary = verifyCheckpoint(proof.checkpoint, trust);
  const checkpoint = proof.checkpoint.body;
  const body = checkPath(proof, checkpoint);
  if (body.kind === 'identity') {
    check(proof.identities.length === 0, 'Identity inclusion cannot contain additional witnesses');
    verifyRecordSignature(proof.entry.record, body.ed25519_public_hex);
  } else {
    const required = new Set([body.issuer, body.subject]);
    const identities = new Map();
    for (const witness of proof.identities) {
      check(exactKeys(witness, ['entry', 'path']), 'Invalid included identity witness');
      const identity = checkPath(witness, checkpoint);
      check(identity.kind === 'identity' && required.delete(identity.issuer) && witness.entry.seq < proof.entry.seq,
        'Included identity must be required by the attestation and earlier in the ledger');
      verifyRecordSignature(witness.entry.record, identity.ed25519_public_hex);
      identities.set(identity.issuer, identity.ed25519_public_hex);
    }
    check(required.size === 0, 'Inclusion proof is missing a registered identity witness');
    verifyRecordSignature(proof.entry.record, identities.get(body.issuer));
  }
  return { ...summary, seq: proof.entry.seq, entry_sha256: hash(proof.entry) };
}
