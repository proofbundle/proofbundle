import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,createHash} from 'node:crypto';
import {test} from 'node:test';
import {createFileActivityIndex} from '../../agent/rail/file-activity-index.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
const SESSION='0123456789abcdef0123456789abcdef';
const OTHER='fedcba9876543210fedcba9876543210';
const KIND='application-activity';
const dir=fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(),'pb-file-activity-'));
const objectPath=path.join(dir,"space and #tag ' café.txt");
const source=session=>({path:path.join(dir,`never-opened-${session}.jsonl`),session_id:session});
const sources=[source(SESSION),source(OTHER)];
const database=path.join(dir,'events.sqlite');
const writer=new DatabaseSync(database);
writer.exec('CREATE TABLE events(id INTEGER PRIMARY KEY,ts TEXT,kind TEXT,source TEXT,body TEXT,body_sha256 TEXT UNIQUE,meta TEXT); CREATE INDEX kind_index ON events(kind);');

function nativeEvent(seq,name,{session=SESSION,job=1,...extra}={}) {
  const prefix=`pb-files:${session}`;
  return {schema:'PB-FILES-ACTIVITY-1',source:'pb-files',session_id:session,
    event_seq:seq,event_id:`${prefix}:event:${seq}`,action_id:`${prefix}:job:${job}`,
    time:new Date(Date.UTC(2026,11,12,5,0,seq)).toISOString(),event:name,id:job,op:'inspect',
    path:objectPath,object_uri:pathToFileURL(objectPath).href,
    ...(['result','timeout'].includes(name)?{request_event_id:`${prefix}:event:${seq-1}`} : {}),
    ...(name==='result'?{ok:true,error:null,preview_bytes:15,preview_offset:0,size:15}:{}),...extra};
}

function observation(event,binding,offset,{original='  '+JSON.stringify(event)+'  ',derived}={}) {
  const bytes=Buffer.from(original+'\n');
  return {schema:'PB-FILES-OBSERVATION-1',application_id:'pb-files',session_id:binding.session_id,
    event,original_json:original,provenance:{application_id:'pb-files',...binding,
      locator:{offset,length:bytes.length},source_record_sha256:sha(bytes)},...(derived?{derived}:{})};
}

function insert(db,value,{kind=KIND}={}) {
  const eventId=(value.derived||value.event).event_id;
  const body=JSON.stringify(value);
  return db.prepare('INSERT INTO events(ts,kind,source,body,body_sha256,meta) VALUES(?,?,?,?,?,?)')
    .run(value.event.time,kind,eventId,body,sha(`${kind}\x1f${eventId}\x1f${body}`),JSON.stringify(value.provenance)).lastInsertRowid;
}

let expected,legacyExpected,legacySource;
try {
  writer.exec('BEGIN');
  for (const binding of sources) {
    const events=binding.session_id===SESSION ?
      [nativeEvent(1,'request'),nativeEvent(2,'result'),nativeEvent(3,'request',{job:2}),nativeEvent(4,'timeout',{job:2})] :
      [nativeEvent(1,'request',{session:OTHER}),nativeEvent(2,'result',{session:OTHER})];
    let offset=0;
    const rows=events.map(event=>{
      const value=observation(event,binding,offset);offset+=value.provenance.locator.length;
      insert(writer,value);return value;
    });
    if (binding.session_id===SESSION) expected=rows;
  }
  const legacyEvents=[{time:'2026-12-11T02:53:12',event:'request',id:7,op:'inspect',path:objectPath},
    {time:'2026-12-11T02:53:13',event:'result',id:7,ok:true,error:null,count:0}];
  const originals=legacyEvents.map(event=>JSON.stringify(event));
  const legacyBytes=Buffer.from(originals.join('\n')+'\n');
  legacySource={format:'PB-FILES-LEGACY-1',path:path.join(dir,'never-opened-legacy.jsonl'),
    source_bytes:legacyBytes.length,source_sha256:sha(legacyBytes)};
  const canonical=JSON.stringify(Object.fromEntries(Object.entries(legacySource).sort(([a],[b])=>a.localeCompare(b))));
  const binding={...legacySource,session_id:'legacy-'+sha(canonical)};
  const prefix=`pb-files:${binding.session_id}`;
  let offset=0;
  legacyExpected=legacyEvents.map((event,i)=>{
    const derived={identity_origin:'source-derived',session_id:binding.session_id,
      event_id:`${prefix}:byte:${offset}`,action_id:`${prefix}:job:7:request:0`,
      op:'inspect',path:objectPath,object_uri:pathToFileURL(objectPath).href,
      ...(i?{request_event_id:`${prefix}:byte:0`}:{})};
    const value=observation(event,binding,offset,{original:originals[i],derived});
    offset+=value.provenance.locator.length;insert(writer,value);return value;
  });
  const excluded='EXCLUDED_TEST_RECORD';
  writer.prepare('INSERT INTO events(ts,kind,source,body,body_sha256,meta) VALUES(?,?,?,?,?,?)')
    .run('2026-12-12','transcript','fixture',excluded,sha(`transcript\x1ffixture\x1f${excluded}`),'{}');
  writer.exec('COMMIT');
} finally {writer.close();}

