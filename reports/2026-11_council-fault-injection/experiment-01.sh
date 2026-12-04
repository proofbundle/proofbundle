#!/bin/bash
# Fault-injection 01: oracle-file contamination vs estate harness. Atomic run.
set -u
R=/mnt/pb-work/agent-tmp/cline/rt-run-20261123
E=/mnt/pb-work/agent-tmp/cline/2026-11-23_AVPS-build/experiments/fault-injection
OUT=$E/evidence-01.txt
: > "$OUT"
cd "$R"
cp vectors/digest/sha-256.json "$E/sha-256.json.pristine"
echo "== baseline $(date -u +%FT%TZ) ==" >> "$OUT"
node scripts/verify-vectors.mjs > "$E/baseline.out" 2>&1; echo "baseline exit=$? " $(tail -1 "$E/baseline.out") >> "$OUT"
python3 - <<'PY'
import json
d=json.load(open('vectors/digest/sha-256.json'))
d[0]['expected_digest_hex']=d[0]['expected_digest_hex'][:-1]+('0' if d[0]['expected_digest_hex'][-1]!='0' else '1')
json.dump(d,open('vectors/digest/sha-256.json','w'),indent=2)
PY
echo '== planted: last nibble of expected digest flipped (vector 1/18) ==' >> "$OUT"
node scripts/verify-vectors.mjs > "$E/planted.out" 2>&1; rc=$?
rc_lines=$(grep -c '!= recorded' "$E/planted.out" || true)
echo "planted exit=$rc, mismatch-lines=$rc_lines" >> "$OUT"
head -2 "$E/planted.out" >> "$OUT"
if [ $rc -ne 0 ]; then echo 'VERDICT: DETECTED (harness exits nonzero)' >> "$OUT"; else echo 'VERDICT: NOT DETECTED' >> "$OUT"; fi
cp "$E/sha-256.json.pristine" vectors/digest/sha-256.json
node scripts/verify-vectors.mjs > "$E/restore.out" 2>&1; echo "restore exit=$? " $(tail -1 "$E/restore.out") >> "$OUT"
sha256sum vectors/digest/sha-256.json >> "$OUT"
echo '== end ==' >> "$OUT"
