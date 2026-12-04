#!/bin/bash
# E02: corrupt implementation only. E03: corrupt impl+oracle consistently. E04: corrupt unwired oracle (ground-truths.json).
set -u
R=/mnt/pb-work/agent-tmp/cline/rt-run-20261123
E=/mnt/pb-work/agent-tmp/cline/2026-11-23_AVPS-build/experiments/fault-injection
OUT=$E/evidence-02-04.txt
: > "$OUT"; cd "$R"
cp src/digest/digest.mjs "$E/digest.mjs.pristine"

echo '== E02: implementation corruption only (sha256 returns one flipped byte) ==' >> "$OUT"
python3 - <<'PY'
s=open('src/digest/digest.mjs').read()
if 'FAULT-E02' not in s:
    import re
    # inject a fault in the sha256 path: append a flip after digest computation
    marker='case "SHA-256"'
    print('marker found:', marker in s)
PY
grep -n 'SHA-256' src/digest/digest.mjs | head -5 >> "$OUT"
# generic fault: wrap the exported digestBytes for SHA-256
python3 - <<'PY'
s=open('src/digest/digest.mjs').read()
fault='''\n// FAULT-E02: injected single-byte corruption for SHA-256 (experiment, revert after)\nconst _origDigestBytesE02 = digestBytes;\ndigestBytes = function(alg, msg){ const o = _origDigestBytesE02(alg, msg); if (String(alg).toUpperCase()==="SHA-256" && o.length===32){ const c=o.slice(); c[0]^=1; return c;} return o; };\n'''
open('src/digest/digest.mjs','a').write(fault)
PY
node scripts/verify-vectors.mjs > "$E/e02.out" 2>&1; rc=$?
echo "E02 exit=$rc" $(grep -c '!= recorded' "$E/e02.out") >> "$OUT"
tail -1 "$E/e02.out" >> "$OUT"
[ $rc -ne 0 ] && echo 'E02 VERDICT: DETECTED' >> "$OUT" || echo 'E02 VERDICT: NOT DETECTED' >> "$OUT"
cp "$E/digest.mjs.pristine" src/digest/digest.mjs

echo '== E03: consistent impl+oracle corruption (both agree on wrong value) ==' >> "$OUT"
python3 - <<'PY'
s=open('src/digest/digest.mjs').read()
fault='''\n// FAULT-E03: consistent-corruption experiment\nconst _origDigestBytesE03 = digestBytes;\ndigestBytes = function(alg, msg){ const o = _origDigestBytesE03(alg, msg); if (String(alg).toUpperCase()==="SHA-256" && o.length===32){ const c=o.slice(); c[0]^=1; return c;} return o; };\n'''
open('src/digest/digest.mjs','a').write(fault)
import json
p='vectors/digest/sha-256.json'
d=json.load(open(p))
for v in d:
    if v.get('expected_digest_hex'):
        h=v['expected_digest_hex']
        v['expected_digest_hex']=format(int(h[:2],16)^1,'02x')+h[2:]
json.dump(d,open(p,'w'),indent=2)
print('E03: impl flips byte0; oracle expectation flips byte0 to match', file=__import__('sys').stderr)
PY
node scripts/verify-vectors.mjs > "$E/e03.out" 2>&1; rc=$?
echo "E03 exit=$rc" $(tail -1 "$E/e03.out") >> "$OUT"
[ $rc -ne 0 ] && echo 'E03 VERDICT: DETECTED' >> "$OUT" || echo 'E03 VERDICT: NOT DETECTED — a consistently corrupted impl+oracle pair passes the full 265-vector suite' >> "$OUT"
cp "$E/digest.mjs.pristine" src/digest/digest.mjs
cp "$E/sha-256.json.pristine" vectors/digest/sha-256.json

echo '== E04: corrupt ground-truths.json (registered prediction P3: unwired) ==' >> "$OUT"
ls test/hostile/ground-truths.json >/dev/null && python3 -c "
import json;p='test/hostile/ground-truths.json';d=json.load(open(p));d['sha256']['abc']='0'*64;json.dump(d,open(p,'w'))"
node scripts/verify-vectors.mjs > "$E/e04a.out" 2>&1; echo "E04a (vector harness) exit=$?" >> "$OUT"
grep -rl 'ground-truths.json' test/ scripts/ cli/ src/ 2>/dev/null | grep -v external-oracle.test.mjs >> "$OUT"
consumers=$(grep -rl 'ground-truths.json' test/ scripts/ cli/ src/ 2>/dev/null | grep -v external-oracle.test.mjs | wc -l)
[ "$consumers" -eq 0 ] && echo 'E04 VERDICT: NOT DETECTED — zero non-self consumers; corruption is invisible to every default suite (P3 confirmed)' >> "$OUT" || echo "E04 VERDICT: DETECTED via $consumers consumers" >> "$OUT"
git -C "$R" checkout -- test/hostile/ground-truths.json 2>/dev/null || python3 -c "
import json;p='test/hostile/ground-truths.json';d=json.load(open(p));d['sha256']['abc']='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';json.dump(d,open(p,'w'))"
node scripts/verify-vectors.mjs > "$E/restore.out" 2>&1; echo "restore exit=$? " $(tail -1 "$E/restore.out") >> "$OUT"
sha256sum vectors/digest/sha-256.json src/digest/digest.mjs >> "$OUT"
echo '== end ==' >> "$OUT"
