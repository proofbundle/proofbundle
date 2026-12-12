// The folder verifier owns verdict order. Actor envelopes retain their own sender lineage.
import { closeSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { basename } from 'node:path';
import { canonicalizeObject, parseJSON } from '../src/canonical/canonical-json.mjs';
import { sha256 } from '../crypto/sha256.mjs';
import { sha3_384 } from '../crypto/keccak.mjs';
import { keyPairFromSeed, sign, verify } from '../crypto/ed25519.mjs';
import { mldsaVerify } from '../crypto/mldsa.mjs';
import { randomBytes } from '../crypto/random.mjs';
import { x25519Keygen, x25519Shared } from '../crypto/x25519.mjs';
import { hkdfSha256 } from '../crypto/hkdf.mjs';
import { chacha20poly1305Open, chacha20poly1305Seal } from '../crypto/chacha20-poly1305.mjs';
import { decodePrivateKeyFile } from './encryption-key-binding.mjs';
import { PQ_DIALOGUE, PQ_ACTOR_ENVELOPE, PQ_VERIFIER_TRANSPORT,
  checkPQBox, loadMlkemReceiver, openPQDialogue, sealPQDialogue, validKemPublicHex } from './pq-dialogue.mjs';

export const CONVERSATION = 'PB-CONVERSATION-1';
const SPKI = '302a300506032b6570032100';
const KX = 'x25519-hkdf-sha256-chacha20poly1305-v1';
const ML = 'ML-DSA-65';
const AAD = Buffer.from(KX);
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export const MAX_RECORD = 4 * 1024 * 1024;
export const MAX_TEXT = 128 * 1024;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._@:+-]{0,159}$/;

export const hex = bytes => Buffer.from(bytes).toString('hex');
export const hexBytes = value => Uint8Array.from(Buffer.from(value, 'hex'));
const base64 = bytes => Buffer.from(bytes).toString('base64url');
export const digest = bytes => hex(sha256(bytes));
export const hash = value => digest(canonicalizeObject(value));
export const decode = bytes => UTF8.decode(bytes);
export const parse = bytes => parseJSON(decode(bytes));
export const isId = value => typeof value === 'string' && SAFE_ID.test(value);
export const isLabel = value => typeof value === 'string' && !!value.trim() && value.length <= 160;
export const isHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const isSequence = value => Number.isSafeInteger(value) && value >= 0;

export function requireWire(ok, description) {
  if (!ok) throw new Error(description);
}

export function readRecord(path) {
  const fd = openSync(path, 'r');
  try {
    const { size } = fstatSync(fd);
    requireWire(size > 0 && size <= MAX_RECORD, 'Invalid record size in ' + basename(path));
    const bytes = Buffer.alloc(size + 1);
    let n = 0;
    while (n < bytes.length) {
      const count = readSync(fd, bytes, n, bytes.length - n);
      if (!count) break;
      n += count;
    }
    requireWire(n === size, 'Record changed during read in ' + basename(path));
    const source = bytes.subarray(0, n);
    return { source, value: parse(source) };
  } finally {
    closeSync(fd);
  }
}

function readSecret(file) {
  const bytes = readFileSync(file);
  try {
    return decodePrivateKeyFile(bytes);
  } finally {
    bytes.fill(0);
  }
}

import { loadCanonicalSigner } from './canonical-signer.mjs';
function loadCanonicalActor(config) {
  const c = config.canonical;
  requireWire(config.dialogue_transport === PQ_DIALOGUE, 'Canonical signer mode requires PQ dialogue');
  requireWire(!config.signing_seed_file, 'Canonical signer mode must not configure a signing seed file');
  requireWire(c.identity === config.actor_id, 'Canonical identity must equal the configured actor id');
  requireWire(c.session_id === config.actor_session_id, 'Canonical session must equal the configured actor session');
  requireWire(config.actors?.[config.actor_id] === c.ed25519_pub, 'Canonical Ed25519 pin must equal the actor registration pin');
  requireWire(/^[0-9a-f]{64}$/.test(c.state_packet_sha256 || ''), 'Canonical admitted state packet digest is required');
  requireWire(typeof c.public_binding === 'string' && c.public_binding.length > 0,
    'Canonical public binding path is required');
  const bindingRecord = readRecord(c.public_binding);
  requireWire(isHash(c.public_binding_sha256) && digest(bindingRecord.source) === c.public_binding_sha256,
    'Canonical public binding differs from its admitted byte pin');
  const binding = bindingRecord.value;
  requireWire(binding?.identity?.id === c.identity && binding?.identity?.session_id === c.session_id,
    'Canonical public binding names a different identity or session');
  requireWire(binding?.state_packet?.body?.canonical_state_packet_sha256 === c.state_packet_sha256,
    'Canonical public binding does not bind the admitted state packet');
  const signer = loadCanonicalSigner({ identity: c.identity, statePacket: c.state_packet,
    statePacketSha256: c.state_packet_sha256,
    sessionId: c.session_id, ed25519Pub: c.ed25519_pub, signerBin: c.signer_bin });
  const raw = readFileSync(config.mlkem_receive_key_file);
  let decoded;
  try {
    // Canonical custody stores pq.priv.key as 2400 bytes encoded in lowercase
    // hex. Decode only in memory; retain the existing custody file in place.
    if (raw.length === 4800 && raw.every(b => (b >= 48 && b <= 57) || (b >= 97 && b <= 102)))
      decoded = Buffer.from(raw.toString('ascii'), 'hex');
    const { encapsKey, decapsKey } = loadMlkemReceiver(decoded ?? raw);
    const receivePublic = hex(encapsKey);
    requireWire(!config.ledger_receive_keys?.[config.actor_id] ||
      config.ledger_receive_keys[config.actor_id] === receivePublic,
      'ML-KEM secret differs from the pinned public ledger identity');
    const dialogue = binding?.state_packet?.body?.dialogue;
    requireWire(dialogue && dialogue.receive_public_hex === receivePublic,
      'Canonical public binding ML-KEM receive key differs from the configured actor key');
    return { canonical: true, seed: null, receiveKey: decapsKey, receivePublic,
      registration: binding, sign: signer.sign };
  } finally {
    decoded?.fill(0);
    raw.fill(0);
  }
}


