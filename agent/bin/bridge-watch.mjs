#!/usr/bin/env node
/**
 * bridge-watch — live tail of the agent bridge lineage.
 *
 * Prints every sealed envelope, decoded to one readable line, as agents
 * seal them — whether sealed via the HTTP broker or the offline CLI (same
 * append-locked file either way, see bridge.mjs). Reads existing history
 * first, then tails new appends.
 *
 *   proofbundle bridge-watch [--from SEQ] [--json] [--agent ID]
 */
import { closeSync, existsSync, fstatSync, openSync, readSync, watch } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { StringDecoder } from 'node:string_decoder';

const BRIDGE_DIR = join(homedir(), '.proofbundle', 'bridge');
const LOG_FILE = join(BRIDGE_DIR, 'lineage.jsonl');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { args[a.slice(2)] = argv[i + 1] === undefined || argv[i + 1]?.startsWith('--') ? true : argv[i + 1]; if (typeof args[a.slice(2)] !== 'boolean') i++; }
    else args._.push(a);
  }
  return args;
}

function summarizePayload(env) {
  const p = env.payload;
  if (!p) return '(no payload)';
  if (p.encrypted) return '[encrypted]';
  const body = p.body || {};
  if (body.resolve_seq !== undefined) return `verdict on seq ${body.resolve_seq}: ${body.outcome}`;
  // Generic path first: every claim/coordination/stand-down/etc. message this
  // mesh actually produces carries a free-text `message` under some `kind` —
  // special-casing each kind string is a losing game against agents that
  // invent new ones. Show what's readable; only fall back to a raw key dump
  // when there's truly nothing to read.
  if (typeof body.message === 'string') {
    const label = typeof body.kind === 'string' ? body.kind : 'note';
    const target = body.to ? ` -> ${body.to}` : '';
    return `${label}${target}: ${truncate(body.message)}`;
  }
  const keys = Object.keys(body);
  return keys.length ? `{${keys.join(',')}}` : '(empty)';
}

function truncate(s, n = 90) {
  if (typeof s !== 'string') return String(s);
  return s.length > n ? s.slice(0, n) + '…' : s;
}

function formatLine(env, { json }) {
  if (json) return JSON.stringify(env);
  const ts = env.timestamp ? env.timestamp.replace('T', ' ').replace(/\.\d+Z$/, 'Z') : '?';
  const from = env.from?.agent_id || '?';
  const fp = env.from?.key_fingerprint ? env.from.key_fingerprint.slice(0, 8) : '????????';
  const type = env.payload_type || '?';
  return `[${ts}] seq=${String(env.seq).padStart(4)} ${from.padEnd(20)} (${fp}) ${type.padEnd(12)} ${summarizePayload(env)}`;
}

export function followLineage(path, onRecord) {
  let device, inode, offset = 0, pending = '';
  let decoder = new StringDecoder('utf8');
  const buffer = Buffer.alloc(64 * 1024);
  function consume(chunk) {
    const text = decoder.write(chunk);
    let start = 0;
    let end = text.indexOf('\n');
    while (end !== -1) {
      const line = pending + text.slice(start, end);
      pending = '';
      start = end + 1;
      end = text.indexOf('\n', start);
      if (!line.trim()) continue;
      let record;
      try { record = JSON.parse(line); }
      catch { continue; }
      onRecord(record);
    }
    pending += text.slice(start);
  }
  return () => {
    let fd;
    try { fd = openSync(path, 'r'); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      inode = undefined;
      return;
    }
    try {
      const { dev, ino, size } = fstatSync(fd);
      if (dev !== device || ino !== inode || size < offset) {
        device = dev;
        inode = ino;
        offset = 0;
        pending = '';
        decoder = new StringDecoder('utf8');
      }
      while (offset < size) {
        const read = readSync(fd, buffer, 0, Math.min(buffer.length, size - offset), offset);
        if (!read) break;
        offset += read;
        consume(buffer.subarray(0, read));
      }
    } finally {
      closeSync(fd);
    }
  };
}

export function runBridgeWatch(argv = process.argv.slice(3)) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(`Usage: proofbundle bridge-watch [--from SEQ] [--agent ID] [--json]

Read the local bridge lineage and follow new entries. Press Ctrl+C to stop.

  --from SEQ   Start at this sequence (inclusive)
  --agent ID   Show records sent by this agent
  --json       Print the exact envelope as JSON
  -h, --help   Show this help
`);
    return;
  }
  const args = parseArgs(argv);
  const fromSeq = args.from !== undefined ? Number(args.from) : 0;
  const agentFilter = args.agent || null;
  const json = !!args.json;

  if (!existsSync(BRIDGE_DIR)) {
    console.error(`No bridge state at ${BRIDGE_DIR} — nothing to watch yet.`);
    process.exit(1);
  }

  console.error(`# watching ${LOG_FILE}${agentFilter ? ` (agent=${agentFilter})` : ''} — Ctrl-C to stop`);

  let lastSeq = -1;
  const emit = (env) => {
    if (!Number.isSafeInteger(env?.seq)) return;
    if (env.seq < fromSeq) return;
    if (agentFilter && env.from?.agent_id !== agentFilter) return;
    if (env.seq <= lastSeq) return; // already printed
    lastSeq = env.seq;
    console.log(formatLine(env, { json }));
  };

  const readAvailable = followLineage(LOG_FILE, emit);
  readAvailable();
  const poll = () => {
    try { readAvailable(); }
    catch { /* Temporary read failure; the next tick retries. */ }
  };

  // fs.watch is unreliable across editors/renames on some filesystems;
  // pair it with a slow poll as a correctness backstop, not just for speed.
  try {
    watch(BRIDGE_DIR, { persistent: true }, (_event, filename) => {
      if (filename === 'lineage.jsonl') poll();
    });
  } catch { /* fall through to poll-only */ }
  const interval = setInterval(poll, 1000);

  process.on('SIGINT', () => { clearInterval(interval); process.exit(0); });
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  runBridgeWatch(process.argv.slice(2));
}
