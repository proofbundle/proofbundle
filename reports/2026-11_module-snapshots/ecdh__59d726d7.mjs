// ECDH over the NIST P-256, P-384 and P-521 curves.
//
// The field arithmetic, point decoding/validation and scalar multiplication
// are the reviewed ones already used by crypto/ecdsa.mjs. This module adds
// only the Diffie-Hellman operation and its public-key encoding rules:
//
//   private key  fixed-width big-endian scalar d, 1 <= d <= n-1
//   public key   SEC1 uncompressed point, 0x04 || X || Y
//   shared       X coordinate of d*Q, fixed-width big-endian
//
// A malformed or off-curve public key throws; an infinity result throws.
// Cofactor is 1 on all three curves, so on-curve validation plus the
// [1, n-1] scalar range is full subgroup validation.
import { _internals } from './ecdsa.mjs';

const { getCurve, decodePoint, scalarMul, toAffine, isInfinity, bigToBytes, bytesToBig } = _internals;

export const ECDH_CURVES = Object.freeze(['P-256', 'P-384', 'P-521']);

export function ecdhKeygen(privateKeyBytes, curveName) {
  const curve = getCurve(curveName);
  if (!(privateKeyBytes instanceof Uint8Array) || privateKeyBytes.length !== curve.byteLen) {
    throw new Error(`ECDH private key must be ${curve.byteLen} bytes for ${curveName}`);
  }
  const d = bytesToBig(privateKeyBytes);
  if (d < 1n || d > curve.n) throw new Error('ECDH private scalar out of range [1, n-1]');
  const Q = scalarMul(d, curve.G, curve);
  const publicKey = _internals.encodePoint(Q, curve, false);
  return { privateKey: Uint8Array.from(privateKeyBytes), publicKey };
}

export function ecdhShared(privateKeyBytes, publicKeyBytes, curveName) {
  const curve = getCurve(curveName);
  if (!(privateKeyBytes instanceof Uint8Array) || privateKeyBytes.length !== curve.byteLen) {
    throw new Error(`ECDH private key must be ${curve.byteLen} bytes for ${curveName}`);
  }
  const d = bytesToBig(privateKeyBytes);
  if (d < 1n || d > curve.n) throw new Error('ECDH private scalar out of range [1, n-1]');
  if (!(publicKeyBytes instanceof Uint8Array)) throw new TypeError('ECDH public key must be Uint8Array');
  const Q = decodePoint(publicKeyBytes, curve); // validates encoding + on-curve
  if (isInfinity(Q)) throw new Error('ECDH public key is the point at infinity');
  const S = scalarMul(d, Q, curve);
  if (isInfinity(S)) throw new Error('ECDH shared point is the point at infinity');
  const [x] = toAffine(S, curve.F);
  return bigToBytes(x, curve.byteLen);
}
