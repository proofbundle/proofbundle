#!/usr/bin/env python3
"""Integration test: explicit MiMo namespaces, provider compatibility, single agent.

Real repository importer and SQLite index on fixture data. Node is resolved
from PATH; no provider account, live database, or host identity is used.
"""
import hashlib
import importlib.util
import json
import os
import shutil
import sqlite3
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
NODE = os.environ.get('PB_NODE') or shutil.which('node')
spec = importlib.util.spec_from_file_location('np_v3', HERE.parent.parent / 'agent/activity/native_public.py')
np = importlib.util.module_from_spec(spec)
spec.loader.exec_module(np)

passed = failed = 0


def check(name, ok, detail=''):
    global passed, failed
    if ok:
        passed += 1
        print('PASS ' + name)
    else:
        failed += 1
        print('FAIL ' + name + (f'  [{detail}]' if detail else ''))


def refuses(name, fn, needle):
    try:
        fn()
    except RuntimeError as error:
        check(name, needle in str(error), str(error))
    else:
        check(name, False, 'no refusal')


fx = Path(tempfile.mkdtemp(prefix='pb-v3-'))
session = 's-fixture-0001'
identity = 'fixture-provider--s-fixture-0001'
db = fx / 'events.sqlite'
(fx / 'ingest.py').write_text('''import hashlib, sqlite3
DB = %r
def connect(write=False):
    con = sqlite3.connect(DB)
    con.execute("CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT,"
                " ts TEXT, kind TEXT, source TEXT, body TEXT, body_sha256 TEXT UNIQUE, meta TEXT)")
    return con
def row_hash(kind, source, body):
    return hashlib.sha256((kind + "\\x1f" + source + "\\x1f" + body).encode()).hexdigest(), body
''' % str(db))
canon = {'canonical_identity_id': identity, 'canonical_session_id': session,
         'state_packet_path': str(fx / 'registration.json'),
         'state_packet_sha256': 'a' * 64, 'signed_binding_receipt_hash': 'c' * 64}
(fx / 'registration.json').write_text('{}')


def write_source(name, request_hash, text, extra=None):
    path = fx / name
    header = {'schema': 'PB-PROVIDER-ACTIVITY-1', 'provider': 'mimo', 'agent_id': identity,
              'agent_session_id': session, 'conversation_id': 'fixture',
              'request_hash': request_hash, 'request_receipt_hash': request_hash,
              'request_seq': 0, 'path': str(path)}
    lines = [json.dumps(header), json.dumps(
        {'event_type': 'item.completed', 'item_type': 'agent_message', 'text': text,
         'ts': '2026-12-12T00:00:00Z'})]
    if extra:
        lines.append(json.dumps(extra))
    path.write_text('\n'.join(lines) + '\n')
    return path


h1 = '1' * 64
h2 = '2' * 64
s1 = write_source('request-1.jsonl', h1, 'first request')
s2 = write_source('request-2.jsonl', h2, 'second request')
base = {'provider': 'mimo', 'session': session, **canon}
first = {**base, 'source': str(s1)}
second = {**base, 'source': str(s2), 'event_namespace': h2,
          'request_hash': h2, 'request_receipt_hash': h2}

bound = np.merge_bindings({}, [first, second])
check('merge: first source plus explicit namespaced second source admitted', len(bound) == 2)
key1 = ('mimo', session, str(s1.resolve()))
key2 = ('mimo', session, str(s2.resolve()))
rows1 = bound[key1].read()
receipt1 = np.append_memory(rows1, fx)
legacy_id = rows1[0]['provenance']['event_id']
rows2 = bound[key2].read()
receipt2 = np.append_memory(rows2, fx)
source2_id = rows2[0]['provenance']['event_id']
check('ids: first source stays legacy (byte offset, no namespace)',
      legacy_id == str(rows1[0]['provenance']['locator']) and ':' not in legacy_id, legacy_id)
check('ids: second source uses the explicit event_namespace',
      source2_id == f"{h2}:{rows2[0]['provenance']['locator']}", source2_id)
check('ids: no overlap', legacy_id != source2_id)

rev = np.merge_bindings({}, [second, first])
check('order: reversed manifest yields identical ids',
      rev[key1].read()[0]['provenance']['event_id'] == legacy_id
      and rev[key2].read()[0]['provenance']['event_id'] == source2_id)

refuses('namespace: additional source without event_namespace refused',
        lambda: np.merge_bindings({}, [first, {**base, 'source': str(s2)}]), 'event_namespace')
