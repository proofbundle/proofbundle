# Algorithm registry of ProofBundle, assembled 2026-12-01 from existing records

## Scope and construction

This registry assembles, without running any implementation anew, the algorithm declarations and the conformance results that already exist on pb7700k. It is produced by `2026-12-01_build-registry.py` in this folder; every input it read is listed with its SHA-256 under `inputs` in `2026-12-01_algorithm-registry.json`. No existing file was modified. The registry was generated at 2026-12-01T11:56:54Z.

Six catalog sources declare algorithms: the `00_REGISTRY` folder of `Crypto_Accumulation_Algorithms` (353 entries across parts 01 to 07 and the repaired part 08, the original part 08 file failing to parse at an unterminated string), the 566-entry `ALGORITHM_REGISTRY.json` in the 2026-11-23 work folder (566), the 95-entry `ALGORITHM_REGISTRY.json` of the repository at `~/src/proofbundle` (95, every one of which also appears in the 566-entry file), the leaf names of `ALGORITHM_ENUMERATION.json` (691), the lane bus `ALGORITHMS.json` (11) and the pbv3 L1 hashes registry (5). A third copy of `ALGORITHM_REGISTRY.json` in `2026-11-22_registry-resolve_cline/orig2` contains an unresolved merge-conflict marker at byte 47,499 and was not used. Names were merged when they agree after case folding and removal of punctuation, together with a short alias table recorded in the build script (for example `BLAKE2b` to `BLAKE2b-512`). The union holds 1,248 entries, of which 1,241 come from catalogs and 7 were created because evidence names an algorithm no catalog lists (AES-GCM-SIV, AES-KWP, Dilithium2, ML-DSA, RSA-8192-PKCS1-v1_5-SHA-256, RSA-8192-PKCS1-v1_5-SHA-384, RSA-8192-PKCS1-v1_5-SHA-512; ML-DSA and ML-KEM without a parameter set stand for NIST ACVP runs whose counts the source does not split by parameter set). Family-level and parameter-level names coexist (AES beside AES-256-GCM); a family-level entry without its own evidence keeps the status declared-not-exercised and names, under `parameter_level_entries_with_evidence`, the parameter-level entries that carry evidence. 31 entries carry such a link.

Ten result sources supply the evidence: the conformance-all run of 2026-11-21 (digest harness, test-kind rows, signature harness), the 2026-12-01 run of estate implementations against external references, the two 2026-11-15 Wycheproof runs of the client (build 2047b90c and the strict-DER candidate c1d85fd6), the 2026-11-15 Wycheproof run of the repository crypto modules, and the pbv3 L1 hashes known-answer, differential and cross-implementation runs of 2026-11-22. The generated scaffolds under `~/pb/scratch/algo-repos` are counted as no implementation; the only `algo-repos` paths present in any result file are 20 Lean IR `.c` rows in the conformance-all digest file, all UNSUPPORTED_LANGUAGE with zero cases, and they are excluded.

## Totals

The registry records evidence for 66 algorithms. Of all 1,248 entries, 65 are verified-against-external, 0 are partial, 1 is failing and 1,182 are declared-not-exercised. Evidence attaches to 185 implementation file paths that exist at build time, holding 77 distinct contents by SHA-256; the difference is copies of the same bytes at several paths. One further implementation is named only by a relative file name that no searched location resolves (`2026-11-15_proofbundle-1.0.0-2047b90c_strict-der.html`, recorded SHA-256 c1d85fd6...); its results are counted under that name.

