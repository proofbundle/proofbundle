#!/usr/bin/env python3
"""Read-only candidate under test, additive fixtures and real collector/index."""
import argparse
import contextlib
import hashlib
import json
import os
from pathlib import Path
import select
import sqlite3
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
SESSION = 's-acceptance-fixture'
IDENTITY = 'mimo-fixture--s-acceptance-fixture'
PRIVATE = 'PRIVATE_FIXTURE_SENTINEL_DO_NOT_PROJECT'
STAMP = '2026-12-12T08:00:00Z'
INGEST = '''
import hashlib, sqlite3
from pathlib import Path
DB = Path(__file__).with_name('activity.sqlite')
def connect(write=False):
    connection = sqlite3.connect(DB, timeout=3)
    connection.execute('PRAGMA journal_mode=MEMORY')
    connection.execute("CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, "
                       "ts TEXT, kind TEXT, source TEXT, body TEXT, body_sha256 TEXT UNIQUE, meta TEXT)")
    return connection
def row_hash(kind, source, body):
    return hashlib.sha256((kind + '\\x1f' + source + '\\x1f' + body).encode()).hexdigest(), body
'''
COLLECTOR = '''
import importlib.util, json, os, select, sys
from pathlib import Path
module, manifest, work, observed, alternative, trigger = sys.argv[1:]
spec = importlib.util.spec_from_file_location("native_public", module)
np = importlib.util.module_from_spec(spec)
spec.loader.exec_module(np)
# Change only metadata returned for a private directory after the marker is added.
# No path is renamed. Use the real alternate directory's device and inode.
stat, fstat, lstat = os.stat, os.fstat, os.lstat
match = stat(observed) if observed else None
other = stat(alternative) if alternative else None
def replace_identity(st):
    if match and (st.st_dev, st.st_ino) == (match.st_dev, match.st_ino) and os.path.lexists(trigger):
        try:
            with open(trigger + "-observed", "x") as f:
                f.write("fixture substituted parent inode")
        except FileExistsError:
            pass
        return other
    return st
os.stat = lambda *a, **k: replace_identity(stat(*a, **k))
os.lstat = lambda *a, **k: replace_identity(lstat(*a, **k))
os.fstat = lambda *a, **k: replace_identity(fstat(*a, **k))
real_select = select.select
announced = False
def ready(*a, **k):
    global announced
    if not announced:
        print(json.dumps({"fixture_ready": True}), flush=True)
        announced = True
    return real_select(*a, **k)
np.select.select = ready
np.run_manifest(Path(manifest), Path(work))
'''
INDEX = '''
import fs from 'node:fs';
import readline from 'node:readline';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const [module, manifest, database, identity] = process.argv.slice(2);
const {createActivityIndex} = await import(pathToFileURL(module));
const sha256 = createHash('sha256').update(fs.readFileSync(manifest)).digest('hex');
const index = createActivityIndex({database, manifest:{path:manifest,sha256}}, {[identity]:'a'.repeat(64)}, {watch:false});
console.log(JSON.stringify({fixture_ready:true}));
for await (const query of readline.createInterface({input:process.stdin})) {
  try { console.log(JSON.stringify({events:index.list({limit:100}).events,agents:index.agents()})); }
  catch (error) { console.log(JSON.stringify({error:error.message})); }
}
index.close();
'''


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()


def new_file(path, data):
    with path.open('xb') as handle:
        handle.write(data)
    return path


def name(n):
    return f'{n:064x}'


def message(label, **extra):
    row = dict(event_type='item.completed', item_type='agent_message', text=label, ts=STAMP)
    row.update(extra)
    return row


def activity(path, request, identity=IDENTITY, session=SESSION, label='fixture-public', extra=()):
    header = dict(schema='PB-PROVIDER-ACTIVITY-1', provider='mimo', agent_id=identity,
                  agent_session_id=session, conversation_id='fixture-conversation',
                  request_hash=request, request_receipt_hash=name(901), request_seq=1)
    body = b'\n'.join(encode(x) for x in (header, message(label, extra_detail=PRIVATE), *extra))
    return new_file(path, body+b'\n')


