import * as nc from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runExtraProvider } from './roundtrip-providers.mjs';

const DEFAULT_REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const msg = Buffer.from('abc');
const other = Buffer.from('abd');
const key = Buffer.alloc(32, 7);
const salt = Buffer.from('conformance salt');
const nonce = Buffer.alloc(12, 3);
const same = (a, b) => a != null && b != null && Buffer.from(a).equals(Buffer.from(b));
const load = (repo, path) => import(pathToFileURL(resolve(repo, path)));
const crypto = (repo, module) => load(repo, 'crypto/' + module + '.mjs');
const bytes = hex => Buffer.from(hex, 'hex');

function readRegistry(repo) {
  return JSON.parse(readFileSync(resolve(repo, 'ALGORITHM_REGISTRY.json'), 'utf8'));
}

export function listRoundtripAlgorithms({ repo = DEFAULT_REPO } = {}) {
  return readRegistry(repo).map(item => ({
    id: item.canonicalName, family: item.primitiveFamily,
    registryStatus: item.implementationStatus,
    exercise: ({ DIGEST: 'known-answer or differential', MAC: 'tag differential',
      KDF: 'derivation differential', SIGNATURE: 'sign / verify',
      KEM: 'encapsulate / decapsulate or key agreement', AEAD: 'encrypt / decrypt',
      HYBRID_KEM: 'generic composition encapsulate / decapsulate',
      HYBRID_SIGNATURE: 'generic composition sign / verify',
    })[item.primitiveFamily],
  }));
}

const hashes = new Map([
  ['SHA-224', ['sha256', 'sha224', 'sha224']], ['SHA-256', ['sha256', 'sha256', 'sha256']],
  ['SHA-384', ['sha512', 'sha384', 'sha384']], ['SHA-512', ['sha512', 'sha512', 'sha512']],
  ['SHA-512/224', ['sha512','sha512_224','sha512-224']], ['SHA-512/256',['sha512','sha512_256','sha512-256']],
  ...[224,256,384,512].map(width => ['SHA3-'+width,['keccak','sha3_'+width,'sha3-'+width]]),
  ...[128,256].map(width => ['SHAKE'+width,['keccak','shake'+width,'shake'+width,32]]),
  ['BLAKE2b-512',['blake2','blake2b','blake2b512']], ['BLAKE2s-256',['blake2','blake2s','blake2s256']],
]);

function result(provider, checks) {
  return { provider, checks: checks.map(([operation, passed]) => ({ operation, passed: passed === true })) };
}

async function digestCheck({ repo, algorithm }) {
  if (hashes.has(algorithm)) {
    const [module, fn, reference, length] = hashes.get(algorithm);
    const builtIn = nc.createHash(reference, length ? { outputLength: length } : {}).update(msg).digest();
    return result('crypto/'+module+'.mjs', [['hash matches OpenSSL', same((await crypto(repo,module))[fn](msg,length), builtIn)]]);
  }
  if (algorithm === 'SHA-1' || algorithm === 'MD5') {
    const dispatcher = await load(repo,'src/digest/digest.mjs');
    return result('src/digest/digest.mjs', [['recognition-only dispatch refuses hashing',
      rejects(() => dispatcher.digestBytes(algorithm,msg), dispatcher.ForbiddenAlgorithmError)]]);
  }
  if (algorithm === 'BLAKE3') {
    const {blake3} = await crypto(repo,'blake3');
    return result('crypto/blake3.mjs', [['BLAKE3 abc known answer',
      same(blake3(msg),bytes('6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85'))]]);
  }
  if (algorithm.startsWith('cSHAKE')) {
    const strength=algorithm.slice(6), provider=await crypto(repo,'cshake');
    const {input,expected}=acvpVector(repo,`cSHAKE-${strength}-1.0`,
      (group,test)=>group.testType==='AFT'&&!group.hexCustomization&&test.len%8===0&&test.outLen%8===0);
    return result('crypto/cshake.mjs', [['compute selected ACVP known answer',same(
      provider['cshake'+strength](bytes(input.msg).subarray(0,input.len/8),
        input.outLen/8,input.functionName||'',input.customization||''),bytes(expected.md))]]);
  }
  const strength=algorithm.slice(7), provider=await crypto(repo,'keccak-raw');
  const answer=strength==='256'?'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470'
    :'0eab42de4c3ceb9235fc91acffe746b29c29a8c366b7c60e4e67c466f36a4304c00fa9caf9d87976ba469bcbe06713b435f091ef2769fb160cdab33d3670680e';
  return result('crypto/keccak-raw.mjs',[['selected empty-message known answer',same(
    provider['keccak'+strength](Buffer.alloc(0)),bytes(answer))]]);
}