const fixture={database,sources,session:SESSION,other_session:OTHER,expected,
  legacy_source:legacySource,legacy_expected:legacyExpected,artifacts:dir,objectPath};
// Fixture databases remain available under TMPDIR for failure diagnosis.

test('file results preserve their request ID and report whether that request is present',()=>{
  const database=copiedDatabase();
  let index=createFileActivityIndex({...fixture,database});
  try {assert.equal(index.get(fixture.expected[1].event.event_id).request_available,true);}
  finally {index.close();}
  const db=new DatabaseSync(database);
  try {db.prepare('DELETE FROM events WHERE source=?').run(fixture.expected[0].event.event_id);}
  finally {db.close();}
  index=createFileActivityIndex({...fixture,database});
  try {
    const result=index.get(fixture.expected[1].event.event_id);
    assert.equal(result.request_event_id,fixture.expected[0].event.event_id);
    assert.equal(result.request_available,false);
  } finally {index.close();}
});

test('a request cannot carry another request reference even when their action matches',()=>{
  const database=copiedDatabase(),id=fixture.expected[2].event.event_id;
  const prior=fixture.expected[0].event;
  alterObservation(database,id,value=>{
    value.event.id=prior.id;value.event.action_id=prior.action_id;
    value.event.request_event_id=prior.event_id;
  });
  const index=createFileActivityIndex({...fixture,database});
  try {assert.throws(()=>index.get(id),/only valid on result or timeout/);}
  finally {index.close();}
});

function copiedDatabase() {
  const target = path.join(fixture.artifacts,`node-case-${randomUUID()}.sqlite`);
  fs.copyFileSync(fixture.database,target);
  return target;
}

function alterObservation(database,eventId,change) {
  const writer=new DatabaseSync(database);
  try {
    const row=writer.prepare("SELECT * FROM events WHERE kind='application-activity' AND source=?").get(eventId);
    const value=JSON.parse(row.body);change(value);
    value.original_json=JSON.stringify(value.event);
    const bytes=Buffer.from(value.original_json+'\n');
    value.provenance.locator.length=bytes.length;
    value.provenance.source_record_sha256=sha(bytes);
    const body=JSON.stringify(value);
    writer.prepare('UPDATE events SET body=?,body_sha256=?,meta=? WHERE id=?')
      .run(body,sha(`application-activity\x1f${eventId}\x1f${body}`),JSON.stringify(value.provenance),row.id);
  } finally {writer.close();}
}

