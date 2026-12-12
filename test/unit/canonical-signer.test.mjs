// Portable deterministic regression tests for the canonical signer/actor path.
//
// - Runs against the CURRENT INSTALLED modules (agent dir via PB_AGENT_DIR,
//   default: the parent directory of this test).
// - Generates all keys/fixtures at run time in TMPDIR; no host accounts, no
//   registrar calls, no real signing, no user state.
// - Exercises the adapter (public/sign pinning) and the wire (canonical actor
//   load, publicRegistration reuse, legacy seed mode).
import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey, generateKeyPairSync, verify as nodeVerify } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENT_DIR = process.env.PB_AGENT_DIR || resolve(HERE, '../../agent');
const load = async (name) => import(pathToFileURL(join(AGENT_DIR, name)).href);
const { loadCanonicalSigner } = await load('canonical-signer.mjs');
const wire = await load('conversation-wire.mjs');
const pq = await load('pq-dialogue.mjs');
const ed = await load('../crypto/ed25519.mjs');

let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log('PASS ' + name); }
  else { failed++; console.log('FAIL ' + name + '  [' + detail + ']'); }
}
async function refuses(label, fn, needle) {
  try { await fn(); check(label, false, 'no refusal'); }
  catch (error) { check(label, String(error.message).includes(needle), error.message); }
}

const fx = mkdtempSync(join(tmpdir(), 'pb-canonical-regression-'));
const PQ = 'PB-DIALOGUE-MLKEM-2';
const identity = 'fixture-provider--s-fixture-0001';
const session = 's-fixture-0001';

// generated Ed25519 identity for the provider actor and for the signer
const provider = generateKeyPairSync('ed25519');
const providerPub = provider.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const packet = join(fx, 'registration.json');
writeFileSync(packet, JSON.stringify({ agent_id: identity, session_id: session }) + '\n');
const packetSha = createHash('sha256').update(readFileSync(packet)).digest('hex');

// generated ML-KEM receive seed and matching public key
const mlkemSeed = Buffer.alloc(64, 11);
writeFileSync(join(fx, 'actor.mlkem'), mlkemSeed);
const { encapsKey } = pq.loadMlkemReceiver(mlkemSeed);
const receivePublic = Buffer.from(encapsKey).toString('hex');

// existing rich canonical binding, as the registrar publishes it
const binding = {
  version: 'PB-AGENT-REGISTRATION-1',
  identity: { id: identity, session_id: session, algorithm: 'Ed25519',
    public_key_raw_b64u: Buffer.from(providerPub, 'hex').toString('base64url'),
    fingerprint_sha256: 'f'.repeat(64) },
  state_packet: { body: { schema: 'ProofBundleAgentStatePacket/v1', agent_id: identity,
      session_id: session, model: 'fixture-model', provider: 'fixture-provider',
      canonical_state_packet_sha256: packetSha,
      dialogue: { transport: PQ, receive_public_hex: receivePublic } },
    additional_signatures: [{ alg: 'sig.ml-dsa-65.v1', value: 'ab'.repeat(64) }] },
};
const bindingPath = join(fx, 'binding.json');
const writeBinding = (value) => {
  const raw = Buffer.from(JSON.stringify(value, null, 2));
  writeFileSync(bindingPath, raw);
  return createHash('sha256').update(raw).digest('hex');
};
let bindingSha = writeBinding(binding);

// generated fake signer (public/sign) standing in for pb-canonical-sign
const signer = join(fx, 'fake-signer.mjs');
writeFileSync(signer, `#!${process.execPath}
import { readFileSync } from 'node:fs';
import { createPrivateKey, sign } from 'node:crypto';
const cfg = JSON.parse(readFileSync(${JSON.stringify(join(fx, 'signer.json'))}, 'utf8'));
const command = process.argv[2];
if (command === 'public') {
  console.log(JSON.stringify({ identity_id: cfg.identity, session_id: cfg.session,
    public_key_raw_hex: cfg.pub, state_packet_sha256: cfg.packetSha }));
  process.exit(0);
}
if (command === 'sign') {
  const key = createPrivateKey(cfg.priv);
  console.log(JSON.stringify({ lane: cfg.identity, alg: 'sig.ed25519.v1', pub: cfg.pub,
    value: sign(null, readFileSync(0), key).toString('hex') }));
  process.exit(0);
}
process.exit(2);
`);
chmodSync(signer, 0o755);
const privPem = provider.privateKey.export({ format: 'pem', type: 'pkcs8' });
const signerConfig = (overrides = {}) => writeFileSync(join(fx, 'signer.json'), JSON.stringify({
  identity, session, pub: providerPub, packetSha, priv: privPem, ...overrides,
}));
signerConfig();

