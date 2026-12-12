// Per-agent memory and trace: admission, bounds, idempotent replay, append-only links.
//
// The core tables below are the v1 schema from agent/conversation.mjs, created here
// because openDatabase() is not exported. If that schema changes, this fixture has to
// change with it -- that coupling is deliberate and visible rather than hidden behind a
// mock of the conversation layer.
//
// The fixture database is in-memory on purpose. On 2026-12-09 this worktree's path
// (/mnt/pb-work/agent-tmp -> /media/falsealias/GCS-BUCKET1/AGENT-TMP on /dev/sda5,
// rotational, load average 23+ while four lanes wrote Chrome profiles to the same
// volume) made a synchronous=FULL two-statement migration take longer than a 20 s
// timeout, which says nothing about this module. Durability of the real database is
// conversation.mjs's concern (PRAGMA synchronous = FULL, busy_timeout 90 s); these tests
// are about admission, bounds, idempotency and the export contract.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, appendFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createActivity, loadActivity, publicActivity } from '../../agent/provider-activity.mjs';
import { DatabaseSync } from 'node:sqlite';
import { Conversation } from '../../agent/conversation.mjs';
import { Memory, MEMORY_SCHEMA, MEMORY_VERSION, migrateMemory, recall } from '../../agent/memory.mjs';

const CORE_V1 = `
  CREATE TABLE IF NOT EXISTS binding (id INTEGER PRIMARY KEY CHECK(id = 1), digest TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS receipts (seq INTEGER PRIMARY KEY, hash TEXT NOT NULL, original BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS actor_head (id INTEGER PRIMARY KEY CHECK(id = 1), seq INTEGER NOT NULL, hash TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS turns (
    seq INTEGER PRIMARY KEY, envelope_hash TEXT UNIQUE NOT NULL, receipt_hash TEXT NOT NULL,
    sender TEXT NOT NULL, recipients TEXT NOT NULL, body TEXT NOT NULL, delivery BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS observations (seq INTEGER PRIMARY KEY, issue TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS outgoing (
    id INTEGER PRIMARY KEY, body TEXT NOT NULL, envelope BLOB, envelope_hash TEXT UNIQUE,
    verdict_seq INTEGER, outcome TEXT
  );
  CREATE TABLE IF NOT EXISTS provider_calls (request_hash TEXT PRIMARY KEY, state TEXT NOT NULL);
  PRAGMA user_version = 1;
`;

const hex64 = n => n.toString(16).padStart(64, '0');
const AGENT = 'memory-fixture-provider';
const SESSION = 'memory-fixture-session';
const ROOM = 'memory-fixture-room';

