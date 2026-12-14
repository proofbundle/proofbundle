// Read-only live terminal tail of the ProofBundle verifier-relay ledger.
// Opens relay.sqlite with readOnly + query_only so watching never blocks or
// mutates the relay, and polls incrementally by seq (constant memory).
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_RELAY_DIR } from '../agent/verifier-relay.mjs';

const tty = process.stdout.isTTY;
const paint = (code, s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
const dim = (s) => paint('2', s);
const bold = (s) => paint('1', s);

function outcomeBadge(outcome) {
  if (outcome === 'VERIFIED') return paint('32', 'VERIFIED');
  if (outcome === 'policy-denied') return paint('33', 'DENIED');
  return paint('31', outcome);
}

function localTime(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleTimeString('en-US', { hour12: false });
}

export function formatRelayRow(row, { full = false, width = 110 } = {}) {
  const arrow = `${row.from_agent} ${bold('──►')} ${row.to_agent}`;
  const head = `${dim(localTime(row.created_utc))}  ${bold('#' + row.seq)}  ${arrow}  ${dim('[' + row.kind + ']')} ${outcomeBadge(row.outcome)}  ${dim(row.record_sha256.slice(0, 10))}`;
  let body = row.payload_text ?? '';
  if (!full) {
    body = body.replace(/\s+/g, ' ').trim();
    if (body.length > width) body = body.slice(0, width - 1) + '…';
  }
  const indented = body.split('\n').map((line) => '    ' + line).join('\n');
  return `${head}\n${indented}`;
}

export async function watchRelay(options = {}) {
  const rootDir = path.resolve(options.rootDir || process.env.PROOFBUNDLE_RELAY_DIR || DEFAULT_RELAY_DIR);
  const dbPath = path.join(rootDir, 'relay.sqlite');
  if (!fs.existsSync(dbPath)) throw new Error('Relay database not found: ' + dbPath);
  const replay = Math.min(Math.max(0, options.replay ?? 15), 200);
  const intervalMs = Math.min(Math.max(200, options.intervalMs ?? 750), 10000);
  const agentId = options.agent ?? null;
  const full = options.full === true;

  const db = new DatabaseSync(dbPath, { readOnly: true });
  db.exec('PRAGMA query_only = ON');

  let stopped = false;
  const stop = () => { stopped = true; };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  const filterSql = agentId ? ' AND (from_agent = ? OR to_agent = ?)' : '';
  const bindAgent = agentId ? [agentId, agentId] : [];

  const initial = replay > 0
    ? db.prepare(`SELECT * FROM ledger WHERE 1=1${filterSql} ORDER BY seq DESC LIMIT ?`).all(...bindAgent, replay).reverse()
    : [];
  const tip = db.prepare('SELECT COALESCE(MAX(seq), 0) AS n FROM ledger').get().n;
  let lastSeq = initial.length ? initial.at(-1).seq : tip;

  console.log(bold('ProofBundle Live Bridge') + dim(`  ${dbPath}  (read-only · Ctrl-C to exit)`));
  console.log(dim('─'.repeat(Math.min(process.stdout.columns || 100, 110))));
  for (const row of initial) console.log(formatRelayRow(row, { full }));
  console.log(dim(`── following live from seq ${lastSeq + 1} ──`));

  const deadline = options.durationSec ? Date.now() + options.durationSec * 1000 : Infinity;
  try {
    while (!stopped && Date.now() < deadline) {
      const rows = db.prepare(`SELECT * FROM ledger WHERE seq > ?${filterSql} ORDER BY seq ASC LIMIT 200`).all(lastSeq, ...bindAgent);
      for (const row of rows) {
        lastSeq = row.seq;
        if (options.json) console.log(JSON.stringify(row));
        else console.log(formatRelayRow(row, { full }));
      }
      if (!rows.length) await new Promise((r) => setTimeout(r, intervalMs));
    }
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    db.close();
  }
  return 0;
}
