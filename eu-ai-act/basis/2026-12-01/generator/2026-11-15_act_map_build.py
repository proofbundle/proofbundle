#!/usr/bin/env python3
# 2026-11-15 claude-fable-5-2. Builds the AI Act basis map from (1) the unit table produced by act_units.py,
# (2) the rule table below, (3) witness checks against a ProofBundle client build and a repository tree listing.
# Every unit of the consolidated text receives exactly one row; the script stops if any unit is left without a class.
# usage: act_map_build.py <units.tsv> <client.html> <repo_file_list.txt> <out_dir> [--conflicts]
import sys, re, json, hashlib, collections, os
units_path, client_path, repo_list_path, out_dir = sys.argv[1:5]
lines = open(units_path, encoding='utf-8').read().split('\n')
SRC_SHA = lines[0].split('=')[1]; hdr = lines[1].split('\t')
U = [dict(zip(hdr, l.split('\t'))) for l in lines[2:] if l]
client = open(client_path, encoding='utf-8', errors='replace').read(); CLIENT_SHA = hashlib.sha256(open(client_path, 'rb').read()).hexdigest()
repo_files = set(open(repo_list_path, encoding='utf-8').read().split('\n')); REPO_REF = next((l[2:] for l in open(repo_list_path) if l.startswith('# ')), '')

# ---------------------------------------------------------------- classes
OPERATOR_CLASSES = {'DUTY', 'PROHIBITION', 'REQUIREMENT', 'CONTENT', 'OPTION'}
# DUTY: an economic operator must do something.  PROHIBITION: must not.  REQUIREMENT: a property the high-risk system must have (binds the provider through Articles 8 and 16(a)).
# CONTENT: an annex item listing what a document, declaration or filing owed by an operator must contain.  OPTION: an operator may; conditions attach if it does.
# RULE: classification or presumption rule that decides which duties exist.  AUTHORITY: duties and powers of the Commission, AI Office, Board, Member States and authorities.
# NOTIFIED_BODY: notifying authorities, conformity assessment bodies, notified bodies.  RIGHT: rights of persons.  PENALTY, AMENDS_OTHER_ACT, TRANSITIONAL, EMPOWERMENT, SCOPE, DEFINITION, LIST.

A = lambda n: f'Article {n}'
D = {}  # container -> (class, addressees, guard, family)
def put(names, cls, addr='', guard='', fam=''):
    for n in names: D[n] = (cls, addr, guard, fam)
