import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('publication child serialization and native-event wakeups', () => {
  execFileSync('python3', [fileURLToPath(new URL('./checkpoint-publication.test.py', import.meta.url))], {
    timeout: 30000, stdio: 'pipe'
  });
});
