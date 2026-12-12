import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEncryptionKeyBinding, decodePrivateKeyFile, verifyEncryptionKeyBinding } from '../../agent/encryption-key-binding.mjs';
import * as ed from '../../crypto/ed25519.mjs';
import { sha256 } from '../../crypto/sha256.mjs';
import { sha3_384 } from '../../crypto/keccak.mjs';
import { canonicalizeObject } from '../../src/canonical/canonical-json.mjs';

const signingSeed = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
const receiveSecret = Uint8Array.from({ length: 32 }, (_, i) => i + 33);
const publicKey = ed.keyPairFromSeed(signingSeed).publicKey;
const registeredEd25519PublicHex = Buffer.from(publicKey).toString('hex');

test('key file decoder accepts pb-act hex seed and raw private bytes', () => {
  assert.deepEqual(decodePrivateKeyFile(Buffer.from(signingSeed)), Buffer.from(signingSeed));
  assert.deepEqual(decodePrivateKeyFile(Buffer.from(Buffer.from(signingSeed).toString('hex') + '\n')), Buffer.from(signingSeed));
  assert.throws(() => decodePrivateKeyFile(Buffer.from('00'.repeat(31))), /32 raw bytes or 64 hex digits/);
});

test('agent-held signing key binds the receive key and session', () => {
  const record = createEncryptionKeyBinding({ agentId: 'receiver', sessionId: 'session-1',
    ed25519Seed: signingSeed, x25519Private: receiveSecret, registeredEd25519PublicHex });
  assert.equal(verifyEncryptionKeyBinding(record, publicKey), true);
  assert.equal(verifyEncryptionKeyBinding({ ...record, enc_pubkey: '00'.repeat(32) }, publicKey), false);
  assert.equal(verifyEncryptionKeyBinding({ ...record, session_id: 'session-2' }, publicKey), false);
  assert.equal(verifyEncryptionKeyBinding({ ...record, agent_id: 'other' }, publicKey), false);
  assert.equal(verifyEncryptionKeyBinding({ ...record, signature: '00'.repeat(64) }, publicKey), false);
  assert.throws(() => createEncryptionKeyBinding({ agentId: 'receiver', sessionId: 'session-1',
    ed25519Seed: signingSeed, x25519Private: receiveSecret, registeredEd25519PublicHex: '00'.repeat(32) }),
  /does not match/);
});

test('the browser registry excludes malformed and unproven agent identities', async () => {
  const html = readFileSync(new URL('../../proofbundle.html', import.meta.url), 'utf8');
  const start = html.indexOf(' async function registered_agents(){');
  const end = html.indexOf(' async function registry_key(', start);
  assert.ok(start >= 0 && end > start, 'browser agent registry exists');
  const effectiveStart = html.indexOf(' async function effective_registration(base,rows){');
  const effectiveEnd = html.indexOf('async function register_from_file(', effectiveStart);
  assert.ok(effectiveStart >= 0 && effectiveEnd > effectiveStart, 'browser effective registration exists');
  const canonical = value => new TextDecoder().decode(canonicalizeObject(value));
  const utf8 = value => new TextEncoder().encode(value);
  const digest = value => Buffer.from(sha256(value)).toString('hex');
  const body = { schema: 'ProofBundleAgentStatePacket/v1', agent_id: 'receiver',
    session_id: 'session-1', public_key_raw_b64u: Buffer.from(publicKey).toString('base64url') };
  const identity = { id: 'receiver', session_id: 'session-1', algorithm: 'Ed25519',
    public_key_raw_b64u: body.public_key_raw_b64u, fingerprint_sha256: digest(publicKey) };
  const row = { id: 'agent:' + digest(utf8(canonical({ agent_id: 'receiver', session_id: 'session-1' }))),
    identity, state_packet: { body, digest_alg: 'SHA3-384', signature_algorithm: 'Ed25519',
      signature_b64u: Buffer.from(ed.sign(sha3_384(utf8(canonical(body))), signingSeed)).toString('base64url') } };
  let rows = [row];
  const registry = new Function('pb_local_identity', 'req', 'sha_hex', 'utf8', 'canonical_json', 'SAFE_ID',
    'b64u_decode', 'pb_core', 'ed', 'hex', html.slice(start, end) +
      html.slice(effectiveStart, effectiveEnd) + '\nreturn registered_agents;')(
    { database: Promise.resolve({ transaction: () => ({ objectStore: () => ({ getAll: () => null }) }) }) },
    async () => rows, digest, utf8, canonical, /^[A-Za-z0-9][A-Za-z0-9._@:+-]{0,159}$/,
    value => Uint8Array.from(Buffer.from(value, 'base64url')),
    { 'crypto/keccak.mjs': { sha3_384 } }, ed, value => Buffer.from(value).toString('hex'));
  assert.equal((await registry()).get('receiver')?.[0].raw_hex, registeredEd25519PublicHex);
  rows = [{ ...row, state_packet: { ...row.state_packet, signature_b64u: Buffer.alloc(64).toString('base64url') } }];
  assert.equal((await registry()).has('receiver'), false);
  rows = [{ ...row, identity: { ...identity, public_key_raw_b64u: 'invalid!' } }];
  assert.equal((await registry()).has('receiver'), false);
});

test('the browser relay accepts only the signed registered receive key', async () => {
  const html = readFileSync(new URL('../../proofbundle.html', import.meta.url), 'utf8');
  const start = html.indexOf(' async function registry_key(registry,agent_id,registered){');
  const end = html.indexOf(' function decrypt_payload(', start);
  assert.ok(start >= 0 && end > start, 'browser registry verifier exists');
  const source = html.slice(start, end);
  const registryKey = new Function('read_text', 'parse_native_json', 'is_hex', 'ed', 'unhex', 'utf8', 'canonical_json', source + '\nreturn registry_key;')(
    async (_directory, _name) => JSON.stringify(record), JSON.parse,
    (value, length) => typeof value === 'string' && new RegExp('^[0-9a-f]{' + length + '}$').test(value),
    ed, value => Uint8Array.from(Buffer.from(value, 'hex')), value => new TextEncoder().encode(value),
    value => new TextDecoder().decode(canonicalizeObject(value)));
  const valid = createEncryptionKeyBinding({ agentId: 'receiver', sessionId: 'session-1',
    ed25519Seed: signingSeed, x25519Private: receiveSecret, registeredEd25519PublicHex });
  const registered = new Map([['receiver', [{ session_id: 'session-1', raw_hex: registeredEd25519PublicHex }]]]);
  let record = valid;
  assert.equal((await registryKey({}, 'receiver', registered)).enc_pubkey, valid.enc_pubkey);
  record = { ...valid, enc_pubkey: '00'.repeat(32) };
  assert.equal((await registryKey({}, 'receiver', registered)).enc_pubkey, null);
  record = { agent_id: 'receiver', enc_pubkey: valid.enc_pubkey };
  assert.equal((await registryKey({}, 'receiver', registered)).enc_pubkey, null);
});
