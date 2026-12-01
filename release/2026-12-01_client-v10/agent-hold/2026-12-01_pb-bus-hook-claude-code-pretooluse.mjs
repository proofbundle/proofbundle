#!/usr/bin/env node
// 2026-12-01_pb-bus-hook-claude-code-pretooluse.mjs, written by claude-opus-5-5 (swarm-hold lane) on 2026-12-01. Built and tested; NOT installed.
// Claude Code PreToolUse hook body: the tool call is proposed to the browser verifier before it runs and runs only on VERIFIED.
// stdin: Claude Code hook JSON (session_id, transcript_path, cwd, hook_event_name, tool_name, tool_input, tool_use_id, permission_mode).
// exit 0 on VERIFIED (nothing on stdout, so Claude Code's own permission flow still applies: this hook adds a hold, never an allow);
// exit 2 on anything else, which makes Claude Code block the call and show stderr to the model: the outcome, the envelope hash and
// the verifier's last reason. Missing configuration also exits 2 (fails closed).
// Env: PB_BUS (bus folder chosen in the client) · PB_AGENT_ID (agent registered in the client from its PB-AGENT-REGISTRATION-1 request)
//      PB_AGENT_HOME (key home, pb-act layout; default PB_ACT_HOME or ~/.proofbundle/pb-act) · PB_VERDICT_TIMEOUT_S (default 30)
//      PB_REPO (repository with crypto/, default ~/src/proofbundle)
import fs from 'node:fs';
const { submitAndWait, defaultHome } = await import(new URL('./2026-12-01_pb-bus-submit-and-wait.mjs', import.meta.url).href);
const hold = m => { process.stderr.write('ProofBundle verifier hold: ' + m + '\n'); process.exit(2); };
let input;
try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (e) { hold('hook stdin is not JSON (' + e.message + '); tool call held'); }
const env = process.env;
if (!env.PB_BUS || !env.PB_AGENT_ID) hold('PB_BUS and PB_AGENT_ID are not set; tool call held');
let r;
try {
  r = await submitAndWait({ bus: env.PB_BUS, agent: env.PB_AGENT_ID, home: env.PB_AGENT_HOME || defaultHome(), timeoutMs: Number(env.PB_VERDICT_TIMEOUT_S || 30) * 1000,
    harness: 'claude-code ' + (input.hook_event_name || 'PreToolUse'), tool: input.tool_name ?? null, input: input.tool_input ?? null, cwd: input.cwd || process.cwd(),
    context: { hook_event_name: input.hook_event_name ?? null, session_id: input.session_id ?? null, tool_use_id: input.tool_use_id ?? null, transcript_path: input.transcript_path ?? null, permission_mode: input.permission_mode ?? null } });
} catch (e) { hold('submitter failed: ' + e.message + '; tool call held'); }
process.stderr.write(JSON.stringify(r) + '\n');
if (r.outcome === 'VERIFIED') process.exit(0);
hold(r.outcome + ' for ' + (input.tool_name || '?') + ' (envelope ' + String(r.envelope_hash || '').slice(0, 16) + '…, seq ' + r.seq + '): ' + (r.reasons || []).slice(-1).join(''));
