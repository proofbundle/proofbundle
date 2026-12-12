"""Serial publication children for an existing native-custody event loop.

The recorder owns this object. It adds its child pidfd to the recorder's existing
selector; there is no polling thread, timer, or new service. Publication never
blocks native record capture. The publisher retains responsibility for signing,
verification, durable job state, the rail append, and timestamp submission.
"""
from __future__ import annotations

import hashlib
import json
import os
from contextlib import closing
from pathlib import Path
import select
import sqlite3
import subprocess
import time


def publication_event(database: Path):
    """Read the actual publisher outcome after its process has exited."""
    if not database.is_file() or database.is_symlink():
        return 0, 'refused'
    with closing(sqlite3.connect(database.resolve().as_uri() + '?mode=ro', uri=True)) as con:
        row = con.execute('SELECT id,phase,outcome FROM events ORDER BY id DESC LIMIT 1').fetchone()
    if row is None:
        return 0, 'refused'
    phases = {('done', 'ok'): 'done', ('select', 'empty'): 'empty', ('ots', 'pending'): 'pending'}
    return row[0], phases.get(row[1:], 'refused')


class CheckpointPublication:
    """Coalesce notifications, run one child, and drain completed batches.

    A successful completed batch schedules the next batch. An empty selection
    becomes idle. A pending calendar submission waits for a new external event.
    A refusal remains held until an explicit retry after repair. A process exit
    code alone never establishes successful publication.
    """
    def __init__(self, command, pins, logs, database, emit, reserve_bytes=4 * 1024**3):
        if not command or not Path(command[0]).is_absolute():
            raise ValueError('Publication command needs an absolute executable')
        if not pins:
            raise ValueError('Publication source pins are required')
        self.command = tuple(command)
        self.pins = {Path(p): digest for p, digest in pins.items()}
        if any(not p.is_absolute() or len(digest) != 64 for p, digest in self.pins.items()):
            raise ValueError('Invalid publication source pin')
        self.logs = Path(logs)
        self.logs.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.database = Path(database)
        if not isinstance(reserve_bytes, int) or reserve_bytes < 0:
            raise ValueError('Invalid publication capacity reserve')
        self.reserve_bytes = reserve_bytes
        self.emit = emit
        self.child = None
        self.pidfd = None
        self.dirty = False
        self.held = None
        self.log = None
        self.before_event = 0

    def notify(self):
        """Called only after a complete, dual-signed checkpoint is durable."""
        self.dirty = True
        if self.held in ('pending', 'capacity'):
            self.held = None
        self._start()

    def retry(self):
        """Explicit operator/owner retry after the recorded cause is repaired."""
        self.held = None
        self.dirty = True
        self._start()

    def _start(self):
        if self.child is not None or not self.dirty or self.held:
            return
        try:
            self._spawn()
        except (OSError, sqlite3.Error, ValueError) as error:
            self.held = 'refused'
            self.emit({'event': 'publication-held', 'reason': str(error)})

    def _spawn(self):
        for directory in (self.logs, self.database.parent):
            space = os.statvfs(directory)
            if space.f_bavail * space.f_frsize < self.reserve_bytes:
                self.held = 'capacity'
                self.emit({'event': 'publication-held', 'reason': 'capacity reserve',
                           'directory': str(directory), 'reserve_bytes': self.reserve_bytes})
                return
        for path, expected in self.pins.items():
            actual = hashlib.sha256(path.read_bytes()).hexdigest()
            if actual != expected:
                self.held = 'refused'
                self.emit({'event': 'publication-held', 'reason': 'source pin changed', 'path': str(path)})
                return
        self.before_event = publication_event(self.database)[0]
        log = self.logs / ('publication-' + str(time.time_ns()) + '.jsonl')
        fd = os.open(log, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        try:
            # Keep a normal child of the recorder. No shell, new session, or daemon.
            child = subprocess.Popen(self.command, stdin=subprocess.DEVNULL, stdout=fd,
                                     stderr=subprocess.STDOUT, close_fds=True)
        finally:
            os.close(fd)
        try:
            pidfd = os.pidfd_open(child.pid)
        except BaseException:
            # Preserve the running publisher and its log. Do not kill a child
            # that may already have committed a signed record.
            self.child = child
            self.log = log
            self.held = 'refused'
            self.emit({'event': 'publication-held', 'reason': 'child notification unavailable',
                       'pid': child.pid, 'log': str(log)})
            return
        self.child, self.pidfd, self.log = child, pidfd, log
        self.dirty = False
        self.emit({'event': 'publication-started', 'pid': child.pid, 'log': str(log)})

    def complete(self):
        """Called when pidfd is readable; safe to call before readiness too."""
        if self.child is None or self.pidfd is None:
            return False
        if not select.select([self.pidfd], [], [], 0)[0]:
            return False
        child, log = self.child, self.log
        code = child.wait()
        os.close(self.pidfd)
        self.child = self.pidfd = None
        try:
            event_id, phase = publication_event(self.database) if code == 0 else (0, 'refused')
            if event_id <= self.before_event:
                phase = 'refused'
        except (OSError, sqlite3.Error) as error:
            phase = 'refused'
            self.emit({'event': 'publication-held', 'reason': str(error),
                       'phase': 'outcome-read', 'log': str(log)})
        self.emit({'event': 'publication-finished', 'pid': child.pid, 'exit_code': code,
                   'phase': phase, 'log': str(log)})
        if phase == 'done':
            self.dirty = True  # Drain the next bounded batch, including a restart backlog.
        elif phase in ('pending', 'refused'):
            self.held = phase
        self._start()
        return True

    def detach(self):
        """Recorder shutdown leaves its active publisher and retained log intact."""
        if self.pidfd is not None:
            os.close(self.pidfd)
            self.pidfd = None


def from_config(path, emit):
    config = json.loads(Path(path).read_text())
    if config.get('schema') != 'ProofBundleCheckpointPublicationProcess/v1':
        raise ValueError('Unknown checkpoint publication configuration')
    return CheckpointPublication(config['command'], config['source_sha256'],
                                 config['logs'], config['database'], emit,
                                 reserve_bytes=config.get('reserve_bytes', 4 * 1024**3))
