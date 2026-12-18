/-
  ProofBundle — verdict algebra and the pure verifier decision function.

  Dependency-free by construction: no Mathlib, no `Classical`, no `propext`,
  no `funext`. Every proof is by case analysis, `rfl`, or `decide` on a
  decidable finite type. `#print axioms` at the bottom is the receipt.

  These theorems are about the DECISION MODEL only. They say nothing about
  SHA-256, about Node, about any .mjs implementation, or about whether a
  signed statement is substantively true. What they establish is that the
  verdict function cannot be talked into VERIFIED by a warning, a resource
  failure, or a skipped check.
-/

namespace ProofBundle

/-! ## Terminal verdicts -/

inductive Verdict where
  | verified
  | verifiedWithWarnings
  | malformed
  | nonCanonical
  | digestMismatch
  | invalidSignature
  | policyDenied
  | resourceExhausted
  | indeterminate
  | negative
  | null
deriving Repr, DecidableEq

/-- A verdict is terminal-accepting only when it is exactly `verified`. -/
def accepts : Verdict → Bool
  | .verified => true
  | _         => false

/-! ### Distinctness

These are the separations the specification demands. They are proved by
`decide` over a finite type with decidable equality — no classical reasoning. -/

theorem verified_ne_verifiedWithWarnings :
    Verdict.verified ≠ Verdict.verifiedWithWarnings := by decide

theorem null_ne_negative : Verdict.null ≠ Verdict.negative := by decide

theorem null_ne_indeterminate : Verdict.null ≠ Verdict.indeterminate := by decide

theorem negative_ne_malformed : Verdict.negative ≠ Verdict.malformed := by decide

theorem indeterminate_ne_invalidSignature :
    Verdict.indeterminate ≠ Verdict.invalidSignature := by decide

/-- Only `verified` accepts. Stated over the whole type, not a sample. -/
theorem accepts_iff_verified (v : Verdict) : accepts v = true ↔ v = .verified := by
  cases v <;> exact ⟨fun h => by first | rfl | exact Bool.noConfusion h,
                     fun h => by first | rfl | exact Verdict.noConfusion h⟩

/-! ## The decision function

Checks are taken as already-evaluated booleans. That is deliberate: this
module proves properties of the DECISION, and takes no position on how the
booleans were obtained. Anything else would be assuming the conclusion. -/

/--
`verify limitsOk wellFormed canonical digestOk sigOk policyOk warnings`.

Order matters and is normative: resource exhaustion is checked first so that
a bundle which blows a limit can never be reported as merely malformed, and
warnings are consulted last so they can only ever downgrade an otherwise
clean result, never rescue a failing one.
-/
def verify : Bool → Bool → Bool → Bool → Bool → Bool → Nat → Verdict
  | false, _,     _,     _,     _,     _,     _     => .resourceExhausted
  | true,  false, _,     _,     _,     _,     _     => .malformed
  | true,  true,  false, _,     _,     _,     _     => .nonCanonical
  | true,  true,  true,  false, _,     _,     _     => .digestMismatch
  | true,  true,  true,  true,  false, _,     _     => .invalidSignature
  | true,  true,  true,  true,  true,  false, _     => .policyDenied
  | true,  true,  true,  true,  true,  true,  0     => .verified
  | true,  true,  true,  true,  true,  true,  _ + 1 => .verifiedWithWarnings

/-! ### VERIFIED implies every mandatory check passed

Each of these is a genuine implication: the hypothesis is the *output*, and
the conclusion is a fact about the *input* that is not syntactically present
in the hypothesis. None is a definitional restatement. -/

theorem verified_implies_withinLimits (l f c d s p : Bool) (w : Nat)
    (h : verify l f c d s p w = .verified) : l = true := by
  cases l
  · exact Verdict.noConfusion h
  · rfl

theorem verified_implies_wellFormed (l f c d s p : Bool) (w : Nat)
    (h : verify l f c d s p w = .verified) : f = true := by
  cases l
  · exact Verdict.noConfusion h
  · cases f
    · exact Verdict.noConfusion h
    · rfl

theorem verified_implies_canonical (l f c d s p : Bool) (w : Nat)
    (h : verify l f c d s p w = .verified) : c = true := by
  cases l
  · exact Verdict.noConfusion h
  · cases f
    · exact Verdict.noConfusion h
    · cases c
      · exact Verdict.noConfusion h
      · rfl

theorem verified_implies_digestOk (l f c d s p : Bool) (w : Nat)
    (h : verify l f c d s p w = .verified) : d = true := by
  cases l
  · exact Verdict.noConfusion h
  · cases f
    · exact Verdict.noConfusion h
    · cases c
      · exact Verdict.noConfusion h
      · cases d
        · exact Verdict.noConfusion h
        · rfl

theorem verified_implies_signatureOk (l f c d s p : Bool) (w : Nat)
    (h : verify l f c d s p w = .verified) : s = true := by
  cases l
  · exact Verdict.noConfusion h
  · cases f
    · exact Verdict.noConfusion h
    · cases c
      · exact Verdict.noConfusion h
      · cases d
        · exact Verdict.noConfusion h
        · cases s
          · exact Verdict.noConfusion h
          · rfl

theorem verified_implies_policyOk (l f c d s p : Bool) (w : Nat)
    (h : verify l f c d s p w = .verified) : p = true := by
  cases l
  · exact Verdict.noConfusion h
  · cases f
    · exact Verdict.noConfusion h
    · cases c
      · exact Verdict.noConfusion h
      · cases d
        · exact Verdict.noConfusion h
        · cases s
          · exact Verdict.noConfusion h
          · cases p
            · exact Verdict.noConfusion h
            · rfl

