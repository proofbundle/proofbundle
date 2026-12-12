#!/usr/bin/python3
"""Project public native CLI events for the terminal and existing memory store.

Input files are read only. A source must be bound to an explicit provider and
session; no newest-session guessing is performed. Website receipts remain the
responsibility of the verifier transport, never inferred from a local append.
"""
import argparse
from contextlib import nullcontext
import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import select
import sqlite3
import stat as stat_mode
import sys
from datetime import datetime, timezone

PRIVATE = {'analysis', 'summary', 'reasoning', 'thinking', 'redacted_thinking'}
INTERNAL = ('# AGENTS.md', '<environment_context>', '<codex_internal_context',
            '<codex_delegation>')
CALLS = {'function_call', 'custom_tool_call'}
RESULTS = {'function_call_output', 'custom_tool_call_output'}
PUBLIC_BINDING_FIELDS = ('canonical_identity_id', 'canonical_session_id',
    'state_packet_path', 'state_packet_sha256', 'public_binding_path',
    'public_binding_sha256', 'signed_binding_receipt_hash')


def manifest_binding(binding):
    """Retain declared public identity provenance; verification is a separate step."""
    selected = {k: binding[k] for k in PUBLIC_BINDING_FIELDS if k in binding}
    evidence = binding.get('identity_binding_evidence')
    if evidence is not None:
        if not isinstance(evidence, dict):
            raise RuntimeError('Identity binding evidence must be an object')
        selected['identity_binding_evidence'] = {k: evidence[k] for k in
            ('kind', 'seq', 'hash', 'recorded_at', 'claim_scope') if k in evidence}
    if not selected:
        return {}
    for key in ('canonical_identity_id', 'canonical_session_id',
                'state_packet_path', 'state_packet_sha256'):
        if not isinstance(selected.get(key), str) or not selected[key]:
            raise RuntimeError('Canonical source declaration is incomplete')
    for key in ('canonical_identity_id', 'canonical_session_id'):
        if not re.fullmatch('[A-Za-z0-9][A-Za-z0-9._:@+-]{0,159}', selected[key]):
            raise RuntimeError('Canonical source identifier is malformed')
    if ('public_binding_path' in selected) != ('public_binding_sha256' in selected):
        raise RuntimeError('Public binding path and digest must be declared together')
    for key, value in selected.items():
        if key == 'identity_binding_evidence':
            if (not isinstance(value.get('seq'), int) or isinstance(value['seq'], bool)
                    or value['seq'] < 1 or not isinstance(value.get('hash'), str)
                    or not re.fullmatch('[0-9a-f]{64}', value['hash'])):
                raise RuntimeError('Signed arrival reference is malformed')
            for name in ('kind', 'recorded_at', 'claim_scope'):
                if name in value and (not isinstance(value[name], str) or len(value[name]) > 4096):
                    raise RuntimeError('Signed arrival description is malformed')
            continue
        if not isinstance(value, str) or not value or len(value) > 4096:
            raise RuntimeError('Public binding field is malformed')
        if key.endswith(('_sha256', '_hash')) and not re.fullmatch('[0-9a-f]{64}', value):
            raise RuntimeError('Public binding digest is malformed')
        if key.endswith('_path') and not Path(value).is_absolute():
            raise RuntimeError('Public binding path must be absolute')
    if not selected.get('signed_binding_receipt_hash') and not selected.get('identity_binding_evidence'):
        raise RuntimeError('Canonical declaration requires its signed receipt reference')
    return json.loads(canonical(selected))


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def utc(value=None):
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value / 1000, timezone.utc).isoformat()
    return value if isinstance(value, str) else datetime.now(timezone.utc).isoformat()


def texts(content):
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return ''
    return '\n'.join(block.get('text', '') for block in content
                     if isinstance(block, dict)
                     and block.get('type') in {'text', 'input_text', 'output_text'}
                     and isinstance(block.get('text'), str))


