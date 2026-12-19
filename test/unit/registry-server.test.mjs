// The ProofBundle server: accounts, the public agent registry and the MCP endpoint, exercised with agents made
// by the real proofbundle.org page code (test/support/page-harness.mjs). Runs on a random local port.
process.env.PB_PBKDF2_ITERATIONS = '2000';   // fast for tests; the server default is 100000
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
const { create_server } = await import('../../server/proofbundle-server.mjs');
const { Ledger } = await import('../../server/registry-core.mjs');
const { load_page } = await import('../support/page-harness.mjs');
const PAGE = new URL('../../index.html', import.meta.url).pathname;

const scratch = new URL('../../server-data/', import.meta.url).pathname; fs.mkdirSync(scratch, { recursive: true });   // gitignored; never the system temp folder
const data_dir = fs.mkdtempSync(path.join(scratch, 'test-'));
const { server } = create_server({ data_dir });
server.keepAliveTimeout = 120000;   // the page code signs synchronously for seconds in this same process; keep idle sockets open across that
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = 'http://127.0.0.1:' + server.address().port;
test.after(() => { server.close(); fs.rmSync(data_dir, { recursive: true, force: true }); });
const call = async (method, route, body, token) => { const r = await fetch(base + route, { method, headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}), body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; };
const mcp = (msg, token) => call('POST', '/mcp', Object.assign({ jsonrpc: '2.0', id: 1 }, msg), token);
// page fetch: the registry goes to this server, OpenTimestamps calendars are unreachable here
const page_fetch = (url, init) => String(url).startsWith(base) ? fetch(url, init).catch((e) => { throw Error('fetch ' + url + ': ' + (e.cause && e.cause.message || e.message)); }) : Promise.reject(Error('calendar not reachable in test'));

let token, account_id, other_token;
test('accounts: create, sign in, wrong password, duplicate email, /api/me', async () => {
  const c = await call('POST', '/api/accounts', { email: 'Operator@Example.org', password: 'correct horse battery', display_name: 'Operator' });
  assert.equal(c.status, 201); assert.match(c.body.token, /^pbs_[0-9a-f]{64}$/); account_id = c.body.account.account_id;
  assert.equal((await call('POST', '/api/accounts', { email: 'operator@example.org', password: 'another password 1' })).status, 409);
  assert.equal((await call('POST', '/api/accounts', { email: 'x@y.z', password: 'short' })).status, 400);
  assert.equal((await call('POST', '/api/sessions', { email: 'operator@example.org', password: 'wrong password!!' })).status, 401);
  const s = await call('POST', '/api/sessions', { email: 'operator@example.org', password: 'correct horse battery' }); assert.equal(s.status, 200); token = s.body.token;
  const me = await call('GET', '/api/me', null, token); assert.equal(me.body.account_id, account_id); assert.equal(me.body.display_name, 'Operator');
  assert.equal((await call('GET', '/api/me')).status, 401);
  other_token = (await call('POST', '/api/accounts', { email: 'second@example.org', password: 'second account pw' })).body.token;
  const p = await call('GET', '/api/auth/providers'); assert.equal(p.body.password, true); assert.deepEqual(p.body.oidc, []);
});