function rejects(fn, type = Error) {
  try { fn(); return false; }
  catch (error) { return error instanceof type; }
}
function nodeHash(name) {
  return name.toLowerCase().replace(/^sha-/, 'sha');
}

function acvpVector(repo,suite,accept) {
  const base=resolve(repo,'vectors/nist-acvp',suite);
  const prompt=JSON.parse(readFileSync(resolve(base,'prompt.json'),'utf8'));
  const answers=JSON.parse(readFileSync(resolve(base,'expectedResults.json'),'utf8'));
  const variants=answers.testGroups.flatMap(group=>group.tests);
  for(const group of prompt.testGroups){
    const input=group.tests.find(test=>accept(group,test));
    if(input) return {group,input,expected:variants.find(test=>test.tcId===input.tcId)};
  }
  throw new Error('No compatible ACVP vector for '+suite);
}

async function macCheck({repo, algorithm}) {
  if (algorithm.startsWith('HMAC-')) {
    const name=algorithm.slice(5);
    const {hmac}=await crypto(repo,'hmac');
    return result('crypto/hmac.mjs', [['compute and compare tag',same(hmac(name,key,msg),
      nc.createHmac(nodeHash(name),key).update(msg).digest())]]);
  }
  if (algorithm.startsWith('KMAC')) {
    const name=algorithm.toLowerCase();
    const strength=algorithm.slice(4), provider=await crypto(repo,'kmac');
    const {group,input,expected}=acvpVector(repo,`KMAC-${strength}-1.0`,
      (g,t)=>t.keyLen%8===0&&t.msgLen%8===0&&t.macLen%8===0);
    const compute=provider[group.xof?'kmacXof'+strength:name];
    const customization=group.hexCustomization?bytes(input.customizationHex||''):(input.customization||'');
    const actual=compute(bytes(input.key),bytes(input.msg),input.macLen/8,customization);
    const verified=group.testType==='MVT'
      ? same(actual,bytes(input.mac))===expected.testPassed
      : same(actual,bytes(expected.mac));
    return result('crypto/kmac.mjs', [[group.testType==='MVT'
      ? 'selected ACVP MAC verification verdict' : 'selected ACVP known-answer tag',verified]]);
  }
  // The keyed BLAKE family suites contain the independent upstream KATs.
  const suite=algorithm==='keyed-BLAKE2'?'blake2':'blake3';
  const {spawnSync}=await import('node:child_process');
  const run=spawnSync(process.execPath,[resolve(repo,'crypto/t_'+suite+'.mjs')],
    {encoding:'utf8',timeout:15000,stdio:['ignore','pipe','ignore']});
  return result('crypto/'+suite+'.mjs', [['keyed upstream known-answer suite',
    run.status===0 && /\d+ pass, 0 fail/.test(run.stdout??'')]]);
}

