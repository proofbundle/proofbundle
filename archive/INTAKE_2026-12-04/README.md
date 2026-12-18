# Evidence intake of 2026-12-04

## 1. Scope

The input is the 158 files in this session's upload folder, together with every file inside the 10 archives among
them and inside the 22 archives nested in those.

A file is identified by the SHA-256 of its bytes. Two uploads with the same bytes are one file, whatever their names.
On that basis the input is 703 distinct files. `MANIFEST.tsv` has one row for each of them.

The upload folder does not record when a file was sent. This document therefore states no dates of receipt.

## 2. Result

| Status                  | Rows | Meaning                                                                                        |
| ----------------------- | ---: | ---------------------------------------------------------------------------------------------- |
| `already in repository` |  291 | A file tracked at commit `9a6fdbb` has the same SHA-256. The row names it. Nothing was copied. |
| `added`                 |   86 | The file was copied to the path the row names.                                                 |
| `held back`             |  316 | The file was not copied. The row gives its SHA-256, its size and the reason.                   |
| `not filed`             |   10 | The file was not copied because its content is filed another way (section 5).                  |
| Total                   |  703 |                                                                                                |

## 3. The 316 files held back

A file was held back on one of two grounds. They are different kinds of evidence and are counted separately.

### 3.1 A pattern matched (9 files)

The bytes of the file matched at least one of these patterns. The row lists which.

| Pattern in the manifest            | What it matches                                                   |
| ---------------------------------- | ----------------------------------------------------------------- |
| `user`                             | The operator's account name.                                      |
| `host`                             | The operator's machine name.                                      |
| `users_path`, `home_path`, `media` | A path under `/Users`, `/home` or `/media` that names an account. |
| `email`                            | An email address.                                                 |
| `privkey`                          | A PEM private-key header.                                         |
| `token`                            | A GitHub, Anthropic, AWS or Slack token format.                   |

### 3.2 The file belongs to a class held back as a whole (307 files)

No finding was made about these files one by one.

| Class                                                      | Files | Reason for holding back the class                                                  |
| ---------------------------------------------------------- | ----: | ---------------------------------------------------------------------------------- |
| Session provenance package of 2026-11-03                   |   276 | It contains conversation transcripts and device directory listings.                |
| Image files                                                |    22 | No tool here read their content, so nothing is known about what they show.         |
| Inventory pages named `conformance_teams__…manifest-page…` |     9 | 4 other pages of the same inventories matched a pattern (they are counted in 3.1). |
| Total                                                      |   307 |                                                                                    |

### 3.3 Limits of the pattern scan

The scan reads raw bytes. It does not decompress or decode anything, so it cannot find an identifier inside
compressed or encoded content. It finds only the patterns listed in 3.1.

All 86 added files, and all files of the session records in section 6, were scanned. None matched.

## 4. The 86 files added

| Path                                                                                            | Files | Source                                                          |
| ----------------------------------------------------------------------------------------------- | ----: | --------------------------------------------------------------- |
| `archive/crypto-verification_2026-07_2026-09/curated_2026-08-21_v0.3.0/30_RUNNER_EVIDENCE/`     |    49 | `2026-08-21_crypto_verification_artifacts_curated_v0.3.0_2.zip` |
| `archive/crypto-verification_2026-07_2026-09/curated_2026-08-21/original-zip-members/00_INDEX/` |     3 | `2026-08-21_crypto_verification_artifacts_curated.zip`          |
| `archive/crypto-verification_2026-07_2026-09/lean/2026-08_lean-crypto-zip/01_core/`             |     6 | `2026-08_lean_crypto.zip`                                       |
| `vectors/nist-acvp/<suite>/internalProjection.json`                                             |     7 | Uploaded singly                                                 |
| `vectors/ml-kem-512/`, `vectors/ml-kem-768/`, `vectors/ml-kem-1024/`                            |     3 | Uploaded singly                                                 |
| `vectors/ml-kem-generator/`                                                                     |     2 | Uploaded singly                                                 |
| `conformance/pb-1.0.0/conformance_1_0_0.results.json`                                           |     1 | Uploaded singly                                                 |
| `reports/2026-11_council-fault-injection/`                                                      |    11 | Uploaded singly                                                 |
| `reports/2026-11_acvp-client-run/`                                                              |     3 | Uploaded singly                                                 |
| `reports/2026-11_module-snapshots/`                                                             |     1 | Uploaded singly                                                 |
| Total                                                                                           |    86 |                                                                 |

