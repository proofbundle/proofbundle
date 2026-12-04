# Evidence intake, 2026-12-04

## Scope

Input: the 158 files in this session's upload folder, and every file inside the 10 archives among them, including the
22 archives found inside those archives. Files that differ only by upload name were counted once: identity is the
SHA-256 of the file's bytes. That gives 703 distinct files. `MANIFEST.tsv` has exactly one row for each.

The upload folder does not record when a file was sent, so this intake states no receipt dates.

## Result

| Status in `MANIFEST.tsv` | Rows | Definition |
| --- | --- | --- |
| `already in repository` | 291 | A tracked file at commit 9a6fdbb has the same SHA-256. The row names that file. Nothing was copied. |
| `added` | 86 | Copied by this intake to the path the row names. |
| `held back` | 316 | Not copied. The row gives the SHA-256, the size and the reason. |
| `not filed` | 10 | Not copied because the content is filed another way: 9 archive containers whose members have their own rows, and 1 gzip whose content is already tracked. |

291 + 86 + 316 + 10 = 703.

## How a file was held back

There are two different grounds. They are not the same kind of evidence.

1. **Pattern match (9 files).** The file's bytes matched at least one of these patterns: the operator's account name,
   the machine name, a `/Users/...`, `/home/...` or `/media/...` path naming an account, an email address, a PEM
   private-key header, or a GitHub, Anthropic, AWS or Slack token format. The row lists which patterns matched.
2. **Held back as a class, without a per-file finding (307 files).**
   - 276 files of the 2026-11-03 session provenance package. Some of them match the patterns above and some do not.
     All were held back because the package contains conversation transcripts and device directory listings.
   - 22 image files. Their text was not read by any tool here, so no claim is made about what they show.
   - 9 files named `conformance_teams__*manifest-page*` that did not match a pattern. They are pages of a file
     inventory, and 4 further pages of the same sets did match (those 4 are among the 9 files in ground 1).

9 + 276 + 22 + 9 = 316.

Limits of the pattern scan: it reads raw bytes. It does not decompress, decode or interpret content, so it cannot
find an identifier inside compressed or encoded data. It finds only the formats listed. All 86 added files and the
session records below were scanned and none matched.

## Where the 86 added files are

- `archive/crypto-verification_2026-07_2026-09/curated_2026-08-21_v0.3.0/30_RUNNER_EVIDENCE/` (49 files): the
  members of `2026-08-21_crypto_verification_artifacts_curated_v0.3.0_2.zip` that were not already tracked. They are
  the directories `2026-08-15_sharded_run_31877809574/` and `ecdsa-sanity-cancelled/`. Paths inside are unchanged
  from the archive.
- `archive/crypto-verification_2026-07_2026-09/curated_2026-08-21/original-zip-members/00_INDEX/` (3 files): from
  `2026-08-21_crypto_verification_artifacts_curated.zip`.
- `archive/crypto-verification_2026-07_2026-09/lean/2026-08_lean-crypto-zip/01_core/` (6 files): the members of
  `2026-08_lean_crypto.zip` not already tracked, in their original directories `2026-08-01`, `2026-08-02`,
  `2026-08-02_recovered_RAID_embedded`, `2026-08-08` and `2026-08-10`.
- `vectors/nist-acvp/<suite>/internalProjection.json` (7 files). Provenance, as checked against a clone of
  usnistgov/ACVP-Server:
  - `ML-DSA-keyGen-FIPS204`: same git blob as the file in commit 2972def (RELEASE/v1.1.0.43).
  - `ML-KEM-keyGen-FIPS203`: same git blob as the file in commit 15c0f3de (RELEASE/v1.1.0.42).
  - `ML-KEM-encapDecap-FIPS203`: same git blob as the file in commit ad33b3d9 (2026-07-28).
  - `SHAKE-128-FIPS202`, `SHAKE-256-FIPS202`: same git blobs as the files in commit b121fee0 (RELEASE/v1.1.0.41).
  - `SHA2-512-256-1.0`, `SHA3-224-2.0`: same SHA-256 as the files at commit c719d09 (RELEASE/v1.1.0.44).
- `vectors/ml-kem-512/`, `vectors/ml-kem-1024/` (1 file each) and
  `vectors/ml-kem-768/ground-truth_fips203-corrected_2026-10-30.per-parameter-set-run.json`: the uploads
  `mlkem512__`, `mlkem1024__` and `mlkem768__ground_truth.fips203-corrected-20261030.json`. For the 768 file, the
  `ek`, `ct` and `ss` values of all 6 entries under `vectors` equal those in the 768 file already tracked; the other
  fields were not compared.
- `vectors/ml-kem-generator/` (2 files): `regen_ground_truth.mjs` and `regen_ground_truth.v1.mjs`.
- `conformance/pb-1.0.0/conformance_1_0_0.results.json` (1 file): a list of 17,822 entries. The upload
  `conformance_1_0_0.json.gz` was not added: its content is byte-identical to the tracked
  `definition_2026-11-02_17822-cases.json`.
- `reports/2026-11_council-fault-injection/` (11 files), `reports/2026-11_acvp-client-run/` (3 files) and
  `reports/2026-11_module-snapshots/ecdh__59d726d7.mjs` (1 file): filed by upload name. Their content was not analysed by
  this intake.

The folder names `2026-11_…` under `reports/` were chosen by this intake from dates inside the files' names or
content. They are not names the operator gave.

## Records made in this session (not part of the 703)

- `reports/2026-12-02_external-vector-check/`: Wycheproof and NIST ACVP vectors run against the modules in `crypto/`
  at commit 81e441e. 58 suites, 14,684 cases, 14,324 pass, 360 fail. `CORRECTION-01.md` withdraws findings 1 and 2 of
  `SUMMARY.md`: both were made against files the client does not ship. `SUMMARY.md` is unchanged.
- `reports/2026-12-02_corrections/`: `CORRECTIONS.jsonl` and `verify.py`, which checks each quoted line against the
  file with the stated SHA-256. Last run on 2026-12-02: 28 match, 0 mismatch, 2 not re-run.
- `reports/2026-12-02_nist-acvp-client-run/`: NIST ACVP ML-DSA and ML-KEM vectors run in headless Chromium against
  the modules embedded in client v15 (`index.html` SHA-256 `c50e9b05…`). Two vector releases, 855 cases each,
  855 pass and 0 fail in each. `RECORD.md` lists what the run does not cover.

## Reproducing the filing

`2026-12-04_build-directories.py` is the program that assigned every path and wrote `MANIFEST.tsv`. It needs the
upload folder and the unpacked archives, which are not in this repository.