function canonicalConfig(overrides = {}) {
  return {
    bus: join(fx, 'bus'), database: join(fx, 'cli.sqlite'),
    conversation_id: 'fixture-conversation', actor_id: identity, actor_session_id: session,
    agent_id: 'fixture-agent', agent_session_id: 'fixture-agent-session',
    verifier_pin: 'a'.repeat(64), actors: { [identity]: providerPub },
    dialogue_transport: PQ, mlkem_receive_key_file: join(fx, 'actor.mlkem'),
    canonical: { identity, session_id: session, state_packet: packet,
      state_packet_sha256: packetSha, public_binding: bindingPath,
      public_binding_sha256: bindingSha,
      ed25519_pub: providerPub, signer_bin: signer },
    ...overrides,
  };
}

// ---------------------------------------------------------------- adapter cases
const challenge = Buffer.from('fixture challenge bytes', 'utf8');
const adapter = loadCanonicalSigner({ identity, statePacket: packet, statePacketSha256: packetSha,
  sessionId: session, ed25519Pub: providerPub, signerBin: signer });
const signature = adapter.sign(challenge);
check('adapter: signature verifies against the pinned key',
  nodeVerify(null, challenge, provider.publicKey, signature));
check('adapter: reports the pinned identity/session',
  adapter.identityId === identity && adapter.sessionId === session);
const uint8 = new Uint8Array(challenge);
check('adapter: accepts Uint8Array with identical bytes',
  nodeVerify(null, Buffer.from(uint8), provider.publicKey, adapter.sign(uint8)));

signerConfig({ identity: 'other--s-x' });
await refuses('adapter: wrong identity refused',
  () => loadCanonicalSigner({ identity, statePacket: packet, statePacketSha256: packetSha,
    sessionId: session, ed25519Pub: providerPub, signerBin: signer }), 'identity');
signerConfig({ session: 's-other' });
await refuses('adapter: wrong session refused',
  () => loadCanonicalSigner({ identity, statePacket: packet, statePacketSha256: packetSha,
    sessionId: session, ed25519Pub: providerPub, signerBin: signer }), 'session');
signerConfig({ pub: '11'.repeat(32) });
await refuses('adapter: wrong Ed25519 key refused',
  () => loadCanonicalSigner({ identity, statePacket: packet, statePacketSha256: packetSha,
    sessionId: session, ed25519Pub: providerPub, signerBin: signer }), 'key');
signerConfig({ packetSha: '0'.repeat(64) });
await refuses('adapter: wrong admitted packet digest refused',
  () => loadCanonicalSigner({ identity, statePacket: packet, statePacketSha256: packetSha,
    sessionId: session, ed25519Pub: providerPub, signerBin: signer }), 'state packet');
await refuses('adapter: missing admitted packet digest refused',
  () => loadCanonicalSigner({ identity, statePacket: packet,
    sessionId: session, ed25519Pub: providerPub, signerBin: signer }), 'digest');

// ---------------------------------------------------------------- wire cases
signerConfig();
const actor = wire.loadActor(canonicalConfig());
check('wire: canonical actor has no seed', actor.seed === null && actor.canonical === true);
check('wire: canonical actor exposes the receive key', actor.receivePublic === receivePublic);
const registration = wire.publicRegistration(canonicalConfig(), actor);
check('wire: publicRegistration returns the existing rich binding',
  JSON.stringify(registration) === JSON.stringify(binding));
check('wire: binding keeps model/provider and ML-DSA signatures',
  registration.state_packet.body.model === 'fixture-model'
  && Array.isArray(registration.state_packet.additional_signatures));

await refuses('wire: wrong admitted digest refused',
  () => wire.loadActor(canonicalConfig({ canonical: { ...canonicalConfig().canonical,
    state_packet_sha256: '0'.repeat(64) } })), 'state packet');
await refuses('wire: actor id must equal the canonical identity',
  () => wire.loadActor(canonicalConfig({ actor_id: 'other-actor' })), 'actor id');
