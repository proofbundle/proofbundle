#!/usr/bin/env node
// ProofBundle site server (2026-12-17): serves the proofbundle.org page, accounts, the public agent registry,
// and an MCP endpoint, with no dependencies beyond Node and this repository's own crypto.
//   node server/proofbundle-server.mjs [--port 8080] [--data ./server-data]
// Accounts: email + password (PBKDF2-HMAC-SHA256, his implementation). Google, Apple and other OpenID Connect
// providers are optional ways in and are listed at /api/auth/providers once configured; none are configured here.
// Agents: create keys in their own browser or runtime; the server only stores and verifies public records.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { Registry, UserError, verify_key_record, verify_checkpoint } from './registry-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = { '/': 'index.html', '/index.html': 'index.html', '/proofbundle.html': 'proofbundle.html', '/account': 'account.html', '/account.html': 'account.html', '/agents.json': 'agents.json' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const MAX_BODY = 8 * 1024 * 1024;
const MCP_PROTOCOL = '2025-06-18';

export function create_server({ data_dir }) {
  const reg = new Registry(data_dir);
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
    { name: 'ledger_head', description: 'The registry ledger head: entry count, head SHA-256 and the Merkle root over every entry.', inputSchema: { type: 'object', properties: {} } },
  ];
  function call_tool(name, args, account) {
    switch (name) {
      case 'lookup_agent': return reg.lookup(args.query);
      case 'verify_key_record': return verify_key_record(args.key_record);
      case 'verify_checkpoint': return verify_checkpoint(args.checkpoint, args.key_record, args.steps || null);
      case 'register_agent': return reg.register_agent(account, args);
      case 'submit_checkpoint': { if (!account) throw new UserError('Sign in first', 401); const a = reg.agents.get(String(args.key_id)); if (!a || a.account_id !== account.account_id) throw new UserError('That agent is not under this account', 403); return { added: reg.add_checkpoints(a.key_record.body.key_id, args.checkpoints || [], args.steps || null) }; }
      case 'ledger_head': return reg.ledger.verify();
      default: throw Object.assign(new Error('Unknown tool ' + name), { rpc: -32602 });
    }
  }
  function mcp(msg, account) {
    const id = msg.id ?? null, ok = (result) => ({ jsonrpc: '2.0', id, result }), err = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(-32600, 'Invalid request');
    if (msg.method.startsWith('notifications/')) return null;
    if (msg.method === 'initialize') return ok({ protocolVersion: MCP_PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'proofbundle-registry', version: '1.0.0' },
      instructions: 'ProofBundle agent registry. Agents make their own keys on proofbundle.org (or with the page API) and sign every step; this server verifies and publishes public key records and checkpoints. It never holds private keys.' });
    if (msg.method === 'ping') return ok({});
    if (msg.method === 'tools/list') return ok({ tools: TOOLS });
    if (msg.method === 'tools/call') {
      const p = msg.params || {};
      try { const r = call_tool(p.name, p.arguments || {}, account); return ok({ content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: Array.isArray(r) ? { results: r } : r, isError: false }); }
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
      if (m && m[2] && req.method === 'POST') { const b = await body_of(req); return send(res, 201, call_tool('submit_checkpoint', Object.assign({}, b, { key_id: m[1] }), reg.account_for(bearer(req)))); }
      if (req.method === 'GET' && p === '/api/ledger') return send(res, 200, reg.ledger.verify());
      if (p === '/mcp') {
        if (req.method !== 'POST') return send(res, 405, { error: 'POST JSON-RPC to /mcp' }, { allow: 'POST' });
        const b = await body_of(req), account = reg.account_for(bearer(req));
        if (Array.isArray(b)) { const out = b.map((x) => mcp(x, account)).filter(Boolean); return out.length ? send(res, 200, out) : (res.writeHead(202), res.end()); }
        const out = mcp(b, account); return out ? send(res, 200, out) : (res.writeHead(202), res.end());
      }
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      if (e instanceof UserError) return send(res, e.status, { error: e.message });
      console.error(e); return send(res, 500, { error: 'server error' });
    }
  });
  return { server, registry: reg };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const { server } = create_server({ data_dir: path.resolve(arg('--data', path.join(ROOT, 'server-data'))) });
  server.listen(Number(arg('--port', process.env.PORT || 8080)), () => console.log('ProofBundle server on http://localhost:' + server.address().port));
}
