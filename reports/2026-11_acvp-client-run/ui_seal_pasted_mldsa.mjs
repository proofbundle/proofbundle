// Seal through the app's own sealBundle() with a pasted ML-DSA-44 private key (no generated pair in memory),
// then verify the sealed bundle with the app's verifyCore and with the original build for comparison.
import { boot } from '/home/claude/work/survey/crypto_scripts/boot.mjs';
const out = {};
for (const [label, path] of [['patched', process.argv[2]], ['original', process.argv[3]]]) {
  const errs = []; const win = await boot(path, errs);
  const res = await win.eval(`(async()=>{const o={};const D=PB_CORE['crypto/mldsa.mjs'];const kp=D.mldsaKeygen(new Uint8Array(32).fill(5));
   _currentKey=null; registerBundle=async(b)=>{window.__captured=b;}; document.getElementById('seal-bundle-json').value='{"hdr":{"profile":"PB-INTEGRITY-1"},"payload":"aGVsbG8"}';
   const sel=document.getElementById('seal-sigalg'); o.has_option=[...sel.options].some(x=>x.value==='Dilithium2'); sel.value='Dilithium2';
   document.getElementById('seal-digestalg').value='SHA-256'; document.getElementById('seal-privkey').value=b64uEncode(kp.privateKey);
   let notified=null; const nE=window.notifyError; window.notifyError=(m)=>{notified=m;}; 
   try{await sealBundle();}catch(e){o.threw=e.message;} window.notifyError=nE; o.notify=notified;
   const b=window._lastSealed||window.__captured; o.sealed=!!b; if(b){o.pub_matches=b.seal&&b.seal.pub_b64u===b64uEncode(kp.publicKey); const v=await verifyCore(JSON.parse(JSON.stringify(b)),{}); o.verify=v.outcome||v.status||JSON.stringify(v).slice(0,120);}
   return JSON.stringify(o);})()`);
  out[label] = JSON.parse(res); out[label].errors = errs.slice(0, 3); win.close();
}
console.log(JSON.stringify(out, null, 1)); process.exit(0);
