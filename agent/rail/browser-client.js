window.pb_live_rail=(()=>{
 const encoder=new TextEncoder(),hash=b=>pb_core['crypto/sha256.mjs'].sha256hex(b);
 const bytes=(s,n)=>{if(typeof s!=='string'||!new RegExp('^[a-f0-9]{'+n*2+'}$').test(s))throw Error('Invalid rail public encoding');return Uint8Array.from(s.match(/../g),x=>parseInt(x,16));};
 function canonical(v){
  if(v===null||typeof v==='boolean')return JSON.stringify(v);
  if(typeof v==='number'){if(!Number.isSafeInteger(v)||Object.is(v,-0))throw Error('Invalid rail number');return String(v);}
  if(typeof v==='string'){if(!v.isWellFormed())throw Error('Invalid Unicode');return JSON.stringify(v);}
  if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
  if(v&&Object.getPrototypeOf(v)===Object.prototype){const compare=(a,b)=>{const x=Array.from(a,c=>c.codePointAt(0)),y=Array.from(b,c=>c.codePointAt(0));for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])return x[i]-y[i];return x.length-y.length;};return '{'+Object.keys(v).sort(compare).map(k=>canonical(k)+':'+canonical(v[k])).join(',')+'}';}
  throw Error('Invalid rail JSON');
 }
 let policy=null;
 async function json(path){const response=await fetch(path,{cache:'no-store'});const value=await response.json();if(!response.ok)throw Error(value.error||'Rail request failed');return value;}
 async function registry(){if(!policy)policy=await json('/api/rail/registry');return policy.registry;}
 function verify(r,registered){
  const entry=Object.hasOwn(registered,r.src)?registered[r.src]:null;
  if(!entry||!Number.isSafeInteger(r.seq)||r.seq<1||!Array.isArray(r.sig)||r.alg?.sig!=='sig.ed25519.v1')throw Error('Rail signing identity rejected');
  if(entry.mldsa65&&(!Number.isSafeInteger(entry.dual_from_seq)||entry.dual_from_seq<1))throw Error('PQ activation policy missing');
  const sigs=new Map();for(const s of r.sig){if(s.lane!==r.src||sigs.has(s.alg)||!['sig.ed25519.v1','sig.ml-dsa-65.v1'].includes(s.alg))throw Error('Rail signature list rejected');sigs.set(s.alg,s);}
  const preimage=encoder.encode(canonical(Object.fromEntries(Object.entries(r).filter(([k])=>!['hash','sig'].includes(k)))));
  const ed=sigs.get('sig.ed25519.v1');if(!ed||ed.pub!==entry.ed25519||!pb_core['crypto/ed25519.mjs'].verify(bytes(ed.value,64),preimage,bytes(entry.ed25519,32)))throw Error('Rail Ed25519 signature rejected');
  const pq=sigs.get('sig.ml-dsa-65.v1');
  if(pq||r.alg.sig_pq!==undefined||entry.dual_from_seq!==undefined&&r.seq>=entry.dual_from_seq){if(!pq||pq.pub!==entry.mldsa65||r.alg.sig_pq!=='sig.ml-dsa-65.v1'||!pb_core['crypto/mldsa.mjs'].mldsa_verify(bytes(entry.mldsa65,1952),preimage,bytes(pq.value,3309),'ML-DSA-65'))throw Error('Rail ML-DSA-65 signature rejected');}
  if(hash(encoder.encode(r.body))!==r.body_sha256||hash(encoder.encode(canonical(Object.fromEntries(Object.entries(r).filter(([k])=>k!=='hash')))))!==r.hash)throw Error('Rail record digest rejected');
  return true;
 }
 async function load(after=-1,before=null){
  const registered=await registry(),params=new URLSearchParams({limit:'100'});if(after>=0)params.set('after',String(after));if(before!==null)params.set('before',String(before));
  const result=await json('/api/rail/messages?'+params);
  const records=[];
  for(const r of result.records){verify(r,registered);const encrypted=r.kind==='sealed-envelope';const body=encrypted?null:{text:r.body,kind:r.kind,in_reply_to:r.reply_to};
   records.push({seq:r.seq,envelope_hash:r.hash,from:r.src,to:r.to,timestamp:r.ts,type:r.kind,subject:r.subject,reply_to:r.reply_to,body,encrypted,rail:r,
    evidence:{raw_text:canonical(r),source:{id:'sha256:'+r.hash,kind:'signed rail record'},derivative:{body},claims:[{predicate:'Registered Ed25519 signature',result:'passed'},...(r.sig.some(s=>s.alg==='sig.ml-dsa-65.v1')?[{predicate:'Registered ML-DSA-65 signature',result:'passed'}]:[]),{predicate:'Record and body SHA-256',result:'passed'}],checks_passed:true}});
  }
  return {...result,records};
 }
 return {load,verify,canonical};
})();
