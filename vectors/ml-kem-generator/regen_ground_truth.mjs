// Regenerate the time-domain-defective ML-KEM "ground truth" files from their preserved seeds
// (d, z, m) with the from-scratch FIPS 203 module (mlkem.mjs, ACVP-conformant per survey/crypto.md).
// Hostile cases are re-derived by applying each original mutation to the corrected base.
// Usage: node regen_ground_truth.mjs <in.json> <out.json>   (never overwrites)
import fs from 'node:fs'; import crypto from 'node:crypto';
import { keyGenInternal, encapsInternal, decapsInternal, mlkemCheckDecapsulationKey, PARAMS } from './mlkem.mjs';
const [inp, outp] = process.argv.slice(2);
if (fs.existsSync(outp)) throw new Error('refusing to overwrite ' + outp);
const raw = fs.readFileSync(inp); const d = JSON.parse(raw);
const K2P = { 2: 'ML-KEM-512', 3: 'ML-KEM-768', 4: 'ML-KEM-1024' };
const pset = d.scheme || K2P[d.params.K];
const hx = (u) => Buffer.from(u).toString('hex'), bx = (s) => new Uint8Array(Buffer.from(s, 'hex'));
const ctLen = 32 * (PARAMS[pset].du * PARAMS[pset].k + PARAMS[pset].dv);
const old_v = d.vectors, new_v = [];
for (const v of old_v) {
  const { encapsKey: ek, decapsKey: dk } = keyGenInternal(bx(v.d), bx(v.z), pset);
  const { sharedSecret: ss, ciphertext: ct } = encapsInternal(ek, bx(v.m), pset);
  const back = decapsInternal(dk, ct, pset); if (hx(back) !== hx(ss)) throw new Error('round trip failed ' + v.name);
  new_v.push(Object.assign({}, v, { ek: hx(ek), dk: hx(dk), ct: hx(ct), ss: hx(ss) }));
}
const base_old = old_v[0], base_new = new_v[0];
const bo_ct = bx(base_old.ct), bn_ct = bx(base_new.ct), bo_dk = bx(base_old.dk), bn_dk = bx(base_new.dk);
function remap(h_bytes, old_b, new_b, name) {
  if (h_bytes.length === 0) return h_bytes;
  const absolute = /all_zero|all_ff|random|zero_c1|all_ones/.test(name);
  if (h_bytes.length < old_b.length) { if (hx(h_bytes) !== hx(old_b.subarray(0, h_bytes.length))) throw new Error('unrecognized truncation ' + name); return new_b.slice(0, h_bytes.length); }
  if (h_bytes.length > old_b.length) { if (hx(h_bytes.subarray(0, old_b.length)) !== hx(old_b)) throw new Error('unrecognized extension ' + name); const o = new Uint8Array(h_bytes.length); o.set(new_b); o.set(h_bytes.subarray(old_b.length), old_b.length); return o; }
  if (/random/.test(name)) return h_bytes;                          // random ciphertexts are absolute inputs
  const o = new Uint8Array(new_b);
  for (let i = 0; i < o.length; i++) if (h_bytes[i] !== old_b[i]) o[i] = absolute && (h_bytes[i] === 0 || h_bytes[i] === 0xff) ? h_bytes[i] : (new_b[i] ^ old_b[i] ^ h_bytes[i]);
  return o;
}
const hostile = [], summary = {};
for (const h of d.hostile || []) {
  const nh = Object.assign({}, h);
  if (h.dk === 'None' || h.dk == null) { hostile.push(nh); continue; }
  const h_dk = bx(h.dk), h_ct = bx(h.ct);
  let dk;
  const j = old_v.findIndex((v) => v.dk === h.dk);
  if (j > 0) dk = bx(new_v[j].dk); else dk = remap(h_dk, bo_dk, bn_dk, h.name);
  const ct = (h.ct === base_old.ct) ? bn_ct : remap(h_ct, bo_ct, bn_ct, h.name);
  nh.dk = hx(dk); nh.ct = hx(ct);
  let verdict, ssv = null;
  if (ct.length !== ctLen) verdict = 'REJECT (length)';
  else if (!mlkemCheckDecapsulationKey(dk, pset)) { verdict = 'REJECT (dk input check, FIPS 203 §7.3)'; ssv = hx(decapsInternal(dk, ct, pset)); }
  else { ssv = hx(decapsInternal(dk, ct, pset)); verdict = ssv === base_new.ss ? (h.name === 'control_valid' ? 'ACCEPT' : 'SHARED_SECRET_PRESERVED') : 'IMPLICIT_REJECTION'; }
  if (verdict.startsWith('REJECT')) { nh.expected_shared_secret = null; if (ssv) nh.unchecked_decaps_output = ssv; } // a conforming decapsulator returns no secret
  else nh.expected_shared_secret = ssv;
  const old_class = String(h.expected_verdict).split(' ')[0];
  nh.expected_verdict = verdict.startsWith(old_class) ? h.expected_verdict : verdict;
  if (!verdict.startsWith(old_class)) nh.verdict_changed_from = h.expected_verdict;
  summary[verdict.split(' ')[0]] = (summary[verdict.split(' ')[0]] || 0) + 1;
  hostile.push(nh);
}
const out = Object.assign({}, d, { vectors: new_v, hostile });
if ('hostile_summary' in d) out.hostile_summary = summary;
if ('hostile_implicit_rejection_all' in d) out.hostile_implicit_rejection_all = Object.keys(summary).every((k) => k === 'IMPLICIT_REJECTION');
out.correction = {
  date: '2026-10-30', source_file_sha256: crypto.createHash('sha256').update(raw).digest('hex'),
  defect: 'ek/dk/ct/ss were produced by a time-domain (non-NTT) model: dk_PKE held CBD-small coefficients instead of ByteEncode12(NTT(s)); 0/6 agreement with FIPS 203 on ek, dk and ct.',
  method: 'Re-derived from the preserved d, z, m seeds with FIPS 203 Algorithms 16-18 (mlkem.mjs sha256 ' + crypto.createHash('sha256').update(fs.readFileSync(new URL('./mlkem.mjs', import.meta.url))).digest('hex') + '); hostile cases re-derived by applying each original mutation to the corrected base; expected values recomputed; independently checked with kyber-py (check_corrected.py).',
  superseded_note: d.note ?? null,
};
if ('note' in d) out.note = 'FIPS 203 KAT re-derived 2026-10-30 from the preserved seeds (see correction). Prior note retained in correction.superseded_note.';
fs.writeFileSync(outp, JSON.stringify(out, null, 1) + '\n');
console.log(outp.split('/').pop(), pset, 'vectors', new_v.length, 'hostile', hostile.length, JSON.stringify(summary), 'changed', hostile.filter((h) => h.verdict_changed_from).map((h) => h.name).join(','));
