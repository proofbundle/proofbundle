"""Independent recomputation of the corrected ML-KEM vector files with kyber-py (FIPS 203).
Reads the two JSON files as data only; runs nothing from them."""
import json, hashlib, collections, sys
from kyber_py.ml_kem import ML_KEM_768, ML_KEM_1024

H = bytes.fromhex


def run(path, K, label):
    raw = open(path, 'rb').read()
    j = json.loads(raw)
    print('==', label, '| file sha256', hashlib.sha256(raw).hexdigest()[:16])
    tally = collections.Counter()
    for v in j['vectors']:
        ek, dk = K.key_derive(H(v['d']) + H(v['z']))
        ss, ct = K._encaps_internal(ek, H(v['m']))
        ss2 = K.decaps(H(v['dk']), H(v['ct']))
        r = {'ek': ek.hex() == v['ek'], 'dk': dk.hex() == v['dk'], 'ct': ct.hex() == v['ct'],
             'ss': ss.hex() == v['ss'], 'decaps': ss2.hex() == v['ss']}
        for k, ok in r.items():
            tally[(k, ok)] += 1
        print('  ', v['name'], ' '.join(f"{k}={'MATCH' if ok else 'MISMATCH'}" for k, ok in r.items()))
    n = len(j['vectors'])
    print('   positive totals:', {k: f"{tally[(k, True)]}/{n}" for k in ['ek', 'dk', 'ct', 'ss', 'decaps']})
    shapes = collections.Counter(tuple(sorted(h)) for h in j['hostile'])
    print('   hostile entries:', len(j['hostile']), '| key shapes:', [(list(k), c) for k, c in shapes.items()])
    res = collections.Counter()
    for h in j['hostile']:
        exp = h.get('expected_shared_secret') or h.get('expected_ss') or h.get('ss')
        verdict = str(h.get('expected_verdict') or h.get('expected') or h.get('verdict') or '')[:60]
        if not h.get('dk') or h.get('ct') is None:
            res['not byte-executable'] += 1
            print('     ', h['name'], '| no dk/ct bytes in file |', verdict)
            continue
        try:
            out = K.decaps(H(h['dk']), H(h['ct'])).hex()
            note = 'decaps returned a secret'
        except Exception as e:  # length errors etc.
            out = None
            note = 'decaps raised ' + type(e).__name__
        if exp:
            ok = out == exp
            res['expected secret ' + ('MATCH' if ok else 'MISMATCH')] += 1
            print('     ', h['name'], '|', note, '| expected secret', 'MATCH' if ok else 'MISMATCH', '|', verdict)
        else:
            res['no expected secret; ' + note] += 1
            print('     ', h['name'], '|', note, '| no expected secret in file |', verdict)
    print('   hostile totals:', dict(res))


U = sys.argv[1]
run(U + '54691275-crypto_impl__mlkem768_ground_truth.fips203-corrected-20261030.json', ML_KEM_768, 'ML-KEM-768 corrected 2026-10-30')
run(U + 'de1cf348-mlkem1024__ground_truth.fips203-corrected-20261030.json', ML_KEM_1024, 'ML-KEM-1024 corrected 2026-10-30')