refuses('namespace: changing a bound namespace refused',
        lambda: np.merge_bindings(bound, [first, {**second, 'event_namespace': 'e' * 64,
                                                  'request_hash': 'e' * 64}]), 'cannot be changed')
wrong = np.Source('mimo', s2, session, namespaced=True, header_pins={}, namespace='f' * 64)
wrong.binding_metadata = dict(canon)
refuses('namespace: header differing from the declared namespace refused',
        lambda: wrong.read(), 'event namespace')

# non-MiMo providers keep the pair key and replacement refusal
codex_a = {'provider': 'codex', 'session': 's-codex', 'source': str(fx / 'codex-a.jsonl'),
           'canonical_identity_id': 'codex--s-codex', 'canonical_session_id': 's-codex',
           'state_packet_path': str(fx / 'registration.json'),
           'state_packet_sha256': 'a' * 64, 'signed_binding_receipt_hash': 'c' * 64}
(fx / 'codex-a.jsonl').write_text('{}\\n')
(fx / 'codex-b.jsonl').write_text('{}\\n')
codex_bound = np.merge_bindings({}, [codex_a])
refuses('providers: codex second path refused (pair key preserved)',
        lambda: np.merge_bindings(codex_bound, [{**codex_a, 'source': str(fx / 'codex-b.jsonl')}]),
        'cannot be replaced')

# append semantics and repeat import
with open(s2, 'a') as fh:
    fh.write(json.dumps({'event_type': 'item.completed', 'item_type': 'agent_message',
                         'text': 'second event', 'ts': '2026-12-12T00:00:01Z'}) + '\n')
rows2b = bound[key2].read()
append_id = rows2b[0]['provenance']['event_id']
np.append_memory(rows2b, fx)
check('append: later event namespaced by the same explicit namespace',
      append_id.startswith(h2 + ':') and rows2b[0]['provenance']['locator'] > rows2[0]['provenance']['locator'],
      append_id)
check('repeat: identical bytes insert nothing', np.append_memory(bound[key2].read(), fx)['inserted'] == 0)

# real index v3
manifest = fx / 'native-sources.json'
manifest.write_text(json.dumps([first, second]))
manifest_sha = hashlib.sha256(manifest.read_bytes()).hexdigest()
helper = fx / 'index.mjs'
helper.write_text(f'''
import {{createActivityIndex}} from {json.dumps(str(HERE.parent.parent / "agent/rail/activity-index.mjs"))};
const index = createActivityIndex({{database: {json.dumps(str(db))},
  manifest: {{path: {json.dumps(str(manifest))}, sha256: {json.dumps(manifest_sha)}}}}},
  {{{json.dumps(identity)}: 'a'.repeat(64)}}, {{watch: false}});
console.log(JSON.stringify({{list: index.list({{limit: 100}}), agents: index.agents()}}));
''')
proc = subprocess.run([NODE, str(helper)], capture_output=True, text=True, timeout=120)
try:
    out = json.loads(proc.stdout.strip().splitlines()[-1])
except Exception:
    out = {'list': {'events': []}, 'agents': [], 'error': (proc.stdout + proc.stderr)[-300:]}
event_ids = [e['provenance']['event_id'] for e in out['list'].get('events', [])]
check('index: legacy and namespaced rows both visible',
      legacy_id in event_ids and any(i.startswith(h2 + ':') for i in event_ids),
      (event_ids, out.get('error')))
check('index: appended event visible', append_id in event_ids, event_ids)
check('index: ids unique', len(event_ids) == len(set(event_ids)), event_ids)
check('index: one canonical agent listed for two sources',
      len(out.get('agents') or []) == 1 and out['agents'][0]['agent_id'] == identity, out.get('agents'))


refuses('pins: changing an already-bound request receipt refused',
        lambda: np.merge_bindings(bound, [first, {**second, 'request_receipt_hash': 'e' * 64}]),
        'header pins cannot be changed')
refuses('sources: an active request source cannot be removed',
        lambda: np.merge_bindings(bound, [first]), 'cannot remove')
refuses('namespace: duplicate namespace on a third source refused',
        lambda: np.merge_bindings(bound, [first, second, {**second, 'source': str(fx / 'third.jsonl')}]),
        'Duplicate MiMo event namespace')
restarted = np.merge_bindings({}, [second, first])
check('restart: reordered sources reimport no existing rows',
      all(np.append_memory(source.read(), fx)['inserted'] == 0 for source in restarted.values()))

print(f'\n{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
