#!/usr/bin/env python3
"""Re-execute every counted November provider in an isolated read-only subprocess."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

TABLES = ('results_digest.clean.tsv', 'results_sig.tsv', 'results_test.tsv')
COUNTS = ('cases', 'pass', 'fail', 'error')
IMPORT = re.compile(r"""(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"](\.[^'"]+)['"]""")
SOURCE_EXTENSIONS = {'.js', '.mjs', '.cjs', '.json'}
PROTECTED = re.compile(r'(?:^|[/.\-_])(?:auth|credentials?|secrets?|tokens?|seeds?|private[_.-]?keys?|keys)(?:[/.\-_]|$)', re.I)


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def source_closure(start, keyfiles):
    visible = {}
    todo = [start]
    while todo:
        path = Path(__import__('os').path.normpath(str(todo.pop())))
        if path in visible or not path.is_file():
            continue
        target = path.resolve(strict=True)
        if (str(path) in keyfiles or str(target) in keyfiles or
                PROTECTED.search(str(path)) or PROTECTED.search(str(target))):
            continue
        if path.suffix not in SOURCE_EXTENSIONS or target.stat().st_size > 8 * 1024 * 1024:
            continue
        visible[path] = target
        if path.suffix == '.json':
            continue
        for directory in list(path.parents)[:5]:
            package = directory / 'package.json'
            if package.is_file():
                todo.append(package)
                break
        for import_path in IMPORT.findall(target.read_text(errors='replace')):
            base = path.parent / import_path
            for option in (base, base.with_suffix('.js'), base.with_suffix('.mjs'), base / 'index.js'):
                if option.is_file():
                    todo.append(option)
                    break
    return visible


def replay(job, archive, corrected, definition, node, keyfiles, manifest):
    kind, provider_id, provider_path = job
    path = Path(provider_path)
    visible = source_closure(path, keyfiles)
    if path not in visible:
        return job, {'status': 'PROVIDER_NOT_EXPOSED', 'rows': {}}
    harness = archive / 'harness_digest.mjs' if kind == 'digest' else corrected
    inputs = (harness, archive / 'vectors.jsonl.gz', manifest)
    if kind == 'sig':
        inputs += (definition,)
    command = ['bwrap', '--unshare-net', '--unshare-pid', '--die-with-parent', '--clearenv',
               '--ro-bind', '/usr', '/usr', '--symlink', 'usr/lib', '/lib',
               '--symlink', 'usr/lib64', '/lib64', '--symlink', 'usr/bin', '/bin',
               '--ro-bind', str(node), str(node), '--chdir', '/']
    for file in inputs:
        command += ['--ro-bind', str(file.resolve(strict=True)), str(file)]
    for original, target in visible.items():
        command += ['--ro-bind', str(target), str(original)]
    command += ['--', str(node), str(harness), '--one', provider_id, '--manifest', str(manifest),
                '--vectors', str(archive / 'vectors.jsonl.gz')]
    if kind == 'sig':
        command += ['--definition', str(definition)]
    report = {'providerSha256': digest(visible[path]), 'rows': {},
              'dependencyFiles': len(visible)}
    try:
        process = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                 text=True, errors='replace', timeout=120 if kind == 'sig' else 50)
    except subprocess.TimeoutExpired:
        report['status'] = 'TIMEOUT'
        return job, report
    for values in csv.reader(process.stdout.splitlines(), delimiter='\t'):
        if len(values) < 10 or values[0] != provider_id or not all(v.isdigit() for v in values[5:9]):
            continue
        report['rows'][values[3]] = {**dict(zip(COUNTS, map(int, values[5:9]))),
                                    'verdict': values[9]}
    report['status'] = 'RESULT' if report['rows'] else 'NO_VALID_RESULT'
    report['exitCode'] = process.returncode
    return job, report


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for field in ('archive', 'corrected', 'definition', 'node', 'keyfile-index', 'output'):
        cli.add_argument('--' + field, required=True, type=Path)
    cli.add_argument('--workers', type=int, default=2)
    cli.add_argument('--only-provider', action='append')
    args = cli.parse_args()
    archive, corrected, definition, node = (
        p.absolute() for p in (args.archive, args.corrected, args.definition, args.node))
    keyfiles = set()
    with args.keyfile_index.open() as stream:
        for line in stream:
            keyfiles.update(v for v in line.rstrip('\n').split('\t') if v.startswith('/'))
    work = args.output.absolute()
    work.mkdir()
    table_rows = {}
    jobs = {}
    for name in TABLES:
        with (archive / name).open() as source:
            rows = list(csv.DictReader(source, delimiter='\t'))
        table_rows[name] = rows
        for row in rows:
            if int(row['cases']) and (not args.only_provider or row['impl_id'] in args.only_provider):
                jobs[(row['kind'], row['impl_id'], row['path'])] = None

    manifest = archive / 'impl_manifest.json'
    if not 1 <= args.workers <= 16:
        raise ValueError('workers must be in [1, 16]')
    statuses = Counter()
    print(json.dumps({'type':'start','total':len(jobs),'completed':0}), flush=True)
    with (work / 'provider-results.ndjson').open('x') as detail:
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            futures = [pool.submit(replay, job, archive, corrected, definition, node, keyfiles, manifest)
                       for job in jobs]
            for completed, future in enumerate(as_completed(futures), 1):
                job, result = future.result()
                jobs[job] = result
                statuses[result['status']] += 1
                event = {'kind':job[0],'id':job[1],'path':job[2],**result}
                detail.write(json.dumps(event) + '\n')
                detail.flush()
                print(json.dumps({'type':'provider','completed':completed,'total':len(jobs),
                                  'implementation':job[1],'kind':job[0],'status':result['status']}),
                      flush=True)

    historical = Counter()
    replayed = Counter()
    replay_rows = 0
    with (work / 'matrix.tsv').open('x') as stream:
        writer = csv.writer(stream, delimiter='\t', lineterminator='\n')
        writer.writerow(('historical_table', 'implementation_id', 'provider_set', 'source_path',
                         'algorithm', 'provider_sha256_now', 'historical_verdict',
                         *('historical_' + k for k in COUNTS), 'replay_disposition',
                         *('replay_' + k for k in COUNTS)))
        for table, rows in table_rows.items():
            for row in rows:
                old = {key: int(row[key]) for key in COUNTS}
                historical.update(old)
                provider = jobs.get((row['kind'], row['impl_id'], row['path'])) or {}
                current = provider.get('rows', {}).get(row['scheme'])
                if current:
                    replayed.update({key: current[key] for key in COUNTS})
                    replay_rows += 1
                status = (current['verdict'] if current else provider.get('status', 'SKIPPED_NOT_COUNTED'))
                writer.writerow([table, row['impl_id'], row['set'], row['path'], row['scheme'],
                                 provider.get('providerSha256', ''), row['verdict'],
                                 *(old[key] for key in COUNTS), status,
                                 *(current[key] if current else '' for key in COUNTS)])
    result = {'schema': 'proofbundle-implementation-matrix-replay/v1',
              'historical': historical, 'historicalTableSha256': {name: digest(archive / name) for name in TABLES},
              'replayed': replayed, 'replayedHistoricalRows': replay_rows,
              'scope': 'rows with recorded cases, using original receipt paths',
              'providersByDisposition': statuses, 'executor': {
                  'historicalDigest': digest(archive / 'harness_digest.mjs'),
                  'historicalSignature': digest(archive / 'harness_sig.mjs'),
                  'definitionAwareSignature': digest(corrected), 'nodeBinary': digest(node),
              },
              'vectorSources': {'archiveSha256': digest(archive / 'vectors.jsonl.gz'),
                                'definitionSha256': digest(definition)}}
    with (work / 'summary.json').open('x') as stream:
        json.dump(result, stream, indent=2, sort_keys=True)
        stream.write('\n')
    print(json.dumps({'type':'complete','summary':result}), flush=True)


if __name__ == '__main__':
    main()
