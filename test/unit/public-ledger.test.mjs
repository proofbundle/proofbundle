import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify as opensslVerify } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keyPairFromSeed, sign as edSign } from '../../crypto/ed25519.mjs';
import { mldsaKeygen, mldsaSign } from '../../crypto/mldsa.mjs';
import { mlkemKeygen, mlkemDecapsulate } from '../../crypto/mlkem.mjs';
import { parseOts, attestations, serializeOts, main as otsMain } from '../../cli/ots.mjs';
import { applyOp } from '../../cli/ots.mjs';
import { RECORD_VERSION, CHECKPOINT_VERSION, SI_SECOND_SOURCE, bindSiSecond, createSnapshot, verifySnapshot, signRecord,
  operatorTrust, createInclusionProof, verifyCheckpoint, verifyInclusionProof, verifyRelayIdentity,
  encodeCheckpoint } from '../../src/ledger/public-ledger.mjs';
import { importCheckpointProof, verifyCheckpointProof } from '../../src/ledger/checkpoint-ots.mjs';
import { encapsulateForRelayIdentity } from '../../src/ledger/relay-recipient.mjs';

const witnessUrl = new URL('../../formal/si-second/source-record/witness.json', import.meta.url);
const readWitness = readFileSync(witnessUrl);
const witness = JSON.parse(readWitness);
const referenceSha = bytes => createHash('sha256').update(bytes).digest();
const hex = bytes => Buffer.from(bytes).toString('hex');
const seeds = [1, 2, 3, 4, 5, 6].map(byte => new Uint8Array(32).fill(byte));
const [ed25519Seed, mldsa65Seed, alphaSeed, betaSeed, alphaMl, betaMl] = seeds;
const alphaKem = mlkemKeygen(new Uint8Array(64).fill(7));
const betaKem = mlkemKeygen(new Uint8Array(64).fill(8));
const ledgerId = 'fixture-public-ledger';
const trust = operatorTrust(ledgerId, ed25519Seed, mldsa65Seed);
const common = { version: RECORD_VERSION, visibility: 'public', ledger_id: ledgerId };
const publicKey = seed => hex(keyPairFromSeed(seed).publicKey);
const mlPublic = seed => hex(mldsaKeygen(seed, 'ML-DSA-65').publicKey);
const identity = (issuer, seed, mlSeed = alphaMl, kemKey = alphaKem.encapsKey) => ({
  ...common, kind: 'identity', issuer, ed25519_public_hex: publicKey(seed),
  mldsa65_public_hex: mlPublic(mlSeed), mlkem768_receive_public_hex: hex(kemKey),
});
const attestation = (n, issuer = 'alpha', subject = 'beta') => ({
  ...common, kind: 'attestation', issuer, subject, predicate: 'ai-bom',
  artifact_sha256: hex(referenceSha(Buffer.from('explicit public fixture ' + n))),
});
const records = [
  signRecord(identity('alpha', alphaSeed), alphaSeed, alphaMl),
  signRecord(identity('beta', betaSeed, betaMl, betaKem.encapsKey), betaSeed, betaMl),
  ...[1, 2, 3, 4, 5].map(n => signRecord(attestation(n), alphaSeed, alphaMl)),
];
const build = (signed = records, previous = null, formal = witness) =>
  createSnapshot({ ledgerId, records: signed, witness: formal, ed25519Seed, mldsa65Seed, previous });

function referenceJson(item) {
  if (Array.isArray(item)) return '[' + item.map(referenceJson).join(',') + ']';
  if (item === null || typeof item !== 'object') return JSON.stringify(item);
  return '{' + Object.keys(item).sort().map(k => JSON.stringify(k) + ':' + referenceJson(item[k])).join(',') + '}';
}

function referenceRoot(entries) {
  let level = entries.map(entry => referenceSha(Buffer.concat([Buffer.of(0), Buffer.from(referenceJson(entry))])));
  if (!level.length) return hex(referenceSha(Buffer.alloc(0)));
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 === level.length ? level[i] : referenceSha(Buffer.concat([Buffer.of(1), level[i], level[i + 1]])));
    }
    level = next;
  }
  return hex(level[0]);
}

