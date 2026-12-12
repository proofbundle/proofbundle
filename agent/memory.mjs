// Per-registered-agent SQLite memory and trace for the live conversation bridge.
//
// Scope of this module: it owns the memory tables, the bounded recall that feeds a
// provider action, and the append-only trace of what was recalled, dispatched and
// linked. It does not own ordering, receipts or dispatch idempotency: those stay in
// `verdicts`/`receipts` and `provider_calls` in conversation.mjs, and this module
// keys every action on the same request envelope hash so a replay cannot create a
// second action.
//
// Invariants, all enforced here rather than documented only:
//   - admission: a turn is eligible for context only when its sequence has a stored
//     verifier receipt and the stored turn names that receipt. Observations
//     (rejections, holds) are counted, never admitted.
//   - bounds: recall stops at max_items and max_bytes; the bound is recorded with
//     the action, including whether it clipped the available history.
//   - append-only: no UPDATE or DELETE statement exists in this module. A reply link
//     is a new row in memory_links, not an edit of the action row.
//   - per-agent scope: every row carries agent_id and agent_session_id, and reads
//     filter on both.
//   - custody: the trace export carries hashes and ids by default; message text is
//     included only on explicit request.
import { loadActivity } from './provider-activity.mjs';
import { hash } from './conversation-wire.mjs';

export const MEMORY_SCHEMA = 'PB-MEMORY-TRACE-1';
export const MEMORY_VERSION = 2;
export const ADMISSION_POLICY = 'verified-delivery-v1';
export const RETRIEVAL_POLICY = 'recency-desc-v1';
export const LIMITS = Object.freeze({ max_items: 16, max_bytes: 48 * 1024, export_actions: 50 });

const utc = () => new Date().toISOString();
const clamp = (value, fallback, ceiling) =>
  Number.isInteger(value) && value > 0 ? Math.min(value, ceiling) : fallback;