def project(provider, record, locator):
    """Yield only selected public fields; source hashes do not expose source text."""
    if not isinstance(record, dict):
        raise RuntimeError('Native source record must be a JSON object')
    if record.get('channel') in PRIVATE or record.get('isMeta'):
        return
    stamp = utc(record.get('timestamp', record.get('ts')))
    if provider == 'mimo':
        kind, item = record.get('event_type'), record.get('item_type')
        key = str(locator)
        if item == 'tool_call' and isinstance(record.get('item_id'), str):
            if kind == 'item.started':
                yield key, stamp, {'type': 'function_call', 'call_id': record['item_id'],
                    'name': record.get('tool', ''), 'arguments': canonical(record.get('arguments', {}))}
            elif kind == 'item.completed':
                yield key, stamp, {'type': 'function_call_output', 'call_id': record['item_id'],
                    'output': canonical(record.get('result', {}))}
        elif kind == 'item.completed' and item == 'agent_message' and isinstance(record.get('text'), str):
            yield key, stamp, {'type': 'message', 'role': 'assistant', 'channel': 'final',
                'content': [{'type': 'text', 'text': record['text']}]}
        elif kind in {'turn.started', 'turn.completed', 'turn.failed', 'error'}:
            yield key, stamp, {'type': 'provider_status', 'status': kind,
                **({'message': record['message']} if isinstance(record.get('message'), str) else {})}
        return
    if provider == 'codex':
        if record.get('type') != 'response_item':
            return
        message = record.get('payload') or {}
        if not isinstance(message, dict):
            raise RuntimeError('Native Codex payload must be a JSON object')
        if message.get('channel') in PRIVATE:
            return
        kind = message.get('type')
        if kind in CALLS:
            keys = ('type', 'call_id', 'id', 'name', 'arguments', 'input')
            yield str(locator), stamp, {k: message[k] for k in keys if k in message}
        elif kind in RESULTS:
            keys = ('type', 'call_id', 'output')
            yield str(locator), stamp, {k: message[k] for k in keys if k in message}
        elif kind == 'message':
            role = message.get('role')
            if role not in {'user', 'assistant'}:
                return
            if role == 'assistant' and not (
                    message.get('channel') in {'commentary', 'final'}
                    or message.get('phase') in {'commentary', 'final', 'final_answer'}):
                return
            body = texts(message.get('content'))
            if body.strip() and not (role == 'user' and body.lstrip().startswith(INTERNAL)):
                yield str(locator), stamp, {'type': 'message', 'role': role,
                    'channel': 'commentary', 'content': [{'type': 'text', 'text': body}]}
        return
    if provider == 'claude' and record.get('type') == 'attachment':
        queued = record.get('attachment')
        # Claude wraps mid-turn user input in a system-rendered attachment.
        # Select only the original public prompt and its delivery identifiers;
        # never project the rendered wrapper or arbitrary attachment contents.
        if not isinstance(queued, dict) or queued.get('type') != 'queued_command':
            return
        if (queued.get('origin') != {'kind': 'human'}
                or queued.get('humanTurn') is not True
                or queued.get('commandMode') != 'prompt'
                or queued.get('channel') in PRIVATE):
            return
        body = queued.get('prompt')
        if (not isinstance(body, str) or not body.strip()
                or body.lstrip().startswith(INTERNAL)):
            return
        identifiers = {key: queued[key] for key in ('source_uuid', 'delivery_id')
                       if isinstance(queued.get(key), str) and 0 < len(queued[key]) <= 200}
        event_id = identifiers.get('delivery_id') or identifiers.get('source_uuid')
        if not event_id:
            return
        yield 'queued:' + event_id, stamp, {'type': 'message', 'role': 'user',
            'channel': 'commentary', 'content': [{'type': 'text', 'text': body}],
            'native_delivery': {'type': 'queued_command', **identifiers,
                                'origin_kind': 'human'}}
        return
    if provider == 'claude' and record.get('type') not in {'user', 'assistant'}:
        # API request snapshots can repeat messages and add delivery wrappers.
        # They are transport records, not new public conversation events.
        # Original prompts, replies and tool results have their own records.
        return
    message = record.get('message', {}) if provider == 'claude' else record
    if not isinstance(message, dict):
        raise RuntimeError('Native message must be a JSON object')
    role = message.get('role', record.get('type'))
    if role not in {'user', 'assistant'} or message.get('channel') in PRIVATE:
        return
    content = message.get('content', [])
    if isinstance(content, str):
        content = [{'type': 'text', 'text': content}]
    if not isinstance(content, list):
        return
    record_id = record.get('uuid') or record.get('id') or str(locator)
    for index, block in enumerate(content):
        if not isinstance(block, dict):
            continue
        kind = block.get('type')
        event_id = f'{record_id}:{index}'
        if kind == 'text' and isinstance(block.get('text'), str):
            body = block['text']
            if body.strip() and not (role == 'user' and body.lstrip().startswith(INTERNAL)):
                yield event_id, stamp, {'type': 'message', 'role': role,
                    'channel': 'commentary', 'content': [{'type': 'text', 'text': body}]}
        elif kind == 'tool_use' and role == 'assistant':
            yield event_id, stamp, {'type': 'function_call', 'call_id': block.get('id'),
                'name': block.get('name', 'tool'), 'arguments': canonical(block.get('input', {}))}
        elif kind == 'tool_result':
            # Native result content is already public tool output. Preserve its
            # structure, including errors, instead of flattening it into prose.
            yield event_id, stamp, {'type': 'function_call_output',
                'call_id': block.get('tool_use_id'), 'output': {
                    'content': block.get('content', ''), 'isError': bool(block.get('is_error', False))}}


