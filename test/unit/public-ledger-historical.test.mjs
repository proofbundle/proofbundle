import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonicalizeObject } from '../../src/canonical/canonical-json.mjs';
import { bytesToHex as hex } from '../../src/encoding/hex.mjs';
import { concatBytes } from '../../src/bytes/bytes.mjs';
import { sha256, sha256hex } from '../../crypto/sha256.mjs';
import { keyPairFromSeed, sign } from '../../crypto/ed25519.mjs';
import { mldsaKeygen, mldsaSign } from '../../crypto/mldsa.mjs';
import { serializeOts } from '../../cli/ots.mjs';
import { bindSiSecond, createSnapshot, operatorTrust, createInclusionProof,
  verifySnapshot, verifyInclusionProof, verifyRelayIdentity, encodeCheckpoint } from '../../src/ledger/public-ledger.mjs';
import { importCheckpointProof, verifyCheckpointProof } from '../../src/ledger/checkpoint-ots.mjs';

const seed = n => new Uint8Array(32).fill(n);
const issuerSeed = seed(11), operatorEd = seed(12), operatorMl = seed(13);
const ledger_id = 'historical-fixture';
const trust = operatorTrust(ledger_id, operatorEd, operatorMl);
const canonical = canonicalizeObject;
const hash = value => sha256hex(canonical(value));
const text = new TextEncoder();
const signingBytes = value => concatBytes(text.encode(value.version + '\0'), canonical(value));
const witness = JSON.parse(readFileSync(new URL('../../formal/si-second/source-record/witness.json', import.meta.url)));

function historicalSnapshot() {
  const body = {
    version: 'PB-PUBLIC-RECORD-1', visibility: 'public', ledger_id, kind: 'identity',
    issuer: 'legacy-issuer', ed25519_public_hex: hex(keyPairFromSeed(issuerSeed).publicKey),
  };
  const record = value => ({ body: value, signature: hex(sign(signingBytes(value), issuerSeed)) });
  const entry = { seq: 0, prev_hash: null, record: record(body) };
  const attestation = { seq: 1, prev_hash: hash(entry), record: record({
    version: body.version, visibility: 'public', ledger_id, kind: 'attestation', issuer: body.issuer,
    subject: body.issuer, predicate: 'historical-fixture', artifact_sha256: 'a9'.repeat(32),
  }) };
  const leaf = item => sha256(concatBytes(Uint8Array.of(0), canonical(item)));
  const checkpointBody = {
    version: 'PB-PUBLIC-CHECKPOINT-1', ledger_id, size: 2, head_sha256: hash(attestation),
    merkle_root_sha256: sha256hex(concatBytes(Uint8Array.of(1), leaf(entry), leaf(attestation))),
    previous_checkpoint_sha256: null, si_second: bindSiSecond(witness),
  };
  const message = signingBytes(checkpointBody);
  const { privateKey } = mldsaKeygen(operatorMl, 'ML-DSA-65');
  const checkpoint = { body: checkpointBody, signatures: {
    ed25519: hex(sign(message, operatorEd)),
    mldsa65: hex(mldsaSign(privateKey, message, seed(14), 'ML-DSA-65')),
  } };
  return { version: 'PB-PUBLIC-LEDGER-1', entries: [entry, attestation], checkpoint };
}

test('historical Ed25519-only records verify explicitly and cannot enter the new relay trust path', async () => {
  const snapshot = historicalSnapshot();
  const opts = { historical: true };
  assert.throws(() => verifySnapshot(snapshot, trust), /explicit historical verification/);
  const report = verifySnapshot(snapshot, trust, opts);
  assert.equal(report.size, 2);
  const inclusion = createInclusionProof(snapshot, trust, 0, opts);
  assert.equal(verifyInclusionProof(inclusion, trust, opts).seq, 0);
  assert.equal(verifyInclusionProof(createInclusionProof(snapshot, trust, 1, opts), trust, opts).seq, 1);
  assert.throws(() => verifyInclusionProof(inclusion, trust), /explicit historical verification/);
  assert.throws(() => verifyRelayIdentity(inclusion, trust, { recipient: 'legacy-issuer',
    checkpointSha256: report.checkpoint_sha256 }), /explicit historical verification/);
  assert.throws(() => createSnapshot({ ledgerId: ledger_id, records: snapshot.entries.map(entry => entry.record),
    witness, ed25519Seed: operatorEd, mldsa65Seed: operatorMl }), /checkpoint profile/);

  const digest = sha256(encodeCheckpoint(snapshot.checkpoint));
  const originalOts = serializeOts({ hashOp: 'sha256', digest,
    timestamp: { msg: digest, attestations: [{ kind: 'pending', uri: 'https://historic.calendar.opentimestamps.org' }], ops: [] } });
  assert.throws(() => importCheckpointProof(snapshot.checkpoint, originalOts, trust), /explicit historical verification/);
  const historicalPackage = importCheckpointProof(snapshot.checkpoint, originalOts, trust, opts);
  assert.equal((await verifyCheckpointProof(historicalPackage, trust, opts)).status, 'calendar-pending');
  await assert.rejects(verifyCheckpointProof(historicalPackage, trust), /explicit historical verification/);
});
