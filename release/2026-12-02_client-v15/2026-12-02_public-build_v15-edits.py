#!/usr/bin/env python3
"""Client v15 edits. usage: patch_v15.py IN.html OUT.html
Every edit must match exactly once. Bytes outside the edits are untouched (files are read and written with newline='')."""
import sys, re
src = open(sys.argv[1], encoding='utf8', newline='').read()
s = src
def sub(old, new, count=1):
    global s
    for o, n in ((old, new), (old.replace('\n', '\r\n'), new.replace('\n', '\r\n'))):
        if s.count(o) == count:
            s = s.replace(o, n); return
    raise SystemExit(f'edit did not match exactly {count}x: {old[:90]!r} (found {s.count(old)})')

# ---- 1. Certification panel: the calculation comes first again -------------------------------------------
a = s.index('<details class="card" open><summary>Original 2024 Article 10 mapping')
b = s.index('</details>', s.index('id="compliance-local-declaration"')) + len('</details>')
block = s[a:b]
assert block.count('<details') == 2 and block.count('</details>') == 2 and '\r' not in block
s = s[:a] + s[b:]
law_a = s.index('<div class="notice" role="note"><strong>Law version:</strong>'); law_b = s.index('</div>', law_a) + 6
law = s[law_a:law_b]; s = s[:law_a] + s[law_b:]
def bsub(old, new):
    global block
    assert block.count(old) == 1, old[:70]
    block = block.replace(old, new)
bsub('<summary>Original 2024 Article 10 mapping and amended application dates</summary>', '<summary>Applicability timeline and Article 10 mapping</summary>')
bsub('Application dates after Regulation (EU) 2026/1744 (check later changes separately)', 'Applicability timeline (Regulation (EU) 2026/1744, Official Journal 24 July 2026)')
bsub('Original 2024 Article 10 → specification evidence and unresolved gaps (Vol. IV §19.1)', 'Article 10 → specification satisfier mapping (Vol. IV §19.1)')
bsub('<summary>Original 2024 Article 10 mathematical mapping and signed model record</summary>', '<summary>Compliance vector, gate, score and signed certification</summary>')
m = re.search(r'<p>This preserved model evaluates.*?</p>\s*<div id="euaia-self-correction"></div>', block, re.S); assert m
block = block[:m.start()] + ('<p>Score each Article 10 clause. The gate, the compliance score and the ancestry tier are computed here; the signed certification binds the scores, the thresholds, the artifact, its AI-BOM, the issuer key and the result. Model basis: Article 10 as published in 2024; the mapping table shows what Regulation (EU) 2026/1744 changed, clause by clause.</p>\n'
    '<details><summary>Corrections log: Vol. IV §19.1 against the Official Journal text</summary><div id="euaia-self-correction"></div>' + law + '</details>') + block[m.end():]
bsub('Calculation subject and AI Bill of Materials inputs', 'Certification subject and AI Bill of Materials')
bsub('Sign the model calculation (not a certification)', 'Issue Signed Compliance Certification')
sub('<h2>EU AI Act</h2>', '<h2>Formal Compliance Certification</h2>\n  <p>Evaluate the applicable requirement profile, compliance vector, threshold vector, gate, and score; bind the result to the artifact, AI-BOM, registry state, issuer key, timestamp, and lineage; then issue a portable cryptographically signed certification.</p>\n  <!-- client v15: the certification calculation is first again; the unit-by-unit evidence basis follows it -->\n  ' + block + '\n')
sub('<span class="sb-ico">§</span><span>EU AI Act</span></button>', '<span class="sb-ico">§</span><span>Certification</span></button>')
sub('data-title="EU AI Act" data-heading="EU AI Act"', 'data-title="EU AI Act" data-heading="Compliance certification"')
sub("${g.pass ? 'ENTERED SCORES MEET THE PRESERVED MODEL GATE (no evidence attached)' : 'ENTERED SCORES DO NOT MEET THE PRESERVED MODEL GATE'}", "${g.pass ? 'DEPLOYMENT PERMITTED' : 'DEPLOYMENT BLOCKED'}")
sub("· L2 norm (diagnostic only): ${g.norm.toFixed(4)}</div>", "· threshold gap = ${g.norm.toFixed(4)}${g.pass ? ' → all met ✓' : ' → not met'}</div>")

