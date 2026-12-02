"""v14 patch for the public build (index.html). Every edit must match exactly once or the script stops.
usage: python3 patch_v14.py IN OUT"""
import re, sys, hashlib

src, dst = sys.argv[1], sys.argv[2]
d = open(src, encoding='utf8', newline='').read()
print('pre-image ', hashlib.sha256(d.encode('utf8')).hexdigest(), len(d.encode('utf8')))
log = []


def rsub(label, pattern, repl):
    global d
    ms = list(re.finditer(pattern, d))
    assert len(ms) == 1, f'{label}: expected 1 match, found {len(ms)}'
    m = ms[0]
    d = d[:m.start()] + repl(m) + d[m.end():]
    log.append(label)


def sub(label, old, new, count=1):
    global d
    if d.count(old) == 0 and '\n' in old and d.count(old.replace('\n', '\r\n')) == count:
        old, new = old.replace('\n', '\r\n'), new.replace('\n', '\r\n')
    n = d.count(old)
    assert n == count, f'{label}: expected {count} match(es), found {n}'
    d = d.replace(old, new)
    log.append(label)


# ---- 1. boot checks: not run at load, not shown ----
sub('boot: do not run at load', "  verify_drop_init();\n  run_self_tests();\n", "  verify_drop_init();\n  /* v14: the boot self-tests are no longer run at load. Tools that want them call run_self_tests() themselves. */\n  window.pb_selftest_at_load = false;\n")
sub('boot: empty badge placeholder', '<span class="selftest-badge" id="selftest-badge">self-test …</span>', '<span class="selftest-badge" id="selftest-badge"></span>')
m = re.search(r'\n[ \t]*<div class="form-row">\s*<label class="label">Boot Self-Test</label>\s*<div id="selftest-list" class="selftest-box"></div>\s*</div>', d)
assert m and len(re.findall(r'<label class="label">Boot Self-Test</label>', d)) == 1
d = d[:m.start()] + d[m.end():]; log.append('boot: remove the Boot Self-Test row')
sub('boot: remove the boot diagnostics sentence', "</p><p>Current browser boot diagnostics: '+boot.filter(r=>r.ok).length+' passed, '+boot.filter(r=>!r.ok).length+' failed. Boot diagnostics are one limited suite.</p>';", "</p>';")

# ---- 2. passphrase dialog: only when a person starts something that needs their key; plain wording; fits a phone ----
sub('identity: wait for a user action before asking',
    "if(selected)return selected;const db=await database;let value=await request(db.transaction('identities').objectStore('identities').get('browser-custody'));",
    "if(selected)return selected;const db=await database;let value=await request(db.transaction('identities').objectStore('identities').get('browser-custody'));\n"
    "  /* v14: a visitor is not interrupted at page load. The passphrase is asked for when the person first does something that needs their signing key. */\n"
    "  if(!user_acting()){if(value)show_unlock_button();await identity_wanted;value=await request(db.transaction('identities').objectStore('identities').get('browser-custody'));}")
rsub('identity: remove the unlock button once the key is open',
     r"selected=value;return selected;(\r?\n \})",
     lambda m: "selected=value;hide_unlock_button();return selected;" + m.group(1))
sub('identity: wake on a user action; re-arm after a refusal',
    "function get(){if(selected)return Promise.resolve(selected);if(!pending)pending=load().catch(error=>{pending=null;throw error;});return pending;}",
    "let wake_identity=null,identity_wanted=null;const arm_identity=()=>{identity_wanted=new Promise(resolve=>{wake_identity=resolve;});};arm_identity();\n"
    " /* a returning person with a locked key gets a quiet button, not a dialog */\n"
    " function show_unlock_button(){if(typeof document==='undefined'||document.getElementById('pb-unlock-key'))return;const foot=document.querySelector('.sb-foot');if(!foot)return;const b=document.createElement('button');b.id='pb-unlock-key';b.type='button';b.className='btn btn-secondary btn-sm';b.textContent='Unlock signing key';b.title='Your signing key is stored encrypted on this device. Unlock it to seal, sign or relay.';b.onclick=()=>{get().catch(()=>{});};foot.insertBefore(b,foot.firstChild);}\n"
    " function hide_unlock_button(){const b=typeof document!=='undefined'&&document.getElementById('pb-unlock-key');if(b)b.remove();}\n"
    " /* where the browser cannot report user activation, behave as before (ask at once) */\n"
    " const user_acting=()=>!(typeof navigator!=='undefined'&&navigator.userActivation)||navigator.userActivation.isActive;\n"
    " function get(){if(selected)return Promise.resolve(selected);if(user_acting())wake_identity();if(!pending)pending=load().catch(error=>{pending=null;arm_identity();throw error;});return pending;}")
