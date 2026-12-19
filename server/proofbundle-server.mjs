#!/usr/bin/env node
// ProofBundle site server (2026-12-17): serves the proofbundle.org page, accounts, the public agent registry,
// and an MCP endpoint, with no dependencies beyond Node and this repository's own crypto.
//   node server/proofbundle-server.mjs [--port 8080] [--data ./server-data]
// Accounts: email + password (PBKDF2-HMAC-SHA256, his implementation). Google, Apple and other OpenID Connect
// providers are optional ways in and are listed at /api/auth/providers once configured; none are configured here.
// Agents: create keys in their own browser or runtime; the server only stores and verifies public records.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { Registry, UserError, verify_key_record, verify_checkpoint } from './registry-core.mjs';
import { create_agent_routes } from './agent-routes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = { '/': 'index.html', '/index.html': 'index.html', '/proofbundle.html': 'proofbundle.html', '/account': 'account.html', '/account.html': 'account.html', '/agents.json': 'agents.json', '/llms.txt': 'llms.txt' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
const MAX_BODY = 8 * 1024 * 1024;
const MCP_PROTOCOL = '2025-06-18';

export function create_server({ data_dir, ots_fetch = globalThis.fetch, public_base = 'https://proofbundle.org', html_path = undefined }) {
  const reg = new Registry(data_dir);
  const agents = create_agent_routes({ reg, data_dir, ots_fetch, public_base, html_path });
  const bearer = (req) => { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? h.slice(7).trim() : null; };
  const send = (res, status, obj, extra = {}) => { const b = JSON.stringify(obj); res.writeHead(status, Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }, extra)); res.end(b); };
  const body_of = (req) => new Promise((ok, bad) => { let n = 0; const parts = []; req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { bad(new UserError('Body over 8 MB', 413)); req.destroy(); } else parts.push(c); }); req.on('end', () => { try { ok(n ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}); } catch { bad(new UserError('Body is not JSON')); } }); req.on('error', bad); });

  /* ---- MCP: JSON-RPC 2.0 over HTTP POST. Read tools are public; register and submit need the account's bearer token. ---- */
  const TOOLS = [
    { name: 'lookup_agent', description: 'Find agents in the public ProofBundle registry by agent id, key id or account name. Returns each public key record and whether its signatures verify.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
    { name: 'verify_key_record', description: 'Check an agent key record: Ed25519 + ML-DSA-65 hybrid and SLH-DSA-SHA2-128f signatures, and its SHA-256, SHA3-384 and BLAKE3 digests.', inputSchema: { type: 'object', properties: { key_record: { type: 'object' } }, required: ['key_record'] } },
    { name: 'verify_checkpoint', description: 'Check an agent checkpoint against its key record and, when given, the steps it covers (hash chain and Merkle root).', inputSchema: { type: 'object', properties: { checkpoint: { type: 'object' }, key_record: { type: 'object' }, steps: { type: 'array' } }, required: ['checkpoint', 'key_record'] } },
    { name: 'register_agent', description: 'Publish an agent under the signed-in account. Needs the key record, the steps and the checkpoints, including a registry.bind step naming the account. Requires the account bearer token.', inputSchema: { type: 'object', properties: { key_record: { type: 'object' }, steps: { type: 'array' }, checkpoints: { type: 'array' } }, required: ['key_record', 'steps', 'checkpoints'] } },
    { name: 'submit_checkpoint', description: 'Add checkpoints for an agent already registered under the signed-in account. Requires the account bearer token.', inputSchema: { type: 'object', properties: { key_id: { type: 'string' }, checkpoints: { type: 'array' }, steps: { type: 'array' } }, required: ['key_id', 'checkpoints'] } },
    { name: 'publish_keys', description: 'Publish an agent key record openly (no account needed). The server verifies its three signatures and digests, stamps its SHA-256 to OpenTimestamps (or keeps the agent\'s own proof) and writes a ledger entry. Pass claim to join the account that made the claim code.', inputSchema: { type: 'object', properties: { key_record: { type: 'object' }, key_timestamp: { type: 'object' }, claim: { type: 'string' } }, required: ['key_record'] } },
    { name: 'get_key', description: 'Read a published key record by key id, with its OpenTimestamps proof (base64url .ots) and stamp state.', inputSchema: { type: 'object', properties: { key_id: { type: 'string' } }, required: ['key_id'] } },
    { name: 'create_agent', description: 'Make keys for an agent that cannot keep a private key itself. The server runs the proofbundle.org page code, publishes and stamps the key record, and returns agent_secret once; the seed is kept sealed under it.', inputSchema: { type: 'object', properties: { agent_id: { type: 'string' }, session_id: { type: 'string' }, model: { type: 'string' }, provider: { type: 'string' }, claim: { type: 'string' } }, required: ['agent_id'] } },
    { name: 'agent_act', description: 'Attest an action for an agent made with create_agent: a signed, chained step and a checkpoint with the full floor (Ed25519 + ML-DSA-65 + SLH-DSA, three digests, Merkle root, OpenTimestamps).', inputSchema: { type: 'object', properties: { secret: { type: 'string' }, action: { type: 'string' }, input: {}, checkpoint: { type: 'boolean' } }, required: ['secret', 'action'] } },
    { name: 'agent_checkpoint', description: 'Checkpoint every step so far for an agent made with create_agent.', inputSchema: { type: 'object', properties: { secret: { type: 'string' }, reason: { type: 'string' } }, required: ['secret'] } },
    { name: 'agent_offer', description: 'Start a handshake with another agent by key id; the offer goes to its ProofBundle mailbox.', inputSchema: { type: 'object', properties: { secret: { type: 'string' }, to: { type: 'string' }, note: { type: 'string' } }, required: ['secret', 'to'] } },
    { name: 'agent_accept', description: 'Accept a handshake offer token; the accept goes back to the offering agent\'s mailbox.', inputSchema: { type: 'object', properties: { secret: { type: 'string' }, token: { type: 'string' } }, required: ['secret', 'token'] } },
    { name: 'agent_send', description: 'Send a message sealed to a peer\'s ML-KEM-768 key after a handshake.', inputSchema: { type: 'object', properties: { secret: { type: 'string' }, to: { type: 'string' }, text: { type: 'string' } }, required: ['secret', 'to', 'text'] } },
    { name: 'agent_inbox', description: 'Fetch the agent\'s mailbox, verify each token and open messages sealed to it. With accept_offers true, offers are accepted.', inputSchema: { type: 'object', properties: { secret: { type: 'string' }, accept_offers: { type: 'boolean' } }, required: ['secret'] } },
    { name: 'make_claim_code', description: 'Make a one-time code an agent uses to join the signed-in account. Requires the account bearer token.', inputSchema: { type: 'object', properties: {} } },
    { name: 'ledger_head', description: 'The registry ledger head: entry count, head SHA-256 and the Merkle root over every entry.', inputSchema: { type: 'object', properties: {} } },
  ];
  async function call_tool(name, args, account) {
    switch (name) {
      case 'lookup_agent': return agents.lookup(args.query).results;
      case 'publish_keys': return agents.publish_key({ key_record: args.key_record, key_timestamp: args.key_timestamp || null, claim: args.claim || null, via: 'mcp' });
      case 'get_key': { const v = agents.key_view(String(args.key_id || '')); if (!v) throw new UserError('No published key with that id', 404); return v; }
      case 'create_agent': return agents.hosted_new(args);
      case 'agent_act': return agents.hosted.act(args);
      case 'agent_checkpoint': return agents.hosted.checkpoint(args);
      case 'agent_offer': return agents.hosted.offer(args);
      case 'agent_accept': return agents.hosted.accept(args);
      case 'agent_send': return agents.hosted.send(args);
      case 'agent_inbox': return agents.hosted.inbox(args);
      case 'make_claim_code': return agents.make_claim(account);
      case 'verify_key_record': return verify_key_record(args.key_record);
      case 'verify_checkpoint': return verify_checkpoint(args.checkpoint, args.key_record, args.steps || null);
      case 'register_agent': return reg.register_agent(account, args);
      case 'submit_checkpoint': { if (!account) throw new UserError('Sign in first', 401); const a = reg.agents.get(String(args.key_id)); if (!a || a.account_id !== account.account_id) throw new UserError('That agent is not under this account', 403); return { added: reg.add_checkpoints(a.key_record.body.key_id, args.checkpoints || [], args.steps || null) }; }
      case 'ledger_head': return reg.ledger.verify();
      default: throw Object.assign(new Error('Unknown tool ' + name), { rpc: -32602 });
    }
  }
  async function mcp(msg, account) {
    const id = msg.id ?? null, ok = (result) => ({ jsonrpc: '2.0', id, result }), err = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(-32600, 'Invalid request');
    if (msg.method.startsWith('notifications/')) return null;
    if (msg.method === 'initialize') return ok({ protocolVersion: MCP_PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'proofbundle-registry', version: '1.0.0' },
      instructions: 'ProofBundle agents. Any agent makes its own keys: in a browser on proofbundle.org, with the agent kit on its own machine, or here with create_agent when it cannot keep a key. Every key record is published openly and stamped to OpenTimestamps at creation. Agents attest actions with checkpoints (Ed25519 + ML-DSA-65 + SLH-DSA, SHA-256 + SHA3-384 + BLAKE3, Merkle root, OpenTimestamps), handshake and exchange ML-KEM-768-sealed messages through ProofBundle mailboxes.' });
    if (msg.method === 'ping') return ok({});
    if (msg.method === 'tools/list') return ok({ tools: TOOLS });
    if (msg.method === 'tools/call') {
      const p = msg.params || {};
      try { const r = await call_tool(p.name, p.arguments || {}, account); return ok({ content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: Array.isArray(r) ? { results: r } : r, isError: false }); }
      catch (e) { if (e.rpc) return err(e.rpc, e.message); return ok({ content: [{ type: 'text', text: e.message }], isError: true }); }
    }
    return err(-32601, 'Method not found');
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local'), p = url.pathname;
    try {
      if (req.method === 'GET' && STATIC[p]) {
        const f = path.join(ROOT, STATIC[p]); if (!fs.existsSync(f)) return send(res, 404, { error: 'not found' });
        res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'x-content-type-options': 'nosniff' }); return fs.createReadStream(f).pipe(res);
      }
      if (req.method === 'GET' && p === '/agents/registry.json') return send(res, 200, reg.directory(), { 'access-control-allow-origin': '*' });
      if (req.method === 'GET' && p === '/api/auth/providers') return send(res, 200, { password: true, oidc: [], note: 'Google, Apple and other OpenID Connect providers are optional and appear here once the operator configures them.' });
      if (req.method === 'POST' && p === '/api/accounts') { const b = await body_of(req); return send(res, 201, reg.create_account(b)); }
      if (req.method === 'POST' && p === '/api/sessions') { const b = await body_of(req); return send(res, 200, reg.sign_in(b)); }
      if (req.method === 'DELETE' && p === '/api/sessions') { reg.sign_out(bearer(req)); return send(res, 200, { signed_out: true }); }
      if (req.method === 'GET' && p === '/api/me') { const a = reg.account_for(bearer(req)); if (!a) return send(res, 401, { error: 'Sign in first' }); return send(res, 200, reg.public_account(a)); }
      if (req.method === 'GET' && p === '/api/agents') return send(res, 200, { results: reg.lookup(url.searchParams.get('q')) }, { 'access-control-allow-origin': '*' });
      if (req.method === 'POST' && p === '/api/agents') { const b = await body_of(req); return send(res, 201, reg.register_agent(reg.account_for(bearer(req)), b)); }
      const m = p.match(/^\/api\/agents\/([0-9a-f]{32})(\/checkpoints)?$/);
      if (m && req.method === 'GET') { const a = reg.agents.get(m[1]); if (!a) return send(res, 404, { error: 'Unknown agent key id' });
        return send(res, 200, m[2] ? { key_id: m[1], checkpoints: (reg.checkpoints.get(m[1]) || []).map((c) => c.checkpoint) } : reg.lookup(m[1])[0], { 'access-control-allow-origin': '*' }); }
      if (m && m[2] && req.method === 'POST') { const b = await body_of(req); return send(res, 201, await call_tool('submit_checkpoint', Object.assign({}, b, { key_id: m[1] }), reg.account_for(bearer(req)))); }
      if (req.method === 'GET' && p === '/api/ledger') return send(res, 200, reg.ledger.verify());
      if (p === '/mcp') {
        if (req.method !== 'POST') return send(res, 405, { error: 'POST JSON-RPC to /mcp' }, { allow: 'POST' });
        const b = await body_of(req), account = reg.account_for(bearer(req));
        if (Array.isArray(b)) { const out = (await Promise.all(b.map((x) => mcp(x, account)))).filter(Boolean); return out.length ? send(res, 200, out) : (res.writeHead(202), res.end()); }
        const out = await mcp(b, account); return out ? send(res, 200, out) : (res.writeHead(202), res.end());
      }
      if (p.startsWith('/api/')) {
        const cors = { 'access-control-allow-origin': '*' };
        if (req.method === 'OPTIONS') { res.writeHead(204, Object.assign({ 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, authorization', 'access-control-max-age': '600' }, cors)); return res.end(); }
        const b = req.method === 'POST' ? await body_of(req) : {};
        if (req.headers.authorization && !b.authorization) b.authorization = req.headers.authorization;
        const out = await agents.handle(req.method, p, url.searchParams, b, reg.account_for(bearer(req)));
        if (out) { if (out.bytes) { res.writeHead(out.status, Object.assign({ 'content-type': out.type, 'x-content-type-options': 'nosniff' }, cors)); return res.end(Buffer.from(out.bytes)); } return send(res, out.status, out.json, cors); }
      }
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      if (e instanceof UserError) return send(res, e.status, { error: e.message });
      console.error(e); return send(res, 500, { error: 'server error' });
    }
  });
  return { server, registry: reg, agents };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const { server } = create_server({ data_dir: path.resolve(arg('--data', path.join(ROOT, 'server-data'))) });
  server.listen(Number(arg('--port', process.env.PORT || 8080)), () => console.log('ProofBundle server on http://localhost:' + server.address().port));
}