async function deriveCheck({repo,algorithm,recoveredSubkeyRepo}) {
  if(algorithm.startsWith('HKDF-')){
    const name=algorithm.slice(5), m=await crypto(repo,'hkdf');
    return result('crypto/hkdf.mjs', [['derive key and compare to OpenSSL',same(
      m.hkdf(name,key,32,salt,msg),Buffer.from(nc.hkdfSync(nodeHash(name),key,salt,msg,32)))]]);
  }
  if(algorithm.startsWith('PBKDF2-HMAC-')){
    const name=algorithm.slice(12), m=await crypto(repo,'pbkdf2');
    return result('crypto/pbkdf2.mjs', [['derive key and compare to OpenSSL',
      same(m.pbkdf2(name,key,salt,128,32),nc.pbkdf2Sync(key,salt,128,32,nodeHash(name)))]]);
  }
  if(algorithm==='scrypt'){
    const {scrypt}=await crypto(repo,'scrypt');
    return result('crypto/scrypt.mjs', [['derive key and compare to OpenSSL',
      same(scrypt(key,salt,32,1,1,32),nc.scryptSync(key,salt,32,{N:32,r:1,p:1}))]]);
  }
  const path='src/kdf/subkey-derivation.mjs';
  const {deriveSubkey,SUBKEY_ID}=await load(recoveredSubkeyRepo,path);
  const vectors=JSON.parse(readFileSync(resolve(recoveredSubkeyRepo,'vectors/kdf/kdf.json'),'utf8'));
  const sample=vectors.find(vector=>vector.algorithm===SUBKEY_ID && vector.expected_verdict==='VERIFIED');
  return result(resolve(recoveredSubkeyRepo,path),[['derive historical known answer',
    same(deriveSubkey({masterKey:bytes(sample.master_key_hex),purpose:sample.purpose,
      keyId:sample.key_id,index:sample.index,length:sample.length}),bytes(sample.expected_okm_hex))],
    ['reject an unregistered purpose',rejects(()=>deriveSubkey({masterKey:key,purpose:'unregistered'}),RangeError)]]);
}

async function signatureCheck({repo,algorithm}) {
  let provider, sign, verify;
  if(algorithm==='Ed25519'||algorithm==='Ed448'){
    provider=algorithm.toLowerCase(); const m=await crypto(repo,provider);
    const p=m.keyPairFromSeed(nc.randomBytes(algorithm==='Ed25519'?32:57));
    sign=data=>m.sign(data,p.secretKey); verify=(sig,data)=>m.verify(sig,data,p.publicKey);
  } else if(algorithm.startsWith('ECDSA-')){
    provider='ecdsa'; const m=await crypto(repo,provider);
    const curve=algorithm.split('-').slice(1,3).join('-');
    const scalar=Buffer.alloc({'P-256':32,'P-384':48,'P-521':66}[curve]); scalar[scalar.length-1]=7;
    const p=m.ecdsaKeygen(scalar,curve);
    sign=data=>m.ecdsaSign(scalar,data,curve).raw; verify=(sig,data)=>m.ecdsaVerify(p.publicKey,data,sig,curve);
  } else if(algorithm.startsWith('ML-DSA-')){
    provider='mldsa'; const m=await crypto(repo,provider);
    const p=m.mldsaKeygen(nc.randomBytes(32),algorithm);
    sign=data=>m.mldsaSign(p.privateKey,data,nc.randomBytes(32),algorithm);
    verify=(sig,data)=>m.mldsaVerify(p.publicKey,data,sig,algorithm);
  } else if(algorithm==='RSA-PSS-SHA-256'||algorithm==='RSA PKCS#1 v1.5'){
    const pair=nc.generateKeyPairSync('rsa',{modulusLength:2048});
    if(algorithm==='RSA-PSS-SHA-256'){
      provider='rsa-pss'; const m=await crypto(repo,provider);
      const sk=pair.privateKey.export({format:'der',type:'pkcs8'});
      const pk=pair.publicKey.export({format:'der',type:'spki'});
      sign=data=>m.rsaPssSign(sk,data,nc.randomBytes); verify=(sig,data)=>m.rsaPssVerify(pk,data,sig);
    } else {
      provider='rsa-pkcs1-v15-verify'; const m=await crypto(repo,provider);
      const {n,e}=pair.publicKey.export({format:'jwk'});
      sign=data=>nc.sign('sha256',data,pair.privateKey);
      verify=(sig,data)=>m.verifySha256(Buffer.from(n,'base64url'),Buffer.from(e,'base64url'),data,sig);
    }
  } else {
    provider='slh-dsa'; const m=await crypto(repo,provider);
    const pair=m.keygen(nc.randomBytes(48));
    sign=data=>m.sign(data,pair.secretKey,{deterministic:true});
    verify=(sig,data)=>m.verify(sig,data,pair.publicKey);
  }
  const signed=sign(msg);
  return result('crypto/'+provider+'.mjs',[['signature verifies',verify(signed,msg)],
    ['altered message is rejected',!verify(signed,other)]]);
}