sub('identity: plain wording', "'Create a passphrase for your local signing key. It encrypts the Ed25519 seed at rest; minimum 8 characters.'", "'Create a passphrase to protect your signing key on this device. At least 8 characters.'")
sub('identity: dialog fits a phone', "min-width:420px;max-width:560px;", "width:min(92vw,560px);box-sizing:border-box;")

sub('identity: export a way to say the key is wanted now',
    "return {identity,sign_event,sign_domain,export_public,refresh,seal_payload,use_signing_key,register_agent,register_from_form,keep_identity,put,database,connect_agent,sign_agent_envelope,sign_agent_intent,agent_registration}",
    "function want(){if(!selected&&user_acting())wake_identity();}\n return {identity,sign_event,sign_domain,export_public,refresh,seal_payload,use_signing_key,register_agent,register_from_form,keep_identity,put,database,connect_agent,sign_agent_envelope,sign_agent_intent,agent_registration,want}")
sub('workbench: waiting on it during a user action asks for the key',
    "ready = bootstrap();",
    "const boot_started = bootstrap();\n  /* v14: bootstrap waits for the local signing key, and the key is no longer asked for at page load. Whatever waits on `ready` while the person is acting tells the identity module the key is wanted now. */\n  ready = { then: (a, b) => { if (window.pb_local_identity && pb_local_identity.want) pb_local_identity.want(); return boot_started.then(a, b); }, catch: (b) => boot_started.catch(b), finally: (f) => boot_started.finally(f) };")

# ---- 3. post-quantum signature schemes first in every signature dropdown ----
PQ = ['ML-DSA-65', 'ML-DSA-87', 'Dilithium2']
for sid in ['seal-sigalg', 'trust-alg', 'bom-sigalg', 'a50-sigalg', 'files-sigalg']:
    m = re.search(r'(<select id="%s"[^>]*>)(.*?)(</select>)' % sid, d, re.S)
    assert m, sid
    opts = re.findall(r'<option([^>]*)>([^<]*)</option>', m.group(2))
    assert opts and re.sub(r'<option[^>]*>[^<]*</option>|\s', '', m.group(2)) == '', sid
    assert all(a.strip() == '' for a, _ in opts), sid
    names = [n for _, n in opts]
    new = [n for n in PQ if n in names] + [n for n in names if n not in PQ]
    assert sorted(new) == sorted(names)
    d = d[:m.start(2)] + ''.join(f'<option>{n}</option>' for n in new) + d[m.end(2):]
    log.append(f'pq-first: {sid}: {names[0]} -> {new[0]} ({len(names)} options kept)')

# ---- 4. conformance: the embedded, hash-checked definition nests 605 deep; parse it with room ----
rsub('conformance: let the canonical JSON parser accept a depth limit from its caller',
     r"function parse_json\(text\)(\s*\{[\s\S]{0,400}?)ordinary\(strict_parse_json\(text\)\)",
     lambda m: "function parse_json(text, options)" + m.group(1) + "ordinary(strict_parse_json(text, options))")
rsub('conformance: parse the pinned definition with a higher depth limit',
     r"const def = parse_native_json\(new TextDecoder\(\)\.decode\(bytes\)\);(\r?\n\s*)def\.__sha256 = sha;",
     lambda m: "/* v14: this text has just been checked against its recorded SHA-256, and one of its cases is nested 605 deep on purpose. The 512 limit stays in force for every receipt the verifier is given. */" + m.group(1) +
               "const def = pb_core['src/canonical/canonical-json.mjs'].parse_json(new TextDecoder().decode(bytes), { max_depth: 1024 });" + m.group(1) + "def.__sha256 = sha;")

