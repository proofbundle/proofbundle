/** Read-only SQLite view of explicitly bound PB Files application sessions. */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

export const FILE_ACTIVITY_KIND = 'application-activity';
const APP = 'pb-files';
const MAX_ROW = 1024 * 1024, MAX_META = 16384, MAX_PAGE = 4 * 1024 * 1024;
const MAX_RECORD = 256 * 1024;
const EVENTS = new Set(['request','result','timeout','cached_directory','census_search',
  'open_location','open_application','window_closed']);
const OPS = new Set(['list','inspect','open','usage','search']);
const sha = value => createHash('sha256').update(value).digest('hex');
const integer = (value,minimum=0) => Number.isSafeInteger(value) && value >= minimum;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (object(value)) return `{${Object.keys(value).sort().map(k=>`${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}
function sourceBinding(value) {
  if (!object(value) || typeof value.path !== 'string' || !path.isAbsolute(value.path) ||
      value.path.includes('\0') || value.path.length > 4096)
    throw Error('Explicit PB Files log path and session are required');
  if (value.format === 'PB-FILES-LEGACY-1') {
    if (!integer(value.source_bytes,1) || value.source_bytes>MAX_ROW ||
        typeof value.source_sha256!=='string' || !/^[0-9a-f]{64}$/.test(value.source_sha256))
      throw Error('Legacy activity requires a bounded source size and SHA-256 pin');
    const pinned={format:value.format,path:value.path,source_bytes:value.source_bytes,source_sha256:value.source_sha256};
    const session='legacy-'+sha(stable(pinned));
    if (value.session_id!==undefined && value.session_id!==session) throw Error('Legacy derived session differs from its source pin');
    return {...pinned,session_id:session};
  }
  if (value.format!==undefined && value.format!=='PB-FILES-ACTIVITY-1' ||
      typeof value.session_id!=='string' || !/^[0-9a-f]{32}$/.test(value.session_id))
    throw Error('Explicit PB Files log path and session are required');
  return {path:value.path,session_id:value.session_id};
}
function objectPath(value) {
  if (typeof value.path!=='string' || !path.isAbsolute(value.path) || value.path.includes('\0') ||
      value.path.length>4096 || typeof value.object_uri!=='string') throw Error('File activity object path rejected');
  const uri=new URL(value.object_uri);
  if (uri.protocol!=='file:' || uri.host || uri.search || uri.hash || fileURLToPath(uri)!==path.resolve(value.path))
    throw Error('File activity object URI mismatch');
}
function legacyLinks(event,links,binding,offset) {
  const prefix=`pb-files:${binding.session_id}`;
  if (!object(event) || Object.hasOwn(event,'schema') || !EVENTS.has(event.event) ||
      typeof event.time!=='string' || !Number.isFinite(Date.parse(event.time)) ||
      !object(links) || links.identity_origin!=='source-derived' || links.session_id!==binding.session_id ||
      !integer(offset) || links.event_id!==`${prefix}:byte:${offset}` || typeof links.action_id!=='string')
    throw Error('Legacy file activity or derived identity rejected');
  if (Object.hasOwn(event,'id') && !integer(event.id,1)) throw Error('Legacy action number rejected');
  if (['request','result','timeout'].includes(event.event) && !Object.hasOwn(event,'id'))
    throw Error('Legacy worker event lacks its action number');
  if (event.event==='request' && !OPS.has(event.op)) throw Error('Legacy worker operation rejected');
  if (links.request_event_id!==undefined) {
    const match=typeof links.request_event_id==='string' && links.request_event_id.match(new RegExp(`^${prefix}:byte:(0|[1-9][0-9]*)$`));
    if (!match || !integer(Number(match[1])) || Number(match[1])>=offset) throw Error('Legacy request reference rejected');
  }
  if (links.action_id!==links.event_id) {
    const match=links.action_id.match(new RegExp(`^${prefix}:job:([1-9][0-9]*):request:(0|[1-9][0-9]*)$`));
    if (!match || Number(match[1])!==event.id || !integer(Number(match[2])) || Number(match[2])>offset ||
        links.request_event_id && links.request_event_id!==`${prefix}:byte:${match[2]}`)
      throw Error('Legacy action and request links disagree');
  }
  if (Object.hasOwn(links,'path')) {
    objectPath(links);
    if (Object.hasOwn(event,'path') && event.path!==links.path) throw Error('Legacy derived path differs from the original');
  }
  return links;
}
function checkedEvent(event,session) {
  const prefix = `pb-files:${session}`;
  if (!object(event) || event.schema !== 'PB-FILES-ACTIVITY-1' || event.source !== APP ||
      event.session_id !== session || !EVENTS.has(event.event) || !integer(event.event_seq,1) ||
      event.event_id !== `${prefix}:event:${event.event_seq}`)
    throw Error('File activity event identity rejected');
  if (Object.hasOwn(event,'id') && !integer(event.id,1)) throw Error('File activity action number rejected');
  const action = Object.hasOwn(event,'id') ? `${prefix}:job:${event.id}` : event.event_id;
  if (event.action_id !== action) throw Error('File activity action ID mismatch');
  if (typeof event.time !== 'string' || !/T.*(?:Z|[+-]\d\d:\d\d)$/.test(event.time) ||
      !Number.isFinite(Date.parse(event.time))) throw Error('File activity timestamp rejected');
  if (['request','result','timeout'].includes(event.event) &&
      (!Object.hasOwn(event,'id') || !OPS.has(event.op))) throw Error('File worker operation rejected');
  if (Object.hasOwn(event,'request_event_id') && !['result','timeout'].includes(event.event))
    throw Error('File activity request reference is only valid on result or timeout');
  if (['result','timeout'].includes(event.event) || Object.hasOwn(event,'request_event_id')) {
    const match = typeof event.request_event_id === 'string' &&
      event.request_event_id.match(new RegExp(`^${prefix}:event:([1-9][0-9]*)$`));
    if (!match || !integer(Number(match[1]),1) || Number(match[1]) >= event.event_seq)
      throw Error('File activity request reference rejected');
  }
  if (event.event === 'result' && (typeof event.ok !== 'boolean' ||
      event.error !== null && event.error !== undefined && typeof event.error !== 'string'))
    throw Error('File activity result status rejected');
  if (event.event === 'open_application' && typeof event.accepted !== 'boolean')
    throw Error('File application acceptance rejected');
  if (Object.hasOwn(event,'path')) {
    objectPath(event);
  } else if (Object.hasOwn(event,'object_uri')) throw Error('File activity URI lacks a path');
  if (Object.hasOwn(event,'query') && typeof event.query !== 'string') throw Error('File query rejected');
  for (const name of ['count','preview_bytes','preview_offset','size'])
    if (Object.hasOwn(event,name) && !integer(event[name])) throw Error('File activity byte count rejected');
  return event;
}

