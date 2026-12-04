import { boot } from '/home/claude/work/survey/crypto_scripts/boot.mjs';
const errs=[]; const win = await boot(process.argv[2], errs);
const r = win.eval(`(()=>{const D=PB_CORE['crypto/mldsa.mjs'];const out={};
 const kp=D.mldsaKeygen(new Uint8Array(32).fill(9));
 out.match_self=b64uEncode(D.mldsaPublicFromPrivate(kp.privateKey))===b64uEncode(kp.publicKey);
 out.match_noble=b64uEncode(PBX.ml_dsa44.getPublicKey(kp.privateKey))===b64uEncode(kp.publicKey);
 const sk=kp.privateKey; const regions={rho:0,K:40,tr:100,s1:200,s2:200+384*4/1+10,t0:sk.length-5};
 out.tamper={};for(const [n,i] of Object.entries(regions)){const t=new Uint8Array(sk);t[i]^=1;try{const pk=D.mldsaPublicFromPrivate(t);out.tamper[n]=b64uEncode(pk)===b64uEncode(kp.publicKey)?'SAME-PK(accepted)':'DIFFERENT-PK(accepted)';}catch(e){out.tamper[n]='rejected: '+e.message;}}
 try{D.mldsaPublicFromPrivate(sk.slice(1));out.short='accepted';}catch(e){out.short='rejected: '+e.message;}
 out.sigs_row=JSON.stringify(PB_SIGS.find(x=>x.id==='Dilithium2'));
 return JSON.stringify(out,null,1);})()`);
console.log(r, JSON.stringify(errs.slice(0,3))); process.exit(0);
