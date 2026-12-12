import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { canonicalizeObject } from '../../src/canonical/canonical-json.mjs';
import {
  CAESIUM_PERIODS_PER_SECOND, SI_SECOND_WITNESS_REFERENCE, isPinnedSiSecondWitnessReference,
  splitCaesiumTicks, validateSiSecondForm, verifySiSecondWitness,
} from '../../src/si-second.mjs';

const source = new URL('../../formal/si-second/source-record/', import.meta.url);
const bytes = name => readFileSync(new URL(name, source));
const witness = bytes('witness.json');
const receipt = bytes('witness.pb.json');
const json = data => JSON.parse(data);
const digest = (algorithm, data) => createHash(algorithm).update(data).digest();

test('pins and cryptographic commitments agree with the source manifest and independent providers', () => {
  const manifest = json(readFileSync(new URL('../SOURCE_MANIFEST.json', source)));
  const { reference, periods, scope, signer } = verifySiSecondWitness(witness, receipt);
  assert.equal(periods, '9192631770');
  assert.equal(scope, 'form-only');
  assert(isPinnedSiSecondWitnessReference(reference));
  for (const [name, input, expected] of [
    ['witness.json', witness, reference.witness_sha256],
    ['witness.pb.json', receipt, reference.receipt_sha256],
  ]) {
    const pin = manifest.entries.find(entry => entry.member === name);
    assert.deepEqual([pin.bytes, pin.sha256], [input.length, expected]);
    assert.equal(digest('sha256', input).toString('hex'), expected);
  }

  const { seal, ...unsigned } = json(receipt);
  const { artifacts: [artifact] } = unsigned.payload;
  const signingDigest = digest('sha256', canonicalizeObject(unsigned));
  assert.equal(signingDigest.toString('base64url'), seal.digest_b64u);
  const publicKey = createPublicKey({ format: 'der', type: 'spki', key: Buffer.concat([
    Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(signer, 'base64url'),
  ]) });
  assert(verify(null, signingDigest, publicKey, Buffer.from(seal.signature_b64u, 'base64url')));
  assert.equal(digest('sha256', Buffer.concat([Buffer.of(0), witness])).toString('base64url'), artifact.merkle_root_b64u);
  const length = Buffer.alloc(8);
  length.writeBigUInt64LE(BigInt(witness.length));
  const content = Buffer.concat([Buffer.from('artifact.content\0'), length, witness]);
  assert.equal(digest('sha3-384', content).toString('hex'), artifact.gpx_content_address);
});

test('Nat clock counts remain exact at rollover and past the Number and uint64 limits', () => {
  const l = CAESIUM_PERIODS_PER_SECOND;
  const vectors = [
    [0n, 0n, 0n], [l - 1n, 0n, 9192631769n], [l, 1n, 0n], [l + 1n, 1n, 1n],
    [18446744073709551616n, 2006688023n, 1001260906n],
    [9007199254740993n * l + 17n, 9007199254740993n, 17n],
  ];
  for (const [ticks, seconds, phase] of vectors) {
    assert.deepEqual(splitCaesiumTicks(ticks.toString()), { seconds, phase });
    assert.equal(seconds * l + phase, ticks);
    assert(phase >= 0n && phase < l);
  }
  for (const malformed of [-1n, 1, '-1', '+1', '001', '1.0', '1e3', '7\n', ' 1', '']) {
    assert.throws(() => splitCaesiumTicks(malformed), TypeError);
  }
});

test('checks source negative twins, strict canonical bytes and the Lean reversed transition control', () => {
  for (const name of ['twin_succ_periods.json', 'twin_empty_corrections.json', 'twin_other_species.json', 'twin_same_level.json']) {
    assert.throws(() => validateSiSecondForm(bytes(name)), { code: 'NOT_A_SECOND' });
  }
  assert.throws(() => validateSiSecondForm(bytes('malformed_extra_key.json')), { code: 'MALFORMED' });
  assert.throws(() => validateSiSecondForm(bytes('malformed_trailing_space.json')), { code: 'NONCANONICAL' });
  assert.throws(() => validateSiSecondForm(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), witness])));
  const changed = json(witness);
  changed.transition = { levelA: 'fFour', levelB: 'fThree' };
  const reversed = canonicalizeObject(changed);
  assert.equal(validateSiSecondForm(reversed).periods, CAESIUM_PERIODS_PER_SECOND);
  assert.throws(() => verifySiSecondWitness(reversed, receipt), { code: 'ARTIFACT_MISMATCH' });
});

test('rejects an altered root, signature, signer, exact receipt bytes or checkpoint reference', () => {
  assert.throws(() => verifySiSecondWitness(witness, bytes('witness_tampered_root.pb.json')), { code: 'DIGEST_MISMATCH' });
  const badSignature = json(receipt);
  const signature = Buffer.from(badSignature.seal.signature_b64u, 'base64url');
  signature[0] ^= 1;
  badSignature.seal.signature_b64u = signature.toString('base64url');
  assert.throws(() => verifySiSecondWitness(witness, canonicalizeObject(badSignature)), { code: 'INVALID_SIGNATURE' });
  const badSigner = json(receipt);
  badSigner.seal.pub_b64u = Buffer.alloc(32).toString('base64url');
  assert.throws(() => verifySiSecondWitness(witness, canonicalizeObject(badSigner)), { code: 'UNEXPECTED_SIGNER' });
  assert.throws(() => verifySiSecondWitness(witness, Buffer.concat([receipt, Buffer.from('\n')])), { code: 'PIN_MISMATCH' });
  assert(!isPinnedSiSecondWitnessReference({ ...SI_SECOND_WITNESS_REFERENCE, receipt_sha256: '0'.repeat(64) }));
  assert(!isPinnedSiSecondWitnessReference({ ...SI_SECOND_WITNESS_REFERENCE, time: '2026-09-15' }));
});
