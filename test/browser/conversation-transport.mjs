import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRecordTransport, createTransportHandler } from '../../agent/conversation-transport.mjs';
import { createEncryptionKeyBinding } from '../../agent/encryption-key-binding.mjs';
import { createActivity } from '../../agent/provider-activity.mjs';
import { hash, hex, publicRegistration, signEnvelope } from '../../agent/conversation-wire.mjs';
import { keyPairFromSeed } from '../../crypto/ed25519.mjs';
import { randomBytes } from '../../crypto/random.mjs';

const { chromium } = await import(process.env.PB_PLAYWRIGHT_MODULE || 'playwright-core');
const scratch = process.env.PB_QA_ROOT;
assert(scratch, 'Set PB_QA_ROOT to an isolated scratch directory');
await mkdir(scratch, { recursive: true });
const run = await mkdtemp(join(scratch, 'transport-'));
const pages = new Map();
const entries = ['index.html', 'proofbundle.html'];
for (const entry of entries) pages.set('/' + entry, await readFile(new URL('../../' + entry, import.meta.url)));

let endpoint = null;
const serverErrors = [];
let endpointReads = 0;
const server = createServer(async (req, res) => {
  try {
    const body = pages.get(new URL(req.url, 'http://localhost').pathname);
    if (body) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(body);
      return;
    }
    if (req.url.startsWith('/api/conversations/')) endpointReads++;
    if (endpoint && await endpoint(req, res)) return;
    res.writeHead(404).end();
  } catch (error) {
    serverErrors.push(error.message);
    res.destroy();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({
  executablePath: process.env.PB_CHROME || '/usr/bin/google-chrome', headless: true,
  env: { ...process.env, TMPDIR: scratch },
  args: ['--disable-background-networking', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
});
const results = [];
try {
  for (const [index, entry] of entries.entries()) {
    const testRoot = join(run, entry);
    const bus = join(testRoot, 'bus');
    const activityRoot = join(testRoot, 'activity');
    await mkdir(join(bus, 'registry'), { recursive: true, mode: 0o700 });
    await mkdir(join(bus, 'verdicts'), { mode: 0o700 });
    await mkdir(activityRoot, { mode: 0o700 });
    const context = await browser.newContext();
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(origin + '/' + entry + '?tab=chat', { waitUntil: 'domcontentloaded', timeout: 90000 });
    const connect = async () => {
      await page.locator('#bw-transport').selectOption('endpoint');
      await page.locator('#bw-connect').click();
    };
    const connectionStatus = page.locator('#bw-source-status');
    const previousReads = endpointReads;
    await connect();
    await connectionStatus.getByText(/existing verifier identity/).waitFor();
    assert.equal(endpointReads, previousReads, 'attachment must never initialize or implicitly pin a verifier');

    const passphrase = hex(randomBytes(24));
    const verifier = await page.evaluate(async password => {
      window.pb_prompt_passphrase = async () => password;
      window.showDirectoryPicker = async () => { throw Error('Network mode must not require a folder grant'); };
      await pb_local_identity.identity();
      assertFixture(await pb_local_identity.keep());
      return pb_verifier.verifier_document();
      function assertFixture(kept) { if (!kept) throw Error('Fixture could not retain test verifier'); }
    }, passphrase);
    const { signatures, ...publicIdentity } = verifier;
    const verifierFile = join(bus, 'verifier.json');
    await writeFile(verifierFile, JSON.stringify(verifier), { mode: 0o600 });
    const scope = { verifier: true, actors: [], activity_requests: [] };
    const transport = createRecordTransport({ root: bus, activityRoot, verifierSha256: hash(publicIdentity) });
    endpoint = createTransportHandler({ transport, authorize: req =>
      req.headers.cookie?.includes('pb-fixture-session=allowed') ? scope : null });

    await connect();
    await connectionStatus.getByText(/HTTP 403/).waitFor();
    await context.addCookies([{ name: 'pb-fixture-session', value: 'allowed', url: origin }]);
    transport.capability.verifier_sha256 = 'f'.repeat(64);
    await connect();
    await connectionStatus.getByText(/does not match this browser/).waitFor();
    transport.capability.verifier_sha256 = hash(publicIdentity);
    const badSignatures = structuredClone(signatures);
    badSignatures.ed25519.signature_b64u = 'A'.repeat(86);
    await writeFile(verifierFile, JSON.stringify({ ...publicIdentity, signatures: badSignatures }));
    await connect();
    await connectionStatus.getByText(/Verifier signature check failed/).waitFor();
    await writeFile(verifierFile, JSON.stringify(verifier));
    const unexpectedVerdict = join(bus, 'verdicts', '0.json');
    await writeFile(unexpectedVerdict, '{}', { mode: 0o600 });
    await connect();
    await connectionStatus.getByText(/ahead of this verifier/).waitFor();
    await unlink(unexpectedVerdict);

    const providerId = 'signed-provider-fixture';
    const providerSession = 'fixture-provider-session';
    const room = 'endpoint-fixture-room';
    const providerSeed = randomBytes(32);
    const providerPublic = hex(keyPairFromSeed(providerSeed).publicKey);
    const providerConfig = { actor_id: providerId, actor_session_id: providerSession, actors: { [providerId]: providerPublic } };
    const registration = publicRegistration(providerConfig, { seed: providerSeed });
    await page.evaluate(document => pb_verifier.register_agent_public(document), registration);
    const binding = createEncryptionKeyBinding({ agentId: providerId, sessionId: providerSession,
      ed25519Seed: providerSeed, x25519Private: randomBytes(32), registeredEd25519PublicHex: providerPublic });
    await writeFile(join(bus, 'registry', providerId + '.json'), JSON.stringify(binding), { mode: 0o600 });

    await connect();
    await page.locator('#pc-folder').getByText(/notifications connected/).waitFor();
    await page.locator('#pc-initialize').click();
    await page.locator('#pc-status').getByText(/Browser registration and receive key are ready/).waitFor();
    const actor = await page.evaluate(() => JSON.parse(localStorage.getItem('pb.conversation.browser-actor')));
    scope.actors.push(actor.agent_id);
    await page.locator('#pc-conversation').fill(room);
    await page.locator('#pc-provider-choice').selectOption({ label: providerId + ' · ' + providerSession });
    const transportPath = origin + '/api/conversations/transport';
    const missingDeliveryList = route => {
      const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
      return body?.op === 'list' && body.collection === 'deliveries'
        ? route.fulfill({ status: 404, json: { error: 'Fixture missing list route' } })
        : route.fallback();
    };
    await page.route(transportPath, missingDeliveryList);
    await page.locator('#pc-open').click();
    await page.locator('#pc-status').getByText(/HTTP 404/).waitFor();
    assert.equal(await page.locator('#pc-send').isEnabled(), false);
    await page.unroute(transportPath, missingDeliveryList);
    await page.locator('#pc-open').click();
    await page.locator('#pc-status').getByText(/^Open · /).waitFor();
    assert(await page.locator('#pc-activity-choose').isHidden());

    await page.locator('#pc-text').fill('Signed request via the local verifier endpoint');
    await page.locator('#pc-send').click();
    const message = page.locator('#pc-messages [data-role="user"]');
    await message.getByText('Signed request via the local verifier endpoint', { exact: true }).waitFor();
    const verdict = JSON.parse(await readFile(join(bus, 'verdicts', '0.json'), 'utf8'));
    assert.equal(verdict.outcome, 'VERIFIED');
    assert.equal(verdict.from, actor.agent_id);
    assert.deepEqual([...verdict.to].sort(), [actor.agent_id, providerId].sort());
    scope.activity_requests.push(verdict.envelope_hash);

    const capture = createActivity(join(testRoot, 'private-provider.jsonl'), {
      conversation_id: room, agent_id: providerId, agent_session_id: providerSession,
      request: { envelope_hash: verdict.envelope_hash, seq: verdict.seq, receipt_hash: hash(verdict) },
    }, join(activityRoot, verdict.envelope_hash + '.jsonl'), index === 0 ? 'deepseek' : 'mimo');
    const call = { type: 'tool_call', id: 'fixture-call', tool: 'read_fixture_file', arguments: { name: 'fixture' } };
    capture.append({ type: 'item.started', item: { ...call, status: 'in_progress' } });
    capture.append({ type: 'item.completed', item: { ...call, result: { text: 'fixture result' }, status: 'completed' } });
    capture.close();
    const activity = message.locator('.pc-activity');
    await activity.getByText('Tool result · read_fixture_file', { exact: true }).waitFor();
    assert.match(await activity.textContent(), index === 0 ? /DeepSeek/ : /MiMo/);
    assert.doesNotMatch(await activity.textContent(), /MCP/);
    await activity.getByRole('button', { name: 'Go to starting event 1' }).click();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.eventSequence), '1');

    const reply = signEnvelope(providerConfig, { seed: providerSeed }, verifier, {
      schema: 'PB-CONVERSATION-1', conversation_id: room, agent_id: providerId, agent_session_id: providerSession,
      role: 'assistant', text: 'Signed reply from a local test provider', reply_to: verdict.envelope_hash,
      continuation: { mode: 'verifier-restored', provider: 'fixture', conversation_ref: null },
    }, [actor.agent_id, providerId], 0, 'genesis');
    const replyHash = hash(reply);
    const bytes = Buffer.from(JSON.stringify(reply) + '\n');
    assert.equal(transport.append({ kind: 'outbox', name: replyHash + '.json' }, bytes, scope).status, 201);
    const response = page.locator('#pc-messages [data-role="assistant"]');
    await response.getByText('Signed reply from a local test provider', { exact: true }).waitFor();
    assert.match(await response.textContent(), /Reply to #0/);
    const replyVerdict = JSON.parse(await readFile(join(bus, 'verdicts', '1.json'), 'utf8'));
    assert.equal(replyVerdict.outcome, 'VERIFIED');
    assert.equal(replyVerdict.envelope_hash, replyHash);
    assert.equal(replyVerdict.prev_hash, hash(verdict));
    assert.deepEqual(await readFile(join(bus, 'outbox', replyHash + '.json')), bytes);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.evaluate(password => {
      window.pb_prompt_passphrase = async () => password;
      window.showDirectoryPicker = async () => { throw Error('Reconnection must not require a folder grant'); };
    }, passphrase);
    await connect();
    await page.locator('#pc-folder').getByText(/notifications connected/).waitFor();
    await page.locator('#pc-open').click();
    await response.getByText('Signed reply from a local test provider', { exact: true }).waitFor();
    assert.equal(await page.locator('#pc-messages .pb-room-message').count(), 2);
    assert.deepEqual(JSON.parse(await readFile(join(bus, 'verdicts', '1.json'), 'utf8')), replyVerdict);
    assert.deepEqual(pageErrors, []);
    results.push({ entry, authenticatedSameOrigin: true, noAutoPin: true, wrongVerifierRejected: true,
      corruptedSignatureRejected: true, unexpectedLedgerRejected: true,
      signedMessages: 2, automaticVerifiedReply: true, automaticDirectToolActivity: true,
      exactSourceBytes: true, reconnectKeepsVerifiedHistory: true, missingDeliveryListRejected: true });
    await context.close();
  }
  assert.deepEqual(serverErrors, []);
  const report = { provider_scope: 'LIVE PROVIDERS UNVERIFIED', results };
  await writeFile(join(run, 'result.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ run, ...report }, null, 2));
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