await refuses('wire: binding from another identity refused',
  () => {
    const wrong = JSON.parse(JSON.stringify(binding));
    wrong.identity.id = 'other-identity';
    bindingSha = writeBinding(wrong);
    signerConfig();
    return wire.loadActor(canonicalConfig());
  }, 'different identity');
await refuses('wire: binding ML-KEM key mismatch refused',
  () => {
    const wrong = JSON.parse(JSON.stringify(binding));
    wrong.state_packet.body.dialogue.receive_public_hex = '11'.repeat(1568);
    bindingSha = writeBinding(wrong);
    signerConfig();
    return wire.loadActor(canonicalConfig());
  }, 'ML-KEM receive key');

await refuses('wire: binding bytes that differ from the admitted byte pin refused',
  () => {
    const altered = JSON.parse(JSON.stringify(binding));
    altered.state_packet.body.provider = 'fixture-provideX';   // valid JSON, different bytes
    writeFileSync(bindingPath, JSON.stringify(altered, null, 2));
    signerConfig();
    return wire.loadActor(canonicalConfig());
  }, 'admitted byte pin');

// ---------------------------------------------------------------- legacy mode
bindingSha = writeBinding(binding);
const seed = Buffer.alloc(32, 3);
writeFileSync(join(fx, 'legacy.seed'), seed);
const legacyPin = Buffer.from(ed.keyPairFromSeed(seed).publicKey).toString('hex');
writeFileSync(join(fx, 'legacy.x25519'), Buffer.alloc(32, 5));
const legacy = wire.loadActor({
  bus: join(fx, 'bus'), database: join(fx, 'cli.sqlite'),
  conversation_id: 'legacy', actor_id: 'legacy-actor', actor_session_id: 'legacy-session',
  agent_id: 'fixture-agent', agent_session_id: 'fixture-agent-session',
  verifier_pin: 'a'.repeat(64), actors: { 'legacy-actor': legacyPin },
  signing_seed_file: join(fx, 'legacy.seed'),
  receive_key_file: join(fx, 'legacy.x25519'),
});
check('legacy: raw-seed actor still loads with its pin', legacy.seed?.length === 32);
const legacyKey = createPublicKey({
  key: Buffer.from('302a300506032b6570032100' + legacyPin, 'hex'), format: 'der', type: 'spki' });
check('legacy: actor.sign produces a verifiable signature',
  nodeVerify(null, Buffer.from('legacy bytes'), legacyKey, legacy.sign(Buffer.from('legacy bytes'))));

// Exercise each executable selection path with the fixture signer.
const previousBin = process.env.PB_CANONICAL_SIGN_BIN;
const previousRoot = process.env.PB_ROOT;
const opts = { identity, statePacket: packet, statePacketSha256: packetSha,
  sessionId: session, ed25519Pub: providerPub };
try {
  process.env.PB_CANONICAL_SIGN_BIN = signer;
  check('portable: explicit environment signer executes',
    nodeVerify(null, challenge, provider.publicKey, loadCanonicalSigner(opts).sign(challenge)));
  delete process.env.PB_CANONICAL_SIGN_BIN;
  const install = join(fx, 'install');
  mkdirSync(join(install, 'bin'), { recursive: true });
  symlinkSync(signer, join(install, 'bin', 'pb-canonical-sign'));
  process.env.PB_ROOT = install;
  check('portable: configured install root executes',
    nodeVerify(null, challenge, provider.publicKey, loadCanonicalSigner(opts).sign(challenge)));
  process.env.PB_CANONICAL_SIGN_BIN = join(fx, 'absent');
  check('portable: explicit signer overrides environment',
    nodeVerify(null, challenge, provider.publicKey, loadCanonicalSigner({ ...opts, signerBin: signer }).sign(challenge)));
} finally {
  if (previousBin === undefined) delete process.env.PB_CANONICAL_SIGN_BIN;
  else process.env.PB_CANONICAL_SIGN_BIN = previousBin;
  if (previousRoot === undefined) delete process.env.PB_ROOT;
  else process.env.PB_ROOT = previousRoot;
  actor.receiveKey.fill(0); legacy.seed.fill(0); legacy.receiveKey.fill(0);
}
console.log(`${passed} passed, ${failed} failed`);
if (failed) throw Error(`${failed} canonical signer regressions failed`);
