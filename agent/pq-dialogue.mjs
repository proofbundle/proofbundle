// PB-DIALOGUE-MLKEM-2 carries the browser's existing PB-ENCRYPTED-1 profile
// with ML-KEM-768 and ChaCha20-Poly1305 fixed for dialogue.
import { mlkemKeygen, mlkemEncapsulate, mlkemDecapsulate, mlkemCheckEncapsulationKey,
  mlkemCheckDecapsulationKey } from '../crypto/mlkem.mjs';
import { chacha20poly1305Seal, chacha20poly1305Open } from '../crypto/chacha20-poly1305.mjs';
import { hkdfSha256 } from '../crypto/hkdf.mjs';
import { sha256hex } from '../crypto/sha256.mjs';
import { randomBytes } from '../crypto/random.mjs';
import { canonicalizeObject } from '../src/canonical/canonical-json.mjs';
import { hexToBytes } from '../src/encoding/hex.mjs';
import { concatBytes } from '../src/bytes/bytes.mjs';

export const PQ_DIALOGUE = 'PB-DIALOGUE-MLKEM-2';
export const PQ_ACTOR_ENVELOPE = 'PB-AGENT-2';
export const PQ_VERIFIER_TRANSPORT = 'PB-VERIFIER-TRANSPORT-2';
export const PQ_VERIFIER_FILE = 'verifier-transport-v2.json';
const KEM = 'ML-KEM-768';
const AEAD = 'ChaCha20-Poly1305';
const SCHEMA = 'PB-ENCRYPTED-1';
const prefix = new TextEncoder().encode(SCHEMA + '\0');
const b64 = bytes => Buffer.from(bytes).toString('base64url');
const fields = ['schema', 'kem', 'aead', 'kem_ciphertext_b64u', 'salt_b64u', 'nonce_b64u',
  'recipient_sha256', 'ciphertext_b64u', 'tag_b64u'];

function check(condition, message) {
  if (!condition) throw new Error(message);
}

export function validKemPublicHex(value) {
  return typeof value === 'string' && /^[0-9a-f]{2368}$/.test(value) &&
    mlkemCheckEncapsulationKey(hexToBytes(value), KEM);
}

export function loadMlkemReceiver(raw) {
  if (raw.length === 64) {
    const { encapsKey, decapsKey } = mlkemKeygen(Uint8Array.from(raw), KEM);
    return { encapsKey, decapsKey };
  }
  const decapsKey = Uint8Array.from(raw);
  check(mlkemCheckDecapsulationKey(decapsKey, KEM), 'Supply a raw ML-KEM-768 decapsulation key or a 64-byte seed');
  const encapsKey = decapsKey.slice(1152, 2336);
  check(mlkemCheckEncapsulationKey(encapsKey, KEM), 'Invalid embedded ML-KEM-768 receive key');
  return { encapsKey, decapsKey };
}

function fromBase64(text, size) {
  check(typeof text === 'string' && /^[A-Za-z0-9_-]*$/.test(text), 'Invalid PQ ciphertext encoding');
  const bytes = Uint8Array.from(Buffer.from(text, 'base64url'));
  check((size === undefined || bytes.length === size) && b64(bytes) === text, 'Invalid PQ ciphertext length or encoding');
  return bytes;
}

function authenticated(shared, salt, header) {
  const aad = canonicalizeObject(header);
  return { aad, key: hkdfSha256(shared, 32, salt, concatBytes(prefix, aad)) };
}

export function sealPQDialogue(plaintext, recipient) {
  check(mlkemCheckEncapsulationKey(recipient, KEM), 'Invalid ML-KEM-768 dialogue receive key');
  const { sharedSecret, ciphertext: kemCiphertext } = mlkemEncapsulate(recipient, randomBytes(32), KEM);
  const salt = randomBytes(32), nonce = randomBytes(12);
  const header = { schema: SCHEMA, kem: KEM, aead: AEAD, kem_ciphertext_b64u: b64(kemCiphertext),
    salt_b64u: b64(salt), nonce_b64u: b64(nonce), recipient_sha256: sha256hex(recipient) };
  const { key, aad } = authenticated(sharedSecret, salt, header);
  try {
    const { ciphertext, tag } = chacha20poly1305Seal(key, nonce, plaintext, aad);
    return { encoding: 'canonical-json', encrypted: true, kx: PQ_DIALOGUE, body: null,
      box: { ...header, ciphertext_b64u: b64(ciphertext), tag_b64u: b64(tag) } };
  } finally {
    sharedSecret.fill(0);
    key.fill(0);
  }
}

export function checkPQBox(payload, recipientPublicHex) {
  const box = payload?.box;
  check(payload?.encrypted === true && payload.encoding === 'canonical-json' && payload.kx === PQ_DIALOGUE &&
    payload.body === null && Object.keys(payload).length === 5 &&
    box && Object.keys(box).length === fields.length && fields.every(name => Object.hasOwn(box, name)) &&
    box.schema === SCHEMA && box.kem === KEM && box.aead === AEAD &&
    validKemPublicHex(recipientPublicHex) && box.recipient_sha256 === sha256hex(hexToBytes(recipientPublicHex)),
    'PQ dialogue profile or recipient does not match the registered receive key');
  fromBase64(box.kem_ciphertext_b64u, 1088);
  fromBase64(box.salt_b64u, 32);
  fromBase64(box.nonce_b64u, 12);
  fromBase64(box.tag_b64u, 16);
  fromBase64(box.ciphertext_b64u);
}

export function openPQDialogue(payload, receiver) {
  checkPQBox(payload, receiver.publicHex);
  const { ciphertext_b64u, tag_b64u, ...header } = payload.box;
  const salt = fromBase64(header.salt_b64u, 32);
  const shared = mlkemDecapsulate(receiver.decapsKey, fromBase64(header.kem_ciphertext_b64u, 1088), KEM);
  const { key, aad } = authenticated(shared, salt, header);
  try {
    return chacha20poly1305Open(key, fromBase64(header.nonce_b64u, 12), fromBase64(ciphertext_b64u),
      fromBase64(tag_b64u, 16), aad);
  } finally {
    shared.fill(0);
    key.fill(0);
  }
}