// Builds a v1 database, then a conversation of `exchanges` user/assistant pairs, exactly
// the rows importReceipt/importTurn write for verified deliveries.
function fixture({ exchanges = 3, withReceipts = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(CORE_V1);
  migrateMemory(db);
  const put = db.prepare('INSERT INTO turns VALUES (?, ?, ?, ?, ?, ?, ?)');
  const receipt = db.prepare('INSERT OR REPLACE INTO receipts VALUES (?, ?, ?)');
  for (let i = 0; i < exchanges; i++) {
    const userSeq = i * 2, replySeq = i * 2 + 1;
    const userHash = hex64(userSeq + 1), replyHash = hex64(replySeq + 1);
    if (withReceipts) {
      receipt.run(userSeq, hex64(userSeq + 100), Buffer.from('verdict-' + userSeq));
      receipt.run(replySeq, hex64(replySeq + 100), Buffer.from('verdict-' + replySeq));
    }
    put.run(userSeq, userHash, hex64(userSeq + 100), 'fixture-cli', JSON.stringify([AGENT, 'fixture-cli']),
      JSON.stringify({ schema: 'PB-CONVERSATION-1', conversation_id: ROOM, agent_id: AGENT,
        agent_session_id: SESSION, role: 'user', text: 'question ' + i, reply_to: null,
        continuation: null }), Buffer.from('delivery-' + userSeq));
    put.run(replySeq, replyHash, hex64(replySeq + 100), AGENT, JSON.stringify([AGENT, 'fixture-cli']),
      JSON.stringify({ schema: 'PB-CONVERSATION-1', conversation_id: ROOM, agent_id: AGENT,
        agent_session_id: SESSION, role: 'assistant', text: 'answer ' + i, reply_to: userHash,
        continuation: { mode: 'verifier-restored', provider: 'fixture-provider', conversation_ref: null } }),
      Buffer.from('delivery-' + replySeq));
  }
  return { db, userHash: n => hex64(n * 2 + 1), replyHash: n => hex64(n * 2 + 2) };
}

// Records one action with its retrieval trace, the way prepareProvider does.
function actionFor(db, { requestSeq = 1, withDispatch = false } = {}) {
  const memory = new Memory(db, { agentId: AGENT, agentSessionId: SESSION, conversationId: ROOM });
  const request = { envelope_hash: hex64(requestSeq * 2 + 1), seq: requestSeq * 2,
    receipt_hash: hex64(requestSeq * 2 + 101) };
  const retrieval = recall(db, { agentId: AGENT, agentSessionId: SESSION,
    requestHash: request.envelope_hash });
  const { action_id } = memory.recordAction({ request, retrieval, provider: 'fixture-provider',
    mode: 'verifier-restored', conversationRef: null, context: retrieval.context });
  if (withDispatch) memory.recordEvent(action_id, 'dispatched',
    { provider: 'fixture-provider', mode: 'verifier-restored', context_bytes: retrieval.bytes });
  return { memory, request, retrieval, action_id };
}

test('migration stamps a v1 database to the memory version and keeps its rows', () => {
  const { db } = fixture({ exchanges: 2 });
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, MEMORY_VERSION);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM turns').get().n, 4);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(r => r.name);
  for (const table of ['memory_actions', 'memory_items', 'memory_events', 'memory_links'])
    assert.ok(tables.includes(table), 'missing ' + table);
  migrateMemory(db); // second run is a no-op, not an error
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM turns').get().n, 4);
});

test('recall pairs completed exchanges chronologically and excludes the current request', () => {
  const { db, userHash } = fixture({ exchanges: 3 });
  const result = recall(db, { agentId: AGENT, agentSessionId: SESSION, requestHash: userHash(2) });
  assert.deepEqual(result.context.map(turn => turn.seq), [0, 1, 2, 3]);
  assert.deepEqual(result.context.map(turn => turn.role), ['user', 'assistant', 'user', 'assistant']);
  assert.deepEqual(result.context.map(turn => turn.text), ['question 0', 'answer 0', 'question 1', 'answer 1']);
  assert.equal(result.admitted, 4);
  assert.equal(result.truncated, false);
  assert.ok(result.bytes > 0);
  const scoreOf = seq => result.items.find(item => item.source_seq === seq).score;
  assert.ok(scoreOf(2) > scoreOf(0), 'newest exchange must score highest');
  for (const item of result.items) assert.match(item.text_sha256, /^[0-9a-f]{64}$/);
});

test('recall stops at the item and byte bounds and says that it clipped', () => {
  const { db, userHash } = fixture({ exchanges: 3 });
  const byItems = recall(db, { agentId: AGENT, agentSessionId: SESSION, requestHash: userHash(2),
    maxItems: 2 });
  assert.deepEqual(byItems.context.map(turn => turn.seq), [2, 3]);
  assert.equal(byItems.admitted, 2);
  assert.equal(byItems.truncated, true);

  const byBytes = recall(db, { agentId: AGENT, agentSessionId: SESSION, requestHash: userHash(2),
    maxBytes: 1 });
  assert.equal(byBytes.admitted, 0);
  assert.equal(byBytes.truncated, true);
  assert.deepEqual(byBytes.context, []);

  const clamped = recall(db, { agentId: AGENT, agentSessionId: SESSION, requestHash: userHash(2),
    maxItems: 10000, maxBytes: 100000000 });
  assert.equal(clamped.max_items, 16);
  assert.equal(clamped.max_bytes, 48 * 1024);
});