function pubkey(prefix, raw) {
  return createPublicKey({ key: Buffer.from(prefix + raw, 'hex'), format: 'der', type: 'spki' });
}

test('manifest-pinned SI witness, independent Merkle roots and Ed25519 signatures', () => {
  const manifest = new URL('../../formal/si-second/SOURCE_MANIFEST.json', import.meta.url);
  assert.equal(hex(referenceSha(readFileSync(manifest))), SI_SECOND_SOURCE.source_manifest_sha256);
  assert.equal(hex(referenceSha(readWitness)), bindSiSecond(witness).reference.witness_sha256);
  const receipt = new URL('witness.pb.json', witnessUrl);
  assert.equal(hex(referenceSha(readFileSync(receipt))), bindSiSecond(witness).reference.receipt_sha256);
  for (const [name, expected] of [
    ['KERNEL', SI_SECOND_SOURCE.kernel_sha256],
    ['WITNESS', SI_SECOND_SOURCE.lean_witness_sha256],
    ['LEDGER', SI_SECOND_SOURCE.nat_ledger_sha256],
  ]) {
    const source = new URL('2026-09-15_SI_SECOND_' + name + '.lean', witnessUrl);
    assert.equal(hex(referenceSha(readFileSync(source))), expected);
  }
  assert.equal(bindSiSecond(witness).nat, 9192631770);
  const period = witness.periods;
  let nat = 2 ** (period.length - 1);
  for (let i = 0; i < period.length - 1; i++) nat += Number(period[i]) * 2 ** i;
  assert.equal(nat, 9192631770);
  for (const count of [0, 1, 2, 3, 5, 6, 7]) {
    const ledger = build(records.slice(0, count));
    const receipt = verifySnapshot(ledger, trust);
    assert.equal(receipt.size, count);
    assert.equal(receipt.checkpoint_sha256, hex(referenceSha(encodeCheckpoint(ledger.checkpoint))));
    assert.equal(ledger.checkpoint.body.merkle_root_sha256, referenceRoot(ledger.entries));
    for (let index = 0; index < count; index++) {
      const proof = createInclusionProof(ledger, trust, index);
      assert.equal(verifyInclusionProof(proof, trust).seq, index);
    }
  }
  const checkpoint = build().checkpoint;
  const ed = pubkey('302a300506032b6570032100', trust.ed25519_public_hex);
  const message = Buffer.from(CHECKPOINT_VERSION + '\0' + referenceJson(checkpoint.body));
  assert(opensslVerify(null, message, ed, Buffer.from(checkpoint.signatures.ed25519, 'hex')));
  const record = records[2];
  const actor = pubkey('302a300506032b6570032100', publicKey(alphaSeed));
  assert(opensslVerify(null, Buffer.from(RECORD_VERSION + '\0' + referenceJson(record.body)),
    actor, Buffer.from(record.signatures.ed25519, 'hex')));
});

test('checkpoint ML-DSA-65 signature checks with independent OpenSSL', {
  skip: Number(process.versions.node.split('.')[0]) < 24,
}, () => {
  const checkpoint = build().checkpoint;
  const ml = pubkey('308207b2300b0609608648016503040312038207a100', trust.mldsa65_public_hex);
  const message = Buffer.from(CHECKPOINT_VERSION + '\0' + referenceJson(checkpoint.body));
  assert(opensslVerify(null, message, ml, Buffer.from(checkpoint.signatures.mldsa65, 'hex')));
  for (const record of [records[0], records[2]]) {
    const actor = pubkey('308207b2300b0609608648016503040312038207a100', records[0].body.mldsa65_public_hex);
    assert(opensslVerify(null, Buffer.from(RECORD_VERSION + '\0' + referenceJson(record.body)), actor,
      Buffer.from(record.signatures.mldsa65, 'hex')));
  }
});

