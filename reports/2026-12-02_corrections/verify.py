#!/usr/bin/env python3
"""Check CORRECTIONS.jsonl against the bytes it refers to.

usage: python3 verify.py CORRECTIONS.jsonl DIR [DIR ...]

Files are found by SHA-256, not by name. For every quoted line the script reports
MATCH (the file with that hash has exactly that text on that line), MISMATCH, or
ABSENT (no file with that hash was found). It exits 0 only if nothing is MISMATCH
or ABSENT. Entries marked "external" are not re-run here and are reported as such.
Standard library only.
"""
import hashlib, json, os, re, sys

if len(sys.argv) < 3:
    sys.exit(__doc__)

index = {}
for root in sys.argv[2:]:
    for d, _, names in os.walk(root):
        for n in names:
            p = os.path.join(d, n)
            try:
                with open(p, 'rb') as fh:
                    index.setdefault(hashlib.sha256(fh.read()).hexdigest(), p)
            except OSError:
                pass

counts = {'MATCH': 0, 'MISMATCH': 0, 'ABSENT': 0, 'NOT RE-RUN': 0}


def report(entry_id, status, detail):
    counts[status] += 1
    print(f'{status:<10} {entry_id:<5} {detail}')


def load(ref):
    p = index.get(ref['sha256'])
    return open(p, 'rb').read() if p else None


def max_depth(b):
    depth = mx = 0
    in_str = esc = False
    for c in b:
        if in_str:
            if esc:
                esc = False
            elif c == 92:
                esc = True
            elif c == 34:
                in_str = False
        elif c == 34:
            in_str = True
        elif c in (123, 91):
            depth += 1
            mx = max(mx, depth)
        elif c in (125, 93):
            depth -= 1
    return mx


def check(entry_id, item):
    ref = item['file']
    tag = f"{ref['name']} [{ref['sha256'][:12]}]"
    data = load(ref)
    if data is None:
        return report(entry_id, 'ABSENT', f'{tag}: no file with this SHA-256 in the given directories')
    if len(data) != ref['bytes']:
        return report(entry_id, 'MISMATCH', f"{tag}: {len(data)} bytes, record says {ref['bytes']}")
    kind = item.get('check', 'line')
    if kind == 'line':
        lines = data.decode('utf8').split('\n')
        got = lines[item['line'] - 1] if item['line'] <= len(lines) else None
        ok = got == item['text']
        return report(entry_id, 'MATCH' if ok else 'MISMATCH', f"{tag} line {item['line']}" + ('' if ok else f': file has {got!r}'))
    if kind == 'json_count':
        key = item['where'].split()[-1]
        n = sum(1 for v in json.loads(data) if key in v)
        return report(entry_id, 'MATCH' if n == item['expect'] else 'MISMATCH', f"{tag} {item['where']}: {n} (record says {item['expect']})")
    if kind == 'json_hostile':
        hit = [h for h in json.loads(data)['hostile'] if h['name'] == item['name']]
        ok = bool(hit) and all(hit[0].get(k) == v for k, v in item['fields'].items())
        return report(entry_id, 'MATCH' if ok else 'MISMATCH', f"{tag} hostile case {item['name']}: {len(item['fields'])} quoted fields")
    if kind == 'json_max_depth':
        d = max_depth(data)
        return report(entry_id, 'MATCH' if d == item['expect'] else 'MISMATCH', f"{tag} maximum nesting depth {d} (record says {item['expect']})")
    if kind == 'sha256_quoted_in':
        ok = item['in']['text'].startswith(ref['sha256'])
        check(entry_id, item['in'])
        return report(entry_id, 'MATCH' if ok else 'MISMATCH', f'{tag}: its SHA-256 is the one quoted on that line')
    if kind == 'sha256_vectors':
        v = json.loads(data)
        pos = [x for x in v if 'expected_digest_hex' in x]
        neg = [x for x in v if 'claimed_digest_hex' in x]
        h = lambda x: hashlib.sha256(bytes.fromhex(x['input_hex'])).hexdigest()
        ok = all(h(x) == x['expected_digest_hex'] for x in pos) and all(h(x) == x['recomputed_digest_hex'] != x['claimed_digest_hex'] for x in neg)
        return report(entry_id, 'MATCH' if ok else 'MISMATCH', f'{tag}: {len(pos)} expected digests and {len(neg)} mismatch cases recomputed with hashlib')
    if kind == 'e02_lines':
        vec = load(item['vectors'])
        if vec is None:
            return report(entry_id, 'ABSENT', f"{item['vectors']['name']}: needed for this check")
        true = {x['label']: x['expected_digest_hex'] for x in json.loads(vec) if 'expected_digest_hex' in x}
        rows = re.findall(r'sha-256\.json/(\S+): recomputed (\w+) != recorded (\w+)', data.decode('utf8'))
        ok = len(rows) == 9 and all(rec == true[l] and got == format(int(rec[:2], 16) ^ 1, '02x') + rec[2:] for l, got, rec in rows)
        return report(entry_id, 'MATCH' if ok else 'MISMATCH', f'{tag}: {len(rows)} failure lines, each the true digest with bit 0 of byte 0 flipped')
    if kind == 'external':
        return report(entry_id, 'NOT RE-RUN', f"{tag}: file present; result came from {item['tool']} and is not recomputed by this script")
    report(entry_id, 'MISMATCH', f'{tag}: unknown check {kind}')


with open(sys.argv[1], encoding='utf8') as fh:
    for line in fh:
        r = json.loads(line)
        rid = r.get('id')
        if not rid or rid.startswith('N-'):
            continue
        if 'claim' in r:
            check(rid, r['claim'])
            for b in r.get('basis', []):
                check(rid, b)
        if 'check' in r:
            check(rid, r['check'])

print('\n' + ', '.join(f'{k}: {v}' for k, v in counts.items()))
sys.exit(1 if counts['MISMATCH'] or counts['ABSENT'] else 0)
