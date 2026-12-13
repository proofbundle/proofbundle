// Typed local transport for the existing browser verifier's exact records.
// This module does not initialize identities, sign receipts, or run a provider.
import { constants, openSync, closeSync, fstatSync, writeFileSync,
  fsyncSync, realpathSync, readdirSync, mkdirSync, watch, linkSync, unlinkSync, readSync, lstatSync } from 'node:fs';
import { dirname, join, sep, relative as relativePath } from 'node:path';
import { EventEmitter } from 'node:events';
import { isHash, isId, MAX_RECORD } from './conversation-wire.mjs';
import { randomUUID } from '../crypto/random.mjs';

export const TRANSPORT_SCHEMA = 'PB-CONVERSATION-TRANSPORT-1';
const prefix = '/api/conversations/';
function fail(message, status = 400) { throw Object.assign(Error(message), {status}); }
const validSeq = seq => Number.isSafeInteger(seq) && seq >= 0;

export function createRecordTransport({root, activityRoot, verifierSha256}) {
  if (!isHash(verifierSha256)) fail('Configure the existing verifier identity pin');
  root = realpathSync(root);
  if (activityRoot) activityRoot = realpathSync(activityRoot);
  const events = new EventEmitter();
  function keyPath(key, scope, writing = false) {
    if (!scope || !Array.isArray(scope.actors)) fail('Conversation access required', 403);
    if (!key || typeof key !== 'object') fail('Typed record key required');
    let base = root, relative;
    switch (key.kind) {
      case 'verifier': relative = 'verifier.json'; break;
      case 'capability': relative = 'verifier-transport-v2.json'; break;
      case 'binding': case 'registration':
        if (!isId(key.agent_id)) fail('Invalid registered agent');
        relative = join(key.kind === 'binding' ? 'registry' : 'dialogue-registry-v2', key.agent_id + '.json'); break;
      case 'outbox':
        if (typeof key.name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}\.json$/.test(key.name)) fail('Invalid managed record name');
        if (!scope.verifier && !scope.write_outbox) fail('Outbox access requires an authorized sender', 403);
        relative = join('outbox', key.name); break;
      case 'verdict':
        if (!validSeq(key.seq)) fail('Invalid verdict sequence');
        relative = join('verdicts', key.seq + '.json'); break;
      case 'delivery':
        if (!isId(key.recipient) || !validSeq(key.seq)) fail('Invalid delivery key');
        if (!scope.verifier && !scope.actors.includes(key.recipient)) fail('Delivery recipient is outside this session', 403);
        relative = join('inbox', key.recipient, key.seq + '.json'); break;
      case 'anchor_request':
        if (!isHash(key.digest_hex)) fail('Invalid anchor digest');
        if (!scope.verifier) fail('Anchor requests are signed by the verifier only', 403);
        if (!scope.anchor_write || !scope.anchor_read) fail('Anchor access is outside this session', 403);
        relative = join('anchors', 'requests', key.digest_hex + '.json'); break;
      case 'anchor_proof':
        if (!isHash(key.digest_hex)) fail('Invalid anchor digest');
        if (typeof key.suffix !== 'string' || !/^(?:\.[A-Za-z0-9_-][A-Za-z0-9._-]{0,80})?\.ots$/.test(key.suffix)) fail('Invalid anchor proof suffix');
        if (writing) fail('Anchor proofs are committed by their stamper, not this endpoint', 403);
        if (!scope.anchor_read) fail('Anchor access is outside this session', 403);
        relative = join('anchors', 'proofs', key.digest_hex + key.suffix); break;
      case 'activity':
        if (!activityRoot || !isHash(key.request_hash)) fail('Invalid activity key');
        if (!scope.activity_requests?.includes(key.request_hash)) fail('Activity request is outside this session', 403);
        if (writing) fail('Activity is appended by its provider', 403);
        base = activityRoot; relative = key.request_hash + '.jsonl'; break;
      default: fail('Unknown record kind');
    }
    if (writing && key.kind !== 'outbox' && key.kind !== 'anchor_request' && !scope.verifier)
      fail('Only the verifier can publish this record', 403);
    const path = join(base, relative);
    if (writing) {
      let parent=base;
      for(const part of relativePath(base,dirname(path)).split(sep).filter(Boolean)) {
        parent=join(parent,part);
        try {const stat=lstatSync(parent);if(!stat.isDirectory()||stat.isSymbolicLink())fail('Record parent must be a storage directory',403);}
        catch(error){if(error.code==='ENOENT')mkdirSync(parent,{mode:0o700});else throw error;}
      }
    }
    const parent = realpathSync(dirname(path));
    if (parent !== base && !parent.startsWith(base + sep)) fail('Record directory leaves configured storage', 403);
    return path;
  }
  function read(key, scope) {
    const path = keyPath(key, scope);
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stat = fstatSync(fd), limit = key.kind === 'activity' ? 16 * 1024 * 1024 : MAX_RECORD;
      if (!stat.isFile() || stat.size > limit) fail('Record exceeds supported size');
      const bytes = Buffer.alloc(Math.min(stat.size + 1,limit + 1));
      let used=0;
      while(used<bytes.length){const n=readSync(fd,bytes,used,bytes.length-used);if(!n)break;used+=n;}
      if (used !== stat.size) fail('Record changed during read; refresh required',409);
      return bytes.subarray(0,used);
    } finally {closeSync(fd);}
  }
  function append(key, bytes, scope) {
    if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > MAX_RECORD) fail('Invalid record bytes');
    const path = keyPath(key, scope, true);
    const staged=join(dirname(path),'.record-'+randomUUID()+'.staged');
    const fd=openSync(staged,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
    try {
      try {writeFileSync(fd,bytes);fsyncSync(fd);} finally {closeSync(fd);}
      try {linkSync(staged,path);}
      catch(error){
        if (error.code !== 'EEXIST') throw error;
        if (read(key, scope).equals(bytes)) return {status:200, existing:true};
        fail('Record key already contains different bytes', 409);
      }
    } finally {unlinkSync(staged);}
    const directory = openSync(dirname(path),constants.O_RDONLY);
    try {fsyncSync(directory);} finally {closeSync(directory);}
    events.emit('available');
    // A NEW anchor request append only: a 200/idempotent repeat does not re-trigger.
    if(key.kind==='anchor_request')events.emit('anchor-request-available',{kind:'anchor_request',digest_hex:key.digest_hex});
    return {status:201,existing:false};
  }
  function list({collection,recipient,cursor = 0,limit = 100},scope) {
    if (!scope || !Array.isArray(scope.actors)) fail('Conversation access required',403);
    if(cursor===null)cursor=0;
    if(typeof cursor==='string' && /^\d+$/.test(cursor))cursor=Number(cursor);
    if (!Number.isSafeInteger(cursor) || cursor < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 500) fail('Invalid listing bounds');
    let folder, convert;
    if (collection === 'deliveries') {
      if (!isId(recipient)) fail('Invalid delivery recipient');
      if (!scope.verifier && !scope.actors.includes(recipient)) fail('Delivery recipient is outside this session',403);
      folder = join(root,'inbox',recipient);convert = name => /^\d+\.json$/.test(name) ? {kind:'delivery',recipient,seq:Number(name.slice(0,-5))} : null;
    } else if (collection === 'verdicts') {
      folder = join(root,'verdicts');convert = name => /^\d+\.json$/.test(name) ? {kind:'verdict',seq:Number(name.slice(0,-5))} : null;
    } else if (collection === 'anchor-requests') {
      if (!scope.anchor_read) fail('Anchor access is outside this session', 403);
      folder = join(root, 'anchors', 'requests');
      convert = name => /^[a-f0-9]{64}\.json$/.test(name) ? { kind: 'anchor_request', digest_hex: name.slice(0, -5) } : null;
    } else if (collection === 'anchor-proofs') {
      if (!scope.anchor_read) fail('Anchor access is outside this session', 403);
      folder = join(root, 'anchors', 'proofs');
      convert = name => {
        const m = /^([a-f0-9]{64})(\.[A-Za-z0-9_-][A-Za-z0-9._-]{0,80})?\.ots$/.exec(name);
        if (!m) return null;
        return { kind: 'anchor_proof', digest_hex: m[1], suffix: name.slice(64) };
      };
    } else if (collection === 'outbox') {
      if (!scope.verifier) fail('Only verifier sessions list the outbox',403);
      folder=join(root,'outbox');convert=name=>/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}\.json$/.test(name)?{kind:'outbox',name}:null;
    } else fail('Unknown record collection');
    let names;
    try {
      const real = realpathSync(folder);
      if (!real.startsWith(root + sep)) fail('Record directory leaves configured storage',403);
      names = readdirSync(folder);
    } catch (error) {if (error.code === 'ENOENT') return {entries:[],next_cursor:null};throw error;}
    const keys=names.map(convert).filter(Boolean).filter(key=>key.seq === undefined || validSeq(key.seq));
    const order=key=>key.name ?? (key.digest_hex ? key.digest_hex+(key.suffix??'.json') : '');
    keys.sort((a,b)=>a.seq !== undefined ? a.seq-b.seq : order(a).localeCompare(order(b)));
    return {entries:keys.slice(cursor,cursor+limit),next_cursor:cursor+limit<keys.length?String(cursor+limit):null};
  }
  return {read,append,list,events,root,activityRoot,
    capability:{schema:TRANSPORT_SCHEMA,verifier_sha256:verifierSha256,events:prefix+'events',
      anchor_requests:true}};
}