test('privacy, signed identities and canonical inclusion fail closed', () => {
  assert.throws(() => signRecord({ ...identity('alpha', alphaSeed), visibility: 'private' }, alphaSeed, alphaMl), /public visibility/);
  assert.throws(() => signRecord({ ...identity('alpha', alphaSeed), payload: 'private' }, alphaSeed, alphaMl), /unexpected fields/);
  assert.throws(() => signRecord({ ...attestation(1), api_token: 'private' }, alphaSeed, alphaMl), /only a public/);
  assert.throws(() => build([{ ...records[0], private_session: 'secret' }]), /Invalid public signed record/);
  assert.throws(() => build([records[2]]), /registered earlier/);
  assert.throws(() => build([records[0], records[0]]), /Duplicate ledger identity/);
  assert.throws(() => build([records[0], records[1], signRecord(attestation(1), betaSeed, alphaMl)]), /Invalid Ed25519 signature/);
  assert.throws(() => build([records[0], records[1], records[2], records[2]]), /Duplicate public attestation/);
  assert.throws(() => build(records, null, { ...witness, periods: witness.periods.replace(/^0/, '1') }), /manifest-pinned/);

  const snapshot = build(), proof = createInclusionProof(snapshot, trust, 3);
  assert.throws(() => verifySnapshot(snapshot, { ...trust, ledger_id: 'wrong-ledger' }), /ledger ID/);
  assert.throws(() => verifySnapshot(snapshot, { ...trust, ed25519_public_hex: publicKey(betaSeed) }), /Ed25519/);
  assert.throws(() => verifySnapshot({ ...snapshot, secret: 'private' }, trust), /Invalid public ledger snapshot/);
  const tampered = structuredClone(snapshot);
  tampered.checkpoint.signatures.mldsa65 = '00'.repeat(3309);
  assert.throws(() => verifySnapshot(tampered, trust), /ML-DSA-65/);
  const wrongReference = structuredClone(snapshot);
  wrongReference.checkpoint.body.si_second.reference.receipt_sha256 = '00'.repeat(32);
  assert.throws(() => verifySnapshot(wrongReference, trust), /source linkage/);
  const badLink = structuredClone(snapshot);
  badLink.entries[1].prev_hash = '00'.repeat(32);
  assert.throws(() => verifySnapshot(badLink, trust), /previous hash/);
  assert.throws(() => verifyInclusionProof({ ...proof, path: [...proof.path, '00'.repeat(32)] }, trust), /Inclusion proof/);
  assert.throws(() => verifyInclusionProof({ ...proof, entry: { ...proof.entry, seq: 2 } }, trust), /Inclusion proof/);
  assert.throws(() => verifyInclusionProof({ ...proof, identities: [] }, trust), /missing a registered/);
  assert.throws(() => verifyInclusionProof({ ...proof, identities: [proof.identities[0], proof.identities[0]] }, trust), /Included identity/);
});

test('verified previous checkpoint pins a strictly growing prefix', () => {
  const previous = build(records.slice(0, 3));
  assert.equal(verifySnapshot(previous, trust).previous_checkpoint_verified, null);
  const next = build(records, previous);
  assert.equal(verifySnapshot(next, trust).previous_checkpoint_verified, false);
  assert.equal(verifySnapshot(next, trust, { previous }).previous_checkpoint_verified, true);
  assert.throws(() => build([records[1], records[0], ...records.slice(2)], previous), /previously signed ledger prefix/);
  assert.throws(() => build(previous.entries.map(entry => entry.record), previous), /extend/);
  assert.throws(() => verifySnapshot(next, trust, { previous: build(records.slice(0, 4)) }), /extend/);
});

