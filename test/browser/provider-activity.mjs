import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { hex, publicRegistration } from '../../agent/conversation-wire.mjs';
import { keyPairFromSeed } from '../../crypto/ed25519.mjs';

const { chromium } = await import(process.env.PB_PLAYWRIGHT_MODULE || 'playwright-core');
const producer = process.env.PB_PROVIDER_SOURCE
  ? pathToFileURL(process.env.PB_PROVIDER_SOURCE + '/')
  : new URL('../../agent/', import.meta.url);
const { Memory, migrateMemory } = await import(new URL('memory.mjs', producer));
const { createActivity } = await import(new URL('provider-activity.mjs', producer));
const scratch = process.env.PB_QA_ROOT;
assert(scratch, 'Set PB_QA_ROOT to an isolated scratch path');
await mkdir(scratch, { recursive: true });
const run = await mkdtemp(join(scratch, 'activity-'));
const identity = {
  conversation_id: 'activity-fixture-room', agent_id: 'codex-fixture',
  agent_session_id: 'activity-fixture-session',
};
const actor = { agent_id: 'browser-fixture', session_id: 'browser-fixture-session' };
const observers = ['registered-observer-1', 'registered-observer-2'];
const registrations = [
  [identity.agent_id, identity.agent_session_id], [identity.agent_id, 'another-provider-session'],
  [observers[0], 'observer-one-session'], [observers[1], 'observer-two-session'],
  ['unverified-fixture', 'unverified-session'],
].map(([agentId, sessionId], index) => {
  const seed = new Uint8Array(32).fill(index + 17);
  const packet = publicRegistration({ actor_id: agentId, actor_session_id: sessionId,
    actors: { [agentId]: hex(keyPairFromSeed(seed).publicKey) } }, { seed });
  if (agentId === 'unverified-fixture') packet.state_packet.body.model = 'Fabricated model';
  return { name: 'registration-' + index + '.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(packet)) };
});
const request = { envelope_hash: '1'.repeat(64), receipt_hash: '2'.repeat(64), seq: 5 };
const literal = '<script>globalThis.activityPayloadExecuted = true</script>';
const output = 'stdout\nstderr — failed';
const activityName = request.envelope_hash + '.jsonl';
const livePath = join(run, activityName);
const mirrorPath = join(run, 'mirror.jsonl');
const capture = createActivity(join(run, 'provider.jsonl'), { ...identity, request }, mirrorPath);
const append = (type, item) => capture.append({ type, item });
append('item.started', { id: 'tool-1', type: 'mcp_tool_call', server: 'files', tool: 'read',
  arguments: { name: literal }, status: 'in_progress' });
append('item.started', { id: 'command-1', type: 'command_execution', command: 'fixture-command' });
append('item.updated', { id: 'command-1', type: 'command_execution', aggregated_output: 'stdout' });
append('item.completed', { id: 'tool-1', type: 'mcp_tool_call', server: 'files', tool: 'read',
  result: { content: [{ type: 'text', text: literal }], structured_content: { a: [1, false, null] } },
  status: 'completed' });
append('item.completed', { id: 'command-1', type: 'command_execution', aggregated_output: output,
  status: 'failed', exit_code: 1 });
append('item.completed', { type: 'mcp_tool_call', error: { message: 'missing identifier' } });
append('item.completed', { id: 'private', type: 'reasoning', text: 'PRIVATE_REASONING' });
capture.append({ type: 'item.completed', channel: 'analysis', item: { type: 'agent_message', text: 'PRIVATE_ANALYSIS' } });
capture.append({ type: 'turn.failed', error: { message: 'Fixture provider failed' } });
capture.close();
const mirror = await readFile(mirrorPath, 'utf8');
const [header, ...lines] = mirror.trimEnd().split('\n');

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE turns (envelope_hash TEXT PRIMARY KEY, body TEXT NOT NULL); PRAGMA user_version = 1;');
migrateMemory(db);
const memory = new Memory(db, { agentId: identity.agent_id, agentSessionId: identity.agent_session_id,
  conversationId: identity.conversation_id });
const { action_id } = memory.recordAction({ request, retrieval: { max_items: 8, max_bytes: 4096, bytes: 0 },
  provider: 'codex', mode: 'provider-native', context: [] });
memory.recordEvent(action_id, 'provider_activity', capture.descriptor());
memory.recordEvent(action_id, 'failed', { message: 'Fixture provider failed' });
const defaultTrace = memory.exportTrace();
const trace = memory.exportTrace({ includeActivity: true });
db.close();
assert.equal(defaultTrace.actions[0].activity, undefined);
assert.equal(trace.actions[0].outcome, 'failed');
const publicEvents = trace.actions[0].activity.events;
assert.equal(publicEvents.length, 7);
assert.equal(publicEvents[5].item_id, null);
assert.doesNotMatch(JSON.stringify(trace), /PRIVATE_REASONING|PRIVATE_ANALYSIS/);

const turn = {
  seq: request.seq, envelope_hash: request.envelope_hash, verdict_hash: request.receipt_hash,
  from: actor.agent_id, recipients: [identity.agent_id, actor.agent_id],
  timestamp: '2026-12-11T11:00:00Z', receipt: 'receipt/5.json', delivery: 'delivery/5.json',
  body: { ...identity, role: 'user', text: 'Run the public activity fixture.', reply_to: null, continuation: null },
};

const origin = 'https://provider-activity-fixture.invalid/';
const entries = ['index.html', 'proofbundle.html'];
const html = new Map(await Promise.all(entries.map(async file => [
  origin + file + '?tab=chat', await readFile(new URL('../../' + file, import.meta.url))
])));
const browser = await chromium.launch({
  executablePath: process.env.PB_CHROME || '/usr/bin/google-chrome', headless: true,
  env: { ...process.env, TMPDIR: scratch },
  args: ['--disable-background-networking', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND'],
});
const results = [];
try {
  const context = await browser.newContext({ offline: true });
  await context.exposeBinding('readActivityFixture', async (_, name) => {
    if (name !== activityName) return null;
    try { return (await readFile(livePath)).toString('base64'); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  });
  await context.addInitScript(actor => localStorage.setItem('pb.conversation.browser-actor', JSON.stringify(actor)), actor);
  await context.route('**/*', route => {
    const body = html.get(route.request().url());
    return body ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }) : route.abort();
  });
  for (const entry of entries) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + entry + '?tab=chat', { waitUntil: 'domcontentloaded', timeout: 90000 });

    // Supply the verified-inbox boundary only. Actual delivery is covered by
    // folder-conversation.mjs. Mount and import run in the shipped document.
    const installVerifier = (busName, providerAvailable = true) => page.evaluate(async ({ turn, watches, busName, providerAvailable }) => {
      const storage = await navigator.storage.getDirectory();
      const folder = await storage.getDirectoryHandle(busName, { create: true });
      const calls = { prepare: 0, process: 0, checks: [], reads: 0, sent: null, directoryMatch: null };
      window.activityFixtureCalls = calls;
      const isSameEntry = FileSystemHandle.prototype.isSameEntry;
      FileSystemHandle.prototype.isSameEntry = async function (other) {
        const same = await isSameEntry.call(this, other);
        calls.directoryMatch = same;
        return same;
      };
      const activityFolder = {
        name: 'Provider activity fixture',
        isSameEntry: async other => other === activityFolder,
        async getFileHandle(name) {
          return { async getFile() {
            const base64 = await window.readActivityFixture(name);
            if (!base64) throw new DOMException('File not present', 'NotFoundError');
            const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
            return new File([bytes], name);
          } };
        },
      };
      window.showDirectoryPicker = async options => {
        if (options.id !== 'proofbundle-provider-activity' || options.mode !== 'read') throw Error('Wrong picker permission');
        return activityFolder;
      };
      if (watches) {
        window.FileSystemObserver = class {
          constructor(callback) { this.callback = callback; }
          async observe(handle) {
            if (handle === activityFolder) window.activityFixtureObserver = this;
          }
          disconnect() { if (window.activityFixtureObserver === this) delete window.activityFixtureObserver; }
        };
      } else window.FileSystemObserver = undefined;
      Object.assign(window.pb_verifier, {
        bus_handle: () => folder, remembered_bus: () => folder,
        prepare_conversation_actor: async () => { calls.prepare++; },
        check_conversation_provider: async (...ids) => {
          calls.checks.push(ids);
          if (!providerAvailable) throw Error('Register the provider public key for this exact session');
        },
        process: async () => { calls.process++; },
        conversation_inbox: async (selected, actor, known) => {
          if (selected !== folder || actor.agent_id !== turn.from) throw Error('Unapproved inbox access');
          calls.reads++;
          return { messages: known.has(turn.seq + '.json') ? [] : [turn], errors: [] };
        },
        send_conversation: async (selected, actor, body, observers) => {
          if (selected !== folder || actor.agent_id !== turn.from) throw Error('Unapproved send');
          calls.sent = { body, observers };
          return { envelope_hash: turn.envelope_hash };
        },
      });
      window.pb_folder_conversation.mount(document.querySelector('#pb-agent-workspace'));
    }, { turn, watches: entry === 'index.html', busName, providerAvailable });
    const busName = entry + '-bus';
    await installVerifier(busName);
    await page.locator('#pc-setup > summary').evaluate(node => { node.parentElement.open = true; });
    await page.locator('#pc-register').setInputFiles(registrations);
    await page.locator('#pc-status').getByText(/no proof of possession/).waitFor();
    await page.locator('#pc-conversation').fill(identity.conversation_id);
    const picker = page.getByRole('combobox', { name: 'Registered provider session' });
    assert.equal(await picker.getByRole('option', { name: /unverified-fixture/ }).count(), 0);
    const chooseSession = session => picker.selectOption({ label: identity.agent_id + ' · ' + session });
    await chooseSession('another-provider-session');
    assert.equal(await page.locator('#pc-session').inputValue(), 'another-provider-session');
    await chooseSession(identity.agent_session_id);
    assert.equal(await page.locator('#pc-provider').inputValue(), identity.agent_id);
    assert.equal(await page.locator('#pc-session').inputValue(), identity.agent_session_id);
    assert.equal(await page.locator('#pc-provider-manual').isVisible(), false);
    await page.locator('#pc-observers').fill(observers.join(', '));
    await page.locator('#pc-open').click();
    await page.waitForFunction(() => document.querySelector('#pc-status').textContent.startsWith('Open · '));
    const message = page.locator('#pc-messages [data-sequence="5"][data-role="user"]');
    assert.match(await message.textContent(), /Run the public activity fixture/);
    const roster = page.locator('#pc-roster');
    assert.match(await roster.getByRole('listitem').filter({ hasText: identity.agent_id }).textContent(),
      /Provider · Registered session activity-fixture-session/);
    assert.match(await roster.getByRole('listitem').filter({ hasText: observers[0] }).textContent(),
      /Observer · Registered session observer-one-session/);
    assert.match(await roster.getByRole('listitem').filter({ hasText: actor.agent_id }).textContent(),
      /Latest verified message #5/);

    const input = page.locator('#pc-memory-file');
    const importTrace = async (data, expected) => {
      await input.setInputFiles({ name: 'trace.json', mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(data)) });
      await page.waitForFunction(expected => document.querySelector('#pc-memory').textContent.includes(expected), expected);
    };
    const activity = message.locator('.pc-activity');
    await importTrace(defaultTrace, 'Local export · 1 actions');
    assert.equal(await activity.count(), 0);
    await importTrace(trace, 'Local export · 1 actions');
    const legacyTrace = structuredClone(trace);
    delete legacyTrace.actions[0].activity.request_seq;
    delete legacyTrace.actions[0].activity.request_receipt_hash;
    await importTrace(legacyTrace, 'Local export · 1 actions');
    await importTrace(trace, 'Local export · 1 actions');
    const events = activity.locator('.pc-event');
    assert.deepEqual(await events.evaluateAll(nodes => nodes.map(node => node.dataset.kind)),
      ['tool-call', 'terminal', 'terminal', 'tool-result', 'terminal', 'tool-result', 'lifecycle']);
    await events.nth(3).getByRole('button', { name: 'Go to starting event 1' }).click();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.eventSequence), '1');
    await events.nth(4).getByRole('button', { name: 'Go to starting event 2' }).click();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.eventSequence), '2');
    assert.equal(await events.nth(4).locator('pre').textContent(), output);
    assert.match(await events.nth(4).locator('header').textContent(), /failed · exit 1/);
    assert.match(await events.nth(6).textContent(), /Fixture provider failed/);
    assert.equal(await events.nth(5).getByRole('button').count(), 0);
    await events.nth(3).getByText('Result', { exact: true }).click();
    const result = events.nth(3).locator('details[open] pre');
    await result.waitFor();
    assert.deepEqual(JSON.parse(await result.textContent()), publicEvents[3].result);
    assert.equal(await activity.locator('script').count(), 0);
    assert.equal(await page.evaluate(() => globalThis.activityPayloadExecuted), undefined);
    await activity.getByText('Activity JSON', { exact: true }).click();
    const raw = activity.locator(':scope > details[open] pre');
    await raw.waitFor();
    assert.deepEqual(JSON.parse(await raw.textContent()), trace.actions[0].activity);
    await activity.getByText('Activity JSON', { exact: true }).click();

    const colors = page.locator('#pc-activity-colors');
    assert.equal(await colors.isVisible(), true);
    await colors.locator('summary').click();
    await colors.locator('input[data-kind=terminal]').fill('#4b5299');
    assert.equal(await events.nth(4).evaluate(node => getComputedStyle(node).borderLeftColor), 'rgb(75, 82, 153)');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('pb.conversation.activity-colors')).terminal), '#4b5299');

    const controls = [
      ['request receipt', 'does not match a verified request', action => { action.request.receipt_hash = '3'.repeat(64); }],
      ['request sequence', 'does not match a verified request', action => { action.request.seq++; }],
      ['provider session', 'does not match a verified request', action => { action.activity.agent_session_id += '-other'; }],
      ['activity request', 'does not match a verified request', action => { action.activity.request_hash = '4'.repeat(64); }],
      ['activity receipt', 'does not match a verified request', action => { action.activity.request_receipt_hash = '5'.repeat(64); }],
      ['event sequence', 'sequence is invalid', action => { action.activity.events[1].seq++; }],
      ['private item', 'Unknown public provider item', action => { action.activity.events[0].item_type = 'reasoning'; }],
      ['private field', 'Unexpected field', action => { action.activity.events[0].channel = 'analysis'; }],
    ];
    for (const [name, message, alter] of controls) {
      const altered = structuredClone(trace);
      alter(altered.actions[0]);
      await importTrace(altered, message);
      assert.equal(await activity.count(), 0, name);
    }
    const duplicate = structuredClone(trace);
    duplicate.actions.push(duplicate.actions[0]);
    await importTrace(duplicate, 'Duplicate provider activity');
    assert.equal(await activity.count(), 0);

    const wrongHeader = JSON.stringify({ ...JSON.parse(header), request_receipt_hash: '5'.repeat(64) });
    await writeFile(livePath, wrongHeader + '\n' + lines[0] + '\n');
    await page.getByRole('button', { name: 'Choose activity folder' }).click();
    const status = page.locator('#pc-activity-status');
    await status.getByText(/does not match a verified request/).waitFor();
    assert.equal(await activity.count(), 0);
    const refreshLive = async type => {
      if (entry === 'index.html') {
        await page.evaluate(type => window.activityFixtureObserver.callback([{ type }]), type);
      } else {
        await page.locator('#pc-refresh').click();
        await page.locator('#pc-refresh').isEnabled();
      }
    };
    const prefix = header + '\n' + lines[0] + '\n';
    await writeFile(livePath, prefix + lines[1].slice(0, 13));
    await refreshLive('modified');
    await activity.getByText('Provider activity · Live local file', { exact: true }).waitFor();
    assert.equal(await events.count(), 1);
    await activity.getByText('Activity JSON', { exact: true }).click();
    await raw.waitFor();
    const firstCard = await events.nth(0).elementHandle();
    await writeFile(livePath, mirror);
    await refreshLive('modified');
    await events.nth(6).waitFor();
    assert.equal(await events.nth(0).evaluate((node, original) => node === original, firstCard), true);
    assert.deepEqual(JSON.parse(await raw.textContent()), trace.actions[0].activity);
    await writeFile(livePath, prefix);
    if (entry === 'index.html') await refreshLive('modified');
    else await page.evaluate(() => window.dispatchEvent(new Event('pb-folder-auto-check')));
    await status.getByText(/Activity records were changed or truncated/).waitFor();
    assert.equal(await events.count(), 7);
    await page.getByRole('button', { name: 'Disconnect activity folder' }).click();
    assert.equal(await activity.count(), 0);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await installVerifier(busName + '-different');
    await page.waitForFunction(() => window.activityFixtureCalls.directoryMatch === false);
    assert.equal(await page.locator('#pc-send').isEnabled(), false);
    assert.equal(await message.count(), 0);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await installVerifier(busName, false);
    await page.locator('#pc-status').getByText('Register the provider public key for this exact session').waitFor();
    assert.equal(await page.locator('#pc-send').isEnabled(), false);
    assert.equal(await page.evaluate(() => window.activityFixtureCalls.reads), 0);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await installVerifier(busName);
    await page.waitForFunction(() => document.querySelector('#pc-status').textContent.startsWith('Restored · '));
    const resumed = await page.evaluate(() => window.activityFixtureCalls);
    assert.equal(resumed.directoryMatch, true);
    assert.equal(resumed.prepare, 0);
    assert.equal(resumed.process, 0);
    assert.equal(resumed.reads, 1);
    assert.deepEqual(resumed.checks, [[identity.agent_id, identity.agent_session_id]]);
    await message.getByText('Receipt and delivery', { exact: true }).click();
    await page.waitForFunction(receipt => document.querySelector('#pc-proof').textContent.includes(receipt), request.receipt_hash);
    await message.getByRole('button', { name: 'Reply', exact: true }).click();
    await page.locator('#pc-text').fill('Reply from the restored conversation');
    await page.locator('#pc-send').click();
    const sent = await page.evaluate(() => window.activityFixtureCalls.sent);
    assert.deepEqual(sent.observers, observers);
    assert.equal(sent.body.reply_to, request.envelope_hash);
    assert.equal(sent.body.agent_session_id, identity.agent_session_id);
    const laterId = 'registration-added-from-verifier-' + entry;
    const laterSeed = new Uint8Array(32).fill(entry === 'index.html' ? 29 : 30);
    const later = publicRegistration({ actor_id: laterId, actor_session_id: 'registered-after-open',
      actors: { [laterId]: hex(keyPairFromSeed(laterSeed).publicKey) } }, { seed: laterSeed });
    await page.evaluate(packet => window.pb_verifier.register_agent_public(packet), later);
    await page.evaluate(() => window.proof_bundle_room.open());
    await page.locator('#pc-provider-choice option').filter({ hasText: laterId }).waitFor({ state: 'attached' });
    assert.deepEqual(errors, []);
    results.push({ entry, displayedEvents: publicEvents.length, failedOutcome: true,
      links: true, nullItemLinkOmitted: true, exactJson: true, colors: true,
      registry: { selectsExactSession: true, tamperedRegistrationRejected: true,
        rosterShowsRegisteredSessions: true, refreshesOnReturn: true },
      resume: { sameDirectoryOnly: true, providerRegistrationRequired: true, noAutomaticWrites: true,
        verifiedReceipt: true, preservedRecipients: true },
      live: { trigger: entry === 'index.html' ? 'observer callback' : 'manual and verifier auto-check',
        readOnlyPicker: true, wrongReceiptRejected: true, partialLineIgnored: true,
        appendPreservesNodes: true, truncationRejected: true, disconnected: true },
      negativeControls: [...controls.map(([name]) => name), 'duplicate'] });
    await page.close();
  }
  const report = { provider_scope: 'LIVE PROVIDERS UNVERIFIED', results };
  await writeFile(join(run, 'result.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ run, ...report }, null, 2));
} finally {
  await browser.close();
}
