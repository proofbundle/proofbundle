import importlib.util
import copy
import io
import json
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


if __name__ == '__main__':
    unittest.main()
