// Exercises the shipped Chrome verifier with a test filesystem handle over a real isolated directory.
// The fixture adapter runs as a separate process. The provider network and the user's profiles are unused.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomUUID } from '../../crypto/random.mjs';
import { createEncryptionKeyBinding } from '../../agent/encryption-key-binding.mjs';
import { hash, hex, publicRegistration } from '../../agent/conversation-wire.mjs';
import { keyPairFromSeed } from '../../crypto/ed25519.mjs';

const { chromium } = await import(process.env.PB_PLAYWRIGHT_MODULE || 'playwright-core');
const scratch = process.env.PB_QA_ROOT;
assert(scratch, 'Set PB_QA_ROOT to an isolated scratch directory');
await fs.mkdir(scratch, { recursive: true, mode: 0o700 });
const root = await fs.mkdtemp(join(scratch, 'conversation-'));
const bus = join(root, 'bus');
await fs.mkdir(bus, { mode: 0o700 });

const mode = process.env.PB_FIXTURE_MODE || 'verifier-restored';
assert(['verifier-restored', 'provider-native'].includes(mode));
const pagePath = process.env.PB_CONVERSATION_PAGE || fileURLToPath(new URL('../../proofbundle.html', import.meta.url));
const cliPath = fileURLToPath(new URL('../../cli/proofbundle-cli.mjs', import.meta.url));
const provider = 'continuation-fixture-provider';
const cli = 'continuation-fixture-cli';
const browser = 'continuation-fixture-browser';
const session = 'isolated-registered-session';
const room = 'bridge-' + randomUUID();
const pin = {};
const keys = {};
const configs = {};
const calls = join(root, 'adapter-calls.jsonl');
const adapter = join(root, 'adapter.mjs');
const previousReference = 'fixture-provider-thread';
const userCli = ' CLI ' + room + '\r\nNFC é · NFD e\u0301\n\t';
const userBrowser = ' Browser ' + room + '\n漢字 · 🧪 ';
const third = '\uFEFFRecovered ' + room + '\n';
await fs.writeFile(adapter, `
import { appendFileSync, readFileSync } from 'node:fs';
const input = JSON.parse(readFileSync(0, 'utf8'));
appendFileSync(process.argv[2], JSON.stringify(input) + '\\n', { mode: 0o600 });
const restored = input.context.findLast(turn => turn.role === 'assistant');
process.stdout.write(JSON.stringify({ text: (restored ? restored.text + '\\n' : '') + input.request.text,
  mode: input.mode, provider: 'fixture-adapter', conversation_ref: input.conversation_ref }));
`, { flag: 'wx', mode: 0o600 });

for (const id of [provider, cli, browser]) {
  keys[id] = { seed: randomBytes(32), receiveKey: randomBytes(32) };
  pin[id] = hex(keyPairFromSeed(keys[id].seed).publicKey);
  await fs.writeFile(join(root, id + '.seed'), keys[id].seed, { flag: 'wx', mode: 0o600 });
  await fs.writeFile(join(root, id + '.receive'), keys[id].receiveKey, { flag: 'wx', mode: 0o600 });
}

function invoke(cmd, config, input = '', ...flags) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, 'conversation', cmd, '--config', config, ...flags],
      { stdio: ['pipe', 'pipe', 'pipe'] });
    const stdout = [];
    const stderr = [];
    child.stdout.on('data', part => stdout.push(part));
    child.stderr.on('data', part => stderr.push(part));
    child.stdin.on('error', reject);
    child.on('error', reject);
    child.on('close', code => {
      if (code) reject(Error(Buffer.concat([...stderr, ...stdout]).toString()));
      else resolve(JSON.parse(Buffer.concat(stdout).toString()));
    });
    child.stdin.end(input);
  });
}