class Fixture:
    def __init__(self, root, test_name, importer, index, node):
        self.root = Path(tempfile.mkdtemp(prefix=test_name+'-', dir=root))
        self.importer, self.index, self.node = importer, index, node
        self.watched = self.root/'activity'
        self.watched.mkdir()
        self.outside = self.root/'outside'
        self.outside.mkdir()
        self.db = self.root/'activity.sqlite'
        new_file(self.root/'ingest.py', INGEST.encode())
        self.collector = new_file(self.root/'collector.py', COLLECTOR.encode())
        self.js = new_file(self.root/'index.mjs', INDEX.encode())
        registration = new_file(self.root/'registration.json', b'{}')
        binding = new_file(self.root/'binding.json', b'{}')
        digest = hashlib.sha256(b'{}').hexdigest()
        self.identity_fields = dict(canonical_identity_id=IDENTITY, canonical_session_id=SESSION,
                                    state_packet_path=str(registration), state_packet_sha256=digest,
                                    public_binding_path=str(binding), public_binding_sha256=digest,
                                    signed_binding_receipt_hash=name(902))
        self.base = dict(provider='mimo', session=SESSION, **self.identity_fields)
        self.legacy = activity(self.watched/f'{name(1)}.jsonl', name(1), label='fixture-legacy')
        self.exact = dict(self.base, source=str(self.legacy))
        self.exact_manifest = new_file(self.root/'exact.json', encode([self.exact]))
        self.manifest = new_file(self.root/'native.json', encode([
            dict(self.base, source_directory=str(self.watched)), self.exact]))
        self.run_exact(self.exact_manifest)
        with self.read_db() as db:
            baseline, = db.execute('SELECT id,source,body,body_sha256,meta FROM events').fetchall()
        self.baseline = baseline

    def read_db(self):
        return sqlite3.connect(self.db.as_uri()+'?mode=ro', uri=True, timeout=3)

    def run_exact(self, manifest):
        subprocess.run([sys.executable,'-B',str(self.importer),'--manifest',str(manifest),
                        '--ingest-dir',str(self.root),'--once'],
                       check=True, capture_output=True, timeout=12)

    @contextlib.contextmanager
    def child(self, args, channel):
        with (self.root/(channel+'.stderr')).open('xb') as err:
            child = subprocess.Popen(args,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=err,bufsize=0)
            try:
                yield child
            finally:
                # This PID was created here. No external process is touched.
                if child.poll() is None:
                    child.terminate()
                    try: child.wait(timeout=3)
                    except subprocess.TimeoutExpired:
                        child.kill()
                        child.wait(timeout=3)
                child.stdin.close()
                child.stdout.close()

    def receive(self, child, label):
        readable, _, _ = select.select([child.stdout], [], [], 7)
        if not readable:
            raise AssertionError(label+' timed out')
        line = child.stdout.readline()
        if not line:
            raise AssertionError(f'{label} exited ({child.wait(timeout=3)}); see {self.root}')
        return json.loads(line)

    def ready(self, child):
        # Collector can emit an initial SQLite append receipt before the marker.
        for _ in range(10):
            if self.receive(child,'readiness').get('fixture_ready'): return
        raise AssertionError('no readiness marker')

    def watch(self, observe=''):
        placeholder = str(self.root/'virtual-parent-change')
        return self.child([sys.executable,'-B',str(self.collector),str(self.importer),
                           str(self.manifest),str(self.root),str(observe),
                           str(self.outside) if observe else '',placeholder],'collector')

    def open_index(self, manifest=None):
        return self.child([self.node,str(self.js),str(self.index),str(manifest or self.manifest),
                           str(self.db),IDENTITY],'index')

    def snapshot(self, index):
        index.stdin.write(b'{}\n')
        index.stdin.flush()
        state = self.receive(index,'index')
        assert 'error' not in state,state
        assert len(state['agents'])==1 and state['agents'][0]['agent_id']==IDENTITY,state['agents']
        return state['events']

    def wait_rows(self, count, collector):
        until = time.monotonic()+8
        while time.monotonic()<until:
            assert collector.poll() is None,'collector exited before admitting fixture'
            try:
                with self.read_db() as db:
                    actual=db.execute('SELECT count(*) FROM events').fetchone()[0]
                if actual>=count:return actual
            except sqlite3.OperationalError as error:
                if 'locked' not in str(error):raise
            time.sleep(0.04)
        raise AssertionError(f'collector did not reach {count} rows; see {self.root}')

    def check_legacy(self):
        with self.read_db() as db:
            now = db.execute('SELECT id,source,body,body_sha256,meta FROM events WHERE id=?',
                             (self.baseline[0],)).fetchone()
        assert self.baseline==now,'existing exact-file row was changed'
        assert ':' not in json.loads(now[-1])['event_id'],'legacy event ID was changed'

    def check_dynamic(self, events, paths):
        ids = [e['provenance']['event_id'] for e in events]
        assert len(ids)==len(set(ids)),ids
        for path in paths:
            found=[e for e in events if e['provenance']['path']==str(path)]
            assert len(found)==1,(path,len(found))
            provenance=found[0]['provenance']
            assert provenance['event_id']==f"{path.stem}:{provenance['locator']}",provenance
            assert provenance['manifest_binding']==self.identity_fields,provenance
            assert provenance['manifest_binding_sha256']==hashlib.sha256(json.dumps(self.identity_fields, sort_keys=True, separators=(',', ':')).encode()).hexdigest(),provenance
        assert PRIVATE not in json.dumps(events),'private fixture payload projected'
        self.check_legacy()


