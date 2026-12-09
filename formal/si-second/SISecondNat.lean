/- Standard Nat adapter for the website's form-only SI-second witness.
   The archived Pos realization and its evidence remain in source-record/.
   The Nat interpretation follows SISecond.periodsFor_toNat and
   SISecond.isDuration_iff_count. The count interpretation follows the
   invariant SISecond.caesium_run_total with SISecond.caesium_run_phase_lt. -/

set_option genInjectivity false

namespace ProofBundle.SISecondNat

def periodsPerSecond : Nat := 9192631770

inductive Species where
  | caesium133
  | otherSpecies
  deriving DecidableEq, BEq

inductive Level where
  | fThree
  | fFour
  deriving DecidableEq, BEq

inductive Effect where
  | motion
  | staticFields
  | thermalRadiation
  | collisions
  | otherEffect
  deriving DecidableEq, BEq

inductive Report where
  | heldAtLimit
  | correctedToLimit
  | notControlled
  deriving DecidableEq, BEq

structure Realization where
  species : Species
  levelA : Level
  levelB : Level
  periods : Nat
  atRest : Report
  noStaticFields : Report
  noThermalRadiation : Report
  isolated : Report
  corrections : List Effect

def addressed (report : Report) (effect : Effect) (corrections : List Effect) : Bool :=
  match report with
  | .heldAtLimit => true
  | .correctedToLimit => corrections.contains effect
  | .notControlled => false

def isSecond (r : Realization) : Bool :=
  (r.species == .caesium133) && (r.levelA != r.levelB) &&
  (r.periods == periodsPerSecond) &&
  addressed r.atRest .motion r.corrections &&
  addressed r.noStaticFields .staticFields r.corrections &&
  addressed r.noThermalRadiation .thermalRadiation r.corrections &&
  addressed r.isolated .collisions r.corrections

def reference : Realization where
  species := .caesium133
  levelA := .fThree
  levelB := .fFour
  periods := periodsPerSecond
  atRest := .correctedToLimit
  noStaticFields := .correctedToLimit
  noThermalRadiation := .correctedToLimit
  isolated := .correctedToLimit
  corrections := [.motion, .staticFields, .thermalRadiation, .collisions]

/-- Read archived LSB-first ASCII octets into standard Nat. A terminal dot
    represents the high one bit. This is a decoder for legacy evidence. -/
def decodeLegacyPeriods : List Nat → Option Nat
  | [] => none
  | octet :: rest =>
    bif octet == 46 then
      match rest with
      | [] => some 1
      | _ :: _ => none
    else
      match decodeLegacyPeriods rest with
      | none => none
      | some n =>
        bif octet == 48 then some (2 * n)
        else bif octet == 49 then some (2 * n + 1)
        else none

/-- Convert a natural tick count into whole seconds and remaining periods. -/
def splitTicks (ticks : Nat) : Nat × Nat :=
  (ticks / periodsPerSecond, ticks % periodsPerSecond)

theorem witnessIsSecond : isSecond reference = true := by decide
theorem morePeriodsRejected : isSecond { reference with periods := periodsPerSecond + 1 } = false := by decide
theorem missingCorrectionsRejected : isSecond { reference with corrections := [] } = false := by decide
theorem otherSpeciesRejected : isSecond { reference with species := .otherSpecies } = false := by decide
theorem sameLevelsRejected : isSecond { reference with levelB := .fThree } = false := by decide
theorem reverseLevelsAccepted : isSecond { reference with levelA := .fFour, levelB := .fThree } = true := by decide

/-- Exact ASCII octets of the archived witness period field. -/
theorem archivalPeriodCode :
    decodeLegacyPeriods [48, 49, 48, 49, 49, 48, 49, 49, 49, 48, 49, 49, 48, 49, 49, 48, 48, 48, 49, 49, 48, 49, 49, 49, 49, 49, 48, 48, 48, 49, 48, 48, 48, 46]
      = some periodsPerSecond := rfl

theorem zeroTicks : splitTicks 0 = (0, 0) := by decide
theorem lastPhase : splitTicks 9192631769 = (0, 9192631769) := by decide
theorem rollover : splitTicks 9192631770 = (1, 0) := by decide
theorem afterRollover : splitTicks 9192631771 = (1, 1) := by decide
theorem uint64Boundary :
    splitTicks 18446744073709551616 = (2006688023, 1001260906) := by decide

end ProofBundle.SISecondNat

#print axioms ProofBundle.SISecondNat.witnessIsSecond
#print axioms ProofBundle.SISecondNat.morePeriodsRejected
#print axioms ProofBundle.SISecondNat.missingCorrectionsRejected
#print axioms ProofBundle.SISecondNat.otherSpeciesRejected
#print axioms ProofBundle.SISecondNat.sameLevelsRejected
#print axioms ProofBundle.SISecondNat.reverseLevelsAccepted
#print axioms ProofBundle.SISecondNat.archivalPeriodCode
#print axioms ProofBundle.SISecondNat.zeroTicks
#print axioms ProofBundle.SISecondNat.lastPhase
#print axioms ProofBundle.SISecondNat.rollover
#print axioms ProofBundle.SISecondNat.afterRollover
#print axioms ProofBundle.SISecondNat.uint64Boundary