async function kemCheck({repo,algorithm,recoveredEcdhRepo}) {
  if(algorithm.startsWith('ML-KEM-')){
    const m=await crypto(repo,'mlkem'), pair=m.mlkemKeygen(nc.randomBytes(64),algorithm);
    const sealed=m.mlkemEncapsulate(pair.encapsKey,nc.randomBytes(32),algorithm);
    return result('crypto/mlkem.mjs',[['encapsulate/decapsulate shared key',same(sealed.sharedSecret,
      m.mlkemDecapsulate(pair.decapsKey,sealed.ciphertext,algorithm))]]);
  }
  if(algorithm.startsWith('ECDH-')){
    const path='src/kem/ecdh.mjs', m=await load(recoveredEcdhRepo,path);
    const length={'ECDH-P-256':32,'ECDH-P-384':48,'ECDH-P-521':66}[algorithm];
    const a=Buffer.alloc(length),b=Buffer.alloc(length);a[length-1]=7;b[length-1]=11;
    const p=m.ecdhGenerateKeyPair(algorithm,a),q=m.ecdhGenerateKeyPair(algorithm,b);
    return result(resolve(recoveredEcdhRepo,path),[['two-party shared secret',
      same(m.ecdhSharedSecret(algorithm,a,q.publicKey),m.ecdhSharedSecret(algorithm,b,p.publicKey))]]);
  }
  const name=algorithm.toLowerCase(), m=await crypto(repo,name);
  const length=algorithm==='X25519'?32:56, a=nc.randomBytes(length),b=nc.randomBytes(length);
  const gen=m[name+'Keygen'], shared=m[name+'Shared'];
  const p=gen(a),q=gen(b);
  return result('crypto/'+name+'.mjs',[['two-party shared secret',
    same(shared(a,q.publicKey??q),shared(b,p.publicKey??p))]]);
}

async function aeadCheck({repo,algorithm}) {
  let provider, open, seal;
  if(algorithm==='AES-KeyWrap'){
    provider='aes-keywrap';
    const {keyWrap,keyUnwrap}=await crypto(repo,provider), data=Buffer.alloc(16,7);
    const wrapped=keyWrap(key,data);
    return result('crypto/'+provider+'.mjs',[['wrap/unwrap',same(data,keyUnwrap(key,wrapped))]]);
  } else if(algorithm==='AES-256-GCM'||algorithm==='ChaCha20-Poly1305'){
    provider=algorithm==='AES-256-GCM'?'aes256-gcm':'chacha20-poly1305';
    const m=await crypto(repo,provider);
    const prefix=provider==='aes256-gcm'?'aes256gcm':'chacha20poly1305';
    seal=data=>m[prefix+'Seal'](key,nonce,data,salt);
    open=({ciphertext,tag})=>m[prefix+'Open'](key,nonce,ciphertext,tag,salt);
  } else {
    provider=algorithm==='AES-256-GCM-SIV'?'aes-gcm-siv':'chacha20-poly1305-xchacha-20261115';
    const m=await crypto(repo,provider);
    const prefix=algorithm==='AES-256-GCM-SIV'?'aead':'xchacha20Poly1305';
    const iv=algorithm==='AES-256-GCM-SIV'?nonce:Buffer.alloc(24,3);
    seal=data=>m[prefix+'Seal'](key,iv,data,salt);
    open=data=>m[prefix+'Open'](key,iv,data,salt);
  }
  return result('crypto/'+provider+'.mjs',[['encrypt and decrypt',same(open(seal(msg)),msg)]]);
}