def integration(f):
    with f.watch() as watcher, f.open_index() as index:
        f.ready(watcher)
        f.ready(index)
        assert len(f.snapshot(index))==1
        one=activity(f.watched/f'{name(2)}.jsonl',name(2),extra=(
            message(PRIVATE,channel='analysis'),message(PRIVATE,isMeta=True)))
        assert f.wait_rows(2,watcher)==2
        f.check_dynamic(f.snapshot(index),[one])
        two=activity(f.watched/f'{name(3)}.jsonl',name(3))
        assert f.wait_rows(3,watcher)==3
        f.check_dynamic(f.snapshot(index),[one,two])
        assert watcher.poll() is None and index.poll() is None
    print('PASS first and second arrivals appear through one collector and index')
    print('PASS exact-file precedence, stable old row and unique event IDs')
    print('PASS public-only projection with complete canonical provenance')


def malformed_and_symlink(f):
    with f.watch() as watcher, f.open_index() as index:
        f.ready(watcher)
        f.ready(index)
        sentinel=activity(f.outside/f'{name(5)}.jsonl',name(5),label='outside-fixture')
        (f.watched/sentinel.name).symlink_to(sentinel)
        activity(f.watched/'bad-name.jsonl',name(6),label='invalid-name-fixture')
        activity(f.watched/f'{name(7)}.jsonl',name(8),label='namespace-mismatch-fixture')
        activity(f.watched/f'{name(9)}.jsonl',name(9),identity='wrong-fixture',
                 label='identity-mismatch-fixture')
        activity(f.watched/f'{name(10)}.jsonl',name(10),session='wrong-fixture',
                 label='session-mismatch-fixture')
        new_file(f.watched/f'{name(11)}.jsonl',b'{invalid JSON}\n')
        nested=f.watched/'nested';nested.mkdir()
        activity(nested/f'{name(12)}.jsonl',name(12),label='nested-fixture')
        good=activity(f.watched/f'{name(13)}.jsonl',name(13))
        assert f.wait_rows(2,watcher)==2
        later=activity(f.watched/f'{name(14)}.jsonl',name(14))
        assert f.wait_rows(3,watcher)==3
        snapshot=f.snapshot(index)
        assert len(snapshot)==3,snapshot
        f.check_dynamic(snapshot,[good,later])
        assert not any('mismatch-fixture' in str(e['event']) or 'outside-fixture' in str(e['event'])
                       or 'nested-fixture' in str(e['event']) or 'invalid-name-fixture' in str(e['event'])
                       for e in snapshot)
    print('PASS bad filename, malformed JSON, namespace/identity/session mismatches, symlink and nested file isolated')