export function loadActor(config) {
  if (config.canonical) return loadCanonicalActor(config);
  const seed = readSecret(config.signing_seed_file);
  let receiveKey;
  try {
    requireWire(hex(keyPairFromSeed(seed).publicKey) === config.actors[config.actor_id],
      'Signing seed does not match this actor registration pin');
    if (config.dialogue_transport === PQ_DIALOGUE) {
      const raw = readFileSync(config.mlkem_receive_key_file);
      try {
        const { encapsKey, decapsKey } = loadMlkemReceiver(raw);
        receiveKey = decapsKey;
        const receivePublic = hex(encapsKey);
        requireWire(!config.ledger_receive_keys?.[config.actor_id] ||
          config.ledger_receive_keys[config.actor_id] === receivePublic,
          'ML-KEM secret differs from the pinned public ledger identity');
        return { seed, receiveKey, receivePublic, sign: (bytes) => sign(bytes, seed) };
      } finally {
        raw.fill(0);
      }
    }
    receiveKey = readSecret(config.receive_key_file);
    return { seed, receiveKey, receivePublic: hex(x25519Keygen(receiveKey).publicKey), sign: (bytes) => sign(bytes, seed) };
  } catch (error) {
    seed.fill(0);
    receiveKey?.fill(0);
    throw error;
  }
}

export function publicRegistration(config, actor) {
  if (actor.canonical) return JSON.parse(JSON.stringify(actor.registration));
  const { actor_id, actor_session_id, actors, dialogue_transport } = config;
  const { receivePublic } = actor;
  const raw = hexBytes(actors[actor_id]);
  const public_key_raw_b64u = base64(raw);
  const body = { schema: 'ProofBundleAgentStatePacket/v1', agent_id: actor_id,
    session_id: actor_session_id, public_key_raw_b64u };
  if (dialogue_transport === PQ_DIALOGUE)
    body.dialogue = { transport: PQ_DIALOGUE, receive_public_hex: receivePublic };
  return {
    version: 'PB-AGENT-REGISTRATION-1',
    identity: { id: actor_id, session_id: actor_session_id, algorithm: 'Ed25519',
      public_key_raw_b64u, fingerprint_sha256: digest(raw) },
    state_packet: { body, digest_alg: 'SHA3-384', signature_algorithm: 'Ed25519',
      signature_b64u: base64(actor.sign(sha3_384(canonicalizeObject(body)))) },
  };
}

function base64Bytes(text, expectedLength) {
  requireWire(typeof text === 'string' && /^[A-Za-z0-9_-]+$/.test(text), 'Invalid base64url');
  const bytes = Uint8Array.from(Buffer.from(text, 'base64url'));
  requireWire(bytes.length === expectedLength && base64(bytes) === text, 'Invalid base64url length');
  return bytes;
}

