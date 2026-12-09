import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = await import(process.env.PB_PLAYWRIGHT_MODULE || 'playwright-core');
const scratch = process.env.PB_QA_ROOT;
assert(scratch, 'Set PB_QA_ROOT to a short isolated scratch path for Chrome');
await mkdir(scratch, { recursive: true });
const run = await mkdtemp(join(scratch, 'si-second-'));
const sources = new URL('../../formal/si-second/source-record/', import.meta.url);
const input = name => fileURLToPath(new URL(name, sources));
const app = new URL('../..', import.meta.url);
const origin = 'https://si-second-fixture.invalid/';
const pages = new Map();
for (const file of ['index.html', 'proofbundle.html']) {
  pages.set(origin + file + '?tab=verify', await readFile(new URL(file, app)));
}
const browser = await chromium.launch({
  executablePath: process.env.PB_CHROME || '/usr/bin/google-chrome', headless: true,
  env: { ...process.env, TMPDIR: scratch },
  args: ['--disable-background-networking', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND'],
});
try {
  const context = await browser.newContext({ offline: true });
  await context.route('**/*', route => {
    const body = pages.get(route.request().url());
    return body ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }) : route.abort();
  });
  const results = [];
  for (const [url, html] of pages) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.locator('.sb-nav button[data-title=Verify]').click();
    await page.locator('#si-second-card summary').click();
    await page.getByRole('button', { name: 'Verify bundled SI-second witness', exact: true }).click();
    assert.match(await page.locator('#si-second-status').textContent(), /Verified form-only/);
    assert.match(await page.locator('#si-second-result').textContent(), /9192631770/);
    assert.match(await page.locator('#si-second-result').textContent(), /42e6c9491fab734d274b8edb8fa618fb016e42cfa98318334d470e81bb72e860/);
    assert.deepEqual(await page.evaluate(() => Object.fromEntries(Object.entries(
      window.pb_si_second.splitCaesiumTicks('18446744073709551616')).map(([key, value]) => [key, value.toString()]))),
    { seconds: '2006688023', phase: '1001260906' });

    await page.locator('#si-second-witness').setInputFiles(input('witness.json'));
    await page.locator('#si-second-receipt').setInputFiles(input('witness.pb.json'));
    await page.getByRole('button', { name: 'Verify supplied SI-second witness', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#si-second-status').textContent.includes('Verified form-only'));
    await page.screenshot({ path: join(run, url.endsWith('index.html?tab=verify') ? 'index.png' : 'proofbundle.png'), fullPage: true });

    await page.locator('#si-second-receipt').setInputFiles(input('witness_tampered_root.pb.json'));
    assert(await page.locator('#si-second-result').isHidden());
    assert.equal(await page.locator('#si-second-status').textContent(), '');
    await page.getByRole('button', { name: 'Verify supplied SI-second witness', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#si-second-status').textContent.includes('DIGEST_MISMATCH'));
    assert(await page.locator('#si-second-result').isHidden());

    await page.locator('#si-second-witness').setInputFiles(input('twin_succ_periods.json'));
    await page.getByRole('button', { name: 'Verify supplied SI-second witness', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#si-second-status').textContent.includes('NOT_A_SECOND'));
    assert.deepEqual(errors, []);
    results.push({ entry: new URL(url).pathname, sha256: createHash('sha256').update(html).digest('hex'),
      bundled: true, supplied: true, uint64Boundary: true, alteredReceiptRejected: true, extraPeriodRejected: true });
    await page.close();
  }
  const receipt = { results };
  await writeFile(join(run, 'result.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ run, ...receipt }, null, 2));
} finally {
  await browser.close();
}
