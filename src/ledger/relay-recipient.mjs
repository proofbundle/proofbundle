// Resolve a signed ledger identity before handing its receive key to ML-KEM.
// The caller uses sharedSecret locally and forwards only the public relay data.
import { verifyRelayIdentity } from './public-ledger.mjs';
import { hexToBytes } from '../encoding/hex.mjs';
import { mlkemEncapsulate } from '../../crypto/mlkem.mjs';
import { randomBytes } from '../../crypto/random.mjs';

export function encapsulateForRelayIdentity(proof, trust, selection) {
  const identity = verifyRelayIdentity(proof, trust, selection);
  const randomness = randomBytes(32);
  try {
    const { ciphertext, sharedSecret } = mlkemEncapsulate(hexToBytes(identity.public_key_hex), randomness, identity.algorithm);
    return { identity, ciphertext, sharedSecret };
  } finally {
    randomness.fill(0);
  }
}