const password = hex(randomBytes(32));
let chrome;
let page;
async function openBrowser() {
  const address = 'https://proofbundle-continuation.invalid/fixture.html';
  chrome = await chromium.launchPersistentContext(join(root, 'profile'), {
    headless: true, executablePath: process.env.PB_CHROME || '/usr/bin/google-chrome',
    env: { ...process.env, TMPDIR: scratch },
    args: ['--disable-background-networking', '--disable-sync', '--disable-component-update',
      '--no-first-run', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  await chrome.route('**/*', route => route.request().url() === address ?
    route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', path: pagePath }) : route.abort());
  await chrome.setOffline(true);
  await chrome.exposeBinding('fixtureFS', async (_source, operation, parts, data) => {
    for (const part of parts) assert(part === basename(part) && part !== '.' && part !== '..');
    const path = join(bus, ...parts);
    try {
      if (operation === 'directory') {
        if (data) await fs.mkdir(path, { recursive: true, mode: 0o700 });
        assert((await fs.stat(path)).isDirectory());
      } else if (operation === 'read') {
        return { data: await fs.readFile(path, 'utf8') };
      } else if (operation === 'exists') {
        await fs.access(path, constants.F_OK);
      } else if (operation === 'write') {
        await fs.writeFile(path, data, { flag: 'wx', mode: 0o600 });
      } else if (operation === 'list') {
        return { data: (await fs.readdir(path, { withFileTypes: true })).map(item => ({
          name: item.name, kind: item.isDirectory() ? 'directory' : 'file',
        })) };
      } else {
        assert.fail('Unexpected fixture filesystem operation');
      }
      return {};
    } catch (error) {
      if (error.code === 'ENOENT') return { missing: true };
      throw error;
    }
  });
  page = chrome.pages()[0] || await chrome.newPage();
  await page.goto(address, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.pb_verifier && window.pb_local_identity);
  await page.evaluate(pass => {
    window.pb_prompt_passphrase = async () => pass;
    const request = async (operation, parts, data) => {
      const result = await window.fixtureFS(operation, parts, data);
      if (result.missing) throw new DOMException('Fixture path absent', 'NotFoundError');
      return result.data;
    };
    const file = parts => ({
      kind: 'file',
      getFile: async () => ({ text: () => request('read', parts) }),
      createWritable: async () => {
        let content;
        return { write: async data => { content = data; }, close: () => request('write', parts, content) };
      },
    });
    const directory = parts => ({
      kind: 'directory',
      getDirectoryHandle: async (name, options) => {
        const child = [...parts, name];
        await request('directory', child, !!options?.create);
        return directory(child);
      },
      getFileHandle: async (name, options) => {
        const child = [...parts, name];
        if (!options?.create) await request('exists', child);
        return file(child);
      },
      async *entries() {
        for (const child of await request('list', parts)) {
          yield [child.name, child.kind === 'directory' ?
            directory([...parts, child.name]) : file([...parts, child.name])];
        }
      },
    });
    window.fixtureBus = directory([]);
  }, password);
  await page.mouse.click(3, 3);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
}

async function processBus() {
  const result = await page.evaluate(() => pb_verifier.process(window.fixtureBus));
  assert(result.results.every(row => row.outcome === 'VERIFIED'), JSON.stringify(result.results));
  return result;
}

try {
  await openBrowser();
  await page.evaluate(async () => {
    await pb_local_identity.identity();
    await pb_local_identity.keep();
    await pb_verifier.publish(window.fixtureBus);
  });
  const verifier = JSON.parse(await fs.readFile(join(bus, 'verifier.json')));
  const { signatures, ...identity } = verifier;
  for (const id of [provider, cli, browser]) {
    const config = {
      conversation_id: room, actor_id: id, actor_session_id: session, agent_id: provider, agent_session_id: session,
      actors: pin, verifier_pin: hash(identity), bus, database: id + '.sqlite',
      signing_seed_file: id + '.seed', receive_key_file: id + '.receive',
    };
    if (id === provider) config.provider = { name: 'fixture-adapter', mode, argv: [process.execPath, adapter, calls],
      ...(mode === 'provider-native' ? { conversation_ref: previousReference } : {}) };
    configs[id] = { path: join(root, id + '.json'), config };
    await fs.writeFile(configs[id].path, JSON.stringify(config), { flag: 'wx', mode: 0o600 });
    const registration = await invoke('registration', configs[id].path);
    assert.deepEqual(registration, publicRegistration(config, keys[id]));
    assert.equal((await page.evaluate(r => pb_verifier.register_agent_public(r), registration)).state, 'registered');
    const binding = await invoke('receive-key', configs[id].path);
    assert.deepEqual(binding, createEncryptionKeyBinding({ agentId: id, sessionId: session,
      ed25519Seed: keys[id].seed, x25519Private: keys[id].receiveKey, registeredEd25519PublicHex: pin[id] }));
    await fs.mkdir(join(bus, 'registry'), { recursive: true });
    await fs.writeFile(join(bus, 'registry', id + '.json'), JSON.stringify(binding), { flag: 'wx', mode: 0o600 });
  }
  await fs.mkdir(join(bus, 'outbox'), { recursive: true });
  const submitted = await Promise.all([
    invoke('send', configs[cli].path, userCli),
    page.evaluate(async fixture => {
      const bytes_hex = bytes => Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
      const utf8 = value => new TextEncoder().encode(value);
      const from = { agent_id: fixture.actor, pubkey: '302a300506032b6570032100' + fixture.pin };
      from.key_fingerprint = bytes_hex(pb_core['crypto/sha256.mjs'].sha256(hex_to_bytes(from.pubkey))).slice(0, 32);
      const body = { schema: 'PB-CONVERSATION-1', conversation_id: fixture.room, agent_id: fixture.provider,
        agent_session_id: fixture.session, role: 'user', text: fixture.content, reply_to: null, continuation: null };
      const kx = 'x25519-hkdf-sha256-chacha20poly1305-v1';
      const { x25519_keygen, x25519_shared } = pb_core['crypto/x25519.mjs'];
      const ephemeral = x25519_keygen(native_random(32));
      const salt = native_random(32);
      const nonce = native_random(12);
      const shared = x25519_shared(ephemeral.private_key, hex_to_bytes(fixture.receive));
      const key = pb_core['crypto/hkdf.mjs'].hkdf_sha256(shared, 32, salt, utf8(kx));
      const sealed = pb_core['crypto/chacha20-poly1305.mjs'].chacha20poly1305_seal(key, nonce,
        utf8(canonical_json(body)), salt);
      const env = { version: 'PB-AGENT-1', seq: 0, prev_hash: 'genesis', merkle_root: null,
        timestamp: new Date().toISOString(), from, payload_type: 'dialogue',
        payload: { encoding: 'canonical-json', encrypted: true, kx,
          ciphertext: bytes_hex(sealed.ciphertext) + bytes_hex(sealed.tag),
          encapsulated_key: bytes_hex(ephemeral.public_key), nonce: bytes_hex(nonce),
          kx_salt: bytes_hex(salt), body: null, recipient_enc_pubkey: fixture.receive },
        prediction: null, signature: null, recipients: fixture.recipients };
      env.signature = bytes_hex(pb_core['crypto/ed25519.mjs'].sign(utf8(canonical_json(env)), hex_to_bytes(fixture.seed)));
      const out = await fixtureBus.getDirectoryHandle('outbox');
      const handle = await out.getFileHandle('browser-fixture.json', { create: true });
      const writer = await handle.createWritable();
      await writer.write(canonical_json(env));
      await writer.close();
    }, { actor: browser, pin: pin[browser], seed: hex(keys[browser].seed), provider, session, room,
      recipients: Object.keys(pin).sort(), content: userBrowser, receive: verifier.x25519_public_hex }),
  ]);
  assert(submitted[0].awaiting_verdict);
  assert.equal((await processBus()).processed, 2);
  const firstReply = await invoke('run', configs[provider].path);
  assert.equal(firstReply.state, 'provider-reply-queued');
  assert.equal((await processBus()).processed, 1);
  const beforeRestart = (await invoke('history', configs[cli].path)).turns;
  assert.deepEqual(new Set(beforeRestart.filter(t => t.role === 'user').map(t => t.text)), new Set([userCli, userBrowser]));
  assert.deepEqual(beforeRestart.map(t => t.seq), [0, 1, 2]);
  assert.equal(beforeRestart[2].reply_to, beforeRestart[0].envelope_hash);
  assert.equal(beforeRestart[2].text, beforeRestart[0].text);
  assert.equal(beforeRestart[2].continuation.mode, mode);

  // Make a duplicate delivery pass and cold-start the verifier with the same Chrome profile.
  const ordered = JSON.parse(await fs.readFile(join(bus, 'verdicts', '0.json')));
  await fs.copyFile(join(bus, ordered.source_file), join(bus, 'outbox', 'replay.json'), constants.COPYFILE_EXCL);
  await chrome.close();
  chrome = null;
  await openBrowser();
  const replay = await processBus();
  assert.equal(replay.processed, 0);
  assert.equal(replay.skipped_already_processed, 4);
  assert.deepEqual(await page.evaluate(async () => {
    const doc = await pb_verifier.verifier_document();
    delete doc.signatures;
    return doc;
  }), identity);

  // Restore without the provider's former database. Only signed bus history and the same actor are supplied.
  const resumed = join(root, 'provider-restored.json');
  await fs.writeFile(resumed, JSON.stringify({ ...configs[provider].config, database: 'provider-restored.sqlite' }),
    { flag: 'wx', mode: 0o600 });
  const secondReply = await invoke('run', resumed);
  assert.equal(secondReply.reply_to, beforeRestart[1].envelope_hash);
  assert.equal((await processBus()).processed, 1);
  const freshCli = join(root, 'cli-restored.json');
  await fs.writeFile(freshCli, JSON.stringify({ ...configs[cli].config, database: 'cli-restored.sqlite' }),
    { flag: 'wx', mode: 0o600 });
  const transcript = (await invoke('history', freshCli)).turns;
  assert.deepEqual(transcript.slice(0, 3), beforeRestart);
  assert.equal(transcript[3].text, beforeRestart[0].text + '\n' + beforeRestart[1].text);
  await invoke('send', freshCli, third, '--reply-to', transcript[3].envelope_hash);
  assert.equal((await processBus()).processed, 1);
  const competingRuns = await Promise.all([invoke('run', resumed), invoke('run', resumed)
    .catch(error => { assert.match(error.message, /outcome-unresolved/); })]);
  assert(competingRuns.some(result => result?.state === 'provider-reply-queued'));
  assert.equal((await processBus()).processed, 1);
  assert.equal((await invoke('run', resumed)).state, 'idle');

  const terminal = (await invoke('history', freshCli)).turns;
  const mirrored = (await invoke('history', configs[browser].path)).turns;
  assert.deepEqual(terminal, mirrored);
  assert.equal(terminal[4].text, third);
  assert.equal(terminal[4].reply_to, terminal[3].envelope_hash);
  assert.equal(terminal[5].reply_to, terminal[4].envelope_hash);
  const callInputs = (await fs.readFile(calls, 'utf8')).trimEnd().split('\n').map(JSON.parse);
  assert.deepEqual(callInputs.map(input => input.context.length), [0, 2, 4]);
  assert.deepEqual(callInputs.map(input => input.conversation_ref),
    Array(3).fill(mode === 'provider-native' ? previousReference : null));

  // Check failed import of a changed delivery on a derivative bus. Preserve the source fixture bus.
  const changedBus = join(root, 'changed-bus');
  await fs.cp(bus, changedBus, { recursive: true, errorOnExist: true, force: false });
  const changedPath = join(changedBus, 'inbox', cli, '2.json');
  const changed = JSON.parse(await fs.readFile(changedPath));
  const cipher = changed.reencrypted_payload.ciphertext;
  changed.reencrypted_payload.ciphertext = (cipher[0] === '0' ? '1' : '0') + cipher.slice(1);
  await fs.writeFile(changedPath, JSON.stringify(changed));
  const changedConfig = join(root, 'changed-config.json');
  await fs.writeFile(changedConfig, JSON.stringify({ ...configs[cli].config, bus: changedBus, database: 'changed.sqlite' }),
    { flag: 'wx', mode: 0o600 });
  await assert.rejects(invoke('history', changedConfig), /Poly1305|authentication|tag mismatch/i);

  // An incomplete verifier write is retried before the client reads any later receipt.
  const partialBus = join(root, 'partial-bus');
  const delayed = join(bus, 'inbox', cli, '1.json');
  await fs.cp(bus, partialBus, { recursive: true, errorOnExist: true, force: false,
    filter: path => path !== delayed });
  const partialConfig = join(root, 'partial-config.json');
  await fs.writeFile(partialConfig, JSON.stringify({ ...configs[cli].config, bus: partialBus,
    database: 'partial.sqlite' }), { flag: 'wx', mode: 0o600 });
  const partial = await invoke('history', partialConfig);
  assert.equal(partial.blocked, 1);
  assert.deepEqual(partial.turns.map(turn => turn.seq), [0]);
  await fs.copyFile(delayed, join(partialBus, 'inbox', cli, '1.json'), constants.COPYFILE_EXCL);
  assert.deepEqual((await invoke('history', partialConfig)).turns, terminal);

  const result = { root, room, mode, adapter: 'local fixture', verifier_page: pagePath,
    verifier_pin: hash(identity), concurrent_inputs: 2, replay, orders: terminal.map(turn => turn.seq),
    receipts: terminal.map(({ seq, envelope_hash, receipt_hash, reply_to }) => ({ seq, envelope_hash, receipt_hash, reply_to })),
    adapter_context_lengths: callInputs.map(input => input.context.length), cold_restart: true,
    fresh_database_restore: true, exact_cli_browser_transcripts: true, tampered_ciphertext_rejected: true,
    delayed_delivery_recovered: true };
  await fs.writeFile(join(root, 'result.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(result, null, 2));
} finally {
  if (chrome) await chrome.close();
}
