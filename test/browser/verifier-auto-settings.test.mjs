import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
const html=fs.readFileSync(new URL('../../proofbundle.html',import.meta.url),'utf8');
const script=html.match(/<script[^>]*id="pb-verifier-relay"[^>]*>([\s\S]*?)<\/script>/)[1];
const key='pb.verifier.auto-settings.v1';
function page(stored,storageFails=false){
 const dom=new JSDOM('<input id="pb-verifier-auto-on" type="checkbox"><input id="pb-verifier-interval-on" type="checkbox"><input id="pb-verifier-interval-s"><div id="pb-verifier-auto-status"></div>',{url:'https://proofbundle.test',runScripts:'outside-only'}),w=dom.window;
 if(stored!==undefined)w.localStorage.setItem(key,stored);
 if(storageFails)Object.defineProperty(w,'localStorage',{value:{getItem:()=>null,setItem:()=>{throw Error('storage unavailable');}}});
 w.pb_core={};w.pb_dialogue_pq={};w.setTimeout=()=>0;
 const intervals=new Map();let next=0;
 w.setInterval=(callback,milliseconds)=>{intervals.set(++next,{callback,milliseconds});return next;};w.clearInterval=id=>intervals.delete(id);
 w.eval(script);
 return {w,intervals,close:()=>w.close()};
}
const folder={kind:'directory',name:'synthetic-bus',async getDirectoryHandle(){return this;},async *entries(){},async queryPermission(){return 'granted';}};
test('fresh browser retains opt-in default and waits for a folder',async()=>{
 const p=page();try{assert.equal(p.w.pb_verifier.auto_state().interval_on,false);await p.w.pb_verifier.attach_folder(folder);assert.equal(p.intervals.size,0);}finally{p.close();}
});
test('chosen interval survives fresh page and resumes only after folder attachment',async()=>{
 const first=page();let stored;
 try{await first.w.pb_verifier.set_interval(true,17);stored=first.w.localStorage.getItem(key);assert.equal(first.intervals.size,0);}finally{first.close();}
 const second=page(stored);
 try{assert.equal(second.w.pb_verifier.auto_state().interval_on,true);assert.equal(second.intervals.size,0);await second.w.pb_verifier.attach_folder(folder);assert.equal(second.intervals.size,1);assert.equal([...second.intervals.values()][0].milliseconds,17000);assert.equal(second.w.document.getElementById('pb-verifier-interval-on').checked,true);}finally{second.close();}
});
test('disabling the interval survives reload and stops the current timer',async()=>{
 const p=page();let saved;
 try{await p.w.pb_verifier.attach_folder(folder);await p.w.pb_verifier.set_interval(true,12);assert.equal(p.intervals.size,1);await p.w.pb_verifier.set_interval(false,12);assert.equal(p.intervals.size,0);saved=p.w.localStorage.getItem(key);}finally{p.close();}
 const next=page(saved);try{await next.w.pb_verifier.attach_folder(folder);assert.equal(next.intervals.size,0);}finally{next.close();}
});
test('observer preference survives reload',async()=>{
 const p=page();let saved;try{await p.w.pb_verifier.set_observe(false);saved=p.w.localStorage.getItem(key);}finally{p.close();}
 const next=page(saved);try{assert.equal(next.w.pb_verifier.auto_state().observe,false);}finally{next.close();}
});
test('invalid stored settings never start an interval',async()=>{
 for(const value of ['{',JSON.stringify({version:1,observe:true,interval_on:true,interval_s:0})]){
  const p=page(value);try{await p.w.pb_verifier.attach_folder(folder);assert.equal(p.intervals.size,0);assert.equal(p.w.pb_verifier.auto_state().errors[0].reason,'settings');}finally{p.close();}
 }
});
test('storage failure is reported while the current choice remains usable',async()=>{
 const p=page(undefined,true);try{await p.w.pb_verifier.set_interval(true,11);await p.w.pb_verifier.attach_folder(folder);assert.equal(p.intervals.size,1);assert.match(p.w.document.getElementById('pb-verifier-auto-status').textContent,/could not be saved/);}finally{p.close();}
});
test('both HTML entry points carry identical verifier code',()=>{
 const index=fs.readFileSync(new URL('../../index.html',import.meta.url),'utf8');
 assert.equal(index.match(/<script[^>]*id="pb-verifier-relay"[^>]*>([\s\S]*?)<\/script>/)[1],script);
});