test('a turn without a stored verifier receipt is never admitted, and holds are counted', () => {
  const { db, userHash } = fixture({ exchanges: 1, withReceipts: false });
  const result = recall(db, { agentId: AGENT, agentSessionId: SESSION, requestHash: userHash(0) });
  assert.equal(result.admitted, 0, 'unreceived turns must not reach a provider');
  db.prepare('INSERT INTO observations VALUES (?, ?)').run(0, 'held delivery');
  const after = recall(db, { agentId: AGENT, agentSessionId: SESSION, requestHash: userHash(0) });
  assert.equal(after.rejected, 1);
  assert.equal(after.admitted, 0);
});

test('one action per request, replay appends an event and never a second action row', () => {
  const { db } = fixture({ exchanges: 2 });
  const { memory, request, retrieval, action_id } = actionFor(db);
  const again = memory.recordAction({ request, retrieval, provider: 'fixture-provider',
    mode: 'verifier-restored', conversationRef: null, context: retrieval.context });
  assert.equal(again.replayed, true);
  assert.equal(again.action_id, action_id);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM memory_actions').get().n, 1);
  const kinds = db.prepare('SELECT kind FROM memory_events ORDER BY event_id').all().map(r => r.kind);
  assert.deepEqual(kinds, ['recalled', 'replay']);
});

test('a returned message links to its action without editing any row', () => {
  const { db, replyHash } = fixture({ exchanges: 2 });
  const { memory, request, action_id } = actionFor(db);
  const before = db.prepare('SELECT * FROM memory_actions WHERE action_id = ?').get(action_id);
  assert.equal(memory.linkReply(request.envelope_hash,
    { envelopeHash: replyHash(1), seq: 3, receiptHash: hex64(103) }), action_id);
  assert.deepEqual(db.prepare('SELECT * FROM memory_actions WHERE action_id = ?').get(action_id), before,
    'the action row must be byte-identical after linking');
  assert.equal(memory.linkReply('f'.repeat(64), { envelopeHash: replyHash(0) }), null,
    'an unknown request cannot be linked');

  const action = memory.exportTrace().actions[0];
  assert.equal(action.outcome, 'replied');
  assert.deepEqual(action.reply, { envelope_hash: replyHash(1), seq: 3, receipt_hash: hex64(103) });
  assert.equal(action.receipts.request, request.receipt_hash);
  assert.equal(action.receipts.reply, hex64(103));
  assert.ok(action.events.some(event => event.kind === 'linked'));
});

test('dispatch, selected inputs and source receipts stay independently identifiable', () => {
  const { db, replyHash } = fixture({ exchanges: 2 });
  const { memory, request, retrieval, action_id } = actionFor(db, { withDispatch: true });
  memory.linkReply(request.envelope_hash,
    { envelopeHash: replyHash(1), seq: 3, receiptHash: hex64(103) });
  const action = memory.exportTrace().actions[0];

  // dispatch is a provider fact, not an inference from the inputs
  assert.equal(action.dispatch.provider, 'fixture-provider');
  assert.equal(action.dispatch.mode, 'verifier-restored');
  assert.equal(action.dispatch.context_bytes, retrieval.bytes);
  assert.match(action.dispatch.at, /^20\d\d-/);

  // inputs are the selected context, each with its own source id and receipt
  assert.deepEqual(action.inputs.map(item => item.source_seq), [0, 1]);
  assert.deepEqual(action.inputs.map(item => item.source_id),
    [retrieval.context[0].envelope_hash, retrieval.context[1].envelope_hash]);
  assert.deepEqual(action.receipts.inputs, [
    { source_seq: 0, receipt_hash: hex64(100) },
    { source_seq: 1, receipt_hash: hex64(101) },
  ]);
  assert.equal(action.action_id, action_id);
  assert.equal(action.retrieval.admitted, 2);
  assert.match(action.context_sha256, /^[0-9a-f]{64}$/);
});