function observation(row,bindings) {
  const body = Buffer.from(row.body).toString('utf8');
  if (sha(Buffer.from(`${FILE_ACTIVITY_KIND}\x1f${row.source}\x1f${body}`)) !== row.body_sha256)
    throw Error('File activity row digest mismatch');
  const value = JSON.parse(body);
  if (!object(value) || value.schema !== 'PB-FILES-OBSERVATION-1' || value.application_id !== APP ||
      !object(value.provenance) || typeof value.original_json !== 'string')
    throw Error('File activity observation rejected');
  const binding = bindings.get(value.session_id);
  if (!binding) return null;
  const meta = value.provenance;
  if (meta.application_id !== APP || Object.entries(binding).some(([key,value])=>meta[key]!==value))
    throw Error('File activity source differs from its explicit binding');
  if (stable(JSON.parse(Buffer.from(row.meta).toString('utf8'))) !== stable(meta))
    throw Error('File activity metadata differs from its digest-bound provenance');
  const event = JSON.parse(value.original_json);
  const legacy=binding.format==='PB-FILES-LEGACY-1';
  if (!legacy && Object.hasOwn(value,'derived')) throw Error('Native application IDs cannot be replaced');
  const links=legacy ? legacyLinks(event,value.derived,binding,meta.locator?.offset) : checkedEvent(event,binding.session_id);
  if (stable(event) !== stable(value.event) || row.source !== links.event_id || row.ts !== event.time)
    throw Error('Original file event differs from its stored observation');
  const bytes = Buffer.from(value.original_json + '\n');
  if (bytes.length > MAX_RECORD || !object(meta.locator) || !integer(meta.locator.offset) ||
      meta.locator.length !== bytes.length || sha(bytes) !== meta.source_record_sha256)
    throw Error('File activity source bytes or locator mismatch');
  return {id:row.id,kind:FILE_ACTIVITY_KIND,application_id:APP,session_id:binding.session_id,
    identity_origin:legacy?'source-derived':'application',
    timestamp:event.time,event_id:links.event_id,action_id:links.action_id,
    ...(links.request_event_id ? {request_event_id:links.request_event_id} : {}),
    ...(links.object_uri ? {object_uri:links.object_uri} : {}),
    links:Object.fromEntries(['event_id','action_id','request_event_id','object_uri','path','op','query']
      .filter(k=>Object.hasOwn(links,k)).map(k=>[k,links[k]])),
    ...(legacy?{derived:value.derived}:{}),event,original_json:value.original_json,provenance:meta};
}

function checkRequestLink(item,request) {
  if (request.event.event!=='request' || request.session_id!==item.session_id ||
      request.event_id!==item.request_event_id || request.action_id!==item.action_id ||
      stable(sourceBinding(request.provenance))!==stable(sourceBinding(item.provenance)) ||
      ['op','path','object_uri','query'].some(key=>
        Object.hasOwn(item.links,key)!==Object.hasOwn(request.links,key) || item.links[key]!==request.links[key]))
    throw Error('File activity request link differs from its action or object');
}

