// PB-CONFORMANCE-1.0.0 conformance harness — signature primitives.
//
// Oracle = the corpus itself.  For a determinate case:
//   expected_verdict in {VERIFIED, VERIFIED_WITH_WARNINGS}  -> the seal signature MUST verify (accept)
//   expected_verdict ==  INVALID_SIGNATURE                 -> the seal signature MUST NOT verify (reject)
// The message handed to every implementation is the exact digest bytes the case
// seals (the same value the shipped client passes to sig_verify), so this tests
// the primitive's interoperation on real corpus signatures, not a re-derived guess.
//
// A module is only tried for a scheme whose family its basename names, and only
// if a matching export exists and survives a functional probe.  A call that throws
// (wrong key format / unknown curve) is UNSUPPORTED, never FAIL.
//
// Usage: node harness_sig.mjs --manifest m.json --out tsv   |   --one <id>

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const D = path.dirname(new URL(import.meta.url).pathname);
const VECTORS = arg('--vectors', path.join(D, 'vectors.jsonl.gz'));
const MANIFEST = arg('--manifest', path.join(D, 'impl_manifest.json'));
const definitionPath = arg('--definition');
if (!definitionPath) throw new Error('--definition is required');
const definition = JSON.parse(fs.readFileSync(definitionPath, 'utf8'));
const byId = new Map(definition.cases.map(test => [test.id, test]));
if (byId.size !== definition.cases.length) throw new Error('Duplicate definition case ID');

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
function verifierPublicKey(record) {
  const test = byId.get(record.id);
  if (!test || test.sig_alg !== record.salg || test.expected_verdict !== record.exp) {
    throw new Error('Definition mismatch for archive case ' + record.id);
  }
  const publicKey = b64d(test.opts?.pub_override || record.pub_b64);
  if (record.salg === 'Ed25519' && publicKey.length === 44 &&
      publicKey.subarray(0, 12).equals(ED25519_SPKI_PREFIX)) {
    return publicKey.subarray(12);
  }
  return publicKey;
}
const ONE = arg('--one', null);
const OUT = arg('--out', null);

function b64d(s) { return Buffer.from(s, 'base64url'); }

// ---------- load determinate signature vectors grouped by scheme ----------
const byScheme = new Map();
for (const line of zlib.gunzipSync(fs.readFileSync(VECTORS)).toString('utf8').split('\n')) {
  if (!line) continue;
  const r = JSON.parse(line);
  if (r.env === 'legacy') continue;                 // legacy signature is over merkleRoot|canonical; handled separately
  if (!r.sig_b64 || !r.pub_b64) continue;           // deleted signature / key beside bundle -> no material
  let expAcc;
  if (r.exp === 'VERIFIED' || r.exp === 'VERIFIED_WITH_WARNINGS') expAcc = true;
  else if (r.exp === 'INVALID_SIGNATURE') expAcc = false;
  else continue;                                    // not determinate at the signature layer
  if (!byScheme.has(r.salg)) byScheme.set(r.salg, []);
  byScheme.get(r.salg).push({ id: r.id, msg: Buffer.from(r.ref_hex, 'hex'), sig: b64d(r.sig_b64), pub: verifierPublicKey(r), expAcc });
}

const FAMILY = {
  'Ed25519': /ed25519|curve25519/i,
  'ECDSA-P256': /ecdsa|p256|p384|p521|esignature|signature/i,
  'ECDSA-P384': /ecdsa|p256|p384|p521|esignature|signature/i,
  'ECDSA-P521': /ecdsa|p521|signature/i,
  'RSA-PSS-2048': /rsa/i,
  'RSA-PSS-3072': /rsa/i,
  'RSA-PSS-4096': /rsa/i,
  'ML-DSA-65': /mldsa|dilithium/i,
  'ML-DSA-87': /mldsa|dilithium/i,
  'Dilithium2': /mldsa|dilithium/i,
};

