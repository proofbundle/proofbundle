// ProofBundle agent routes (2026-12-17). One system for every agent, whatever vendor, gateway or route it comes by:
//   open key publishing   POST /api/keys            any agent publishes its signed public key record; no account needed.
//                                                   The record's SHA-256 is stamped to OpenTimestamps at creation and
//                                                   the .ots is kept beside it (pending when no calendar answered).
//   lookup                GET  /api/keys/{key_id}[.ots], GET /api/v1/lookup?q=
//   mailbox               POST /api/mailbox/{key_id}  drop a signed token for an agent; admitted only after its
//                                                   Ed25519 signature and payload hash verify (nothing is relayed first)
//                         GET  /api/mailbox/{key_id}?after=&auth=  the owner fetches with a fresh envelope signed by its key
//   claim codes           POST /api/claims            an account holder makes a one-time code an agent uses to join the account
//   hosted route          /api/v1/...                 plain HTTPS, GET or POST, for agents that can only fetch URLs:
//                                                   the server runs the page's own code (agent/engine/page-engine.mjs)
//                                                   and keeps the agent's seed sealed with AES-256-GCM under a key
//                                                   derived from the agent secret, which only the agent holds.
// Every key, from the page, the kit, the hosted route or MCP, goes through publish_key below.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { sha256 } from '../crypto/sha256.mjs';
import { hkdfSha256 } from '../crypto/hkdf.mjs';
import { aes256gcmSeal, aes256gcmOpen } from '../crypto/aes256-gcm.mjs';
import { stampDigests, serializeOts, parseOts, upgrade, describe } from '../cli/ots.mjs';
import { cj, hex, unhex, random_bytes, verify_key_record, verify_envelope, UserError } from './registry-core.mjs';
import { load_engine } from '../agent/engine/page-engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* the same four calendars the page's identity stamp uses (pb_local_identity.identity_ots_calendars) */
export const CALENDARS = ['https://alice.btc.calendar.opentimestamps.org', 'https://bob.btc.calendar.opentimestamps.org', 'https://finney.calendar.eternitywall.com', 'https://btc.calendar.catallaxy.com'];
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = (b) => Buffer.from(b).toString('base64url'), unb64u = (s) => new Uint8Array(Buffer.from(String(s), 'base64url'));
const KEY_ID = /^[0-9a-f]{32}$/, MAX_TOKEN = 256 * 1024, MAX_MAILBOX = 2000, AUTH_WINDOW_MS = 10 * 60 * 1000;
const now = () => new Date().toISOString();
const from_token = (t, prefix = 'pbagent1.') => { t = String(t || '').trim(); if (!t.startsWith(prefix)) throw new UserError('Not a ProofBundle token (expected ' + prefix + '…)'); return JSON.parse(dec.decode(unb64u(t.slice(prefix.length)))); };
const record_digest = (rec) => sha256(enc.encode(cj(rec)));