test('an agent made on the page publishes under the account; lookup, registry.json and checkpoints verify', async () => {
  const { P } = load_page(PAGE, { fetch: page_fetch, origin: base });
  const k = await P.keys({ agent_id: 'claude-code', session_id: 'reg-1' });
  await P.act({ agent_id: 'claude-code', session_id: 'reg-1', action: 'hash-text', input: 'hello registry' });
  const out = await P.registry_publish('claude-code', 'reg-1', token);
  assert.equal(out.key_id, k.key_id); assert.equal(out.account.account_id, account_id); assert.ok(out.checkpoints_added >= 3);
  const look = await call('GET', '/api/agents?q=claude-code'); assert.equal(look.body.results.length, 1); assert.equal(look.body.results[0].verified.ok, true); assert.equal(look.body.results[0].account_name, 'Operator');
  const dir = await call('GET', '/agents/registry.json'); assert.equal(dir.body.agents.length, 1); assert.equal(dir.body.ledger.ok, true);
  const cps = await call('GET', '/api/agents/' + k.key_id + '/checkpoints'); assert.equal(cps.body.checkpoints.length, out.checkpoints_added);
  // a second browser finds the agent through the site registry and verifies it there
  const other = load_page(PAGE, { fetch: page_fetch, origin: base }).P, r = await other.lookup(k.key_id);
  assert.equal(r.length, 1); assert.equal(r[0].verified.ok, true);
  // the same key cannot be claimed by another account, and a forged binding is refused
  const steal = await call('POST', '/api/agents', { key_record: P.publish_record('claude-code', 'reg-1').record, steps: P.actions('claude-code', 'reg-1'), checkpoints: P.checkpoints('claude-code', 'reg-1') }, other_token);
  assert.equal(steal.status, 409);
  const { P: P2 } = load_page(PAGE, { fetch: page_fetch, origin: base }); await P2.keys({ agent_id: 'codex', session_id: 'reg-2' });
  const no_bind = await call('POST', '/api/agents', { key_record: P2.publish_record('codex', 'reg-2').record, steps: P2.actions('codex', 'reg-2'), checkpoints: P2.checkpoints('codex', 'reg-2') }, token);
  assert.equal(no_bind.status, 422); assert.match(no_bind.body.error, /registry\.bind/);
  const unsigned = await call('POST', '/api/agents', { key_record: P2.publish_record('codex', 'reg-2').record, steps: [], checkpoints: [] });
  assert.equal(unsigned.status, 401);
});

test('MCP: initialize, tools/list, lookup and verification tools, auth on writes', async () => {
  const init = await mcp({ method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.equal(init.body.result.serverInfo.name, 'proofbundle-registry');
  const tools = (await mcp({ method: 'tools/list' })).body.result.tools.map((t) => t.name);
  assert.deepEqual(tools, ['lookup_agent', 'verify_key_record', 'verify_checkpoint', 'register_agent', 'submit_checkpoint', 'publish_keys', 'get_key', 'create_agent', 'agent_act', 'agent_checkpoint', 'agent_offer', 'agent_accept', 'agent_send', 'agent_inbox', 'make_claim_code', 'ledger_head']);
  const look = await mcp({ method: 'tools/call', params: { name: 'lookup_agent', arguments: { query: 'claude-code' } } });
  const found = JSON.parse(look.body.result.content[0].text); assert.equal(found.length, 1); assert.equal(found[0].verified.ok, true);
  const kr = found[0].key_record, cps = (await call('GET', '/api/agents/' + kr.body.key_id + '/checkpoints')).body.checkpoints;
  const v = JSON.parse((await mcp({ method: 'tools/call', params: { name: 'verify_checkpoint', arguments: { checkpoint: cps[cps.length - 1], key_record: kr } } })).body.result.content[0].text);
  assert.equal(v.ok, true, v.why.join('; '));
  const bad = JSON.parse(JSON.stringify(kr)); bad.body.agent_id = 'someone-else';
  const vb = (await mcp({ method: 'tools/call', params: { name: 'verify_key_record', arguments: { key_record: bad } } })).body.result.structuredContent; assert.equal(vb.ok, false);
  const w = (await mcp({ method: 'tools/call', params: { name: 'register_agent', arguments: { key_record: kr, steps: [], checkpoints: [] } } })).body.result; assert.equal(w.isError, true); assert.match(w.content[0].text, /Sign in/);
  assert.equal((await mcp({ method: 'nope' })).body.error.code, -32601);
  const head = (await mcp({ method: 'tools/call', params: { name: 'ledger_head', arguments: {} } })).body.result.structuredContent; assert.equal(head.ok, true); assert.match(head.merkle_root, /^[0-9a-f]{64}$/);
});

test('the ledger is append-only and hash-chained; an edited line is caught on restart', async () => {
  const file = path.join(data_dir, 'ledger.jsonl'), lines = fs.readFileSync(file, 'utf8').trim().split('\n');
  assert.ok(lines.length >= 6);
  assert.equal(new Ledger(file).verify().ok, true);
  assert.equal(lines.some((l) => /correct horse|"password"/.test(l)), false);   // no passwords, only PBKDF2 hashes
  assert.equal(lines.some((l) => /pbs_[0-9a-f]{64}/.test(l)), false);          // no session tokens, only their SHA-256
  const copy = path.join(data_dir, 'edited.jsonl'), e = JSON.parse(lines[1]); e.data.display_name = 'Mallory';
  fs.writeFileSync(copy, [lines[0], JSON.stringify(e), ...lines.slice(2)].join('\n') + '\n');
  assert.throws(() => new Ledger(copy), /does not verify/);
});
