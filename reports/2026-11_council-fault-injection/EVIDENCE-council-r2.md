# Lane council round 2 — re-audit of fixed combiner (x_t+1)
Date: 2026-11-23T12:51-12:52Z. Same three lanes, blinded (no cross-visibility).

## Raw verdicts (committed)
alpha: COMMIT f51f36aac02e77e73870a66c697c3a2f5948b3f942a86315dafc73076d17cc35 — ACCEPT-WITH-CONDITIONS
beta:  COMMIT 2a31289459e9056d6713f4ff7bd8ed6e5b52f495d2cdb3ff514f5fb5fde35573 — ACCEPT-WITH-CONDITIONS
gamma: COMMIT 02e8325b64e2f661dd6ff378343371dcb1fc96872e43112d1a1e05cebe9a5e13 — ACCEPT-WITH-CONDITIONS

## Round-1 fix verification (lane-reported)
U1 (identity framing): fixed — 3/3.
U2 (blob fallback): fixed — 3/3.
U3 (fail-closed mVerify): alpha false, beta true, gamma true —
   PARTIAL, resolved by adjudication: alpha was right. The commitment side was
   fail-closed but the PAYLOAD side (mCommit(x) outside try) still threw. This
   is the strongest result of the round: a lane caught an incomplete fix that
   the other two marked done. Recorded as the tie-breaker precedent for
   adjudication: the stricter verified finding wins.
U4 (tGen canonical): fixed — 3/3 (with the V2 caveat below).
U5 (coverage): fixed — 3/3.

## Union round-2 defect set (normalized)
V1 mVerify throws on invalid x (mCommit outside try) — 3/3, medium, empirically
   confirmed. Residual of U3 (my r1 fix was incomplete).
V2 tGen=0 rejected though doc says >= 0 — 3/3, low. Spec/impl mismatch.
V3 unsafe-integer tGen silently precision-rounds — 3/3, low-medium. Two
   distinct integers coalescing to one float hash identically.
V4 mCommit accepts plain strings despite bytes-only contract — 1/3 (alpha), low.
V5 committed.all never cross-validated against parts — 1/3 (beta), low.

## Correlation
V1, V2, V3: 3/3 lanes. V4, V5: 1/3 lanes (beta's V5 is the only defect any
single lane found alone this round; still real). Verdict agreement 3/3.
Consistent with P1 (same-model lanes correlate; here also with overlap on the
high-salience defects and divergence only on the low-salience ones).

## Disposition
V1: mCommit moved inside try; x type-checked. V2: regex allows canonical 0.
V3: Number.isSafeInteger gate; exact decimal string is the canonical form.
V4: mCommit rejects strings outright. V5: mVerify cross-validates .all when
present. Regression tests added for all five; suite 20/20. Vector-chain and
external-oracle unaffected (re-verified).

## Iteration ledger [REQ-ITR-017]
F(x0): r1 defects U1-U5 (5). F(x1) = F(x0) ∪ {V1-V5} = 10 — monotonic growth
held. Score_mutation: 10 structural mutation classes pass (was 10 at r1; the
five new regressions are coverage additions, raising measured detection).
Halting rule [REQ-ITR-021]: NOT met — r2 produced new findings ≥ medium (V1).
Round 3 is warranted on the fixed code.