test('issuer signatures independently bind both signing keys and the KEM receive key', () => {
  const [alpha, beta, attested] = records;
  const missing = (value, key) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));
  for (const key of ['ed25519_public_hex', 'mldsa65_public_hex', 'mlkem768_receive_public_hex']) {
    assert.throws(() => build([{ ...alpha, body: missing(alpha.body, key) }]), /Identity record/);
  }
  for (const key of ['ed25519', 'mldsa65']) {
    assert.throws(() => build([{ ...alpha, signatures: missing(alpha.signatures, key) }]), /signed record/);
    assert.throws(() => build([alpha, beta, { ...attested, signatures: missing(attested.signatures, key) }]), /signed record/);
  }
  assert.throws(() => signRecord(alpha.body, alphaSeed, betaMl), /keys differ/);
  assert.throws(() => build([alpha, beta, signRecord(attestation(1), alphaSeed, betaMl)]), /Invalid ML-DSA-65 signature/);
  assert.throws(() => signRecord({ ...alpha.body, mlkem768_receive_public_hex: 'ff'.repeat(1184) },
    alphaSeed, alphaMl), /valid ML-KEM-768/);
  const otherKem = mlkemKeygen(new Uint8Array(64).fill(9));
  const rebound = signRecord({ ...alpha.body, mlkem768_receive_public_hex: hex(otherKem.encapsKey) }, alphaSeed, alphaMl);
  assert.throws(() => build([{ ...rebound, signatures: { ...rebound.signatures, mldsa65: alpha.signatures.mldsa65 } }]),
    /Invalid ML-DSA-65 signature/);
  assert.throws(() => build([{ ...rebound, signatures: { ...rebound.signatures, ed25519: alpha.signatures.ed25519 } }]),
    /Invalid Ed25519 signature/);
  assert.throws(() => build([{ ...alpha, body: { ...alpha.body, mldsa65_public_hex: beta.body.mldsa65_public_hex } }]),
    /Invalid Ed25519 signature/);
  const reusedKem = signRecord({ ...beta.body, mlkem768_receive_public_hex: alpha.body.mlkem768_receive_public_hex },
    betaSeed, betaMl);
  assert.throws(() => build([alpha, reusedKem]), /Duplicate ledger identity or identity key/);
});

test('a valid dual-signed operator checkpoint cannot authenticate a missing or substituted issuer signature', () => {
  const snapshot = build(records.slice(0, 3));
  const issued = records[2];
  const variants = [
    { ...issued, signatures: { ed25519: issued.signatures.ed25519 } },
    signRecord(issued.body, alphaSeed, betaMl),
  ];
  const { privateKey } = mldsaKeygen(mldsa65Seed, 'ML-DSA-65');
  for (const record of variants) {
    const entries = [...snapshot.entries.slice(0, 2), { ...snapshot.entries[2], record }];
    const body = { ...snapshot.checkpoint.body, merkle_root_sha256: referenceRoot(entries),
      head_sha256: hex(referenceSha(Buffer.from(referenceJson(entries[2])))) };
    const message = Buffer.from(CHECKPOINT_VERSION + '\0' + referenceJson(body));
    const checkpoint = { body, signatures: {
      ed25519: hex(edSign(message, ed25519Seed)),
      mldsa65: hex(mldsaSign(privateKey, message, new Uint8Array(32).fill(91), 'ML-DSA-65')),
    } };
    assert.equal(verifyCheckpoint(checkpoint, trust).size, 3);
    assert.throws(() => verifySnapshot({ ...snapshot, entries, checkpoint }, trust), /Invalid (public signed record|ML-DSA-65 signature)/);
  }
});

test('relay selection requires the independently pinned checkpoint and named issuer before encapsulation', () => {
  const snapshot = build();
  const view = verifySnapshot(snapshot, trust);
  const options = { recipient: 'beta', checkpointSha256: view.checkpoint_sha256 };
  const proof = createInclusionProof(snapshot, trust, 1);
  const authenticated = verifyRelayIdentity(proof, trust, options);
  assert.equal(authenticated.algorithm, 'ML-KEM-768');
  assert.equal(authenticated.public_key_sha256, hex(referenceSha(betaKem.encapsKey)));
  assert.equal(authenticated.public_key_hex, hex(betaKem.encapsKey));
  const { identity: selected, ciphertext, sharedSecret } = encapsulateForRelayIdentity(proof, trust, options);
  assert.deepEqual(selected, authenticated);
  assert.equal(ciphertext.length, 1088);
  assert.deepEqual(mlkemDecapsulate(betaKem.decapsKey, ciphertext), sharedSecret);
  assert.notDeepEqual(mlkemDecapsulate(alphaKem.decapsKey, ciphertext), sharedSecret);
  const wrongKey = structuredClone(proof);
  wrongKey.entry.record.body.mlkem768_receive_public_hex = hex(alphaKem.encapsKey);
  assert.throws(() => encapsulateForRelayIdentity(wrongKey, trust, options), /Inclusion proof/);
  assert.throws(() => verifyRelayIdentity(proof, trust, { ...options, recipient: 'alpha' }), /selected recipient/);
  assert.throws(() => verifyRelayIdentity(proof, trust, { ...options, checkpointSha256: '00'.repeat(32) }), /trusted checkpoint/);
  const attestationProof = createInclusionProof(snapshot, trust, 2);
  assert.throws(() => verifyRelayIdentity(attestationProof, trust, options), /selected recipient/);
});

