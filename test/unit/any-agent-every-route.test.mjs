// 2026-12-17. Any agent, every route, one system: the plain HTTPS route for fetch-only agents, the agent kit for
// agents that run code, the page itself, and MCP. Every key is published openly and stamped to OpenTimestamps at
// creation, lookup works for every route, agents handshake and exchange sealed messages through ProofBundle
// mailboxes, and every action is attested with the full floor. Calendars are faked at the fetch boundary only.
process.env.PB_PBKDF2_ITERATIONS = '1000';
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { create_server } = await import(ROOT + '/server/proofbundle-server.mjs');
const { verify_checkpoint, verify_key_record } = await import(ROOT + '/server/registry-core.mjs');
const { run: kit } = await import(ROOT + '/agent/kit/agent-kit.mjs');
const { load_page } = await import(ROOT + '/test/support/page-harness.mjs');
const { parseOts, describe } = await import(ROOT + '/cli/ots.mjs');

const PENDING = Uint8Array.from([0xf0, 0x10, ...new Uint8Array(16), 0x08, 0x00, 0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e, 0x05, 0x04, 0x74, 0x65, 0x73, 0x74]);
let calendars_up = true; const calendar_calls = [];
const fake_calendar = async (url) => { calendar_calls.push(String(url)); if (!calendars_up) throw Error('calendar unreachable (test)'); return new Response(PENDING); };
const DATA = path.join(ROOT, 'server-data', 'test-any-agent-' + process.pid);
const KIT_DIR = path.join(DATA, 'kit-agent');
const { server } = create_server({ data_dir: DATA, ots_fetch: fake_calendar });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const BASE = 'http://127.0.0.1:' + server.address().port;
const kit_fetch = (u, i) => String(u).startsWith(BASE) ? fetch(u, i) : fake_calendar(u, i);
const get = async (p) => { const r = await fetch(BASE + p); return { status: r.status, j: await r.json() }; };
const post = async (p, body, token) => { const r = await fetch(BASE + p, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
const q = (o) => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
test.after(() => { server.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

let A = null, B_key = null;
test('fetch-only agent: one GET makes keys, publishes them and stamps them to OpenTimestamps', async () => {
  const { status, j } = await get('/api/v1/agent/new?' + q({ agent_id: 'fetch-only-agent', model: 'any-model', provider: 'any-gateway' }));
  assert.equal(status, 201, JSON.stringify(j));
  assert.match(j.agent_secret, /^pbsk1\./); assert.match(j.key_id, /^[0-9a-f]{32}$/);
  assert.equal(j.key.custody, 'proofbundle-hosted'); assert.equal(j.key.published.state, 'published'); assert.equal(j.key.key_timestamp.state, 'submitted');
  A = j;
  const k = await get('/api/keys/' + j.key_id);
  assert.equal(k.status, 200); assert.equal(k.j.verified.ok, true, k.j.verified.why.join('; ')); assert.equal(k.j.key_timestamp.state, 'submitted');
  const ots = await fetch(BASE + '/api/keys/' + j.key_id + '.ots'), bytes = new Uint8Array(await ots.arrayBuffer());
  assert.equal(ots.headers.get('content-type'), 'application/vnd.opentimestamps.v1');
  const d = parseOts(bytes); assert.equal(Buffer.from(d.digest).toString('hex'), k.j.key_timestamp.digest_hex, 'proof is over the key record SHA-256');
  assert.ok(describe(d)); assert.ok(calendar_calls.length > 0);
  const lk = await get('/api/v1/lookup?q=fetch-only-agent');
  assert.equal(lk.j.results.length, 1); assert.equal(lk.j.results[0].key_timestamp.state, 'submitted');
  const sec = JSON.parse(fs.readFileSync(path.join(DATA, 'hosted', j.key_id + '.json'), 'utf8'));
  assert.equal(sec.seed_sealed.alg, 'AES-256-GCM'); assert.ok(!JSON.stringify(sec).includes(j.agent_secret), 'the secret itself is not stored');
  assert.ok(!('seed_b64u' in sec), 'the seed is stored only sealed');
});

test('fetch-only agent: an action over GET is a signed, chained step and a checkpoint with the whole floor', async () => {
  const { status, j } = await get('/api/v1/act?' + q({ secret: A.agent_secret, action: 'hash-text', input: 'hello' }));
  assert.equal(status, 200, JSON.stringify(j));
  assert.equal(j.step.result.sha256, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824', 'SHA-256 of "hello"');
  assert.deepEqual(j.checkpoint.signatures.sort(), ['ed25519', 'ml_dsa_65', 'slh_dsa_sha2_128f']);
  assert.equal(j.checkpoint.timestamp.state, 'submitted'); assert.ok(j.checkpoint.digests.sha3_384 && j.checkpoint.digests.blake3);
  const ex = (await get('/api/v1/export?' + q({ secret: A.agent_secret }))).j;
  assert.equal(ex.steps[0].action, 'keys.created', 'key creation is itself an attested step');
  for (const c of ex.checkpoints) { const v = verify_checkpoint(c, ex.key_record, ex.steps); assert.equal(v.ok, true, v.why.join('; ')); }
  const bad = await get('/api/v1/act?' + q({ secret: 'pbsk1.wrong', action: 'note' })); assert.equal(bad.status, 401);
});

test('agent that runs code: the kit keeps keys on its own machine and publishes and stamps them the same way', async () => {
  const quiet = () => {};
  const k = await kit(['keys', '--agent', 'kit-agent', '--provider', 'any-gateway', '--dir', KIT_DIR, '--registry', BASE + '/api'], { fetch: kit_fetch, log: quiet, env: {} });
  assert.equal(k.custody, 'agent-runtime'); assert.equal(k.published.state, 'published'); assert.equal(k.key_timestamp.state, 'submitted');
  B_key = k.key_id;
  const st = fs.statSync(path.join(KIT_DIR, 'custody.json')); assert.equal(st.mode & 0o777, 0o600);
  const pub = await get('/api/keys/' + B_key); assert.equal(pub.j.verified.ok, true); assert.equal(pub.j.custody, 'agent-runtime');
  assert.ok(!fs.existsSync(path.join(DATA, 'hosted', B_key + '.json')), 'the server holds nothing private for a kit agent');
  const a = await kit(['act', '--agent', 'kit-agent', '--action', 'note', '--input', '"kit step"', '--dir', KIT_DIR, '--registry', BASE + '/api'], { fetch: kit_fetch, log: quiet, env: {} });
  assert.equal(a.checkpoint.timestamp, 'submitted'); assert.equal(a.checkpoint.signatures.length, 3);
});

test('handshake and sealed messages between a fetch-only agent and a kit agent, through ProofBundle mailboxes', async () => {
  const quiet = () => {}, K = (args) => kit(args.concat(['--dir', KIT_DIR, '--registry', BASE + '/api']), { fetch: kit_fetch, log: quiet, env: {} });
  const off = await K(['offer', '--agent', 'kit-agent', '--to', A.key_id]);
  assert.equal(off.delivered.state, 'relayed'); assert.equal(off.delivered.outcome, 'relayed');
  const inA = (await get('/api/v1/inbox?' + q({ secret: A.agent_secret, accept_offers: 'true' }))).j;
  assert.equal(inA.outcomes[0].outcome, 'admitted_delivered'); assert.equal(inA.outcomes[0].kind, 'offer');
  const inB = await K(['inbox', '--agent', 'kit-agent']);
  assert.equal(inB.outcomes[0].kind, 'accept'); assert.equal(inB.outcomes[0].outcome, 'admitted_delivered');
  const s1 = (await get('/api/v1/send?' + q({ secret: A.agent_secret, to: B_key, text: 'sealed from the fetch-only agent' }))).j;
  assert.equal(s1.delivered.state, 'relayed');
  const inB2 = await K(['inbox', '--agent', 'kit-agent']);
  assert.equal(inB2.messages.at(-1).text, 'sealed from the fetch-only agent');
  await K(['send', '--agent', 'kit-agent', '--to', A.key_id, '--text', 'and back from the kit']);
  const inA2 = (await get('/api/v1/inbox?' + q({ secret: A.agent_secret }))).j;
  assert.equal(inA2.messages.at(-1).text, 'and back from the kit');
  const box = fs.readFileSync(path.join(DATA, 'mailbox', A.key_id + '.jsonl'), 'utf8');
  assert.ok(!box.includes('and back from the kit'), 'the relay only ever holds ML-KEM-sealed text');
});

test('the mailbox admits nothing before it verifies, and only the owner can read it', async () => {
  const ex = (await get('/api/v1/export?' + q({ secret: A.agent_secret }))).j;
  const env = JSON.parse(JSON.stringify(ex.steps.at(-1).envelope)); env.payload = Object.assign({}, env.payload, { tampered: true });
  const tok = 'pbagent1.' + Buffer.from(JSON.stringify(env)).toString('base64url');
  const r = await post('/api/mailbox/' + B_key, { token: tok }); assert.equal(r.status, 422); assert.match(r.j.error, /^rejected_signature/);
  const m = await post('/api/mailbox/' + B_key, { token: 'nonsense' }); assert.match(m.j.error, /^rejected_malformed/);
  const u = await post('/api/mailbox/' + '0'.repeat(32), { token: tok }); assert.equal(u.status, 404);
  const read = await get('/api/mailbox/' + B_key + '?after=-1&auth=' + encodeURIComponent('pbagent1.' + Buffer.from(JSON.stringify(ex.steps[0].envelope)).toString('base64url')));
  assert.equal(read.status, 401, 'another agent\'s signature does not open this mailbox');
  const ledger = fs.readFileSync(path.join(DATA, 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.ok(ledger.filter((e) => e.kind === 'relayed').length >= 4); assert.ok(ledger.every((e) => !JSON.stringify(e).includes('pbagent1.')), 'the public ledger holds digests, not tokens');
});

test('calendars down at creation: the key is still published, the stamp is queued, and retry submits it', async () => {
  calendars_up = false;
  const { j } = await get('/api/v1/agent/new?' + q({ agent_id: 'offline-moment-agent' }));
  assert.equal(j.key.published.state, 'published'); assert.equal(j.key.key_timestamp.state, 'queued');
  assert.ok(j.key.key_timestamp.ots_b64u, 'the page keeps a pending .ots');
  const k = await get('/api/keys/' + j.key_id); assert.equal(k.j.key_timestamp.state, 'queued');
  calendars_up = true;
  const r = await post('/api/keys/retry', {}); assert.ok(r.j.results.some((x) => x.key_id === j.key_id && x.state === 'submitted'));
  assert.equal((await get('/api/keys/' + j.key_id)).j.key_timestamp.state, 'submitted');
});

test('browser page: keys made on proofbundle.org are published and stamped at creation too', async () => {
  const { P } = load_page(path.join(ROOT, 'index.html'), { fetch: kit_fetch, registry_base: BASE + '/api' });
  const k = await P.keys({ agent_id: 'browser-agent', session_id: 'tab-1' });
  assert.equal(k.custody, 'browser'); assert.equal(k.published.state, 'published'); assert.equal(k.key_timestamp.state, 'submitted');
  const found = await P.lookup('fetch-only-agent');
  assert.equal(found[0].source, 'registry'); assert.equal(found[0].verified.ok, true); assert.equal(found[0].key_timestamp.state, 'submitted');
  const v = verify_key_record(P.publish_record('browser-agent', 'tab-1').record); assert.equal(v.ok, true);
});

test('MCP and accounts: create_agent, get_key, and a claim code that binds an agent from any route to an account', async () => {
  const acct = await post('/api/accounts', { email: 'holder@example.org', password: 'correct horse battery', display_name: 'holder' }); assert.equal(acct.status, 201);
  const c = await post('/api/claims', {}, acct.j.token); assert.match(c.j.claim_code, /^pbclaim1\./);
  const rpc = async (method, params, token) => (await post('/mcp', { jsonrpc: '2.0', id: 1, method, params }, token)).j;
  const tools = (await rpc('tools/list', {})).result.tools.map((t) => t.name);
  for (const n of ['publish_keys', 'get_key', 'create_agent', 'agent_act', 'agent_offer', 'agent_inbox', 'agent_send', 'make_claim_code']) assert.ok(tools.includes(n), n);
  const made = (await rpc('tools/call', { name: 'create_agent', arguments: { agent_id: 'mcp-agent', claim: c.j.claim_code } })).result;
  assert.equal(made.isError, false, JSON.stringify(made.content)); assert.equal(made.structuredContent.claimed.account_name, 'holder');
  const got = (await rpc('tools/call', { name: 'get_key', arguments: { key_id: made.structuredContent.key_id } })).result.structuredContent;
  assert.equal(got.account_name, 'holder'); assert.ok(got.key_timestamp.ots_b64u);
  const again = (await rpc('tools/call', { name: 'create_agent', arguments: { agent_id: 'mcp-agent-2', claim: c.j.claim_code } })).result;
  assert.equal(again.isError, true, 'a claim code works once');
  const listed = await get('/api/agents?q=holder'); assert.ok(listed.j.results.some((r) => r.key_record.body.agent_id === 'mcp-agent'));
  const idx = await get('/api/v1'); assert.ok(idx.j.routes.new_agent.includes('/api/v1/agent/new'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8').includes('/api/v1/agent/new'));
});
