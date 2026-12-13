import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {EventEmitter} from 'node:events';
import {createHash} from 'node:crypto';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const identifier = /^[A-Za-z0-9][A-Za-z0-9._:@+-]{0,159}$/;
const MAX_BODY = 1024 * 1024, MAX_META = 16384, MAX_PAGE = 4 * 1024 * 1024;
const kinds = {
  function_call: ['type','call_id','id','name','arguments','input'],
  custom_tool_call: ['type','call_id','id','name','arguments','input'],
  function_call_output: ['type','call_id','output'],
  custom_tool_call_output: ['type','call_id','output'],
  message: ['type','role','channel','content','native_delivery'],
  provider_status: ['type','status','message'],
};

function publicEvent(value) {
  if (!value || typeof value !== 'object' || !Object.hasOwn(kinds,value.type))
    throw Error('Activity row is not a public event');
  if (value.channel && !['commentary','final'].includes(value.channel))
    throw Error('Activity channel rejected');
  if (Object.hasOwn(value,'call_id') && typeof value.call_id !== 'string')
    throw Error('Activity call ID must be a string');
  if (value.type === 'provider_status' &&
      (!['turn.started','turn.completed','turn.failed','error'].includes(value.status) ||
       Object.hasOwn(value,'message') && typeof value.message !== 'string'))
    throw Error('Activity provider status rejected');
  if (value.type === 'message' &&
      (!['user','assistant'].includes(value.role) || !Array.isArray(value.content) ||
       value.content.some(block => block?.type !== 'text' || typeof block.text !== 'string')))
    throw Error('Activity message rejected');
  return Object.fromEntries(kinds[value.type].filter(k => Object.hasOwn(value,k))
    .map(k => [k,value[k]]));
}