const pending = Buffer.from('83dfe30d2ef90c8e', 'hex');
const bitcoin = Buffer.from('0588960d73d71901', 'hex');
const calendarUri = Buffer.from('https://test.calendar.opentimestamps.org');
const response = data => ({ ok: true, status: 200, arrayBuffer: async () =>
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) });
const fakeCalendar = async (_url, request) => request.method === 'POST'
  ? response(Buffer.concat([Buffer.of(0), pending, Buffer.of(calendarUri.length + 1, calendarUri.length), calendarUri]))
  : response(Buffer.concat([Buffer.of(0), bitcoin, Buffer.of(1, 42)]));
const fakeHeader = root => {
  const header = Buffer.alloc(80);
  header.set(root, 36);
  header.writeUInt32LE(1700000000, 68);
  return header;
};

test('normal CLI builds and verifies OTS checkpoints without promoting unpinned headers', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pb-public-ledger-'));
  const file = name => join(dir, name);
  const write = (name, value) => writeFileSync(file(name), JSON.stringify(value), { flag: 'wx', mode: 0o600 });
  write('identity.json', identity('alpha', alphaSeed));
  write('trust-headers.json', trust);
  writeFileSync(file('operator-ed'), ed25519Seed, { mode: 0o600, flag: 'wx' });
  writeFileSync(file('operator-ml'), mldsa65Seed, { mode: 0o600, flag: 'wx' });
  writeFileSync(file('actor-ed'), alphaSeed, { mode: 0o600, flag: 'wx' });
  writeFileSync(file('actor-ml'), alphaMl, { mode: 0o600, flag: 'wx' });
  const cliPath = fileURLToPath(new URL('../../cli/proofbundle-cli.mjs', import.meta.url));
  const cli = (args, expected = 0) => {
    const result = spawnSync(process.execPath, [cliPath, 'ledger', ...args], { encoding: 'utf8' });
    assert.equal(result.status, expected, result.stderr);
    return result.stdout ? JSON.parse(result.stdout) : result.stderr;
  };
  const operator = ['--ledger-id', ledgerId, '--ed25519-seed', file('operator-ed'), '--mldsa65-seed', file('operator-ml')];
  cli(['trust', ...operator, '--out', file('trust.json')]);
  cli(['sign-record', file('identity.json'), '--ed25519-seed', file('actor-ed'),
    '--mldsa65-seed', file('actor-ml'), '--out', file('actor.json')]);
  const first = JSON.parse(readFileSync(file('actor.json')));
  write('records.json', [first, ...records.slice(1)]);
  const trustArg = ['--trust', file('trust.json')];
  cli(['build', file('records.json'), ...operator, '--out', file('ledger.json')]);
  const view = cli(['verify', file('ledger.json'), ...trustArg]);
  assert.equal(view.size, 7);
  cli(['include', file('ledger.json'), '--seq', '5', ...trustArg, '--out', file('inclusion.json')]);
  assert.equal(cli(['verify-inclusion', file('inclusion.json'), ...trustArg]).seq, 5);
  cli(['include', file('ledger.json'), '--seq', '1', ...trustArg, '--out', file('receiver.json')]);
  assert.equal(cli(['relay-key', file('receiver.json'), ...trustArg, '--recipient', 'beta',
    '--checkpoint-sha256', view.checkpoint_sha256]).public_key_hex, hex(betaKem.encapsKey));
  cli(['checkpoint-export', file('ledger.json'), ...trustArg, '--out', file('checkpoint.json')]);
  const checkpoint = JSON.parse(readFileSync(file('checkpoint.json')));
  assert.deepEqual(readFileSync(file('checkpoint.json')), Buffer.from(encodeCheckpoint(checkpoint)));

  assert.equal(await otsMain(['stamp', file('checkpoint.json'), '--calendar', calendarUri.toString()],
    { log() {}, fetchImpl: fakeCalendar }), 0);
  const ots = file('checkpoint.json.ots');
  const original = readFileSync(ots);
  cli(['checkpoint-import', file('checkpoint.json'), ots, ...trustArg, '--out', file('pending.json')]);
  const pendingProof = JSON.parse(readFileSync(file('pending.json')));
  assert.equal((await verifyCheckpointProof(pendingProof, trust)).status, 'calendar-pending');
  assert.equal(cli(['checkpoint-verify', file('pending.json'), ...trustArg], 1).status, 'calendar-pending');
  assert.equal(await otsMain(['upgrade', ots], { log() {}, fetchImpl: fakeCalendar }), 0);
  assert.deepEqual(readFileSync(ots + '.bak'), original);
  const upgraded = readFileSync(ots);
  const root = attestations(parseOts(upgraded).timestamp).find(a => a.kind === 'bitcoin').msg;
  const header = fakeHeader(root), trustPin = hex(referenceSha(referenceSha(header)).reverse());
  const snapshotPackage = importCheckpointProof(checkpoint, upgraded, trust);
  assert.equal((await verifyCheckpointProof(snapshotPackage, trust)).status, 'block-claimed');
  const trusted = { ...trust, bitcoin_block_hashes: { 42: trustPin } };
  assert.equal((await verifyCheckpointProof(snapshotPackage, trust, { headers: new Map([[42, header]]) })).status,
    'header-matched-unpinned');
  assert.equal((await verifyCheckpointProof(snapshotPackage, trusted, { headers: new Map([[42, header]]) })).status,
    'externally-verified');
  const bad = { ...trust, bitcoin_block_hashes: { 42: '00'.repeat(32) } };
  assert.equal((await verifyCheckpointProof(snapshotPackage, bad, { headers: new Map([[42, header]]) })).status, 'invalid');
  write('trusted.json', trusted);

  cli(['checkpoint-import', file('checkpoint.json'), ots, ...trustArg, '--out', file('proof.json')]);
  const opts = ['--header', '42:' + hex(header)];
  assert.equal(cli(['checkpoint-verify', file('proof.json'), ...trustArg, ...opts], 1).status, 'header-matched-unpinned');
  assert.equal(cli(['checkpoint-verify', file('proof.json'), '--trust', file('trusted.json'), ...opts]).status, 'externally-verified');
  assert.equal(cli(['checkpoint-verify', file('proof.json'), '--trust', file('trusted.json'),
    '--header', '42:' + hex(fakeHeader(new Uint8Array(32)))], 2).status, 'invalid');
  cli(['checkpoint-proof-export', file('proof.json'), ...trustArg, '--out', file('roundtrip.ots')]);
  assert.deepEqual(readFileSync(file('roundtrip.ots')), upgraded);

  const wrongTarget = parseOts(upgraded);
  wrongTarget.digest = Uint8Array.from(wrongTarget.digest);
  wrongTarget.digest[0] ^= 1;
  const substituted = serializeOts(wrongTarget);
  assert.throws(() => importCheckpointProof(checkpoint, substituted, trust), /exact signed checkpoint bytes/);
  writeFileSync(file('noncanonical-checkpoint.json'), JSON.stringify(checkpoint, null, 2) + '\n', { flag: 'wx' });
  assert.match(cli(['checkpoint-import', file('noncanonical-checkpoint.json'), ots, ...trustArg,
    '--out', file('wrong-proof.json')], 2), /canonical checkpoint/);
  assert(!existsSync(file('wrong-proof.json')));
});

test('OTS operation bounds reject disproportionate intermediate messages', () => {
  assert.throws(() => applyOp('hexlify', null, new Uint8Array(2049)), /output too long/);
  assert.throws(() => applyOp('append', new Uint8Array(4096), new Uint8Array(1)), /operation length/);
  assert.throws(() => applyOp('sha256', null, new Uint8Array(4097)), /input too long/);
});
