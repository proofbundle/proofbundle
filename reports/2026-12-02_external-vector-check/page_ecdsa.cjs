const { chromium } = require('playwright'); const fs = require('fs');
(async () => { const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + process.argv[2], { waitUntil: 'load', timeout: 180000 }); await p.waitForTimeout(3000);
  console.log('page module exports:', await p.evaluate(() => Object.keys(pb_core['crypto/ecdsa.mjs']).join(', ')));
  const W = '/home/user/c2sp/wycheproof/testvectors_v1/';
  for (const [f, c] of [['ecdsa_secp256r1_sha256_test.json', 'P-256'], ['ecdsa_secp384r1_sha384_test.json', 'P-384'], ['ecdsa_secp521r1_sha512_test.json', 'P-521']]) {
    const j = JSON.parse(fs.readFileSync(W + f, 'utf8'));
    const cases = []; for (const g of j.testGroups) for (const t of g.tests) cases.push({ pk: g.publicKey.uncompressed, msg: t.msg, sig: t.sig, result: t.result, tcId: t.tcId, comment: t.comment });
    const r = await p.evaluate(({ cases, c }) => { const m = pb_core['crypto/ecdsa.mjs']; const H = (s) => Uint8Array.from((s.match(/../g) || []).map(x => parseInt(x, 16))); const verify = m.ecdsa_verify || m.ecdsaVerify;
      const out = { pass: 0, fail: 0, acc_accepted: 0, acc_rejected: 0, fails: [] };
      for (const t of cases) { let ok; try { ok = verify(H(t.pk), H(t.msg), { der: H(t.sig) }, c) === true; } catch { ok = false; }
        if (t.result === 'acceptable') { ok ? out.acc_accepted++ : out.acc_rejected++; out.pass++; continue; }
        if ((t.result === 'valid') === ok) out.pass++; else { out.fail++; if (out.fails.length < 4) out.fails.push(t.tcId + ' ' + t.result + ': ' + t.comment); } }
      return out; }, { cases, c });
    console.log(`${c}: ${cases.length} cases, ${r.pass} pass, ${r.fail} fail` + (r.fails.length ? ' | first failures: ' + r.fails.join(' ; ') : ''));
  }
  await b.close(); })().catch(e => { console.error('FAILED', e.message.slice(0, 300)); process.exit(1); });