test('returns exact application event, original JSON and request/object links without reading source',()=>{
  const index=createFileActivityIndex(fixture);
  try {
    assert.equal(fs.existsSync(fixture.sources[0].path),false);
    const page=index.list({session:fixture.session,after:0});
    assert.equal(page.events.length,4);
    assert.equal(page.events[1].kind,'application-activity');
    assert.equal(page.events[1].application_id,'pb-files');
    assert.deepEqual(page.events[1].event,fixture.expected[1].event);
    assert.equal(page.events[1].original_json,fixture.expected[1].original_json);
    assert.equal(page.events[1].request_event_id,page.events[0].event_id);
    assert.deepEqual(index.get(page.events[1].request_event_id),page.events[0]);
    assert.equal(page.events[1].action_id,page.events[0].action_id);
    assert.equal(page.events[1].event.path,fixture.objectPath);
    assert.deepEqual(page.events[1].provenance,fixture.expected[1].provenance);
    assert.equal(JSON.stringify(page).includes('EXCLUDED_TEST_RECORD'),false);
  } finally {index.close();}
});

test('forward and earlier pages preserve complete ordering and explicit session filtering',()=>{
  const index=createFileActivityIndex(fixture);
  try {
    let after=0;const seen=[];
    for(let n=0;n<10;n++) {
      const page=index.list({after,limit:2});seen.push(...page.events.map(e=>e.id));
      after=page.cursor;if(!page.has_more)break;
    }
    assert.equal(seen.length,6);assert.equal(new Set(seen).size,6);
    assert.deepEqual([...seen].sort((a,b)=>a-b),seen);
    const newest=index.list({limit:2});assert.equal(newest.events.length,2);
    const older=index.list({before:newest.before_cursor,limit:2});
    assert(older.events.every(e=>e.id<newest.before_cursor));
    const only=index.list({session:fixture.other_session,after:0});
    assert.equal(only.events.length,2);assert(only.events.every(e=>e.session_id===fixture.other_session));
  } finally {index.close();}
});

test('rejects invalid bounds and ambiguous bindings',()=>{
  assert.throws(()=>createFileActivityIndex({...fixture,sources:[fixture.sources[0],fixture.sources[0]]}),/Duplicate/);
  const index=createFileActivityIndex(fixture);
  try {
    for(const options of [{limit:101},{limit:0},{after:-2},{after:'0'},{session:'unknown'},{before:0}])
      assert.throws(()=>index.list(options),/bounds or session/);
  } finally {index.close();}
});

test('detects altered body and altered unbound metadata separately',()=>{
  for(const part of ['body','meta']) {
    const database=copiedDatabase();const writer=new DatabaseSync(database);
    const id=writer.prepare("SELECT MIN(id) AS id FROM events WHERE kind='application-activity'").get().id;
    writer.prepare(`UPDATE events SET ${part}=? WHERE id=?`).run('{}',id);writer.close();
    const index=createFileActivityIndex({...fixture,database});
    try {assert.throws(()=>index.list({after:0}),part==='body'?/digest mismatch/:/digest-bound provenance/);}
    finally {index.close();}
  }
});

test('known row byte limits reject oversized content and unbound sessions are not exposed',()=>{
  const database=copiedDatabase();const writer=new DatabaseSync(database);
  const id=writer.prepare("SELECT MIN(id) AS id FROM events WHERE kind='application-activity'").get().id;
  writer.prepare('UPDATE events SET body=? WHERE id=?').run('x'.repeat(1024*1024+1),id);writer.close();
  const index=createFileActivityIndex({...fixture,database});
  try {assert.throws(()=>index.list({after:0}),/bounded format/);}
  finally {index.close();}
  const selected=createFileActivityIndex({...fixture,sources:[fixture.sources[1]]});
  try {assert.equal(selected.list({after:0}).events.length,2);}
  finally {selected.close();}
});

test('opening and closing the read API preserves database rows',()=>{
  const database=copiedDatabase();const before=fs.readFileSync(database);
  const index=createFileActivityIndex({...fixture,database});
  index.list({after:0});index.sessions();index.close();
  assert.deepEqual(fs.readFileSync(database),before);
});

