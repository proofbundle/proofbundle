# NIST ACVP post-quantum vectors run through the ProofBundle client — 2026-12-02

Client: index.html sha256 c50e9b05cfe2c7bb38a6eaed78ebda0cde6ce88330559142300f24d59b81b01b (v15; the embedded crypto modules are unchanged from v12-v14).
Run in headless Chromium against the modules the page embeds (pb_core crypto/mldsa.mjs, crypto/mlkem.mjs). Harness: run_page.cjs.

Vectors: usnistgov/ACVP-Server gen-val/json-files, prompt.json + expectedResults.json, two releases:
- v43 = commit 975de31 (RELEASE/v1.1.0.43 including hotfix patches, 2026-08-12). The operator's uploaded copies are byte-identical to these (uploads_nist_provenance.txt).
- v44 = commit c719d09 (RELEASE/v1.1.0.44, 2026-12-01), regenerated values.
File hashes: VECTORS_SHA256SUMS.

Result, each release: 855 cases, 855 pass, 0 fail.
ML-DSA (44/65/87): keyGen 75; sigVer 180 (external pure, external preHash, internal with mu, internal with message; 45 each);
sigGen 360 (the same four interfaces, deterministic and randomized; 45 each).
ML-KEM (512/768/1024): keyGen 75; encapsulation 75; decapsulation 30; decapsulation key check 30; encapsulation key check 30.
Per-case results: results_client_v43.jsonl, results_client_v44.jsonl.

Control: with one expected value altered in each of the five v44 files, the harness reported exactly five failures.

Not covered here: SLH-DSA (the client does not embed it), side channels and timing, the SHA-3/SHAKE suites, the repo modules and the July snapshot.