export function createTransportHandler({transport,authorize}) {
  if (typeof authorize !== 'function') fail('A host authorization function is required');
  return async function handle(req,res) {
    const path = new URL(req.url,'http://localhost').pathname;
    if (![prefix+'transport',prefix+'events'].includes(path)) return false;
    const json = (status,value) => {res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
    try {
      const scope = await authorize(req);
      if (!scope || !Array.isArray(scope.actors)) fail('Conversation access required',403);
      if (path === prefix+'events' && req.method === 'GET') {
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        const notify=()=>res.write('event: records-available\ndata: {}\n\n');
        transport.events.on('available',notify);
        const watchers=[];
        for(const folder of new Set([transport.root,transport.activityRoot].filter(Boolean))){
          try {const watcher=watch(folder,{recursive:true},notify);watcher.on('error',()=>res.write('event: resync-required\ndata: {}\n\n'));watchers.push(watcher);}
          catch {res.write('event: resync-required\ndata: {}\n\n');}
        }
        const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000);
        res.on('close',()=>{clearInterval(heartbeat);for(const watcher of watchers)watcher.close();transport.events.off('available',notify);});
        res.write('event: resync-required\ndata: {}\n\n');return true;
      }
      if (path === prefix+'transport' && req.method === 'GET') {json(200,transport.capability);return true;}
      if (path !== prefix+'transport' || req.method !== 'POST') fail('Method not allowed',405);
      if (!String(req.headers['content-type']??'').startsWith('application/json')) fail('JSON content type required',415);
      const chunks=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>MAX_RECORD*2)fail('Request too large',413);chunks.push(chunk);}
      const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(body.op==='read')json(200,{bytes_b64u:transport.read(body.key,scope).toString('base64url')});
      else if(body.op==='list')json(200,transport.list(body,scope));
      else if(body.op==='append'){
        if(typeof body.bytes_b64u!=='string'||!/^[A-Za-z0-9_-]+$/.test(body.bytes_b64u))fail('Invalid base64url bytes');
        const bytes=Buffer.from(body.bytes_b64u,'base64url');
        if(bytes.toString('base64url')!==body.bytes_b64u)fail('Noncanonical base64url bytes');
        const result=transport.append(body.key,bytes,scope);json(result.status,result);
      } else fail('Unknown record operation');
    }catch(error){json(error.code==='ENOENT'?404:(error.status??400),{error:error.code==='ENOENT'?'Record not found':error.message});}
    return true;
  };
}
