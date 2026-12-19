import test from 'node:test';
import assert from 'node:assert/strict';
import {MessageChannel} from 'node:worker_threads';
import {installLocalRelay,installParentRelay} from '../../agent/rail/browser-message-relay.mjs';
const nonce='a'.repeat(64), token='b'.repeat(43), localOrigin='http://127.0.0.1:40257', parentOrigin='https://proofbundle.org';
function environment(origin){const listeners=new Map();return {location:{origin,href:origin+'/'},MessageChannel,EventSource:class extends EventTarget{},
 addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:(n,f)=>{if(listeners.get(n)===f)listeners.delete(n);},dispatch:(n,e)=>listeners.get(n)?.(e)};}
const json=()=>new Response('{"ok":true}',{headers:{'Content-Type':'application/json'}});
// The frame drops messages until a local relay is installed, as a browser drops postMessage to a frame that has not loaded.
function lateFrame(){const parent=environment(parentOrigin);parent.fetch=async()=>new Response('native');let local=null,sent=0;const loads=new Set();
 const frame={isConnected:true,contentWindow:{postMessage:(data,origin,ports)=>{sent++;if(local)local.dispatch('message',{data,origin:parentOrigin,source:parent,ports});}},
  addEventListener:(n,f)=>{if(n==='load')loads.add(f);},removeEventListener:(n,f)=>{if(n==='load')loads.delete(f);}};
 const boot=()=>{local=environment(localOrigin);local.parent=parent;local.fetch=async()=>json();return installLocalRelay({env:local,parentOrigin,localOrigin,nonce,token});};
 return {parent,frame,boot,load:()=>{for(const f of loads)f();},sent:()=>sent,drop:()=>{local=null;}};}
test('parent installed before the loopback frame loads still connects',async()=>{const f=lateFrame();const p=installParentRelay({env:f.parent,frame:f.frame,localOrigin,parentOrigin,nonce});let l;
 try{await new Promise(r=>setTimeout(r,600));assert.equal(p.status().ready,false);assert.ok(f.sent()>=2,'handshake is resent');
  l=f.boot();f.load();await p.ready;assert.equal(p.status().ready,true);assert.equal(l.status().connected,true);
  assert.deepEqual(await(await f.parent.fetch('/api/activity/agents')).json(),{ok:true});}finally{p.stop();l?.stop();}});
test('frame load before ready does not stop the relay',async()=>{const f=lateFrame();const p=installParentRelay({env:f.parent,frame:f.frame,localOrigin,parentOrigin,nonce});let l;
 try{f.load();assert.equal(p.status().stopped,false);l=f.boot();await p.ready;assert.equal(p.status().ready,true);}finally{p.stop();l?.stop();}});
test('frame reload after ready reconnects to the new loopback relay',async()=>{const f=lateFrame();const p=installParentRelay({env:f.parent,frame:f.frame,localOrigin,parentOrigin,nonce});let l1,l2;
 try{l1=f.boot();await p.ready;l1.stop();f.drop();f.load();assert.equal(p.status().ready,false);assert.equal(p.status().stopped,false);
  l2=f.boot();await p.ready;assert.equal(p.status().ready,true);assert.equal(l2.status().connected,true);
  assert.deepEqual(await(await f.parent.fetch('/api/activity/agents')).json(),{ok:true});}finally{p.stop();l1?.stop();l2?.stop();}});
test('stop ends handshake retries',async()=>{const f=lateFrame();const p=installParentRelay({env:f.parent,frame:f.frame,localOrigin,parentOrigin,nonce});await new Promise(r=>setTimeout(r,300));p.stop();const n=f.sent();await new Promise(r=>setTimeout(r,600));assert.equal(f.sent(),n);});