The results number N = 430,211, of which 418,147 pass, 7,290 fail and 4,774 are errors. N is computed from the files by the formula stated in the matrix header: N = sum over algorithms a, determinations d of a, outcomes o in {pass, fail, error} of n(a,d,o); each n counts results of one implementation file executing one vector case. Skipped cases and file-level load errors are reported beside N, not inside it. The 442 skipped Wycheproof cases (outside a module's supported parameters) and the 8 file-level load errors of the 2026-12-01 run (5 distinct files that failed to import, so that no vector reached them) stand beside N, not inside it. The matrix has 231 determinations with cases, hence 693 algorithm-determination-outcome cells. Counted once per algorithm and vector set, the distinct vectors number 40,942; the larger N arises because each vector is executed by every implementation run against it.

The two sources named in the task reconcile exactly. The conformance-all subtotal is 376,711 results (365,214 pass, 6,723 fail, 4,774 error), matching `2026-11-30_conformance-results_by-scheme.tsv`. The 2026-12-01 external-reference subtotal is 16,886 results (16,521 pass, 365 fail, 0 case errors); the 8 errors cited for that run are file-level load errors: its 120 result lines cover 70 distinct files, and 8 of those lines, over 5 distinct files, record a module that failed to load.

| result source | results | pass | fail | error | skipped |
|---|---|---|---|---|---|
| conformance-all 2026-11-21, digest harness (harness_digest.mjs) | 312,106 | 312,106 | 0 | 0 | 0 |
| conformance-all 2026-11-21, test-kind rows (results_test.tsv; driver script not present in the run folder) | 24,641 | 24,641 | 0 | 0 | 0 |
| conformance-all 2026-11-21, signature harness (harness_sig.mjs) | 39,964 | 28,467 | 6,723 | 4,774 | 0 |
| impl-run 2026-12-01 (runner.mjs / runner2.mjs) | 16,886 | 16,521 | 365 | 0 | 0 |
| Wycheproof run 2026-11-15, client 2047b90c (home build) | 13,983 | 13,864 | 119 | 0 | 212 |
| Wycheproof run 2026-11-15, client c1d85fd6 (strict-DER candidate) | 13,983 | 13,983 | 0 | 0 | 212 |
| repo-modules Wycheproof run 2026-11-15 | 7,021 | 6,939 | 82 | 0 | 18 |
| pbv3 L1 hashes KAT 2026-11-22 | 599 | 598 | 1 | 0 | 0 |
| pbv3 L1 hashes differential 2026-11-22 | 90 | 90 | 0 | 0 | 0 |
| pbv3 L1 cross-implementation 2026-11-22 | 938 | 938 | 0 | 0 | 0 |

## What is verified and against what

Three classes of reference stand behind the results, and the registry keeps them apart. Standard external vector files and an independent production library (Wycheproof, NIST ACVP, NIST CAVP, the BLAKE3 official vectors, OpenSSL 3.5.7 output) account for 53,410 results: 52,843 pass, 567 fail, 0 error. Expected values computed by an independent reference implementation (Python hashlib, OpenSSL-backed, and the blake3 package) over inputs generated by the project account for 336,837 results, all passing; for the conformance-all test-kind rows the oracle is inferred from matching case counts because their driver script is absent from the run folder. The project-authored PB-CONFORMANCE-1.0.0 corpus verdicts account for 39,964 results (28,467 pass, 6,723 fail, 4,774 error); these are self-authored expectations and confer no external verification, so no status in this registry rests on them alone.

The status verified-against-external means that at least one implementation file passes every case of every external reference run against it. It does not mean that every implementation of the algorithm passes; the per-algorithm table gives, for each algorithm, how many implementation files are fully conformant, partial or failing. Sixty-five algorithms meet the rule, spanning the SHA-2 and SHA-3 families, SHAKE, BLAKE2 and BLAKE3, HMAC over six hashes, HKDF-SHA-256, PBKDF2 over three hashes, scrypt, AES-256-GCM, AES-GCM-SIV, AES key wrap with and without padding, ChaCha20-Poly1305 and XChaCha20-Poly1305, X25519 and X448, Ed25519 and Ed448, ECDSA over P-256, P-384 and P-521, RSA-PSS and RSA PKCS#1 v1.5 verification at several moduli, ML-KEM-512, -768 and -1024 and ML-DSA-44, -65 and -87.

Three findings in the records stand as measured, two of them disagreements between reference classes. Ed25519 passes Wycheproof in full for 3 implementation files, while the conformance-all signature harness reports every one of its 18 Ed25519 implementations as PARTIAL against the project corpus (1,848 failures); no file content that passes every external case was also run by the corpus harness, so the two records do not test the same bytes and the discrepancy is not resolved by them. It remains unresolved here. ECDSA P-521 shows the same pattern: 13 of 14 implementations PARTIAL against the corpus (4,875 failures), against full Wycheproof agreement for the strict-DER client candidate, whose bytes are not at a resolvable path; here too no content with full external agreement was run by the corpus harness. Dilithium2 is the single failing entry: its 4,774 results are all UNSUPPORTED_CALL errors, which `run_sig.py` defines as a call that throws (wrong key format or unknown parameter set) and never counts as a failure; no wrong answer was recorded, and no Dilithium2 module has been run against an external reference. The same harness ran eleven implementations each under ML-DSA-65 and ML-DSA-87, and all 8,910 of those corpus cases pass. The P-521 overlap measure (contents passing every external case, contents with corpus failures, contents in both) is 0, 4, 0; for Ed25519 it is 2, 7, 0.

Constant-time behaviour is not established for any algorithm. One measured timing run exists (`2026-11-22_proofbundle-v3_cline/CONSTANT-TIME.json`), for the Python implementations in `pbv3_L1_hashes/src/hashes.py`: medians over four 64-byte inputs of maximally different bit patterns, 1,500 runs each, with relative median spreads of 1.2 percent for BLAKE3, 5.5 percent for SHA-256, 0.3 percent for SHA3-384. That record itself states that it does not show constant-time execution. Those three entries carry the measurement with that qualification; every other entry carries "not measured". The file `src/bytes/constant-time.mjs` in the repository is a helper, not a measurement.

The declared-not-exercised entries, 1,182 of them, are names in catalogs with no recorded run. They include every SLH-DSA parameter set, the hybrid signature and KEM combinations (declared BLOCKED in the 566-entry registry), the AES modes other than GCM, GCM-SIV and key wrap, Argon2, and the protocol, zero-knowledge, threshold and homomorphic families of `00_REGISTRY`. Their presence in the registry records the declared scope; it asserts nothing about implementation. The 1,941 files that the conformance-all run examined without determining an algorithm (non-JavaScript sources, modules exporting no corpus primitive, imports that failed) are counted under `conformance_all_rows_without_algorithm` and enter no algorithm entry.

Implementation file hashes are computed at build time. They equal the bytes that were run only where a run recorded a hash and the registry field `recorded_sha256_matches_build` is true; the repository crypto files carry the hashes of `crypto/MANIFEST.json` of 2026-11-21, the client runs and the repository-module run carry their own recorded hashes, and the 2026-12-01 run, the conformance-all estate sets and the L1 cross-implementation run recorded none. Of the 186 implementation paths with runs (the resolved paths plus the one unresolved name), 10 carry a recorded hash equal to the build-time hash, 8 carry a recorded hash that differs (the bytes changed after the run, or the path now holds another version), and 168 carry no recorded hash.

## Per-algorithm evidence

Columns give the implementation files run, their distinct contents, the files fully conformant, partial and failing, then pass / fail / error against external references and against the project corpus oracle.

| algorithm | family | standard | files | distinct sha256 | conformant | partial | failing | external p / f / e | corpus oracle p / f / e | status |
|---|---|---|---|---|---|---|---|---|---|---|
| AES-256-GCM | AEAD | FIPS 197; SP 800-38D | 2 | 1 | 2 | 0 | 0 | 210 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| AES-GCM-SIV | AEAD | RFC 8452 | 1 | 1 | 1 | 0 | 0 | 202 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| AES-KWP | AEAD | RFC 5649; SP 800-38F | 1 | 1 | 1 | 0 | 0 | 254 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| AES-KeyWrap | AEAD | RFC 3394; SP 800-38F | 1 | 1 | 1 | 0 | 0 | 165 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| ChaCha20-Poly1305 | AEAD | RFC 8439 | 3 | 2 | 3 | 0 | 0 | 966 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| XChaCha20-Poly1305 | AEAD | draft-irtf-cfrg-xchacha | 1 | 1 | 1 | 0 | 0 | 306 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| BLAKE2b-512 | DIGEST | RFC 7693 | 18 | 5 | 18 | 0 | 0 | 20,512 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| BLAKE2s-256 | DIGEST | RFC 7693 | 18 | 5 | 18 | 0 | 0 | 20,512 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| BLAKE3 | DIGEST | BLAKE3 specification (O'Connor, Aumasson, Neves, Wilcox-O'Hearn, 2020); no FIPS or RFC | 20 | 7 | 18 | 2 | 0 | 21,320 / 70 / 0 | 0 / 0 / 0 | verified-against-external |
| SHA-224 | DIGEST | FIPS 180-4 | 11 | 7 | 11 | 0 | 0 | 6,592 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHA-256 | DIGEST | FIPS 180-4 | 28 | 13 | 28 | 0 | 0 | 27,726 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHA-384 | DIGEST | FIPS 180-4 | 26 | 11 | 26 | 0 | 0 | 22,794 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHA-512 | DIGEST | FIPS 180-4 | 36 | 13 | 36 | 0 | 0 | 33,508 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHA-512/224 | DIGEST | FIPS 180-4 | 11 | 7 | 11 | 0 | 0 | 6,592 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHA-512/256 | DIGEST | FIPS 180-4 | 14 | 9 | 14 | 0 | 0 | 7,927 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHA3-224 | DIGEST | FIPS 202 | 13 | 6 | 13 | 0 | 0 | 12,388 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHA3-256 | DIGEST | FIPS 202 | 33 | 11 | 33 | 0 | 0 | 33,412 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHA3-384 | DIGEST | FIPS 202 | 34 | 12 | 34 | 0 | 0 | 33,765 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHA3-512 | DIGEST | FIPS 202 | 33 | 11 | 33 | 0 | 0 | 33,412 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHAKE128 | DIGEST | FIPS 202 | 35 | 12 | 35 | 0 | 0 | 35,228 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| SHAKE256 | DIGEST | FIPS 202 | 36 | 13 | 35 | 1 | 0 | 35,546 / 1 / 0 | 0 / 0 / 0 | verified-against-external |
| HKDF-SHA-256 | KDF | RFC 5869; SP 800-56C | 2 | 1 | 2 | 0 | 0 | 172 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| PBKDF2-HMAC-SHA-256 | KDF | RFC 8018; SP 800-132 | 2 | 1 | 2 | 0 | 0 | 118 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| PBKDF2-HMAC-SHA-384 | KDF | RFC 8018; SP 800-132 | 2 | 1 | 2 | 0 | 0 | 116 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| PBKDF2-HMAC-SHA-512 | KDF | RFC 8018; SP 800-132 | 2 | 1 | 2 | 0 | 0 | 116 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| scrypt | KDF | RFC 7914 | 1 | 1 | 1 | 0 | 0 | 99 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| ML-KEM | KEM | FIPS 203 | 5 | 5 | 5 | 0 | 0 | 900 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| ML-KEM-1024 | KEM | FIPS 203 | 2 | 1 | 2 | 0 | 0 | 1,160 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| ML-KEM-512 | KEM | FIPS 203 | 2 | 1 | 2 | 0 | 0 | 1,140 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| ML-KEM-768 | KEM | FIPS 203 | 2 | 1 | 2 | 0 | 0 | 1,150 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| X25519 | KEM | RFC 7748 | 5 | 4 | 5 | 0 | 0 | 2,590 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| X448 | KEM | RFC 7748 | 1 | 1 | 1 | 0 | 0 | 510 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| HMAC-SHA-256 | MAC | FIPS 198-1; RFC 2104 | 2 | 1 | 2 | 0 | 0 | 348 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| HMAC-SHA-384 | MAC | FIPS 198-1; RFC 2104 | 2 | 1 | 2 | 0 | 0 | 348 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| HMAC-SHA-512 | MAC | FIPS 198-1; RFC 2104 | 2 | 1 | 2 | 0 | 0 | 348 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| HMAC-SHA3-256 | MAC | FIPS 198-1; RFC 2104 | 2 | 1 | 2 | 0 | 0 | 348 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| HMAC-SHA3-384 | MAC | FIPS 198-1; RFC 2104 | 2 | 1 | 2 | 0 | 0 | 348 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| HMAC-SHA3-512 | MAC | FIPS 198-1; RFC 2104 | 2 | 1 | 2 | 0 | 0 | 348 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| Dilithium2 | SIGNATURE | CRYSTALS-Dilithium round-3 specification (pre-FIPS 204) | 11 | 3 | 0 | 0 | 11 | 0 / 0 / 0 | 0 / 0 / 4,774 | failing |
| ECDSA-P-256-SHA-256 | SIGNATURE | FIPS 186-5 (curves: SP 800-186) | 26 | 11 | 9 | 17 | 0 | 9,835 / 369 / 0 | 5,880 / 0 / 0 | verified-against-external |
| ECDSA-P-384-SHA-384 | SIGNATURE | FIPS 186-5 (curves: SP 800-186) | 18 | 6 | 2 | 16 | 0 | 2,494 / 82 / 0 | 5,880 / 0 / 0 | verified-against-external |
| ECDSA-P-521-SHA-512 | SIGNATURE | FIPS 186-5 (curves: SP 800-186) | 16 | 6 | 1 | 15 | 0 | 1,683 / 37 / 0 | 1,005 / 4,875 / 0 | verified-against-external |
| Ed25519 | SIGNATURE | RFC 8032; FIPS 186-5 | 22 | 9 | 3 | 19 | 0 | 2,302 / 8 / 0 | 6,792 / 1,848 / 0 | verified-against-external |
| Ed448 | SIGNATURE | RFC 8032; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 87 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| ML-DSA | SIGNATURE | FIPS 204 | 3 | 3 | 3 | 0 | 0 | 225 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| ML-DSA-44 | SIGNATURE | FIPS 204 | 5 | 4 | 5 | 0 | 0 | 1,197 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| ML-DSA-65 | SIGNATURE | FIPS 204 | 15 | 5 | 5 | 10 | 0 | 1,395 / 0 / 0 | 4,455 / 0 / 0 | verified-against-external |
| ML-DSA-87 | SIGNATURE | FIPS 204 | 15 | 5 | 5 | 10 | 0 | 1,514 / 0 / 0 | 4,455 / 0 / 0 | verified-against-external |
| RSA-2048-PKCS1-v1_5-SHA-256 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 259 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-2048-PKCS1-v1_5-SHA-384 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 258 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-2048-PKCS1-v1_5-SHA-512 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 259 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-2048-PSS-SHA-256 | SIGNATURE | RFC 8017 RSASSA-PSS; FIPS 186-5 | 2 | 1 | 2 | 0 | 0 | 638 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-2048-PSS-SHA-384 | SIGNATURE | RFC 8017 RSASSA-PSS; FIPS 186-5 | 2 | 1 | 2 | 0 | 0 | 282 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-3072-PKCS1-v1_5-SHA-256 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 259 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-3072-PKCS1-v1_5-SHA-384 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 259 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-3072-PKCS1-v1_5-SHA-512 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 260 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-3072-PSS-SHA-256 | SIGNATURE | RFC 8017 RSASSA-PSS; FIPS 186-5 | 2 | 1 | 2 | 0 | 0 | 216 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-4096-PKCS1-v1_5-SHA-256 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 258 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-4096-PKCS1-v1_5-SHA-384 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 259 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-4096-PKCS1-v1_5-SHA-512 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 259 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-4096-PSS-SHA-256 | SIGNATURE | RFC 8017 RSASSA-PSS; FIPS 186-5 | 2 | 1 | 2 | 0 | 0 | 216 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-4096-PSS-SHA-384 | SIGNATURE | RFC 8017 RSASSA-PSS; FIPS 186-5 | 2 | 1 | 2 | 0 | 0 | 282 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-4096-PSS-SHA-512 | SIGNATURE | RFC 8017 RSASSA-PSS; FIPS 186-5 | 2 | 1 | 2 | 0 | 0 | 712 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-8192-PKCS1-v1_5-SHA-256 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 258 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-8192-PKCS1-v1_5-SHA-384 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 259 / 0 / 0 | 0 / 0 / 0 | verified-against-external |
| RSA-8192-PKCS1-v1_5-SHA-512 | SIGNATURE | RFC 8017 RSASSA-PKCS1-v1_5; FIPS 186-5 | 1 | 1 | 1 | 0 | 0 | 259 / 0 / 0 | 0 / 0 / 0 | verified-against-external |

## Files in this folder

`2026-12-01_algorithm-registry.json` holds one entry per algorithm with canonical name, aliases, standard and its source, family, every declaring source, every implementation path with SHA-256 and per-file status, the external references run, every determination with its counts, constant-time status and evidence status. `2026-12-01_conformance-matrix.tsv` holds one row per algorithm, determination and outcome, with the totals and the formula in its header and footer. `2026-12-01_build-registry.py` and `2026-12-01_build-readme.py` produced them; the files with `scratch` in their names are the read-only surveys run before the build, kept as part of the record. `SHA256SUMS` covers every file here. A MEASURED line for this build is appended to `~/ops-logs/2026-11-30_claude-opus-5-5_vectors-and-eu-ai-act/2026-11-30_LEDGER.jsonl`.

Assembled by claude-opus-5-5, swarm-registry lane, 2026-12-01.
