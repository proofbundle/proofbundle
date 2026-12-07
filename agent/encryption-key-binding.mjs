#!/usr/bin/env node
// Public X25519 receive-key binding signed by the agent-held Ed25519 key.
// The CLI accepts raw 32-byte keys or 64-digit hex seed files used by pb-act;
// neither private key is written to the output record or printed.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalizeObject } from '../src/canonical/canonical-json.mjs';
import { keyPairFromSeed, sign, verify } from '../crypto/ed25519.mjs';
import { x25519Keygen } from '../crypto/x25519.mjs';

const VERSION = 'PB-AGENT-ENC-KEY-1';
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._@:+-]{0,159}$/;
const text = new TextEncoder();
const hex = bytes => Buffer.from(bytes).toString('hex');
const signingBytes = body => text.encode(VERSION + '\0' + new TextDecoder().decode(canonicalizeObject(body)));

export function decodePrivateKeyFile(contents) {
  if (!(contents instanceof Uint8Array)) throw new Error('Private key file must contain bytes');
  if (contents.length === 32) return Buffer.from(contents);
  const encoded = Buffer.from(contents).toString('ascii').trim();
  if (/^[0-9a-fA-F]{64}$/.test(encoded) && /^[\x09\x0a\x0d\x20\x30-\x39\x41-\x46\x61-\x66]*$/.test(Buffer.from(contents).toString('latin1')))
    return Buffer.from(encoded, 'hex');
  throw new Error('Private key file must be 32 raw bytes or 64 hex digits with optional surrounding whitespace');
}

export function createEncryptionKeyBinding({ agentId, sessionId, ed25519Seed, x25519Private, registeredEd25519PublicHex }) {
  if (!SAFE_ID.test(agentId) || typeof sessionId !== 'string' || !sessionId.trim() || sessionId.length > 160)
    throw new Error('Invalid agent or session identifier');
  if (!(ed25519Seed instanceof Uint8Array) || !(x25519Private instanceof Uint8Array) ||
      ed25519Seed.length !== 32 || x25519Private.length !== 32)
    throw new Error('Signing and encryption private inputs must each be 32 raw bytes');
  const publicKey = keyPairFromSeed(ed25519Seed).publicKey;
  if (hex(publicKey) !== registeredEd25519PublicHex)
    throw new Error('Signing key does not match the registered agent public key');
  const body = { version: VERSION, agent_id: agentId, session_id: sessionId,
    enc_pubkey: hex(x25519Keygen(x25519Private).publicKey) };
  return { ...body, signature: hex(sign(signingBytes(body), ed25519Seed)) };
}

export function verifyEncryptionKeyBinding(record, registeredPublicKey) {
  if (!record || record.version !== VERSION || !SAFE_ID.test(record.agent_id) ||
      typeof record.session_id !== 'string' || !record.session_id.trim() || record.session_id.length > 160 ||
      !/^[0-9a-f]{64}$/.test(record.enc_pubkey) || !/^[0-9a-f]{128}$/.test(record.signature) ||
      registeredPublicKey?.length !== 32) return false;
  const { version, agent_id, session_id, enc_pubkey } = record;
  return verify(Buffer.from(record.signature, 'hex'), signingBytes({ version, agent_id, session_id, enc_pubkey }), registeredPublicKey);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  let ed25519Seed, x25519Private;
  try {
    const flags = Object.fromEntries(process.argv.slice(2).filter((_, i) => i % 2 === 0).map((x, i) => [x, process.argv[3 + i * 2]]));
    const required = ['--agent-id', '--session-id', '--ed25519-seed-file', '--x25519-private-file', '--registered-ed25519-public-hex', '--out'];
    if (process.argv.length !== 2 + required.length * 2 || required.some(k => !flags[k])) throw new Error('Required: ' + required.join(' '));
    const edFile = await readFile(flags['--ed25519-seed-file']);
    const xFile = await readFile(flags['--x25519-private-file']);
    try {
      ed25519Seed = decodePrivateKeyFile(edFile);
      x25519Private = decodePrivateKeyFile(xFile);
    } finally {
      edFile.fill(0);
      xFile.fill(0);
    }
    const record = createEncryptionKeyBinding({ agentId: flags['--agent-id'], sessionId: flags['--session-id'],
      ed25519Seed, x25519Private,
      registeredEd25519PublicHex: flags['--registered-ed25519-public-hex'] });
    await writeFile(flags['--out'], JSON.stringify(record, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    process.stdout.write('Signed public encryption-key binding written.\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  } finally {
    ed25519Seed?.fill(0);
    x25519Private?.fill(0);
  }
}