rng = lambda a, b: [A(i) for i in range(a, b + 1)]
put([A(1), A(2)], 'SCOPE'); put([A(3)], 'DEFINITION')
put([A(4)], 'DUTY', 'provider|deployer', 'AIS and (provider or deployer)', 'ORG')
put([A('4a')], 'OPTION', 'provider|deployer', 'HR and (provider or deployer) and bias_special_data', 'DOC')
put([A(5)], 'PROHIBITION', 'provider|deployer', 'AIS and (provider or deployer)', 'ABSTAIN')
put([A(6)], 'RULE'); put([A(7)], 'AUTHORITY')
put([A(8), A(9)], 'REQUIREMENT', 'provider', 'provider and HR', 'DOC')
put([A(10)], 'REQUIREMENT', 'provider', 'provider and HR and uses_training', 'DESIGN')
put([A(11)], 'DUTY', 'provider', 'provider and HR', 'DOC')
put([A(12)], 'REQUIREMENT', 'provider', 'provider and HR', 'LOG')
put([A(13)], 'REQUIREMENT', 'provider', 'provider and HR', 'DOC')
put([A(14), A(15)], 'REQUIREMENT', 'provider', 'provider and HR', 'DESIGN')
put([A(16), A(17), A(18)], 'DUTY', 'provider', 'provider and HR', 'DOC')
put([A(19)], 'DUTY', 'provider', 'provider and HR', 'LOG')
put([A(20)], 'DUTY', 'provider', 'provider and HR', 'ACT')
put([A(21)], 'DUTY', 'provider', 'provider and HR', 'COOP')
put([A(22)], 'DUTY', 'provider|authorised_rep', '(provider or authorised_rep) and HR and third_country', 'DOC')
put([A(23)], 'DUTY', 'importer', 'importer and HR', 'CONF')
put([A(24)], 'DUTY', 'distributor', 'distributor and HR', 'CONF')
put([A(25)], 'DUTY', 'provider|deployer|importer|distributor|product_manufacturer', 'HR and (provider or deployer or importer or distributor or product_manufacturer)', 'DOC')
put([A(26)], 'DUTY', 'deployer', 'deployer and HR', 'ORG')
put([A(27)], 'DUTY', 'deployer', 'deployer and HR and (PUBLIC or public_service or credit_or_insurance)', 'DOC')
put(rng(28, 39), 'NOTIFIED_BODY'); put([A(40), A(41), A(42)], 'AUTHORITY')
put([A(43)], 'DUTY', 'provider', 'provider and HR', 'CONF'); put([A(44), A(45)], 'NOTIFIED_BODY'); put([A(46)], 'AUTHORITY')
put([A(47), A(48)], 'DUTY', 'provider', 'provider and HR', 'CONF')
put([A(49)], 'DUTY', 'provider|authorised_rep|deployer', '(provider or authorised_rep or deployer) and (HR or HR3_exempt)', 'ACT')
put([A(50)], 'DUTY', 'provider|deployer', 'AIS and (provider or deployer)', 'NOTICE')
put([A(51)], 'RULE'); put([A(52)], 'AUTHORITY')
put([A(53)], 'DUTY', 'gpai_provider', 'gpai', 'DOC'); put([A(54)], 'DUTY', 'gpai_provider|authorised_rep', 'gpai and third_country', 'DOC')
put([A(55)], 'DUTY', 'gpai_provider', 'gpai and gpai_sr', 'DESIGN'); put([A(56)], 'AUTHORITY')
put([A(57), A(58), A(62)], 'AUTHORITY'); put([A(59)], 'OPTION', 'provider', 'sandbox', 'DOC')
put([A(60), A(61)], 'DUTY', 'provider', 'RWT and provider', 'DOC'); put([A('60a')], 'AUTHORITY'); put([A(63)], 'OPTION', 'provider', 'provider and HR and sme', 'DOC')
put(rng(64, 71), 'AUTHORITY')
put([A(72)], 'DUTY', 'provider', 'provider and HR', 'LOG'); put([A(73)], 'DUTY', 'provider', 'provider and HR', 'ACT')
put(rng(74, 84) + [A('75a'), A('75b'), A('75d')], 'AUTHORITY'); put([A('75c')], 'PENALTY')
put([A(85), A(87), A(94)], 'RIGHT'); put([A(86)], 'DUTY', 'deployer', 'deployer and HR and decision_on_person', 'NOTICE')
put(rng(88, 93), 'AUTHORITY'); put([A(95)], 'OPTION', 'provider|deployer', 'AIS and (provider or deployer) and not HR', 'DOC'); put([A(96)], 'AUTHORITY')
put([A(97), A(98)], 'EMPOWERMENT'); put([A(99), A(100), A(101)], 'PENALTY'); put(rng(102, 110), 'AMENDS_OTHER_ACT')
put([A(111), A(113)], 'TRANSITIONAL'); put([A(112)], 'AUTHORITY')
put(['ANNEX I', 'ANNEX II', 'ANNEX III', 'ANNEX X', 'ANNEX XIV'], 'LIST'); put(['ANNEX XIII'], 'RULE')
put(['ANNEX IV'], 'CONTENT', 'provider', 'provider and HR', 'DOC'); put(['ANNEX V', 'ANNEX VI'], 'CONTENT', 'provider', 'provider and HR', 'CONF')
put(['ANNEX VII'], 'CONTENT', 'provider', 'provider and HR and notified_body_route', 'CONF')
put(['ANNEX VIII'], 'CONTENT', 'provider|authorised_rep|deployer', '(provider or authorised_rep or deployer) and (HR or HR3_exempt)', 'ACT')
put(['ANNEX IX'], 'CONTENT', 'provider', 'RWT and provider', 'ACT'); put(['ANNEX XI', 'ANNEX XII'], 'CONTENT', 'gpai_provider', 'gpai', 'DOC')

