#!/usr/bin/env python3
# 2026-12-01 claude-opus-5-5 (lane swarm-actbasis). Renders AI_ACT_BASIS.md from AI_ACT_BASIS.json, field for field.
# The 2026-11-15 generator (act_map_build.py, sha256 50fef187...13ed4) writes only AI_ACT_BASIS.json; no .md writer existed on
# 2026-11-16 (continuation prompt section 5.5: "AI_ACT_BASIS.md is not yet written"). This renderer adds nothing that is not in
# the JSON: every number, class, guard and status below is read from it. No text of the Act is reproduced; units are cited by
# id and text sha256.
# usage: python3 -I this.py <AI_ACT_BASIS.json> <out.md>
import sys, json, hashlib, os
src, dst = sys.argv[1], sys.argv[2]
if os.path.exists(dst): sys.exit('STOP ' + dst + ' exists')
raw = open(src, 'rb').read(); d = json.loads(raw); m = d['meta']; R = d['rows']
esc = lambda s: str(s).replace('|', '\\|').replace('\n', ' ').strip()
o = []; w = o.append
w('# AI Act basis (PB-AI-ACT-BASIS-1)\n')
w(f"Rendered from `AI_ACT_BASIS.json` (sha256 `{hashlib.sha256(raw).hexdigest()}`, {len(raw)} bytes). The JSON was produced by the 2026-11-15 generator ({esc(m['built_by'])}), re-run on 2026-12-01 against byte-identical inputs.\n")
w('## Source\n')
w('| field | value |\n|---|---|')
w(f"| CELEX | {m['source']['celex']} |"); w(f"| consolidated XHTML sha256 | `{m['source']['consolidated_xhtml_sha256']}` |")
w(f"| fetch | `curl -L -H 'Accept: application/xhtml+xml' -H 'Accept-Language: eng' https://publications.europa.eu/resource/celex/02024R1689-20260727` |")
w(f"| note | {esc(m['source']['note'])} |"); w(f"| client build sha256 (witness checks) | `{m['client_sha256']}` |"); w(f"| repository ref | {esc(m['repository_ref'])} |\n")
w('## Model\n')
w('U is the set of text units of the consolidated text (one row per text-bearing leaf block of an article or annex). Each u in U receives exactly one class c(u); the builder stops if any unit has none. For c(u) in the operator classes {DUTY, PROHIBITION, REQUIREMENT, CONTENT, OPTION} the row also carries an addressee a(u), a guard g(u), a propositional formula over the finite fact set F, and an evidence family f(u). A scenario S is an assignment F to {0,1}; u binds in S when c(u) is an operator class and g(u) evaluates true under S. For a family f with record witnesses W_f and binding fields B_f: sat(f) holds when W_f is non-empty and every witness is found in the client source; bind(f) holds when every field in B_f is emitted as a key in the client source; status(f) = COVERED if sat and bind, PARTIAL if exactly one holds, OPEN otherwise. Every operator row inherits the status of its family. The dependency relation over articles is checked acyclic and given below in topological order.\n')
w(f"F ({len(m['facts'])} facts): " + ', '.join(f'`{x}`' for x in m['facts']) + '\n')
c = m['counts']
w('## Counts\n')
w(f"Units: {c['units']}. Operator-facing units: {c['operator_units']}. Units amended by Regulation (EU) 2026/1744: {c['amended_units']}.\n")
for k, title in (('by_class', 'class'), ('operator_by_family', 'family (operator units)'), ('operator_by_instrument_status', 'status (operator units)'), ('operator_by_addressee', 'addressee (operator units)')):
    w(f'| {title} | units |\n|---|---|'); [w(f'| {esc(a)} | {n} |') for a, n in c[k].items()]; w('')
w('## Families\n')
w('| family | record | record witnesses | binding fields | status | what is necessary |\n|---|---|---|---|---|---|')
for k, v in m['families'].items(): w(f"| {k} | {esc(v['record'])} | {', '.join(v['record_witnesses'])} | {', '.join(v['binding_fields'])} | {v['status']} | {esc(v['necessary'])} |")
w('\n| witness | found in client | what |\n|---|---|---|')
for k, v in m['witnesses'].items(): w(f"| {k} | {v['found']} | {esc(v['what'])} |")
w('\n| binding field | emitted in client |\n|---|---|')
for k, v in m['binding_fields_emitted'].items(): w(f'| {k} | {v} |')
w('\n## Scenarios\n')
for k, s in m['scenarios'].items():
    w(f"### {k}\n\n{esc(s['description'])}. Facts true: {', '.join(s['facts_true']) or 'none'}. Binding units: {s['units']}.\n")
    for f in ('by_class', 'by_family', 'by_instrument_status'): w(f"{f}: " + (', '.join(f'{a} {n}' for a, n in s[f].items()) or 'none') + '.\n')
    w('Articles and annexes: ' + (', '.join(s['articles']) or 'none') + '.\n')
w('## Dependency order\n')
w(' → '.join(m['dependency_order']) + '\n')
w('| article | presupposes |\n|---|---|'); [w(f"| {a} | {', '.join(b)} |") for a, b in m['dependencies'].items()]; w('')
w(f'## Units ({len(R)})\n')
w('| uid | container | kind | class | addressee | guard | family | status | applies from | amended | words | scenarios | text sha256 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for r in R:
    w('| ' + ' | '.join(esc(x) for x in [r['uid'], r['container'], r['kind'], r['class'], r['addressee'], r['guard'], r['family'], r.get('instrument_status', ''), r['applies_from'], 'yes' if r['amended_by_2026_1744'] else '', r['words'], ','.join(r.get('in_scenarios', [])), r['text_sha256']]) + ' |')
w('\n## Operator units: record and what is necessary\n')
w('| uid | record | fields missing | what is necessary |\n|---|---|---|---|')
for r in R:
    if 'instrument_record' in r: w(f"| {esc(r['uid'])} | {esc(r['instrument_record'])} | {', '.join(r['fields_missing'])} | {esc(r['necessary'])} |")
w('\nProofBundle produces evidence records and verifies them. This basis does not certify legal compliance.\n')
w('Rendering note: the 2026-11-15 generator writes only the JSON. This Markdown was rendered from it on 2026-12-01 by claude-opus-5-5 with `2026-12-01_step4_render-basis-md.py`.')
open(dst, 'x', encoding='utf-8').write('\n'.join(o) + '\n')
print('wrote', dst, sum(len(x) + 1 for x in o), 'chars;', len(R), 'unit rows;', sum(1 for r in R if 'instrument_record' in r), 'operator rows')
