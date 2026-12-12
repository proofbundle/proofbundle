"""Display derivatives for public tool results; source records are never modified."""
import json


def split_terminals(value):
    """Return JSON metadata plus terminal chunks from recognized exec envelopes."""
    terminals = []

    def visit(item, depth=0):
        if depth > 32:
            return item
        if isinstance(item, list):
            return [visit(child, depth + 1) for child in item]
        if not isinstance(item, dict):
            return item
        if (isinstance(item.get('output'), str)
                and ('exit_code' in item or 'session_id' in item)
                and ('wall_time_seconds' in item or 'chunk_id' in item)):
            number = len(terminals) + 1
            terminals.append({'text': item['output'], 'exit_code': item.get('exit_code'),
                              'session_id': item.get('session_id'), 'number': number})
            result = {key: visit(child, depth + 1) for key, child in item.items() if key != 'output'}
            result['output_display'] = {'terminal_panel': number, 'characters': len(item['output'])}
            return result
        result = {}
        for key, child in item.items():
            # Tool transport text can wrap a JSON exec envelope. Decode only if
            # it contains a recognized terminal, never arbitrary terminal text.
            if key == 'text' and item.get('type') in ('text', 'input_text', 'output_text') and isinstance(child, str):
                try:
                    decoded = json.loads(child)
                except (ValueError, TypeError):
                    decoded = None
                before = len(terminals)
                transformed = visit(decoded, depth + 1)
                if len(terminals) != before:
                    result[key + '_json_display'] = transformed
                    continue
            result[key] = visit(child, depth + 1)
        return result

    metadata = visit(value)
    return metadata, terminals


def result_failed(value):
    if isinstance(value, dict):
        if value.get('isError') is True:
            return True
        if isinstance(value.get('exit_code'), int) and value['exit_code'] != 0:
            return True
        return any(result_failed(child) for child in value.values())
    if isinstance(value, list):
        return any(result_failed(child) for child in value)
    return False


def public_message_context(payload):
    """Select public conversational context, excluding transport/control records."""
    if payload.get('type') != 'message' or payload.get('channel') in ('analysis', 'summary'):
        return None
    role = payload.get('role')
    if role == 'assistant':
        if payload.get('phase') != 'commentary' and payload.get('channel') != 'commentary':
            return None
    elif role != 'user':
        return None
    text = '\n'.join(block.get('text', '') for block in payload.get('content', [])
                     if block.get('type') in ('input_text', 'text', 'output_text'))
    if not text.strip():
        return None
    if role == 'user' and text.lstrip().startswith(('# AGENTS.md', '<environment_context>',
                                                  '<codex_internal_context', '<codex_delegation>')):
        return None
    return role, text
