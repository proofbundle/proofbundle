// The form-only 2026-09-15 witness and its historical PB-ARTIFACT-1 receipt.
// SI_SECOND_LEDGER proves the Nat denotation and clock invariant; the receipt
// authenticates the exact JSON octets. See formal/si-second/SOURCE_MANIFEST.json.
import { canonicalizeObject, parseJSON } from './canonical/canonical-json.mjs';
import { base64urlToBytes, bytesToBase64url } from './encoding/base64url.mjs';
import { sha256, sha256hex } from '../crypto/sha256.mjs';
import { sha3_384 } from '../crypto/keccak.mjs';
import { verify as verifyEd25519 } from '../crypto/ed25519.mjs';

export const CAESIUM_PERIODS_PER_SECOND = 9192631770n;
export const SI_SECOND_WITNESS_REFERENCE = Object.freeze({
  schema: 'PB-SI-SECOND-WITNESS-1',
  witness_sha256: '93eaba9a33faddba2ee2ecc45498dd6f5a496a2b6d67d43ae62121c1a0a1bd3d',
  receipt_sha256: '42e6c9491fab734d274b8edb8fa618fb016e42cfa98318334d470e81bb72e860',
});
const SIGNER = 'gJHqDuoe7brHkANIdrU6tRqiwW6gZnC71ySd8yW5nRk';
const decode = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const encode = new TextEncoder();
const reports = ['heldAtLimit', 'correctedToLimit', 'notControlled'];
const conditions = {
  atRest: 'motion',
  noStaticFields: 'staticFields',
  noThermalRadiation: 'thermalRadiation',
  isolated: 'collisions',
};
const effects = [...Object.values(conditions), 'otherEffect'];
const levels = ['fThree', 'fFour'];

function hasFields(value, fields) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}

export function isPinnedSiSecondWitnessReference(reference) {
  const keys = Object.keys(SI_SECOND_WITNESS_REFERENCE);
  return hasFields(reference, keys) && keys.every(key => reference[key] === SI_SECOND_WITNESS_REFERENCE[key]);
}

function requireCheck(ok, code, message) {
  if (!ok) throw Object.assign(new Error(message), { code });
}

function readBytes(bytes, kind) {
  requireCheck(bytes instanceof Uint8Array && bytes.length > 0, 'MALFORMED', kind + ' needs UTF-8 bytes');
  try {
    return parseJSON(decode.decode(bytes));
  } catch (error) {
    throw Object.assign(new Error(kind + ' must be strict UTF-8 JSON', { cause: error }), { code: 'MALFORMED' });
  }
}