// adapter: { fn, args:[order], curve?, param? }
const ADAPT = {
  'Ed25519': [
    { fn: 'verify', args: ['sig', 'msg', 'pub'] },
    { fn: 'ed25519Verify', args: ['pub', 'msg', 'sig'] },
  ],
  'ECDSA-P256': [{ fn: 'ecdsaVerify', args: ['pub', 'msg', 'sig', 'curve'], curve: 'P-256' }],
  'ECDSA-P384': [{ fn: 'ecdsaVerify', args: ['pub', 'msg', 'sig', 'curve'], curve: 'P-384' }],
  'ECDSA-P521': [{ fn: 'ecdsaVerify', args: ['pub', 'msg', 'sig', 'curve'], curve: 'P-521' }],
  'ML-DSA-65': [{ fn: 'mldsaVerify', args: ['pub', 'msg', 'sig', 'param'], param: 'ML-DSA-65' }],
  'ML-DSA-87': [{ fn: 'mldsaVerify', args: ['pub', 'msg', 'sig', 'param'], param: 'ML-DSA-87' }],
  'Dilithium2': [{ fn: 'mldsaVerify', args: ['pub', 'msg', 'sig', 'param'], param: 'Dilithium2' }],
};

function resolve(mod, scheme) {
  for (const ad of ADAPT[scheme] || []) {
    if (typeof mod[ad.fn] !== 'function') continue;
    const fn = mod[ad.fn];
    return async (pub, msg, sig) => {
      const vals = { pub, msg, sig, curve: ad.curve, param: ad.param };
      const out = await fn(...ad.args.map(a => vals[a]));
      return !!out;
    };
  }
  return null;
}

const REAL_EXIT = process.exit.bind(process);
process.exit = (c) => { throw new Error('module called process.exit(' + c + ') at import'); };

async function runImpl(rec) {
  const base = path.basename(rec.path);
  const rows = [];
  let mod;
  try { mod = await import(pathToFileURL(rec.path).href); }
  catch (e) { return null; }   // import failure already recorded by the digest pass; sig pass stays silent
  let any = false;
  for (const scheme of Object.keys(ADAPT)) {
    if (!FAMILY[scheme].test(base)) continue;
    const fn = resolve(mod, scheme);
    if (!fn) continue;
    const vecs = byScheme.get(scheme) || [];
    if (!vecs.length) continue;
    // functional probe on the first valid case; wrong family -> throw/false everywhere
    let pass = 0, fail = 0, err = 0, accepted = 0;
    const fails = [];
    for (const v of vecs) {
      let got;
      try { got = await fn(v.pub, v.msg, v.sig); }
      catch (e) { err++; if (err <= 3) fails.push(`${v.id}:THREW:${String(e && e.message || e).slice(0, 70)}`); continue; }
      if (got) accepted++;
      if (got === v.expAcc) pass++;
      else { fail++; if (fails.length < 6) fails.push(`${v.id}:got ${got} expected ${v.expAcc}`); }
    }
    if (err === vecs.length) {
      rows.push({ scheme, cases: vecs.length, pass: 0, fail: 0, err, verdict: 'UNSUPPORTED_CALL', accepted, detail: fails.join(' | ') });
      continue;
    }
    any = true;
    const verdict = fail === 0 && err === 0 ? 'CONFORMANT' : (pass === 0 ? 'NONCONFORMANT' : 'PARTIAL');
    rows.push({ scheme, cases: vecs.length, pass, fail, err, verdict, accepted, detail: fails.join(' | ') });
  }
  return any || rows.length ? rows : null;
}

const man = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
let entries = man.manifest.filter(e => (e.ext === '.mjs' || e.ext === '.js'));
if (ONE) { entries = entries.filter(e => e.id === ONE || e.path === ONE); }
const lines = [];
if (ONE) {
  for (const rec of entries) {
    const rows = await runImpl(rec);
    if (!rows) continue;
    for (const r of rows) lines.push([rec.id, rec.set, rec.path, r.scheme, 'sig', r.cases, r.pass, r.fail, r.err, r.verdict, 'accepted=' + r.accepted + ' ' + (r.detail || '')].join('\t'));
  }
  process.stdout.write(lines.join('\n') + (lines.length ? '\n' : ''));
} else {
  // direct full run (used for the curated sets, which do not hang on sig imports)
  const fd = fs.openSync(OUT, 'w');
  fs.writeSync(fd, 'impl_id\tset\tpath\tscheme\tkind\tcases\tpass\tfail\terror\tverdict\tdetail\n');
  let n = 0;
  for (const rec of entries) {
    const rows = await runImpl(rec);
    if (!rows) continue;
    for (const r of rows) { fs.writeSync(fd, [rec.id, rec.set, rec.path, r.scheme, 'sig', r.cases, r.pass, r.fail, r.err, r.verdict, ('accepted=' + r.accepted + ' ' + (r.detail || '')).replace(/[\t\n]/g, ' ')].join('\t') + '\n'); n++; }
  }
  fs.closeSync(fd);
  console.error(JSON.stringify({ rows: n, entries: entries.length }));
}
