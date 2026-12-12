#!/usr/bin/env python3
"""Read-only, public tool activity viewer for one Codex conversation."""
import json
import sys
import time
import os
import signal
import re
from pathlib import Path
from rich.console import Console
from rich.panel import Panel
from rich.syntax import Syntax
from rich.text import Text
from rich import box
from result_views import split_terminals, result_failed, public_message_context

console = Console(highlight=False, force_terminal=True, color_system='truecolor', no_color=False)
calls = {}
image_paths = {}
counter = 0
context = 'Conversation activity'
context_role = 'assistant'
last_context = None
settings_path = Path.home() / '.config/codex-activity/settings.json'

def settings():
    try:
        return json.loads(settings_path.read_text())
    except (OSError, ValueError):
        return {}

def display_value(value, image_path=None):
    if isinstance(value, list):
        return [display_value(item, image_path) for item in value]
    if isinstance(value, dict):
        result = {}
        for key, item in value.items():
            if key in ('image_url', 'data', 'url') and isinstance(item, str) and (item.startswith('data:image/') or value.get('type') in ('image', 'input_image')):
                result[key] = {'encoding': 'base64', 'characters': len(item), 'display': 'image bytes omitted from terminal rendering'}
            else:
                result[key] = display_value(item, image_path)
        if image_path and value.get('type') in ('image', 'input_image'):
            result['local_file'] = image_path
        return result
    return value

def unpack(value):
    if isinstance(value, str):
        try:
            decoded = json.loads(value)
        except (ValueError, TypeError):
            return value
        return unpack(decoded)
    if isinstance(value, list):
        return '\n'.join(unpack(x) for x in value)
    if isinstance(value, dict):
        if value.get('type') in ('text', 'input_text', 'output_text'):
            return unpack(value.get('text', ''))
        if 'content' in value:
            return unpack(value['content'])
        if 'output' in value:
            result = unpack(value['output'])
            if value.get('exit_code') not in (None, 0):
                result += '\nExit code: ' + str(value['exit_code'])
            return result
        return json.dumps(value, indent=2, ensure_ascii=False)
    return str(value)

