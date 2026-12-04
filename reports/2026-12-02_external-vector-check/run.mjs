// From-scratch external conformance run, 2026-12-02.
// Implementations: the repo's own crypto/*.mjs. Expected values: only files fetched from
// upstream Wycheproof and NIST ACVP-Server checkouts. Nothing from the repo's own vectors or results is read.
// usage: node run.mjs <repo/crypto dir> <wycheproof/testvectors_v1 dir> <acvp-server/gen-val/json-files dir> <out.jsonl>
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { pathToFileURL } from 'node:url';
const [CR, WY, AC, OUT] = process.argv.slice(2);
const H = (s) => Uint8Array.from(Buffer.from(s || '', 'hex'));
const hex = (b) => Buffer.from(b).toString('hex');
const eq = (a, b) => hex(a) === String(b).toLowerCase();
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const mods = {};
const M = async (f) => mods[f] || (mods[f] = await import(pathToFileURL(path.join(CR, f)).href));
const rows = [];

// One row per (vector file, implementation file). fn(test, group) returns
//   true/false for pass/fail, 'skip:<reason>' to skip, or throws (counted as error).
async function suite({ source, file, impl, algorithm, each }) {
  const vf = path.join(source === 'wycheproof' ? WY : AC, file);
  const row = { source, vector_file: file, vector_sha256: null, impl, impl_sha256: null, algorithm, cases: 0, pass: 0, fail: 0, error: 0, skipped: 0, skip_reasons: {}, acceptable_accepted: 0, acceptable_rejected: 0, first_failures: [] };
  try {
    row.vector_sha256 = sha(vf); row.impl_sha256 = sha(path.join(CR, impl));
    const m = await M(impl); const j = JSON.parse(fs.readFileSync(vf, 'utf8'));
    for (const g of j.testGroups) for (const t of g.tests) {
      let r; try { r = each(m, t, g, j); } catch (e) { r = 'error:' + String(e && e.message || e).slice(0, 140); }
      if (typeof r === 'string' && r.startsWith('skip:')) { row.skipped++; row.skip_reasons[r.slice(5)] = (row.skip_reasons[r.slice(5)] || 0) + 1; continue; }
      row.cases++;
      if (r === 'acc+') { row.acceptable_accepted++; row.pass++; continue; }
      if (r === 'acc-') { row.acceptable_rejected++; row.pass++; continue; }
      if (r === true) row.pass++;
      else { if (typeof r === 'string') row.error++; else row.fail++;
        if (row.first_failures.length < 5) row.first_failures.push({ tcId: t.tcId, group: g.tgId, comment: t.comment || t.flags || undefined, detail: typeof r === 'string' ? r : undefined }); }
    }
  } catch (e) { row.load_error = String(e && e.message || e).slice(0, 200); }
  rows.push(row);
  console.log(`${row.fail || row.error || row.load_error ? 'FAIL' : 'ok  '} ${algorithm.padEnd(28)} ${String(row.pass).padStart(6)} pass ${String(row.fail).padStart(4)} fail ${String(row.error).padStart(4)} err ${String(row.skipped).padStart(5)} skip  ${source}:${file}${row.load_error ? '  LOAD ERROR ' + row.load_error : ''}`);
}

// Wycheproof verdict helper: accepted = the implementation accepted the input.
const wy = (t, accepted) => t.result === 'valid' ? accepted === true : t.result === 'invalid' ? accepted === false : (accepted ? 'acc+' : 'acc-');
const tryBool = (f) => { try { const v = f(); return v !== false && v !== null && v !== undefined; } catch { return false; } };

