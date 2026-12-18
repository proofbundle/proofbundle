#!/usr/bin/env python3
"""File the uploaded evidence into the repository's directories. usage: build_dirs.py REPO UPLOADS UNZIPPED OLD_SCRATCH WORK
Every file is identified by SHA-256. A file already in the repository is not copied again. A file that carries a
private path, an account name, an email address or key material is not copied; it is listed by hash only."""
import sys, os, re, json, hashlib, shutil, collections
REPO, U, Z, O, W = sys.argv[1:6]
def rd(f): return [l.rstrip('\n').split('  ', 1) for l in open(os.path.join(W, f), errors='replace')]
repo = {}
for h, p in rd('repo.sha256'): repo.setdefault(h, []).append(p)
scan = {r['sha256']: r for r in json.load(open(os.path.join(W, 'new_scan.json')))}
files = {}  # hash -> list of (origin, relpath, abspath)
for h, p in rd('uploads.sha256'): files.setdefault(h, []).append(('upload', p[2:][9:], os.path.join(U, p[2:])))
for h, p in rd('unzipped.sha256'):
    rel = re.sub(r'__inner', '', p[2:]); top, _, rest = rel.partition('/'); top = re.sub(r'__[0-9a-f]{12}$', '', top)
    files.setdefault(h, []).append(('archive:' + top, rest, os.path.join(Z, p[2:])))
A = 'archive/crypto-verification_2026-07_2026-09/'
COUNCIL = {'EVIDENCE-council-r1.md', 'EVIDENCE-council-r2.md', 'EVIDENCE-council-r3-halt.md', 'evidence-01.txt', 'evidence-02-04.txt', 'evidence-E03-remediation.txt', 'experiment-01.sh', 'experiment-02-04.sh', 'e02.out', 'planted.out', 'restore.out'}
def dest(h, entries):
    """Return (path, None) to add, or (None, reason) to hold back or skip."""
    s = scan.get(h, {}); hits = s.get('hits', {})
    origins = [e[0] for e in entries]
    if any('full-provenance' in o for o in origins): return None, 'private: session provenance (transcripts, device listings, private paths)'
    name = entries[0][1]; base = os.path.basename(name)
    if hits: return None, 'private: contains ' + ', '.join(sorted(hits))
    if re.search(r'\.(jpe?g|png)$', base, re.I): return None, 'private: photograph or screenshot'
    if base.startswith('conformance_teams__'): return None, 'private: disk inventory page (set is incomplete)'
    if re.search(r'\.(zip|tar\.gz|tgz)$', base, re.I): return None, 'archive container: its members are filed individually'
    if base.endswith('.olean'): return None, 'build output'
    for o, rel, _ in entries:
        if o == 'archive:2026-08-21_crypto_verification_artifacts_curated_v0': return A + 'curated_2026-08-21_v0.3.0/' + rel, None
    for o, rel, _ in entries:
        if o == 'archive:2026-08-21_crypto_verification_artifacts_curated': return A + 'curated_2026-08-21/original-zip-members/' + rel, None
        if o == 'archive:2026-08_lean_crypto': return A + 'lean/2026-08_lean-crypto-zip/' + rel, None
        if o == 'archive:ATOMIC_SHARDS': return A + 'curated_2026-08-21/atomic-shards-zip/' + rel, None
        if o in ('archive:2026-08-13_crypto_verification_compat2_results', 'archive:2026-08-15_mlkem768_forensic_closure'): return A + 'packages/' + o.split(':')[1] + '_upload/' + rel, None
    m = re.match(r'(.+)__internalProjection\.json$', base)
    if m: return f'vectors/nist-acvp/{m.group(1)}/internalProjection.json', None
    m = re.match(r'mlkem(512|768|1024)__ground_truth\.fips203-corrected-20261030\.json$', base)
    if m: return f'vectors/ml-kem-{m.group(1)}/ground-truth_fips203-corrected_2026-10-30' + ('' if m.group(1) != '768' else '.per-parameter-set-run') + '.json', None
    if base.startswith('regen_ground_truth'): return 'vectors/ml-kem-generator/' + base, None
    if base.startswith('conformance_1_0_0.json.gz') or base == 'conformance_1_0_0.results.json': return 'conformance/pb-1.0.0/' + base, None
    if base == 'conformance_1_0_0.json': return None, 'uncompressed copy of conformance_1_0_0.json.gz'
    if base in COUNCIL: return 'reports/2026-11_council-fault-injection/' + base, None
    if base in ('acvp_results.txt', 'mldsa_pfp_neg.mjs', 'ui_seal_pasted_mldsa.mjs'): return 'reports/2026-11_acvp-client-run/' + base, None
    if base == 'ecdh.mjs': return f'reports/2026-11_module-snapshots/ecdh__{h[:8]}.mjs', None
    return 'reports/2026-12-04_unsorted-uploads/' + base, None
rows, added, taken = [], 0, {}
for h, entries in sorted(files.items(), key=lambda kv: kv[1][0][1]):
    size = os.path.getsize(entries[0][2]); names = sorted({e[0] + ' :: ' + e[1] for e in entries})
    if h in repo: rows.append((h, size, 'already in repository', repo[h][0], names)); continue
    d, why = dest(h, entries)
    if d is None: rows.append((h, size, 'held back' if why.startswith('private') else 'not filed', why, names)); continue
    if d in taken and taken[d] != h: root, ext = os.path.splitext(d); d = f'{root}__{h[:8]}{ext}'
    full = os.path.join(REPO, d)
    if os.path.exists(full) and hashlib.sha256(open(full, 'rb').read()).hexdigest() != h: root, ext = os.path.splitext(d); d = f'{root}__{h[:8]}{ext}'; full = os.path.join(REPO, d)
    taken[d] = h; os.makedirs(os.path.dirname(full), exist_ok=True); shutil.copyfile(entries[0][2], full); added += 1
    rows.append((h, size, 'added', d, names))
out = os.path.join(REPO, 'archive/INTAKE_2026-12-04'); os.makedirs(out, exist_ok=True)
with open(os.path.join(out, 'MANIFEST.tsv'), 'w') as f:
    f.write('sha256\tbytes\tstatus\trepository_path_or_reason\treceived_as\n')
    for h, size, st, where, names in rows:
        private = st == 'held back'
        shown = ' | '.join(n.split(' :: ')[0] + (' :: ' + os.path.basename(n.split(' :: ')[1]) if not private or 'provenance' in n else ' :: (name withheld)') for n in names[:4]) + (f' | +{len(names)-4} more' if len(names) > 4 else '')
        f.write(f'{h}\t{size}\t{st}\t{where}\t{shown}\n')
c = collections.Counter(r[2] for r in rows); print(dict(c)); print('copied', added)
json.dump({'counts': c, 'bytes': {k: sum(r[1] for r in rows if r[2] == k) for k in c}, 'why': collections.Counter(r[3] for r in rows if r[2] in ('held back', 'not filed'))}, open(os.path.join(W, 'summary.json'), 'w'), indent=1)
