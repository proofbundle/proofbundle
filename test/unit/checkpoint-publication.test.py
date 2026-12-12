import hashlib
import gc
import json
import os
from pathlib import Path
import select
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'agent/activity'))
from checkpoint_publication import CheckpointPublication, publication_event
from native_file_events import watch_native_file


CHILD = '''import json, pathlib, sqlite3, sys
p=pathlib.Path(sys.argv[1]); config=json.loads((p/'phases.json').read_text())
calls=p/'calls.jsonl'; n=len(calls.read_text().splitlines()) if calls.exists() else 0
with calls.open('a') as f:f.write(str(n)+'\\n')
phase=config[min(n,len(config)-1)]
if phase=='silent':sys.exit(0)
with sqlite3.connect(p/'state.sqlite3') as c:
 c.execute('CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,phase TEXT,outcome TEXT)')
 c.execute('INSERT INTO events(phase,outcome) VALUES(?,?)',{'done':('done','ok'),'empty':('select','empty'),'pending':('ots','pending'),'refused':('refused','refused')}[phase])
print(json.dumps({'phase':phase}))
'''


class PublicationTest(unittest.TestCase):
    def make(self, phases):
        parent = Path(os.environ.get('PB_TEST_ARTIFACTS', tempfile.gettempdir()))
        parent.mkdir(parents=True, exist_ok=True)
        base = Path(tempfile.mkdtemp(prefix='checkpoint-publication-', dir=parent))
        script = base / 'child.py'
        script.write_text(CHILD)
        (base / 'phases.json').write_text(json.dumps(phases))
        events = []
        pub = CheckpointPublication([sys.executable, str(script), str(base)],
            {str(script):hashlib.sha256(script.read_bytes()).hexdigest()},
            base/'logs', base/'state.sqlite3', events.append, reserve_bytes=0)
        return base, pub, events

    def finish(self, pub):
        self.assertIsNotNone(pub.pidfd)
        self.assertTrue(select.select([pub.pidfd], [], [], 5)[0])
        self.assertTrue(pub.complete())

    def test_notifications_coalesce_and_backlog_drains_serially(self):
        base, pub, events = self.make(['done', 'done', 'empty'])
        pub.notify(); first = pub.child.pid
        for _ in range(50):pub.notify()
        self.assertEqual(first, pub.child.pid)
        self.finish(pub); self.finish(pub); self.finish(pub)
        self.assertIsNone(pub.child)
        self.assertEqual(len((base/'calls.jsonl').read_text().splitlines()), 3)
        self.assertEqual([x['phase'] for x in events if x['event']=='publication-finished'], ['done','done','empty'])
        self.assertEqual(len(list((base/'logs').iterdir())), 3)

    def test_refusal_holds_until_explicit_retry(self):
        base, pub, events = self.make(['refused', 'empty'])
        pub.notify(); self.finish(pub)
        self.assertEqual(pub.held, 'refused')
        pub.notify(); self.assertIsNone(pub.child)
        pub.retry(); self.finish(pub)
        self.assertIsNone(pub.child)
        self.assertEqual(len((base/'calls.jsonl').read_text().splitlines()), 2)

    def test_pending_waits_for_new_external_event(self):
        base, pub, events = self.make(['pending', 'empty'])
        pub.notify(); self.finish(pub)
        self.assertEqual(pub.held, 'pending'); self.assertIsNone(pub.child)
        pub.notify(); self.finish(pub)
        self.assertIsNone(pub.child)

    def test_exit_zero_with_stale_database_does_not_loop(self):
        base, pub, events = self.make(['done', 'silent'])
        pub.notify(); self.finish(pub); self.finish(pub)
        self.assertEqual(pub.held, 'refused'); self.assertIsNone(pub.child)
        self.assertEqual(len((base/'calls.jsonl').read_text().splitlines()), 2)

    def test_changed_publisher_pin_prevents_execution(self):
        base, pub, events = self.make(['empty'])
        with (base/'child.py').open('a') as f:f.write('\n# changed\n')
        pub.notify()
        self.assertEqual(pub.held, 'refused'); self.assertIsNone(pub.child)
        self.assertFalse((base/'calls.jsonl').exists())

    def test_capacity_hold_recovers_on_external_event(self):
        base, pub, events = self.make(['empty'])
        pub.reserve_bytes = 1
        with patch('checkpoint_publication.os.statvfs', return_value=SimpleNamespace(f_bavail=0, f_frsize=1)):
            pub.notify()
        self.assertEqual(pub.held, 'capacity'); self.assertIsNone(pub.child)
        self.assertFalse((base/'calls.jsonl').exists())
        pub.notify(); self.finish(pub)
        self.assertIsNone(pub.child)

    def test_child_completion_wakes_existing_native_watcher(self):
        base, pub, events = self.make(['empty'])
        native = base/'native.jsonl'; native.write_text('')
        with watch_native_file(native) as watch:
            pub.notify()
            result = watch.wait(quiet=.01, maximum=.02, wake_fds=(pub.pidfd,))
            self.assertFalse(result['native']); self.assertIn(pub.pidfd, result['ready'])
            self.assertTrue(pub.complete())
            with native.open('a') as f:f.write('{"public":"fixture"}\n')
            result = watch.wait(quiet=.01, maximum=.02)
            self.assertTrue(result['native']); self.assertEqual(result['ready'], ())

    def test_repeated_outcome_reads_close_database_descriptors(self):
        base, pub, events = self.make(['empty'])
        pub.notify(); self.finish(pub)
        gc.collect()
        enabled = gc.isenabled()
        gc.disable()
        try:
            before = len(os.listdir('/proc/self/fd'))
            for _ in range(60):
                self.assertEqual(publication_event(base/'state.sqlite3'), (1, 'empty'))
            self.assertEqual(len(os.listdir('/proc/self/fd')), before)
        finally:
            if enabled: gc.enable()


if __name__ == '__main__': unittest.main()