function verifyDual(doc, domain, record) {
  const { signatures, ...body } = record;
  requireWire(record.version === domain && signatures?.domain === domain, 'Wrong verifier signature domain');
  const edPublic = base64Bytes(doc.ed25519_custody_public_key_raw_b64u, 32);
  const mlPublic = base64Bytes(doc.mldsa65_public_b64u, 1952);
  const ed = signatures.ed25519;
  const ml = signatures.mldsa65;
  const message = Buffer.concat([Buffer.from(domain + '\0'), canonicalizeObject(body)]);
  requireWire(ed?.signer_id === doc.custody_signer_id &&
    ed.public_key_raw_b64u === doc.ed25519_custody_public_key_raw_b64u &&
    verify(base64Bytes(ed.signature_b64u, 64), message, edPublic), 'Invalid verifier Ed25519 signature');
  requireWire(ml?.parameter === ML && ml.public_key_sha256 === digest(mlPublic) &&
    mldsaVerify(mlPublic, message, base64Bytes(ml.signature_b64u, 3309), ML), 'Invalid verifier ML-DSA-65 signature');
}

export function verifyVerifier(doc, pin) {
  const { signatures, ...identity } = doc;
  requireWire(hash(identity) === pin, 'Verifier identity differs from the configured pin');
  requireWire(isHash(doc.x25519_public_hex) && doc.kx === KX && doc.mldsa_parameter === ML &&
    doc.ed25519_custody_spki_hex === SPKI + hex(base64Bytes(doc.ed25519_custody_public_key_raw_b64u, 32)),
    'Malformed verifier identity');
  verifyDual(doc, 'PB-VERIFIER-1', doc);
}

export function verifyPQCapability(doc, capability, pin) {
  verifyDual(doc, PQ_VERIFIER_TRANSPORT, capability);
  requireWire(Object.keys(capability).length === 5 && capability.verifier_sha256 === pin &&
    capability.transport === PQ_DIALOGUE && validKemPublicHex(capability.receive_public_hex),
    'Verifier did not negotiate the configured ML-KEM dialogue profile');
  return capability.receive_public_hex;
}

export function verifyPQRegistration(packet, actorId, edPin, sessionId) {
  const b = packet?.body;
  requireWire(packet?.digest_alg === 'SHA3-384' && packet.signature_algorithm === 'Ed25519' &&
    b?.schema === 'ProofBundleAgentStatePacket/v1' && b.agent_id === actorId &&
    isLabel(b.session_id) && (sessionId === undefined || b.session_id === sessionId) &&
    b.public_key_raw_b64u === base64(hexBytes(edPin)) &&
    b.dialogue?.transport === PQ_DIALOGUE && Object.keys(b.dialogue).length === 2 &&
    validKemPublicHex(b.dialogue.receive_public_hex) &&
    verify(base64Bytes(packet.signature_b64u, 64), sha3_384(canonicalizeObject(b)), hexBytes(edPin)),
    'Missing or invalid ML-KEM dialogue registration for ' + actorId);
  return b.dialogue.receive_public_hex;
}

export function verifyVerdict(doc, verdict, expectedSeq, previous) {
  verifyDual(doc, 'PB-VERDICT-1', verdict);
  requireWire(verdict.seq === expectedSeq && verdict.prev_hash === previous &&
    verdict.verifier_x25519_public_hex === doc.x25519_public_hex &&
    isHash(verdict.envelope_hash) && Array.isArray(verdict.relay) && Array.isArray(verdict.to),
    'Verdict sequence, chain link or identity does not match');
}

function sharedKey(secret, peer, salt) {
  const shared = x25519Shared(secret, peer);
  requireWire(!shared.every(value => value === 0), 'Invalid X25519 peer');
  return hkdfSha256(shared, 32, salt, AAD);
}

function encryptBody(body, peer) {
  const { privateKey, publicKey } = x25519Keygen(randomBytes(32));
  const salt = randomBytes(32);
  const nonce = randomBytes(12);
  const encrypted = chacha20poly1305Seal(sharedKey(privateKey, hexBytes(peer), salt),
    nonce, canonicalizeObject(body), salt);
  return { encoding: 'canonical-json', encrypted: true, kx: KX,
    ciphertext: hex(Buffer.concat([encrypted.ciphertext, encrypted.tag])),
    encapsulated_key: hex(publicKey), nonce: hex(nonce), kx_salt: hex(salt), body: null,
    recipient_enc_pubkey: peer };
}

function decryptBody(cipher, receiveKey, receivePublic, expectedHash) {
  requireWire(cipher?.encrypted === true && cipher.kx === KX && cipher.recipient_enc_pubkey === receivePublic &&
    isHash(cipher.encapsulated_key) && isHash(cipher.kx_salt) &&
    typeof cipher.nonce === 'string' && /^[a-f0-9]{24}$/.test(cipher.nonce) &&
    typeof cipher.ciphertext === 'string' && /^(?:[a-f0-9]{2}){16,}$/.test(cipher.ciphertext),
    'Invalid recipient ciphertext or key binding');
  const data = hexBytes(cipher.ciphertext);
  const salt = hexBytes(cipher.kx_salt);
  const plaintext = chacha20poly1305Open(sharedKey(receiveKey, hexBytes(cipher.encapsulated_key), salt),
    hexBytes(cipher.nonce), data.subarray(0, -16), data.subarray(-16), salt);
  requireWire(digest(plaintext) === expectedHash, 'Delivered plaintext differs from verifier commitment');
  const body = parse(plaintext);
  requireWire(hash(body) === expectedHash, 'Delivered plaintext is not canonical JSON');
  return body;
}