# unit-level overrides: (regex on uid, class, addressees, guard, family). None keeps the article default for that field. Later entries win.
O = [
 (r'^Art 4\((2|3)\)', 'AUTHORITY', '', '', ''),
 (r'^Art 5\((2|3|4|5|6|7)\)', 'AUTHORITY', '', '', ''), (r'^Art 5\(8\)', 'SCOPE', '', '', ''),
 (r'^Art 6\(4\)', 'DUTY', 'provider', 'provider and HR3_exempt', 'DOC'), (r'^Art 6\((5|6|7|8)\)', 'AUTHORITY', '', '', ''),
 (r'^Art 11\(3\)', 'EMPOWERMENT', '', '', ''),
 (r'^Art 12\(3\)', None, None, 'provider and HR and BIO', None),
 (r'^Art 14\(5\)', None, None, 'provider and HR and BIO', None),
 (r'^Art 15\(2\)', 'AUTHORITY', '', '', ''),
 (r'^Art 16\(a\)', None, None, None, 'DESIGN'), (r'^Art 16\(b\)', None, None, None, 'NOTICE'), (r'^Art 16\(e\)', None, None, None, 'LOG'),
 (r'^Art 16\((f|g|h)\)', None, None, None, 'CONF'), (r'^Art 16\((i|j)\)', None, None, None, 'ACT'), (r'^Art 16\(k\)', None, None, None, 'COOP'), (r'^Art 16\(l\)', None, None, None, 'DESIGN'),
 (r'^Art 18\(2\)', 'AUTHORITY', '', '', ''), (r'^Art 18\(3\)', None, None, 'provider and HR and FIN', None), (r'^Art 19\(2\)', None, None, 'provider and HR and FIN', None),
 (r'^Art 21\(3\)', 'AUTHORITY', '', '', ''),
 (r'^Art 26\(6\)', None, None, None, 'LOG'), (r'^Art 26\((5|8|10)\)', None, None, None, 'ACT'), (r'^Art 26\((7|11)\)', None, None, None, 'NOTICE'), (r'^Art 26\(9\)', None, None, None, 'DOC'), (r'^Art 26\(12\)', None, None, None, 'COOP'),
 (r'^Art 26\(3\)', 'SCOPE', '', '', ''), (r'^Art 26\(8\)', None, None, 'deployer and HR and PUBLIC', None), (r'^Art 26\(10\)', None, None, 'deployer and HR and BIO', None),
 (r'^Art 27\(5\)', 'AUTHORITY', '', '', ''),
 (r'^Art 40\(1\)', 'RULE', '', '', ''), (r'^Art 41\(3\)', 'RULE', '', '', ''), (r'^Art 41\(5\)', 'DUTY', 'provider', 'provider and HR and deviates_from_common_specification', 'DOC'), (r'^Art 42', 'RULE', '', '', ''),
 (r'^Art 43\((5|6)\)', 'EMPOWERMENT', '', '', ''), (r'^Art 47\(5\)', 'EMPOWERMENT', '', '', ''),
 (r'^Art 49\(2\)', None, 'provider|authorised_rep', '(provider or authorised_rep) and HR3_exempt', None), (r'^Art 49\(3\)', None, 'deployer', 'deployer and HR and PUBLIC', None),
 (r'^Art 50\(1\)', None, 'provider', 'provider and T50_1', 'NOTICE'), (r'^Art 50\(2\)', None, 'provider', 'provider and T50_2', 'MARK'),
 (r'^Art 50\(3\)', None, 'deployer', 'deployer and T50_3', 'NOTICE'), (r'^Art 50\(4\)', None, 'deployer', 'deployer and T50_4a', 'NOTICE'),
 (r'^Art 50$', None, 'deployer', 'deployer and T50_4b', 'NOTICE'), (r'^Art 50\(5\)', None, None, '(provider and T50_1) or (deployer and (T50_3 or T50_4a or T50_4b))', 'NOTICE'),
 (r'^Art 50\(6\)', 'SCOPE', '', '', ''), (r'^Art 50\(7\)', 'AUTHORITY', '', '', ''),
 (r'^Art 52\(1\)', 'DUTY', 'gpai_provider', 'gpai and meets_systemic_threshold', 'ACT'),
 (r'^Art 53\(1\)\(c\)', None, None, None, 'DOC'), (r'^Art 53\(3\)', None, None, None, 'COOP'), (r'^Art 53\(4\)', 'OPTION', 'gpai_provider', 'gpai', 'DOC'), (r'^Art 53\((5|6|7)\)', 'AUTHORITY', '', '', ''),
 (r'^Art 55\(1\)\(c\)', None, None, None, 'ACT'), (r'^Art 55\(2\)', 'OPTION', 'gpai_provider', 'gpai and gpai_sr', 'DOC'), (r'^Art 55\(3\)', 'AUTHORITY', '', '', ''),
 (r'^Art 72\(3\)', 'AUTHORITY', '', '', ''), (r'^Art 73\((7|8|9|10|11)\)', 'AUTHORITY', '', '', ''),
 (r'^Art 79\(2\) ¶', 'DUTY', 'operator', 'AIS and risk_notified', 'ACT'), (r'^Art 82\(2\)', 'DUTY', 'provider|operator', 'AIS and risk_notified', 'ACT'),
 (r'^Art 111\(3\)', 'DUTY', 'gpai_provider', 'gpai and placed_before_20250802', 'DOC'), (r'^Art 111\(4\)', 'DUTY', 'provider', 'provider and T50_2 and placed_before_20260802', 'MARK'),
]
EXTRA = []  # filled from --overrides file when present
ovf = os.path.join(os.path.dirname(os.path.abspath(__file__)), '2026-11-15_act_map_overrides.tsv')
if os.path.exists(ovf):
    for l in open(ovf, encoding='utf-8'):
        if l.strip() and not l.startswith('#'):
            p = l.rstrip('\n').split('\t'); EXTRA.append((p[0], *[None if x == '=' else x for x in p[1:5]]))

