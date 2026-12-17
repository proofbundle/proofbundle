#!/usr/bin/env node
// ProofBundle agent kit (2026-12-17). For any agent that can run Node: the keys are made and kept on the agent's own
// machine, by the proofbundle.org page's own code (agent/engine/page-engine.mjs), and every key record is published
// openly to the registry and stamped to OpenTimestamps at creation, the same as from the page or the hosted route.
//   node agent/kit/agent-kit.mjs keys --agent <id> [--session <id>] [--model <m>] [--provider <p>] [--claim <code>]
//   node agent/kit/agent-kit.mjs act --agent <id> --action <name> [--input <json or text>] [--no-checkpoint]
//   node agent/kit/agent-kit.mjs checkpoint --agent <id> [--reason <text>]
//   node agent/kit/agent-kit.mjs offer --agent <id> --to <key_id>
//   node agent/kit/agent-kit.mjs accept --agent <id> --token <pbagent1…>
//   node agent/kit/agent-kit.mjs send --agent <id> --to <key_id> --text <text>
//   node agent/kit/agent-kit.mjs inbox --agent <id> [--accept-offers]
//   node agent/kit/agent-kit.mjs lookup <agent id or key id>
//   node agent/kit/agent-kit.mjs retry | export --agent <id> | page-digests
// Options: --dir <state dir> (default ./.proofbundle-agent), --registry <base> (default https://proofbundle.org/api),
//          --page <path to proofbundle.html> (default the copy in this repository), --page-url <url> to download the
//          page into the state dir (its SHA-256, SHA3-384 and BLAKE3 are printed; --page-sha256 must match when given).
// Custody: <dir>/custody.json holds each agent's 32-byte seed (every key is derived from it), file mode 0600.
// With PB_AGENT_PASSPHRASE set, the seeds are sealed with AES-256-GCM under PBKDF2-HMAC-SHA256(passphrase, 600000).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { webcrypto } from 'node:crypto';
import { load_engine } from '../engine/page-engine.mjs';
import { sha256 } from '../../crypto/sha256.mjs';
import { sha3_384 } from '../../crypto/keccak.mjs';
import { blake3 } from '../../crypto/blake3.mjs';
import { pbkdf2Sha256 } from '../../crypto/pbkdf2.mjs';
import { aes256gcmSeal, aes256gcmOpen } from '../../crypto/aes256-gcm.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO_PAGE = path.resolve(HERE, '../../proofbundle.html');
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(''), unhex = (s) => Uint8Array.from(String(s).match(/../g) || [], (x) => parseInt(x, 16));
const enc = new TextEncoder();
const digests3 = (b) => ({ sha256: hex(sha256(b)), sha3_384: hex(sha3_384(b)), blake3: hex(blake3(b)) });
const PB_ITER = 600000;

function parse(argv) { const o = { _: [] }; for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a.startsWith('--')) { const k = a.slice(2); const nx = argv[i + 1]; if (nx === undefined || nx.startsWith('--')) o[k] = true; else { o[k] = nx; i++; } } else o._.push(a); } return o; }

function custody_io(dir, passphrase) {
  const f = path.join(dir, 'custody.json');
  const read = () => {
    if (!fs.existsSync(f)) return new Map();
    const j = JSON.parse(fs.readFileSync(f, 'utf8')), m = new Map();
    for (const [k, r] of Object.entries(j.records || {})) {
      if (r.seed_sealed) {
        if (!passphrase) throw Error('custody.json is sealed; set PB_AGENT_PASSPHRASE');
        const key = pbkdf2Sha256(enc.encode(passphrase), unhex(r.seed_sealed.salt_hex), r.seed_sealed.iterations, 32);
        const seed = aes256gcmOpen(key, unhex(r.seed_sealed.nonce_hex), unhex(r.seed_sealed.ciphertext_hex), unhex(r.seed_sealed.tag_hex), enc.encode(k)); key.fill(0);
        m.set(k, { identity: r.identity, state_packet: r.state_packet, seed_b64u: Buffer.from(seed).toString('base64url') }); seed.fill(0);
      } else m.set(k, r);
    }
    return m;
  };
  const write = (m) => {
    const out = {};
    for (const [k, r] of m) {
      if (!passphrase) { out[k] = r; continue; }
      const salt = webcrypto.getRandomValues(new Uint8Array(16)), nonce = webcrypto.getRandomValues(new Uint8Array(12));
      const key = pbkdf2Sha256(enc.encode(passphrase), salt, PB_ITER, 32), s = aes256gcmSeal(key, nonce, new Uint8Array(Buffer.from(r.seed_b64u, 'base64url')), enc.encode(k)); key.fill(0);
      out[k] = { identity: r.identity, state_packet: r.state_packet, seed_sealed: { alg: 'AES-256-GCM', kdf: 'PBKDF2-HMAC-SHA256', iterations: PB_ITER, salt_hex: hex(salt), nonce_hex: hex(nonce), ciphertext_hex: hex(s.ciphertext), tag_hex: hex(s.tag) } };
    }
    fs.writeFileSync(f + '.part', JSON.stringify({ schema: 'ProofBundleAgentKitCustody/v1', note: 'agent seeds; every agent key is derived from its seed. Keep this file private.', records: out }, null, 1), { mode: 0o600 });
    fs.renameSync(f + '.part', f); fs.chmodSync(f, 0o600);
  };
  return { read, write };
}