// ---------------- NIST ACVP ----------------
const P = (d) => `${d}/internalProjection.json`;
const hashAft = (fn) => (m, t, g) => {
  if (g.testType !== 'AFT') return 'skip:' + g.testType + ' test type not run';
  if (t.len % 8) return 'skip:message length not a whole number of bytes';
  return eq(m[fn](H(t.msg).slice(0, t.len / 8)), t.md);
};
for (const [d, impl, fn] of [['SHA2-224-1.0', 'sha256.mjs', 'sha224'], ['SHA2-256-1.0', 'sha256.mjs', 'sha256'], ['SHA2-384-1.0', 'sha512.mjs', 'sha384'], ['SHA2-512-1.0', 'sha512.mjs', 'sha512'], ['SHA2-512-224-1.0', 'sha512.mjs', 'sha512_224'], ['SHA2-512-256-1.0', 'sha512.mjs', 'sha512_256'],
  ['SHA3-224-2.0', 'keccak.mjs', 'sha3_224'], ['SHA3-256-2.0', 'keccak.mjs', 'sha3_256'], ['SHA3-384-2.0', 'keccak.mjs', 'sha3_384'], ['SHA3-512-2.0', 'keccak.mjs', 'sha3_512']])
  await suite({ source: 'acvp', file: P(d), impl, algorithm: d.replace(/-\d\.0$/, ''), each: hashAft(fn) });
for (const [d, fn] of [['SHAKE-128-1.0', 'shake128'], ['SHAKE-256-1.0', 'shake256']])
  await suite({ source: 'acvp', file: P(d), impl: 'keccak.mjs', algorithm: d.replace('-1.0', ''), each: (m, t, g) => {
    if (g.testType === 'MCT') return 'skip:MCT test type not run';
    const outBits = t.outLen || (t.md.length * 4);
    if (t.len % 8 || outBits % 8) return 'skip:length not a whole number of bytes';
    return eq(m[fn](H(t.msg).slice(0, t.len / 8), outBits / 8), t.md);
  } });
for (const [d, name] of [['HMAC-SHA2-256-2.0', 'SHA-256'], ['HMAC-SHA2-384-2.0', 'SHA-384'], ['HMAC-SHA2-512-2.0', 'SHA-512'], ['HMAC-SHA3-256-2.0', 'SHA3-256']])
  await suite({ source: 'acvp', file: P(d), impl: 'hmac.mjs', algorithm: 'HMAC-' + name, each: (m, t, g) => {
    const kl = t.keyLen ?? g.keyLen, ml = t.msgLen ?? g.msgLen, tl = t.macLen ?? g.macLen;
    if (kl % 8 || ml % 8 || tl % 8) return 'skip:length not a whole number of bytes';
    return hex(m.hmac(name, H(t.key).slice(0, kl / 8), H(t.msg).slice(0, ml / 8))).slice(0, tl / 4) === t.mac.toLowerCase();
  } });
await suite({ source: 'acvp', file: P('ML-KEM-keyGen-FIPS203'), impl: 'mlkem.mjs', algorithm: 'ML-KEM keyGen', each: (m, t, g) => {
  const r = m.keyGenInternal(H(t.d), H(t.z), g.parameterSet); return eq(r.encapsKey, t.ek) && eq(r.decapsKey, t.dk); } });
await suite({ source: 'acvp', file: P('ML-KEM-encapDecap-FIPS203'), impl: 'mlkem.mjs', algorithm: 'ML-KEM encap/decap', each: (m, t, g) => {
  const ps = g.parameterSet;
  if (g.function === 'encapsulation') { const r = m.mlkemEncapsulate(H(t.ek), H(t.m), ps); return eq(r.ciphertext, t.c) && eq(r.sharedSecret, t.k); }
  if (g.function === 'decapsulation') return eq(m.mlkemDecapsulate(H(t.dk || g.dk), H(t.c), ps), t.k);
  if (g.function === 'encapsulationKeyCheck') return m.mlkemCheckEncapsulationKey(H(t.ek), ps) === t.testPassed;
  if (g.function === 'decapsulationKeyCheck') return m.mlkemCheckDecapsulationKey(H(t.dk), ps) === t.testPassed;
  return 'skip:function ' + g.function;
} });
await suite({ source: 'acvp', file: P('ML-DSA-keyGen-FIPS204'), impl: 'mldsa.mjs', algorithm: 'ML-DSA keyGen', each: (m, t, g) => {
  const r = m.mldsaKeygen(H(t.seed), g.parameterSet); const pk = r.publicKey || r.pk, sk = r.privateKey || r.secretKey || r.sk; return eq(pk, t.pk) && eq(sk, t.sk); } });

