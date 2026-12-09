# Public identity and attestation ledger

The ledger accepts public key claims and public artifact digests explicitly signed for publication. The CLI reads only the supplied record bodies and signing inputs. Record schemas exclude conversation text, private payload fields, private keys, URLs, and arbitrary metadata. A publisher selects which pseudonymous identities, predicates and artifact digests may be public.

## Static formats

- `PB-PUBLIC-LEDGER-1` contains `{version, entries, checkpoint}`. Each entry is `{seq, prev_hash, record}`, with a zero-based sequence and `null` at the first previous hash. Other previous hashes are lowercase SHA-256 of the preceding canonical entry.
- Each record is `{body, signatures:{ed25519,mldsa65}}`. The body has `{version:"PB-PUBLIC-RECORD-2", visibility:"public", ledger_id, issuer, kind}`. An `identity` also carries `ed25519_public_hex` (32 bytes), `mldsa65_public_hex` (1952 bytes), and `mlkem768_receive_public_hex` (1184 bytes, raw FIPS 203). The issuer signs with both signing keys, binding all three public keys. An `attestation` adds `subject`, `predicate`, and `artifact_sha256`. Both registered issuer signing keys must verify it. Both identities precede the attestation. Identifiers consist of up to 80 lowercase ASCII characters matching `[a-z0-9][a-z0-9._-]*`.
- A checkpoint is `{body, signatures:{ed25519,mldsa65}}`. Its body has `{version:"PB-PUBLIC-CHECKPOINT-2",record_profile:"PB-PUBLIC-RECORD-2",ledger_id,size,head_sha256,merkle_root_sha256,previous_checkpoint_sha256,si_second}`. A verifier supplies both operator keys independently. The checkpoint signatures authenticate the operator's acceptance of ledger content. The issuer signatures authenticate the issuer's claim. Checkpoint lineage is checked against a supplied prior signed snapshot and its exact prefix. A first checkpoint uses a null previous-checkpoint field.
- `PB-PUBLIC-INCLUSION-1` is `{version,checkpoint,entry,path,identities}`. The leaf-to-root `path` contains sibling hashes. The verifier derives sides from the signed size and entry sequence. Attestations carry the issuer and subject identity proofs as `{entry,path}` objects in `identities`. A single inclusion proof establishes membership under one signed checkpoint. Verifying the full snapshot and its predecessor establishes prefix continuity.
- `PB-PUBLIC-CHECKPOINT-PROOF-1` is `{version,checkpoint,ots_hex}`. The original detached OpenTimestamps bytes are lowercase hex. Exported checkpoint bytes are canonical UTF-8 JSON, including both signatures. Proof import binds the detached SHA-256 to exactly those bytes.

