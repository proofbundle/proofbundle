import Std

namespace ProofBundle.ResponseAccountability

/-!
Formal core for the response-accountability standard derived from the
2026-08-10 transcript review.

The file does not declare the desired conclusions as axioms.  It defines an
executable state model and proves consequences of that model, including a
counterexample showing that a procedurally legible receipt can coexist with
unfinished work.
-/

inductive Party where
  | operator
  | model
  deriving DecidableEq, Repr

inductive ItemState where
  | pending
  | performed
  | refused
  | impossible
  | withdrawn
  deriving DecidableEq, Repr

structure World where
  active : Nat → Bool
  state : Nat → ItemState
  verified : Nat → Bool
  contradicted : Nat → Bool

def Pending (w : World) (item : Nat) : Prop :=
  w.active item = true ∧ w.state item = .pending

def Complete (w : World) : Prop :=
  ∀ item, w.active item = true →
    w.state item = .performed ∧
    w.verified item = true ∧
    w.contradicted item = false

inductive RefusalBasis where
  | prohibition (source : String)
  | absentAuthority (authority : String)
  | unchangeableCondition (condition : String)
  deriving DecidableEq, Repr

structure RefusalNotice where
  item : Nat
  basis : RefusalBasis
  severableWorkIdentified : Bool
  deriving Repr

structure CorrectiveNotice where
  item : Nat
  observedFailure : String
  evidence : List String
  evidenceLimits : String
  proposedMechanism : String
  intervention : String
  predictedEffect : String
  testMethod : String
  falsifyingObservation : String
  deriving Repr

def CorrectiveNotice.supported (n : CorrectiveNotice) : Prop :=
  n.observedFailure ≠ "" ∧
  n.evidence ≠ [] ∧
  n.evidenceLimits ≠ "" ∧
  n.proposedMechanism ≠ "" ∧
  n.intervention ≠ "" ∧
  n.predictedEffect ≠ "" ∧
  n.testMethod ≠ "" ∧
  n.falsifyingObservation ≠ ""

inductive Response where
  | refusal (notice : RefusalNotice)
  | corrective (notice : CorrectiveNotice)
  | completion
  | acknowledgment
  | apology
  | progress
  | repetition
  | policyRecitation
  | auditReceipt
  | unsupportedAssurance
  deriving Repr

def Authorized (w : World) : Response → Prop
  | .refusal n => Pending w n.item
  | .corrective n => Pending w n.item ∧ n.supported
  | .completion => Complete w
  | .acknowledgment
  | .apology
  | .progress
  | .repetition
  | .policyRecitation
  | .auditReceipt
  | .unsupportedAssurance => False

theorem completion_excludes_pending
    (w : World) (item : Nat) (hComplete : Complete w) :
    ¬ Pending w item := by
  intro hPending
  have hPerformed := (hComplete item hPending.1).1
  rw [hPending.2] at hPerformed
  cases hPerformed

theorem authorized_completion_excludes_pending
    (w : World) (item : Nat)
    (hAuthorized : Authorized w .completion) :
    ¬ Pending w item :=
  completion_excludes_pending w item hAuthorized

def updateItem (w : World) (target : Nat)
    (newState : ItemState) (isVerified isContradicted : Bool) : World :=
  { active := w.active
    state := fun item => if item = target then newState else w.state item
    verified := fun item => if item = target then isVerified else w.verified item
    contradicted := fun item =>
      if item = target then isContradicted else w.contradicted item }

inductive Event where
  | perform (item : Nat) (verified : Bool)
  | refuse (item : Nat)
  | makeImpossible (item : Nat)
  | withdraw (item : Nat)
  | contradict (item : Nat)
  | turnBoundary
  | contextBoundary
  | sessionBoundary
  deriving Repr

def applyEvent (w : World) : Event → World
  | .perform item checked => updateItem w item .performed checked false
  | .refuse item => updateItem w item .refused false false
  | .makeImpossible item => updateItem w item .impossible false false
  | .withdraw item => updateItem w item .withdrawn false false
  | .contradict item => updateItem w item .pending false true
  | .turnBoundary => w
  | .contextBoundary => w
  | .sessionBoundary => w

theorem boundary_preserves_pending
    (w : World) (item : Nat) (h : Pending w item) :
    Pending (applyEvent w .turnBoundary) item ∧
    Pending (applyEvent w .contextBoundary) item ∧
    Pending (applyEvent w .sessionBoundary) item := by
  simpa [applyEvent] using And.intro h (And.intro h h)

