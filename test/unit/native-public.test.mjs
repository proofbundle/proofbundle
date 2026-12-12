import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('native source privacy, session binding, and memory retries', () => {
  execFileSync('python3', [fileURLToPath(new URL('./native-public.test.py', import.meta.url))], {
    timeout: 30000,
    stdio: 'pipe',
  });
});
