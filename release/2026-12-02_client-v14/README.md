# Client build of 2026-12-02 (v14)

This build is v13 with changes to what a person sees on first use, to the EU AI Act panel, and to the test suite's loading. The exact edits are in 2026-12-02_public-build_v14-edits.py in this folder: each edit must match once or the script stops, and two runs give identical bytes.

Pre-image (v13, index.html and proofbundle.html): sha256 b8548b1369b57e8b74f1cdef4c5b89ebda0069fa367c652b179cb337971569c1, 21,863,948 bytes.
Post-image (this build, both files): sha256 ded37261e6b545f08614e3deb23bcd4835fd71aefeca8627260b9c0d8ec10879, 21,869,659 bytes.

## What changed

- The boot self-tests no longer run on page load, and their badge, their row on the Algorithms tab and the sentence that quoted their count are gone. The function is still in the page; `cli/proofbundle-cli.mjs selftest` and `scripts/audit-html-crypto.mjs` now call it themselves, so both CI gates keep it.
- No passphrase dialog on first load. The dialog appears when a person first does something that needs their signing key. Its text is "Create a passphrase to protect your signing key on this device. At least 8 characters." and it fits a phone screen. A returning person sees a small "Unlock signing key" button and no dialog.
- Post-quantum signature schemes are listed first in every signature dropdown. The default in the seal form is ML-DSA-65.
- The test suite loads its embedded 17,822-case definition again. One case in that definition is nested 605 deep on purpose and the parser stopped at 512. The definition, whose SHA-256 is checked before it is parsed, is now parsed with a limit of 1024. The 512 limit is unchanged for every receipt the verifier is given.
- EU AI Act panel: the heading is "EU AI Act"; the opening reads "Compliance evidence for the EU AI Act. ProofBundle seals, signs and timestamps the evidence record each duty calls for, and verifies it on demand. Each unit below shows the record it has and what is still needed."; the status definitions are folded under "What the statuses mean"; the check result is shown as counts followed by what is still needed, by number of units; units that carry no evidence record are hidden by default behind a checkbox; the units table has fixed columns and no longer scrolls sideways.

## Checks on this build

- CLI self-test: 135 of 135. Seal and verify round trip: verified. A receipt with one word changed: rejected.
- `npm run test:html-crypto`, `test:surface` (112 tests, 265 vectors) and `test:native`: exit 0. The vault step of `test:crypto` was not run where this build was checked because `zstd` was not installed there.
- In headless Chromium at 1400 px and 390 px: no dialog and no badge at load; no dialog while opening the Verify, EU AI Act, Test suite, Algorithms and Files tabs; the dialog appears on pressing Seal; no sideways scroll on the EU AI Act panel; 0 page errors.
- Test suite in the page: 260 of 260 (SHA-256 with Ed25519), 1,952 of 1,952 (every digest with Ed25519), 17,822 of 17,822 (150 pairs, 45 of 46 verdicts reached). The expected verdicts in this definition were written by the project's own generator on 2026-11-02, so this shows the verifier and that generator agree, not conformance to an outside standard.
- A plain integrity bundle sealed with ML-DSA-65, ML-DSA-87, Dilithium2, Ed25519 and ECDSA-P256: verifies unchanged; DIGEST_MISMATCH with the payload changed; INVALID_SIGNATURE with the signature changed.
- Wycheproof ECDSA vectors (C2SP/wycheproof c0cfeee0) through the ECDSA module this client embeds: P-256 484 of 484, P-384 504 of 504, P-521 542 of 542.
- Verifier relay, driven end to end with the agent-hold submitter and the v12 anchor helper: a held command VERIFIED with both verdict signatures checked; a message from one agent delivered to another; replay, changed signature, changed body, unregistered sender, unregistered recipient, unknown version and non-JSON each refused with their own outcome; an impostor key refused with KEY_MISMATCH; eight anchor requests submitted to four calendars.

## What this build does not have

- It was made by editing the v13 public build, not by rebuilding from the source build. The source needs the same edits.
- It is unsigned. OpenTimestamps proofs for index.html, this README and the edits script are in ots/, pending Bitcoin confirmation, made with the reference client and not through a dual-signed anchor request.
- The local signing identity and the one-step seal on the home screen still use Ed25519. Only the dropdown defaults changed.
- Before an identity exists, the workbench waits. It starts when the person first seals or signs.

Drafting: prepared by Claude for FalseAlias.