The repository's canonical JSON encoder uses UTF-16 key ordering and the RFC 8785 JSON number and string rules. Each signature covers the body's version as UTF-8, one NUL byte, and the canonical body. The Merkle tree hashes an entry with byte `00` prepended and a child pair with byte `01` prepended. The empty root is SHA-256 of the empty string. Trees split at the greatest power of two strictly below the size. [RFC 6962, sections 2.1 and 2.1.1](https://www.rfc-editor.org/rfc/rfc6962.html#section-2.1)

The signed `si_second` attachment includes the manifest-pinned witness JSON, source hashes for the Lean kernel, witness and Nat ledger, the decoded count `9192631770`, and the browser adapter's pin under `reference`. The pin names the original witness and its archived artifact receipt. The count is recomputed from the witness's positive-binary code, whose final terminator represents the leading one. The attached formal definition and a Bitcoin checkpoint attestation have distinct meanings. The Bitcoin header gives external evidence of existence by its block time.

## Commands

Create the operator trust file and sign each explicit public record. Seed files are operator-owned private inputs and accept 32 raw bytes or 64 hex digits.

```sh
proofbundle ledger trust --ledger-id example --ed25519-seed operator.ed --mldsa65-seed operator.ml --out trust.json
proofbundle ledger sign-record identity-body.json --ed25519-seed actor.ed --mldsa65-seed actor.ml --out identity.json
proofbundle ledger build signed-records.json --ledger-id example --ed25519-seed operator.ed --mldsa65-seed operator.ml --out ledger.json
proofbundle ledger verify ledger.json --trust trust.json
proofbundle ledger include ledger.json --seq 0 --trust trust.json --out inclusion.json
proofbundle ledger verify-inclusion inclusion.json --trust trust.json
proofbundle ledger relay-key inclusion.json --trust trust.json --recipient actor --checkpoint-sha256 "$checkpoint_hash"
```

The build input is an array of complete signed records. For a successor, include all previously accepted records unchanged, append new records and use `--previous previous-ledger.json` on both build and verify. For a new ledger, supply the trust keys to the verifier independently of the data download.

For an identity with an existing raw FIPS 203 receive key, place its 1184-byte public key in `mlkem768_receive_public_hex`. The existing agent registrar names these fields `pq_pubkey`, `pq_alg:"ml-kem-768"` and `pq_key_format:"raw-fips203"`. Every key is lowercase hexadecimal. Hold the decapsulation key locally. The signatures bind the published receive key. Successful decapsulation demonstrates use with the corresponding private key.

Use `--historical` for archived version 1 snapshots, inclusion paths or OTS packages. These carry Ed25519 issuer signatures. Historical mode verifies the original domains and bytes. New signing and relay resolution require version 2. A version 2 checkpoint commits to the version 2 record profile, including for an empty snapshot.

```sh
proofbundle ledger checkpoint-export ledger.json --trust trust.json --out checkpoint.json
proofbundle ots stamp checkpoint.json
proofbundle ots upgrade checkpoint.json.ots
proofbundle ledger checkpoint-import checkpoint.json checkpoint.json.ots --trust trust.json --out checkpoint-proof.json
proofbundle ledger checkpoint-verify checkpoint-proof.json --trust trust.json --header "$height:$header_hex"
proofbundle ledger checkpoint-proof-export checkpoint-proof.json --trust trust.json --out recovered.ots
```

Run the network-enabled stamp and upgrade commands on explicitly public checkpoint exports. An import accepts a pending calendar receipt. Import and verification themselves are offline. Add trusted Bitcoin height-to-block-hash entries to `trust.json` under `bitcoin_block_hashes` using an independent source such as the operator's Bitcoin node. Headers supplied as `--header HEIGHT:HEX80` are checked locally. A matching header with no independent pin returns `header-matched-unpinned`. `calendar-pending` and `block-claimed` indicate the evidence available before a matching trusted header. A proof reaches `externally-verified` when a supported SHA-256 path matches the Bitcoin header's Merkle root and that header hashes to the independently pinned block at the claimed height. Keep private or unrelated calendar proofs outside the public package.

## Browser module API

```js
import {
  verifySnapshot, verifyCheckpoint, createInclusionProof, verifyInclusionProof, verifyRelayIdentity, encodeCheckpoint
} from './src/ledger/public-ledger.mjs';
import {
  importCheckpointProof, verifyCheckpointProof
} from './src/ledger/checkpoint-ots.mjs';
import { encapsulateForRelayIdentity } from './src/ledger/relay-recipient.mjs';
```

Trust is `{ledger_id, ed25519_public_hex, mldsa65_public_hex, bitcoin_block_hashes?}`. `verifySnapshot(snapshot, trust, {previous})` returns `{checkpoint_sha256, size, si_second_nat, previous_checkpoint_verified}`. The previous flag is true when verified, false when linked without a supplied predecessor, or null for a first checkpoint. `createInclusionProof(snapshot, trust, seq)` and `verifyInclusionProof(proof, trust)` use the types above. `importCheckpointProof(checkpoint, otsBytes, trust)` returns the portable package. `await verifyCheckpointProof(package, trust, {headers})` accepts a `Map<number, Uint8Array>` keyed by block height and returns the checkpoint summary and `{status, bitcoin, pending, other}`. Verification errors throw. The proof status reports valid partial evidence as well as independently verified Bitcoin anchors.

The explicit historical option is `{historical:true}` for snapshot, checkpoint, inclusion and OTS verification. For relay, use `verifyRelayIdentity(identityProof, trust, {recipient, checkpointSha256})` with the expected recipient and an independently selected checkpoint hash. The result binds the issuer, identity entry, key digest and exact ML-KEM-768 public bytes. `encapsulateForRelayIdentity` uses those checked bytes and returns `{identity,ciphertext,sharedSecret}`. Keep the shared secret inside the local encryption boundary. The relay sends the KEM ciphertext to the holder of the corresponding receive key.

## Verification tests

```sh
node --test test/unit/public-ledger.test.mjs test/unit/public-ledger-historical.test.mjs test/unit/ots-cli.test.mjs test/unit/ots-status.test.mjs
node test/browser/public-ledger-modules.mjs
PB_LEAN=/path/to/lean node test/formal/verify-public-ledger-witness.mjs
```

The browser test uses `playwright-core` or `PB_PLAYWRIGHT_MODULE` and Chrome from `PB_CHROME`. The Lean test consumes the manifest-pinned witness digits and checks their count with standard `Nat` and an empty axiom set.