def parent_identity(f):
    with f.watch(observe=f.watched) as watcher:
        f.ready(watcher)
        before=activity(f.watched/f'{name(20)}.jsonl',name(20))
        assert f.wait_rows(2,watcher)==2
        new_file(f.root/'virtual-parent-change',b'fixture now reports alternate directory inode')
        after=activity(f.watched/f'{name(21)}.jsonl',name(21),label='changed-parent-fixture')
        # Leave physical paths untouched. Follow the guarded arrival with a quiet
        # window and check the actual store, not warning text from the candidate.
        until=time.monotonic()+1.5
        while time.monotonic()<until:
            with f.read_db() as db:
                matches=db.execute('SELECT source FROM events WHERE source LIKE ? OR body LIKE ?',
                                   ('%'+after.stem+':%','%changed-parent-fixture%')).fetchall()
            assert not matches,matches
            if watcher.poll() is not None:break
            time.sleep(0.05)
        assert (f.root/'virtual-parent-change-observed').is_file(), 'candidate did not observe the simulated parent metadata change'
        with f.read_db() as db:
            count=db.execute('SELECT count(*) FROM events WHERE source LIKE ?',('%'+before.stem+':%',)).fetchone()[0]
        assert count==1
        f.check_legacy()
    print('PASS simulated parent inode change refuses new rows and preserves existing rows')


def index_guard(f):
    """Check the existing string call-ID guard against one synthetic store row."""
    meta=json.loads(f.baseline[-1])
    meta['locator']+=100000
    meta['event_id']=str(meta['locator'])
    source=f'mimo:{SESSION}:public:{meta["event_id"]}'
    payload=encode(dict(type='function_call',call_id=123,name='fixture'))
    digest=hashlib.sha256(bytes([31]).join((b'public-activity',source.encode(),payload))).hexdigest()
    with sqlite3.connect(f.db) as db:
        db.execute('PRAGMA journal_mode=MEMORY')
        db.execute('INSERT INTO events(ts,kind,source,body,body_sha256,meta) VALUES(?,?,?,?,?,?)',
                   (STAMP,'public-activity',source,payload.decode(),digest,encode(meta).decode()))
    with f.open_index(f.exact_manifest) as index:
        f.ready(index)
        index.stdin.write(encode({})+bytes([10]))
        index.stdin.flush()
        outcome=f.receive(index,'index refusal')
        assert 'call id' in outcome.get('error','').lower(),outcome
    print('PASS activity index rejects a non-string call ID on its exact-file path')


def baseline(f):
    with f.open_index(f.exact_manifest) as index:
        f.ready(index)
        state=f.snapshot(index)
        assert len(state)==1 and state[0]['id']==f.baseline[0],state
        f.check_legacy()
    print('PASS baseline exact-file importer and index readback')


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--importer',type=Path,required=True)
    ap.add_argument('--index',type=Path,required=True)
    ap.add_argument('--node',default='node')
    ap.add_argument('--baseline',action='store_true')
    args=ap.parse_args()
    root=Path(tempfile.mkdtemp(prefix='pb-directory-acceptance-'))
    tests=[baseline,index_guard] if args.baseline else [integration,malformed_and_symlink,parent_identity,index_guard]
    failures=[]
    for test in tests:
        try:
            f=Fixture(root,test.__name__,args.importer.resolve(),args.index.resolve(),args.node)
            test(f)
        except (AssertionError, OSError, subprocess.SubprocessError, sqlite3.Error, ValueError) as error:
            failures.append(test.__name__)
            print(f'FAIL {test.__name__}: {error}',file=sys.stderr)
    print(f'{len(tests)-len(failures)}/{len(tests)} groups passed')
    return bool(failures)


if __name__=='__main__':
    raise SystemExit(main())