class Source:
    def __init__(self, provider, path, session, namespaced=False, header_pins=None, namespace=None):
        if provider not in {'codex', 'claude', 'cline', 'mimo'} or not isinstance(session, str) or not session:
            raise ValueError('A supported provider and explicit native session are required')
        self.provider, self.path, self.session = provider, Path(path), session
        self.offset = 0
        self.seen = set()
        self.inode = None
        self.bound = False
        self.binding_metadata = {}
        self.namespaced = namespaced or namespace is not None
        self.header_pins = dict(header_pins or {})
        self.namespace = namespace
        self.directory_fd = None
        self.directory_path = None

    def read(self):
        if self.directory_fd is None:
            return self._read()
        fd = os.open(self.path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                     dir_fd=self.directory_fd)
        with os.fdopen(fd, 'rb') as stream:
            return self._read(stream)

    def _read(self, opened=None):
        stat = os.fstat(opened.fileno()) if opened is not None else self.path.stat()
        if opened is not None and not stat_mode.S_ISREG(stat.st_mode):
            raise RuntimeError('Activity child must be a regular file')
        identity = (stat.st_dev, stat.st_ino)
        if self.provider != 'cline' and self.inode is not None:
            if identity != self.inode or stat.st_size < self.offset:
                raise RuntimeError('Bound source was replaced or truncated; original offset preserved')
        rows = []
        new_offset = self.offset
        bound = self.bound
        new_seen = set()
        if self.provider == 'cline':
            raw = self.path.read_bytes()
            try:
                document = json.loads(raw)
            except ValueError:
                return []  # A rewrite can be incomplete; the next close retries it.
            if document.get('sessionId') != self.session:
                raise RuntimeError('Cline source session does not match explicit binding')
            records = [(i, canonical(r).encode(), r) for i, r in enumerate(document.get('messages', []))]
        else:
            records = []
            with (nullcontext(opened) if opened is not None else self.path.open('rb')) as stream:
                stream.seek(self.offset)
                while True:
                    start = stream.tell()
                    raw = stream.readline()
                    if not raw.endswith(b'\n'):
                        break
                    try:
                        record = json.loads(raw)
                    except ValueError:
                        raise RuntimeError(f'Malformed source record at byte {start}') from None
                    new_offset = stream.tell()
                    records.append((start, raw, record))
        for locator, raw, record in records:
            if not isinstance(record, dict):
                raise RuntimeError('Native source record must be a JSON object')
            if self.provider == 'codex' and record.get('type') == 'session_meta':
                metadata = record.get('payload')
                if not isinstance(metadata, dict) or metadata.get('id') != self.session:
                    raise RuntimeError('Codex source session does not match explicit binding')
                bound = True
            if self.provider == 'mimo' and locator == 0:
                if (record.get('schema') != 'PB-PROVIDER-ACTIVITY-1'
                        or record.get('provider') != 'mimo'
                        or record.get('agent_session_id') != self.session
                        or record.get('agent_id') != self.binding_metadata.get('canonical_identity_id')
                        or not re.fullmatch('[0-9a-f]{64}', str(record.get('request_hash', '')))
                        or not re.fullmatch('[0-9a-f]{64}', str(record.get('request_receipt_hash', '')))):
                    raise RuntimeError('MiMo activity header differs from canonical source binding')
                bound = True
                for field in ('request_hash', 'request_receipt_hash'):
                    declared_pin = self.header_pins.get(field)
                    if declared_pin is not None and record.get(field) != declared_pin:
                        raise RuntimeError('MiMo header differs from the declared ' + field + ' pin')
                if self.namespace is not None and record['request_hash'] != self.namespace:
                    raise RuntimeError('MiMo header request hash differs from the declared event namespace')
                self.request_hash = record['request_hash']
            if self.provider == 'mimo' and not bound:
                raise RuntimeError('MiMo activity header must precede public events')
            projected = list(project(self.provider, record, locator))
            if projected and self.provider == 'codex' and not bound:
                raise RuntimeError('Codex session metadata must precede public events')
            if projected and self.provider == 'claude' and record.get('sessionId') != self.session:
                raise RuntimeError('Claude source session does not match explicit binding')
            for key, stamp, payload in projected:
                body = canonical(payload)
                fingerprint = (key, hashlib.sha256(body.encode()).hexdigest())
                if fingerprint in self.seen or fingerprint in new_seen:
                    continue
                new_seen.add(fingerprint)
                event_id = key
                if self.provider == 'mimo' and self.namespaced and self.namespace:
                    event_id = f"{self.namespace}:{key}"
                rows.append({'type': 'response_item', 'timestamp': stamp, 'payload': payload,
                    'provenance': {'provider': self.provider, 'session_id': self.session,
                        'path': str(self.path), 'locator': locator, 'event_id': event_id,
                        'source_record_sha256': hashlib.sha256(raw).hexdigest(),
                        **({'source_directory': str(self.directory_path),
                            'request_hash': self.namespace} if self.directory_path is not None else {}),
                        **({'timestamp_basis': 'import-observed'} if self.provider == 'mimo' else {}),
                        **({'manifest_binding': json.loads(canonical(self.binding_metadata)),
                            'manifest_binding_sha256': hashlib.sha256(
                                canonical(self.binding_metadata).encode()).hexdigest()}
                           if self.binding_metadata else {})}})
        self.offset, self.bound, self.inode = new_offset, bound, identity
        self.seen.update(new_seen)
        return rows