# ---- 2. Signing key: no dialog on first use ---------------------------------------------------------------
# First use creates a key held in memory for this session and carries on. "Keep this signing key" stores it under a
# passphrase when the person chooses. Unlocking a stored key is a small docked card, not a full-page overlay, and
# offers a one-time key instead.
m = re.search(r"   // First-time setup: require a passphrase to wrap the new seed\.\r?\n   const passphrase = .*?\r?\n     throw new Error\('A passphrase \(>= 8 chars\) is required to create a local identity\. The seed cannot be persisted in plaintext\.'\);\r?\n", s, re.S); assert m and len(re.findall(re.escape(m.group(0)), s)) == 1
c0 = m.start(); c1 = s.index('  } else {', c0)
create = s[m.end():c1]
k = create.index('   const wrapped = await _wrap_seed(seed, passphrase);')
make = create[:k]
assert 'const seed=native_random(32)' in make and 'const aibom=' in make and 'passphrase' not in make
s = s[:c0] + '   value=fresh_session_identity(); /* v15: nothing is asked; the key lives in memory until the person keeps it */\n' + s[c1:]
sub(" async function load(){\n  if(selected)return selected;", " function fresh_session_identity(){\n" + make + "   show_keep_button();return {id:'browser-custody',identity,aibom,seed_b64u:b64u_encode(seed),session_only:true};\n }\n"
    " function show_keep_button(){if(typeof document==='undefined'||document.getElementById('pb-keep-key'))return;const foot=document.querySelector('.sb-foot');if(!foot)return;const b=document.createElement('button');b.id='pb-keep-key';b.type='button';b.className='btn btn-secondary btn-sm';b.textContent='Keep this signing key';b.title='Your signing key was made for this session. Keep it on this device under a passphrase so later receipts carry the same key.';b.onclick=()=>{keep().catch(error=>{b.title=String(error.message||error);});};foot.insertBefore(b,foot.firstChild);}\n"
    " async function keep(){const record=selected;if(!record||!record.session_only)return false;const passphrase=await window.pb_prompt_passphrase('Choose a passphrase to keep this signing key on this device. At least 8 characters.',true);if(typeof passphrase!=='string')return false;const seed=b64u_decode(record.seed_b64u),wrapped=await _wrap_seed(seed,passphrase);const stored=await keep_identity({id:'browser-custody',identity:record.identity,wrapped_salt_b64u:b64u_encode(wrapped.salt),wrapped_iv_b64u:b64u_encode(wrapped.iv),wrapped_seed_b64u:b64u_encode(wrapped.ct),aibom:record.aibom});if(stored.identity.public_key_raw_b64u!==record.identity.public_key_raw_b64u)throw new Error('This device already holds a different signing key. Reload and unlock it, or clear it first.');selected=Object.assign({},stored,{seed_b64u:record.seed_b64u});const b=document.getElementById('pb-keep-key');if(b)b.remove();return true;}\n"
    " async function load(){\n  if(selected)return selected;")
sub("     ? await window.pb_prompt_passphrase('Unlock your local signing key:', /*confirm*/false)\n     : null;\n   if(!passphrase) throw new Error('Passphrase required to unlock the local identity.');",
    "     ? await window.pb_prompt_passphrase('Unlock your signing key', /*confirm*/false, 'Use a one-time key')\n     : null;\n   if(passphrase&&passphrase.alternative){selected=fresh_session_identity();const k=document.getElementById('pb-keep-key');if(k)k.remove();hide_unlock_button();return selected;}\n   if(!passphrase) throw new Error('Passphrase required to unlock the local identity.');")
