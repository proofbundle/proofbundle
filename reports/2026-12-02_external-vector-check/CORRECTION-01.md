# Correction 01 to SUMMARY.md (external conformance run of 2026-12-02)

SUMMARY.md (sha256 b3df9f44e88368cbc2b5843bcd097c9cfe44a1d7494120118468ee787a0267f6) is left as written. This file corrects two of its three listed failures.

## What was wrong

Failure 2 said `ecdsa.der-strict-20261115.mjs` rejects every valid P-521 signature because it hashes P-521 messages with SHA-256. The stated cause is wrong. That file is a dated snapshot of 2026-11-15 that defines only P-256 and P-384 (`_internals.CURVES` has those two keys and no other). Asked for P-521 it throws "unknown curve" inside its own try/catch and returns false. It was never written for P-521, so running the P-521 vectors against it measured nothing about the current code.

Failure 1 said `ecdsa.mjs` accepts 41, 41 and 37 non-canonical DER signatures. That is true of the repository file `crypto/ecdsa.mjs` at 81e441e, but that file is not what the client ships. The published client embeds its own ECDSA module with a strict DER decoder and P-521 with SHA-512.

## What the current code does

The same three Wycheproof files (C2SP/wycheproof c0cfeee0), run through the ECDSA module embedded in the client build with sha256 ded37261e6b545f08614e3deb23bcd4835fd71aefeca8627260b9c0d8ec10879, in headless Chromium:

- P-256: 484 cases, 484 pass, 0 fail
- P-384: 504 cases, 504 pass, 0 fail
- P-521: 542 cases, 542 pass, 0 fail

## What still stands

- Failure 3 (the RSA PKCS#1 v1.5 module takes the key length from the byte length of the modulus argument) is unchanged.
- A different observation replaces failure 1: the repository's `crypto/ecdsa.mjs` is behind the ECDSA module the client embeds. The repository copy has the lenient decoder; the shipped one is strict.
- With failures 1 and 2 withdrawn as findings about current code, the run's totals for current code are not restated here; results.jsonl is unchanged and still describes the files it names.

## How the error happened

The run took every non-test `.mjs` in `crypto/` as current. Two of them are dated snapshots, and the client's embedded modules were not tested at all. The operator pointed this out.

Prepared by Claude for FalseAlias.
