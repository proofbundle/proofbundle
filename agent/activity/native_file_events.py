"""Linux inotify watcher for ordered, bounded batches of native log changes."""
import ctypes
import os
import pathlib
import select
import struct
import time
from contextlib import contextmanager

_EVENT = struct.Struct('iIII')
_CHANGES = 0x0002 | 0x0004 | 0x0008 | 0x0040 | 0x0080 | 0x0100 | 0x0200
_WATCH_LOST = 0x0400 | 0x0800 | 0x2000 | 0x8000
_OVERFLOW = 0x4000


@contextmanager
def watch_native_file(source):
    """Register before initial capture so changes during startup remain queued."""
    source = pathlib.Path(source)
    libc = ctypes.CDLL(None, use_errno=True)
    libc.inotify_add_watch.argtypes = (ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32)
    descriptor = libc.inotify_init1(os.O_CLOEXEC)
    if descriptor < 0:
        number = ctypes.get_errno()
        raise OSError(number, os.strerror(number))
    try:
        if libc.inotify_add_watch(descriptor, os.fsencode(source.parent), _CHANGES | _WATCH_LOST) < 0:
            number = ctypes.get_errno()
            raise OSError(number, os.strerror(number), source.parent)
        yield NativeFileEvents(descriptor, os.fsencode(source.name))
    finally:
        os.close(descriptor)


class NativeFileEvents:
    def __init__(self, descriptor, name):
        self.descriptor = descriptor
        self.name = name

    def _read_changes(self):
        packet = os.read(self.descriptor, 65536)
        cursor = 0
        changed = False
        while cursor < len(packet):
            _, mask, _, length = _EVENT.unpack_from(packet, cursor)
            cursor += _EVENT.size
            name = packet[cursor:cursor+length].split(b'\0', 1)[0]
            cursor += length
            if mask & _WATCH_LOST:
                raise RuntimeError('Native transcript directory watch was lost')
            if mask & _OVERFLOW or name == self.name and mask & _CHANGES:
                changed = True
        return changed

    def wait(self, quiet=2.0, maximum=10.0, wake_fds=()):
        """Group native writes, or wake on an owned publication child's pidfd."""
        descriptors = [self.descriptor, *wake_fds]
        changed = False
        while not changed:
            ready, _, _ = select.select(descriptors, [], [])
            if self.descriptor in ready:
                changed = self._read_changes()
            external = tuple(fd for fd in ready if fd != self.descriptor)
            if external:
                return {'native': changed, 'ready': external}
        now = time.monotonic()
        deadline = now + maximum
        ready_at = now + quiet
        while True:
            remaining = min(ready_at, deadline) - time.monotonic()
            if remaining <= 0:
                return {'native': True, 'ready': ()}
            readable, _, _ = select.select(descriptors, [], [], remaining)
            if not readable:
                return {'native': True, 'ready': ()}
            external = tuple(fd for fd in readable if fd != self.descriptor)
            if external:
                return {'native': True, 'ready': external}
            if self.descriptor in readable and self._read_changes():
                ready_at = time.monotonic() + quiet
