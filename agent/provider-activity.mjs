import { openSync, writeSync, closeSync, fsyncSync, readFileSync, fstatSync, constants } from 'node:fs';
import { digest } from './conversation-wire.mjs';

export const ACTIVITY_SCHEMA = 'PB-PROVIDER-ACTIVITY-1';
const MAX_BYTES = 16 * 1024 * 1024;
const fields = {
  command_execution: ['command', 'aggregated_output', 'exit_code', 'status'],
  mcp_tool_call: ['server', 'tool', 'arguments', 'result', 'error', 'status'],
  tool_call: ['tool', 'arguments', 'result', 'error', 'status'],
  file_change: ['changes', 'status'],
  web_search: ['query', 'action', 'status'],
  agent_message: ['text'],
};

// Deliberately project documented public item fields; unknown/private events
// never enter the activity file or the exported browser package.
export function publicActivity(event, seq) {
  if (!event || typeof event !== 'object') return null;
  if (['analysis', 'summary'].includes(event.channel) ||
      ['analysis', 'summary'].includes(event.item?.channel)) return null;
  const record = { seq, event_type: event.type };
  if (['item.started', 'item.updated', 'item.completed'].includes(event.type)) {
    const item = event.item;
    if (!item || !Object.hasOwn(fields, item.type)) return null;
    record.item_id = typeof item.id === 'string' ? item.id : null;
    record.item_type = item.type;
    for (const key of fields[item.type]) if (Object.hasOwn(item, key)) record[key] = item[key];
  } else if (event.type === 'thread.started') record.thread_id = event.thread_id;
  else if (event.type === 'turn.failed' || event.type === 'error') {
    record.message = event.error?.message ?? event.message ?? 'Provider reported an error';
  } else if (!['turn.started', 'turn.completed'].includes(event.type)) return null;
  return record;
}

export function createActivity(path, job, mirrorPath = null, provider = 'codex') {
  if (!['codex','deepseek','mimo'].includes(provider)) throw Error('Unknown public activity provider');
  const header = { schema: ACTIVITY_SCHEMA, provider,
    conversation_id: job.conversation_id, agent_id: job.agent_id,
    agent_session_id: job.agent_session_id, request_hash: job.request.envelope_hash ?? null,
    request_seq: job.request.seq ?? null, request_receipt_hash: job.request.receipt_hash ?? null };
  const fd = openSync(path, 'wx', 0o600);
  let mirror;
  try { if (mirrorPath) mirror = openSync(mirrorPath, 'wx', 0o600); }
  catch (error) { closeSync(fd); throw error; }
  const descriptors = mirror === undefined ? [fd] : [fd, mirror];
  let bytes = 0, count = 0, closed = false;
  const append = value => {
    const data = Buffer.from(JSON.stringify(value) + '\n');
    if (bytes + data.length > MAX_BYTES) throw Error('Provider activity exceeds 16 MiB; partial activity retained');
    for (const output of descriptors) {
      let offset = 0;
      while (offset < data.length) offset += writeSync(output, data, offset, data.length - offset);
    }
    bytes += data.length;
  };
  append(header);
  return {
    append(event) { const record = publicActivity(event, count + 1); if (record) { append(record); count++; } return record; },
    close() { if (!closed) { for (const output of descriptors) { fsyncSync(output); closeSync(output); } closed = true; } },
    descriptor() {
      if (!closed) throw Error('Close activity before describing it');
      return { ...header, path, sha256: digest(readFileSync(path)), event_count: count, bytes };
    },
  };
}

export function loadActivity(descriptor, identity) {
  if (descriptor?.schema !== ACTIVITY_SCHEMA) throw Error('Unknown provider activity schema');
  for (const key of ['conversation_id', 'agent_id', 'agent_session_id', 'request_hash'])
    if (descriptor[key] !== identity[key]) throw Error('Provider activity identity mismatch: ' + key);
  const fd = openSync(descriptor.path, constants.O_RDONLY | constants.O_NOFOLLOW);
  let source;
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_BYTES || stat.size !== descriptor.bytes) throw Error('Invalid provider activity size');
    source = readFileSync(fd);
  } finally { closeSync(fd); }
  if (digest(source) !== descriptor.sha256) throw Error('Provider activity digest mismatch');
  const [header, ...events] = source.toString('utf8').trimEnd().split('\n').map(line => JSON.parse(line));
  for (const key of ['schema', 'provider', 'conversation_id', 'agent_id', 'agent_session_id', 'request_hash', 'request_seq', 'request_receipt_hash'])
    if (header[key] !== descriptor[key]) throw Error('Provider activity header mismatch');
  if (events.length !== descriptor.event_count || events.some((e, i) => e.seq !== i + 1)) throw Error('Invalid provider activity order');
  for (const event of events) {
    const allowed = ['seq', 'event_type'];
    if (['item.started', 'item.updated', 'item.completed'].includes(event.event_type)) {
      if (!Object.hasOwn(fields, event.item_type)) throw Error('Unknown provider activity item');
      allowed.push('item_id', 'item_type', ...fields[event.item_type]);
    } else if (event.event_type === 'thread.started') allowed.push('thread_id');
    else if (['turn.failed', 'error'].includes(event.event_type)) allowed.push('message');
    else if (!['turn.started', 'turn.completed'].includes(event.event_type)) throw Error('Unknown provider activity event');
    if (Object.keys(event).some(key => !allowed.includes(key))) throw Error('Unknown provider activity field');
  }
  return { ...header, events };
}
