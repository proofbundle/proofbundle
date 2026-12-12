import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';
const html=fs.readFileSync(new URL('../../index.html',import.meta.url),'utf8');
const start=html.indexOf('window.pb_agent_actions');
const end=html.indexOf('window.pb_live_rail',start);
assert.ok(start>=0&&end>start,'Activity module boundaries');
const source=html.slice(start,end);
function fixture(){
 let agents=[{agent_id:'one',provider:'test',session_id:'s1'}],failure=false,calls=0;
 const selector={value:'',innerHTML:''},status={textContent:'',classList:{add(){},remove(){}}};
 const stream=new EventTarget();const env={window:{},document:{getElementById:id=>id==='aa-target'?selector:id==='aa-status'?status:null},localStorage:{getItem:()=>null},esc:s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),orch_state:{events:stream},setTimeout,clearTimeout,URLSearchParams,fetch:async url=>{calls++;return {ok:!failure,status:failure?503:200,json:async()=>failure?{error:'temporarily unavailable'}:url==='/api/activity/agents'?{agents}:{sessions:[]}};}};
 vm.runInNewContext(source,env);return{api:env.window.pb_agent_actions,selector,stream,status,setAgents:v=>agents=v,fail:v=>failure=v,calls:()=>calls};
}
test('SSE reconnect adds new agent and preserves selected source and loaded rows',async()=>{
 const f=fixture();await f.api.start();await f.api.start();f.api.state.target='agent:one';f.selector.value='agent:one';f.api.state.rows.set(7,{id:7});
 f.setAgents([{agent_id:'one',provider:'test',session_id:'s1'},{agent_id:'two',provider:'test',session_id:'s2'}]);
 const before=f.calls();f.stream.dispatchEvent(new Event('ready'));f.stream.dispatchEvent(new Event('ready'));await new Promise(r=>setTimeout(r,10));
 assert.equal(f.api.state.agents.length,2);assert.match(f.selector.innerHTML,/agent:two/);assert.equal(f.selector.value,'agent:one');assert.equal(f.api.state.rows.size,1);assert.equal(f.calls()-before,2);
});
test('catalog request failure keeps last good sources and loaded rows',async()=>{
 const f=fixture();await f.api.start();f.api.state.rows.set(9,{id:9});f.fail(true);await f.api.refresh_sources();assert.equal(f.api.state.agents.length,1);assert.match(f.selector.innerHTML,/agent:one/);assert.equal(f.api.state.rows.size,1);assert.match(f.status.textContent,/temporarily unavailable/);
});
test('removed selected source remains selectable as unavailable without discarding its rows',async()=>{
 const f=fixture();await f.api.start();f.api.state.target='agent:one';f.selector.value='agent:one';f.api.state.rows.set(9,{id:9});f.setAgents([]);await f.api.refresh_sources();assert.match(f.selector.innerHTML,/source unavailable/);assert.equal(f.selector.value,'agent:one');assert.equal(f.api.state.rows.size,1);
});