test('pinned legacy observations expose derived links separately and resolve the original request',()=>{
  const index=createFileActivityIndex({...fixture,sources:[fixture.legacy_source]});
  try {
    assert.equal(fs.existsSync(fixture.legacy_source.path),false);
    const page=index.list({after:0});assert.equal(page.events.length,2);
    const request=page.events[0],result=page.events[1];
    assert.equal(result.identity_origin,'source-derived');
    assert.equal(result.event.event_id,undefined);
    assert.deepEqual(result.event,fixture.legacy_expected[1].event);
    assert.equal(result.original_json,fixture.legacy_expected[1].original_json);
    assert.equal(result.links.path,fixture.objectPath);
    assert.equal(result.request_event_id,request.event_id);
    assert.equal(result.action_id,request.action_id);
    assert.deepEqual(index.get(result.request_event_id),request);
    assert.equal(index.sessions()[0].session_id,result.session_id);
    assert.equal(index.get(fixture.expected[0].event.event_id),null);
  } finally {index.close();}
});

test('wrong request action, operation, object and query fail both single-event and list reads',()=>{
  const resultId=fixture.expected[1].event.event_id;
  for (const change of [
    value=>{value.event.id=2;value.event.action_id=`pb-files:${fixture.session}:job:2`;},
    value=>{value.event.op='open';},
    value=>{value.event.path=path.join(fixture.artifacts,'elsewhere');value.event.object_uri=pathToFileURL(path.join(fixture.artifacts,'elsewhere')).href;},
    value=>{value.event.query='a different query';}
  ]) {
    const database=copiedDatabase();alterObservation(database,resultId,change);
    const index=createFileActivityIndex({...fixture,database});
    try {
      assert.throws(()=>index.get(resultId),/request link/);
      assert.throws(()=>index.list({after:0}),/request link/);
    } finally {index.close();}
  }
});

test('references to a non-request event fail even when action and object match',()=>{
  const database=copiedDatabase();
  alterObservation(database,fixture.expected[0].event.event_id,value=>{value.event.event='cached_directory';});
  const index=createFileActivityIndex({...fixture,database});
  try {assert.throws(()=>index.get(fixture.expected[1].event.event_id),/request link/);}
  finally {index.close();}
});

test('linked request digest is checked even when the requested page contains only its result',()=>{
  const database=copiedDatabase();const writer=new DatabaseSync(database);
  writer.prepare('UPDATE events SET body=? WHERE source=?').run('{}',fixture.expected[0].event.event_id);
  const resultRow=writer.prepare('SELECT id FROM events WHERE source=?').get(fixture.expected[1].event.event_id);
  writer.close();const index=createFileActivityIndex({...fixture,database});
  try {
    assert.throws(()=>index.list({after:resultRow.id-1,limit:1}),/digest mismatch/);
    assert.throws(()=>index.get(fixture.expected[1].event.event_id),/digest mismatch/);
  } finally {index.close();}
});

test('ambiguous request IDs are refused while resolving a result',()=>{
  const database=copiedDatabase();const writer=new DatabaseSync(database);
  const row=writer.prepare('SELECT * FROM events WHERE source=?').get(fixture.expected[0].event.event_id);
  const body=JSON.stringify(JSON.parse(row.body),null,2);
  writer.prepare('INSERT INTO events(ts,kind,source,body,body_sha256,meta) VALUES(?,?,?,?,?,?)')
    .run(row.ts,row.kind,row.source,body,sha(`${row.kind}\x1f${row.source}\x1f${body}`),row.meta);
  writer.close();const index=createFileActivityIndex({...fixture,database});
  try {assert.throws(()=>index.get(fixture.expected[1].event.event_id),/Ambiguous application request/);}
  finally {index.close();}
});

test('missing requests remain unresolved without inventing linked records',()=>{
  const database=copiedDatabase();const writer=new DatabaseSync(database);
  writer.prepare('DELETE FROM events WHERE source=?').run(fixture.expected[0].event.event_id);
  writer.close();const index=createFileActivityIndex({...fixture,database});
  try {
    const result=index.get(fixture.expected[1].event.event_id);
    assert.equal(result.request_event_id,fixture.expected[0].event.event_id);
    assert.equal(index.get(result.request_event_id),null);
  } finally {index.close();}
});

test('legacy derived operation must agree with its original request',()=>{
  const database=copiedDatabase();const resultId=fixture.legacy_expected[1].derived.event_id;
  alterObservation(database,resultId,value=>{value.derived.op='open';});
  const index=createFileActivityIndex({...fixture,database,sources:[fixture.legacy_source]});
  try {assert.throws(()=>index.get(resultId),/request link/);}
  finally {index.close();}
});