AUTH_ROLES = {'notified_body', 'notifying_authority', 'cab', 'msa', 'nca', 'member_state', 'commission', 'ai_office', 'board', 'panel', 'edps'}
ROLES = [('gpai_provider', r'providers? of (?:a |the )?general-purpose AI models?'), ('provider', r'\bproviders?\b'), ('deployer', r'\bdeployers?\b'), ('importer', r'\bimporters?\b'), ('distributor', r'\bdistributors?\b'), ('authorised_rep', r'authorised representatives?'), ('product_manufacturer', r'product manufacturers?'), ('operator', r'\boperators?\b'), ('notified_body', r'notified bod(?:y|ies)'), ('notifying_authority', r'notifying authorit'), ('cab', r'conformity assessment bod'), ('msa', r'market surveillance authorit'), ('nca', r'competent authorit'), ('member_state', r'Member States?'), ('commission', r'\b[Tt]he Commission\b'), ('ai_office', r'AI Office'), ('board', r'\bthe Board\b'), ('panel', r'scientific panel'), ('edps', r'European Data Protection Supervisor')]
def auto(t):
    m = re.search(r'\b(shall not|shall be prohibited|shall|must|may)\b', t)
    mod = {'shall not': 'shall not', 'shall be prohibited': 'shall not', 'shall': 'shall', 'must': 'shall', 'may': 'may'}.get(m.group(1), '') if m else ''
    pre = t[:m.start()] if m else ''
    rs = [n for n, p in ROLES if re.search(p, pre)]
    if 'gpai_provider' in rs and 'provider' in rs: rs.remove('provider')
    return mod, rs

def applies_from(u):
    c, uid, m1 = u['container'], u['uid'], u['marker'] == 'M1'
    n = re.match(r'Article (\d+)', c); n = int(n.group(1)) if n else None
    late = lambda d: max(d, '2026-07-27') if m1 else d
    if n is None: return ''
    if n <= 4: return late('2025-02-02')
    if n == 5: return '2026-12-02' if re.match(r'^Art 5\((1\)\((ba|bb)\)|1a\)|1b\))', uid) else '2025-02-02'
    if 6 <= n <= 27: return '2026-08-02' if uid.startswith('Art 6(5)') else '2027-12-02 (Annex III) / 2028-08-02 (Annex I)'
    if 28 <= n <= 39: return late('2025-08-02')
    if 51 <= n <= 56 or 64 <= n <= 70 or n == 78 or n in (99, 100): return late('2025-08-02')
    if 102 <= n <= 110: return '2026-07-27'
    if uid.startswith('Art 111(4)'): return '2026-12-02 (deadline)'
    if uid.startswith('Art 111(3)'): return '2027-08-02 (deadline)'
    return late('2026-08-02')

