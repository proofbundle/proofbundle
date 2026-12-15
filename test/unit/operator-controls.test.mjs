import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';

const html=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
test('standalone and root documents match and all generated receipt actions exist',()=>{
  assert.equal(html,readFileSync(new URL('../../proofbundle.html',import.meta.url),'utf8'));
  for(const name of ['heroVerifyNow','heroDownload','heroCopyText']){
    assert.equal(html.includes('onclick="'+name+'('),false,name);
  }
  for(const name of ['hero_verify_now','hero_download','hero_copy_text','hero_open_history']){
    assert.ok(html.includes('function '+name+'('),name);
    assert.ok(html.includes('onclick="'+name+'('),name);
  }
  assert.equal((html.match(/onclick="hero_copy_text\(this\.previousElementSibling\.textContent,/g)||[]).length,5);
  assert.ok(html.includes('.proofbundle.archive.pb.json'));
});

test('the actual seal card copies exact rendered text, verifies and downloads its own index',()=>{
  const actions=[];
  const start=html.indexOf('<code id="hero-root-');
  const end=html.indexOf('<div class="hc-hint">',start);
  assert.ok(start>0&&end>start);
  const view=html.slice(start,end);
  const root='a/9_-',bundle_root='b+/=',seal_pub='c-_=',idx=2;
  const markup=vm.runInNewContext('String.raw'+String.fromCharCode(96)+view+String.fromCharCode(96),
    {root,bundle_root,seal_pub,pub_fp:'public',idx,esc:String});
  const dom=new JSDOM(markup);
  const buttons=[...dom.window.document.querySelectorAll('button')];
  for(const button of buttons){
    const context={button,hero_copy_text:v=>actions.push(v),hero_verify_now:i=>actions.push('verify '+i),
      hero_download:i=>actions.push('download '+i),hero_open_history:()=>actions.push('history')};
    vm.runInNewContext('(function(){'+button.getAttribute('onclick')+'}).call(button)',context);
  }
  assert.deepEqual(actions,[root,bundle_root,seal_pub,'verify 2','download 2','history']);
  dom.window.close();
});

test('creating and checking a key do not download it or imply a network registration',async()=>{
  const dom=new JSDOM(html.slice(html.indexOf('<div class="tab-panel" id="panel-local-identity">'),html.indexOf('</details>',html.indexOf('id="native-agent-id"'))+10));
  const {document}=dom.window;
  const get=id=>document.getElementById('native-agent-'+id);
  get('id').value='test-agent';
  document.getElementById('native-session-id').value='local-test';
  const fingerprint_sha256='ab'.repeat(32);
  const identity={id:'test-agent',session_id:'local-test',fingerprint_sha256};
  const record={identity,aibom:{},state_packet:{},extra:'omit'};
  let keeps=0,created=0,files=[];
  const c=vm.createContext({document,
    custody_persistent:async()=>false,keep:async()=>++keeps>1,
    register_agent:async()=>{created++;return record},agent_registration:async()=>record,
    connect_agent:async()=>({transport:'folder-verifier',identity,verifier:{}}),
    dl_text:(n,t)=>files.push({n,t})});
  const start=html.indexOf(' function agent_form()');
  vm.runInContext(html.slice(start,html.indexOf(' function want()',start)),c);
  await c.register_from_form(false);
  assert.match(get('status').textContent,/canceled/);
  assert.equal(created,0);
  await c.register_from_form(false);
  assert.equal(created,1);assert.equal(files.length,0);
  await c.check_from_form();
  assert.equal(files.length,0);
  assert.match(get('status').textContent,/Local folder verifier ready/);
  assert.ok(get('status').textContent.includes(fingerprint_sha256));
  assert.equal(get('status').textContent.includes('undefined'),false);
  await c.register_from_form(true);
  assert.equal(created,1);assert.equal(files.length,1);
  assert.deepEqual(Object.keys(JSON.parse(files[0].t)).sort(),['aibom','identity','state_packet']);
  assert.equal(get('register-export').getAttribute('onclick'),'pb_local_identity.register_from_form()');
  await c.register_from_form();
  assert.equal(created,2);assert.equal(files.length,2);
  assert.equal(files[1].n,'proofbundle-agent-'+fingerprint_sha256.slice(0,16)+'.json');
  assert.deepEqual(JSON.parse(files[1].t),{identity,aibom:{},state_packet:{}});
  c.connect_agent=async()=>({transport:'folder-verifier',identity:{...identity,session_id:'another'},verifier:{}});
  await c.check_from_form();
  assert.match(get('status').textContent,/Could not confirm/);
  assert.equal(get('check').disabled,false);
  dom.window.close();
});

test('passive, locked, canceled and active states always give the operator a way forward',async()=>{
  const dom=new JSDOM('<p id="native-identity-summary"></p><p id="aletheia-save-state"></p>'+
    ['pb-custody-start','native-identity-start','native-identity-keep','pb-keep-key'].map(id=>'<button id="'+id+'"></button>').join(''));
  const {document}=dom.window;
  const id=name=>document.getElementById(name);
  const start=html.indexOf(' function describe_recorder(');
  assert.ok(start>0);
  const c=vm.createContext({document});
  vm.runInContext(html.slice(start,html.indexOf(' async function seal_payload(',start)),c);
  c.describe_recorder(null);
  assert.equal(id('native-identity-start').textContent,'Start local identity');
  assert.equal(id('native-identity-keep').hidden,true);
  c.describe_recorder(null,'locked');
  assert.equal(id('pb-custody-start').textContent,'Unlock signing key');
  let attempts=0,wake;
  const record={identity:{id:'qa',fingerprint_sha256:'ab'.repeat(32)},session_only:false};
  c.identity_wanted=new Promise(resolve=>{wake=resolve});
  c.show_unlock_button=()=>{};
  c.identity=async()=>{
    if(++attempts===1)throw Object.assign(Error('Unlock canceled'),{retry_unlock:true});
    return record.identity;
  };
  const pending=c.custody_identity();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(attempts,1);
  assert.match(id('native-identity-summary').textContent,/canceled/);
  assert.equal(id('native-identity-start').hidden,false);
  wake();
  assert.equal(await pending,record.identity);
  assert.equal(attempts,2);
  c.describe_recorder(record);
  assert.equal(id('native-identity-start').hidden,true);
  assert.equal(id('pb-custody-start').hidden,true);
  assert.equal(id('native-identity-keep').hidden,true);
  c.describe_recorder({...record,session_only:true});
  assert.equal(id('native-identity-keep').hidden,false);
  c.identity=async()=>{throw Error('storage unavailable')};
  await assert.rejects(c.custody_identity(),/storage unavailable/);
  dom.window.close();
});
