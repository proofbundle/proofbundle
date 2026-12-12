// Local Claude Code adapter for the ProofBundle conversation worker.
import { readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { randomUUID } from '../../crypto/random.mjs';
import { CONVERSATION, MAX_RECORD, parse, requireWire } from '../conversation-wire.mjs';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
try {
  const [binary, workspace, model] = process.argv.slice(2);
  requireWire((process.argv.length === 4 || process.argv.length === 5) &&
    isAbsolute(binary) && isAbsolute(workspace) && statSync(workspace).isDirectory(),
    'Usage: node claude-code.mjs /absolute/path/to/claude /absolute/workspace [model]');
  const input = parse(readFileSync(0));
  requireWire(input?.schema === CONVERSATION && ['provider-native', 'verifier-restored'].includes(input.mode) &&
    typeof input.request?.text === 'string' && input.request.text.length && Array.isArray(input.context),
    'Invalid verified conversation request');

  const args = ['--print', '--output-format', 'json', '--safe-mode', '--strict-mcp-config', '--no-chrome', '--tools', ''];
  if (model) args.push('--model', model);
  let prompt = input.request.text;
  let reference = null;
  if (input.mode === 'provider-native') {
    requireWire(input.conversation_ref === null ||
      (typeof input.conversation_ref === 'string' && UUID.test(input.conversation_ref)),
      'Native Claude Code continuation requires a session UUID');
    reference = input.conversation_ref ?? randomUUID();
    args.push(input.conversation_ref ? '--resume' : '--session-id', reference);
  } else {
    args.push('--no-session-persistence');
    prompt = JSON.stringify({
      instruction: 'Use the verified conversation history as context and respond to current_input.',
      history: input.context.map(({ role, text }) => ({ role, text })),
      current_input: input.request.text,
    });
  }

  const result = spawnSync(binary, args, {
    cwd: workspace, input: prompt, timeout: 150000, maxBuffer: MAX_RECORD,
  });
  if (result.error) {
    const reasons = { ETIMEDOUT: 'Claude Code exceeded the 150-second adapter deadline; provider outcome remains unresolved',
      ENOENT: 'Claude Code executable was not found', EACCES: 'Claude Code executable could not be started with current permissions',
      ENOBUFS: 'Claude Code output exceeded the adapter limit; provider outcome remains unresolved' };
    throw Error(reasons[result.error.code] ?? 'Claude Code process could not complete; provider outcome remains unresolved');
  }
  requireWire(result.status === 0, Number.isInteger(result.status)
    ? 'Claude Code exited with status ' + result.status + '; provider outcome remains unresolved'
    : 'Claude Code terminated before returning a result; provider outcome remains unresolved');
  const output = parse(result.stdout);
  requireWire(output?.type === 'result' && output.subtype === 'success' && output.is_error === false &&
    typeof output.result === 'string' && output.result.length, 'Claude Code returned no successful assistant text');
  requireWire(reference === null || output.session_id === reference, 'Claude Code returned a different native session');
  process.stdout.write(JSON.stringify({
    text: output.result, mode: input.mode, provider: 'claude-code', conversation_ref: reference,
  }));
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