// The supplied manifest is an operator-pinned native-session mapping. These
// rows are public local observations, not independently signed rail messages.
export function createActivityIndex({database,manifest},registry,{watch = true} = {}) {
  const bytes = fs.readFileSync(manifest.path);
  if (sha(bytes) !== manifest.sha256) throw Error('Activity manifest pin mismatch');
  const declared = JSON.parse(bytes);
  if (!Array.isArray(declared) || declared.length > 256) throw Error('Invalid activity manifest');
  const bindings = new Map(), agents = [];
  for (const entry of declared) {
    if (!Object.hasOwn(entry,'canonical_identity_id')) continue;
    const id = entry.canonical_identity_id, session = entry.session, provider = entry.provider;
    const directory = entry.source_directory !== undefined;
    const source = directory ? entry.source_directory : entry.source;
    if (!['codex','claude','cline','mimo'].includes(provider) || typeof session !== 'string' || !identifier.test(session) ||
        typeof id !== 'string' || !identifier.test(id) || !Object.hasOwn(registry,id) ||
        typeof entry.canonical_session_id !== 'string' || !identifier.test(entry.canonical_session_id) ||
        typeof source !== 'string' || !path.isAbsolute(source) ||
        directory && (provider !== 'mimo' || entry.source !== undefined))
      throw Error('Activity source requires a registered identity and explicit native session');
    // Python's Path removes redundant separators and trailing slashes. Reject
    // ambiguous spellings before they can become keys that no collected row matches.
    // This is lexical validation; existing symlink paths and pinned bytes stay intact.
    if (source !== path.resolve(source))
      throw Error('Activity source must use a canonical absolute path');
    // MiMo keeps one source per request. Other providers retain a single source
    // per session. The agent list remains one entry for each canonical session.
    const key = provider === 'mimo' ? `${provider}:${session}:${directory ? 'directory:' : ''}${source}` : `${provider}:${session}`;
    if (bindings.has(key)) throw Error('Duplicate activity native session source');
    bindings.set(key,entry);
    if (!agents.some(a => a.agent_id === id && a.provider === provider && a.session_id === session))
      agents.push({agent_id:id,provider,session_id:session});
  }
  // SQLite writes beside the resolved database, including its WAL. Watching a
  // symlink's containing directory would miss those writes.
  database = fs.realpathSync(database);
  const db = new DatabaseSync(database,{readOnly:true});
  let watcher, pending;
  const events = new EventEmitter();
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=1000');
    const tipQuery = db.prepare("SELECT COALESCE(MAX(id),0) AS tip FROM events WHERE kind='public-activity'");
    const read = db.prepare("SELECT id,ts,source,body_sha256,substr(CAST(meta AS BLOB),1,?) AS meta," +
      "length(CAST(meta AS BLOB)) AS meta_bytes,length(CAST(body AS BLOB)) AS body_bytes " +
      "FROM events WHERE kind='public-activity' AND id=?");
    const bodyQuery = db.prepare("SELECT body FROM events WHERE kind='public-activity' AND id=?");
    const forward = db.prepare("SELECT id FROM events WHERE kind='public-activity' AND id>? AND id<? ORDER BY id LIMIT 500");
    const backward = db.prepare("SELECT id FROM events WHERE kind='public-activity' AND id<? ORDER BY id DESC LIMIT 500");
    const later = db.prepare("SELECT 1 FROM events WHERE kind='public-activity' AND id>? AND id<? LIMIT 1");
    const earlier = db.prepare("SELECT 1 FROM events WHERE kind='public-activity' AND id<? LIMIT 1");

    function list({agent,after=-1,before=null,limit=50} = {}) {
      if (!Number.isSafeInteger(after) || after < -1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
          before !== null && (!Number.isSafeInteger(before) || before < 1) ||
          agent !== undefined && !agents.some(a => a.agent_id === agent))
        throw Error('Invalid activity listing bounds or identity');
      const tip = tipQuery.get().tip;
      const reverse = after < 0;
      const ids = reverse ? backward.all(before ?? tip + 1) : forward.all(after,before ?? tip + 1);
      const output = [];
      let cursor = after, scanned = 0, used = 0, oldest = before ?? tip + 1;
      for (const {id} of ids) {
        const row = read.get(MAX_META + 1,id);
        // Never read transcript/private kinds or accept caller-selected paths.
        if (!row || row.meta_bytes > MAX_META) throw Error('Activity provenance bounds rejected');
        const meta = JSON.parse(Buffer.from(row.meta).toString('utf8'));
        const sourceKey = meta.provider === 'mimo' ? `${meta.provider}:${meta.session_id}:${meta.path}` : `${meta.provider}:${meta.session_id}`;
        let binding = bindings.get(sourceKey), directoryBound = false;
        if (!binding && meta.provider === 'mimo' && typeof meta.path === 'string' && path.isAbsolute(meta.path)) {
          const folder = path.dirname(meta.path), name = path.basename(meta.path);
          const candidate = bindings.get(`${meta.provider}:${meta.session_id}:directory:${folder}`);
          if (candidate && /^[0-9a-f]{64}\.jsonl$/.test(name) && meta.path === path.join(folder,name) &&
              meta.source_directory === folder && meta.request_hash === name.slice(0,-6) &&
              Number.isSafeInteger(meta.locator) && meta.locator >= 0 &&
              meta.event_id === `${meta.request_hash}:${meta.locator}`) {
            binding = candidate; directoryBound = true;
          }
        }
        if (!binding || !directoryBound && binding.source !== meta.path ||
            row.source !== `${meta.provider}:${meta.session_id}:public:${meta.event_id}` ||
            agent !== undefined && binding.canonical_identity_id !== agent) {
          cursor = id; oldest = Math.min(oldest,id); scanned++; continue;
        }
        if (meta.manifest_binding &&
            (meta.manifest_binding.canonical_identity_id !== binding.canonical_identity_id ||
             meta.manifest_binding.canonical_session_id !== binding.canonical_session_id))
          throw Error('Activity row identity differs from the pinned native binding');
        const item = {id,timestamp:row.ts,agent_id:binding.canonical_identity_id,
          provider:meta.provider,session_id:meta.session_id,
          provenance:Object.fromEntries(['path','locator','event_id','source_record_sha256',
            'manifest_binding','manifest_binding_sha256','source_directory','request_hash'].filter(k=>Object.hasOwn(meta,k)).map(k=>[k,meta[k]]))};
        if (row.body_bytes > MAX_BODY) {
          item.content_available = false;
          item.body_bytes = row.body_bytes;
          item.reason = 'event-exceeds-inline-limit';
        } else {
          const body = bodyQuery.get(id).body;
          if (sha(Buffer.from(`public-activity\x1f${row.source}\x1f${body}`)) !== row.body_sha256)
            throw Error('Activity row digest mismatch');
          item.event = publicEvent(JSON.parse(body));
        }
        const size = Buffer.byteLength(JSON.stringify(item));
        if (output.length && used + size > MAX_PAGE) break;
        used += size; output.push(item); cursor = id; oldest = Math.min(oldest,id); scanned++;
        if (output.length === limit) break;
      }
      if (reverse) output.reverse();
      return {events:output,cursor:reverse ? tip : cursor,tip,
        before_cursor:oldest,has_more:!reverse && !!later.get(cursor,before ?? tip+1),
        has_earlier:!!earlier.get(oldest),scanned};
    }
    if (watch) {
      const name = path.basename(database);
      watcher = fs.watch(path.dirname(database),(_event,filename) => {
        if (filename && ![name,name+'-wal'].includes(String(filename))) return;
        if (pending) return;
        pending = setTimeout(() => {pending = undefined;events.emit('available');},80);
      });
      watcher.on('error',error => events.emit('source-error',error));
    }
    return {events,list,agents:() => agents.map(a=>({...a})),
      close(){clearTimeout(pending);watcher?.close();db.close();}};
  } catch(error) {watcher?.close();db.close();throw error;}
}