export function createFileActivityIndex({database,sources}) {
  if (typeof database !== 'string' || !path.isAbsolute(database) ||
      !Array.isArray(sources) || sources.length > 256) throw Error('File activity configuration rejected');
  const bindings = new Map(), paths = new Set();
  for (const entry of sources) {
    const binding = sourceBinding(entry);
    if (bindings.has(binding.session_id) || paths.has(binding.path)) throw Error('Duplicate application source binding');
    bindings.set(binding.session_id,binding); paths.add(binding.path);
  }
  const db = new DatabaseSync(database,{readOnly:true});
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=1000');
    const tipQuery = db.prepare("SELECT COALESCE(MAX(id),0) AS tip FROM events WHERE kind='application-activity'");
    const forward = db.prepare("SELECT id FROM events WHERE kind='application-activity' AND id>? AND id<? ORDER BY id LIMIT 500");
    const backward = db.prepare("SELECT id FROM events WHERE kind='application-activity' AND id<? ORDER BY id DESC LIMIT 500");
    const later = db.prepare("SELECT 1 FROM events WHERE kind='application-activity' AND id>? AND id<? LIMIT 1");
    const earlier = db.prepare("SELECT 1 FROM events WHERE kind='application-activity' AND id<? LIMIT 1");
    const read = db.prepare('SELECT id,ts,source,body_sha256,' +
      'substr(CAST(meta AS BLOB),1,?) AS meta,length(CAST(body AS BLOB)) AS body_bytes,' +
      "length(CAST(meta AS BLOB)) AS meta_bytes FROM events WHERE kind='application-activity' AND id=?");
    const bodyQuery = db.prepare("SELECT body FROM events WHERE kind='application-activity' AND id=?");
    const byEvent=db.prepare("SELECT id FROM events WHERE kind='application-activity' AND source=? LIMIT 2");
    const eventReference=/^pb-files:([0-9a-f]{32}|legacy-[0-9a-f]{64}):(event|byte):[0-9]+$/;
    function readRow(id,session,checkRequest=true) {
      const row=read.get(MAX_META+1,id);
      const declared=row && eventReference.exec(row.source);
      if (!declared || !bindings.has(declared[1]) || session!==undefined && declared[1]!==session) return null;
      if (row.body_bytes>MAX_ROW || row.meta_bytes>MAX_META) throw Error('File activity row exceeds the bounded format');
      row.body=bodyQuery.get(id).body;
      const item=observation(row,bindings);
      if (checkRequest && item?.request_event_id) {
        const found=byEvent.all(item.request_event_id);
        if (found.length>1) throw Error('Ambiguous application request event ID');
        const request=found.length ? readRow(found[0].id,item.session_id,false) : null;
        if (request) checkRequestLink(item,request);
        item.request_available = !!request;
      }
      return item;
    }
    function get(event_id) {
      if (typeof event_id!=='string' || !eventReference.test(event_id)) throw Error('File activity event reference rejected');
      const found=byEvent.all(event_id);
      if (found.length>1) throw Error('Ambiguous application event ID');
      return found.length ? readRow(found[0].id) : null;
    }
    function list({session,after=-1,before=null,limit=50} = {}) {
      if (!integer(after,-1) || !integer(limit,1) || limit > 100 ||
          before !== null && !integer(before,1) || session !== undefined && !bindings.has(session))
        throw Error('File activity listing bounds or session rejected');
      const tip = tipQuery.get().tip;
      const reverse = after < 0;
      const ids = reverse ? backward.all(before ?? tip+1) : forward.all(after,before ?? tip+1);
      const output = [];
      let cursor = after, oldest = before ?? tip+1, scanned = 0, used = 0;
      for (const {id} of ids) {
        const item = readRow(id,session);
        if (!item || session !== undefined && item.session_id !== session) {
          cursor=id; oldest=Math.min(oldest,id); scanned++; continue;
        }
        const size = Buffer.byteLength(JSON.stringify(item));
        if (size > MAX_PAGE) throw Error('File activity event exceeds response limit');
        if (output.length && used+size > MAX_PAGE) break;
        output.push(item); used+=size; cursor=id; oldest=Math.min(oldest,id); scanned++;
        if (output.length === limit) break;
      }
      if (reverse) output.reverse();
      return {events:output,cursor:reverse ? tip : cursor,tip,before_cursor:oldest,
        has_more:!reverse && !!later.get(cursor,before ?? tip+1),has_earlier:!!earlier.get(oldest),scanned};
    }
    return {list,get,sessions:()=>[...bindings.values()].map(v=>({application_id:APP,...v})),close:()=>db.close()};
  } catch (error) {db.close();throw error;}
}
