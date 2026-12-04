# Evidence intake — 2026-12-04

Everything the operator sent during the 2026-12-02 to 2026-12-04 session (158 uploads, 10 archives, 22 archives nested
inside them) was unpacked, hashed and filed. `MANIFEST.tsv` has one row per distinct file: 703 rows.

| Status | Files | What it means |
| --- | --- | --- |
| already in repository | 291 | Same bytes already tracked; the manifest gives the existing path. Not copied again. |
| added | 87 | Filed by this intake at the path in the manifest. |
| held back | 316 | Not published: carries a private path, account name, email address or key material. Listed by SHA-256 only. |
| not filed | 9 | Archive containers whose members are filed individually. |

`2026-12-04_build-directories.py` is the script that did the filing.

## Where the added files went

- `archive/crypto-verification_2026-07_2026-09/curated_2026-08-21_v0.3.0/` — members of the curated v0.3.0 package
  that were not yet tracked: the 2026-08-15 sharded CI run 31877809574 (ECDSA KAT, hostile, RFC 6979 and SHA-256
  theorem shards) and the cancelled ECDSA sanity run.
- `archive/crypto-verification_2026-07_2026-09/curated_2026-08-21/original-zip-members/00_INDEX/` — the index files
  of the first curated package.
- `archive/crypto-verification_2026-07_2026-09/lean/2026-08_lean-crypto-zip/01_core/` — six dated Lean core files
  (2026-08-01 to 2026-08-10, including the copy recovered from the RAID image).
- `vectors/nist-acvp/<suite>/internalProjection.json` — seven NIST ACVP files. Each is byte-identical to a file in
  usnistgov/ACVP-Server history (releases v1.1.0.41 to v1.1.0.44); see
  `reports/2026-12-02_nist-acvp-client-run/uploads_nist_provenance.txt`.
- `vectors/ml-kem-512/`, `vectors/ml-kem-1024/`, and a second ML-KEM-768 file — FIPS 203 corrected ground truth of
  2026-10-30. The second 768 file has the same six ek/ct/ss values as the one already tracked, in a different layout.
- `vectors/ml-kem-generator/` — the two versions of the ground-truth generator.
- `conformance/pb-1.0.0/` — `conformance_1_0_0.json.gz` and `conformance_1_0_0.results.json`.
- `reports/2026-11_council-fault-injection/` — the council rounds, experiments and their outputs.
- `reports/2026-11_acvp-client-run/` and `reports/2026-11_module-snapshots/` — the operator's ACVP result table,
  two client test scripts, and an `ecdh.mjs` snapshot.

## Records made in the session

- `reports/2026-12-02_external-vector-check/` — Wycheproof and ACVP run over `crypto/`, with `CORRECTION-01.md`
  withdrawing two ECDSA findings that were made against stale files.
- `reports/2026-12-02_corrections/` — the corrections record and the script that checks it against the bytes.
- `reports/2026-12-02_nist-acvp-client-run/` — ML-DSA and ML-KEM vectors from two NIST releases run through the
  client: 855 of 855 on each.

## Held back

276 files of the 2026-11-03 session provenance package (transcripts, device listings), 22 photographs and
screenshots, 9 disk-inventory pages, and 9 files that contain a private path, account name, email address or a
private key. The operator holds the originals. Any of them can be filed later after path mapping.