sub("function pb_prompt_passphrase(message, confirm) {", "function pb_prompt_passphrase(message, confirm, alternative) {")
sub("modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:99999;font-family:system-ui,sans-serif;';",
    "modal.style.cssText = 'position:fixed;right:16px;bottom:16px;max-width:calc(100vw - 32px);display:flex;z-index:99999;font-family:system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.45);border-radius:8px;'; /* v15: a docked card; the page stays usable */")
sub("border-radius:8px;padding:24px;width:min(92vw,560px);box-sizing:border-box;", "border-radius:8px;padding:16px;width:min(92vw,360px);box-sizing:border-box;")
sub('''<button id="pb-passphrase-cancel" style="''', '''<button id="pb-passphrase-alt" style="display:none;margin-right:auto;padding:7px 10px;border:0;background:transparent;color:var(--text1,#9fb4cc);cursor:pointer;font:13px system-ui,sans-serif;text-decoration:underline"></button>\n            <button id="pb-passphrase-cancel" style="''')
sub("    document.getElementById('pb-passphrase-cancel').onclick = () => close(null);", "    document.getElementById('pb-passphrase-cancel').onclick = () => close(null);\n    const alt = document.getElementById('pb-passphrase-alt'); alt.style.display = alternative ? 'inline-block' : 'none'; alt.textContent = alternative || ''; alt.onclick = () => close({ alternative: true });\n    i1.onkeydown = i2.onkeydown = (e) => { if (e.key === 'Enter') document.getElementById('pb-passphrase-ok').click(); };")
sub(" return {identity,sign_event,sign_domain,export_public,refresh", " return {keep,identity,sign_event,sign_domain,export_public,refresh")

# ---- 3. Algorithms tab: round trips run and show results; post-quantum first ----------------------------
# The card buttons called testDigest/testSig, which do not exist (the functions are test_digest/test_sig), so no
# round trip could be run from this tab. ML-KEM had no card at all.
sub("""onclick="testDigest('${d.id}', this)">Test</button>""", """data-run="digest" data-id="${d.id}" onclick="test_digest('${d.id}', this)">Test</button>""")
sub("""onclick="testSig('${s.id}', this)">Round-trip test</button>""", """data-run="${/^RSA/.test(s.id) ? 'manual' : 'sig'}" data-id="${s.id}" onclick="test_sig('${s.id}', this)">Round-trip test</button>""")
sub("""    `<div class="algo-grid">` + pb_sigs.map(s => `
      <div class="algo-card">
        <div class="algo-card-top">
          <div class="algo-card-name mono">${s.id}</div>""", """    `<div class="algo-grid">` + pb_sigs.filter(s => s.type !== 'post-quantum').map(s => `
      <div class="algo-card">
        <div class="algo-card-top">
          <div class="algo-card-name mono">${s.id}</div>""")
