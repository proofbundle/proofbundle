import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
const html=fs.readFileSync(new URL('../../index.html',import.meta.url),'utf8');
test('every inline script in the deployable HTML parses',()=>{const dom=new JSDOM(html);for(const s of dom.window.document.scripts){if(s.src||s.type&&s.type!=='text/javascript')continue;new vm.Script(s.textContent);}dom.window.close();});
test('Showcase buttons invoke the implementation and commit the complete result to history',async()=>{
 const dom=new JSDOM('<div id="sc-demo"><button></button></div><div id="sc-trace-demo"></div>');const records=[];
 const c=vm.createContext({document:dom.window.document,showcases:[{id:'demo',run:async()=>({pub:'public-only',trace:[{title:'checked',body:'result',outcome:'VERIFIED'}]})}],esc:String,pb_verdict_class:()=>'',pb_verdict_badge:()=>'',canonical_json:JSON.stringify,chain_append:async(action,ref,note)=>{const r={seq:records.length,action,ref,note};records.push(r);return r;}});
 const a=html.indexOf('async function run_showcase(id)'),b=html.indexOf('/* ═',a);vm.runInContext(html.slice(a,b),c);await c.run_showcase('demo');
 assert.equal(records.length,1);assert.equal(JSON.parse(records[0].note).trace[0].body,'result');assert.equal(JSON.parse(records[0].note).public_key,'public-only');assert.equal(dom.window.document.querySelector('button').disabled,false);assert.match(dom.window.document.querySelector('#sc-trace-demo').textContent,/Recorded result/);dom.window.close();
});
test('algorithm results retain the original button for another run',()=>{const dom=new JSDOM('<div><button data-run="digest" disabled>Running</button></div>');const c=vm.createContext({document:dom.window.document});const a=html.indexOf('function pb_algorithm_result('),b=html.indexOf('async function test_kem',a);vm.runInContext(html.slice(a,b),c);const btn=dom.window.document.querySelector('button');c.pb_algorithm_result(btn,'first');c.pb_algorithm_result(btn,'second');assert.equal(btn.isConnected,true);assert.equal(btn.disabled,false);assert.equal(dom.window.document.querySelectorAll('.algo-test-result').length,1);assert.equal(dom.window.document.querySelector('.algo-test-result').textContent,'second');dom.window.close();});
test('generated controls do not retain renamed nonexistent handlers',()=>{for(const name of ['runShowcase','showDomain','evaluateDomainExample','loadDomainIntoSeal','loadDomainContextToVerify','storeVerify','useAsParent','dlStored','removeStored'])assert.ok(!html.includes('onclick="'+name+'('),name);});
test('selecting an unbound agent clears prior activity without borrowing another session',async()=>{
 const nodes={'aa-target':{value:''},'aa-binding':{textContent:''},'aa-converse':{disabled:false}};let reset=0,loads=0,message='';
 const c=vm.createContext({st:{started:true,agents:[{agent_id:'known',session_id:'known-session',provider:'provider'}],target:'agent:known'},by:id=>nodes[id],subscribe:async()=>{},reset_view:()=>reset++,status:x=>message=x,load_newer:async()=>loads++});
 const a=html.indexOf('  async function select(value) {',html.indexOf('window.pb_agent_actions')),b=html.indexOf('  async function open_conversation()',a);vm.runInContext(html.slice(a,b),c);await c.select('agent:unbound');
 assert.equal(reset,1);assert.equal(loads,0);assert.equal(nodes['aa-target'].value,'agent:unbound');assert.equal(nodes['aa-converse'].disabled,true);assert.match(message,/no bound activity source/);assert.equal(nodes['aa-binding'].textContent,'unbound');
});
