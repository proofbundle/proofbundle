// Check the exact pinned witness digit string against standard Lean Nat.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { bindSiSecond, SI_SECOND_SOURCE } from '../../src/ledger/public-ledger.mjs';

const witness = JSON.parse(readFileSync(new URL('../../formal/si-second/source-record/witness.json', import.meta.url), 'utf8'));
bindSiSecond(witness);
const digits = [...witness.periods.slice(0, -1)];
const bits = digits.reduceRight((tail, bit) => 'List.cons ' + bit + ' (' + tail + ')', 'List.nil');
const source = `prelude
import Init.Prelude

def decodeLower : List Nat → Nat
  | List.nil => 1
  | List.cons bit tail => Nat.add bit (Nat.mul 2 (decodeLower tail))

def witnessBits : List Nat := ${bits}

theorem witnessCount : Eq (decodeLower witnessBits) ${SI_SECOND_SOURCE.nat} := rfl

#print axioms witnessCount
`;
const lean = spawnSync(process.env.PB_LEAN || 'lean', ['-j1', '--stdin'], {
  input: source, encoding: 'utf8', timeout: 30_000, maxBuffer: 64 * 1024,
});
assert.ifError(lean.error);
assert.equal(lean.status, 0, lean.stdout + lean.stderr);
assert.match(lean.stdout, /'witnessCount' does not depend on any axioms/);
process.stdout.write(lean.stdout);
