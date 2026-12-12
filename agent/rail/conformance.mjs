import fs from 'node:fs';
import {mldsaVerify} from '../../crypto/mldsa.mjs';
import {mlkemKeygen,mlkemEncapsulate,mlkemDecapsulate,mlkemCheckEncapsulationKey,mlkemCheckDecapsulationKey} from '../../crypto/mlkem.mjs';
const hex=x=>new Uint8Array(Buffer.from(x,'hex'));
const eq=(a,b)=>Buffer.from(a).toString('hex')===b.toLowerCase();
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
export function runConformance({signatureVectors,keygenVectors,kemVectors}){
let passed=0;const failed=[];
function check(ok,id){if(ok)passed++;else failed.push(id);}
const ds=read(signatureVectors);
for(const g of ds.testGroups.filter(g=>g.parameterSet==='ML-DSA-65'))for(const t of g.tests){
 const options={context:hex(t.context||''),internal:g.signatureInterface==='internal',externalMu:g.externalMu};
 if(g.preHash==='preHash')options.preHash=t.hashAlg;
 check(mldsaVerify(hex(t.pk),hex(t.mu||t.message),hex(t.signature),'ML-DSA-65',options)===t.testPassed,`ML-DSA-65/${g.tgId}/${t.tcId}`);
}
const kg=read(keygenVectors);
for(const g of kg.testGroups.filter(g=>g.parameterSet==='ML-KEM-768'))for(const t of g.tests){const k=mlkemKeygen(hex(t.d+t.z));check(eq(k.encapsKey,t.ek)&&eq(k.decapsKey,t.dk),`ML-KEM-768/keygen/${t.tcId}`);}
const kem=read(kemVectors);
for(const g of kem.testGroups.filter(g=>g.parameterSet==='ML-KEM-768'))for(const t of g.tests){
 if(g.function==='encapsulation'){const k=mlkemEncapsulate(hex(t.ek),hex(t.m));check(eq(k.ciphertext,t.c)&&eq(k.sharedSecret,t.k),`ML-KEM-768/encap/${t.tcId}`);}
 else if(g.function==='encapsulationKeyCheck')check(mlkemCheckEncapsulationKey(hex(t.ek))===t.testPassed,`ML-KEM-768/ek-check/${t.tcId}`);
 else if(g.function==='decapsulationKeyCheck')check(mlkemCheckDecapsulationKey(hex(t.dk))===t.testPassed,`ML-KEM-768/dk-check/${t.tcId}`);
 else if(g.function==='decapsulation'){check(eq(mlkemDecapsulate(hex(t.dk||g.dk),hex(t.c)),t.k),`ML-KEM-768/decap/${t.tcId}`);}
}
return {passed,failed};
}
