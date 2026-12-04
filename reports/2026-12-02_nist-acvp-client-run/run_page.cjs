// Runs NIST ACVP ML-DSA and ML-KEM vectors through the modules a ProofBundle client page embeds.
// usage: node run_page.cjs PAGE.html VECTOR_DIR TAG OUT.jsonl
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const [page_path, vdir, tag, out] = process.argv.slice(2);
const load = (suite) => { const rd = (f) => { const j = JSON.parse(fs.readFileSync(path.join(vdir, suite, f), 'utf8')); return Array.isArray(j) ? j[1] : j; };
  const p = rd('prompt.json'), e = rd('expectedResults.json'), exp = new Map(); for (const g of e.testGroups) for (const t of g.tests) exp.set(t.tcId, t);
  const cases = []; for (const g of p.testGroups) { const { tests, ...group } = g; for (const t of tests) cases.push({ suite, group, t, e: exp.get(t.tcId) }); } return cases; };
function inPage(cases) {
  const H = (s) => Uint8Array.from((s || '').match(/../g) || [], (x) => parseInt(x, 16)), X = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  const D = pb_core['crypto/mldsa.mjs'], K = pb_core['crypto/mlkem.mjs'], out = [];
  const opts = (g, t) => g.signatureInterface === 'internal' ? (g.externalMu ? { externalMu: true } : { internal: true }) : g.preHash === 'preHash' ? { context: H(t.context), preHash: t.hashAlg } : { context: H(t.context) };
  for (const c of cases) { const { suite, group: g, t, e } = c; let pass = false, note = '';
    try {
      if (suite.startsWith('ML-DSA-keyGen')) { const k = D.mldsa_keygen(H(t.seed), g.parameterSet); pass = X(k.public_key) === e.pk && X(k.private_key) === e.sk; }
      else if (suite.startsWith('ML-DSA-sigGen')) { const o = opts(g, t), m = o.externalMu ? H(t.mu) : H(t.message); const sig = D.mldsa_sign(H(t.sk), m, g.deterministic ? new Uint8Array(32) : H(t.rnd), g.parameterSet, o); pass = X(sig) === e.signature; }
      else if (suite.startsWith('ML-DSA-sigVer')) { const o = opts(g, t), m = o.externalMu ? H(t.mu) : H(t.message); const ok = D.mldsa_verify(H(t.pk), m, H(t.signature), g.parameterSet, o); pass = ok === e.testPassed; note = 'expected ' + e.testPassed; }
      else if (suite.startsWith('ML-KEM-keyGen')) { const s = new Uint8Array(64); s.set(H(t.d)); s.set(H(t.z), 32); const k = K.mlkem_keygen(s, g.parameterSet); pass = X(k.encaps_key) === e.ek && X(k.decaps_key) === e.dk; }
      else if (g.function === 'encapsulation') { const r = K.mlkem_encapsulate(H(t.ek), H(t.m), g.parameterSet); pass = X(r.ciphertext) === e.c && X(r.shared_secret) === e.k; }
      else if (g.function === 'decapsulation') { pass = X(K.mlkem_decapsulate(H(t.dk), H(t.c), g.parameterSet)) === e.k; }
      else if (g.function === 'encapsulationKeyCheck') { pass = K.mlkem_check_encapsulation_key(H(t.ek), g.parameterSet) === e.testPassed; note = 'expected ' + e.testPassed; }
      else if (g.function === 'decapsulationKeyCheck') { pass = K.mlkem_check_decapsulation_key(H(t.dk), g.parameterSet) === e.testPassed; note = 'expected ' + e.testPassed; }
      else note = 'no handler';
    } catch (err) { note = 'threw: ' + String(err.message).slice(0, 80); }
    out.push({ tcId: t.tcId, pass, note }); }
  return out; }
(async () => { const b = await chromium.launch(); const p = await b.newPage(); await p.goto('file://' + page_path, { waitUntil: 'load', timeout: 180000 }); await p.waitForTimeout(2000);
  const sha = require('crypto').createHash('sha256').update(fs.readFileSync(page_path)).digest('hex'); const w = fs.createWriteStream(out); const sum = new Map();
  for (const suite of ['ML-DSA-keyGen-FIPS204', 'ML-DSA-sigVer-FIPS204', 'ML-DSA-sigGen-FIPS204', 'ML-KEM-keyGen-FIPS203', 'ML-KEM-encapDecap-FIPS203']) {
    const cases = load(suite); for (let i = 0; i < cases.length; i += 15) { const chunk = cases.slice(i, i + 15), res = await p.evaluate(inPage, chunk);
      res.forEach((r, j) => { const g = chunk[j].group, label = [suite.replace(/-FIPS20\d/, ''), g.function || '', g.signatureInterface || '', g.signatureInterface === 'internal' ? (g.externalMu ? 'mu' : 'message') : (g.preHash || ''), g.deterministic === undefined ? '' : (g.deterministic ? 'det' : 'rnd')].filter(Boolean).join(' ');
        w.write(JSON.stringify({ client_sha256: sha, vectors: tag, suite, parameterSet: g.parameterSet, label, ...r }) + '\n'); const s = sum.get(label) || { pass: 0, fail: 0, first: [] }; r.pass ? s.pass++ : (s.fail++, s.first.length < 3 && s.first.push(g.parameterSet + '#' + r.tcId + ' ' + r.note)); sum.set(label, s); }); } }
  w.end(); let P = 0, F = 0; for (const [l, s] of sum) { P += s.pass; F += s.fail; console.log(`${tag} ${l.padEnd(44)} pass=${String(s.pass).padStart(3)} fail=${s.fail}` + (s.first.length ? '  ' + s.first.join(' | ') : '')); } console.log(`${tag} TOTAL pass=${P} fail=${F}  client ${sha.slice(0, 16)}`); await b.close(); })().catch(e => { console.error('FAILED', e.message.slice(0, 400)); process.exit(1); });
