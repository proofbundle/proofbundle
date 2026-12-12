import { closeSync, fstatSync, openSync, readSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parseJSON } from '../src/canonical/canonical-json.mjs';
import { decodePrivateKeyFile } from '../agent/encryption-key-binding.mjs';
import { hexToBytes } from '../src/encoding/hex.mjs';
import { createSnapshot, verifySnapshot, signRecord, operatorTrust, createInclusionProof,
  verifyInclusionProof, verifyRelayIdentity, encodeCheckpoint } from '../src/ledger/public-ledger.mjs';
import { importCheckpointProof, verifyCheckpointProof, MAX_OTS_BYTES } from '../src/ledger/checkpoint-ots.mjs';

const maximum = 32 * 1024 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true });
const witnessPath = fileURLToPath(new URL('../formal/si-second/source-record/witness.json', import.meta.url));

const help = `ProofBundle public identity and attestation ledger

  ledger trust --ledger-id ID --ed25519-seed FILE --mldsa65-seed FILE --out TRUST
  ledger sign-record BODY --ed25519-seed FILE --mldsa65-seed FILE --out RECORD
  ledger build RECORDS --ledger-id ID --ed25519-seed FILE --mldsa65-seed FILE --out LEDGER [--previous LEDGER]
  ledger verify LEDGER --trust TRUST [--previous LEDGER]
  ledger include LEDGER --seq N --trust TRUST --out PROOF
  ledger verify-inclusion PROOF --trust TRUST
  ledger relay-key IDENTITY_PROOF --trust TRUST --recipient ID --checkpoint-sha256 HASH
  ledger checkpoint-export LEDGER --trust TRUST --out CHECKPOINT
  ledger checkpoint-import CHECKPOINT OTS --trust TRUST --out PACKAGE
  ledger checkpoint-verify PACKAGE --trust TRUST [--header HEIGHT:HEX80]...
  ledger checkpoint-proof-export PACKAGE --trust TRUST --out OTS

Use "proofbundle ots stamp CHECKPOINT" and "proofbundle ots upgrade CHECKPOINT.ots" on exported bytes.
Reading an Ed25519-only historical ledger or proof requires explicit --historical mode.
Checkpoint verification exits 0 for a trusted Bitcoin anchor, 1 for unresolved evidence, and 2 for invalid evidence.`;

function readBytes(path, limit = maximum) {
  const fd = openSync(path, 'r');
  try {
    const st = fstatSync(fd);
    if (!st.isFile() || st.size === 0 || st.size > limit) throw new Error('Invalid input file or size');
    const bytes = Buffer.alloc(st.size + 1);
    let size = 0;
    while (size < bytes.length) {
      const added = readSync(fd, bytes, size, bytes.length - size);
      if (!added) break;
      size += added;
    }
    if (size !== st.size) throw new Error('Input file changed during read');
    return bytes.subarray(0, size);
  } finally {
    closeSync(fd);
  }
}

const parse = bytes => parseJSON(utf8.decode(bytes));
const read = path => parse(readBytes(path));
const outJson = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o644 });
const outBytes = (path, bytes) => writeFileSync(path, bytes, { flag: 'wx', mode: 0o644 });

function withSeed(path, run) {
  const raw = readBytes(path, 1024);
  let seed;
  try {
    seed = decodePrivateKeyFile(raw);
    return run(seed);
  } finally {
    raw.fill(0);
    seed?.fill(0);
  }
}

const specs = {
  trust: [0, ['ledger-id', 'ed25519-seed', 'mldsa65-seed', 'out']],
  'sign-record': [1, ['ed25519-seed', 'mldsa65-seed', 'out']],
  build: [1, ['ledger-id', 'ed25519-seed', 'mldsa65-seed', 'out'], ['previous']],
  verify: [1, ['trust'], ['previous', 'historical']],
  include: [1, ['seq', 'trust', 'out'], ['historical']],
  'verify-inclusion': [1, ['trust'], ['historical']],
  'relay-key': [1, ['trust', 'recipient', 'checkpoint-sha256']],
  'checkpoint-export': [1, ['trust', 'out'], ['historical']],
  'checkpoint-import': [2, ['trust', 'out'], ['historical']],
  'checkpoint-verify': [1, ['trust'], ['header', 'historical']],
  'checkpoint-proof-export': [1, ['trust', 'out'], ['historical']],
};