function usesExtraProvider(row) {
  const id=row.canonicalName;
  return row.primitiveFamily.startsWith('HYBRID_')||id==='Argon2id'||
    ['AES-128-GCM','AES-192-GCM','RSA-PSS-SHA-384','RSA-PSS-SHA-512'].includes(id)||
    id.startsWith('SLH-DSA-')&&id!=='SLH-DSA-SHA2-128f';
}

function portableProvider(provider, recoveredEcdhRepo, recoveredSubkeyRepo, evidence) {
  if (!isAbsolute(provider)) return provider;
  const candidates = [['recovered-ecdh', recoveredEcdhRepo], ['recovered-subkey', recoveredSubkeyRepo]];
  for (const [kind, root] of candidates) {
    const file = relative(root, provider);
    if (!file || file.startsWith('..') || isAbsolute(file)) continue;
    const id = kind + ':' + file;
    evidence.push({ provider: id, sha256: nc.createHash('sha256').update(readFileSync(provider)).digest('hex') });
    return id;
  }
  throw new Error('Recovered provider is outside the configured source roots');
}

export async function runAlgorithmRoundtrip({
  algorithm,repo=DEFAULT_REPO,recoveredEcdhRepo=process.env.PROOFBUNDLE_RECOVERED_ECDH_REPO || repo,
  recoveredSubkeyRepo=process.env.PROOFBUNDLE_RECOVERED_SUBKEY_REPO || repo,
  vectors=process.env.PROOFBUNDLE_CONFORMANCE_VECTORS || resolve(repo,'vectors/wycheproof/testvectors_v1'),
}={}) {
  const row=readRegistry(repo).find(entry=>entry.canonicalName===algorithm);
  if(!row) throw new RangeError('Unknown algorithm ID: '+String(algorithm));
  const now=performance.now();
  const opts={algorithm,repo,recoveredEcdhRepo,recoveredSubkeyRepo,vectors};
  const method={DIGEST:digestCheck,MAC:macCheck,KDF:deriveCheck,SIGNATURE:signatureCheck,KEM:kemCheck,AEAD:aeadCheck};
  let exercised;
  try {
    if(usesExtraProvider(row)){
      const extra=await runExtraProvider({algorithm,repo,recoveredRepo:recoveredEcdhRepo,vectors});
      if(!extra) throw new Error('No result for requested provider');
      exercised={provider:extra.providers,checks:[{operation:extra.operation,passed:extra.passed}]};
    } else {
      exercised=await method[row.primitiveFamily](opts);
    }
  } catch(error) {
    return {schema:'proofbundle-individual-roundtrip/v1',algorithm,family:row.primitiveFamily,
      registryStatus:row.implementationStatus,status:['ENOENT','ERR_MODULE_NOT_FOUND'].includes(error.code)?'UNAVAILABLE':'ERROR',
      error:error.code??error.name,checks:[],elapsedMs:Math.round(performance.now()-now)};
  }
  const providerEvidence = [];
  const describe = provider => portableProvider(provider, recoveredEcdhRepo, recoveredSubkeyRepo, providerEvidence);
  const provider = Array.isArray(exercised.provider) ? exercised.provider.map(describe) : describe(exercised.provider);
  return {schema:'proofbundle-individual-roundtrip/v1',algorithm,family:row.primitiveFamily,
    registryStatus:row.implementationStatus,status:exercised.checks.every(check=>check.passed)?'PASS':'FAIL',
    ...exercised,provider,providerEvidence,elapsedMs:Math.round(performance.now()-now)};
}
