import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {createActivityIndex} from '../../agent/rail/activity-index.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');

test('tool call IDs accept strings or omission and reject structured values',()=>{
  for(const type of ['function_call','custom_tool_call','function_call_output','custom_tool_call_output']) {
    for(const callId of [{unexpected:true},42,null,[],true]) {
      const f=fixture();f.add(1,{type,call_id:callId});
      const index=f.open();
      try {assert.throws(()=>index.list(),/call ID must be a string/);}
      finally {index.close();f.db.close();}
    }
    const f=fixture();f.add(1,{type,call_id:'original-call'});f.add(2,{type});
    const index=f.open();
    try {assert.deepEqual(index.list({after:0}).events.map(e=>e.event),[{type,call_id:'original-call'},{type}]);}
    finally {index.close();f.db.close();}
  }
});

function fixture() {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(),'pb-rail-activity-'));
  const database = path.join(dir,'events.sqlite');
  const db = new DatabaseSync(database);
  db.exec('CREATE TABLE events(id INTEGER PRIMARY KEY,ts TEXT,kind TEXT,source TEXT,body TEXT,body_sha256 TEXT,meta TEXT); CREATE INDEX kind_index ON events(kind);');
  const source = path.join(dir,'transcript-never-opened.jsonl');
  const manifest = {path:path.join(dir,'sources.json')};
  const binding = {provider:'codex',session:'native-1',source,canonical_identity_id:'agent-1',canonical_session_id:'canonical-1'};
  fs.writeFileSync(manifest.path,JSON.stringify([binding,{provider:'claude',session:'unbound',source}]));
  manifest.sha256 = sha(fs.readFileSync(manifest.path));
  function add(id,event,{kind='public-activity',session='native-1',identity='agent-1',digest}={}) {
    const body=JSON.stringify(event),src=`codex:${session}:public:${id}`;
    const meta={provider:'codex',session_id:session,path:source,event_id:String(id),locator:id,
      source_record_sha256:'a'.repeat(64),manifest_binding:{canonical_identity_id:identity,canonical_session_id:'canonical-1'}};
    db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?)').run(id,'2026-12-12',kind,src,body,
      digest??sha(Buffer.from(`${kind}\x1f${src}\x1f${body}`)),JSON.stringify(meta));
  }
  const config={database,manifest};
  return {dir,db,config,add,open:(options={watch:false})=>createActivityIndex(config,{'agent-1':{}},options)};
}

test('ambiguous manifest paths are rejected before collected activity can disappear',()=>{
  for (const provider of ['codex','claude','cline','mimo']) {
    for (const variant of ['trailing-slash','double-separator','dot-segment']) {
      const f=fixture();
      const [binding]=JSON.parse(fs.readFileSync(f.config.manifest.path,'utf8'));
      binding.provider=provider;
      binding.source=variant==='trailing-slash' ? binding.source+'/' :
        variant==='double-separator' ? binding.source.replace('/transcript','//transcript') :
        binding.source.replace('/transcript','/./transcript');
      fs.writeFileSync(f.config.manifest.path,JSON.stringify([binding]));
      f.config.manifest.sha256=sha(fs.readFileSync(f.config.manifest.path));
      try {assert.throws(()=>f.open(),/canonical absolute path/);}
      finally {f.db.close();}
    }
  }
  const f=fixture(),[binding]=JSON.parse(fs.readFileSync(f.config.manifest.path,'utf8'));
  binding.provider='mimo';delete binding.source;binding.source_directory=f.dir+'/';
  fs.writeFileSync(f.config.manifest.path,JSON.stringify([binding]));
  f.config.manifest.sha256=sha(fs.readFileSync(f.config.manifest.path));
  try {assert.throws(()=>f.open(),/canonical absolute path/);}
  finally {f.db.close();}
});

test('public calls and results keep identity, call pairing and source locations; private kinds never load',()=>{
  const f=fixture();
  f.add(1,{type:'function_call',call_id:'call-1',name:'terminal',arguments:'{}',thinking:'private field'});
  f.add(2,{type:'function_call_output',call_id:'call-1',output:'exit 0'});
  f.add(3,{type:'message',role:'assistant',content:[{type:'text',text:'PRIVATE'}]},{kind:'private-transcript'});
  const index=f.open();
  try {
    const page=index.list({after:0});
    assert.equal(page.events.length,2);assert.equal(page.tip,2);
    assert.deepEqual(page.events.map(x=>x.event.call_id),['call-1','call-1']);
    assert.equal(page.events[0].agent_id,'agent-1');assert.equal(page.events[0].provenance.locator,1);
    assert.equal('thinking' in page.events[0].event,false);
    assert.deepEqual(index.agents(),[{agent_id:'agent-1',provider:'codex',session_id:'native-1'}]);
    assert.equal(fs.existsSync(path.join(f.dir,'transcript-never-opened.jsonl')),false);
  } finally {index.close();f.db.close();}
});

