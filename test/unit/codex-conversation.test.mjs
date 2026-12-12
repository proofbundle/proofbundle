import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const adapter = fileURLToPath(new URL('../../agent/providers/codex.mjs', import.meta.url));

test('native adapter binds one provider thread across fresh invocations', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pb-codex-adapter-'));
  const bin = join(dir, 'bin');
  const exports = join(dir, 'public-activity');
  await mkdir(exports);
  await mkdir(bin);
  const thread = '00000000-0000-4000-a000-000000000001';
  await writeFile(join(bin, 'codex'), `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const prompt = fs.readFileSync(0, 'utf8');
if (prompt === 'second' && (!args.includes('resume') || !args.includes('${thread}'))) process.exit(9);
if (prompt === 'unresolved') process.exit(4);
for (const event of [
 {type:'thread.started',thread_id:'${thread}'},
 {type:'item.completed',item:{id:'private',type:'reasoning',text:'PRIVATE_FIXTURE'}},
 {type:'item.started',item:{id:'cmd1',type:'command_execution',command:'printf hello',status:'in_progress'}},
 {type:'item.completed',item:{id:'cmd1',type:'command_execution',command:'printf hello',aggregated_output:'hello',exit_code:0,status:'completed'}},
 {type:'item.completed',item:{type:'agent_message',text:prompt}},
 {type:'turn.completed'}]) console.log(JSON.stringify(event));
`, { mode: 0o700 });
  const job = { schema: 'PB-CONVERSATION-1', agent_id: 'sample', agent_session_id: 's1',
    conversation_id: 'room', mode: 'provider-native', conversation_ref: null, activity_export_dir: exports, request: { text: 'first', envelope_hash:'1'.repeat(64), seq:1, receipt_hash:'2'.repeat(64) } };
  const run = j => spawnSync(process.execPath, [adapter, join(dir,'state')], {
    input: JSON.stringify(j), encoding: 'utf8', env: { ...process.env, PATH: bin + ':' + process.env.PATH },
  });
  let res = run(job);
  assert.equal(res.status, 0, res.stderr);
  const first = JSON.parse(res.stdout);
  const {activity, ...reply} = first;
  const activityText = await readFile(activity.path, 'utf8');
  assert.equal(await readFile(join(exports,'1'.repeat(64)+'.jsonl'),'utf8'), activityText);
  assert.equal(activityText.includes('PRIVATE_FIXTURE'), false);
  const records = activityText.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(records.slice(1).map(e => e.seq), [1,2,3,4,5]);
  assert.equal(records[2].item_id, records[3].item_id);
  assert.equal(records[3].aggregated_output, 'hello');
  assert.deepEqual(reply, { provider:'codex', mode:'provider-native', conversation_ref:thread, text:'first' });
  job.conversation_ref = thread;
  job.request.text = 'second';
  job.request.envelope_hash = '3'.repeat(64);
  res = run(job);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(JSON.parse(res.stdout).text, 'second');
  assert.notEqual(run({...job, agent_id:'different'}).status, 0);
  assert.notEqual(run({...job, conversation_ref:null}).status, 0);
  job.request.text = 'unresolved';
  job.request.envelope_hash = '4'.repeat(64);
  const failed = run(job);
  assert.notEqual(failed.status, 0);
  assert.equal(JSON.parse(failed.stdout).failed, true);
  assert.equal(JSON.parse(failed.stdout).activity.event_count, 0);
  job.request.text = 'second';
  assert.notEqual(run(job).status, 0);
});