test('text is withheld by default, and its provenance is stated either way', () => {
  const { db } = fixture({ exchanges: 2 });
  const { memory } = actionFor(db);
  const closed = memory.exportTrace();
  assert.equal(closed.policy.text, 'withheld-by-default');
  for (const item of closed.actions[0].inputs) {
    assert.equal('text' in item, false, 'text must be absent by default');
    assert.equal(item.text_source, 'verified-local-turn');
    assert.equal(item.text_present, true);
  }
  const open = memory.exportTrace({ includeText: true });
  assert.equal(open.policy.text, 'included-by-request');
  assert.deepEqual(open.actions[0].inputs.map(item => item.text), ['question 0', 'answer 0']);

  // an input whose source id is not a local verified turn says so instead of inventing text
  db.prepare('DELETE FROM turns WHERE seq = 0').run();
  const orphaned = memory.exportTrace({ includeText: true });
  const lost = orphaned.actions[0].inputs.find(item => item.source_seq === 0);
  assert.equal(lost.text_source, 'unavailable');
  assert.equal(lost.text_present, false);
  assert.equal('text' in lost, false);
});

test('the export carries no key material', () => {
  const { db } = fixture({ exchanges: 1 });
  const { memory } = actionFor(db, { requestSeq: 0 });
  const serialized = JSON.stringify(memory.exportTrace({ includeText: true }));
  for (const forbidden of ['seed', 'private', 'receive_key', 'signature', 'x25519'])
    assert.ok(!serialized.toLowerCase().includes(forbidden), 'export leaked ' + forbidden);
});

test('memory is scoped to one registered agent and session', () => {
  const { db } = fixture({ exchanges: 1 });
  const { memory } = actionFor(db, { requestSeq: 0 });
  const other = new Memory(db, { agentId: 'another-agent', agentSessionId: 'other-session',
    conversationId: ROOM });
  assert.equal(other.exportTrace().actions.length, 0);
  assert.equal(other.summary().actions, 0);
  assert.equal(memory.summary().actions, 1);
});

test('the module contains no update or delete statement, so a trace cannot be rewritten', () => {
  const source = readFileSync(fileURLToPath(new URL('../../agent/memory.mjs', import.meta.url)), 'utf8');
  const statements = source.replace(/--[^\n]*/g, '').toUpperCase();
  assert.ok(!/\bDELETE\s+FROM\b/.test(statements), 'memory.mjs must not delete');
  assert.ok(!/\bUPDATE\s+\w+\s+SET\b/.test(statements), 'memory.mjs must not update');
});

test('the CLI rejects an unknown memory flag instead of ignoring it', () => {
  const cli = fileURLToPath(new URL('../../cli/proofbundle-cli.mjs', import.meta.url));
  const run = args => spawnSync(process.execPath, [cli, 'conversation', ...args], { encoding: 'utf8' });
  const bad = run(['memory', '--config', '/nonexistent/config.json', '--bogus', 'x']);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr + bad.stdout, /Usage: proofbundle conversation/);
  assert.notEqual(run(['memory', '--include-text']).status, 0, 'a missing --config must fail');
});