# ---------------------------------------------------------------- witnesses, read from the client build and the repository listing
def has(p): return re.search(p, client) is not None
W = {
 'seal':       {'what': 'sealed bundle: per-chunk digests, Merkle root, signature, verified by verify_bundle', 'found': has(r'function seal_core\(') and has(r'async function verify_bundle\(')},
 'chain':      {'what': 'sequence and previous-record link in sealed records', 'found': has(r'prev_hash|"prev"|\bprev\b\s*:') and has(r'\bseq\b')},
 'anchor':     {'what': 'OpenTimestamps anchoring of a digest', 'found': has(r'opentimestamps|OpenTimestamps')},
 'a50':        {'what': 'PB-EUAIA-A50-1 marking manifest with salted content commitment and signature', 'found': has(r"schema: 'PB-EUAIA-A50-1'") and has(r'function pb_a50_check\(')},
 'disclosure': {'what': 'selective disclosure of parts of a sealed record', 'found': has(r'function pb_disclosure_seal\(|pb_disclosure_present')},
 'cert':       {'what': 'PB-COMPLIANCE-CERT-1 certificate verifier (no issuer in the build)', 'found': has(r'PB-COMPLIANCE-CERT-1')},
 'control_map':{'what': 'embedded clause-to-evidence control map (rows present, evidence set empty)', 'found': has(r'id="euaia-control-map-v6"')},
 'aibom':      {'what': 'AIBOM record for a model or agent identity', 'found': has(r'crypto/aibom\.mjs')},
}
FIELD = {  # binding fields a record must carry; found = the name occurs as an emitted key in the client source
 f: has(r"[\{,\s]" + re.escape(f) + r"\s*:") for f in ['legal_ref', 'regulation', 'event_class', 'retention_until', 'retention_class', 'doc_version', 'signer', 'signed_at', 'system_version', 'model_version', 'ai_generated', 'content_commitment', 'carrier', 'recipient_class', 'notice_digest', 'authority', 'filed_at', 'declaration_sha256', 'metric_id', 'metric_value', 'threshold', 'request_ref', 'screening_result', 'provider', 'actor', 'access_ref']}
FAM = {  # family -> (record a customer would produce, witness keys that must all be found, binding fields that must all be emitted, what is necessary)
 'DOC':     ('sealed, versioned copy of the document', ['seal', 'chain', 'anchor'], ['legal_ref', 'doc_version', 'retention_until', 'signer'], 'a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer'),
 'LOG':     ('append-only signed event stream', ['seal', 'chain', 'anchor'], ['event_class', 'system_version', 'retention_until', 'actor'], 'an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances'),
 'MARK':    ('PB-EUAIA-A50-1 marking manifest', ['a50'], ['regulation', 'ai_generated', 'content_commitment', 'provider', 'model_version', 'carrier'], 'a carrier that puts or references the mark in the output itself, a lookup path from content to manifest, a refusal to sign with placeholder provider or system names, and a registered provider key'),
 'NOTICE':  ('signed record that a notice was shown', [], ['legal_ref', 'recipient_class', 'notice_digest'], 'a notice record type; none exists'),
 'ACT':     ('sealed copy of the filing and of the acknowledgement', ['seal', 'anchor'], ['legal_ref', 'authority', 'filed_at'], 'fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties'),
 'CONF':    ('sealed declaration or certificate, checked by the certificate verifier', ['seal', 'cert'], ['declaration_sha256', 'signer', 'legal_ref'], 'a declaration record signed by a named natural person; the certificate verifier has no issuer side'),
 'ORG':     ('attestation signed by a named natural person', [], ['signer', 'legal_ref'], 'a person-signature record type distinct from agent and recorder keys'),
 'DESIGN':  ('sealed test report carrying its metrics', ['seal', 'anchor'], ['metric_id', 'metric_value', 'threshold', 'signer'], 'metric fields in the sealed report and a named signer for the report'),
 'COOP':    ('selective-disclosure export checkable offline', ['seal', 'disclosure'], ['request_ref'], 'a field tying the export to the authority request it answers'),
 'ABSTAIN': ('signed screening record against the prohibited practices', [], ['legal_ref', 'screening_result', 'signer'], 'a screening record type; none exists'),
}
def sigma(fam):
    rec, ws, fs, need = FAM[fam]
    sat = bool(ws) and all(W[w]['found'] for w in ws); bind = all(FIELD.get(f, False) for f in fs)
    return ('COVERED' if sat and bind else 'PARTIAL' if sat or bind else 'OPEN'), sat, bind, [f for f in fs if not FIELD.get(f, False)]