# ---- 5. EU AI Act panel ----
sub('act: short title', "<h2>EU AI Act: basis, evidence records, Article 50(2) marking, and the earlier maps</h2>", "<h2>EU AI Act</h2>")
sub('act: say plainly what this is, and fold the explanation',
    "<strong>ProofBundle produces evidence records and verifies them. It does not certify legal compliance.</strong> Nothing in this panel is a conformity decision, and no path in this client issues a certification result. A status says only whether this build produces and verifies the record the basis names for a unit's evidence family, measured in this page:",
    "<strong>Compliance evidence for the EU AI Act.</strong> ProofBundle seals, signs and timestamps the evidence record each duty calls for, and verifies it on demand. Each unit below shows the record it has and what is still needed. <details><summary>What the statuses mean</summary>A status says whether this build produces and verifies the record the basis names for a unit's evidence family, measured in this page:")
sub('act: fold the long explanation (end)', "the authentic texts are OJ L 2024/1689 and OJ L 2026/1744.</div>", "the authentic texts are OJ L 2024/1689 and OJ L 2026/1744.</details></div>")
sub('act: shorter button', ">Run the structural check in this page</button>", ' title="Produce and verify one record per evidence family in this page">Run the check</button>')
sub('act: shorter button 2', ">Anchor the check records and chain head (requests through the bus folder; in-page calendars only without one)</button>", ' title="Anchor the check records and chain head (requests through the bus folder; in-page calendars only without one)">Timestamp the check records</button>')
sub('act: checkbox to hide units that carry no evidence record',
    '<input id="act-f-text" type="search" placeholder="Search uid, heading, guard, necessary" aria-label="Text search" oninput="pb_act.ui.render_units()">',
    '<input id="act-f-text" type="search" placeholder="Search uid, heading, guard, necessary" aria-label="Text search" oninput="pb_act.ui.render_units()">\n'
    '        <label class="act-only"><input type="checkbox" id="act-f-operative" checked onchange="pb_act.ui.render_units()"> only units that carry an evidence record</label>')
rsub('act: apply the checkbox',
     r"const rows = filter_units\(ui\.criteria\(\)\), U = SESSION\.units \|\| \{\};(\r?\n\s*)\$\('act-unit-count'\)\.textContent = `Showing \$\{rows\.length\.toLocaleString\(\)\} of \$\{basis\.rows\.length\.toLocaleString\(\)\} units`;",
     lambda m: "const crit = ui.criteria(), only = $('act-f-operative') && $('act-f-operative').checked && crit.family !== '(none)', rows = filter_units(crit).filter((r) => !only || r.family), U = SESSION.units || {};" + m.group(1) +
               "$('act-unit-count').textContent = `Showing ${rows.length.toLocaleString()} of ${basis.rows.length.toLocaleString()} units` + (only ? ' · units with no evidence record are hidden' : '');")
sub('act: shorter column headings',
    "<th>basis status (name presence, client 7602f2aa)</th><th>status in this page</th><th>what is necessary</th>",
    '<th title="Status from the 2026-11-16 builder, which asked only whether key names appear in the source of client 7602f2aa">earlier status</th><th title="Status measured in this page">status</th><th>what is still needed</th>')
old_line = ("box.innerHTML = `Structural check ran ${esc(s.ran_at)} in ${s.ms} ms. Witnesses exercised: ${Object.entries(s.witnesses).map(([k, v]) => `${esc(k)} ${yes(v)}`).join(' · ')}. "
            "Families: ${Object.entries(s.families).map(([k, v]) => `${k} ${badge(v.status)}`).join(' ')}. Operator units: ${Object.entries(s.operator_units_by_status).map(([k, v]) => `${k} ${v}`).join(', ')}.`;")
