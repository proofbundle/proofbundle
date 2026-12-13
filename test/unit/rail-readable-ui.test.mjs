import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../../index.html',import.meta.url),'utf8');
const start=html.indexOf(' const readableCache=new Map()'),end=html.indexOf(' return {load,verify,canonical,readableRecord',start);
function fixture(json){const c=vm.createContext({json,document:{},console});vm.runInContext(html.slice(start,end),c);return c;}
const record={seq:17,hash:'abc'};
test('readable responses bind to the exact signed sequence and hash',async()=>{
 for(const response of [{seq:18,hash:'abc',content:'wrong'},{seq:17,hash:'def',content:'wrong'},{seq:17,hash:'abc'}]){
  const c=fixture(async()=>response);await assert.rejects(c.readableRecord(record));
 }
 const c=fixture(async()=>({seq:17,hash:'abc',content:{event:'receipt'},conversation:{text:'actual conversation'}}));
 assert.equal(c.readableText(await c.readableRecord(record)),'actual conversation');
});
test('concurrent consumers share one request and failed requests can be retried',async()=>{
 let calls=0;const c=fixture(async()=>{calls++;return {seq:17,hash:'abc',content:'hello'};});
 const [a,b]=await Promise.all([c.readableRecord(record),c.readableRecord(record)]);assert.equal(calls,1);assert.equal(a,b);
 let failures=0;const f=fixture(async()=>{if(!failures++)throw Error('unavailable');return {seq:17,hash:'abc',content:'restored'};});
 await assert.rejects(f.readableRecord(record));assert.equal((await f.readableRecord(record)).content,'restored');
});
test('request queue limits pressure on the existing host to three requests',async()=>{
 let active=0,max=0;const pending=[];const c=fixture(async path=>{active++;max=Math.max(max,active);await new Promise(resolve=>pending.push(resolve));active--;return {seq:Number(path.split('=')[1]),hash:'abc',content:'ok'};});
 const jobs=Array.from({length:9},(_,i)=>c.readableRecord({seq:i+1,hash:'abc'}));
 for(let i=0;i<9;i++){while(!pending.length)await new Promise(r=>setImmediate(r));pending.shift()();await new Promise(r=>setImmediate(r));}
 await Promise.all(jobs);assert.equal(max,3);
});
test('both existing views use the readable renderer and retain signed-source inspection',()=>{
 assert.match(html,/mountReadable\(target,m\.rail\)/);assert.match(html,/mountReadable\(text,record,/);
 assert.match(html,/<summary>Signed record<\/summary>/);assert.match(html,/Inspect source \+ receipt/);
});

test('pending verifier status is refreshed rather than permanently cached',async()=>{
 let calls=0;const c=fixture(async()=>({seq:17,hash:'abc',content:'message',...(++calls===1?{status:'awaiting_verifier'}:{verdict:{outcome:'accepted'}})}));
 assert.equal((await c.readableRecord(record)).status,'awaiting_verifier');
 assert.equal((await c.readableRecord(record)).verdict.outcome,'accepted');assert.equal(calls,2);
});
