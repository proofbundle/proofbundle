#!/usr/bin/env node
// JSON stdin/stdout adapter for the ProofBundle conversation worker.
import { spawn } from 'node:child_process';
import { createActivity } from '../provider-activity.mjs';
import { CONVERSATION, hash, isHash, MAX_RECORD } from '../conversation-wire.mjs';
import { mkdir, readFile, realpath, writeFile, unlink } from 'node:fs/promises';
import { isAbsolute, join, sep } from 'node:path';
import { createInterface } from 'node:readline';

async function main() {
  const state = process.argv[2];
  if (!state || !isAbsolute(state)) throw Error('Provide an absolute private adapter state directory');
  const parts = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_RECORD) throw Error('Adapter input too large');
    parts.push(chunk);
  }
  const job = JSON.parse(Buffer.concat(parts));
  if (job.schema !== CONVERSATION || job.mode !== 'provider-native' ||
      ![job.conversation_id, job.agent_id, job.agent_session_id].every(s => typeof s === 'string' && s.length > 0) ||
      typeof job.request?.text !== 'string' || !job.request.text.length) throw Error('Invalid native conversation request');
  const identity = [job.conversation_id, job.agent_id, job.agent_session_id];
  const id = hash(identity);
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
  const activityPath = join(dir, `activity-${Date.now()}-${process.pid}.jsonl`);
  let mirrorPath = null;
  if (job.activity_export_dir) {
    if (!isAbsolute(job.activity_export_dir) || !isHash(job.request.envelope_hash)) throw Error('Invalid activity export destination or request hash');
    const exportDir = await realpath(job.activity_export_dir), privateDir = await realpath(state);
    if (exportDir === privateDir || exportDir.startsWith(privateDir + sep) || privateDir.startsWith(exportDir + sep))
      throw Error('Activity export must use a directory separate from private adapter state');
    mirrorPath = join(exportDir, job.request.envelope_hash + '.jsonl');
  }
  const activity = createActivity(activityPath, job, mirrorPath);
  const child = spawn('codex', args, { cwd: dir, stdio: ['pipe', 'pipe', 'ignore'], timeout: 160000 });
  const finished = new Promise(resolve => {
    child.once('error', () => resolve(-1));
    child.once('close', resolve);
  });
  // A child that fails early can close stdin before the write completes.
  child.stdin.on('error', () => {});
  child.stdin.end(job.request.text);
  let thread, message, completed = false, sawFailure = false;
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      const event = JSON.parse(line);
      const publicEvent = activity.append(event);
      if (event.type === 'thread.started') thread = event.thread_id;
      if (publicEvent?.event_type === 'item.completed' && publicEvent.item_type === 'agent_message') message = publicEvent.text;
      if (event.type === 'turn.failed' || event.type === 'error') sawFailure = true;
      if (event.type === 'turn.completed') completed = true;
    }
  } catch (error) {
    child.kill(); activity.close(); error.activity = activity.descriptor(); throw error;
  }
  finally { activity.close(); }
  if (await finished !== 0 || sawFailure || !completed || typeof message !== 'string' || !message ||
      typeof thread !== 'string' || !/^[0-9a-f-]{36}$/i.test(thread) || (saved && saved.thread !== thread)) {
    const error = Error(sawFailure ? 'Codex reported a failed request. Local provider outcome remains unresolved' : 'Codex did not complete the expected thread. Local provider outcome remains unresolved');
    error.activity = activity.descriptor();
    throw error;
  }
  if (!saved) await writeFile(file, JSON.stringify({ thread }) + '\n', { flag: 'wx', mode: 0o600 });
  await unlink(inflight);
  process.stdout.write(JSON.stringify({ provider: 'codex', mode: 'provider-native', conversation_ref: thread, text: message, activity: activity.descriptor() }) + '\n');
}

main().catch(error => {
  if (error.activity) process.stdout.write(JSON.stringify({ failed: true, activity: error.activity }) + '\n');
  console.error(error.message); process.exitCode = 1;
});