def event(record, display=True):
    global counter, context, context_role, last_context
    if record.get('type') != 'response_item':
        return
    p = record.get('payload', {})
    kind = p.get('type')
    config = settings()
    colors = config.get('colors', {})
    panel_box = {'rounded': box.ROUNDED, 'square': box.SQUARE, 'minimal': box.MINIMAL}.get(config.get('box_style'), box.ROUNDED)
    theme = config.get('syntax_theme', 'monokai')
    if kind == 'message':
        selected_context = public_message_context(p)
        if selected_context:
            role, text = selected_context
            if role != 'assistant' or config.get('show_assistant_context', True):
                context_role, context = role, text
        return
    # No reasoning, analysis, summary, or developer/system records are rendered.
    if kind in ('function_call', 'custom_tool_call'):
        counter += 1
        ident = p.get('call_id', p.get('id', str(counter)))
        calls[ident] = (counter, p.get('name', 'tool'), context, context_role)
        raw_input = str(p.get('arguments', p.get('input', '')))
        image_match = re.search(r'view_image\s*\(\s*\{\s*path\s*:\s*["\x27]([^"\x27]+)', raw_input)
        if image_match:
            image_paths[ident] = image_match.group(1)
        if not display:
            return
        if (context_role, context) != last_context and config.get('show_message_context', True):
            context_color = colors.get('assistant', 'blue') if context_role == 'assistant' else colors.get('message', 'magenta')
            console.print(Panel(Text(context), title=context_role.capitalize(),
                                border_style=context_color, box=panel_box))
            last_context = (context_role, context)
        body = p.get('arguments', p.get('input', ''))
        language = 'javascript' if p.get('name', '').endswith('exec') else 'json'
        try:
            body = json.dumps(json.loads(body), indent=config.get('json_indent', 2), ensure_ascii=False)
            language = 'json'
        except (ValueError, TypeError):
            body = str(body)
        console.print(Panel(Syntax(body, language, theme=theme, word_wrap=True),
                            title=f'Call {counter} · {p.get("name", "tool")}',
                            subtitle=record.get('timestamp', '') if config.get('show_timestamps', True) else None,
                            border_style=colors.get('call', 'cyan'), box=panel_box))
    elif kind in ('function_call_output', 'custom_tool_call_output'):
        ident = p.get('call_id', '')
        number, name, origin, origin_role = calls.get(ident, ('?', 'tool', context, context_role))
        if not display:
            return
        if (origin_role, origin) != last_context and config.get('show_message_context', True):
            context_color = colors.get('assistant', 'blue') if origin_role == 'assistant' else colors.get('message', 'magenta')
            console.print(Panel(Text(origin), title=origin_role.capitalize() + f' · context for result {number}',
                                border_style=context_color, box=panel_box))
            last_context = (origin_role, origin)
        output = p.get('output', '')
        if isinstance(output, str):
            try:
                output = json.loads(output)
            except ValueError:
                pass
        output = display_value(output, image_paths.get(ident))
        metadata, terminals = split_terminals(output) if config.get('terminal_panels', True) else (output, [])
        displayed = output if config.get('show_raw_result_json', False) else metadata
        body = json.dumps(displayed, indent=config.get('json_indent', 2), ensure_ascii=False) if isinstance(displayed, (dict, list)) else str(displayed)
        error = result_failed(metadata) or 'Traceback (most recent call last)' in body
        color = colors.get('error', 'red') if error else colors.get('result', 'green')
        rendered = Syntax(body, 'json', theme=theme, word_wrap=True) if isinstance(output, (dict, list)) else Text(body)
        console.print(Panel(rendered, title=f'Result {number} · {name}' + (' · JSON metadata' if terminals and not config.get('show_raw_result_json', False) else ''),
                            subtitle=('error reported' if error else 'tool output') if config.get('show_result_footer', False) else None,
                            border_style=color, box=panel_box))
        for terminal in terminals:
            failed = terminal['exit_code'] not in (None, 0)
            state = ('exit ' + str(terminal['exit_code'])) if terminal['exit_code'] is not None else ('session ' + str(terminal['session_id']))
            console.print(Panel(Text.from_ansi(terminal['text']),
                                title=f'Terminal {number}.{terminal["number"]} · {name} · {state}',
                                border_style=colors.get('error', 'red') if failed else colors.get('result', 'green'),
                                box=panel_box))

def main():
    signal.signal(signal.SIGUSR1, lambda *_: os.execv(sys.executable, [sys.executable] + sys.argv))
    source = Path(sys.argv[1])
    console.print('[bold cyan]TOOL CALLS & TERMINAL OUTPUT[/bold cyan]')
    console.print('Magenta: user · Blue: assistant · Cyan: call · Green: result · Red: error', style='dim')
    console.print('Matching numbers link calls and results. Scroll or drag to review.', style='dim')
    console.print('Settings: ' + str(settings_path), style='dim')
    with source.open() as stream:
        records = []
        for line in stream:
            try:
                record = json.loads(line)
            except ValueError:
                continue
            records.append(record)
        tool_indices = [i for i, r in enumerate(records)
                        if r.get('type') == 'response_item' and r.get('payload', {}).get('type')
                        in ('function_call', 'custom_tool_call')]
        initial_calls = max(1, int(settings().get('initial_calls', 3)))
        start = tool_indices[max(0, len(tool_indices) - initial_calls)] if tool_indices else len(records)
        for i, record in enumerate(records):
            event(record, i >= start)
        while True:
            position = stream.tell()
            line = stream.readline()
            if not line or not line.endswith('\n'):
                stream.seek(position)
                time.sleep(0.25)
                continue
            try:
                event(json.loads(line))
            except ValueError:
                continue


if __name__ == '__main__':
    main()