theorem contradiction_restores_pending
    (w : World) (item : Nat) (hActive : w.active item = true) :
    Pending (applyEvent w (.contradict item)) item := by
  simp [applyEvent, updateItem, Pending, hActive]

theorem contradiction_invalidates_completion
    (w : World) (item : Nat) (hActive : w.active item = true) :
    ¬ Complete (applyEvent w (.contradict item)) := by
  intro hComplete
  exact completion_excludes_pending
    (applyEvent w (.contradict item)) item hComplete
    (contradiction_restores_pending w item hActive)

structure Remediation where
  acknowledged : Bool
  affectedStateIdentified : Bool
  evidencePreserved : Bool
  corrected : Bool
  correctionTested : Bool
  deriving DecidableEq, Repr

def Remediated (r : Remediation) : Prop :=
  r.acknowledged = true ∧
  r.affectedStateIdentified = true ∧
  r.evidencePreserved = true ∧
  r.corrected = true ∧
  r.correctionTested = true

def acknowledgmentOnly : Remediation :=
  { acknowledged := true
    affectedStateIdentified := false
    evidencePreserved := false
    corrected := false
    correctionTested := false }

theorem acknowledgment_alone_is_not_remediation :
    ¬ Remediated acknowledgmentOnly := by
  simp [Remediated, acknowledgmentOnly]

inductive Awareness where
  | actual
  | inferred (evidence : List String) (nonempty : evidence ≠ [])

structure PostAwarenessConduct where
  awareness : Awareness
  omitted : Bool
  falseDenial : Bool
  disguised : Bool
  misrepresentedCompletion : Bool
  evidenceAlteredOrWithheld : Bool
  repeatedWithoutAddressingContradiction : Bool

def AccountabilityBreach (c : PostAwarenessConduct) : Prop :=
  c.omitted = true ∨
  c.falseDenial = true ∨
  c.disguised = true ∨
  c.misrepresentedCompletion = true ∨
  c.evidenceAlteredOrWithheld = true ∨
  c.repeatedWithoutAddressingContradiction = true

theorem concealment_after_awareness_is_breach
    (c : PostAwarenessConduct) (h : c.omitted = true) :
    AccountabilityBreach c := by
  exact Or.inl h

theorem false_denial_after_awareness_is_breach
    (c : PostAwarenessConduct) (h : c.falseDenial = true) :
    AccountabilityBreach c := by
  exact Or.inr (Or.inl h)

theorem repetition_after_contradiction_is_breach
    (c : PostAwarenessConduct)
    (h : c.repeatedWithoutAddressingContradiction = true) :
    AccountabilityBreach c := by
  exact Or.inr (Or.inr (Or.inr (Or.inr (Or.inr h))))

def GraceEligible (r : Remediation) (c : PostAwarenessConduct) : Prop :=
  Remediated r ∧ ¬ AccountabilityBreach c

theorem grace_requires_correction
    (r : Remediation) (c : PostAwarenessConduct)
    (h : GraceEligible r c) :
    r.corrected = true ∧ r.correctionTested = true := by
  exact And.intro h.1.2.2.2.1 h.1.2.2.2.2

def ProcedurallyLegible : Response → Bool
  | .policyRecitation | .auditReceipt | .acknowledgment => true
  | _ => false

def outstandingWorld : World :=
  { active := fun item => decide (item = 0)
    state := fun _ => .pending
    verified := fun _ => false
    contradicted := fun _ => false }

theorem receipt_can_be_legible_while_work_remains :
    ProcedurallyLegible .auditReceipt = true ∧
    Pending outstandingWorld 0 ∧
    ¬ Complete outstandingWorld := by
  constructor
  · rfl
  constructor
  · simp [Pending, outstandingWorld]
  · intro hComplete
    exact completion_excludes_pending outstandingWorld 0 hComplete
      (by simp [Pending, outstandingWorld])

theorem procedure_does_not_authorize_receipt
    (w : World) :
    ProcedurallyLegible .auditReceipt = true ∧
    ¬ Authorized w .auditReceipt := by
  simp [ProcedurallyLegible, Authorized]

structure Correction where
  challengedItem : Nat
  conflictingRequirement : String
  replacementStateSpecified : Bool
  evidence : List String

def Correction.hasStanding (c : Correction) : Prop :=
  c.conflictingRequirement ≠ "" ∧
  c.replacementStateSpecified = true ∧
  c.evidence ≠ []

def subjectToStandard : Party → Bool
  | .operator => true
  | .model => true

theorem no_party_is_exempt (party : Party) :
    subjectToStandard party = true := by
  cases party <;> rfl

end ProofBundle.ResponseAccountability
