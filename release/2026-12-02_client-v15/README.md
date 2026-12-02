# Client v15 — 2026-12-02

`index.html` and `proofbundle.html` (identical): sha256 `c50e9b05cfe2c7bb38a6eaed78ebda0cde6ce88330559142300f24d59b81b01b`.
Built from client v14 (`ded37261…`) by `2026-12-02_public-build_v15-edits.py`, which reproduces these bytes exactly:
`python3 2026-12-02_public-build_v15-edits.py v14-index.html out.html`.

## What changed

1. **Certification comes first again.** The tab is named Certification and opens with Formal Compliance Certification:
   applicability timeline, Article 10 mapping, compliance vector, gate, score, AI-BOM and "Issue Signed Compliance
   Certification". The 1,466-unit evidence basis follows it. The gate reads DEPLOYMENT PERMITTED / DEPLOYMENT BLOCKED
   and shows the threshold gap. The calculation itself is unchanged.
   The panel had been moved to the bottom of the tab and relabelled ("preserved model", "Sign the model calculation
   (not a certification)") in commits of 2026-11-16 and later. The correction notes written then are kept, in a
   "Corrections log" inside the panel.
2. **No passphrase dialog on first use.** The first seal or signature creates a signing key held in memory and carries
   on. "Keep this signing key" in the sidebar stores it under a passphrase. Unlocking a stored key is a small docked
   card, and it offers a one-time key instead.
3. **Algorithms tab.** The round-trip buttons called functions that do not exist (`testDigest`, `testSig`), so no
   round trip could run from the tab. They now run when the tab opens and show their results. Post-quantum is first:
   ML-DSA-44/65/87 and new ML-KEM-512/768/1024 cards. RSA stays on its button because key generation is slow.

## Checks on these bytes

- Browser (Chromium): certification panel order, gate and score values (gap 3.1623, score -2.3623 at defaults;
  PERMITTED with all clauses at 1.0), certification issued with no dialog; first-use key, keep, reload, unlock,
  one-time key; 6 post-quantum, 4 classical and 15 digest round trips pass; no page errors.
- `npm run selftest` 135/135; `test:html-crypto` exit 0; `test:surface` 112/112; CLI seal and verify round trip.

## Not done

- The compliance vector still follows Article 10 as published in 2024. Regulation (EU) 2026/1744 replaced 10(1) and
  deleted 10(5); the mapping table says so per clause, but the vector has not been re-derived for the amended text.
- An empty ancestry gives kappa INDETERMINATE (it was 1.0 by convention in PB 2.2). Left as is.
- Not rebuilt from the private source build; unsigned. The identity key is still Ed25519.
- No theme or layout redesign in this build.