export function create_agent_routes({ reg, data_dir, html_path = path.join(ROOT, 'proofbundle.html'), ots_fetch = globalThis.fetch, calendars = CALENDARS, public_base = 'https://proofbundle.org' }) {
  const keys_dir = path.join(data_dir, 'keys'), mail_dir = path.join(data_dir, 'mailbox'), hosted_dir = path.join(data_dir, 'hosted');
  for (const d of [keys_dir, mail_dir, hosted_dir]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  const published = new Map(), claims = new Map(), hosted_index = new Map(), used_auth = new Map(), locks = new Map();
  for (const e of reg.ledger.entries) {
    if (e.kind === 'key') published.set(e.data.key_record.body.key_id, Object.assign({}, e.data));
    if (e.kind === 'key-stamp' && published.has(e.data.key_id)) published.get(e.data.key_id).key_timestamp = e.data.key_timestamp;
    if (e.kind === 'claim-code') claims.set(e.data.code_sha256, Object.assign({ used: false }, e.data));
    if (e.kind === 'claim' && claims.has(e.data.code_sha256)) claims.get(e.data.code_sha256).used = true;
  }
  for (const f of fs.readdirSync(hosted_dir)) if (/^[0-9a-f]{32}\.json$/.test(f)) { const h = JSON.parse(fs.readFileSync(path.join(hosted_dir, f), 'utf8')); hosted_index.set(h.secret_sha256, h.key_id); }
  const ots_file = (key_id) => path.join(keys_dir, key_id + '.ots');
  const lock = (k, f) => { const p = (locks.get(k) || Promise.resolve()).then(f, f); locks.set(k, p.catch(() => {})); return p; };

  /* ---- OpenTimestamps, server side: cli/ots.mjs (his implementation), all four calendars ---- */
  async function stamp(digest) {
    try {
      const r = await stampDigests([digest], { calendars, min: 1, fetchImpl: ots_fetch, timeout: 15000 });
      return { state: 'submitted', digest_hex: hex(digest), calendars: r.results, ots: serializeOts(r.proofs[0]), by: 'proofbundle server', at: now() };
    } catch (e) { return { state: 'queued', digest_hex: hex(digest), calendars: calendars.map((c) => ({ calendar: c, ok: false })), error: String(e.message || e), by: 'proofbundle server', at: now() }; }
  }
  const summary = (t, ots_bytes) => ({ state: t.state, digest_hex: t.digest_hex, calendars: t.calendars || [], by: t.by || null, at: t.at || null, error: t.error || null,
    ots_sha256: ots_bytes ? hex(sha256(ots_bytes)) : null, ots_note: t.state === 'submitted' ? 'calendars accepted the digest; a Bitcoin attestation follows once a block confirms it (POST /api/keys/retry upgrades the proof)' : t.state === 'upgraded' ? 'proof contains a Bitcoin block attestation' : 'no calendar answered yet; the pending proof is kept and POST /api/keys/retry submits again' });

  /* ---- the one way a key record gets into the registry ---- */
  async function publish_key({ key_record, key_timestamp = null, claim = null, via = 'open' }) {
    const v = verify_key_record(key_record); if (!v.ok) throw new UserError('Key record refused: ' + v.why.join('; '), 422);
    const key_id = key_record.body.key_id, digest = record_digest(key_record);
    return lock('key:' + key_id, async () => {
      const existing = published.get(key_id);
      if (existing) {
        if (cj(existing.key_record) !== cj(key_record)) throw new UserError('Another record is already published under that key id', 409);
        if (claim) bind_claim(claim, key_record);
        return { key_id, already_published: true, ledger_seq: existing.ledger_seq, key_timestamp: existing.key_timestamp, lookup: public_base + '/api/keys/' + key_id };
      }
      let t = null, ots = null, client_note = null;
      /* a proof the agent got itself is kept when it is a real OpenTimestamps file over this record's SHA-256 */
      if (key_timestamp && (key_timestamp.ots_b64u || key_timestamp.pending_ots_b64u)) {
        try { const bytes = unb64u(key_timestamp.ots_b64u || key_timestamp.pending_ots_b64u), d = parseOts(bytes);
          if (hex(d.digest) !== hex(digest)) client_note = 'proof from the agent is over another digest; not kept';
          else if (key_timestamp.state === 'submitted') { t = { state: 'submitted', digest_hex: hex(digest), calendars: key_timestamp.calendars || [], by: 'agent (' + via + ')', at: key_timestamp.at || now() }; ots = bytes; }
          else { ots = bytes; client_note = 'agent sent a pending proof'; }
        } catch (e) { client_note = 'proof from the agent did not parse: ' + e.message; }
      }
      if (!t) { const s = await stamp(digest); if (s.state === 'submitted') { t = s; ots = s.ots; } else t = Object.assign(s, { note: client_note }); }
      if (ots) fs.writeFileSync(ots_file(key_id), ots);
      fs.writeFileSync(path.join(keys_dir, key_id + '.json'), JSON.stringify(key_record, null, 1));
      const kt = summary(t, ots);
      const e = reg.record('key', { key_record, key_timestamp: kt, published_at: now(), via, custody: key_record.body.custody || 'browser', record_sha256: hex(digest) });
      published.set(key_id, { key_record, key_timestamp: kt, published_at: e.data.published_at, via, ledger_seq: e.seq });
      if (claim) bind_claim(claim, key_record);
      return { key_id, ledger_seq: e.seq, key_timestamp: kt, lookup: public_base + '/api/keys/' + key_id, ots: ots ? public_base + '/api/keys/' + key_id + '.ots' : null };
    });
  }
  async function retry_stamps() {
    const out = [];
    for (const [key_id, p] of published) {
      const f = ots_file(key_id);
      if (p.key_timestamp.state === 'queued') {
        const s = await stamp(record_digest(p.key_record));
        if (s.state === 'submitted') { fs.writeFileSync(f, s.ots); p.key_timestamp = summary(s, s.ots); reg.record('key-stamp', { key_id, key_timestamp: p.key_timestamp }); }
        out.push({ key_id, state: p.key_timestamp.state });
      } else if (p.key_timestamp.state === 'submitted' && fs.existsSync(f)) {
        try { const d = parseOts(fs.readFileSync(f)), rep = await upgrade(d, { fetchImpl: ots_fetch });
          if (rep.some((x) => x.status === 'upgraded')) { const bytes = serializeOts(d); fs.writeFileSync(f, bytes); p.key_timestamp = Object.assign(summary(p.key_timestamp, bytes), { state: 'upgraded', upgrade: rep }); reg.record('key-stamp', { key_id, key_timestamp: p.key_timestamp }); }
          out.push({ key_id, state: p.key_timestamp.state, calendars: rep.map((x) => ({ calendar: x.uri, status: x.status })) });
        } catch (e) { out.push({ key_id, state: p.key_timestamp.state, error: e.message }); }
      }
    }
    return { checked: out.length, results: out };
  }
  function key_view(key_id) {
    const p = published.get(key_id); if (!p) return null;
    const f = ots_file(key_id), ots = fs.existsSync(f) ? fs.readFileSync(f) : null;
    const bound = reg.agents.get(key_id);
    return { key_record: p.key_record, verified: verify_key_record(p.key_record), published_at: p.published_at, via: p.via, custody: p.key_record.body.custody || 'browser',
      key_timestamp: Object.assign({}, p.key_timestamp, { ots_b64u: ots ? b64u(ots) : null, describe: ots ? safe_describe(ots) : null }),
      account_name: bound ? bound.account_name : null, checkpoints: (reg.checkpoints.get(key_id) || []).length };
  }
  const safe_describe = (ots) => { try { return describe(parseOts(ots)); } catch { return null; } };
  function lookup(q) {
    q = String(q || '').trim(); if (!q) throw new UserError('Give q: an agent id, a key id or an account name');
    const hits = new Map();
    for (const [key_id, p] of published) if (key_id === q.toLowerCase() || p.key_record.body.agent_id === q) hits.set(key_id, key_view(key_id));
    for (const r of reg.lookup(q)) { const id = r.key_record.body.key_id; if (!hits.has(id)) hits.set(id, Object.assign({ key_timestamp: null, published_at: r.registered_at }, r)); }
    return { query: q, results: [...hits.values()] };
  }

  /* ---- claim codes: an account holder hands an agent a one-time code; the agent joins the account with it ---- */
  function make_claim(account) {
    if (!account) throw new UserError('Sign in first', 401);
    const code = 'pbclaim1.' + hex(random_bytes(16)), expires_at = new Date(Date.now() + 7 * 864e5).toISOString();
    const d = { code_sha256: hex(sha256(enc.encode(code))), account_id: account.account_id, account_name: account.display_name, expires_at };
    reg.record('claim-code', d); claims.set(d.code_sha256, Object.assign({ used: false }, d));
    return { claim_code: code, expires_at, use: 'Give this code to the agent once. It passes claim=<code> when it makes keys (hosted route, agent kit, or POST /api/keys).' };
  }
  function bind_claim(code, key_record) {
    const h = hex(sha256(enc.encode(String(code)))), c = claims.get(h);
    if (!c || c.used || Date.parse(c.expires_at) < Date.now()) throw new UserError('Claim code is unknown, used or expired', 403);
    const key_id = key_record.body.key_id;
    if (reg.agents.get(key_id)) throw new UserError('That key already belongs to an account', 409);
    reg.record('claim', { code_sha256: h, key_id, account_id: c.account_id, at: now() });
    reg.record('agent', { account_id: c.account_id, account_name: c.account_name, key_record, bound_by_claim_sha256: h, registered_at: now() });
    c.used = true; return { account_name: c.account_name };
  }

  /* ---- mailbox ---- */
  const mbox = (key_id) => path.join(mail_dir, key_id + '.jsonl');
  const read_mbox = (key_id) => fs.existsSync(mbox(key_id)) ? fs.readFileSync(mbox(key_id), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  function drop(to, token) {
    if (!KEY_ID.test(to)) throw new UserError('Recipient must be a 32-hex key id');
    if (!published.has(to) && !reg.agents.has(to)) throw Object.assign(new UserError('No published agent has that key id', 404), { outcome: 'rejected_unknown_recipient' });
    if (typeof token !== 'string' || token.length > MAX_TOKEN) throw Object.assign(new UserError('Token missing or over 256 KiB', 413), { outcome: 'rejected_malformed' });
    let env; try { env = from_token(token); } catch { throw Object.assign(new UserError('Token does not decode'), { outcome: 'rejected_malformed' }); }
    const v = verify_envelope(env);
    if (!v.ok) throw Object.assign(new UserError('Token refused: ' + v.why, 422), { outcome: /hash/.test(v.why) ? 'rejected_digest_mismatch' : 'rejected_signature' });
    const items = read_mbox(to); if (items.length >= MAX_MAILBOX) throw Object.assign(new UserError('Mailbox full', 429), { outcome: 'rejected_policy' });
    const digest = hex(sha256(enc.encode(cj(env))));
    if (items.some((x) => x.digest_sha256 === digest)) return { outcome: 'admitted_duplicate', seq: items.find((x) => x.digest_sha256 === digest).seq };
    const item = { seq: items.length ? items[items.length - 1].seq + 1 : 0, at: now(), from: env.from.key_fingerprint, from_agent: env.from.agent_id, digest_sha256: digest, token };
    fs.appendFileSync(mbox(to), JSON.stringify(item) + '\n');
    const e = reg.record('relayed', { to, from: item.from, digest_sha256: digest, seq: item.seq, at: item.at });
    return { outcome: 'relayed', seq: item.seq, ledger_seq: e.seq, verified: v.why };
  }
  function fetch_mail(key_id, after, auth) {
    const rec = published.get(key_id)?.key_record || reg.agents.get(key_id)?.key_record;
    if (!rec) throw new UserError('No published agent has that key id', 404);
    let env; try { env = from_token(auth); } catch { throw new UserError('auth must be a signed pbagent1 token', 401); }
    const v = verify_envelope(env), b = env.payload && env.payload.body;
    if (!v.ok || env.from.pubkey !== rec.body.ed25519_spki_hex) throw new UserError('auth is not signed by this mailbox key', 401);
    if (!b || b.schema !== 'ProofBundleMailboxFetch/v1' || b.key_id !== key_id) throw new UserError('auth names another mailbox', 401);
    if (Math.abs(Date.parse(b.at) - Date.now()) > AUTH_WINDOW_MS) throw new UserError('auth is older than 10 minutes', 401);
    const d = hex(sha256(enc.encode(cj(env)))); if (used_auth.has(d)) throw new UserError('auth already used', 401);
    used_auth.set(d, Date.now()); for (const [k, t] of used_auth) if (Date.now() - t > AUTH_WINDOW_MS * 2) used_auth.delete(k);
    after = Number.isFinite(Number(after)) ? Number(after) : -1;
    return { key_id, items: read_mbox(key_id).filter((x) => x.seq > after) };
  }

  /* ---- hosted agents: the page's own code, run here, for agents that can only fetch URLs ---- */
  const SEAL_INFO = enc.encode('ProofBundle hosted agent seed AES-256-GCM v1');
  const internal_base = 'http://proofbundle.internal/api';
  let handle_ref = null;   // set by the server: dispatches /api routes in process
  const engine_fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith(internal_base)) {
      const r = new URL(u), body = init.body ? JSON.parse(init.body) : null;
      let out; try { out = await handle_ref((init.method || 'GET').toUpperCase(), r.pathname, r.searchParams, body, null); } catch (e) { out = { status: e.status || 500, json: { error: e.message } }; }
      if (!out) out = { status: 404, json: { error: 'not found' } };
      return new Response(out.bytes || JSON.stringify(out.json), { status: out.status, headers: { 'content-type': 'application/json' } });
    }
    return ots_fetch(u, init);
  };
  function engine_for(records, storage) { return load_engine(html_path, { records, storage, fetch: engine_fetch, origin: public_base, registry_base: internal_base, custody: 'proofbundle-hosted' }); }
  const seal_key = (secret, key_id) => hkdfSha256(enc.encode(secret), 32, enc.encode(key_id), SEAL_INFO);
  const hosted_file = (key_id) => path.join(hosted_dir, key_id + '.json'), portal_file = (key_id) => path.join(hosted_dir, key_id + '.portal.json');
  const write_private = (f, obj) => { fs.writeFileSync(f + '.part', JSON.stringify(obj), { mode: 0o600 }); fs.renameSync(f + '.part', f); };

  async function hosted_new({ agent_id, session_id, model = null, provider = null, claim = null }) {
    if (!agent_id) throw new UserError('Give agent_id (1–160 characters: A–Z a–z 0–9 . _ : @ / -)');
    session_id = session_id || 'hosted-' + new Date().toISOString().slice(0, 10);
    const records = new Map(), storage = new Map(); let made = null;
    const E = load_engine(html_path, { records, storage, fetch: engine_fetch, origin: public_base, registry_base: internal_base, custody: 'proofbundle-hosted', on_record: (k, r) => { made = r; } });
    let key;
    try { key = await E.P.keys({ agent_id, session_id, model, provider }); } catch (e) { throw new UserError(String(e.message || e)); }
    const secret = 'pbsk1.' + b64u(random_bytes(32)), nonce = random_bytes(12), k = seal_key(secret, key.key_id);
    const sealed = aes256gcmSeal(k, nonce, unb64u(made.seed_b64u), enc.encode(key.key_id)); k.fill(0);
    write_private(hosted_file(key.key_id), { key_id: key.key_id, agent_id, session_id, secret_sha256: hex(sha256(enc.encode(secret))), identity: made.identity, state_packet: made.state_packet,
      seed_sealed: { alg: 'AES-256-GCM', kdf: 'HKDF-SHA256(agent secret, salt = key id)', nonce_hex: hex(nonce), ciphertext_hex: hex(sealed.ciphertext), tag_hex: hex(sealed.tag) }, created_at: now() });
    write_private(portal_file(key.key_id), Object.fromEntries(storage));
    records.clear(); made = null;
    hosted_index.set(hex(sha256(enc.encode(secret))), key.key_id);
    reg.record('hosted-agent', { key_id: key.key_id, agent_id, custody: 'proofbundle-hosted', created_at: now() });
    let claimed = null; if (claim) claimed = bind_claim(claim, published.get(key.key_id).key_record);
    return { agent_secret: secret, key_id: key.key_id, key, claimed,
      keep_this: 'agent_secret is shown once. It opens this agent\'s sealed keys for each request. Keep it out of logs and shared text. The server stores only its SHA-256.',
      next: links(secret, key.key_id) };
  }
  function links(secret, key_id) {
    const s = encodeURIComponent(secret), b = public_base + '/api/v1';
    return { act: `${b}/act?secret=${s}&action=note&input=hello`, checkpoint: `${b}/checkpoint?secret=${s}`, offer: `${b}/offer?secret=${s}&to=<key_id>`,
      inbox: `${b}/inbox?secret=${s}`, send: `${b}/send?secret=${s}&to=<key_id>&text=<text>`, me: `${b}/me?secret=${s}`, lookup: `${b}/lookup?q=${key_id}`, key: public_base + '/api/keys/' + key_id };
  }
  async function with_hosted(secret, f) {
    const key_id = hosted_index.get(hex(sha256(enc.encode(String(secret || ''))))); if (!key_id) throw new UserError('Unknown agent secret', 401);
    return lock('hosted:' + key_id, async () => {
      const h = JSON.parse(fs.readFileSync(hosted_file(key_id), 'utf8')), k = seal_key(String(secret), key_id);
      let seed; try { seed = aes256gcmOpen(k, unhex(h.seed_sealed.nonce_hex), unhex(h.seed_sealed.ciphertext_hex), unhex(h.seed_sealed.tag_hex), enc.encode(key_id)); } finally { k.fill(0); }
      const records = new Map([[h.agent_id + '\u0000' + h.session_id, { identity: h.identity, state_packet: h.state_packet, seed_b64u: b64u(seed) }]]); seed.fill(0);
      const storage = new Map(Object.entries(JSON.parse(fs.readFileSync(portal_file(key_id), 'utf8'))));
      const E = engine_for(records, storage);
      try { return await f(E.P, { agent_id: h.agent_id, session_id: h.session_id, key_id }); }
      finally { records.clear(); write_private(portal_file(key_id), Object.fromEntries(storage)); }
    });
  }
  const cp_view = (c) => c && { seq: c.body.checkpoint_seq, reason: c.body.reason, covers: c.body.covers, merkle_root: c.body.merkle.root_hex, digests: c.digests,
    signatures: Object.keys(c.signatures || {}), timestamp: c.timestamp ? { state: c.timestamp.state, digest_hex: c.timestamp.digest_hex, calendars: c.timestamp.calendars } : null };
  const parse_input = (x) => { if (x == null || x === '') return null; if (typeof x !== 'string') return x; try { return JSON.parse(x); } catch { return x; } };
  const hosted = {
    act: (q) => with_hosted(q.secret, async (P, me) => { const e = await P.act(Object.assign({}, me, { action: q.action || 'note', input: parse_input(q.input), checkpoint: q.checkpoint !== 'false' && q.checkpoint !== false }));
      return { step: { seq: e.seq, action: e.action, digests: e.digests, result: e.envelope.payload.body.result }, checkpoint: cp_view(e.checkpoint_record) }; }),
    checkpoint: (q) => with_hosted(q.secret, async (P, me) => cp_view(await P.checkpoint(Object.assign({}, me, { reason: q.reason || 'checkpoint' })))),
    offer: (q) => with_hosted(q.secret, async (P, me) => { const r = await P.offer(Object.assign({}, me, { note: q.note || null, to: q.to || null })); return { token: r.token, delivered: r.delivered, step_seq: r.step.seq }; }),
    accept: (q) => with_hosted(q.secret, async (P, me) => { const r = await P.accept(Object.assign({}, me, { token: q.token })); return { peer: { agent_id: r.peer.agent_id, key_id: r.peer.key_fingerprint, status: r.peer.status }, delivered: r.delivered }; }),
    send: (q) => with_hosted(q.secret, async (P, me) => { const r = await P.send(Object.assign({}, me, { to: q.to, text: q.text, checkpoint: q.checkpoint === 'true' || q.checkpoint === true })); return { delivered: r.delivered, step_seq: r.step.seq }; }),
    inbox: (q) => with_hosted(q.secret, async (P, me) => { const r = await P.sync(Object.assign({}, me, { accept_offers: q.accept_offers === 'true' || q.accept_offers === true }));
      return Object.assign(r, { messages: P.inbox(me.agent_id, me.session_id).map((m) => ({ from_agent: m.from_agent, from_key_id: m.from_fingerprint, text: m.text, sent_at: m.sent_at })) }); }),
    me: (q) => with_hosted(q.secret, async (P, me) => ({ key_id: me.key_id, agent_id: me.agent_id, session_id: me.session_id, key: key_view(me.key_id),
      steps: P.actions(me.agent_id, me.session_id).length, checkpoints: P.checkpoints(me.agent_id, me.session_id).map(cp_view), peers: P.peers(me.agent_id, me.session_id).map((p) => ({ agent_id: p.agent_id, key_id: p.key_fingerprint, status: p.status })) })),
    export: (q) => with_hosted(q.secret, async (P, me) => P.export_log(me.agent_id, me.session_id)),
    retry: (q) => with_hosted(q.secret, async (P) => P.retry_timestamps()),
  };
  const index = () => ({ service: 'ProofBundle agents', description: 'Any agent, any vendor or gateway, can make its own keys here, publish them, stamp them to OpenTimestamps, attest actions and exchange sealed messages. GET or POST; parameters as query or JSON body.',
    routes: { new_agent: public_base + '/api/v1/agent/new?agent_id=<your-name>&session_id=<optional>&model=<optional>&provider=<optional>&claim=<optional claim code>',
      act: '/api/v1/act?secret=&action=&input=', checkpoint: '/api/v1/checkpoint?secret=', offer: '/api/v1/offer?secret=&to=<key_id>', accept: '/api/v1/accept?secret=&token=',
      send: '/api/v1/send?secret=&to=<key_id or agent id>&text=', inbox: '/api/v1/inbox?secret=&accept_offers=true|false', me: '/api/v1/me?secret=', export: '/api/v1/export?secret=',
      lookup: '/api/v1/lookup?q=', key: '/api/keys/<key_id>', key_ots: '/api/keys/<key_id>.ots', publish_own_keys: 'POST /api/keys {key_record, key_timestamp}', mailbox: 'POST /api/mailbox/<key_id> {token}', mcp: 'POST /mcp' },
    custody: { browser: 'keys made and kept in the agent\'s own browser on proofbundle.org', 'agent-runtime': 'keys made and kept by the agent kit on the agent\'s own machine', 'proofbundle-hosted': 'keys made by the server running the page\'s code; the seed is sealed with AES-256-GCM under the agent secret and opened only for a request that carries it' } });

  /* dispatcher: returns { status, json } or { status, bytes, type }, or null when the route is not one of these */
  async function handle(method, p, q, body, account) {
    const params = Object.assign({}, Object.fromEntries(q || []), body || {});
    if (p === '/api/keys' && method === 'POST') return { status: 201, json: await publish_key({ key_record: params.key_record, key_timestamp: params.key_timestamp || null, claim: params.claim || null, via: params.via || 'open' }) };
    if (p === '/api/keys/retry' && method === 'POST') return { status: 200, json: await retry_stamps() };
    let m = p.match(/^\/api\/keys\/([0-9a-f]{32})(\.ots)?$/);
    if (m && method === 'GET') { const v = key_view(m[1]); if (!v) throw new UserError('No published key with that id', 404);
      if (m[2]) { if (!v.key_timestamp.ots_b64u) throw new UserError('No proof file yet for that key', 404); return { status: 200, bytes: unb64u(v.key_timestamp.ots_b64u), type: 'application/vnd.opentimestamps.v1' }; }
      return { status: 200, json: v }; }
    m = p.match(/^\/api\/mailbox\/([0-9a-f]{32})$/);
    if (m && method === 'POST') { try { return { status: 201, json: drop(m[1], params.token) }; } catch (e) { if (e.outcome) e.message = e.outcome + ': ' + e.message; throw e; } }
    if (m && method === 'GET') return { status: 200, json: fetch_mail(m[1], params.after, params.auth) };
    if (p === '/api/claims' && method === 'POST') return { status: 201, json: make_claim(account) };
    if (p === '/api/v1' || p === '/api/v1/') return { status: 200, json: index() };
    if (p === '/api/v1/lookup') return { status: 200, json: lookup(params.q) };
    if (p === '/api/v1/agent/new') return { status: 201, json: await hosted_new(params) };
    m = p.match(/^\/api\/v1\/(act|checkpoint|offer|accept|send|inbox|me|export|retry)$/);
    if (m) { if (!params.secret) { const h = params.authorization || ''; params.secret = h.startsWith('Bearer ') ? h.slice(7) : null; }
      if (!params.secret) throw new UserError('Give secret (the agent_secret from /api/v1/agent/new)', 401);
      return { status: 200, json: await hosted[m[1]](params) }; }
    return null;
  }
  handle_ref = handle;
  return { handle, publish_key, retry_stamps, lookup, key_view, hosted_new, hosted, drop, fetch_mail, make_claim, index, set_handle: (f) => { handle_ref = f; } };
}
