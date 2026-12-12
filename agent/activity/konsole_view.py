#!/usr/bin/python3
"""Attach an existing tmux agent and its native activity in one Konsole tab."""
import argparse
import json
import os
from pathlib import Path
import shlex
import subprocess
import time


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--service', default=os.environ.get('KONSOLE_DBUS_SERVICE'))
    parser.add_argument('--window', default='1')
    parser.add_argument('--label', required=True)
    parser.add_argument('--tmux-target', required=True)
    parser.add_argument('--provider', choices=['codex', 'cline', 'claude'], required=True)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--session', required=True)
    parser.add_argument('--renderer-dir', type=Path, required=True)
    parser.add_argument('--receipt', type=Path, required=True)
    args = parser.parse_args()
    if not args.service or not args.service.startswith('org.kde.konsole-'):
        parser.error('An existing Konsole D-Bus service is required')
    if args.receipt.exists():
        parser.error('Receipt already exists; inspect the existing panel before creating another')
    if not args.source.is_file() or not (args.renderer_dir / 'activity_view.py').is_file():
        parser.error('Bound native source or existing renderer is missing')
    subprocess.run(['tmux', 'has-session', '-t', args.tmux_target], check=True)
    env = dict(os.environ)
    env.setdefault('DBUS_SESSION_BUS_ADDRESS', 'unix:path=/run/user/' + str(os.getuid()) + '/bus')

    def q(path, method, *values):
        return subprocess.check_output(['qdbus', args.service, path, method, *map(str, values)],
                                       env=env, text=True).strip()

    def receipt(event, **fields):
        with args.receipt.open('a') as stream:
            stream.write(json.dumps({'event': event, 'service': args.service,
                'provider': args.provider, 'native_session': args.session, **fields}) + '\n')
            stream.flush()
            os.fsync(stream.fileno())

    def create(label):
        sid = q('/Windows/' + args.window, 'newSession', 'ProofBundle', str(Path.home()))
        receipt('terminal-created', konsole_session=sid, label=label)
        q('/Sessions/' + sid, 'setTitle', 1, label)
        for mode in (0, 1):
            q('/Sessions/' + sid, 'setTabTitleFormat', mode, label)
        q('/Sessions/' + sid, 'setHistorySize', -1)
        return sid

    def client(sid):
        pid = q('/Sessions/' + sid, 'processId')
        for _ in range(40):
            rows = subprocess.check_output(['tmux', 'list-clients', '-F',
                '#{client_pid}\t#{client_tty}\t#{session_name}'], text=True).splitlines()
            for row in rows:
                found = row.split('\t')
                if len(found) == 3 and found[0] == pid:
                    return found
            time.sleep(0.05)
        raise RuntimeError('New terminal did not enter its expected tmux shell; existing agents untouched')

    left = create(args.label)
    right = create('Activity')
    left_client = client(left)
    right_client = client(right)
    # Both clients are newly created empty shells. An existing agent session is
    # attached by switching the client, never by starting a duplicate provider.
    for found in (left_client, right_client):
        command = subprocess.check_output(['tmux', 'display-message', '-p', '-t', found[2],
            '#{pane_current_command}'], text=True).strip()
        if command not in {'bash', 'zsh', 'sh'}:
            raise RuntimeError('New terminal is already running work; refusing to replace it')
    subprocess.run(['tmux', 'switch-client', '-c', left_client[1], '-t', args.tmux_target], check=True)
    command = ['/usr/bin/python3', str(Path(__file__).with_name('native_public.py')),
        '--provider', args.provider, '--source', str(args.source), '--session', args.session,
        '--renderer-dir', str(args.renderer_dir)]
    subprocess.run(['tmux', 'detach-client', '-t', right_client[1], '-E', shlex.join(command)], check=True)
    q('/Windows/' + args.window, 'setCurrentSession', left)
    q('/konsole/MainWindow_' + args.window, 'org.kde.KMainWindow.activateAction', 'split-view-left-right-next-tab')
    receipt('paired', conversation_session=left, activity_session=right,
        tmux_target=args.tmux_target, source=str(args.source), activity_pid=int(right_client[0]),
        history='native-konsole', spare_shell_sessions=[left_client[2], right_client[2]])
    print(json.dumps({'conversation_session': left, 'activity_session': right,
                      'receipt': str(args.receipt)}))


if __name__ == '__main__':
    main()