// ---------------- Wycheproof ----------------
await suite({ source: 'wycheproof', file: 'ed25519_test.json', impl: 'ed25519.mjs', algorithm: 'Ed25519 verify', each: (m, t, g) => wy(t, tryBool(() => m.verify(H(t.sig), H(t.msg), H(g.publicKey.pk)))) });
await suite({ source: 'wycheproof', file: 'ed448_test.json', impl: 'ed448.mjs', algorithm: 'Ed448 verify', each: (m, t, g) => wy(t, tryBool(() => m.verify(H(t.sig), H(t.msg), H(g.publicKey.pk)))) });
for (const [f, c] of [['ecdsa_secp256r1_sha256_test.json', 'P-256'], ['ecdsa_secp384r1_sha384_test.json', 'P-384'], ['ecdsa_secp521r1_sha512_test.json', 'P-521']])
  for (const impl of ['ecdsa.mjs', 'ecdsa.der-strict-20261115.mjs'])
    await suite({ source: 'wycheproof', file: f, impl, algorithm: 'ECDSA ' + c + ' verify (DER)', each: (m, t, g) => wy(t, tryBool(() => m.ecdsaVerify(H(g.publicKey.uncompressed), H(t.msg), { der: H(t.sig) }, c))) });
await suite({ source: 'wycheproof', file: 'aes_gcm_test.json', impl: 'aes256-gcm.mjs', algorithm: 'AES-256-GCM', each: (m, t, g) => {
  if (g.keySize !== 256) return 'skip:key size ' + g.keySize + ' (module is AES-256 only)';
  if (g.ivSize !== 96) return 'skip:nonce size ' + g.ivSize + ' bits (module takes 96 only)';
  if (g.tagSize !== 128) return 'skip:tag size ' + g.tagSize;
  let opened = null; try { opened = m.aes256gcmOpen(H(t.key), H(t.iv), H(t.ct), H(t.tag), H(t.aad)); } catch { opened = null; }
  const ok = opened !== null && eq(opened, t.msg);
  if (t.result === 'valid') { const s = m.aes256gcmSeal(H(t.key), H(t.iv), H(t.msg), H(t.aad)); return ok && eq(s.ciphertext, t.ct) && eq(s.tag, t.tag); }
  return wy(t, ok);
} });
await suite({ source: 'wycheproof', file: 'chacha20_poly1305_test.json', impl: 'chacha20-poly1305.mjs', algorithm: 'ChaCha20-Poly1305', each: (m, t, g) => {
  if (g.ivSize !== 96) return wy(t, tryBool(() => m.chacha20poly1305Open(H(t.key), H(t.iv), H(t.ct), H(t.tag), H(t.aad))));
  let opened = null; try { opened = m.chacha20poly1305Open(H(t.key), H(t.iv), H(t.ct), H(t.tag), H(t.aad)); } catch { opened = null; }
  const ok = opened !== null && eq(opened, t.msg);
  if (t.result === 'valid') { const s = m.chacha20poly1305Seal(H(t.key), H(t.iv), H(t.msg), H(t.aad)); return ok && eq(s.ciphertext, t.ct) && eq(s.tag, t.tag); }
  return wy(t, ok);
} });
const sealedAead = (openFn) => (m, t) => {
  let opened = null; try { opened = m[openFn](H(t.key), H(t.iv), H(t.ct + t.tag), H(t.aad)); } catch { opened = null; }
  return wy(t, opened !== null && opened !== false && eq(opened, t.msg));
};
await suite({ source: 'wycheproof', file: 'chacha20_poly1305_test.json', impl: 'chacha20-poly1305-xchacha-20261115.mjs', algorithm: 'ChaCha20-Poly1305 (2nd impl)', each: sealedAead('aeadOpen') });
await suite({ source: 'wycheproof', file: 'xchacha20_poly1305_test.json', impl: 'chacha20-poly1305-xchacha-20261115.mjs', algorithm: 'XChaCha20-Poly1305', each: sealedAead('xchacha20Poly1305Open') });
await suite({ source: 'wycheproof', file: 'aes_gcm_siv_test.json', impl: 'aes-gcm-siv.mjs', algorithm: 'AES-GCM-SIV', each: sealedAead('aeadOpen') });
for (const [f, name] of [['hmac_sha256_test.json', 'SHA-256'], ['hmac_sha384_test.json', 'SHA-384'], ['hmac_sha512_test.json', 'SHA-512'], ['hmac_sha3_256_test.json', 'SHA3-256']])
  await suite({ source: 'wycheproof', file: f, impl: 'hmac.mjs', algorithm: 'HMAC-' + name, each: (m, t, g) => wy(t, hex(m.hmac(name, H(t.key), H(t.msg))).slice(0, g.tagSize / 4) === t.tag.toLowerCase()) });
