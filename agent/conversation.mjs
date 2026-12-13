import { loadActivity } from './provider-activity.mjs';
import { constants, closeSync, existsSync, fsyncSync, fstatSync, linkSync, mkdirSync,
  openSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { canonicalizeObject } from '../src/canonical/canonical-json.mjs';
import { randomUUID } from '../crypto/random.mjs';
import { verifyRelayIdentity } from '../src/ledger/public-ledger.mjs';
import { createEncryptionKeyBinding } from './encryption-key-binding.mjs';
import { CONVERSATION, MAX_RECORD, MAX_TEXT, decode, hash, isHash, isId, isLabel, isSequence,
  loadActor, parse, publicRegistration, readRecord, requireWire, signEnvelope,
  verifyDelivery, verifyPQCapability, verifyPQRegistration, verifyVerdict, verifyVerifier } from './conversation-wire.mjs';
import { PQ_DIALOGUE, PQ_VERIFIER_FILE } from './pq-dialogue.mjs';
import { Memory, migrateMemory, MEMORY_VERSION, recall } from './memory.mjs';

const seqName = /^(0|[1-9][0-9]*)\.json$/;
const advanced = new Set(['VERIFIED', 'RECIPIENT_UNREGISTERED', 'DECRYPT_FAILED']);
const modes = new Set(['provider-native', 'verifier-restored']);

export function loadConfig(path) {
  const c = readRecord(path).value;
  requireWire(isId(c?.conversation_id) && isId(c.actor_id) && isLabel(c.actor_session_id) &&
    isId(c.agent_id) && isLabel(c.agent_session_id) && isHash(c.verifier_pin) &&
    c.actors && typeof c.actors === 'object' && !Array.isArray(c.actors),
    'Conversation, agent, session and verifier pin are required');
  const ids = Object.keys(c.actors);
  requireWire(ids.length >= 2 && ids.length <= 64 && ids.includes(c.agent_id) &&
    ids.includes(c.actor_id) && ids.every(id => isId(id) && isHash(c.actors[id])) &&
    new Set(Object.values(c.actors)).size === ids.length,
    'Supply distinct registered Ed25519 pins for the provider and all conversation participants');
  requireWire(c.actor_id !== c.agent_id || c.actor_session_id === c.agent_session_id,
    'Provider actor must use the registered provider session');
  requireWire(c.dialogue_transport === undefined || ['historical', PQ_DIALOGUE].includes(c.dialogue_transport),
    'Unsupported dialogue transport');
  if (c.canonical) {
    requireWire(c.dialogue_transport === PQ_DIALOGUE, 'Canonical signer mode requires PQ dialogue');
    requireWire(!c.signing_seed_file, 'Canonical signer mode must not configure a signing seed file');
    requireWire(typeof c.canonical.identity === 'string' && c.canonical.identity === c.actor_id,
      'Canonical identity must equal the configured actor id');
    requireWire(typeof c.canonical.session_id === 'string' && c.canonical.session_id === c.actor_session_id,
      'Canonical session must equal the configured actor session');
    requireWire(typeof c.canonical.state_packet === 'string' && c.canonical.state_packet.length > 0,
      'Canonical state packet path is required');
    requireWire(/^[0-9a-f]{64}$/.test(c.canonical.ed25519_pub || ''),
      'Canonical Ed25519 pin must be 32-byte lowercase hex');
    requireWire(/^[0-9a-f]{64}$/.test(c.canonical.state_packet_sha256 || ''),
      'Canonical admitted state packet digest must be 32-byte lowercase hex');
    requireWire(typeof c.canonical.public_binding === 'string' && c.canonical.public_binding.length > 0,
      'Canonical public binding path is required');
    requireWire(isHash(c.canonical.public_binding_sha256), 'Canonical public binding SHA-256 pin is required');
    c.canonical.state_packet = resolve(dirname(resolve(path)), c.canonical.state_packet);
    c.canonical.public_binding = resolve(dirname(resolve(path)), c.canonical.public_binding);
  }
  const receiveFile = c.dialogue_transport === PQ_DIALOGUE ? 'mlkem_receive_key_file' : 'receive_key_file';
  const requiredPaths = c.canonical ? ['bus', 'database', receiveFile] : ['bus', 'database', 'signing_seed_file', receiveFile];
  for (const key of requiredPaths) {
    requireWire(typeof c[key] === 'string' && c[key].length > 0, 'Missing path: ' + key);
    c[key] = resolve(dirname(resolve(path)), c[key]);
  }
  c.bus = realpathSync(c.bus);
  c.recipients = ids.sort();
  if (c.public_ledger_recipients !== undefined) {
    const peers = c.public_ledger_recipients;
    requireWire(c.dialogue_transport === PQ_DIALOGUE && peers && typeof peers === 'object' && !Array.isArray(peers),
      'Public ledger recipient pins require the ML-KEM dialogue profile');
    c.ledger_receive_keys = Object.create(null);
    for (const [id, selection] of Object.entries(peers)) {
      requireWire(Object.hasOwn(c.actors, id) && isHash(selection?.checkpoint_sha256) &&
        typeof selection.identity_proof === 'string' && selection.identity_proof.length &&
        typeof selection.trust === 'string' && selection.trust.length,
        'Invalid public ledger recipient pin for ' + id);
      const proof = readRecord(resolve(dirname(resolve(path)), selection.identity_proof)).value;
      const trust = readRecord(resolve(dirname(resolve(path)), selection.trust)).value;
      const verified = verifyRelayIdentity(proof, trust, { recipient: id, checkpointSha256: selection.checkpoint_sha256 });
      requireWire(proof.entry.record.body.ed25519_public_hex === c.actors[id],
        'Public ledger signing key differs from the dialogue registration pin for ' + id);
      c.ledger_receive_keys[id] = verified.public_key_hex;
    }
  } else {
    delete c.ledger_receive_keys;
  }
  if (c.provider !== undefined) {
    const p = c.provider;
    requireWire(c.agent_id === c.actor_id && isLabel(p?.name) && modes.has(p.mode) &&
      Array.isArray(p.argv) && p.argv.length > 0 &&
      p.argv.every(arg => typeof arg === 'string' && !arg.includes('\0')) && !!p.argv[0],
      'Provider configuration requires the provider actor, name, mode and a local command argv');
    requireWire(p.conversation_ref === undefined || (p.mode === 'provider-native' && isLabel(p.conversation_ref)),
      'A provider conversation reference must belong to native mode');
    if (p.activity_export_dir !== undefined) {
      requireWire(typeof p.activity_export_dir === 'string' && p.activity_export_dir.length > 0,
        'Activity export requires a local directory');
      p.activity_export_dir = realpathSync(resolve(dirname(resolve(path)), p.activity_export_dir));
      requireWire(p.activity_export_dir !== c.bus && !p.activity_export_dir.startsWith(c.bus + sep) &&
        !c.bus.startsWith(p.activity_export_dir + sep), 'Activity export directory must be separate from the verifier bus');
    }
  }
  return c;
}

function openDatabase(path) {
  const fd = openSync(path, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW, 0o600);
  try {
    const st = fstatSync(fd);
    requireWire(st.isFile() && (st.mode & 0o077) === 0, 'Conversation database must be a private regular file');
  } finally {
    closeSync(fd);
  }
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout = 90000; PRAGMA synchronous = FULL;');
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (version === MEMORY_VERSION) return db;
    requireWire(version === 0 || version === 1, 'Unsupported conversation database version');
    if (version === 0) transaction(db, () => db.exec(`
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
    `));
    // Additive migration only: memory tables are created, no existing row is rewritten.
    transaction(db, () => migrateMemory(db));
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function transaction(db, run) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function putNew(path, bytes) {
  if (existsSync(path)) {
    requireWire(readRecord(path).source.equals(bytes), 'Outbox path contains different bytes');
    return;
  }
  const stage = path + '.' + randomUUID() + '.staged';
  const fd = openSync(stage, 'wx', 0o600);
  try {
    writeFileSync(fd, bytes);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  try {
    linkSync(stage, path);
  } catch (error) {
    if (error.code !== 'EEXIST' || !readRecord(path).source.equals(bytes)) throw error;
  }
  const directory = openSync(dirname(path), 'r');
  try {
    fsyncSync(directory);
  } finally {
    closeSync(directory);
  }
}

function makeBody(c, role, text, reply_to, continuation) {
  const body = { schema: CONVERSATION, conversation_id: c.conversation_id,
    agent_id: c.agent_id, agent_session_id: c.agent_session_id, role, text, reply_to, continuation };
  requireWire(validBody(body), 'Invalid conversation text, reply linkage or continuation metadata');
  canonicalizeObject(body);
  return body;
}

function validBody(body) {
  if (typeof body.text !== 'string' || !body.text.length || Buffer.byteLength(body.text) > MAX_TEXT ||
    (body.reply_to !== null && !isHash(body.reply_to))) return false;
  if (body.role === 'user') return body.continuation === null;
  const info = body.continuation;
  return body.role === 'assistant' && isHash(body.reply_to) && !!info && isLabel(info.provider) &&
    modes.has(info.mode) && (info.mode === 'provider-native' ? isLabel(info.conversation_ref) :
      info.conversation_ref === null || isLabel(info.conversation_ref));
}

function turnOf(row) {
  return { ...JSON.parse(row.body), seq: row.seq, envelope_hash: row.envelope_hash,
    receipt_hash: row.receipt_hash, sender: row.sender, recipients: JSON.parse(row.recipients) };
}

export class Conversation {
  constructor(configPath) {
    this.config = loadConfig(configPath);
    this.actor = loadActor(this.config);
    const c = this.config;
    try {
      this.verifier = readRecord(join(c.bus, 'verifier.json')).value;
      verifyVerifier(this.verifier, c.verifier_pin);
      if (c.dialogue_transport === PQ_DIALOGUE) this.verifierPQKey = this.negotiatedVerifier();
      this.db = openDatabase(c.database);
      const binding = hash({ bus: c.bus, conversation: c.conversation_id, agent: c.agent_id,
        agent_session: c.agent_session_id, actor: c.actor_id, actor_session: c.actor_session_id,
        actors: c.actors, verifier_pin: c.verifier_pin, receive_key: this.actor.receivePublic,
        ...(this.verifierPQKey ? { dialogue_transport: PQ_DIALOGUE, verifier_key: this.verifierPQKey } : {}),
        ...(c.ledger_receive_keys ? { public_ledger_receive_keys: c.ledger_receive_keys } : {}) });
      const stored = this.db.prepare('SELECT digest FROM binding WHERE id = 1');
      if (!stored.get()) this.db.prepare('INSERT OR IGNORE INTO binding VALUES (1, ?)').run(binding);
      requireWire(stored.get().digest === binding,
        'Conversation database belongs to a different actor, registration set or bus');
      this.memory = new Memory(this.db, { agentId: c.agent_id, agentSessionId: c.agent_session_id,
        conversationId: c.conversation_id });
    } catch (error) {
      this.close();
      throw error;
    }
  }

  close() {
    if (this.actor?.seed) this.actor.seed.fill(0);
    this.actor?.receiveKey.fill(0);
    this.db?.close();
  }

  negotiatedVerifier() {
    const path = join(this.config.bus, PQ_VERIFIER_FILE);
    requireWire(existsSync(path), 'Missing signed verifier ML-KEM dialogue capability');
    return verifyPQCapability(this.verifier, readRecord(path).value, this.config.verifier_pin);
  }

  checkPeerProfiles() {
    const c = this.config;
    requireWire(this.negotiatedVerifier() === this.verifierPQKey, 'Verifier ML-KEM receive key changed');
    for (const id of c.recipients) {
      const path = join(c.bus, 'dialogue-registry-v2', id + '.json');
      requireWire(existsSync(path), 'Missing ML-KEM dialogue registration for ' + id);
      const expectedSession = id === c.actor_id ? c.actor_session_id :
        id === c.agent_id ? c.agent_session_id : undefined;
      const key = verifyPQRegistration(readRecord(path).value, id, c.actors[id], expectedSession);
      requireWire(id !== c.actor_id || key === this.actor.receivePublic,
        'Local ML-KEM secret differs from the registered dialogue receive key');
      requireWire(!c.ledger_receive_keys?.[id] || c.ledger_receive_keys[id] === key,
        'Registered ML-KEM receive key differs from the pinned public ledger identity for ' + id);
    }
  }

  note(seq, issue) {
    this.db.prepare('INSERT INTO observations VALUES (?, ?)').run(seq, issue);
  }

  importTurn(verdict, receiptHash, record, body) {
    const c = this.config;
    if (body?.schema !== CONVERSATION || body.conversation_id !== c.conversation_id) return;
    const previous = body.reply_to && this.db.prepare('SELECT body FROM turns WHERE envelope_hash = ?')
      .get(body.reply_to);
    const priorRole = previous && JSON.parse(previous.body).role;
    const matchesRole = (verdict.from === c.agent_id) === (body.role === 'assistant');
    if (body.agent_id !== c.agent_id || body.agent_session_id !== c.agent_session_id ||
      !matchesRole || !validBody(body) || hash([...verdict.to].sort()) !== hash(c.recipients) ||
      (body.reply_to && (!previous || (body.role === 'assistant' && priorRole !== 'user')))) {
      this.note(verdict.seq, 'Conversation participants, role, payload or reply linkage is invalid');
      return;
    }
    if (body.role === 'assistant' && this.db.prepare(
      "SELECT 1 FROM turns WHERE json_extract(body, '$.role') = 'assistant' AND json_extract(body, '$.reply_to') = ?"
    ).get(body.reply_to)) {
      this.note(verdict.seq, 'Provider reply already recorded for this request');
      return;
    }
    this.db.prepare('INSERT INTO turns VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(verdict.seq, verdict.envelope_hash, receiptHash, verdict.from,
        JSON.stringify(verdict.to), JSON.stringify(body), record.source);
    // A returning message is attached to the action that requested it; the action row is not edited.
    if (body.role === 'assistant' && body.reply_to)
      this.memory.linkReply(body.reply_to, { envelopeHash: verdict.envelope_hash, seq: verdict.seq,
        receiptHash });
  }

  importReceipt(seq, prev) {
    const c = this.config;
    const { source, value: verdict } = readRecord(join(c.bus, 'verdicts', seq + '.json'));
    verifyVerdict(this.verifier, verdict, seq, prev);
    const receiptHash = hash(verdict);
    const route = verdict.relay.find(entry => entry.recipient === c.actor_id);
    const activePQ = c.dialogue_transport === PQ_DIALOGUE;
    const pqReceipt = verdict.dialogue_transport === PQ_DIALOGUE;
    if (Object.hasOwn(c.actors, verdict.from) && route?.status === 'delivered' && activePQ !== pqReceipt) {
      this.note(seq, 'Delivery belongs to a different dialogue transport profile');
    } else if (Object.hasOwn(c.actors, verdict.from) && route?.status === 'delivered') {
      const path = join(c.bus, 'inbox', c.actor_id, seq + '.json');
      requireWire(route.file === 'inbox/' + c.actor_id + '/' + seq + '.json', 'Invalid signed delivery locator');
      if (!existsSync(path)) return false;
      const record = readRecord(path);
      const body = verifyDelivery(c, this.actor, verdict, record.value, route, this.verifierPQKey);
      for (const recipientRoute of verdict.relay) {
        const pinned = c.ledger_receive_keys?.[recipientRoute.recipient];
        requireWire(!pinned || recipientRoute.enc_pubkey === pinned, 'Receipt differs from a pinned public ledger receive key');
      }
      this.importTurn(verdict, receiptHash, record, body);
    } else if (Object.hasOwn(c.actors, verdict.from) && route?.status === 'held') {
      this.note(seq, 'Verifier held this delivery pending a valid receive-key binding');
    }
    if (verdict.from === c.actor_id && advanced.has(verdict.outcome)) {
      requireWire(isSequence(verdict.envelope_seq), 'Invalid actor position in verdict');
      this.db.prepare('INSERT OR REPLACE INTO actor_head VALUES (1, ?, ?)')
        .run(verdict.envelope_seq, verdict.envelope_hash);
    }
    this.db.prepare('UPDATE outgoing SET verdict_seq = ?, outcome = ? WHERE envelope_hash = ?')
      .run(seq, verdict.outcome, verdict.envelope_hash);
    this.db.prepare('INSERT INTO receipts VALUES (?, ?, ?)').run(seq, receiptHash, source);
    return true;
  }

  stageOutgoing() {
    const pending = this.db.prepare('SELECT * FROM outgoing WHERE verdict_seq IS NULL ORDER BY id LIMIT 1').get();
    if (!pending) return pending;
    if (this.verifierPQKey) this.checkPeerProfiles();
    if (pending.envelope) return pending;
    const tip = this.db.prepare('SELECT seq, hash FROM actor_head WHERE id = 1').get();
    const envelope = signEnvelope(this.config, this.actor, this.verifier, JSON.parse(pending.body),
      this.config.recipients, tip ? tip.seq + 1 : 0, tip?.hash ?? 'genesis', this.verifierPQKey);
    const envelopeHash = hash(envelope);
    const bytes = canonicalizeObject(envelope);
    this.db.prepare('UPDATE outgoing SET envelope = ?, envelope_hash = ? WHERE id = ?')
      .run(bytes, envelopeHash, pending.id);
    return { id: pending.id, envelope_hash: envelopeHash, envelope: bytes };
  }

  sync({ publish = true } = {}) {
    const c = this.config;
    requireWire(!publish || c.dialogue_transport !== 'historical', 'Historical dialogue verification is read-only');
    const synced = transaction(this.db, () => {
      const folder = join(c.bus, 'verdicts');
      const tip = this.db.prepare('SELECT seq, hash FROM receipts ORDER BY seq DESC LIMIT 1').get();
      const last = tip?.seq ?? -1;
      let previous = tip?.hash ?? 'genesis';
      let seq = last + 1;
      let blocked = null;
      const names = existsSync(folder) ? readdirSync(folder) : [];
      const available = names.filter(name => seqName.test(name)).map(name => Number(name.slice(0, -5)))
        .filter(isSequence).filter(n => n >= seq).sort((a, b) => a - b);
      for (const next of available) {
        if (next !== seq || !this.importReceipt(seq, previous)) {
          blocked = seq;
          break;
        }
        previous = this.db.prepare('SELECT hash FROM receipts WHERE seq = ?').get(seq).hash;
        seq++;
      }
      return { through: seq - 1, imported: seq - 1 - last, blocked,
        pending: blocked === null && publish ? this.stageOutgoing() : null };
    });
    const { pending, ...position } = synced;
    if (pending) {
      const outbox = join(c.bus, 'outbox');
      mkdirSync(outbox, { recursive: true, mode: 0o700 });
      const path = join(outbox, pending.envelope_hash + '.json');
      putNew(path, pending.envelope);
      return { ...position, awaiting_verdict: pending.envelope_hash };
    }
    return { ...position, awaiting_verdict: null };
  }

  queueUser(text, replyTo = null) {
    const c = this.config;
    requireWire(c.dialogue_transport !== 'historical', 'Historical dialogue verification is read-only');
    requireWire(c.actor_id !== c.agent_id, 'Use a conversation participant to submit a user turn');
    return transaction(this.db, () => {
      if (replyTo) requireWire(this.db.prepare('SELECT 1 FROM turns WHERE envelope_hash = ?').get(replyTo),
        'Requested reply target is not present in verified local history');
      const body = makeBody(c, 'user', text, replyTo, null);
      return Number(this.db.prepare('INSERT INTO outgoing (body) VALUES (?)').run(JSON.stringify(body)).lastInsertRowid);
    });
  }

  history() {
    return {
      turns: this.db.prepare('SELECT * FROM turns ORDER BY seq').all().map(turnOf),
      observations: this.db.prepare('SELECT * FROM observations ORDER BY seq').all(),
      outgoing: this.db.prepare('SELECT id, envelope_hash, verdict_seq, outcome FROM outgoing ORDER BY id').all(),
      provider_calls: this.db.prepare('SELECT * FROM provider_calls ORDER BY rowid').all(),
    };
  }

  memoryTrace(options) {
    return this.memory.exportTrace(options);
  }

  memorySummary() {
    return this.memory.summary();
  }

  prepareProvider() {
    const position = this.sync();
    if (position.blocked !== null || position.awaiting_verdict) return { state: 'waiting-for-verifier', ...position };
    return transaction(this.db, () => {
      const active = this.db.prepare("SELECT request_hash FROM provider_calls WHERE state = 'running'").get();
      if (active) return { state: 'provider-outcome-unresolved', ...active };
      const provider = this.config.provider;
      const turns = this.history().turns;
      const users = turns.filter(turn => turn.role === 'user');
      const replies = new Map(turns.filter(turn => turn.role === 'assistant').map(turn => [turn.reply_to, turn]));
      const index = users.findIndex(turn => !replies.has(turn.envelope_hash));
      if (index < 0) return { state: 'idle' };
      const request = users[index];
      if (this.db.prepare('SELECT 1 FROM provider_calls WHERE request_hash = ?').get(request.envelope_hash)) {
        return { state: 'provider-reply-unresolved', request_hash: request.envelope_hash };
      }
      // Prior completed calls belong to context even when their reply received a verdict after
      // this input. The set is bounded and traced by the memory layer; see agent/memory.mjs.
      const retrieval = recall(this.db, { agentId: this.config.agent_id,
        agentSessionId: this.config.agent_session_id, requestHash: request.envelope_hash });
      const context = retrieval.context;
      const previous = context.filter(turn => turn.role === 'assistant').at(-1)?.continuation;
      if (previous) requireWire(previous.provider === provider.name && previous.mode === provider.mode,
        'Provider or continuation mode differs from verified conversation history');
      this.db.prepare("INSERT INTO provider_calls VALUES (?, 'running')").run(request.envelope_hash);
      const action = this.memory.recordAction({ request, retrieval, provider: provider.name,
        mode: provider.mode,
        conversationRef: previous?.conversation_ref ?? provider.conversation_ref ?? null,
        context });
      return { state: 'ready', request, context, action_id: action.action_id,
        retrieval: { admitted: retrieval.admitted, rejected: retrieval.rejected,
          bytes: retrieval.bytes, truncated: retrieval.truncated },
        conversation_ref: previous?.conversation_ref ??
        this.config.provider.conversation_ref ?? null };
    });
  }

  runProvider() {
    const c = this.config;
    requireWire(c.provider, 'Configure the local provider adapter on the registered provider actor');
    if (this.verifierPQKey) this.checkPeerProfiles();
    const job = this.prepareProvider();
    if (job.state !== 'ready') return job;
    if (job.action_id) this.memory.recordEvent(job.action_id, 'dispatched',
      { provider: c.provider.name, mode: c.provider.mode, context_bytes: job.retrieval.bytes });
    const input = JSON.stringify({ schema: CONVERSATION, conversation_id: c.conversation_id,
      agent_id: c.agent_id, agent_session_id: c.agent_session_id,
      mode: c.provider.mode, conversation_ref: job.conversation_ref,
      ...(c.provider.activity_export_dir ? { activity_export_dir: c.provider.activity_export_dir } : {}),
      request: job.request, context: job.context });
    requireWire(Buffer.byteLength(input) <= MAX_RECORD, 'Verified provider context exceeds the adapter input limit');
    const [command, ...args] = c.provider.argv;
    let result;
    try {
      const timeoutMs = c.provider.timeout_ms ?? 180000;
      requireWire(Number.isSafeInteger(timeoutMs) && timeoutMs >= 1000 && timeoutMs <= 960000, 'Provider timeout_ms must be 1000..960000');
      const child = spawnSync(command, args, { input, timeout: timeoutMs, maxBuffer: MAX_RECORD });
      if (child.stdout?.length) {
        result = parse(child.stdout);
        if (result.activity) {
          loadActivity(result.activity, { conversation_id: c.conversation_id, agent_id: c.agent_id,
            agent_session_id: c.agent_session_id, request_hash: job.request.envelope_hash });
          if (job.action_id) this.memory.recordEvent(job.action_id, 'provider_activity', result.activity);
        }
      }
      requireWire(!child.error && child.status === 0,
        'Provider outcome unresolved. Adapter failed or timed out; the request remains claimed');
      requireWire(result?.mode === c.provider.mode && result.provider === c.provider.name &&
        (result.mode !== 'provider-native' || job.conversation_ref === null ||
          result.conversation_ref === job.conversation_ref),
        'Provider outcome unresolved. Adapter continuation does not match the configured or resumed session');
    } catch (error) {
      // The unresolved outcome stays claimed in provider_calls; the trace records why.
      if (job.action_id) this.memory.recordEvent(job.action_id, 'failed',
        { message: String(error?.message ?? error).slice(0, 200) });
      throw error;
    }
    const reply = makeBody(c, 'assistant', result.text, job.request.envelope_hash,
      { mode: result.mode, provider: result.provider, conversation_ref: result.conversation_ref });
    transaction(this.db, () => {
      this.db.prepare('INSERT INTO outgoing (body) VALUES (?)').run(JSON.stringify(reply));
      this.db.prepare("UPDATE provider_calls SET state = 'produced' WHERE request_hash = ?").run(job.request.envelope_hash);
      if (job.action_id) this.memory.recordEvent(job.action_id, 'replied',
        { provider: result.provider, mode: result.mode, conversation_ref: result.conversation_ref,
          reply_to: job.request.envelope_hash });
    });
    return { state: 'provider-reply-queued', reply_to: job.request.envelope_hash, ...this.sync() };
  }
}

async function stdinText() {
  const parts = [];
  let bytes = 0;
  for await (const part of process.stdin) {
    bytes += part.length;
    requireWire(bytes <= MAX_TEXT, 'Conversation text exceeds the input limit');
    parts.push(part);
  }
  return decode(Buffer.concat(parts));
}

const usage = 'Usage: proofbundle conversation send|sync|history|run|watch|memory|registration|receive-key --config FILE [--reply-to ENVELOPE_HASH] [--include-text] [--include-activity] [--out PATH]';

export async function main(args) {
  if (args.length === 0 || (args.length === 1 && args[0] === 'help')) {
    console.log(usage);
    return 0;
  }
  const [command, option, file, replyOption, reply] = args;
  if (command === 'memory') {
    // Read-only projection of the local per-agent trace. Nothing here writes to the bus.
    requireWire(option === '--config' && typeof file === 'string' && file.length > 0, usage);
    const options = {};
    const flags = args.slice(3);
    for (let i = 0; i < flags.length; i++) {
      const flag = flags[i];
      if (flag === '--include-text' || flag === '--include-activity') {
        requireWire(!(flag in options), usage);
        options[flag] = true;
      } else if (flag === '--out') {
        const target = flags[i + 1];
        requireWire(!('--out' in options) && typeof target === 'string' && target.length > 0, usage);
        options['--out'] = target;
        i++;
      } else requireWire(false, usage);
    }
    const project = new Conversation(file);
    try {
      const trace = project.memoryTrace({ includeText: '--include-text' in options, includeActivity: '--include-activity' in options });
      const text = JSON.stringify(trace, null, 2) + '\n';
      if (options['--out']) {
        writeFileSync(options['--out'], text, { flag: 'wx', mode: 0o600 });
        console.log(JSON.stringify({ written: options['--out'], actions: trace.actions.length,
          summary: project.memorySummary() }));
      } else {
        process.stdout.write(text);
      }
      return 0;
    } finally {
      project.close();
    }
  }
  requireWire(option === '--config' && file && (args.length === 3 ||
    (args.length === 5 && command === 'send' && replyOption === '--reply-to' && isHash(reply))), usage);
  if (command === 'registration' || command === 'receive-key') {
    const config = loadConfig(file);
    const actor = loadActor(config);
    try {
      requireWire(config.dialogue_transport !== 'historical', 'Historical dialogue verification is read-only');
      const record = command === 'registration' || config.dialogue_transport === PQ_DIALOGUE ?
        publicRegistration(config, actor) :
        createEncryptionKeyBinding({ agentId: config.actor_id, sessionId: config.actor_session_id,
          ed25519Seed: actor.seed, x25519Private: actor.receiveKey,
          registeredEd25519PublicHex: config.actors[config.actor_id] });
      console.log(JSON.stringify(record));
      return 0;
    } finally {
      if (actor.seed) actor.seed.fill(0);
      actor.receiveKey.fill(0);
    }
  }
  requireWire(['send', 'sync', 'history', 'run', 'watch'].includes(command), usage);
  const session = new Conversation(file);
  try {
    requireWire(session.config.dialogue_transport !== 'historical' || command === 'history',
      'Historical dialogue verification is read-only');
    const text = command === 'send' ? await stdinText() : null;
    if (command === 'send' && session.verifierPQKey) session.checkPeerProfiles();
    if (command === 'watch') {
      // Each pass uses the same signed delivery, sequence and single-provider claim checks as run.
      let previous = '';
      let stopping = false;
      const stop = () => { stopping = true; };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
      try {
        while (!stopping) {
          const result = session.runProvider();
          const status = JSON.stringify(result);
          if (status !== previous) console.log(status);
          if (result.state.endsWith('-unresolved')) return 1;
          previous = status;
          if (!stopping) await new Promise(resolve => setTimeout(resolve, 1500));
        }
        return 0;
      } finally {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
      }
    }
    let result;
    if (command === 'run') {
      result = session.runProvider();
    } else {
      const position = session.sync({ publish: command === 'sync' });
      if (command === 'send') {
        const id = session.queueUser(text, reply ?? null);
        const updated = session.sync();
        const submitted = session.history().outgoing.find(row => row.id === id);
        result = { ...updated, submission: submitted, retained: true };
      } else {
        result = command === 'history' ? { ...position, ...session.history() } : position;
      }
    }
    console.log(JSON.stringify(result, null, 2));
    return result.state?.endsWith('-unresolved') ? 1 : 0;
  } finally {
    session.close();
  }
}
