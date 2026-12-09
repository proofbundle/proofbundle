#!/usr/bin/env node
// JSON stdin/stdout adapter for the ProofBundle conversation worker.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';

async function main() {
  const state = process.argv[2];
  if (!state || !isAbsolute(state)) throw Error('Provide an absolute private adapter state directory');
  const parts = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 4 * 1024 * 1024) throw Error('Adapter input too large');
    parts.push(chunk);
  }
  const job = JSON.parse(Buffer.concat(parts));
  if (job.schema !== 'PB-CONVERSATION-1' || job.mode !== 'provider-native' ||
      ![job.conversation_id, job.agent_id, job.agent_session_id].every(s => typeof s === 'string' && s.length > 0) ||
      typeof job.request?.text !== 'string' || !job.request.text.length) throw Error('Invalid native conversation request');
  const identity = [job.conversation_id, job.agent_id, job.agent_session_id];
  const id = createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  const dir = join(state, id);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'thread.json');
  let saved;
  try { saved = JSON.parse(await readFile(file, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  if ((saved?.thread ?? null) !== job.conversation_ref) throw Error('Provider reference does not match the binding for this agent and conversation');
  // A local worker can be restarted while the outcome at the provider is still unknown.
  const inflight = join(dir, 'inflight.json');
  await writeFile(inflight, JSON.stringify({ request: job.request.envelope_hash ?? null, started: new Date().toISOString() }), { flag: 'wx', mode: 0o600 });
  const args = ['-a', 'never', '-c', 'sandbox_mode="read-only"', 'exec'];
  if (saved) args.push('resume');
  args.push('--json', '--skip-git-repo-check');
  if (saved) args.push(saved.thread);
  args.push('-');
  // Thread events stay in the adapter. Only the completed assistant message is returned.
  const child = spawn('codex', args, { cwd: dir, stdio: ['pipe', 'pipe', 'ignore'], timeout: 160000 });
  const finished = new Promise(resolve => {
    child.once('error', () => resolve(-1));
    child.once('close', resolve);
  });
  // A child that fails early can close stdin before the write completes.
  child.stdin.on('error', () => {});
  child.stdin.end(job.request.text);
  let thread, message, completed = false, sawFailure = false;
  for await (const line of createInterface({ input: child.stdout })) {
    const event = JSON.parse(line);
    if (event.type === 'thread.started') thread = event.thread_id;
    if (event.type === 'item.completed' && event.item?.type === 'agent_message') message = event.item.text;
    if (event.type === 'turn.failed' || event.type === 'error') sawFailure = true;
    if (event.type === 'turn.completed') completed = true;
  }
  if (await finished !== 0 || !completed || typeof message !== 'string' || !message ||
      typeof thread !== 'string' || !/^[0-9a-f-]{36}$/i.test(thread) || (saved && saved.thread !== thread))
    throw Error(sawFailure ? 'Codex reported a failed request. Local provider outcome remains unresolved' : 'Codex did not complete the expected thread. Local provider outcome remains unresolved');
  if (!saved) await writeFile(file, JSON.stringify({ thread }) + '\n', { flag: 'wx', mode: 0o600 });
  await unlink(inflight);
  process.stdout.write(JSON.stringify({ provider: 'codex', mode: 'provider-native', conversation_ref: thread, text: message }) + '\n');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
