import fs from 'node:fs/promises';
import http from 'node:http';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
assert(process.env.PB_QA_ROOT, 'Set PB_QA_ROOT to a retained scratch directory');
const root=process.env.PB_QA_ROOT+'/verifier-auto-'+Date.now();
const scratch=root+'/tmp';
await fs.mkdir(root+'/profile',{recursive:true});await fs.mkdir(scratch,{recursive:true});
const html=await fs.readFile(new URL('../../proofbundle.html',import.meta.url),'utf8');
const script=html.match(/<script[^>]*id="pb-verifier-relay"[^>]*>([\s\S]*?)<\/script>/)[1];
const fixture='<!doctype html><title>Verifier settings test</title><input id="pb-verifier-auto-on" type="checkbox"><input id="pb-verifier-interval-on" type="checkbox"><input id="pb-verifier-interval-s"><div id="pb-verifier-auto-status"></div><script>window.pb_core={};window.pb_dialogue_pq={};Object.defineProperty(window,"FileSystemObserver",{value:undefined});</script><script>'+script.replaceAll('</script','<\\/script')+'</script>';
const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fixture);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
let child,ws,serial=0,pending=new Map();
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function start(){
 await fs.rm(root+'/profile/DevToolsActivePort',{force:true});
 child=spawn(process.env.PB_CHROME||'/usr/bin/google-chrome',['--headless=new','--remote-debugging-port=0','--user-data-dir='+root+'/profile','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','about:blank'],{env:{...process.env,TMPDIR:scratch},stdio:['ignore','ignore','pipe']});
 child.stderr.on('data',chunk=>fs.appendFile(root+'/chrome.log',chunk));
 let port;
 for(let i=0;i<100;i++){try{port=(await fs.readFile(root+'/profile/DevToolsActivePort','utf8')).split('\n')[0];break;}catch{}if(child.exitCode!==null||child.signalCode!==null)throw Error('Chrome exited before startup; see '+root+'/chrome.log');await delay(100);}
 assert(port,'Chrome remote debugging started');
 const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(pending.has(m.id)){const {resolve,reject,timer}=pending.get(m.id);clearTimeout(timer);pending.delete(m.id);m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result);}};
 await call('Page.enable');await call('Runtime.enable');await call('Page.navigate',{url});
 for(let i=0;i<100;i++){if(await evaluate('!!window.pb_verifier'))return;await delay(100);}
 throw Error('Verifier component did not initialize');
}
function call(method,params={}){const id=++serial;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},10000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
async function stop(){if(ws)ws.close();if(child&&child.exitCode===null&&child.signalCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await exited;}child=null;}
const checks=[];
try{
 await start();assert.equal((await evaluate('pb_verifier.auto_state()')).interval_on,false);checks.push('new Chrome profile starts with interval disabled');
 await evaluate('pb_verifier.set_interval(true,17)');assert.equal((await evaluate('pb_verifier.auto_state()')).interval_s,17);
 await stop();await start();
 const restored=await evaluate('pb_verifier.auto_state()');assert.equal(restored.interval_on,true);assert.equal(restored.interval_s,17);assert.equal(restored.timer_running,false);checks.push('choice and interval survive complete Chrome shutdown and restart');
 await evaluate('pb_verifier.attach_folder({kind:"directory",name:"synthetic-bus",async getDirectoryHandle(){return this},async *entries(){},async queryPermission(){return "granted"}})');
 assert.equal((await evaluate('pb_verifier.auto_state()')).timer_running,true);checks.push('timer resumes when the test folder is attached');
 await evaluate('pb_verifier.set_interval(false,17)');assert.equal((await evaluate('pb_verifier.auto_state()')).timer_running,false);
 await stop();await start();assert.equal((await evaluate('pb_verifier.auto_state()')).interval_on,false);checks.push('disabled choice survives a second full restart');
 const receipt={at:new Date().toISOString(),scope:'Existing verifier component in isolated Chrome; synthetic folder handle and FileSystemObserver disabled to exercise interval fallback; no agent keys or production bus accessed',browser:await call('Browser.getVersion'),checks,root};
 await fs.writeFile(root+'/result.json',JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt,null,2));
}finally{await stop();await new Promise(r=>server.close(r));}
