/-
  claim-status-model.lean — how claim strengths combine.

  The claim-strength vocabulary as an inductive type, its ordering,
  and the rule that combining claims takes the weakest one. The
  algebraic laws checked: commutativity, associativity, idempotence,
  the absorbing element (excluded), the identity (released), and
  monotonicity.

  All theorems close by 'decide' over the finite type: they are
  machine-checked exhaustively, not argued.
-/

inductive Standing where
  | excluded
  | quarantined
  | conjectural
  | declared
  | implementationSupport
  | boundedCheck
  | replay
  | supporting
  | released
deriving DecidableEq, Repr

namespace Standing

def rank : Standing → Nat
  | .excluded => 0
  | .quarantined => 1
  | .conjectural => 2
  | .declared => 3
  | .implementationSupport => 4
  | .boundedCheck => 5
  | .replay => 6
  | .supporting => 7
  | .released => 8

def ofRank : Nat → Standing
  | 0 => .excluded
  | 1 => .quarantined
  | 2 => .conjectural
  | 3 => .declared
  | 4 => .implementationSupport
  | 5 => .boundedCheck
  | 6 => .replay
  | 7 => .supporting
  | _ => .released

/-- Composition: evidence composes at its weakest link. -/
def compose (a b : Standing) : Standing :=
  if rank a ≤ rank b then a else b

instance : Min Standing := ⟨compose⟩

def le (a b : Standing) : Prop := rank a ≤ rank b
instance : LE Standing := ⟨le⟩
instance (a b : Standing) : Decidable (a ≤ b) :=
  inferInstanceAs (Decidable (rank a ≤ rank b))

/-- All nine inhabitants, for exhaustive checking. -/
def all : List Standing :=
  [.excluded, .quarantined, .conjectural, .declared,
   .implementationSupport, .boundedCheck, .replay, .supporting, .released]

theorem rank_ofRank_id : ∀ s ∈ all, ofRank (rank s) = s := by decide

theorem compose_comm : ∀ a ∈ all, ∀ b ∈ all, compose a b = compose b a := by decide

theorem compose_assoc :
    ∀ a ∈ all, ∀ b ∈ all, ∀ c ∈ all,
      compose (compose a b) c = compose a (compose b c) := by decide

theorem compose_idem : ∀ a ∈ all, compose a a = a := by decide

/-- 'excluded' absorbs: anything composed with excluded evidence is excluded. -/
theorem excluded_absorbs : ∀ a ∈ all, compose .excluded a = .excluded := by decide

/-- 'released' is the identity: composing with released evidence changes nothing. -/
theorem released_identity : ∀ a ∈ all, compose .released a = a := by decide

/-- Composition never raises standing above either component. -/
theorem compose_le_left  : ∀ a ∈ all, ∀ b ∈ all, compose a b ≤ a := by decide
theorem compose_le_right : ∀ a ∈ all, ∀ b ∈ all, compose a b ≤ b := by decide

/-- Monotone in both arguments. -/
theorem compose_mono :
    ∀ a ∈ all, ∀ a' ∈ all, ∀ b ∈ all, ∀ b' ∈ all,
      a ≤ a' → b ≤ b' → compose a b ≤ compose a' b' := by decide

/-- compose is greatest-lower-bound: (Status, ≤, compose): combining always takes the weakest
    (a bounded chain, hence a lattice, with ⊥ = excluded and ⊤ = released). -/
theorem compose_glb :
    ∀ a ∈ all, ∀ b ∈ all, ∀ c ∈ all,
      (c ≤ a → c ≤ b → c ≤ compose a b) := by decide

end Standing