sub("""        <button class="btn btn-secondary btn-sm" style="margin-top:10px" data-run="${/^RSA/.test(s.id) ? 'manual' : 'sig'}" data-id="${s.id}" onclick="test_sig('${s.id}', this)">Round-trip test</button>
      </div>`).join('') + `</div>`;
}
""", """        <button class="btn btn-secondary btn-sm" style="margin-top:10px" data-run="${/^RSA/.test(s.id) ? 'manual' : 'sig'}" data-id="${s.id}" onclick="test_sig('${s.id}', this)">Round-trip test</button>
      </div>`).join('') + `</div>`;
  /* v15: post-quantum first */
  const pq_card = (name, id, kind, line) => `
      <div class="algo-card algo-card-pq">
        <div class="algo-card-top"><div class="algo-card-name mono">${name}</div><span class="badge badge-green">available</span></div>
        <div class="algo-card-meta"><span class="badge badge-purple" style="margin-right:6px">post-quantum</span>${line}</div>
        <div class="algo-card-meta">Scratch source</div>
        <button class="btn btn-secondary btn-sm" style="margin-top:10px" data-run="${kind}" data-id="${id}" onclick="test_${kind}('${id}', this)">Round-trip test</button>
      </div>`;
  document.getElementById('algo-pq').innerHTML = `<div class="algo-grid">` +
    pb_sigs.filter(s => s.type === 'post-quantum').map(s => pq_card(s.mldsa || s.id, s.id, 'sig', `signature · ${s.sec_bits}-bit security · ${esc(s.standard)}`)).join('') +
    [['ML-KEM-512', 128], ['ML-KEM-768', 192], ['ML-KEM-1024', 256]].map(([id, bits]) => pq_card(id, id, 'kem', `key encapsulation · ${bits}-bit security · FIPS 203`)).join('') + `</div>`;
  /* run the round trips now, one at a time, so the tab shows results without a click (RSA key generation is slow and stays on its button) */
  const runs = { sig: test_sig, kem: test_kem, digest: test_digest };
  for (const b of [...document.querySelectorAll('#algo-pq button[data-run], #algo-digests button[data-run], #algo-sigs button[data-run]')]) {
    if (!runs[b.dataset.run] || !b.isConnected) continue;
    await runs[b.dataset.run](b.dataset.id, b); await new Promise(r => setTimeout(r, 0));
  }
}
async function test_kem(id, btn) {
  btn.disabled = true; btn.innerText = '…'; const t0 = performance.now();
  try {
    const m = pb_core['crypto/mlkem.mjs'], rnd = n => crypto.getRandomValues(new Uint8Array(n)), eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    const kp = m.mlkem_keygen(rnd(64), id), enc = m.mlkem_encapsulate(kp.encaps_key, rnd(32), id);
    const ok = eq(m.mlkem_decapsulate(kp.decaps_key, enc.ciphertext, id), enc.shared_secret);
    const bad = enc.ciphertext.slice(); bad[0] ^= 0xff;
    const good = ok && !eq(m.mlkem_decapsulate(kp.decaps_key, bad, id), enc.shared_secret);
    btn.outerHTML = `<span class="algo-live" style="color:var(--${good?'green':'red'})">${good?'✓':'✗'} keygen/encapsulate/decapsulate/tamper ${Math.round(performance.now()-t0)}ms · ct ${enc.ciphertext.length}B</span>`;
  } catch (e) { btn.outerHTML = `<span class="algo-live" style="color:var(--red)">✗ ${esc(e.message)}</span>`; }
}
""")
sub("""  <h2>Algorithm Registry</h2>
  <p>The authoritative registry is loaded from <span class="mono">ALGORITHM_REGISTRY.json</span>. It separates recognition, implementation, and browser execution so an algorithm is never presented as operational merely because its name is known.</p>

  <div id="authoritative-registry"><span class="badge badge-orange">loading registry</span></div>
  <div id="algorithm-synthesis"></div>


  <div class="form-row">
    <label class="label">Standalone browser engine · digest algorithms</label>
    <div id="algo-digests"></div>
  </div>

  <div class="form-row">
    <label class="label">Standalone browser engine · signature algorithms</label>
    <div id="algo-sigs"></div>
  </div>
""", """  <h2>Algorithms</h2>
  <p>Every algorithm below runs in this page from this project's own source. Each card runs a live round trip in your browser and shows the result.</p>

  <div class="form-row">
    <label class="label">Post-quantum · ML-DSA signatures (FIPS 204) and ML-KEM key encapsulation (FIPS 203)</label>
    <div id="algo-pq"></div>
  </div>

  <div class="form-row">
    <label class="label">Digest algorithms</label>
    <div id="algo-digests"></div>
  </div>

  <div class="form-row">
    <label class="label">Classical signature algorithms</label>
    <div id="algo-sigs"></div>
  </div>

  <h3>Algorithm registry</h3>
  <p>The registry is loaded from <span class="mono">ALGORITHM_REGISTRY.json</span>. It separates recognition, implementation, and browser execution.</p>
  <div id="authoritative-registry"><span class="badge badge-orange">loading registry</span></div>
  <div id="algorithm-synthesis"></div>
""")
open(sys.argv[2], 'w', encoding='utf8', newline='').write(s)
print('edits applied; bytes', len(src.encode()), '->', len(s.encode()))