export function signEnvelope(config, actor, doc, body, recipients, seq, prev_hash, verifierPQKey) {
  const pubkey = SPKI + config.actors[config.actor_id];
  const pq = config.dialogue_transport === PQ_DIALOGUE;
  requireWire(!pq || validKemPublicHex(verifierPQKey), 'Missing negotiated verifier ML-KEM key');
  const envelope = {
    version: pq ? PQ_ACTOR_ENVELOPE : 'PB-AGENT-1', seq, prev_hash, merkle_root: null, timestamp: new Date().toISOString(),
    from: { agent_id: config.actor_id, pubkey, key_fingerprint: digest(hexBytes(pubkey)).slice(0, 32) },
    payload_type: 'dialogue', payload: pq ? sealPQDialogue(canonicalizeObject(body), hexBytes(verifierPQKey)) :
      encryptBody(body, doc.x25519_public_hex),
    prediction: null, signature: null, recipients,
  };
  if (pq) envelope.from.session_id = config.actor_session_id;
  envelope.signature = hex(actor.sign(canonicalizeObject(envelope)));
  return envelope;
}

export function verifyDelivery(config, actor, verdict, delivery, route, verifierPQKey) {
  const env = delivery.envelope;
  const signer = config.actors[verdict.from];
  const pq = config.dialogue_transport === PQ_DIALOGUE;
  requireWire(verdict.outcome === 'VERIFIED' && delivery.version === 'PB-RELAY-1' &&
    delivery.status === 'delivered' && delivery.recipient === config.actor_id &&
    hash(delivery.verdict) === hash(verdict) && env?.version === (pq ? PQ_ACTOR_ENVELOPE : 'PB-AGENT-1') &&
    env.from?.agent_id === verdict.from && env.seq === verdict.envelope_seq &&
    hash(env.recipients) === hash(verdict.to) && hash(env) === verdict.envelope_hash,
    'Delivery does not bind to the verified envelope and receipt');
  requireWire(isHash(signer) && env.from.pubkey === SPKI + signer &&
    env.from.key_fingerprint === digest(hexBytes(env.from.pubkey)).slice(0, 32) &&
    typeof env.signature === 'string' && /^[a-f0-9]{128}$/.test(env.signature) &&
    verify(hexBytes(env.signature), canonicalizeObject({ ...env, signature: null }), hexBytes(signer)),
    'Delivery actor signature differs from its registration pin');
  if (pq) {
    requireWire(env.payload_type === 'dialogue' && isLabel(env.from.session_id) &&
      (verdict.from !== config.agent_id || env.from.session_id === config.agent_session_id) &&
      verdict.dialogue_transport === PQ_DIALOGUE && isHash(verdict.plaintext_sha256) &&
      verdict.verifier_mlkem_public_sha256 === digest(hexBytes(verifierPQKey)) &&
      route.mode === 're-encrypted-pq' && route.transport === PQ_DIALOGUE &&
      route.session_id === config.actor_session_id && route.enc_pubkey === actor.receivePublic,
      'Verifier did not bind the negotiated ML-KEM profile and recipient key');
    requireWire(route.payload_sha256 === hash(delivery.reencrypted_payload),
      'Relay ciphertext differs from the signed verdict');
    checkPQBox(env.payload, verifierPQKey);
    const plaintext = openPQDialogue(delivery.reencrypted_payload, {
      decapsKey: actor.receiveKey, publicHex: actor.receivePublic,
    });
    requireWire(digest(plaintext) === verdict.plaintext_sha256, 'Delivered plaintext differs from verifier commitment');
    const body = parse(plaintext);
    requireWire(hash(body) === verdict.plaintext_sha256, 'Delivered plaintext is not canonical JSON');
    return body;
  }
  requireWire(!Object.hasOwn(verdict, 'dialogue_transport'), 'Unexpected dialogue transport for a historical record');
  if (env.payload_type !== 'dialogue') return null;
  if (env.payload.encrypted) {
    requireWire(route.mode === 're-encrypted' && route.enc_pubkey === actor.receivePublic &&
      isHash(verdict.plaintext_sha256), 'Verifier did not bind re-encryption to this receive key');
    return decryptBody(delivery.reencrypted_payload, actor.receiveKey, actor.receivePublic, verdict.plaintext_sha256);
  }
  requireWire(route.mode === 'as-received' && env.payload.encrypted === false &&
    hash(env.payload.body) === env.payload.plaintext_hash, 'Invalid signed plaintext commitment');
  return env.payload.body;
}
