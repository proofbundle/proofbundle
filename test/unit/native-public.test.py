import importlib.util
import copy
import io
import json
import tempfile
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('native_public', ROOT / 'agent/activity/native_public.py')
public = importlib.util.module_from_spec(spec)
spec.loader.exec_module(public)


class PublicProjection(unittest.TestCase):
    def project(self, provider, record):
        return list(public.project(provider, record, 42))

    def test_codex_private_and_system_messages_absent(self):
        for channel in ('analysis', 'summary'):
            record = {'type': 'response_item', 'payload': {'type': 'message',
                'role': 'assistant', 'channel': channel, 'content': [{'type': 'text', 'text': 'PRIVATE_SENTINEL'}]}}
            self.assertEqual(self.project('codex', record), [])
        for role in ('system', 'developer'):
            self.assertEqual(self.project('codex', {'type': 'response_item', 'payload': {
                'type': 'message', 'role': role, 'content': [{'type': 'text', 'text': 'PRIVATE_SENTINEL'}]}}), [])

    def test_native_thinking_removed_calls_and_results_retained(self):
        blocks = [{'type': 'thinking', 'thinking': 'PRIVATE_SENTINEL'},
            {'type': 'text', 'text': 'Public update'},
            {'type': 'tool_use', 'id': 'call-1', 'name': 'bash', 'input': {'command': 'pwd'}},
            {'type': 'redacted_thinking', 'data': 'PRIVATE_SENTINEL'}]
        for provider in ('cline', 'claude'):
            msg = {'role': 'assistant', 'content': blocks}
            record = {'type': 'assistant', 'message': msg} if provider == 'claude' else msg
            rows = self.project(provider, record)
            self.assertEqual(len(rows), 2)
            self.assertNotIn('PRIVATE_SENTINEL', json.dumps(rows))
            self.assertEqual(rows[1][2]['call_id'], 'call-1')
        result = self.project('cline', {'role': 'user', 'content': [
            {'type': 'tool_result', 'tool_use_id': 'call-1', 'content': 'output', 'is_error': True}]})
        self.assertEqual(result[0][2]['call_id'], 'call-1')
        self.assertTrue(result[0][2]['output']['isError'])

    def test_tool_payload_fields_are_selected(self):
        rows = self.project('codex', {'type': 'response_item', 'payload': {
            'type': 'function_call', 'call_id': 'a', 'name': 'exec', 'arguments': '{}',
            'reasoning': 'PRIVATE_SENTINEL'}})
        self.assertNotIn('PRIVATE_SENTINEL', json.dumps(rows))

    def queued_command(self):
        return {'type': 'attachment', 'sessionId': 'session-A', 'uuid': 'wrapper-id',
            'timestamp': '2026-12-12T01:59:15Z', 'renderedRole': 'system',
            'rendered': 'PRIVATE_SENTINEL wrapper', 'attachment': {
                'type': 'queued_command', 'origin': {'kind': 'human'},
                'humanTurn': True, 'commandMode': 'prompt',
                'prompt': 'Continue the existing review.',
                'source_uuid': 'source-id', 'delivery_id': 'delivery-id',
                'internal': 'PRIVATE_SENTINEL'}}

    def test_claude_queued_prompt_keeps_original_public_text_only(self):
        rows = self.project('claude', self.queued_command())
        self.assertEqual(len(rows), 1)
        key, stamp, payload = rows[0]
        self.assertEqual(key, 'queued:delivery-id')
        self.assertEqual(stamp, '2026-12-12T01:59:15Z')
        self.assertEqual(payload['role'], 'user')
        self.assertEqual(payload['content'][0]['text'], 'Continue the existing review.')
        self.assertEqual(payload['native_delivery']['source_uuid'], 'source-id')
        self.assertNotIn('PRIVATE_SENTINEL', json.dumps(rows))

    def test_claude_api_snapshot_does_not_duplicate_prompt_or_tool_result(self):
        result = {'type': 'tool_result', 'tool_use_id': 'call-1', 'content': 'actual output'}
        native = {'type': 'user', 'uuid': 'result-id',
                  'message': {'role': 'user', 'content': [result]}}
        snapshot = {'type': 'api-request-blob', 'hash': 'snapshot-hash',
                    'message': {'role': 'user', 'content': [result,
                        {'type': 'text', 'text': 'INTERNAL_DELIVERY_WRAPPER'}]}}
        rows = [row for record in (self.queued_command(), native, snapshot)
                for row in self.project('claude', record)]
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0][2]['content'][0]['text'], 'Continue the existing review.')
        self.assertEqual(rows[1][2]['call_id'], 'call-1')
        self.assertEqual(rows[1][2]['output']['content'], 'actual output')
        self.assertNotIn('INTERNAL_DELIVERY_WRAPPER', json.dumps(rows))

    def test_claude_transport_records_cannot_become_user_messages(self):
        message = {'role': 'user', 'content': [{'type': 'text', 'text': 'Transport copy'}]}
        for record_type in ('api-request-blob', 'progress', 'system', 'unknown', None):
            self.assertEqual(self.project('claude', {'type': record_type, 'message': message}), [])
        # Text is selected by record provenance, not by matching its wording.
        native = {'type': 'user', 'uuid': 'original', 'message': message}
        self.assertEqual(self.project('claude', native)[0][2]['content'][0]['text'], 'Transport copy')

    def test_queued_prompt_rejects_internal_or_unbound_attachment_shapes(self):
        for patch_value in ({'type': 'summary'}, {'origin': {'kind': 'system'}},
                {'origin': {}}, {'humanTurn': False}, {'humanTurn': 'true'},
                {'commandMode': 'shell'}, {'channel': 'analysis'},
                {'prompt': {'text': 'PRIVATE_SENTINEL'}},
                {'prompt': '<environment_context>internal'},
                {'source_uuid': None, 'delivery_id': None}):
            record = self.queued_command()
            record['attachment'].update(patch_value)
            self.assertEqual(self.project('claude', record), [], patch_value)

    def test_queued_prompt_obeys_session_binding_and_deduplicates_delivery(self):
        record = self.queued_command()
        repeated = copy.deepcopy(record)
        repeated['uuid'] = 'another-wrapper-id'
        class NativeFile:
            data = ''.join(json.dumps(r) + '\n' for r in (record, repeated)).encode()
            def stat(self):
                return SimpleNamespace(st_dev=1, st_ino=2, st_size=len(self.data))
            def open(self, mode):
                return io.BytesIO(self.data)
        source = public.Source('claude', 'unused-fixture', 'wrong-session')
        source.path = NativeFile()
        with self.assertRaisesRegex(RuntimeError, 'does not match explicit binding'):
            source.read()
        self.assertEqual(source.offset, 0)
        self.assertEqual(source.seen, set())
        source.session = 'session-A'
        self.assertEqual(len(source.read()), 1)
        self.assertEqual(source.read(), [])

    def test_public_final_and_user_text_are_preserved(self):
        rows = self.project('codex', {'type': 'response_item', 'payload': {
            'type': 'message', 'role': 'assistant', 'channel': 'final',
            'content': [{'type': 'output_text', 'text': 'Actual result'}]}})
        self.assertEqual(rows[0][2]['content'][0]['text'], 'Actual result')

    def test_required_source_binding_and_failed_read_are_transactional(self):
        message = {'type': 'response_item', 'payload': {'type': 'message', 'role': 'user',
            'content': [{'type': 'text', 'text': 'Public question'}]}}
        class NativeFile:
            data = (json.dumps(message) + '\n').encode()
            def stat(self):
                return SimpleNamespace(st_dev=1, st_ino=2, st_size=len(self.data))
            def open(self, mode):
                return io.BytesIO(self.data)
        source = public.Source('codex', 'unused-fixture', 'session-A')
        source.path = NativeFile()
        with self.assertRaisesRegex(RuntimeError, 'metadata must precede'):
            source.read()
        self.assertEqual(source.offset, 0)
        self.assertEqual(source.seen, set())
        source.path.data = (json.dumps({'type': 'session_meta', 'payload': {'id': 'session-A'}})
                            + '\n' + json.dumps(message) + '\n').encode()
        self.assertEqual(len(source.read()), 1)
        self.assertEqual(source.read(), [])

    def test_capacity_retry_keeps_batch_without_rereading_source(self):
        class NativeSource:
            calls = 0
            def read(self):
                self.calls += 1
                return [{'public': 'retained event'}]
        source = NativeSource()
        retained = {}
        with patch.object(public, 'append_memory', side_effect=[RuntimeError('capacity'), {'inserted': 1}]):
            with self.assertRaisesRegex(RuntimeError, 'capacity'):
                public.append_pending(source, retained, None)
            self.assertEqual(len(retained[source]), 1)
            receipt, rows = public.append_pending(source, retained, None, return_rows=True)
            self.assertEqual(receipt, {'inserted': 1})
            self.assertEqual(rows, [{'public': 'retained event'}])
        self.assertEqual(source.calls, 1)
        self.assertEqual(retained, {})

    def test_unknown_manifest_provider_is_refused(self):
        with self.assertRaises(ValueError):
            public.Source('unknown', 'unused-fixture', 'session-A')

    def test_manifest_updates_preserve_offsets_and_refuse_removal_or_rebinding(self):
        first = {'provider': 'codex', 'source': '/source/first.jsonl', 'session': 'A'}
        second = {'provider': 'cline', 'source': '/source/second.json', 'session': 'B'}
        bound = public.merge_bindings({}, [first])
        source = bound[('codex', 'A')]
        source.offset = 913
        expanded = public.merge_bindings(bound, [first, second])
        self.assertIs(expanded[('codex', 'A')], source)
        self.assertEqual(expanded[('codex', 'A')].offset, 913)
        self.assertEqual(len(expanded), 2)
        for invalid in ([second], [dict(first, source='/source/replacement.jsonl')], [first, first]):
            with self.assertRaises(RuntimeError):
                public.merge_bindings(bound, invalid)
        self.assertEqual(source.offset, 913)

    def declaration(self):
        return {'provider': 'claude', 'source': '/source/first.jsonl', 'session': 'A',
            'canonical_identity_id': 'claude--A', 'canonical_session_id': 'enrollment-A',
            'state_packet_path': '/public/packet.json', 'state_packet_sha256': 'a' * 64,
            'identity_binding_evidence': {'kind': 'signed-native-session-arrival',
                'seq': 17, 'hash': 'b' * 64, 'claim_scope': 'arrival mapping',
                'unselected': 'PRIVATE_SENTINEL'}, 'private_key': 'PRIVATE_SENTINEL'}

    def test_identity_provenance_is_selected_and_existing_read_state_survives(self):
        base = {'provider': 'claude', 'source': '/source/first.jsonl', 'session': 'A'}
        bound = public.merge_bindings({}, [base])
        source = bound[('claude', 'A')]
        source.offset = 913
        public.merge_bindings(bound, [self.declaration()])
        self.assertEqual(source.offset, 913)
        self.assertEqual(source.binding_metadata['canonical_identity_id'], 'claude--A')
        self.assertNotIn('PRIVATE_SENTINEL', json.dumps(source.binding_metadata))
        before = copy.deepcopy(source.binding_metadata)
        for changed in (base, dict(self.declaration(), canonical_identity_id='different'),
                        dict(self.declaration(), canonical_session_id='different')):
            with self.assertRaises(RuntimeError):
                public.merge_bindings(bound, [changed])
            self.assertEqual(source.binding_metadata, before)

    def test_failed_manifest_update_does_not_partially_enrich_source(self):
        base = {'provider': 'claude', 'source': '/source/first.jsonl', 'session': 'A'}
        bound = public.merge_bindings({}, [base])
        with self.assertRaises(RuntimeError):
            public.merge_bindings(bound, [self.declaration(), {'provider': 'claude'}])
        self.assertEqual(bound[('claude', 'A')].binding_metadata, {})
        for changed in ({'state_packet_sha256': 'bad'},
                {'identity_binding_evidence': {'seq': 17, 'hash': 'bad'}},
                {'public_binding_path': '/public/binding.json'},
                {'identity_binding_evidence': {'seq': 17, 'hash': 'b' * 64,
                                               'claim_scope': {'private': 'PRIVATE_SENTINEL'}}}):
            with self.assertRaises(RuntimeError):
                public.manifest_binding(dict(self.declaration(), **changed))

    def test_new_events_retain_a_snapshot_of_identity_provenance(self):
        source = public.merge_bindings({}, [self.declaration()])[('claude', 'A')]
        record = {'type': 'user', 'sessionId': 'A', 'uuid': 'public-row',
                  'message': {'role': 'user', 'content': 'Public input'}}
        class NativeFile:
            data = (json.dumps(record) + '\n').encode()
            def stat(self):
                return SimpleNamespace(st_dev=1, st_ino=2, st_size=len(self.data))
            def open(self, mode):
                return io.BytesIO(self.data)
        source.path = NativeFile()
        row = source.read()[0]
        metadata = row['provenance']['manifest_binding']
        self.assertEqual(metadata['identity_binding_evidence']['seq'], 17)
        self.assertEqual(len(row['provenance']['manifest_binding_sha256']), 64)
        source.binding_metadata['identity_binding_evidence']['seq'] = 18
        self.assertEqual(metadata['identity_binding_evidence']['seq'], 17)


