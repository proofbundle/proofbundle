// Bridge to the verbatim ProofBundle browser client core extracted from proofbundle.html.
// Every relay verdict sealed here is a native ProofBundle 1.0.0 bundle (PB-LINEAGE-1)
// checked by the client's own verify_bundle, so CLI receipts verify offline in the page.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_EXTRACT = path.join(HERE, '..', 'runtime', 'pb_core_extract.js');
const DEFAULT_SLIM_DIR = process.env.PB_SLIM_DIR || 'proofbundle-slim';

let cached = null;

export function loadClientCore(extractPath = process.env.PROOFBUNDLE_CORE_EXTRACT || DEFAULT_EXTRACT) {
  if (cached && cached.extractPath === extractPath) return cached;
  if (!fs.existsSync(extractPath)) {
    throw new Error('Client core extract missing: ' + extractPath + ' (run scripts/extract-client-core.mjs)');
  }
  const src = fs.readFileSync(extractPath, 'utf-8');
  const ctx = {
    btoa, atob, TextEncoder, TextDecoder, crypto: webcrypto, performance, console,
    setTimeout, clearTimeout, BigInt, Uint8Array, DataView, ArrayBuffer,
  };
  ctx.globalThis = ctx; ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(src + `\n;globalThis.__pb = { verify_bundle, seal_core, sig_keygen, sig_sign, sig_verify,
    canonical_json, parse_native_json, digest_bytes, b64u_encode, b64u_decode, pb_spec_ver, pb_digests, pb_sigs };`, ctx, { filename: 'pb_core_extract.js' });
  const pb = ctx.__pb;
  const inRealm = (x) => vm.runInContext('JSON.parse(' + JSON.stringify(JSON.stringify(x)) + ')', ctx);
  cached = { extractPath, pb, inRealm, ctx };
  return cached;
}

const keyCache = new Map();
export async function clientKeygen(alg = 'ML-DSA-65', cacheKey = null) {
  if (cacheKey && keyCache.has(cacheKey)) return keyCache.get(cacheKey);
  const { pb, inRealm } = loadClientCore();
  const k = inRealm(await pb.sig_keygen(alg));
  if (cacheKey) keyCache.set(cacheKey, k);
  return k;
}

export async function sealClientReceipt({
  producerId, kind, payload, refs = [], key, witnessKey = null,
  digestAlg = 'SHA3-384', sigAlg = 'ML-DSA-87', witnessAlg = 'ML-DSA-65',
  createdAt = new Date().toISOString(),
}) {
  const { pb, inRealm } = loadClientCore();
  if (!witnessKey) witnessKey = await clientKeygen(witnessAlg, `default-${witnessAlg}`);
  const meta = {
    producer_id: producerId, created_at: createdAt, relay_kind: kind,
    witness_binding: { sig_alg: witnessAlg, pub_b64u: witnessKey.pub },
  };
  if (refs.length) meta.refs = refs;
  const bundle = inRealm({ hdr: { profile: 'PB-LINEAGE-1' }, meta, payload });
  const vmKey = inRealm(key);
  const vmWitness = inRealm(witnessKey);
  await pb.seal_core(bundle, digestAlg, sigAlg, vmKey);
  bundle.seal.witness = {
    sig_alg: witnessAlg,
    pub_b64u: witnessKey.pub,
    signature_b64u: pb.b64u_encode(await pb.sig_sign(witnessAlg, pb.b64u_decode(bundle.seal.digest_b64u), vmWitness.priv)),
  };
  const check = await pb.verify_bundle(bundle, inRealm({
    bundles: Object.fromEntries(refs.map((r) => [r.parent_id, r.bundle])),
    expected_signer: key.pub,
    required_signatures: 2,
  }));
  if (check.code !== 'VERIFIED') {
    throw new Error(`Client verify_bundle rejected dual-PQC relay receipt: ${check.code} ${(check.causes?.[0]?.message) || ''}`);
  }
  return {
    bundle: JSON.parse(JSON.stringify(bundle)),
    verdict_code: check.code,
    signer_basis: check.signer?.basis ?? null,
  };
}

export async function verifyClientReceipt(bundle, { expectedSigner, witnessSigner, parentBundles = {}, requiredSignatures = 2 } = {}) {
  const { pb, inRealm } = loadClientCore();
  const trust = expectedSigner
    ? [expectedSigner, ...(witnessSigner && witnessSigner !== expectedSigner ? [witnessSigner] : [])]
    : undefined;
  const result = await pb.verify_bundle(inRealm(bundle), inRealm({
    ...(expectedSigner ? { expected_signer: expectedSigner } : {}),
    ...(trust ? { trust_set: trust } : {}),
    required_signatures: requiredSignatures,
    bundles: parentBundles,
  }));
  return JSON.parse(JSON.stringify(result));
}

export { DEFAULT_SLIM_DIR };
