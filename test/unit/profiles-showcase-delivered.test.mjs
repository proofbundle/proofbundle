// The domain profiles and the live showcase on proofbundle.org (2026-12-17). Runs the page's own domain list,
// boundary evaluator and result wording in node:vm. Root cause fixed: each profile rule carries a display-only
// `desc`, which the strict 2.x atom form rejects, so every profile example evaluated MALFORMED and the page said
// "This example does not meet the requirements". The rules are now evaluated without that text.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const block = (head) => { const i = html.indexOf(head); assert.ok(i >= 0, 'missing ' + head); assert.ok('{['.includes(head.at(-1)), 'head must end at its opening bracket'); let d = 0, j = i + head.length - 1; for (; j < html.length; j++) { if (html[j] === '{' || html[j] === '[') d++; else if ((html[j] === '}' || html[j] === ']') && --d === 0) break; } return html.slice(i, j + 1); };
const MARK = '<!-- PB NATIVE CRYPTO START -->\n<script>', at = html.indexOf(MARK) + MARK.length, core = html.slice(at, html.indexOf('</script>', at));
const ctx = { TextEncoder, TextDecoder, Uint8Array, console, Date }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(core, ctx);
vm.runInContext([block('function canonical_json(object) {'), block('const pb_registry = {'), block('function pb_revisable_by(code, predicate, extra) {'),
  block('class pb_verdict_stop {'), block('function pb_is_verified(code) {'), block('function pb_boundary_eval(boundary, context, now_ms, env) {'),
  block('function pb_boundary_check(boundary, context, now_ms) {'), block('const domains = ['), block('function domain_rule_boundary(d) {'),
  'this.out = { domains, domain_rule_boundary, pb_boundary_check, pb_is_verified };'].join('\n;\n'), ctx);
const { domains, domain_rule_boundary, pb_boundary_check, pb_is_verified } = ctx.out;

test('every profile example is delivered: all requirements satisfied by its own sample record', () => {
  assert.ok(domains.length >= 5);
  for (const d of domains) {
    const chk = pb_boundary_check(domain_rule_boundary(d), d.sample_context);
    assert.equal(pb_is_verified(chk.code), true, d.id + ': ' + chk.code + ' ' + chk.message);
    const atoms = (d.boundary.all || d.boundary.any || []);
    assert.equal(chk.details.filter((r) => r.result === 'pass').length >= atoms.length, true, d.id + ' not every requirement passed');
  }
});
test('root cause: with the display-only desc left in, the same rules are MALFORMED', () => {
  const withDesc = domains.filter((d) => JSON.stringify(d.boundary).includes('"desc"'));
  assert.ok(withDesc.length > 0);
  for (const d of withDesc) assert.equal(pb_boundary_check(d.boundary, d.sample_context).code, 'MALFORMED', d.id);
});
test('an edited record is reported as partial, not as a failure verdict', () => {
  const d = domains[0], ctxv = JSON.parse(JSON.stringify(d.sample_context));
  const first = (d.boundary.all || d.boundary.any)[0];
  const path = first.path.split('.'); let o = ctxv; for (const k of path.slice(0, -1)) o = o[k]; delete o[path.at(-1)];
  const chk = pb_boundary_check(domain_rule_boundary(d), ctxv);
  assert.equal(pb_is_verified(chk.code), false);
});
test('the page no longer contains the negative wording and shows the delivered wording', () => {
  assert.equal(html.includes('This example does not meet the requirements'), false);
  assert.ok(html.includes('profile delivered: all ${atoms.length} requirement'));
  assert.ok(html.includes('<b>Demo delivered</b>'));
  assert.ok(html.includes('✓ as designed'));
});