# ---------------------------------------------------------------- classify
rows = []; unclassified = []
for u in U:
    base = D.get(u['container'])
    if base is None: unclassified.append(u['uid']); continue
    cls, addr, guard, fam = base
    for pat, c2, a2, g2, f2 in O + EXTRA:
        if re.search(pat, u['uid']):
            cls = cls if c2 is None else c2; addr = addr if a2 is None else a2; guard = guard if g2 is None else g2; fam = fam if f2 is None else f2
    if cls not in OPERATOR_CLASSES: addr, guard, fam = addr if cls in ('RIGHT',) else '', '', ''
    mod, roles = auto(u.get('text', '')) if 'text' in u else ('', [])
    r = {'uid': u['uid'], 'container': u['container'], 'heading': u['heading'], 'chapter': u['chapter'], 'section': u['section'], 'kind': u['kind'], 'amended_by_2026_1744': u['marker'] == 'M1', 'words': int(u['words']), 'text_sha256': u['text_sha256'],
         'class': cls, 'addressee': addr, 'guard': guard, 'family': fam, 'modal': mod, 'roles_before_modal': roles, 'applies_from': applies_from(u)}
    if cls in OPERATOR_CLASSES:
        st, sat, bind, missing = sigma(fam); r.update({'instrument_record': FAM[fam][0], 'instrument_status': st, 'record_type_present': sat, 'binding_fields_present': bind, 'fields_missing': missing, 'necessary': FAM[fam][3]})
    rows.append(r)
if unclassified: sys.exit('STOP units without a class: ' + ', '.join(unclassified[:20]))
assert len(rows) == len(U)

if '--conflicts' in sys.argv:
    txt = {u['uid']: u.get('text', '') for u in U}; n = 0
    for r in rows:
        rs = set(r['roles_before_modal']); op = r['class'] in OPERATOR_CLASSES
        flag = (op and rs and rs <= AUTH_ROLES and r['modal'] in ('shall', 'may')) or ((not op) and r['class'] in ('AUTHORITY', 'NOTIFIED_BODY', 'RULE', 'TRANSITIONAL') and r['modal'] in ('shall', 'shall not') and rs and not (rs & AUTH_ROLES) and rs & {'provider', 'deployer', 'importer', 'distributor', 'authorised_rep', 'operator', 'gpai_provider', 'product_manufacturer'})
        if flag: n += 1; print(f"{r['uid']} | {r['class']} | {r['modal']} | {','.join(r['roles_before_modal'])} | {' '.join(txt[r['uid']].split()[:15])}")
    print('conflict candidates:', n); sys.exit(0)

# ---------------------------------------------------------------- scenarios: evaluate every guard under a fact assignment
FACTS = sorted(set(re.findall(r'[A-Za-z_][A-Za-z_0-9]*', ' '.join(r['guard'] for r in rows))) - {'and', 'or', 'not'})
SCEN = collections.OrderedDict([
 ('S0', ('the sealing and verification client as built: it contains no model and performs no inference', {})),
 ('S1', ('an agent-lane client offered in the Union by its maker: an AI system that talks to people and generates text, also used by its maker', {'AIS': 1, 'provider': 1, 'deployer': 1, 'T50_1': 1, 'T50_2': 1})),
 ('S2', ('a customer that is the provider of an Annex III high-risk system trained on data, assessed by internal control', {'AIS': 1, 'provider': 1, 'HR': 1, 'uses_training': 1})),
 ('S3', ('a customer that deploys that high-risk system and takes decisions on persons with it', {'AIS': 1, 'deployer': 1, 'HR': 1, 'decision_on_person': 1})),
 ('S4', ('a customer that provides a general-purpose AI model without systemic risk', {'gpai': 1})),
 ('S5', ('a customer that provides a generative system placed on the market before 2 August 2026', {'AIS': 1, 'provider': 1, 'T50_2': 1, 'placed_before_20260802': 1})),
])
def holds(guard, f):
    if not guard: return False
    return bool(eval(guard, {'__builtins__': {}}, {k: bool(f.get(k, 0)) for k in FACTS}))
scen_out = {}
for k, (desc, f) in SCEN.items():
    sel = [r for r in rows if r['class'] in OPERATOR_CLASSES and holds(r['guard'], f)]
    scen_out[k] = {'description': desc, 'facts_true': sorted(f), 'units': len(sel), 'by_class': dict(collections.Counter(r['class'] for r in sel)), 'by_family': dict(collections.Counter(r['family'] for r in sel)), 'by_instrument_status': dict(collections.Counter(r['instrument_status'] for r in sel)), 'articles': sorted(set(r['container'] for r in sel), key=lambda c: (c.startswith('ANNEX'), int(re.sub(r'\D', '', c) or 0) if not c.startswith('ANNEX') else 0, c))}
    for r in sel: r.setdefault('in_scenarios', []).append(k)

