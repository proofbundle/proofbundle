import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

test('embedded browser registration preserves keys and reports durable ledger receipts', { timeout: 120000 }, async () => {
  const script = fileURLToPath(new URL('../browser/registration-custody-vm.mjs', import.meta.url));
  const { stdout } = await promisify(execFile)(process.execPath, [script], {
    timeout: 110000,
    maxBuffer: 4 * 1024 * 1024,
  });
  const result = JSON.parse(stdout);
  assert.equal(result.failed, 0);
  assert.ok(result.gates >= 65, 'Expected the complete registration and custody fault suite');
});
