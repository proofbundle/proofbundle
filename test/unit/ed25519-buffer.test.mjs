import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, createPublicKey, sign as nodeSign } from 'node:crypto';
import { verify } from '../../crypto/ed25519.mjs';

test('Ed25519 verification accepts Node Buffer inputs without changing them', () => {
  const seed = Buffer.alloc(32, 2); // deterministic test key with high sign bit in its public encoding
  const privateKey = createPrivateKey({ key: Buffer.concat([
    Buffer.from('302e020100300506032b657004220420', 'hex'), seed,
  ]), format: 'der', type: 'pkcs8' });
  const publicKey = createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).subarray(-32);
  const message = Buffer.from('ProofBundle Ed25519 public key input must remain immutable');
  const signature = nodeSign(null, message, privateKey);
  const publicBefore = Buffer.from(publicKey);
  const signatureBefore = Buffer.from(signature);
  assert.equal(verify(signature, message, publicKey), true);
  assert.deepEqual(publicKey, publicBefore);
  assert.deepEqual(signature, signatureBefore);
});
