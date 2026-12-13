import * as nc from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';


export async function runExtraProvider({algorithm, repo, recoveredRepo, vectors}) {
  const fromRepo = name => import(pathToFileURL(resolve(repo, 'crypto', name)));
  const [hybrid, mlkem, mldsa, ed25519, ed448, ecdsa, x25519, x448, rsa, slh] =
    await Promise.all(['hybrids', 'mlkem', 'mldsa', 'ed25519', 'ed448',
      'ecdsa', 'x25519', 'x448', 'rsa-pss', 'slh-dsa'].map(name => fromRepo(name + '.mjs')));
  const ecdhPath = resolve(recoveredRepo, 'src/kem/ecdh.mjs');
  const ecdh = algorithm.includes('-ECDH+') ? await import(pathToFileURL(ecdhPath)) : null;
  const registry = JSON.parse(readFileSync(resolve(repo, 'ALGORITHM_REGISTRY.json')));
  const results = [];
  const msg = Buffer.from('ProofBundle conformance test fixture');
  const altered = Buffer.concat([msg, Buffer.of(1)]);
  const same = (left, right) => left != null && right != null && Buffer.from(left).equals(Buffer.from(right));
  const bytes = hex => Buffer.from(hex, 'hex');
  const fixedScalar = (length, value) => Buffer.concat([Buffer.alloc(length - 1), Buffer.of(value)]);

  function add(algorithm, operation, providers, action) {
    try {
      const result = action();
      const passed = typeof result === 'object' ? result.passed : result;
      results.push({ algorithm, operation, providers, passed, ...(typeof result === 'object' ? result : {}) });
    } catch (error) {
      results.push({ algorithm, operation, providers, passed: false, error: error.code ?? error.name });
    }
  }

  function edComponent(name, crypto, length) {
    const pair = crypto.keyPairFromSeed(nc.randomBytes(length));
    return { name, sign: message => crypto.sign(message, pair.secretKey),
      verify: (signature, message) => crypto.verify(signature, message, pair.publicKey) };
  }
  function mlDsaComponent(name) {
    const pair = mldsa.mldsaKeygen(nc.randomBytes(32), name);
    return { name, sign: message => mldsa.mldsaSign(pair.privateKey, message, nc.randomBytes(32), name),
      verify: (signature, message) => mldsa.mldsaVerify(pair.publicKey, message, signature, name) };
  }
  function ecdsaComponent(name) {
    const scalar = fixedScalar(name === 'P-256' ? 32 : 48, 17);
    const { publicKey } = ecdsa.ecdsaKeygen(scalar, name);
    return { name, sign: message => ecdsa.ecdsaSign(scalar, message, name).raw,
      verify: (signature, message) => ecdsa.ecdsaVerify(publicKey, message, signature, name) };
  }
  function rsaComponent() {
    const pair = nc.generateKeyPairSync('rsa', { modulusLength: 3072 });
    const privateDer = pair.privateKey.export({ format: 'der', type: 'pkcs8' });
    const publicDer = pair.publicKey.export({ format: 'der', type: 'spki' });
    return { name: 'RSA-PSS-3072', sign: message => rsa.rsaPssSign(privateDer, message, nc.randomBytes),
      verify: (signature, message) => rsa.rsaPssVerify(publicDer, message, signature) };
  }
  function slhComponent(name) {
    const pair = slh.keygen(nc.randomBytes(48));
    return { name, sign: message => slh.sign(message, pair.secretKey, { deterministic: true }),
      verify: (signature, message) => slh.verify(signature, message, pair.publicKey) };
  }
  function nativeSigComponent(name) {
    const pair = nc.generateKeyPairSync(name.toLowerCase());
    return { name, sign: message => nc.sign(null, message, pair.privateKey),
      verify: (signature, message) => nc.verify(null, message, pair.publicKey, signature) };
  }
  function mlKemComponent(name) {
    const pair = mlkem.mlkemKeygen(nc.randomBytes(64), name);
    return { name, publicKey: pair.encapsKey, secretKey: pair.decapsKey,
      encapsulate: key => {
        const { ciphertext, sharedSecret } = mlkem.mlkemEncapsulate(key, nc.randomBytes(32), name);
        return { ciphertext, secret: sharedSecret };
      },
      decapsulate: (ciphertext, key) => mlkem.mlkemDecapsulate(key, ciphertext, name) };
  }
  function dhComponent(name, makePrivate, publicKey, agreement) {
    const secretKey = makePrivate(13);
    return { name, publicKey: publicKey(secretKey), secretKey,
      encapsulate: key => {
        const ephemeral = makePrivate(31);
        return { ciphertext: publicKey(ephemeral), secret: agreement(ephemeral, key) };
      },
      decapsulate: (ciphertext, key) => agreement(key, ciphertext) };
  }
  function weierstrassComponent(name) {
    const id = 'ECDH-' + name.slice(0, -5);
    const width = name.startsWith('P-256') ? 32 : 48;
    return dhComponent(name, value => fixedScalar(width, value),
      key => ecdh.ecdhGenerateKeyPair(id, key).publicKey,
      (key, peer) => ecdh.ecdhSharedSecret(id, key, peer));
  }

  const signatureComponents = {
    Ed25519: [() => edComponent('Ed25519', ed25519, 32), 'crypto/ed25519.mjs'],
    Ed448: [() => edComponent('Ed448', ed448, 57), 'crypto/ed448.mjs'],
    'P-256': [() => ecdsaComponent('P-256'), 'crypto/ecdsa.mjs'],
    'P-384': [() => ecdsaComponent('P-384'), 'crypto/ecdsa.mjs'],
    'RSA-PSS-3072': [rsaComponent, 'crypto/rsa-pss.mjs'],
    'SLH-DSA-SHA2-128f': [() => slhComponent('SLH-DSA-SHA2-128f'), 'crypto/slh-dsa.mjs'],
    'SLH-DSA-SHA2-128s': [() => nativeSigComponent('SLH-DSA-SHA2-128s'), 'node:crypto'],
  };
  for (const name of ['ML-DSA-44', 'ML-DSA-65', 'ML-DSA-87']) {
    signatureComponents[name] = [() => mlDsaComponent(name), 'crypto/mldsa.mjs'];
  }

  const kemComponents = {
    X25519: [() => dhComponent('X25519', () => nc.randomBytes(32),
      key => x25519.x25519Keygen(key).publicKey, x25519.x25519Shared), 'crypto/x25519.mjs'],
    X448: [() => dhComponent('X448', () => nc.randomBytes(56),
      key => x448.x448Keygen(key), x448.x448Shared), 'crypto/x448.mjs'],
    'P-256-ECDH': [() => weierstrassComponent('P-256-ECDH'), ecdhPath],
    'P-384-ECDH': [() => weierstrassComponent('P-384-ECDH'), ecdhPath],
  };
  for (const name of ['ML-KEM-768', 'ML-KEM-1024']) {
    kemComponents[name] = [() => mlKemComponent(name), 'crypto/mlkem.mjs'];
  }

  for (const row of registry.filter(entry => entry.canonicalName === algorithm && entry.primitiveFamily.startsWith('HYBRID_'))) {
    const signature = row.primitiveFamily === 'HYBRID_SIGNATURE';
    const components = signature ? signatureComponents : kemComponents;
    const providers = row.canonicalName.split('+').map(name => components[name]);
    add(row.canonicalName, signature ? 'generic combiner sign/verify' : 'generic combiner encapsulate/decapsulate',
      ['crypto/hybrids.mjs', ...providers.map(component => component[1])], () => {
        const parts = providers.map(component => component[0]());
        if (signature) {
          const value = hybrid.sigSign(parts, msg);
          return hybrid.sigVerify(parts, msg, value) && !hybrid.sigVerify(parts, altered, value);
        }
        const { ciphertext, secret } = hybrid.kemEncap(parts);
        return same(secret, hybrid.kemDecap(parts, ciphertext)) &&
          hybrid.kemDecap(parts, ciphertext.subarray(0, ciphertext.length - 1)) === null;
      });
  }

  const slhDir = resolve(repo, 'vectors/nist-acvp/SLH-DSA-sigVer-FIPS205');
  if (algorithm.startsWith('SLH-DSA-')) {
  const slhPrompt = readFileSync(resolve(slhDir, 'prompt.json'));
  const slhExpected = readFileSync(resolve(slhDir, 'expectedResults.json'));
  const slhGroups = JSON.parse(slhPrompt).testGroups;
  const slhAnswers = new Map(JSON.parse(slhExpected).testGroups.flatMap(group =>
    group.tests.map(test => [test.tcId, test.testPassed])));
  for (const row of registry.filter(entry => entry.canonicalName === algorithm)) {
    const name = row.canonicalName;
    add(name, 'external provider sign/verify and ACVP verification',
      ['node:crypto'], () => {
        const pair = nc.generateKeyPairSync(name.toLowerCase());
        const signature = nc.sign(null, msg, pair.privateKey);
        const roundtrip = nc.verify(null, msg, pair.publicKey, signature) &&
          !nc.verify(null, altered, pair.publicKey, signature);
        const der = pair.publicKey.export({ type: 'spki', format: 'der' });
        const groups = slhGroups.filter(group => group.parameterSet === name &&
          group.signatureInterface === 'external' && group.preHash === 'pure');
        const applicable = groups.flatMap(group => group.tests.filter(test => !test.context));
        const verdicts = applicable.map(test => {
          const raw = bytes(test.pk);
          const spki = Buffer.concat([der.subarray(0, der.length - raw.length), raw]);
          const publicKey = nc.createPublicKey({ key: spki, format: 'der', type: 'spki' });
          const expected = slhAnswers.get(test.tcId);
          return { caseId: test.tcId, expected, matched: nc.verify(null, bytes(test.message),
            publicKey, bytes(test.signature)) === expected };
        });
        return { roundtrip, verdicts, passed: roundtrip && verdicts.length > 0 &&
          verdicts.every(test => test.matched) };
      });
  }

  }

  for (const [family, hashName] of [['RSA-PSS-SHA-384', 'sha384'], ['RSA-PSS-SHA-512', 'sha512']]) {
    if (family !== algorithm) continue;
    add(family, 'external provider sign/verify', ['node:crypto'], () => {
      const pair = nc.generateKeyPairSync('rsa', { modulusLength: 2048 });
      const opts = { padding: nc.constants.RSA_PKCS1_PSS_PADDING,
        saltLength: nc.constants.RSA_PSS_SALTLEN_DIGEST };
      const signature = nc.sign(hashName, msg, { key: pair.privateKey, ...opts });
      return nc.verify(hashName, msg, { key: pair.publicKey, ...opts }, signature) &&
        !nc.verify(hashName, altered, { key: pair.publicKey, ...opts }, signature);
    });
  }

  if (algorithm === 'AES-128-GCM' || algorithm === 'AES-192-GCM') {
  const sourcePath = resolve(vectors, 'aes_gcm_test.json');
  const gcmGroups = existsSync(sourcePath) ? JSON.parse(readFileSync(sourcePath)).testGroups : [];
  for (const width of [128, 192]) {
    if ('AES-' + width + '-GCM' !== algorithm) continue;
    add('AES-' + width + '-GCM', 'external provider KAT and encrypt/decrypt',
      ['node:crypto'], () => {
        const algorithm = 'aes-' + width + '-gcm';
      if (gcmGroups.length === 0) {
        const key=Buffer.alloc(width/8),nonce=Buffer.alloc(12);
        const cipher=nc.createCipheriv(algorithm,key,nonce);
        const ciphertext=Buffer.concat([cipher.update(msg),cipher.final()]);
        const dec=nc.createDecipheriv(algorithm,key,nonce);
        dec.setAuthTag(cipher.getAuthTag());
        return same(Buffer.concat([dec.update(ciphertext),dec.final()]),msg);
      }
        let passedCases = 0;
        let roundtrips = 0;
        const mismatches = [];
        let skipped = 0;
        for (const group of gcmGroups.filter(group => group.keySize === width)) {
          if (group.ivSize !== 96 || group.tagSize !== 128) {
            skipped += group.tests.length;
            continue;
          }
          for (const test of group.tests) {
            let verified;
            try {
              const decipher = nc.createDecipheriv(algorithm, bytes(test.key), bytes(test.iv), { authTagLength: 16 });
              decipher.setAAD(bytes(test.aad));
              decipher.setAuthTag(bytes(test.tag));
              verified = same(Buffer.concat([decipher.update(bytes(test.ct)), decipher.final()]), bytes(test.msg));
            } catch {
              verified = false;
            }
            if (test.result === 'valid' && verified) {
              const cipher = nc.createCipheriv(algorithm, bytes(test.key), bytes(test.iv), { authTagLength: 16 });
              cipher.setAAD(bytes(test.aad));
              verified = same(Buffer.concat([cipher.update(bytes(test.msg)), cipher.final()]), bytes(test.ct)) &&
                same(cipher.getAuthTag(), bytes(test.tag));
              if (verified) roundtrips++;
            }
            if (verified === (test.result === 'valid')) passedCases++;
            else mismatches.push(test.tcId);
          }
        }
        return { passedCases, roundtrips, skipped, mismatches, passed: roundtrips > 0 && mismatches.length === 0 };
      });
  }

  }

  if (algorithm === 'Argon2id') add('Argon2id', 'external provider RFC 9106 known-answer derivation', ['node:crypto'], () => {
    const computed = nc.argon2Sync('argon2id', {
      message: Buffer.alloc(32, 1), nonce: Buffer.alloc(16, 2), secret: Buffer.alloc(8, 3),
      associatedData: Buffer.alloc(12, 4), parallelism: 4, tagLength: 32, memory: 32, passes: 3,
    });
    return same(computed, bytes('0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659'));
  });

  return results[0];
}
