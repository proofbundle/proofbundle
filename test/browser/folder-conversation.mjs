import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, createPublicKey, generateKeyPairSync, randomBytes, randomUUID, sign, verify } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { createEncryptionKeyBinding } from '../../agent/encryption-key-binding.mjs';
import { canonicalJSON, decryptPayload, encryptPayload } from '../../agent/envelope.mjs';

const { chromium } = await import(process.env.PB_PLAYWRIGHT_MODULE || 'playwright-core');
const scratch = process.env.PB_QA_ROOT;
assert(scratch && process.env.DISPLAY, 'Set PB_QA_ROOT and an isolated X display');
await fs.mkdir(scratch, { recursive: true });
const root = await fs.mkdtemp(path.join(scratch, 'browser-conversation-'));
const chromeTmp = await fs.mkdtemp(path.join(process.env.TMPDIR || scratch, 'c-'));
const bus = path.join(root, 'conversation-bus');
await fs.mkdir(path.join(bus, 'registry'), { recursive: true });
await fs.mkdir(path.join(bus, 'outbox'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const canonicalHash = value => sha(canonicalJSON(value));
const read = async name => JSON.parse(await fs.readFile(path.join(bus, name), 'utf8'));
const exec = promisify(execFile);
const xdo = (...args) => exec('xdotool', args);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const fixture = randomUUID();
const passphrase = randomBytes(24).toString('hex');

async function makeActor(id, session) {
  const ed = generateKeyPairSync('ed25519');
  const x = generateKeyPairSync('x25519');
  const spki = ed.publicKey.export({ type: 'spki', format: 'der' });
  const raw = spki.subarray(-32);
  const xPrivate = x.privateKey.export({ type: 'pkcs8', format: 'der' });
  const body = { schema: 'ProofBundleAgentStatePacket/v1', agent_id: id, session_id: session, public_key_raw_b64u: raw.toString('base64url') };
  const registration = {
    version: 'PB-AGENT-REGISTRATION-1',
    identity: { id, session_id: session, algorithm: 'Ed25519', public_key_raw_b64u: body.public_key_raw_b64u, fingerprint_sha256: sha(raw) },
    state_packet: { body, digest_alg: 'SHA3-384', signature_algorithm: 'Ed25519',
      signature_b64u: sign(null, createHash('sha3-384').update(canonicalJSON(body)).digest(), ed.privateKey).toString('base64url') },
  };
  const binding = createEncryptionKeyBinding({ agentId: id, sessionId: session,
    ed25519Seed: ed.privateKey.export({ type: 'pkcs8', format: 'der' }).subarray(-32),
    x25519Private: xPrivate.subarray(-32), registeredEd25519PublicHex: raw.toString('hex') });
  const registrationFile = path.join(root, id + '-registration.json');
  await fs.writeFile(registrationFile, JSON.stringify(registration), { flag: 'wx' });
  await fs.writeFile(path.join(bus, 'registry', id + '.json'), canonicalJSON(binding), { flag: 'wx' });
  return { id, session, spki, privateKey: ed.privateKey, xPrivate, registrationFile, tip: null };
}

const cli = await makeActor('fixture-cli', 'cli-session');
const provider = await makeActor('fixture-provider', 'provider-session');
const html = await fs.readFile(new URL('../../index.html', import.meta.url));
const mirror = await fs.readFile(new URL('../../proofbundle.html', import.meta.url));
assert(html.equals(mirror), 'Shipped entry points differ');
const server = http.createServer((request, response) => {
  if (request.url.split('?')[0] === '/index.html') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(html);
  } else {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const errors = [];
let context, page, browserId, browserRegistration, verifierDoc;
const checks = {};

function verifyVerdict(record) {
  const { signatures, ...body } = record;
  const edKey = createPublicKey({ type: 'spki', format: 'der', key: Buffer.from(verifierDoc.ed25519_custody_spki_hex, 'hex') });
  const mlKey = createPublicKey({ type: 'spki', format: 'der', key: Buffer.concat([
    Buffer.from('308207b2300b0609608648016503040312038207a100', 'hex'), Buffer.from(verifierDoc.mldsa65_public_b64u, 'base64url'),
  ]) });
  const signed = Buffer.from('PB-VERDICT-1\0' + canonicalJSON(body));
  assert(verify(null, signed, edKey, Buffer.from(signatures.ed25519.signature_b64u, 'base64url')));
  assert(verify(null, signed, mlKey, Buffer.from(signatures.mldsa65.signature_b64u, 'base64url')));
}

async function terminalInbox(actor) {
  const inbox = path.join(bus, 'inbox', actor.id);
  const names = await fs.readdir(inbox).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
  const turns = [];
  for (const name of names) {
    const delivery = await read('inbox/' + actor.id + '/' + name);
    const { envelope, verdict } = delivery;
    assert.equal(delivery.status, 'delivered');
    assert.equal(delivery.recipient, actor.id);
    assert.equal(verdict.outcome, 'VERIFIED');
    assert.deepEqual(verdict, await read('verdicts/' + name));
    assert.equal(canonicalHash(envelope), verdict.envelope_hash);
    verifyVerdict(verdict);
    const signer = { [cli.id]: cli.spki, [provider.id]: provider.spki,
      [browserId]: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(browserRegistration.identity.public_key_raw_b64u, 'base64url')]) };
    assert.equal(envelope.from.pubkey, signer[envelope.from.agent_id].toString('hex'));
    assert(verify(null, Buffer.from(canonicalJSON({ ...envelope, signature: null })),
      createPublicKey({ key: signer[envelope.from.agent_id], type: 'spki', format: 'der' }), Buffer.from(envelope.signature, 'hex')));
    const body = decryptPayload(delivery.reencrypted_payload, actor.xPrivate);
    assert.equal(canonicalHash(body), verdict.plaintext_sha256);
    turns.push({ envelope, verdict, body });
  }
  return turns.sort((a, b) => a.verdict.seq - b.verdict.seq);
}

async function submit(actor, role, text, reply_to = null) {
  const body = {
    schema: 'PB-CONVERSATION-1', conversation_id: fixture, agent_id: provider.id, agent_session_id: provider.session,
    role, text, reply_to, continuation: role === 'assistant' ? { mode: 'verifier-restored', provider: 'offline-fixture', conversation_ref: null } : null,
  };
  const envelope = {
    version: 'PB-AGENT-1', seq: actor.tip ? actor.tip.seq + 1 : 0, prev_hash: actor.tip ? canonicalHash(actor.tip) : 'genesis',
    merkle_root: null, timestamp: new Date().toISOString(),
    from: { agent_id: actor.id, pubkey: actor.spki.toString('hex'), key_fingerprint: sha(actor.spki).slice(0, 32) },
    payload_type: 'dialogue', payload: encryptPayload(canonicalJSON(body), verifierDoc.x25519_public_hex),
    prediction: null, signature: null, recipients: [provider.id, browserId, cli.id],
  };
  envelope.signature = sign(null, Buffer.from(canonicalJSON(envelope)), actor.privateKey).toString('hex');
  const staged = path.join(root, 'source-' + canonicalHash(envelope) + '.json');
  await fs.writeFile(staged, canonicalJSON(envelope) + '\n', { flag: 'wx' });
  await fs.link(staged, path.join(bus, 'outbox', path.basename(staged)));
  actor.tip = envelope;
  return staged;
}

async function start() {
  context = await chromium.launchPersistentContext(path.join(root, 'profile'), {
    executablePath: process.env.PB_CHROME || '/usr/bin/google-chrome', headless: false,
    viewport: { width: 1024, height: 690 }, acceptDownloads: true,
    env: { ...process.env, TMPDIR: chromeTmp, GTK_USE_PORTAL: '0', GSETTINGS_BACKEND: 'memory' },
    ignoreDefaultArgs: ['--deny-permission-prompts'],
    args: ['--disable-background-networking', '--disable-sync', '--disable-component-update', '--disable-dev-shm-usage', '--no-first-run'],
  });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await context.addInitScript(value => {
    Object.defineProperty(window, 'pb_prompt_passphrase', { get: () => async () => value, set: () => {}, configurable: true });
    const picker = window.showDirectoryPicker?.bind(window);
    if (picker) window.showDirectoryPicker = async options => {
      try {
        const chosen = await picker(options);
        window.fixturePicker = { folder: chosen.name, permission: await chosen.queryPermission({ mode: 'readwrite' }) };
        return chosen;
      } catch (error) {
        window.fixturePicker = { name: error.name, error: error.message };
        throw error;
      }
    };
  }, passphrase);
  page = context.pages()[0] || await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/index.html?tab=chat', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.locator('#pc-folder').waitFor({ state: 'visible' });
}

async function pickFolder() {
  if (browserId) await page.waitForFunction(() => {
    const reconnect = document.getElementById('pc-reconnect');
    return reconnect && (!reconnect.hidden || pb_verifier.bus_handle());
  }, null, { timeout: 7000 }).catch(() => {});
  if ((await page.locator('#pc-folder').textContent()).includes(path.basename(bus))) return;
  const reconnect = page.getByRole('button', { name: 'Reconnect last folder', exact: true });
  if (await reconnect.isVisible()) {
    await reconnect.click();
  } else {
    await page.getByRole('button', { name: 'Choose bus folder', exact: true }).click();
    await delay(500);
    assert.match((await xdo('getactivewindow', 'getwindowname')).stdout, /select|open|choose/i);
    await xdo('key', 'ctrl+l');
    await xdo('type', '--delay', '2', bus);
    await delay(350);
    await xdo('mousemove', '975', '745');
    await xdo('click', '1');
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    await delay(650);
    if ((await page.locator('#pc-folder').textContent()).includes(path.basename(bus))) return;
    const current = (await xdo('getactivewindow', 'getwindowname')).stdout.trim();
    if (/^Select where/i.test(current)) {
      await xdo('mousemove', '975', '745');
      await xdo('click', '1');
      continue;
    }
    const shot = path.join(root, 'folder-dialog-' + attempt + '.png');
    await exec('import', ['-window', 'root', shot]);
    const { stdout } = await exec('tesseract', [shot, 'stdout', 'tsv']);
    const words = stdout.split('\n').map(row => row.split('\t'));
    const labels = words.map(row => row[11] || '').join(' ');
    if (/Allow this time|Allow on every visit/i.test(labels)) {
      await xdo('mousemove', '305', '298');
      await xdo('click', '1');
      continue;
    }
    if (/Allow this site to edit files/i.test(labels)) {
      await xdo('mousemove', '674', '194');
      await xdo('click', '1');
      continue;
    }
    const permission = words.filter(row => /^(Allow|Edit|Save|View)$/i.test(row[11] || '') && +row[6] > 115 && +row[7] < 540).at(-1);
    if (permission) {
      await xdo('mousemove', String(+permission[6] + Math.floor(+permission[8] / 2)), String(+permission[7] + Math.floor(+permission[9] / 2)));
      await xdo('click', '1');
    }
  }
  throw Error('Chrome did not grant the selected folder: ' + JSON.stringify(await page.evaluate(() => ({
    diagnostic: window.fixturePicker, actual: pb_verifier.bus_handle()?.name, verifier: pb_verifier.status_text(),
  }))));
}

const waitText = async (locator, text) => page.waitForFunction(({ locator, text }) =>
  document.querySelector(locator)?.textContent.includes(text), { locator, text }, { timeout: 25000 });
const checkTurns = async count => page.waitForFunction(count =>
  document.querySelectorAll('#pc-messages article').length === count, count, { timeout: 25000 });
const refresh = () => page.getByRole('button', { name: 'Check for new turns', exact: true }).click();

try {
  await start();
  await pickFolder();
  await page.getByRole('button', { name: 'Initialize browser identity', exact: true }).click();
  await waitText('#pc-status', 'Browser registration and receive key are ready');
  const [registration] = await Promise.all([page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download browser registration', exact: true }).click()]);
  const browserRegistrationFile = path.join(root, 'browser-registration.json');
  await registration.saveAs(browserRegistrationFile);
  browserRegistration = JSON.parse(await fs.readFile(browserRegistrationFile, 'utf8'));
  browserId = browserRegistration.identity.id;
  await page.locator('#pc-register').setInputFiles([cli.registrationFile, provider.registrationFile]);
  await waitText('#pc-status', provider.id + ' · registered');
  await page.getByLabel('Conversation ID', { exact: true }).fill(fixture);
  await page.getByLabel('Provider actor', { exact: true }).fill(provider.id);
  await page.getByLabel('Provider session', { exact: true }).fill(provider.session);
  await page.getByLabel('Other observing actors', { exact: true }).fill(cli.id);
  await page.getByRole('button', { name: 'Open conversation', exact: true }).click();
  await waitText('#pc-status', 'Open · ' + fixture);
  verifierDoc = await read('verifier.json');

  const cliText = 'Terminal ' + fixture + '\nLine two — café ⚓';
  const browserText = 'Browser ' + fixture + '\n  <literal text>  ';
  await page.getByLabel('Message', { exact: true }).fill(browserText);
  const [cliSource] = await Promise.all([submit(cli, 'user', cliText),
    page.getByRole('button', { name: 'Sign and send', exact: true }).click()]);
  await waitText('#pc-status', 'Verified and delivered');
  await refresh();
  await checkTurns(2);
  const first = await terminalInbox(provider);
  assert.deepEqual(new Set(first.map(turn => turn.body.text)), new Set([cliText, browserText]));
  assert(first.every(turn => turn.envelope.payload.encrypted));
  for (const turn of first) {
    await submit(provider, 'assistant', 'Received exact input:\n' + turn.body.text, turn.verdict.envelope_hash);
  }
  await refresh();
  await checkTurns(4);
  const turnsBefore = await terminalInbox(cli);
  assert.equal(turnsBefore.length, 4);
  const texts = await page.locator('#pc-messages .pb-room-text').allTextContents();
  assert.deepEqual(texts, turnsBefore.map(turn => turn.body.text));
  assert.equal(await page.locator('#pc-messages literal').count(), 0);
  assert.equal(await page.locator('#pc-messages').getByText('Verifier-restored context', { exact: false }).count(), 2);
  checks.concurrentInputs = turnsBefore.map(turn => ({ sequence: turn.verdict.seq, sender: turn.envelope.from.agent_id,
    envelope: turn.verdict.envelope_hash, receipt: canonicalHash(turn.verdict) }));

  await fs.link(cliSource, path.join(bus, 'outbox', 'replayed-fixture.json'));
  await refresh();
  await checkTurns(4);
  assert.equal((await fs.readdir(path.join(bus, 'verdicts'))).length, 4);
  checks.replayNoNewVerdict = true;

  await context.close();
  context = null;
  await start();
  await pickFolder();
  assert.equal(await page.getByLabel('Conversation ID', { exact: true }).inputValue(), fixture);
  assert.match(await page.locator('#pc-actor').textContent(), new RegExp(browserId));
  await page.getByRole('button', { name: 'Open conversation', exact: true }).click();
  await waitText('#pc-status', 'Open · ' + fixture);
  await checkTurns(4);
  assert.deepEqual(await page.locator('#pc-messages .pb-room-text').allTextContents(), texts);
  assert.deepEqual(await read('verifier.json'), verifierDoc);
  checks.coldRestartRestored = true;

  const last = turnsBefore.at(-1);
  await page.locator('#pc-messages article').last().getByRole('button', { name: 'Reply', exact: true }).click();
  const followUp = 'Continue ' + fixture + ' from the prior signed reply.';
  await page.getByLabel('Message', { exact: true }).fill(followUp);
  await page.getByRole('button', { name: 'Sign and send', exact: true }).click();
  await checkTurns(5);
  const resumed = await terminalInbox(provider);
  assert.equal(resumed[4].body.text, followUp);
  assert.equal(resumed[4].body.reply_to, last.verdict.envelope_hash);
  assert.equal(resumed[4].envelope.from.agent_id, browserId);
  assert.equal(resumed[4].envelope.seq, 1);
  // Recover the provider's sender tip from retained verified deliveries.
  provider.tip = resumed.filter(turn => turn.envelope.from.agent_id === provider.id).at(-1).envelope;
  const answer = 'Restored ' + resumed[3].body.text;
  await submit(provider, 'assistant', answer, resumed[4].verdict.envelope_hash);
  await refresh();
  await checkTurns(6);
  const final = await terminalInbox(cli);
  assert.equal(final[5].body.text, answer);
  assert.deepEqual(await page.locator('#pc-messages .pb-room-text').allTextContents(), final.map(turn => turn.body.text));
  for (let i = 1; i < final.length; i++) assert.equal(final[i].verdict.prev_hash, canonicalHash(final[i - 1].verdict));
  checks.finalSequences = final.map(turn => turn.verdict.seq);
  checks.followUp = { request: final[4].verdict.envelope_hash, reply: final[5].verdict.envelope_hash, receipt: canonicalHash(final[5].verdict) };
  checks.browserActor = browserId;
  checks.providerActor = provider.id;
  checks.providerMode = 'verifier-restored fixture';

  await page.screenshot({ path: path.join(root, 'conversation.png'), fullPage: true });
  // Recheck originals in a freshly opened view after changing only a test delivery's copied verdict.
  const deliveryName = 'inbox/' + browserId + '/5.json';
  const delivery = await read(deliveryName);
  delivery.verdict.outcome = 'MALFORMED';
  const altered = path.join(root, 'altered-delivery.json');
  await fs.writeFile(altered, canonicalJSON(delivery), { flag: 'wx' });
  await fs.rename(path.join(bus, deliveryName), path.join(root, 'original-delivery-5.json'));
  await fs.link(altered, path.join(bus, deliveryName));
  await page.getByText('Conversation setup', { exact: true }).click();
  await page.getByRole('button', { name: 'Open conversation', exact: true }).click();
  await waitText('#pc-issues', 'Delivery does not match');
  await checkTurns(5);
  checks.alteredDeliveryExcluded = true;
  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(root, 'result.json'), JSON.stringify({ fixture, entry: origin + '/index.html?tab=chat',
    pageSha256: sha(html), checks }, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ root, fixture, checks }, null, 2));
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: path.join(root, 'failure.png'), fullPage: true }).catch(() => {});
  console.error({ root, checks, errors, status: await page?.locator('#pc-status').textContent({ timeout: 1000 }).catch(() => '') });
  throw error;
} finally {
  await context?.close();
  server.close();
}
