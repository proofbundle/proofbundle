// Embed the same pure verification module and pinned source bytes in both offline entry points.
import { readFileSync, writeFileSync } from 'node:fs';
import { verifySiSecondWitness } from '../src/si-second.mjs';

const sources = new URL('../formal/si-second/source-record/', import.meta.url);
const witness = readFileSync(new URL('witness.json', sources));
const receipt = readFileSync(new URL('witness.pb.json', sources));
verifySiSecondWitness(witness, receipt);

const importMap = {
  './canonical/canonical-json.mjs': "const {canonicalize_object: canonicalizeObject, parse_json: parseJSON} = core['src/canonical/canonical-json.mjs'];",
  './encoding/base64url.mjs': "const {base64url_to_bytes: base64urlToBytes, bytes_to_base64url: bytesToBase64url} = core['src/encoding/base64url.mjs'];",
  '../crypto/sha256.mjs': "const {sha256, sha256hex} = core['crypto/sha256.mjs'];",
  '../crypto/keccak.mjs': "const {sha3_384} = core['crypto/keccak.mjs'];",
  '../crypto/ed25519.mjs': "const {verify: verifyEd25519} = core['crypto/ed25519.mjs'];",
};
const source = readFileSync(new URL('../src/si-second.mjs', import.meta.url), 'utf8');
const module = source.replace(/^import .* from '([^']+)';$/gm, (_line, name) => {
  if (!Object.hasOwn(importMap, name)) throw new Error('Missing browser module for ' + name);
  return importMap[name];
}).replace(/^export /gm, '');
if (/^(import|export)\s/m.test(module)) throw new Error('Unresolved SI witness module syntax');

const card = `<!-- PB SI SECOND CARD START -->
  <details class="card" id="si-second-card">
    <summary>SI-second witness</summary>
    <p>Verify the exact caesium-133 period count and the signed reference artifact.</p>
    <div class="btn-row">
      <button class="btn btn-secondary" type="button" id="si-second-bundled">Verify bundled SI-second witness</button>
    </div>
    <form id="si-second-form">
      <div class="form-grid">
        <label class="label">Witness JSON <input id="si-second-witness" type="file" accept=".json,application/json" required></label>
        <label class="label">Signed artifact receipt <input id="si-second-receipt" type="file" accept=".json,application/json" required></label>
      </div>
      <button class="btn btn-secondary" type="submit">Verify supplied SI-second witness</button>
    </form>
    <p id="si-second-status" role="status"></p>
    <dl id="si-second-result" hidden></dl>
  </details>
<!-- PB SI SECOND CARD END -->`;

const script = `<!-- PB SI SECOND SCRIPT START -->
<script id="pb-si-second">
window.pb_si_second = (() => {
  const core = window.pb_core || window.PB_CORE;
${module}
  const by = id => document.getElementById('si-second-' + id);
  const witnessB64u = ${JSON.stringify(witness.toString('base64url'))};
  const receiptB64u = ${JSON.stringify(receipt.toString('base64url'))};
  const verifyBundledWitness = () => verifySiSecondWitness(base64urlToBytes(witnessB64u), base64urlToBytes(receiptB64u));
  function report(result) {
    by('status').textContent = 'Verified form-only witness and signed artifact.';
    const details = by('result');
    details.replaceChildren();
    for (const [term, value] of [
      ['Caesium-133 periods per SI second', result.periods],
      ['Ground-state levels', 'F = 3 and F = 4'],
      ['Evidence scope', 'Form-only reference definition and signed artifact integrity.'],
      ['Witness SHA-256', result.reference.witness_sha256],
      ['Receipt SHA-256', result.reference.receipt_sha256],
      ['Pinned Ed25519 public key', result.signer],
    ]) {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = term;
      dd.textContent = value;
      dd.style.overflowWrap = 'anywhere';
      details.append(dt, dd);
    }
    details.hidden = false;
  }
  let request = 0;
  function resetResult() {
    request++;
    by('result').hidden = true;
    by('status').textContent = '';
  }
  async function verifyFrom(check) {
    resetResult();
    const started = request;
    by('status').textContent = 'Verifying SI-second witness…';
    try {
      const result = await check();
      if (started === request) report(result);
    } catch (error) {
      if (started === request) by('status').textContent = (error.code || 'UNAVAILABLE') + ' · ' + error.message;
    }
  }
  by('witness').onchange = by('receipt').onchange = resetResult;
  by('bundled').onclick = () => verifyFrom(verifyBundledWitness);
  by('form').onsubmit = event => {
    event.preventDefault();
    return verifyFrom(async () => {
      const files = [by('witness').files[0], by('receipt').files[0]];
      const bytes = await Promise.all(files.map(async file => {
        if (file.size > 1048576) throw new Error('The witness and its receipt must each fit within one artifact chunk.');
        return new Uint8Array(await file.arrayBuffer());
      }));
      return verifySiSecondWitness(...bytes);
    });
  };
  return Object.freeze({
    verifyBundledWitness, validateSiSecondForm, verifySiSecondWitness,
    splitCaesiumTicks, isPinnedSiSecondWitnessReference, SI_SECOND_WITNESS_REFERENCE,
  });
})();
</script>
<!-- PB SI SECOND SCRIPT END -->`;

function replaceOrInsert(html, name, content, anchor) {
  const existing = new RegExp('<!-- PB SI SECOND ' + name + ' START -->[\\s\\S]*?<!-- PB SI SECOND ' + name + ' END -->');
  if (existing.test(html)) return html.replace(existing, () => content);
  if (!html.includes(anchor)) throw new Error('SI witness HTML anchor missing');
  return html.replace(anchor, () => (anchor.startsWith('\n') ? '\n' : '') + content + '\n' + anchor);
}

for (const name of ['index.html', 'proofbundle.html']) {
  const file = new URL('../' + name, import.meta.url);
  let html = readFileSync(file, 'utf8');
  html = replaceOrInsert(html, 'CARD', card, '  <div id="verify-drop" class="hero-drop"');
  html = replaceOrInsert(html, 'SCRIPT', script, '\n</body>\n</html>');
  writeFileSync(file, html);
}
