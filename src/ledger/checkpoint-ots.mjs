// Detached OpenTimestamps proofs for canonical, signed public checkpoint bytes.
import { attestations, parseOts, verify, walk } from '../../cli/ots.mjs';
import { sha256 } from '../../crypto/sha256.mjs';
import { bytesToHex as hex, hexToBytes, isCanonicalHex } from '../encoding/hex.mjs';
import { encodeCheckpoint, verifyCheckpoint } from './public-ledger.mjs';

export const PROOF_VERSION = 'PB-PUBLIC-CHECKPOINT-PROOF-1';
export const MAX_OTS_BYTES = 256 * 1024;
const safeOperations = new Set(['sha256', 'append', 'prepend', 'reverse']);

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function boundProof(checkpoint, bytes) {
  check(bytes instanceof Uint8Array && bytes.length <= MAX_OTS_BYTES, 'Invalid or oversized OpenTimestamps proof');
  const parsed = parseOts(bytes);
  const target = sha256(encodeCheckpoint(checkpoint));
  check(parsed.hashOp === 'sha256' && hex(target) === hex(parsed.digest), 'OTS proof does not bind the exact signed checkpoint bytes');
  check(attestations(parsed.timestamp).some(att => att.kind === 'pending' || att.kind === 'bitcoin'),
    'OTS proof carries neither a calendar promise nor a Bitcoin block claim');
  return { parsed, target };
}

export function importCheckpointProof(checkpoint, bytes, trust, { historical = false } = {}) {
  verifyCheckpoint(checkpoint, trust, { historical });
  boundProof(checkpoint, bytes);
  return { version: PROOF_VERSION, checkpoint, ots_hex: hex(bytes) };
}

export async function verifyCheckpointProof(proof, trust, { headers = new Map(), historical = false } = {}) {
  check(proof && Object.keys(proof).length === 3 && proof.version === PROOF_VERSION &&
    Object.hasOwn(proof, 'checkpoint') && Object.hasOwn(proof, 'ots_hex') &&
    typeof proof.ots_hex === 'string' && proof.ots_hex.length <= MAX_OTS_BYTES * 2 && isCanonicalHex(proof.ots_hex),
    'Invalid public checkpoint proof document');
  const checkpoint = verifyCheckpoint(proof.checkpoint, trust, { historical });
  const { parsed, target } = boundProof(proof.checkpoint, hexToBytes(proof.ots_hex));
  const report = await verify(parsed, { fileDigest: target, headers });
  const allowable = [];
  for (const { node, path } of walk(parsed.timestamp)) {
    for (const attestation of node.attestations) {
      if (attestation.kind === 'bitcoin') {
        allowable.push(path.some(op => op.op === 'sha256') && path.every(op => safeOperations.has(op.op)));
      }
    }
  }
  const bitcoin = report.bitcoin.map((row, index) => {
    const pins = trust.bitcoin_block_hashes;
    const pin = pins && Object.hasOwn(pins, row.height) ? pins[row.height] : null;
    if (!allowable[index]) return { ...row, status: 'unsupported-proof-operations' };
    if (row.status === 'not checked') return { ...row, status: 'block-claimed' };
    if (row.status === 'MISMATCH' || row.status === 'error') return { ...row, status: 'invalid' };
    if (pin === null) return { ...row, status: 'header-matched-unpinned' };
    check(typeof pin === 'string' && /^[a-f0-9]{64}$/.test(pin), 'Invalid trusted Bitcoin block hash for height ' + row.height);
    return { ...row, status: pin === row.blockHash ? 'externally-verified' : 'invalid' };
  });
  let status;
  if (bitcoin.some(row => row.status === 'externally-verified')) status = 'externally-verified';
  else if (bitcoin.some(row => row.status === 'invalid')) status = 'invalid';
  else if (bitcoin.some(row => row.status === 'header-matched-unpinned')) status = 'header-matched-unpinned';
  else if (bitcoin.some(row => row.status === 'block-claimed')) status = 'block-claimed';
  else if (report.pending.length) status = 'calendar-pending';
  else status = 'unsupported-proof-operations';
  return { ...checkpoint, status, bitcoin, pending: report.pending, other: report.other };
}