/-- VERIFIED implies the warning count was zero: warnings cannot be hidden. -/
theorem verified_implies_noWarnings (l f c d s p : Bool) (w : Nat)
    (h : verify l f c d s p w = .verified) : w = 0 := by
  cases l
  · exact Verdict.noConfusion h
  · cases f
    · exact Verdict.noConfusion h
    · cases c
      · exact Verdict.noConfusion h
      · cases d
        · exact Verdict.noConfusion h
        · cases s
          · exact Verdict.noConfusion h
          · cases p
            · exact Verdict.noConfusion h
            · cases w
              · rfl
              · exact Verdict.noConfusion h

/-! ### Exclusions -/

/-- Resource exhaustion excludes VERIFIED, whatever every other check says. -/
theorem exhausted_excludes_verified (f c d s p : Bool) (w : Nat) :
    verify false f c d s p w ≠ .verified := by
  intro h; exact Verdict.noConfusion h

/-- Malformed input excludes VERIFIED. -/
theorem malformed_excludes_verified (c d s p : Bool) (w : Nat) :
    verify true false c d s p w ≠ .verified := by
  intro h; exact Verdict.noConfusion h

/-- Non-canonical encoding excludes VERIFIED. -/
theorem noncanonical_excludes_verified (d s p : Bool) (w : Nat) :
    verify true true false d s p w ≠ .verified := by
  intro h; exact Verdict.noConfusion h

/-- A digest mismatch excludes VERIFIED. -/
theorem digestMismatch_excludes_verified (s p : Bool) (w : Nat) :
    verify true true true false s p w ≠ .verified := by
  intro h; exact Verdict.noConfusion h

/-- An invalid signature excludes VERIFIED. -/
theorem invalidSignature_excludes_verified (p : Bool) (w : Nat) :
    verify true true true true false p w ≠ .verified := by
  intro h; exact Verdict.noConfusion h

/-- Policy denial excludes VERIFIED. -/
theorem policyDenied_excludes_verified (w : Nat) :
    verify true true true true true false w ≠ .verified := by
  intro h; exact Verdict.noConfusion h

/--
Warnings cannot convert a result into VERIFIED, and cannot be silently
dropped: with all checks passing, a nonzero warning count yields exactly
`verifiedWithWarnings`, which is a different verdict.
-/
theorem warnings_downgrade (n : Nat) :
    verify true true true true true true (n + 1) = .verifiedWithWarnings := rfl

theorem warnings_exclude_verified (n : Nat) :
    verify true true true true true true (n + 1) ≠ .verified := by
  intro h; exact Verdict.noConfusion h

/-! ### Totality and exclusivity

`verify` is a total function into `Verdict`, so exactly one verdict is
returned by construction. What is worth proving is that the accepting case is
reached only on the all-checks-pass input — the converse of the implications
above, which together make it an iff. -/

theorem verified_iff (l f c d s p : Bool) (w : Nat) :
    verify l f c d s p w = .verified ↔
      (l = true ∧ f = true ∧ c = true ∧ d = true ∧ s = true ∧ p = true ∧ w = 0) := by
  constructor
  · intro h
    exact ⟨verified_implies_withinLimits l f c d s p w h,
           verified_implies_wellFormed l f c d s p w h,
           verified_implies_canonical l f c d s p w h,
           verified_implies_digestOk l f c d s p w h,
           verified_implies_signatureOk l f c d s p w h,
           verified_implies_policyOk l f c d s p w h,
           verified_implies_noWarnings l f c d s p w h⟩
  · intro h
    obtain ⟨hl, hf, hc, hd, hs, hp, hw⟩ := h
    subst hl; subst hf; subst hc; subst hd; subst hs; subst hp; subst hw
    rfl

/-- No input produces `verified` while any mandatory check is false. -/
theorem no_verified_with_failing_check (l f c d s p : Bool) (w : Nat)
    (hfail : l = false ∨ f = false ∨ c = false ∨ d = false ∨ s = false ∨ p = false) :
    verify l f c d s p w ≠ .verified := by
  intro h
  have hv := (verified_iff l f c d s p w).mp h
  obtain ⟨hl, hf, hc, hd, hs, hp, _⟩ := hv
  rcases hfail with h' | h' | h' | h' | h' | h'
  · rw [hl] at h'; exact Bool.noConfusion h'
  · rw [hf] at h'; exact Bool.noConfusion h'
  · rw [hc] at h'; exact Bool.noConfusion h'
  · rw [hd] at h'; exact Bool.noConfusion h'
  · rw [hs] at h'; exact Bool.noConfusion h'
  · rw [hp] at h'; exact Bool.noConfusion h'

/-! ## Axiom receipt

Every declaration below must report that it depends on no axioms. If any of
these prints `propext`, `Classical.choice`, or `Quot.sound`, the zero-axiom
claim for this module is false and must be withdrawn. -/

#print axioms verified_ne_verifiedWithWarnings
#print axioms null_ne_negative
#print axioms null_ne_indeterminate
#print axioms negative_ne_malformed
#print axioms indeterminate_ne_invalidSignature
#print axioms accepts_iff_verified
#print axioms verified_implies_withinLimits
#print axioms verified_implies_wellFormed
#print axioms verified_implies_canonical
#print axioms verified_implies_digestOk
#print axioms verified_implies_signatureOk
#print axioms verified_implies_policyOk
#print axioms verified_implies_noWarnings
#print axioms exhausted_excludes_verified
#print axioms malformed_excludes_verified
#print axioms noncanonical_excludes_verified
#print axioms digestMismatch_excludes_verified
#print axioms invalidSignature_excludes_verified
#print axioms policyDenied_excludes_verified
#print axioms warnings_downgrade
#print axioms warnings_exclude_verified
#print axioms verified_iff
#print axioms no_verified_with_failing_check

end ProofBundle