Notes on these rows:

- **Archive members.** A member of an archive keeps the path it had inside the archive. Only members not already
  tracked were added: from the v0.3.0 archive, the directories `2026-08-15_sharded_run_31877809574/` and
  `ecdsa-sanity-cancelled/`; from the Lean archive, one or two files in each of `2026-08-01`, `2026-08-02`,
  `2026-08-02_recovered_RAID_embedded`, `2026-08-08` and `2026-08-10`.
- **NIST files.** Each was compared with a clone of `usnistgov/ACVP-Server`:

  | Suite                       | Agreement     | Commit    | Commit date | Commit subject                     |
  | --------------------------- | ------------- | --------- | ----------- | ---------------------------------- |
  | `ML-DSA-keyGen-FIPS204`     | Same git blob | `2972def` | 2026-07-20  | RELEASE/v1.1.0.43                  |
  | `ML-KEM-keyGen-FIPS203`     | Same git blob | `15c0f3d` | 2026-04-16  | RELEASE/v1.1.0.42                  |
  | `ML-KEM-encapDecap-FIPS203` | Same git blob | `ad33b3d` | 2026-07-28  | corrects ML-KEM encapDecap tests … |
  | `SHAKE-128-FIPS202`         | Same git blob | `b121fee` | 2025-11-03  | RELEASE/v1.1.0.41                  |
  | `SHAKE-256-FIPS202`         | Same git blob | `b121fee` | 2025-11-03  | RELEASE/v1.1.0.41                  |
  | `SHA2-512-256-1.0`          | Same SHA-256  | `c719d09` | 2026-12-01  | RELEASE/v1.1.0.44                  |
  | `SHA3-224-2.0`              | Same SHA-256  | `c719d09` | 2026-12-01  | RELEASE/v1.1.0.44                  |

- **ML-KEM files.** They are the uploads `mlkem512__`, `mlkem768__` and
  `mlkem1024__ground_truth.fips203-corrected-20261030.json`. A 768 file was already tracked, so the uploaded one is
  stored beside it as `ground-truth_fips203-corrected_2026-10-30.per-parameter-set-run.json`. In the two 768 files
  the `ek`, `ct` and `ss` values of all 6 entries under `vectors` are equal. No other field was compared.
- **Conformance results.** The file is a list of 17,822 entries.
- **Reports.** These 15 files were filed by their upload names. Their content was not analysed.
- **Folder names.** The three folder names beginning `reports/2026-11_` were chosen during this intake, from dates
  in the files' names or content. The operator did not name them.

## 5. The 10 files not filed

| Files | Reason                                                                                                                                   |
| ----: | ---------------------------------------------------------------------------------------------------------------------------------------- |
|     9 | Archive containers. Each of their members has its own row.                                                                               |
|     1 | `conformance_1_0_0.json.gz`. Its content is byte-identical to the tracked `conformance/pb-1.0.0/definition_2026-11-02_17822-cases.json`. |

## 6. Records made in this session

These are not among the 703 files.

| Path                                        | Content                                                                                                                                                                                                                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `reports/2026-12-02_external-vector-check/` | Wycheproof and NIST ACVP vectors run against the modules in `crypto/` at commit `81e441e`: 58 suites, 14,684 cases, 14,324 passed, 360 failed. `CORRECTION-01.md` withdraws findings 1 and 2 of `SUMMARY.md`, which were made against files the client does not ship. `SUMMARY.md` is unchanged. |
| `reports/2026-12-02_corrections/`           | `CORRECTIONS.jsonl`, and `verify.py`, which checks each quoted line against the file with the stated SHA-256. Its last run, on 2026-12-02, reported 28 matches, 0 mismatches and 2 entries not re-run.                                                                                           |
| `reports/2026-12-02_nist-acvp-client-run/`  | NIST ACVP ML-DSA and ML-KEM vectors run in headless Chromium against the modules embedded in client v15 (`index.html`, SHA-256 `c50e9b05…`). Two vector releases of 855 cases each: 855 passed and 0 failed in each. `RECORD.md` lists what the run does not cover.                              |

## 7. Reproducing the filing

`2026-12-04_build-directories.py` assigned every path and wrote the first `MANIFEST.tsv`. It needs the upload
folder and the unpacked archives, which are not in this repository.

## 8. Earlier versions

`superseded/` holds the first version of this intake and `WHY.md`, which lists its errors.
