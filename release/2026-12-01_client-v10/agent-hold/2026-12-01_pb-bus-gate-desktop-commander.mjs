#!/usr/bin/env node
// 2026-12-01_pb-bus-gate-desktop-commander.mjs, written by claude-opus-5-5 (swarm-hold lane) on 2026-12-01. Built and tested; NOT installed.
// The request step of the Desktop Commander stdio path, held on the browser verifier:
//   node <this> -- <server command> [args...]        e.g.  node <this> -- node ~/claude-live/2026-11-30_desktop-commander-stdio-recorder.mjs -- <dc server>
// Client lines reach the server in their original order. A tools/call request is held until the verifier's verdict on it:
// VERIFIED -> the request line is forwarded byte for byte; any other outcome (NO_VERDICT on timeout included) -> the server never
// sees it, and the client receives a JSON-RPC result with isError true naming the outcome. Lines from the server pass whole
// (line-buffered, so an answer this gate writes never splits a server line). No listener, no background process: it starts
// with the server and exits with it. Missing configuration holds every tools/call (fails closed).
// Env: PB_BUS · PB_AGENT_ID · PB_AGENT_HOME · PB_VERDICT_TIMEOUT_S (default 30) · PB_REPO, as in the submitter.
import { spawn } from 'node:child_process';
const { submitAndWait, defaultHome } = await import(new URL('./2026-12-01_pb-bus-submit-and-wait.mjs', import.meta.url).href);
const at = process.argv.indexOf('--');
if (at < 0 || !process.argv[at + 1]) { process.stderr.write('usage: gate -- <server command> [args...]\n'); process.exit(64); }
const env = process.env, timeoutMs = Number(env.PB_VERDICT_TIMEOUT_S || 30) * 1000;
const log = s => process.stderr.write('[pb-bus-gate ' + (env.PB_AGENT_ID || '?') + '] ' + s + '\n');
const child = spawn(process.argv[at + 1], process.argv.slice(at + 2), { stdio: ['pipe', 'pipe', 'inherit'] });
child.on('error', e => { log('server spawn failed: ' + e.message); process.exit(70); });
child.stdin.on('error', () => {}); process.stdout.on('error', () => {});
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => { try { child.kill(s); } catch {} });
const lines = onLine => { let buf = ''; return chunk => { buf += chunk.toString('utf8'); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i + 1); buf = buf.slice(i + 1); onLine(l); } }; };
child.stdout.on('data', lines(l => process.stdout.write(l)));
let queue = Promise.resolve();
async function handle(line) {
  let m = null; try { m = JSON.parse(line); } catch {}
  if (!m || m.method !== 'tools/call' || m.id === undefined) { child.stdin.write(line); return; }
  const tool = m.params?.name ?? null;
  let r;
  if (!env.PB_BUS || !env.PB_AGENT_ID) r = { outcome: 'NOT_CONFIGURED', reasons: ['PB_BUS and PB_AGENT_ID are not set'] };
  else { try { r = await submitAndWait({ bus: env.PB_BUS, agent: env.PB_AGENT_ID, home: env.PB_AGENT_HOME || defaultHome(), timeoutMs, harness: 'desktop-commander tools/call', tool, input: m.params?.arguments ?? null, cwd: process.cwd(), context: { jsonrpc_id: m.id } }); }
    catch (e) { r = { outcome: 'SUBMIT_ERROR', reasons: [e.message] }; } }
  log(tool + ' id ' + JSON.stringify(m.id) + ' -> ' + r.outcome + (r.envelope_hash ? ' envelope ' + r.envelope_hash.slice(0, 16) + '… seq ' + r.seq : '') + (r.verdict_seq !== undefined ? ' verdict ' + r.verdict_seq : '') + ' ' + (r.elapsed_ms ?? '') + ' ms');
  if (r.outcome === 'VERIFIED') { child.stdin.write(line); return; }
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { isError: true, content: [{ type: 'text', text: 'ProofBundle verifier hold: ' + r.outcome + ' for ' + tool + (r.envelope_hash ? ' (envelope ' + r.envelope_hash.slice(0, 16) + '…, seq ' + r.seq + ')' : '') + '. ' + (r.reasons || []).slice(-1).join('') + ' The call was not passed to the server.' }] } }) + '\n');
}
process.stdin.on('data', lines(l => { queue = queue.then(() => handle(l)).catch(e => log('gate error: ' + e.message)); }));
process.stdin.on('end', () => { queue.finally(() => child.stdin.end()); });
child.on('close', code => { queue.finally(() => { process.exitCode = code === null ? 1 : code; }); });