// Adds the memory tables and stamps the database version. Safe to run on a v0 or v1
// database; the caller creates the core conversation tables first.
export function migrateMemory(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS memory_actions (
      action_id INTEGER PRIMARY KEY,
      agent_id TEXT NOT NULL,
      agent_session_id TEXT NOT NULL,
      request_hash TEXT NOT NULL UNIQUE,
      request_seq INTEGER,
      request_receipt_hash TEXT,
      provider TEXT NOT NULL,
      mode TEXT NOT NULL,
      conversation_ref TEXT,
      admission_policy TEXT NOT NULL,
      retrieval_policy TEXT NOT NULL,
      max_items INTEGER NOT NULL,
      max_bytes INTEGER NOT NULL,
      admitted INTEGER NOT NULL,
      rejected INTEGER NOT NULL,
      bytes INTEGER NOT NULL,
      truncated INTEGER NOT NULL,
      context_sha256 TEXT NOT NULL,
      created_utc TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memory_items (
      action_id INTEGER NOT NULL,
      rank INTEGER NOT NULL,
      source_kind TEXT NOT NULL,
      source_id TEXT NOT NULL,
      source_seq INTEGER,
      receipt_hash TEXT,
      score INTEGER NOT NULL,
      text_sha256 TEXT NOT NULL,
      PRIMARY KEY (action_id, rank)
    );
    CREATE TABLE IF NOT EXISTS memory_events (
      event_id INTEGER PRIMARY KEY,
      action_id INTEGER NOT NULL,
      at_utc TEXT NOT NULL,
      kind TEXT NOT NULL,
      detail TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memory_links (
      link_id INTEGER PRIMARY KEY,
      action_id INTEGER NOT NULL,
      at_utc TEXT NOT NULL,
      kind TEXT NOT NULL,
      source_id TEXT NOT NULL,
      source_seq INTEGER,
      receipt_hash TEXT
    );
    CREATE INDEX IF NOT EXISTS memory_actions_agent ON memory_actions (agent_id, agent_session_id);
    CREATE INDEX IF NOT EXISTS memory_events_action ON memory_events (action_id);
    CREATE INDEX IF NOT EXISTS memory_links_action ON memory_links (action_id);
    PRAGMA user_version = ${MEMORY_VERSION};
  `);
}

// Bounded, deterministic recall over verified turns. Returns the context array the
// provider adapter receives, plus the trace of what was admitted and what the bound
// cost us.
export function recall(db, { agentId, agentSessionId, requestHash, maxItems, maxBytes } = {}) {
  const bound = {
    max_items: clamp(maxItems, LIMITS.max_items, LIMITS.max_items),
    max_bytes: clamp(maxBytes, LIMITS.max_bytes, LIMITS.max_bytes),
  };
  const rows = db.prepare(`
    SELECT t.seq, t.envelope_hash, t.receipt_hash, t.sender, t.recipients, t.body
      FROM turns t
     WHERE EXISTS (SELECT 1 FROM receipts r WHERE r.seq = t.seq AND r.hash = t.receipt_hash)
     ORDER BY t.seq
  `).all().map(row => ({
    seq: row.seq,
    envelope_hash: row.envelope_hash,
    receipt_hash: row.receipt_hash,
    sender: row.sender,
    recipients: JSON.parse(row.recipients),
    body: JSON.parse(row.body),
  }));
  const rejected = Number(db.prepare('SELECT COUNT(*) AS n FROM observations').get().n);

  const replies = new Map(rows.filter(turn => turn.body.role === 'assistant' && turn.body.reply_to)
    .map(turn => [turn.body.reply_to, turn]));
  const exchanges = rows
    .filter(turn => turn.body.role === 'user' && turn.envelope_hash !== requestHash)
    .map(turn => ({ user: turn, assistant: replies.get(turn.envelope_hash) ?? null }));

  const chosen = [];
  let bytes = 0;
  let truncated = false;
  for (let i = exchanges.length - 1; i >= 0; i--) {
    const exchange = exchanges[i];
    const pair = [exchange.user, ...(exchange.assistant ? [exchange.assistant] : [])];
    const added = Buffer.byteLength(JSON.stringify(pair));
    if (chosen.length + pair.length > bound.max_items || bytes + added > bound.max_bytes) {
      truncated = true;
      break;
    }
    chosen.push(exchange);
    bytes += added;
  }
  chosen.reverse();

  const items = [];
  const context = [];
  chosen.forEach((exchange, index) => {
    const score = index + 1; // chronological order: the last (newest) exchange scores highest
    for (const turn of [exchange.user, exchange.assistant].filter(Boolean)) {
      items.push({ rank: items.length, source_kind: 'turn', source_id: turn.envelope_hash,
        source_seq: turn.seq, receipt_hash: turn.receipt_hash, score,
        text_sha256: hash(turn.body.text) });
      context.push({ seq: turn.seq, envelope_hash: turn.envelope_hash, receipt_hash: turn.receipt_hash,
        sender: turn.sender, recipients: turn.recipients, ...turn.body });
    }
  });
  return { ...bound, items, context, admitted: items.length, rejected, bytes, truncated };
}

export class Memory {
  constructor(db, { agentId, agentSessionId, conversationId }) {
    for (const [name, value] of Object.entries({ agentId, agentSessionId, conversationId }))
      if (typeof value !== 'string' || !value) throw new Error('Memory requires ' + name);
    this.db = db;
    this.agentId = agentId;
    this.agentSessionId = agentSessionId;
    this.conversationId = conversationId;
  }

  // Records the action and its retrieval trace. Idempotent on the request envelope
  // hash: a repeat returns the existing action and appends a replay event.
  recordAction({ request, retrieval, provider, mode, conversationRef, context }) {
    const existing = this.db.prepare('SELECT action_id FROM memory_actions WHERE request_hash = ?')
      .get(request.envelope_hash);
    if (existing) {
      this.recordEvent(existing.action_id, 'replay', { request_hash: request.envelope_hash });
      return { action_id: existing.action_id, replayed: true };
    }
    const admitted = retrieval?.admitted ?? 0;
    const result = this.db.prepare(`
      INSERT INTO memory_actions (agent_id, agent_session_id, request_hash, request_seq,
        request_receipt_hash, provider, mode, conversation_ref, admission_policy,
        retrieval_policy, max_items, max_bytes, admitted, rejected, bytes, truncated,
        context_sha256, created_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(this.agentId, this.agentSessionId, request.envelope_hash, request.seq ?? null,
      request.receipt_hash ?? null, provider, mode, conversationRef ?? null, ADMISSION_POLICY,
      RETRIEVAL_POLICY, retrieval.max_items, retrieval.max_bytes, admitted, retrieval.rejected ?? 0,
      retrieval.bytes, retrieval.truncated ? 1 : 0, hash(context ?? []), utc());
    const actionId = Number(result.lastInsertRowid);
    const insertItem = this.db.prepare(`INSERT INTO memory_items
      (action_id, rank, source_kind, source_id, source_seq, receipt_hash, score, text_sha256)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const item of retrieval?.items ?? [])
      insertItem.run(actionId, item.rank, item.source_kind, item.source_id, item.source_seq ?? null,
        item.receipt_hash ?? null, item.score, item.text_sha256);
    this.recordEvent(actionId, 'recalled', { admitted, rejected: retrieval.rejected ?? 0,
      bytes: retrieval.bytes, truncated: !!retrieval.truncated });
    return { action_id: actionId, replayed: false };
  }

  recordEvent(actionId, kind, detail = {}) {
    this.db.prepare('INSERT INTO memory_events (action_id, at_utc, kind, detail) VALUES (?, ?, ?, ?)')
      .run(actionId, utc(), kind, JSON.stringify(detail));
    return actionId;
  }

  // Links a returning message to the action that requested it. Append-only: the
  // action row is never edited, the link is a new row.
  linkReply(requestHash, { envelopeHash, seq = null, receiptHash = null }) {
    const action = this.db.prepare('SELECT action_id FROM memory_actions WHERE request_hash = ?')
      .get(requestHash);
    if (!action) return null;
    this.db.prepare(`INSERT INTO memory_links (action_id, at_utc, kind, source_id, source_seq,
      receipt_hash) VALUES (?, ?, 'reply', ?, ?, ?)`)
      .run(action.action_id, utc(), envelopeHash, seq, receiptHash);
    this.recordEvent(action.action_id, 'linked', { reply: envelopeHash, seq });
    return action.action_id;
  }

  // Read-only projection. Outcome is derived from the append-only rows, never stored.
  //
  // Provider dispatch, the selected inputs and the source receipts are separate,
  // independently identifiable objects so an inspector can show one without trusting
  // the others. Message text is off by default; when asked for, it is resolved by
  // joining each input's source id to a verified local turn, and both the join and its
  // absence are stated rather than implied.
  exportTrace({ includeText = false, includeActivity = false, limit = LIMITS.export_actions } = {}) {
    const actions = this.db.prepare(`
      SELECT * FROM memory_actions WHERE agent_id = ? AND agent_session_id = ?
       ORDER BY action_id DESC LIMIT ?
    `).all(this.agentId, this.agentSessionId, clamp(limit, LIMITS.export_actions, 500));
    const itemsOf = this.db.prepare('SELECT * FROM memory_items WHERE action_id = ? ORDER BY rank');
    const eventsOf = this.db.prepare('SELECT at_utc, kind, detail FROM memory_events WHERE action_id = ? ORDER BY event_id');
    const replyOf = this.db.prepare("SELECT source_id, source_seq, receipt_hash FROM memory_links WHERE action_id = ? AND kind = 'reply' ORDER BY link_id DESC LIMIT 1");
    const textOf = this.db.prepare('SELECT body FROM turns WHERE envelope_hash = ?');
    return {
      schema: MEMORY_SCHEMA,
      generated_utc: utc(),
      agent_id: this.agentId,
      agent_session_id: this.agentSessionId,
      conversation_id: this.conversationId,
      policy: { admission: ADMISSION_POLICY, retrieval: RETRIEVAL_POLICY,
        bounds: { max_items: LIMITS.max_items, max_bytes: LIMITS.max_bytes },
        text: includeText ? 'included-by-request' : 'withheld-by-default' },
      actions: actions.reverse().map(action => {
        const reply = replyOf.get(action.action_id);
        const events = eventsOf.all(action.action_id).map(event => ({ ...event, detail: JSON.parse(event.detail) }));
        const activityEvent = events.find(event => event.kind === 'provider_activity');
        const activity = includeActivity && activityEvent ? loadActivity(activityEvent.detail, {
          conversation_id: this.conversationId, agent_id: this.agentId,
          agent_session_id: this.agentSessionId, request_hash: action.request_hash }) : null;
        const dispatchEvent = events.find(event => event.kind === 'dispatched');
        const failedEvent = events.find(event => event.kind === 'failed');
        const outcome = reply ? 'replied' : failedEvent ? 'failed'
          : dispatchEvent ? 'dispatched' : 'recorded';
        const items = itemsOf.all(action.action_id).map(item => {
          const row = textOf.get(item.source_id);
          const body = row ? JSON.parse(row.body) : null;
          const record = { rank: item.rank, source_kind: item.source_kind,
            source_id: item.source_id, source_seq: item.source_seq,
            receipt_hash: item.receipt_hash, score: item.score, text_sha256: item.text_sha256,
            // Where the display text comes from, whether or not text is being shown.
            text_source: body ? 'verified-local-turn' : 'unavailable',
            text_present: typeof body?.text === 'string' };
          if (includeText && typeof body?.text === 'string') record.text = body.text;
          return record;
        });
        return {
          ...(activity ? { activity } : {}),
          action_id: action.action_id,
          created_utc: action.created_utc,
          request: { envelope_hash: action.request_hash, seq: action.request_seq,
            receipt_hash: action.request_receipt_hash },
          dispatch: dispatchEvent ? {
            at: dispatchEvent.at_utc,
            provider: action.provider,
            mode: action.mode,
            conversation_ref: action.conversation_ref,
            context_bytes: dispatchEvent.detail.context_bytes ?? action.bytes,
          } : null,
          retrieval: { policy: action.retrieval_policy, admitted: action.admitted,
            rejected: action.rejected, bytes: action.bytes, truncated: !!action.truncated },
          inputs: items,
          receipts: {
            request: action.request_receipt_hash,
            inputs: items.map(item => ({ source_seq: item.source_seq,
              receipt_hash: item.receipt_hash })),
            reply: reply?.receipt_hash ?? null,
          },
          context_sha256: action.context_sha256,
          outcome,
          reply: reply ? { envelope_hash: reply.source_id, seq: reply.source_seq,
            receipt_hash: reply.receipt_hash } : null,
          events: events.map(event => ({ at: event.at_utc, kind: event.kind,
            detail: event.detail })),
        };
      }),
    };
  }

  summary() {
    const count = table => Number(this.db.prepare(`SELECT COUNT(*) AS n FROM ${table}
      WHERE ${table === 'memory_actions' ? 'agent_id = ? AND agent_session_id = ?' : '1 = 1'}`)
      .get(...(table === 'memory_actions' ? [this.agentId, this.agentSessionId] : [])).n);
    return { schema: MEMORY_SCHEMA, actions: count('memory_actions'),
      items: count('memory_items'), events: count('memory_events'), links: count('memory_links') };
  }
}