new_line = ("const by = s.operator_units_by_status, total = Object.values(by).reduce((a, b) => a + b, 0), missing = {};\n"
            "      for (const r of basis.rows) { const u = SESSION.units && SESSION.units[r.uid]; if (!u || u.status === 'COVERED') continue;\n"
            "        for (const n of u.needs) if (!n[2]) missing[n[1]] = (missing[n[1]] || 0) + 1;\n"
            "        if (!u.sat) missing['a witness this family needs was not exercised in this page'] = (missing['a witness this family needs was not exercised in this page'] || 0) + 1;\n"
            "        if (!u.bind) missing['one record does not yet emit every binding field'] = (missing['one record does not yet emit every binding field'] || 0) + 1; }\n"
            "      box.innerHTML = `<div class=\"act-summary\"><div class=\"act-counts\">${['COVERED', 'PARTIAL', 'OPEN'].filter((k) => by[k]).map((k) => `<b>${by[k].toLocaleString()}</b> ${k.toLowerCase()}`).join(' · ')} <span class=\"algo-note\">of ${total.toLocaleString()} units that carry an evidence record</span></div>` +\n"
            "        (Object.keys(missing).length ? `<div>What is still needed:</div><ul>${Object.entries(missing).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<li><b>${n.toLocaleString()}</b> unit${n === 1 ? '' : 's'}: ${esc(k)}</li>`).join('')}</ul>` : '') +\n"
            "        `<details><summary>Check details</summary>Structural check ran ${esc(s.ran_at)} in ${s.ms} ms. Witnesses exercised: ${Object.entries(s.witnesses).map(([k, v]) => `${esc(k)} ${yes(v)}`).join(' · ')}. "
            "Families: ${Object.entries(s.families).map(([k, v]) => `${k} ${badge(v.status)}`).join(' ')}. Operator units: ${Object.entries(s.operator_units_by_status).map(([k, v]) => `${k} ${v}`).join(', ')}.</details></div>`;")
sub('act: readable summary of the check', old_line, new_line)

# ---- 6. styles ----
css = """<style id="v14-style">
.selftest-badge:empty{display:none}
#act-basis-disclaimer details{margin-top:6px}#act-basis-disclaimer summary{cursor:pointer;font-weight:600}
.act-summary{font-size:14px;line-height:1.5;color:var(--text0);margin:10px 0}.act-summary .act-counts b{font-size:20px}.act-summary ul{margin:4px 0 8px 20px;padding:0}.act-summary summary{cursor:pointer;color:var(--text2);font-size:12px}
.act-only{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--text1)}
#act-view-units .btn-row select,#act-view-units .btn-row input[type=search]{max-width:100%}
#act-unit-rows{overflow:auto;max-height:70vh}
#act-unit-table{font-size:12.5px;line-height:1.35;table-layout:fixed;width:100%}
#act-unit-table th{position:sticky;top:0;z-index:1;background:var(--bg1);font-size:11px;white-space:normal;text-align:left;vertical-align:bottom}
#act-unit-table td{vertical-align:top;overflow-wrap:anywhere}
#act-unit-table .badge{white-space:nowrap}
#act-unit-table th:nth-child(1){width:9%}#act-unit-table th:nth-child(2){width:21%}#act-unit-table th:nth-child(3){width:9%}#act-unit-table th:nth-child(4){width:5.5%}#act-unit-table th:nth-child(5){width:12%}#act-unit-table th:nth-child(6){width:7.5%}#act-unit-table th:nth-child(7){width:8%}#act-unit-table th:nth-child(8){width:8%}#act-unit-table th:nth-child(9){width:8%}#act-unit-table th:nth-child(10){width:12%}
@media (max-width:760px){#act-unit-table th:nth-child(2),#act-unit-table td:nth-child(2),#act-unit-table th:nth-child(3),#act-unit-table td:nth-child(3),#act-unit-table th:nth-child(5),#act-unit-table td:nth-child(5),#act-unit-table th:nth-child(6),#act-unit-table td:nth-child(6),#act-unit-table th:nth-child(7),#act-unit-table td:nth-child(7),#act-unit-table th:nth-child(8),#act-unit-table td:nth-child(8){display:none}#act-unit-table th:nth-child(1){width:25%}#act-unit-table th:nth-child(4){width:21%}#act-unit-table th:nth-child(9){width:23%}#act-unit-table th:nth-child(10){width:31%}}
</style>
"""
i = d.find('</head>'); assert 0 < i < d.find('<body'), 'head end not found before body'
d = d[:i] + css + d[i:]; log.append('styles: one added block before </head>')

open(dst, 'w', encoding='utf8', newline='').write(d)
print('post-image', hashlib.sha256(d.encode('utf8')).hexdigest(), len(d.encode('utf8')))
for l in log: print('  ok', l)
