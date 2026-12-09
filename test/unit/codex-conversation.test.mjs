import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const adapter = fileURLToPath(new URL('../../agent/bin/codex-conversation.mjs', import.meta.url));

test('native adapter binds one provider thread across fresh invocations', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pb-codex-adapter-'));
  const bin = join(dir, 'bin');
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
 {type:'item.completed',item:{type:'agent_message',text:prompt}},
 {type:'turn.completed'}]) console.log(JSON.stringify(event));
`, { mode: 0o700 });
  const job = { schema: 'PB-CONVERSATION-1', agent_id: 'sample', agent_session_id: 's1',
    conversation_id: 'room', mode: 'provider-native', conversation_ref: null, request: { text: 'first' } };
  const run = j => spawnSync(process.execPath, [adapter, join(dir,'state')], {
    input: JSON.stringify(j), encoding: 'utf8', env: { ...process.env, PATH: bin + ':' + process.env.PATH },
  });
  let res = run(job);
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(JSON.parse(res.stdout), { provider:'codex', mode:'provider-native', conversation_ref:thread, text:'first' });
  job.conversation_ref = thread;
  job.request.text = 'second';
  res = run(job);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(JSON.parse(res.stdout).text, 'second');
  assert.notEqual(run({...job, agent_id:'different'}).status, 0);
  assert.notEqual(run({...job, conversation_ref:null}).status, 0);
  job.request.text = 'unresolved';
  assert.notEqual(run(job).status, 0);
  job.request.text = 'second';
  assert.notEqual(run(job).status, 0);
});