function headers(values) {
  const result = new Map();
  for (const value of values) {
    const match = /^(0|[1-9][0-9]*):([a-f0-9]{160})$/.exec(value);
    const height = match ? Number(match[1]) : NaN;
    if (!Number.isSafeInteger(height) || result.has(height)) throw new Error('Invalid or duplicate Bitcoin header height');
    result.set(height, hexToBytes(match[2]));
  }
  return result;
}

export async function main(args) {
  const [command, ...rest] = args;
  if (!command || command === 'help' || command === '--help') {
    console.log(help);
    return 0;
  }
  if (!Object.hasOwn(specs, command)) throw new Error('Unknown ledger command. Run "proofbundle ledger help".');
  const [count, required, optional = []] = specs[command];
  const paths = Object.fromEntries([...required, ...optional].map(name => [name, {
    type: name === 'historical' ? 'boolean' : 'string', ...(name === 'header' ? { multiple: true } : {}),
  }]));
  const { values, positionals } = parseArgs({ args: rest, options: paths, allowPositionals: true });
  if (positionals.length !== count || required.some(name => !values[name])) throw new Error('Invalid arguments. Run "proofbundle ledger help".');
  const [file, second] = positionals;
  const previous = values.previous ? read(values.previous) : null;
  const trust = values.trust ? read(values.trust) : null;
  const historical = values.historical === true;
  const write = value => outJson(values.out, value);
  const print = value => console.log(JSON.stringify(value, null, 2));

  switch (command) {
    case 'trust':
      withSeed(values['ed25519-seed'], ed => withSeed(values['mldsa65-seed'], ml =>
        write(operatorTrust(values['ledger-id'], ed, ml))));
      break;
    case 'sign-record':
      withSeed(values['ed25519-seed'], ed => withSeed(values['mldsa65-seed'], ml =>
        write(signRecord(read(file), ed, ml))));
      break;
    case 'build':
      withSeed(values['ed25519-seed'], ed25519Seed => withSeed(values['mldsa65-seed'], mldsa65Seed =>
        write(createSnapshot({ ledgerId: values['ledger-id'], records: read(file), witness: read(witnessPath),
          ed25519Seed, mldsa65Seed, previous }))));
      break;
    case 'verify':
      print(verifySnapshot(read(file), trust, { previous, historical }));
      break;
    case 'include':
      if (!/^(0|[1-9][0-9]*)$/.test(values.seq)) throw new Error('Inclusion sequence must be a nonnegative integer');
      write(createInclusionProof(read(file), trust, Number(values.seq), { historical }));
      break;
    case 'verify-inclusion':
      print(verifyInclusionProof(read(file), trust, { historical }));
      break;
    case 'relay-key':
      print(verifyRelayIdentity(read(file), trust, {
        recipient: values.recipient, checkpointSha256: values['checkpoint-sha256'],
      }));
      break;
    case 'checkpoint-export': {
      const snapshot = read(file);
      verifySnapshot(snapshot, trust, { historical });
      outBytes(values.out, encodeCheckpoint(snapshot.checkpoint));
      break;
    }
    case 'checkpoint-import': {
      const source = readBytes(file), checkpoint = parse(source);
      if (!source.equals(encodeCheckpoint(checkpoint))) throw new Error('Export the canonical checkpoint before importing its OTS proof');
      write(importCheckpointProof(checkpoint, readBytes(second, MAX_OTS_BYTES), trust, { historical }));
      break;
    }
    case 'checkpoint-verify': {
      const result = await verifyCheckpointProof(read(file), trust, { headers: headers(values.header || []), historical });
      print(result);
      return result.status === 'externally-verified' ? 0 :
        result.status === 'invalid' || result.status === 'unsupported-proof-operations' ? 2 : 1;
    }
    case 'checkpoint-proof-export': {
      const proof = read(file);
      await verifyCheckpointProof(proof, trust, { historical });
      outBytes(values.out, hexToBytes(proof.ots_hex));
      break;
    }
  }
  return 0;
}
