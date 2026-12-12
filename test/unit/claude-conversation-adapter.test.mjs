import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const adapter = fileURLToPath(new URL('../../agent/providers/claude-code.mjs', import.meta.url));

test('Claude Code adapter passes exact native input and checks its returned session', () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-claude-adapter-'));
  const fixture = join(root, 'claude-fixture');
  writeFileSync(fixture, `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const input = fs.readFileSync(0, 'utf8');
const refArg = args.findIndex(arg => arg === '--resume' || arg === '--session-id');
process.stdout.write(JSON.stringify({type:'result', subtype:'success', is_error:false,
  session_id: args.includes('foreign-session') ? 'x' : refArg >= 0 ? args[refArg + 1] : null,
  result: JSON.stringify({args, input})
}));
`, { flag: 'wx', mode: 0o700 });

  const current = '  exact native message\nCafé 🧪\r\n';
  const ref = '1bf30a3b-44e6-4cb9-b74c-72a14a52b178';
  const context = [{ role: 'user', text: 'original' }, { role: 'assistant', text: 'original response' }];
  const run = (mode, reference, model) => spawnSync(process.execPath,
    [adapter, fixture, root, ...(model ? [model] : [])],
    { input: JSON.stringify({ schema: 'PB-CONVERSATION-1', mode, conversation_ref: reference,
      request: { text: current }, context }), encoding: 'utf8' });

  const native = run('provider-native', ref);
  assert.equal(native.status, 0, native.stderr);
  const result = JSON.parse(native.stdout);
  const nativeCall = JSON.parse(result.text);
  assert.equal(result.conversation_ref, ref);
  assert.equal(nativeCall.input, current);
  assert.equal(nativeCall.args[nativeCall.args.indexOf('--resume') + 1], ref);
  assert.equal(nativeCall.args[nativeCall.args.indexOf('--tools') + 1], '');

  const created = JSON.parse(run('provider-native', null).stdout);
  assert.match(created.conversation_ref, /^[a-f0-9-]{36}$/);
  assert(JSON.parse(created.text).args.includes('--session-id'));

  const foreign = run('provider-native', ref, 'foreign-session');
  assert.equal(foreign.status, 1);
  assert.match(foreign.stderr, /different native session/);

  const restored = run('verifier-restored', null);
  assert.equal(restored.status, 0, restored.stderr);
  const restoredResult = JSON.parse(restored.stdout);
  const restoredCall = JSON.parse(restoredResult.text);
  assert(restoredCall.args.includes('--no-session-persistence'));
  assert.equal(restoredResult.conversation_ref, null);
  assert.deepEqual(JSON.parse(restoredCall.input).history, context);
  assert.equal(JSON.parse(restoredCall.input).current_input, current);
});


test('Claude Code adapter reports process exit status without copying provider stderr', () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-claude-adapter-exit-'));
  const fixture = join(root, 'claude-fixture');
  // Consume the input before exiting so this exercises exit handling rather
  // than a platform-dependent EPIPE race while the parent writes stdin.
  writeFileSync(fixture, '#!/usr/bin/env node\nrequire("node:fs").readFileSync(0);\nprocess.stderr.write("PRIVATE_PROVIDER_ERROR_SENTINEL");\nprocess.exitCode=17;\n', {flag:'wx',mode:0o700});
  const result=spawnSync(process.execPath,[adapter,fixture,root],{
    input:JSON.stringify({schema:'PB-CONVERSATION-1',mode:'verifier-restored',context:[],request:{text:'fixture'}}),encoding:'utf8'});
  assert.equal(result.status,1);assert.equal(result.stdout,'');
  assert.match(result.stderr,/exited with status 17/);
  assert.equal(result.stderr.includes('PRIVATE_PROVIDER_ERROR_SENTINEL'),false);
});