# dependency order over articles (o presupposes o'), checked acyclic
DEP = {'Article 11': ['Article 9', 'Article 10', 'Article 12', 'Article 13', 'Article 14', 'Article 15', 'Article 72'], 'Article 13': ['Article 9', 'Article 14', 'Article 15', 'Article 12'], 'Article 9': ['Article 6'], 'Article 15': ['Article 9'], 'Article 14': ['Article 9'],
       'Article 17': ['Article 9', 'Article 10', 'Article 72', 'Article 73'], 'Article 18': ['Article 11', 'Article 17', 'Article 47'], 'Article 19': ['Article 12'], 'Article 26': ['Article 13', 'Article 12'], 'Article 72': ['Article 12'], 'Article 73': ['Article 72'],
       'Article 43': ['Article 9', 'Article 10', 'Article 11', 'Article 12', 'Article 13', 'Article 14', 'Article 15', 'Article 17'], 'Article 47': ['Article 43'], 'Article 48': ['Article 47'], 'Article 49': ['Article 47'], 'Article 16': ['Article 43', 'Article 47', 'Article 48', 'Article 49', 'Article 17', 'Article 18', 'Article 19'], 'Article 27': ['Article 13'], 'Article 86': ['Article 26'], 'Article 20': ['Article 72'], 'Article 21': ['Article 18', 'Article 19']}
order = []; state = {}
def visit(a, stack=()):
    if state.get(a) == 2: return
    if state.get(a) == 1: sys.exit('STOP dependency cycle: ' + ' -> '.join(stack + (a,)))
    state[a] = 1
    for b in DEP.get(a, []): visit(b, stack + (a,))
    state[a] = 2; order.append(a)
for a in DEP: visit(a)

os.makedirs(out_dir, exist_ok=True)
counts = {'units': len(rows), 'by_class': dict(collections.Counter(r['class'] for r in rows)), 'operator_units': sum(1 for r in rows if r['class'] in OPERATOR_CLASSES),
          'operator_by_family': dict(collections.Counter(r['family'] for r in rows if r['class'] in OPERATOR_CLASSES)), 'operator_by_instrument_status': dict(collections.Counter(r['instrument_status'] for r in rows if r['class'] in OPERATOR_CLASSES)),
          'operator_by_addressee': dict(collections.Counter(r['addressee'] for r in rows if r['class'] in OPERATOR_CLASSES)), 'amended_units': sum(1 for r in rows if r['amended_by_2026_1744'])}
assert sum(counts['by_class'].values()) == len(U)
meta = {'schema': 'PB-AI-ACT-BASIS-1', 'built_by': 'claude-fable-5-2 (lane fable-20261115-catchup)', 'source': {'consolidated_xhtml_sha256': SRC_SHA, 'celex': '02024R1689-20260727', 'note': 'consolidated text, a documentation tool without legal effect; the authentic texts are OJ L 2024/1689 and OJ L 2026/1744'},
        'client_sha256': CLIENT_SHA, 'repository_ref': REPO_REF, 'facts': FACTS, 'witnesses': W, 'binding_fields_emitted': {k: v for k, v in FIELD.items()}, 'families': {k: {'record': v[0], 'record_witnesses': v[1], 'binding_fields': v[2], 'necessary': v[3], 'status': sigma(k)[0]} for k, v in FAM.items()},
        'counts': counts, 'scenarios': scen_out, 'dependency_order': order, 'dependencies': DEP}
json.dump({'meta': meta, 'rows': [{k: v for k, v in r.items() if k != 'roles_before_modal'} for r in rows]}, open(os.path.join(out_dir, 'AI_ACT_BASIS.json'), 'w'), indent=1, ensure_ascii=False)
print(json.dumps({'counts': counts, 'witnesses': {k: v['found'] for k, v in W.items()}, 'fields_emitted': [k for k, v in FIELD.items() if v], 'family_status': {k: sigma(k)[0] for k in FAM}, 'scenarios': {k: (v['units'], v['by_instrument_status']) for k, v in scen_out.items()}, 'facts': FACTS}, indent=1)[:3800])