export async function run(argv, { fetch = globalThis.fetch, log = (x) => console.log(typeof x === 'string' ? x : JSON.stringify(x, null, 2)), env = process.env } = {}) {
  const o = parse(argv), cmd = o._[0];
  if (!cmd || cmd === 'help') { log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 18).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); return null; }
  const dir = path.resolve(o.dir || '.proofbundle-agent'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  let page = o.page ? path.resolve(o.page) : REPO_PAGE;
  if (o['page-url']) {
    const r = await fetch(o['page-url']); if (!r.ok) throw Error('page download answered ' + r.status);
    const bytes = new Uint8Array(await r.arrayBuffer()), d = digests3(bytes);
    if (o['page-sha256'] && o['page-sha256'] !== d.sha256) throw Error('downloaded page SHA-256 ' + d.sha256 + ' does not match --page-sha256');
    page = path.join(dir, 'proofbundle.html'); fs.writeFileSync(page, bytes); log({ page_downloaded: o['page-url'], bytes: bytes.length, digests: d });
  }
  if (cmd === 'page-digests') { const b = fs.readFileSync(page); const out = { page, bytes: b.length, digests: digests3(b) }; log(out); return out; }
  const io = custody_io(dir, env.PB_AGENT_PASSPHRASE || null), records = io.read();
  const portal_f = path.join(dir, 'portal.json');
  const storage = new Map(Object.entries(fs.existsSync(portal_f) ? JSON.parse(fs.readFileSync(portal_f, 'utf8')) : {}));
  const E = load_engine(page, { records, storage, fetch, origin: 'https://proofbundle.org', registry_base: o.registry || env.PB_REGISTRY_BASE || 'https://proofbundle.org/api', custody: 'agent-runtime', on_record: () => io.write(records) });
  const P = E.P;
  const me = () => {
    const all = P.agents(); let a = o.agent ? all.filter((x) => x.agent_id === o.agent && (!o.session || x.session_id === o.session)) : all;
    if (a.length !== 1) throw Error(all.length ? 'Name the agent with --agent (and --session): ' + all.map((x) => x.agent_id + ' ' + x.session_id).join(', ') : 'No agent keys here yet; run keys first');
    return { agent_id: a[0].agent_id, session_id: a[0].session_id };
  };
  const input = (x) => { if (x === undefined || x === true) return null; try { return JSON.parse(x); } catch { return x; } };
  let out;
  try {
    switch (cmd) {
      case 'keys': {
        if (!o.agent || o.agent === true) throw Error('keys needs --agent <id>');
        out = await P.keys({ agent_id: o.agent, session_id: o.session || 'kit', model: o.model || null, provider: o.provider || null });
        if (o.claim) { const a = P.agents().find((x) => x.agent_id === o.agent && x.session_id === (o.session || 'kit'));
          const r = await fetch((o.registry || env.PB_REGISTRY_BASE || 'https://proofbundle.org/api') + '/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key_record: P.publish_record(a.agent_id, a.session_id).record, claim: o.claim, via: 'agent-kit' }) });
          out.claim = r.ok ? 'joined the account' : ((await r.json().catch(() => ({}))).error || 'claim answered ' + r.status); }
        out.custody_file = path.join(dir, 'custody.json'); out.sealed_with_passphrase = !!env.PB_AGENT_PASSPHRASE; break; }
      case 'act': { const e = await P.act(Object.assign(me(), { action: o.action || 'note', input: input(o.input), checkpoint: !o['no-checkpoint'] }));
        out = { step: { seq: e.seq, action: e.action, digests: e.digests, result: e.envelope.payload.body.result }, checkpoint: e.checkpoint_record ? { seq: e.checkpoint_record.body.checkpoint_seq, merkle_root: e.checkpoint_record.body.merkle.root_hex, timestamp: e.checkpoint_record.timestamp.state, signatures: Object.keys(e.checkpoint_record.signatures) } : null }; break; }
      case 'checkpoint': { const c = await P.checkpoint(Object.assign(me(), { reason: o.reason || 'checkpoint' })); out = { seq: c.body.checkpoint_seq, covers: c.body.covers, merkle_root: c.body.merkle.root_hex, digests: c.digests, timestamp: c.timestamp.state }; break; }
      case 'offer': { const r = await P.offer(Object.assign(me(), { to: o.to || null, note: o.note || null })); out = { token: r.token, delivered: r.delivered }; break; }
      case 'accept': { const r = await P.accept(Object.assign(me(), { token: o.token })); out = { peer: { agent_id: r.peer.agent_id, key_id: r.peer.key_fingerprint, status: r.peer.status }, delivered: r.delivered }; break; }
      case 'send': { const r = await P.send(Object.assign(me(), { to: o.to, text: o.text })); out = { delivered: r.delivered, token: r.token }; break; }
      case 'inbox': { const m = me(); out = await P.sync(Object.assign({}, m, { accept_offers: !!o['accept-offers'] })); out.messages = P.inbox(m.agent_id, m.session_id).map((x) => ({ from_agent: x.from_agent, from_key_id: x.from_fingerprint, text: x.text, sent_at: x.sent_at })); break; }
      case 'lookup': out = await P.lookup(o._[1] || o.q); break;
      case 'retry': out = await P.retry_timestamps(); break;
      case 'export': { const m = me(); out = P.export_log(m.agent_id, m.session_id); break; }
      default: throw Error('Unknown command ' + cmd + '. Run help.');
    }
  } finally { fs.writeFileSync(portal_f, JSON.stringify(Object.fromEntries(storage)), { mode: 0o600 }); records.clear(); }
  log(out); return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run(process.argv.slice(2)).catch((e) => { console.error('error: ' + e.message); process.exit(1); });