for (const [f, name] of [['hkdf_sha256_test.json', 'SHA-256'], ['hkdf_sha384_test.json', 'SHA-384'], ['hkdf_sha512_test.json', 'SHA-512']])
  await suite({ source: 'wycheproof', file: f, impl: 'hkdf.mjs', algorithm: 'HKDF-' + name, each: (m, t) => { let out = null; try { out = m.hkdf(name, H(t.ikm), t.size, H(t.salt), H(t.info)); } catch { out = null; } return wy(t, out !== null && eq(out, t.okm)); } });
for (const [f, name] of [['pbkdf2_hmacsha256_test.json', 'SHA-256'], ['pbkdf2_hmacsha384_test.json', 'SHA-384'], ['pbkdf2_hmacsha512_test.json', 'SHA-512']])
  await suite({ source: 'wycheproof', file: f, impl: 'pbkdf2.mjs', algorithm: 'PBKDF2-HMAC-' + name, each: (m, t) => { if (t.iterationCount > 200000) return 'skip:iteration count above 200000 (run time)'; let out = null; try { out = m.pbkdf2(name, H(t.password), H(t.salt), t.iterationCount, t.dkLen); } catch { out = null; } return wy(t, out !== null && eq(out, t.dk)); } });
await suite({ source: 'wycheproof', file: 'x25519_test.json', impl: 'x25519.mjs', algorithm: 'X25519', each: (m, t) => { let out = null; try { out = m.x25519Shared(H(t.private), H(t.public)); } catch { out = null; } return wy(t, out !== null && eq(out, t.shared)); } });
await suite({ source: 'wycheproof', file: 'x448_test.json', impl: 'x448.mjs', algorithm: 'X448', each: (m, t) => { let out = null; try { out = m.x448Shared(H(t.private), H(t.public)); } catch { out = null; } return wy(t, out !== null && eq(out, t.shared)); } });
await suite({ source: 'wycheproof', file: 'aes_wrap_test.json', impl: 'aes-keywrap.mjs', algorithm: 'AES-KW (RFC 3394)', each: (m, t) => { let out = null; try { out = m.keyUnwrap(H(t.key), H(t.ct)); } catch { out = null; } return wy(t, out !== null && out !== false && eq(out, t.msg)); } });
await suite({ source: 'wycheproof', file: 'aes_kwp_test.json', impl: 'aes-keywrap.mjs', algorithm: 'AES-KWP (RFC 5649)', each: (m, t) => { let out = null; try { out = m.keyUnwrapPad(H(t.key), H(t.ct)); } catch { out = null; } return wy(t, out !== null && out !== false && eq(out, t.msg)); } });
await suite({ source: 'wycheproof', file: 'rsa_signature_2048_sha256_test.json', impl: 'rsa-pkcs1-v15-verify.mjs', algorithm: 'RSASSA-PKCS1-v1_5 2048 SHA-256 verify', each: (m, t, g) => wy(t, tryBool(() => m.verifyDigestInfo('SHA-256', H(g.publicKey.modulus.replace(/^(00)+/, '')), H(g.publicKey.publicExponent), H(t.msg), H(t.sig)))) });
await suite({ source: 'wycheproof', file: 'rsa_signature_2048_sha256_test.json', impl: 'rsa-pkcs1-v15-verify.mjs', algorithm: 'RSASSA-PKCS1-v1_5 (modulus passed with its DER leading zero)', each: (m, t, g) => wy(t, tryBool(() => m.verifyDigestInfo('SHA-256', H(g.publicKey.modulus), H(g.publicKey.publicExponent), H(t.msg), H(t.sig)))) });
for (const ps of ['44', '65', '87'])
  await suite({ source: 'wycheproof', file: `mldsa_${ps}_verify_test.json`, impl: 'mldsa.mjs', algorithm: `ML-DSA-${ps} verify`, each: (m, t, g) => {
    let ok; try { ok = m.mldsaVerify(H(g.publicKey), H(t.msg), H(t.sig), 'ML-DSA-' + ps, { context: H(t.ctx || '') }) === true; } catch { ok = false; }
    return wy(t, ok); } });
