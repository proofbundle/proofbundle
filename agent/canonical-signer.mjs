// Canonical signer adapter for the existing ProofBundle conversation CLI.
//
// The CLI's actors normally load a raw 32-byte Ed25519 seed. The canonical
// registrar keeps its key inside existing custody and exposes only public/sign
// (pb-canonical-sign). This adapter lets an actor sign through that interface
// without copying or exporting a seed, while pinning identity, session, the
// Ed25519 public key and the state packet, and verifying every returned
// signature against the pinned key before it is used.
//
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createPublicKey, verify as nodeVerify } from 'node:crypto';

const SPKI_PREFIX = '302a300506032b6570032100';
const SIG_ALG = 'sig.ed25519.v1';
const HEX64 = /^[0-9a-f]{64}$/;

// Portable default: the current user's ProofBundle install, or an explicit
// override. No host-specific absolute path is baked in.
function defaultSignerBin() {
  const root = process.env.PB_ROOT || join(homedir(), 'pb');
  return join(root, 'bin', 'pb-canonical-sign');
}

function refuse(message) {
  const error = new Error('canonical signer: ' + message);
  error.code = 'PB_CANONICAL_SIGNER_REFUSED';
  throw error;
}

function runSigner(bin, args, input) {
  try {
    const output = execFileSync(bin, args, {
      input,
      encoding: 'utf8',
      timeout: 60000,
      maxBuffer: 1024 * 1024,
      env: { PATH: '/usr/bin:/bin', HOME: process.env.HOME || '', LANG: 'C.UTF-8' },
    });
    return JSON.parse(output);
  } catch (error) {
    if (error.code === 'PB_CANONICAL_SIGNER_REFUSED') throw error;
    const detail = (error.stderr || error.message || '').toString().trim().slice(0, 400);
    return refuse('signer command failed: ' + detail);
  }
}

export function loadCanonicalSigner({
  identity, statePacket, statePacketSha256, sessionId, ed25519Pub,
  signerBin = process.env.PB_CANONICAL_SIGN_BIN || defaultSignerBin(),
}) {
  if (typeof identity !== 'string' || !identity) refuse('identity is required');
  if (typeof statePacket !== 'string' || !statePacket) refuse('state packet is required');
  if (typeof sessionId !== 'string' || !sessionId) refuse('session id is required');
  if (typeof ed25519Pub !== 'string' || !HEX64.test(ed25519Pub)) refuse('pinned Ed25519 key must be 32-byte hex');
  if (typeof statePacketSha256 !== 'string' || !HEX64.test(statePacketSha256)) {
    refuse('admitted state packet digest (sha256) is required');
  }
  const pinned = ed25519Pub.toLowerCase();
  const publicKey = runSigner(signerBin, ['public', '--identity', identity, '--state-packet', statePacket]);
  if (publicKey.identity_id !== identity) refuse('signer identity does not match the pinned identity');
  if (publicKey.session_id !== sessionId) refuse('signer session does not match the pinned session');
  if (String(publicKey.state_packet_sha256 || '') !== statePacketSha256) {
    refuse('state packet digest does not match the admitted packet digest');
  }
  if (String(publicKey.public_key_raw_hex || '').toLowerCase() !== pinned) {
    refuse('signer Ed25519 key does not match the pinned key');
  }
  const spki = createPublicKey({
    key: Buffer.from(SPKI_PREFIX + pinned, 'hex'), format: 'der', type: 'spki',
  });

  function sign(bytes) {
    let input;
    if (Buffer.isBuffer(bytes)) input = bytes;
    else if (bytes instanceof Uint8Array) input = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    else refuse('signing input must be Buffer or Uint8Array');
    const out = runSigner(signerBin, ['sign', '--identity', identity, '--state-packet', statePacket], input);
    const lane = out.lane ?? out.identity_id;
    if (lane !== identity) refuse('signed lane does not match the pinned identity');
    if (out.alg !== SIG_ALG) refuse('signature algorithm is not ' + SIG_ALG);
    if (String(out.pub || '').toLowerCase() !== pinned) refuse('signature key does not match the pinned key');
    if (typeof out.value !== 'string' || !/^[0-9a-f]{128}$/.test(out.value)) refuse('signature value is malformed');
    const signature = Buffer.from(out.value, 'hex');
    if (!nodeVerify(null, input, spki, signature)) {
      refuse('returned signature does not verify against the pinned key');
    }
    return signature;
  }

  return { canonical: true, identityId: identity, sessionId, edPubHex: pinned, sign };
}