class DirectorySource:
    """A pinned native MiMo session directory, discovered by the existing watcher."""
    def __init__(self, path, session):
        self.provider, self.path, self.session = 'mimo', Path(path), session
        st = self.path.lstat()
        if not stat_mode.S_ISDIR(st.st_mode):
            raise RuntimeError('Activity directory must be a directory, not a symlink')
        self.identity = (st.st_dev, st.st_ino)
        self.resolved = self.path.resolve()
        self.fd = None
        self.sources = {}
        self.exact_paths = set()
        self.binding_metadata = {}
        self.header_pins = {}
        self.namespace = None
        self.namespaced = True
        self.errors = {}

    def read(self):
        st = self.path.lstat()
        if ((st.st_dev, st.st_ino) != self.identity or not stat_mode.S_ISDIR(st.st_mode)
                or self.path.resolve() != self.resolved):
            raise RuntimeError('Bound activity directory identity changed')
        if self.fd is None:
            fd = os.open(self.path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            actual = os.fstat(fd)
            if (actual.st_dev, actual.st_ino) != self.identity:
                os.close(fd)
                raise RuntimeError('Bound activity directory changed during open')
            self.fd = fd
        rows = []
        errors = {}
        for name in sorted(os.listdir(self.fd)):
            if not re.fullmatch('[0-9a-f]{64}\\.jsonl', name):
                continue
            if self.resolved / name in self.exact_paths:
                continue
            try:
                st = os.stat(name, dir_fd=self.fd, follow_symlinks=False)
                if not stat_mode.S_ISREG(st.st_mode):
                    raise RuntimeError('Activity child must be a regular file, not a symlink')
                source = self.sources.get(name)
                if source is None:
                    request = name[:-6]
                    source = Source('mimo', self.path / name, self.session,
                                    namespace=request, header_pins={'request_hash': request})
                    source.directory_fd = self.fd
                    source.directory_path = self.path
                    source.binding_metadata = dict(self.binding_metadata)
                    self.sources[name] = source
                rows.extend(source.read())
            except (RuntimeError, OSError, ValueError, UnicodeError) as error:
                # A malformed child cannot consume another child's rows or stop
                # new valid arrivals in this same explicitly bound directory.
                errors[name] = str(error)
        for name, message in errors.items():
            if self.errors.get(name) != message:
                print(canonical({'provider':'mimo', 'session':self.session,
                    'source':str(self.path / name), 'append_paused':message}), flush=True)
        self.errors = errors
        return rows

    def close(self):
        if self.fd is not None:
            os.close(self.fd)
            self.fd = None


def append_memory(rows, ingest_dir, reserve_bytes=4 * 1024**3):
    if not rows:
        return {'inserted': 0}
    sys.path.insert(0, str(ingest_dir))
    import ingest
    estimate = sum(len(canonical(r).encode()) for r in rows) * 4
    space = os.statvfs(Path(ingest.DB).resolve().parent)
    if space.f_bavail * space.f_frsize < reserve_bytes + estimate:
        raise RuntimeError('Memory append paused at capacity reserve; source records retained')
    connection = ingest.connect(write=True)
    connection.execute('PRAGMA synchronous=FULL')
    inserted = []
    try:
        with connection:
            for row in rows:
                meta = row['provenance']
                source = f"{meta['provider']}:{meta['session_id']}:public:{meta['event_id']}"
                body = canonical(row['payload'])
                digest, body = ingest.row_hash('public-activity', source, body)
                cursor = connection.execute('INSERT OR IGNORE INTO events'
                    '(ts,kind,source,body,body_sha256,meta) VALUES(?,?,?,?,?,?)',
                    (row['timestamp'], 'public-activity', source, body, digest, canonical(meta)))
                if cursor.rowcount:
                    inserted.append((cursor.lastrowid, digest))
        # Read persisted rows through a separate connection before reporting.
        check = ingest.connect(write=False)
        try:
            for row_id, digest in inserted:
                found = check.execute('SELECT kind,source,body,body_sha256 FROM events WHERE id=?', (row_id,)).fetchone()
                if not found or found[3] != digest or ingest.row_hash(*found[:3])[0] != digest:
                    raise RuntimeError('Memory readback digest mismatch')
        finally:
            check.close()
    finally:
        connection.close()
    return {'inserted': len(inserted), 'first_row': inserted[0][0] if inserted else None,
            'last_row': inserted[-1][0] if inserted else None,
            'rows_sha256': hashlib.sha256(canonical(inserted).encode()).hexdigest()}


def watch(parent):
    libc = ctypes.CDLL(None, use_errno=True)
    fd = libc.inotify_init1(os.O_CLOEXEC | os.O_NONBLOCK)
    if fd < 0 or libc.inotify_add_watch(fd, os.fsencode(parent), 0x2 | 0x8 | 0x80 | 0x100) < 0:
        raise OSError(ctypes.get_errno(), 'Cannot watch bound source directory')
    return fd


def append_pending(source, retained, ingest_dir, return_rows=False):
    """Keep an already-read batch until its SQLite transaction and readback pass."""
    if source not in retained:
        retained[source] = source.read()
    rows = retained[source]
    receipt = append_memory(rows, ingest_dir) if rows else None
    retained.pop(source)
    return (receipt, rows) if return_rows else receipt


def merge_bindings(existing, bindings):
    """Admit explicit sources without resetting read state.

    codex/claude/cline keep the pair key (provider, session) and the existing
    replacement/removal rules. MiMo writes one file per request, so its sources
    are keyed by (provider, session, resolved path); the first MiMo source of a
    session stays unnamespaced (legacy ids) and every additional MiMo source must
    declare event_namespace equal to its signed request_hash. Neither the
    namespace nor the namespacing decision depends on manifest order.
    """
    if not isinstance(bindings, list):
        raise RuntimeError('Native source manifest must be an array')
    staged = {}
    metadata = {}
    options = {}
    namespaces = {}
    staged_unnamespaced = set()
    for binding in bindings:
        directory = isinstance(binding, dict) and binding.get('source_directory') is not None
        path_field = 'source_directory' if directory else 'source'
        if not isinstance(binding, dict) or not all(isinstance(binding.get(k), str) and binding[k]
                for k in ('provider', path_field, 'session')) or not Path(binding[path_field]).is_absolute():
            raise RuntimeError('Native source binding requires provider, absolute source and session')
        provider = binding['provider']
        if directory and (provider != 'mimo' or 'source' in binding):
            raise RuntimeError('A MiMo directory binding must specify only source_directory')
        resolved = Path(binding[path_field]).resolve()
        namespace = binding.get('event_namespace')
        if namespace is not None and not re.fullmatch('[0-9a-f]{64}', str(namespace)):
            raise RuntimeError('Native source event_namespace must be a sha256 hex digest')
        header_pins = {}
        for field in ('request_hash', 'request_receipt_hash'):
            value = binding.get(field)
            if value is not None:
                if not re.fullmatch('[0-9a-f]{64}', str(value)):
                    raise RuntimeError(f'Native source {field} pin must be a sha256 hex digest')
                header_pins[field] = value
        if directory:
            if namespace is not None or header_pins:
                raise RuntimeError('Directory requests derive their own namespace and header pins')
            key = (provider, binding['session'], 'directory:' + str(resolved))
        elif provider == 'mimo':
            key = (provider, binding['session'], str(resolved))
            session_sources = [k for k in list(staged) + list(existing) if k[:2] == key[:2]
                               and not k[2].startswith('directory:')]
            if namespace is None and key not in existing:
                # A NEW unnamespaced MiMo source may only be the session's first
                # source: no existing unnamespaced source and no other new one in
                # this manifest, whatever the entry order.
                existing_unnamespaced = any(
                    getattr(existing.get(k), 'namespace', None) is None
                    for k in existing if k[:2] == key[:2] and not k[2].startswith('directory:'))
                session = (provider, binding['session'])
                if existing_unnamespaced or session in staged_unnamespaced:
                    raise RuntimeError('Additional MiMo source requires an explicit event_namespace')
                staged_unnamespaced.add(session)
            if namespace is not None:
                if any(namespaces.get(k) == namespace for k in session_sources):
                    raise RuntimeError('Duplicate MiMo event namespace')
                if header_pins.get('request_hash') not in (None, namespace):
                    raise RuntimeError('MiMo event_namespace must equal the declared request_hash pin')
        else:
            key = (provider, binding['session'])
        if key in staged:
            raise RuntimeError('Duplicate native source binding')
        if key in existing:
            source = existing[key]
            if source.path.resolve() != resolved:
                raise RuntimeError('Existing native session source cannot be replaced by a manifest update')
            if provider == 'mimo' and getattr(source, 'namespace', None) != namespace:
                raise RuntimeError('Existing MiMo source event namespace cannot be changed')
            if provider == 'mimo' and getattr(source, 'header_pins', {}) != header_pins:
                raise RuntimeError('Existing MiMo source header pins cannot be changed')
        else:
            source = (DirectorySource(binding[path_field], binding['session']) if directory else
                Source(provider, binding['source'], binding['session'],
                    namespaced=namespace is not None, header_pins=header_pins, namespace=namespace))
        declared = manifest_binding(binding)
        if directory and not declared:
            raise RuntimeError('A MiMo directory requires a canonical session binding')
        if source.binding_metadata:
            for field in ('canonical_identity_id', 'canonical_session_id'):
                if declared.get(field) != source.binding_metadata.get(field):
                    raise RuntimeError('Existing canonical session declaration cannot be removed or replaced')
        metadata[key] = declared
        options[key] = header_pins
        namespaces[key] = namespace
        staged[key] = source
    if not set(existing).issubset(staged):
        raise RuntimeError('Manifest update cannot remove an active source')
    for key, source in staged.items():
        source.binding_metadata = metadata[key]
        source.header_pins = options[key]
        source.namespace = namespaces[key]
        source.namespaced = namespaces[key] is not None
        if isinstance(source, DirectorySource):
            source.exact_paths = {other.path.resolve() for other in staged.values()
                if not isinstance(other, DirectorySource)
                and (other.provider, other.session) == (source.provider, source.session)}
    return staged


def source_parent(source):
    return source.path if isinstance(source, DirectorySource) else source.path.parent


def run_manifest(path, ingest_dir, once=False):
    manifest_watch = watch(path.parent) if not once else None
    bound = merge_bindings({}, json.loads(path.read_text()))
    sources = list(bound.values())
    watches = {watch(parent): parent for parent in {source_parent(source) for source in sources}} if not once else {}
    if manifest_watch is not None:
        watches[manifest_watch] = None
    pending = sources
    retained = {}
    last_errors = {}
    try:
        while True:
            for source in pending:
                try:
                    receipt = append_pending(source, retained, ingest_dir)
                    if receipt is not None:
                        print(canonical({'provider': source.provider, 'session': source.session,
                            'source': str(source.path), 'memory_append': receipt}), flush=True)
                    last_errors.pop(source, None)
                except (RuntimeError, OSError, sqlite3.Error, UnicodeError) as error:
                    if once:
                        raise
                    if last_errors.get(source) != str(error):
                        print(canonical({'provider': source.provider, 'session': source.session,
                            'source': str(source.path), 'append_paused': str(error),
                            'retained_events': len(retained.get(source, []))}), flush=True)
                        last_errors[source] = str(error)
            if once:
                return
            ready, _, _ = select.select(list(watches), [], [])
            parents = {watches[fd] for fd in ready}
            for fd in ready:
                os.read(fd, 1024 * 1024)
            added = []
            if manifest_watch in ready:
                try:
                    updated = merge_bindings(bound, json.loads(path.read_text()))
                    added = [source for key, source in updated.items() if key not in bound]
                    for source in added:
                        if source_parent(source) not in watches.values():
                            watches[watch(source_parent(source))] = source_parent(source)
                    bound = updated
                    sources = list(bound.values())
                    if added:
                        print(canonical({'native_sources_added': len(added), 'active_sources': len(sources)}), flush=True)
                except (RuntimeError, OSError, ValueError, UnicodeError) as error:
                    print(canonical({'manifest_update_refused': str(error), 'active_sources': len(sources)}), flush=True)
            pending = [source for source in sources if source in added or source_parent(source) in parents or source in retained]
    finally:
        for fd in watches:
            os.close(fd)
        for source in sources:
            if isinstance(source, DirectorySource):
                source.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--provider', choices=['codex', 'cline', 'claude', 'mimo'])
    parser.add_argument('--source', type=Path)
    parser.add_argument('--session')
    parser.add_argument('--manifest', type=Path, help='Explicit source bindings for memory appends')
    parser.add_argument('--renderer-dir', type=Path)
    parser.add_argument('--ingest-dir', type=Path)
    parser.add_argument('--once', action='store_true')
    args = parser.parse_args()
    if args.manifest:
        if not args.ingest_dir or args.renderer_dir or args.source:
            parser.error('--manifest requires --ingest-dir and excludes a renderer or single source')
        return run_manifest(args.manifest, args.ingest_dir, args.once)
    if not args.provider or not args.source or not args.session:
        parser.error('--provider, --source, and --session are required together')
    source = Source(args.provider, args.source, args.session)
    fd = watch(args.source.parent) if not args.once else None
    renderer = None
    if args.renderer_dir:
        sys.path.insert(0, str(args.renderer_dir))
        import activity_view as renderer
        renderer.console.print(f'[bold cyan]{args.provider.upper()} · TOOL CALLS & TERMINAL OUTPUT[/bold cyan]')
        renderer.console.print(str(args.source), style='dim')
    first = True
    retained = {}
    last_error = None
    try:
        while True:
            if args.ingest_dir:
                try:
                    receipt, rows = append_pending(source, retained, args.ingest_dir, return_rows=True)
                    if receipt is not None:
                        print('Memory append: ' + canonical(receipt), flush=True)
                    last_error = None
                except (RuntimeError, OSError, sqlite3.Error, UnicodeError) as error:
                    if args.once:
                        raise
                    if last_error != str(error):
                        print(canonical({'append_paused': str(error),
                            'retained_events': len(retained.get(source, []))}), flush=True)
                        last_error = str(error)
                    select.select([fd], [], [])
                    os.read(fd, 1024 * 1024)
                    continue
            else:
                rows = source.read()
            if renderer:
                calls = [i for i, r in enumerate(rows) if r['payload']['type'] in CALLS]
                history = max(1, int(renderer.settings().get('initial_calls', 3)))
                start = calls[max(0, len(calls) - history)] if first and calls else 0
                for i, row in enumerate(rows):
                    renderer.event(row, not first or i >= start)
            elif not args.ingest_dir:
                for row in rows:
                    print(canonical(row), flush=True)
            first = False
            if args.once:
                break
            select.select([fd], [], [])
            os.read(fd, 1024 * 1024)
    finally:
        if fd is not None:
            os.close(fd)


if __name__ == '__main__':
    main()