await suite({ source: 'acvp', file: P('ML-DSA-sigVer-FIPS204'), impl: 'mldsa.mjs', algorithm: 'ML-DSA sigVer', each: (m, t, g) => {
  const ext = g.signatureInterface === 'external', mu = String(g.externalMu).toLowerCase() === 'true';
  const o = ext ? { context: H(t.context || '') } : { internal: true };
  if (ext && g.preHash === 'preHash') o.preHash = t.hashAlg;
  if (mu) { o.externalMu = true; }
  let ok; try { ok = m.mldsaVerify(H(t.pk || g.pk), H(mu ? t.mu : t.message), H(t.signature), g.parameterSet, o) === true; } catch (e) { if (/Unknown HashML-DSA prehash/.test(String(e))) return 'skip:pre-hash ' + t.hashAlg + ' not offered by the module'; ok = false; }
  return ok === t.testPassed; } });
for (const ps of ['512', '768', '1024']) {
  await suite({ source: 'wycheproof', file: `mlkem_${ps}_test.json`, impl: 'mlkem.mjs', algorithm: `ML-KEM-${ps} keygen+decaps`, each: (m, t, g) => {
    let ok; try { const k = m.mlkemKeygen(H(t.seed), g.parameterSet); const K = m.mlkemDecapsulate(k.decapsKey, H(t.c), g.parameterSet); ok = eq(k.encapsKey, t.ek) && eq(K, t.K); } catch { ok = false; }
    return wy(t, ok); } });
  await suite({ source: 'wycheproof', file: `mlkem_${ps}_encaps_test.json`, impl: 'mlkem.mjs', algorithm: `ML-KEM-${ps} encaps`, each: (m, t, g) => {
    let ok; try { const r = m.mlkemEncapsulate(H(t.ek), H(t.m), g.parameterSet); ok = eq(r.ciphertext, t.c) && eq(r.sharedSecret, t.K); } catch { ok = false; }
    return wy(t, ok); } });
}

fs.writeFileSync(OUT, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
const T = rows.reduce((a, r) => ({ cases: a.cases + r.cases, pass: a.pass + r.pass, fail: a.fail + r.fail, error: a.error + r.error, skipped: a.skipped + r.skipped }), { cases: 0, pass: 0, fail: 0, error: 0, skipped: 0 });
console.log('\nTOTAL', JSON.stringify(T), '| suites', rows.length, '| suites with any fail/error', rows.filter((r) => r.fail || r.error || r.load_error).length);