test('public activity is attached by request only on explicit export and detects changed bytes', () => {
  const { db } = fixture();
  const { memory, request, action_id } = actionFor(db);
  const dir = mkdtempSync(join(tmpdir(), 'pb-activity-'));
  const job = { conversation_id: ROOM, agent_id: AGENT, agent_session_id: SESSION, request };
  const capture = createActivity(join(dir, 'events.jsonl'), job);
  capture.append({ type: 'item.started', item: { id: 'c1', type: 'command_execution', command: 'printf test' } });
  capture.append({ type: 'item.completed', item: { id: 'c1', type: 'command_execution', aggregated_output: 'test', exit_code: 0 } });
  capture.append({ type: 'item.completed', item: { id: 'p1', type: 'reasoning', text: 'PRIVATE' } });
  capture.close();
  const descriptor = capture.descriptor();
  memory.recordEvent(action_id, 'provider_activity', descriptor);
  assert.equal(memory.exportTrace().actions[0].activity, undefined);
  const action = memory.exportTrace({ includeActivity: true }).actions[0];
  assert.equal(action.activity.request_hash, action.request.envelope_hash);
  assert.equal(action.activity.events.length, 2);
  assert.equal(action.activity.events[1].aggregated_output, 'test');
  assert.equal(typeof action.events[0].detail, 'object');
  assert.equal(publicActivity({ type: 'item.completed', channel: 'analysis', item: { type: 'agent_message', text: 'PRIVATE' } }, 1), null);
  assert.equal(publicActivity({ type: 'unknown', text: 'PRIVATE' }, 1), null);
  assert.throws(() => loadActivity(descriptor, { ...job, request_hash: 'wrong' }), /identity mismatch/);
  appendFileSync(descriptor.path, 'changed');
  assert.throws(() => memory.exportTrace({ includeActivity: true }), /size/);
  db.close();
});


test('worker retains activity on success and adapter failure before resolving outcome', () => {
  for (const fail of [false, true]) {
    const { db } = fixture();
    const { memory, request, action_id, retrieval } = actionFor(db);
    const dir = mkdtempSync(join(tmpdir(), 'pb-worker-activity-'));
    const adapter = join(dir, 'adapter.mjs');
    writeFileSync(adapter, `
      import { readFileSync } from 'node:fs';
      import { createActivity } from ${JSON.stringify(new URL('../../agent/provider-activity.mjs', import.meta.url).href)};
      const job = JSON.parse(readFileSync(0, 'utf8'));
      const activity = createActivity(${JSON.stringify(join(dir, 'events.jsonl'))}, job);
      activity.append({type:'item.completed',item:{id:'c1',type:'command_execution',command:'false',exit_code:1,aggregated_output:'example failure'}});
      activity.close();
      console.log(JSON.stringify({ provider:'codex', mode:'provider-native', conversation_ref:'fixture-thread', text:'reply', activity:activity.descriptor() }));
      process.exitCode = ${fail ? 1 : 0};
    `);
    const worker = Object.create(Conversation.prototype);
    worker.config = { conversation_id: ROOM, agent_id: AGENT, agent_session_id: SESSION,
      provider: { name:'codex', mode:'provider-native', argv:[process.execPath,adapter] } };
    worker.db = db; worker.memory = memory;
    worker.prepareProvider = () => ({ state:'ready', action_id, request, retrieval, context:[], conversation_ref:null });
    worker.sync = () => ({});
    db.prepare("INSERT INTO provider_calls VALUES (?, 'claimed')").run(request.envelope_hash);
    if (fail) assert.throws(() => worker.runProvider(), /unresolved/);
    else assert.equal(worker.runProvider().state, 'provider-reply-queued');
    const trace = memory.exportTrace({ includeActivity:true });
    assert.equal(trace.actions[0].activity.events[0].exit_code, 1);
    assert.equal(trace.actions[0].activity.request_hash, request.envelope_hash);
    assert.equal(db.prepare('SELECT count(*) AS n FROM outgoing').get().n, fail ? 0 : 1);
    assert.equal(db.prepare('SELECT state FROM provider_calls').get().state, fail ? 'claimed' : 'produced');
    if (fail) assert.equal(trace.actions[0].outcome, 'failed');
    db.close();
  }
});