test('latest, earlier and forward pages remain ordered and do not repeat or skip selected rows',()=>{
  const f=fixture();for(let i=1;i<=8;i++)f.add(i,{type:'function_call_output',call_id:`c${i}`,output:String(i)});
  const index=f.open();
  try {
    const latest=index.list({limit:3});assert.deepEqual(latest.events.map(x=>x.id),[6,7,8]);assert.equal(latest.cursor,8);
    const older=index.list({before:latest.before_cursor,limit:3});assert.deepEqual(older.events.map(x=>x.id),[3,4,5]);
    const first=index.list({after:0,limit:3});assert.deepEqual(first.events.map(x=>x.id),[1,2,3]);
    assert.deepEqual(index.list({after:first.cursor,limit:3}).events.map(x=>x.id),[4,5,6]);
    assert.equal(index.list({after:8}).has_more,false);
    assert.throws(()=>index.list({agent:'unregistered'}),/identity/);
    assert.throws(()=>index.list({limit:101}),/bounds/);
  } finally {index.close();f.db.close();}
});

test('unmapped native sessions are skipped without adopting their claimed identity',()=>{
  const f=fixture();f.add(1,{type:'function_call',name:'private'},{session:'not-bound'});
  f.add(2,{type:'function_call',name:'public'});
  const index=f.open();try{assert.deepEqual(index.list({after:0}).events.map(x=>x.id),[2]);}
  finally{index.close();f.db.close();}
});

test('changed manifest, forged row digest, mismatched identity and private channels fail closed',()=>{
  for(const mode of ['manifest','digest','identity','channel']) {
    const f=fixture();f.add(1,{type:'function_call',...(mode==='channel'?{channel:'analysis'}:{})},
      {...(mode==='digest'?{digest:'0'.repeat(64)}:{}),...(mode==='identity'?{identity:'other'}:{})});
    if(mode==='manifest') {
      fs.appendFileSync(f.config.manifest.path,' ');assert.throws(()=>f.open(),/pin mismatch/);f.db.close();continue;
    }
    const index=f.open();try{assert.throws(()=>index.list(),/digest|identity|channel/);}finally{index.close();f.db.close();}
  }
});

test('large rows expose size and locator without silently truncating tool output',()=>{
  const f=fixture();f.add(1,{type:'function_call_output',output:'x'.repeat(1024*1024+1)});
  const index=f.open();try{const row=index.list().events[0];assert.equal(row.content_available,false);
    assert.ok(row.body_bytes>1024*1024);assert.equal(row.provenance.locator,1);assert.equal(row.event,undefined);}
  finally{index.close();f.db.close();}
});

test('existing SQLite write emits an event and the read-only viewer leaves stored rows unchanged',async()=>{
  const f=fixture(),index=f.open({watch:true});
  try {
    const event=once(index.events,'available',{signal:AbortSignal.timeout(3000)});
    f.add(1,{type:'function_call_output',output:'new'});await event;
    const before=sha(fs.readFileSync(f.config.database));
    assert.equal(index.list().events.length,1);assert.equal(sha(fs.readFileSync(f.config.database)),before);
  } finally{index.close();f.db.close();}
});

test('provider status events retain public state and reject unsupported status payloads',()=>{
  const f=fixture();
  f.add(1,{type:'provider_status',status:'turn.started',thinking:'private'});
  f.add(2,{type:'provider_status',status:'turn.failed',message:'Provider deadline reached'});
  const index=f.open();
  try {
    assert.deepEqual(index.list({after:0}).events.map(x=>x.event),[
      {type:'provider_status',status:'turn.started'},
      {type:'provider_status',status:'turn.failed',message:'Provider deadline reached'},
    ]);
    f.add(3,{type:'provider_status',status:'thinking'});
    assert.throws(()=>index.list({after:2}),/provider status rejected/);
  } finally {index.close();f.db.close();}
});

test('database symlink observes writes to the real database WAL',async()=>{
  const f=fixture();f.db.exec('PRAGMA journal_mode=WAL');
  const aliases=path.join(f.dir,'aliases');fs.mkdirSync(aliases);
  const alias=path.join(aliases,'memory.sqlite');fs.symlinkSync(f.config.database,alias);
  f.config.database=alias;
  const index=f.open({watch:true});
  try {
    const event=once(index.events,'available',{signal:AbortSignal.timeout(3000)});
    f.add(1,{type:'function_call_output',call_id:'through-link',output:'new'});await event;
    assert.equal(index.list().events[0].event.call_id,'through-link');
  } finally {index.close();f.db.close();}
});
