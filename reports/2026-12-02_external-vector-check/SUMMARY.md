# External conformance run of crypto/*.mjs, 2026-12-02

Implementations: `crypto/` as committed at ProofBundle/proofbundle `81e441e` (main).
Expected values: only files fetched from upstream on 2026-12-02.
- Wycheproof: C2SP/wycheproof `c0cfeee0654850a5f407628a00381e6e685227cd`, `testvectors_v1/`
- NIST ACVP: usnistgov/ACVP-Server `c719d09ba78c58c8a2083f0967c23fafb2e088bc`, `gen-val/json-files/*/internalProjection.json`

Nothing from the repository's own vectors, definitions or earlier results was read. The harness is `run.mjs`; one row per (vector file, implementation file) is in `results.jsonl`, each with the SHA-256 of both files.

## Totals

58 suites. 14,684 cases run: 14,324 pass, 360 fail, 0 errors. 9,177 cases skipped. 53 suites have no failure.

Wycheproof marks 533 of these cases "acceptable" (either outcome is permitted). They are counted as pass: 502 were accepted, 31 rejected.

## Failures

1. `ecdsa.mjs` accepts signatures Wycheproof marks invalid: 41 on P-256, 41 on P-384, 37 on P-521. All are non-canonical DER encodings (missing leading zero, long-form or overflowing lengths, wrong sequence length). The signatures verify mathematically; the encoding is not strict DER.
2. `ecdsa.der-strict-20261115.mjs` rejects every valid P-521 signature in `ecdsa_secp521r1_sha512_test.json` (232 failures, 0 valid signatures accepted). Cause: its `hashForCurve` uses SHA-384 for P-384 and SHA-256 for everything else, so P-521 messages are hashed with SHA-256. The module accepts the curve name `P-521` without error. It passes P-256 (484/484) and P-384 (504/504).
3. `rsa-pkcs1-v15-verify.mjs` rejects 9 valid signatures when the modulus is passed with its DER leading zero byte (257 bytes for a 2048-bit key), because it takes the key length from the byte length of the argument. With the zero stripped it passes 259/259. Both runs are recorded.

## Skipped, and why

- 8,875: message, key or output length not a whole number of bytes (ACVP bit-oriented cases; the functions called here take bytes).
- 211: AES-GCM with 128- or 192-bit keys (`aes256-gcm.mjs` is AES-256 only).
- 39: AES-GCM nonce sizes other than 96 bits (the module takes 96 only).
- 52: ACVP Monte Carlo (MCT) and large-data (LDT) test types, not run.

## Not covered by this run

- Modules with no suite here: `blake2`, `blake3`, `kmac`, `cshake`, `scrypt`, `slh-dsa`, `rsa-pss`, `aes` (block and CTR), `hybrids`, `hash`, `keccak-raw`, `random`, `confidential`, `vault-stream`, `aibom`, `der`.
- Signing is not tested for Ed25519, Ed448, ECDSA or ML-DSA; only verification (and key generation for ML-KEM and ML-DSA).
- The crypto embedded in `index.html` was not tested. This run is of the repository modules.
- Constant-time behaviour was not tested and cannot be shown by test vectors.

## Harness corrections made during the run

The first run reported 960 failures. Two were mistakes in the harness, found and fixed before this result: ACVP HMAC lengths are per test, not per group (600 false failures); and the Wycheproof RSA modulus carries a leading zero (kept as failure 3 above, with the stripped run beside it).

Prepared by Claude for FalseAlias.