function equalBytes(a, b) {
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

// For L > 0, SISecond.run_total and run_phase_lt uniquely give quotient and remainder.
export function splitCaesiumTicks(ticks) {
  if (typeof ticks === 'string' && /^(?:0|[1-9][0-9]*)$/.test(ticks)) ticks = BigInt(ticks);
  if (typeof ticks !== 'bigint' || ticks < 0n) throw new TypeError('Tick count must be a natural number');
  return { seconds: ticks / CAESIUM_PERIODS_PER_SECOND, phase: ticks % CAESIUM_PERIODS_PER_SECOND };
}

// The source Coq checker parses this canonical JSON subset of the Lean witness
// types. In this wire version, shifts and uncertainties have only the zero form.
export function validateSiSecondForm(bytes) {
  const data = readBytes(bytes, 'Witness');
  const fields = [...Object.keys(conditions), 'corrections', 'periods', 'species', 'sublevels', 'transition'];
  const transition = data?.transition;
  requireCheck(hasFields(data, fields) && hasFields(transition, ['levelA', 'levelB'])
    && levels.includes(transition.levelA) && levels.includes(transition.levelB)
    && ['caesium133', 'otherSpecies'].includes(data.species)
    && ['zeroToZero', 'otherPair'].includes(data.sublevels)
    && typeof data.periods === 'string' && /^[01]*\.$/.test(data.periods)
    && Array.isArray(data.corrections) && data.corrections.every(item =>
      hasFields(item, ['effect', 'shift', 'uncertainty']) && effects.includes(item.effect)
      && item.shift === 'zero' && item.uncertainty === 'zero')
    && Object.keys(conditions).every(key => reports.includes(data[key])),
  'MALFORMED', 'Witness fields do not match the archived realization format');
  requireCheck(equalBytes(bytes, canonicalizeObject(data)), 'NONCANONICAL', 'Witness must be exact PB-CANON-JSON-1 UTF-8');

  // Pos.one is the terminal dot. Read the least-significant-first code in reverse.
  let periods = 1n;
  for (let i = data.periods.length - 2; i >= 0; i--) periods = 2n * periods + (data.periods[i] === '1' ? 1n : 0n);
  const correctedEffects = new Set(data.corrections.map(correction => correction.effect));
  requireCheck(data.species === 'caesium133' && transition.levelA !== transition.levelB
    && Object.entries(conditions).every(([key, effect]) =>
      data[key] === 'heldAtLimit' || (data[key] === 'correctedToLimit' && correctedEffects.has(effect)))
    && periods === CAESIUM_PERIODS_PER_SECOND, 'NOT_A_SECOND', 'Realization does not satisfy Lean IsSecond');
  return { periods, species: data.species, transition };
}

function prefixedHash(prefix, ...chunks) {
  const bytes = new Uint8Array(1 + chunks.reduce((length, chunk) => length + chunk.length, 0));
  bytes[0] = prefix;
  let offset = 1;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return sha256(bytes);
}

function artifactContentAddress(bytes) {
  const context = encode.encode('artifact.content\0');
  const input = new Uint8Array(context.length + 8 + bytes.length);
  input.set(context);
  new DataView(input.buffer).setBigUint64(context.length, BigInt(bytes.length), true);
  input.set(bytes, context.length + 8);
  return Array.from(sha3_384(input), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function verifySiSecondWitness(witnessBytes, receiptBytes) {
  const form = validateSiSecondForm(witnessBytes);
  const receipt = readBytes(receiptBytes, 'Receipt');
  const { hdr, meta, payload, merkleRoot, seal } = receipt ?? {};
  const artifact = payload?.artifacts?.[0];
  requireCheck(hasFields(receipt, ['hdr', 'meta', 'payload', 'merkleRoot', 'seal'])
    && hdr?.spec_id === 'PROOFBUNDLE' && hdr.profile === 'PB-ARTIFACT-1' && hdr.spec_ver === '2.1.0'
    && meta?.canonical_encoding === 'PB-CANON-JSON-1' && meta.digest_alg === 'SHA-256' && meta.sig_alg === 'Ed25519'
    && seal?.digest_alg === 'SHA-256' && seal.sig_alg === 'Ed25519'
    && Array.isArray(payload?.artifacts) && payload.artifacts.length === 1,
  'INVALID_RECEIPT', 'Receipt does not match the archived witness profile');
  requireCheck(seal.pub_b64u === SIGNER, 'UNEXPECTED_SIGNER', 'Receipt signer does not match the source pin');

  const digest = sha256(canonicalizeObject({ hdr, meta, payload, merkleRoot }));
  requireCheck(bytesToBase64url(digest) === seal.digest_b64u, 'DIGEST_MISMATCH', 'Canonical receipt digest does not match');
  const [h, m, p] = [hdr, meta, payload].map(value => prefixedHash(0, canonicalizeObject(value)));
  requireCheck(bytesToBase64url(prefixedHash(1, prefixedHash(1, h, m), p)) === merkleRoot,
    'MERKLE_MISMATCH', 'Receipt tree does not match the signed root');
  const signature = typeof seal.signature_b64u === 'string' && /^[A-Za-z0-9_-]{86}$/.test(seal.signature_b64u)
    ? base64urlToBytes(seal.signature_b64u) : null;
  requireCheck(signature && bytesToBase64url(signature) === seal.signature_b64u
    && verifyEd25519(signature, digest, base64urlToBytes(SIGNER)),
  'INVALID_SIGNATURE', 'Ed25519 signature does not verify under the pinned key');

  requireCheck(artifact?.name === 'witness.json' && artifact.mime === 'application/json'
    && artifact.digest_alg === 'SHA-256' && artifact.chunks === 1 && artifact.chunk_size === 1048576
    && artifact.size === witnessBytes.length
    && artifact.merkle_root_b64u === bytesToBase64url(prefixedHash(0, witnessBytes))
    && artifact.gpx_content_address === artifactContentAddress(witnessBytes),
  'ARTIFACT_MISMATCH', 'Receipt does not commit to these exact witness bytes');
  requireCheck(sha256hex(witnessBytes) === SI_SECOND_WITNESS_REFERENCE.witness_sha256
    && sha256hex(receiptBytes) === SI_SECOND_WITNESS_REFERENCE.receipt_sha256,
  'PIN_MISMATCH', 'Exact witness or receipt bytes differ from the source pins');

  return {
    reference: SI_SECOND_WITNESS_REFERENCE,
    periods: form.periods.toString(),
    species: form.species,
    transition: form.transition,
    signer: SIGNER,
    scope: 'form-only',
  };
}