test('digest-valid provenance still has to match the explicitly selected source',()=>{
  const database=copiedDatabase();
  alterObservation(database,fixture.expected[0].event.event_id,value=>{value.provenance.path+='.different';});
  const index=createFileActivityIndex({...fixture,database});
  try {assert.throws(()=>index.list({after:0}),/explicit binding/);}
  finally {index.close();}
});

test('cross-session, forward and malformed request references are refused',()=>{
  const resultId=fixture.expected[1].event.event_id;
  for (const reference of [`pb-files:${OTHER}:event:1`,`pb-files:${SESSION}:event:3`,
      `pb-files:${SESSION}:event:0`,'not-an-event',17]) {
    const database=copiedDatabase();
    alterObservation(database,resultId,value=>{value.event.request_event_id=reference;});
    const index=createFileActivityIndex({...fixture,database});
    try {assert.throws(()=>index.get(resultId),/request reference/);}
    finally {index.close();}
  }
});

test('page event and scan limits preserve progress past excluded sessions',()=>{
  for (const mode of ['event-count','scan-count']) {
    const database=copiedDatabase();const db=new DatabaseSync(database);
    try {
      db.exec('DELETE FROM events; BEGIN');
      let offset=0;
      const count=mode==='event-count'?130:501;
      const binding=mode==='event-count'?sources[0]:sources[1];
      for(let seq=1;seq<=count;seq++) {
        const value=observation(nativeEvent(seq,'request',{session:binding.session_id,job:seq}),binding,offset);
        offset+=value.provenance.locator.length;insert(db,value);
      }
      if(mode==='scan-count') insert(db,observation(nativeEvent(1,'request'),sources[0],0));
      db.exec('COMMIT');
    } finally {db.close();}
    const index=createFileActivityIndex({...fixture,database,sources:[sources[0]]});
    try {
      const first=index.list({after:0,limit:100});
      assert.equal(first.events.length,mode==='event-count'?100:0);
      assert.equal(first.scanned,mode==='event-count'?100:500);
      assert.equal(first.has_more,true);
      const second=index.list({after:first.cursor,limit:100});
      assert.equal(second.events.length,mode==='event-count'?30:1);
      assert.equal(second.has_more,false);
      assert(second.events.every(event=>event.id>first.cursor));
    } finally {index.close();}
  }
});

test('large original events page within four MiB without skipping or duplicating events',()=>{
  const database=copiedDatabase();const db=new DatabaseSync(database);
  try {
    db.exec('DELETE FROM events; BEGIN');let offset=0;
    for(let seq=1;seq<=100;seq++) {
      const value=observation(nativeEvent(seq,'request',{job:seq,payload:'x'.repeat(70*1024)}),sources[0],offset);
      offset+=value.provenance.locator.length;insert(db,value);
    }
    db.exec('COMMIT');
  } finally {db.close();}
  const index=createFileActivityIndex({...fixture,database,sources:[sources[0]]});
  try {
    let after=0;const seen=[];
    for(let n=0;n<10;n++) {
      const page=index.list({after,limit:100});
      assert(Buffer.byteLength(JSON.stringify(page))<=4*1024*1024);
      assert(page.events.length>0 && page.events.length<100);
      seen.push(...page.events.map(event=>event.id));after=page.cursor;
      if(!page.has_more)break;
    }
    assert.deepEqual(seen,Array.from({length:100},(_,i)=>i+1));
  } finally {index.close();}
});

test('oversized provenance is refused before its body is returned',()=>{
  const database=copiedDatabase();const db=new DatabaseSync(database);
  try {db.prepare('UPDATE events SET meta=? WHERE source=?').run('x'.repeat(16385),expected[0].event.event_id);}
  finally {db.close();}
  const index=createFileActivityIndex({...fixture,database});
  try {assert.throws(()=>index.get(expected[0].event.event_id),/bounded format/);}
  finally {index.close();}
});