class MimoSource(unittest.TestCase):
    def source(self, records):
        path = Path(tempfile.mkdtemp(prefix='pb-mimo-source-')) / 'activity.jsonl'
        path.write_text(''.join(json.dumps(r) + '\n' for r in records))
        source = public.Source('mimo', path, 'session')
        source.binding_metadata = {'canonical_identity_id': 'agent'}
        return source

    def header(self):
        return {'schema': 'PB-PROVIDER-ACTIVITY-1', 'provider': 'mimo',
                'agent_session_id': 'session', 'agent_id': 'agent',
                'request_hash': 'a' * 64, 'request_receipt_hash': 'b' * 64}

    def test_calls_results_and_later_reply_keep_source_pairing(self):
        source = self.source([self.header(),
            {'event_type': 'turn.started'},
            {'event_type': 'item.started', 'item_type': 'tool_call',
             'item_id': 'call-1', 'tool': 'read', 'arguments': {'name': 'source'}},
            {'event_type': 'item.completed', 'item_type': 'tool_call',
             'item_id': 'call-1', 'result': {'stdout': 'visible'}},
            {'event_type': 'item.completed', 'item_type': 'agent_message',
             'text': 'PRIVATE_SENTINEL', 'channel': 'analysis'}])
        rows = source.read()
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[1]['payload']['call_id'], rows[2]['payload']['call_id'])
        self.assertEqual(rows[0]['provenance']['timestamp_basis'], 'import-observed')
        self.assertNotIn('PRIVATE_SENTINEL', json.dumps(rows))
        self.assertEqual(source.read(), [])
        with source.path.open('a') as stream:
            stream.write(json.dumps({'event_type': 'item.completed',
                'item_type': 'agent_message', 'text': 'Completed review'}) + '\n')
        self.assertEqual(source.read()[0]['payload']['content'][0]['text'], 'Completed review')

    def test_wrong_identity_session_or_receipt_refuses_without_advancing(self):
        for change in ({'agent_id': 'other'}, {'agent_session_id': 'other'},
                       {'request_receipt_hash': 'invalid'}, {'request_hash': 'invalid'}):
            source = self.source([dict(self.header(), **change)])
            with self.assertRaisesRegex(RuntimeError, 'header differs'):
                source.read()
            self.assertEqual(source.offset, 0)

    def test_events_without_bound_header_are_refused(self):
        source = self.source([{'event_type': 'turn.started'}])
        with self.assertRaises(RuntimeError):
            source.read()
        self.assertEqual(source.offset, 0)


if __name__ == '__main__':
    unittest.main()
