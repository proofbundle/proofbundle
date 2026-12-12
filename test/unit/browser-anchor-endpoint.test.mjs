// Execute the actual HTML endpoint function against the real local store.
// Identity boot and HTTP are fixture boundaries; no live website claim here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {createRecordTransport} from '../../agent/conversation-transport.mjs';

for(const entry of ['index.html','proofbundle.html'])test(entry+' returns ordinary, upgraded and paginated proof bytes',async()=>{
 const html=fs.readFileSync(new URL('../../'+entry,import.meta.url),'utf8');
 const start=html.indexOf(' async function open_conversation_endpoint(){');
 const end=html.indexOf(' async function prepare_conversation_actor(',start);
 assert.ok(start>0&&end>start);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pb-browser-anchor-'));
 const folder=path.join(root,'anchors/proofs');fs.mkdirSync(folder,{recursive:true});
 const d=n=>n.toString(16).padStart(64,'0');
 for(let n=1;n<=129;n++)fs.writeFileSync(path.join(folder,d(n)+'.ots'),String(n));
 const upgraded=d(1)+'.upgraded-20261212000000.ots';fs.writeFileSync(path.join(folder,upgraded),'upgraded');
 const scope={actors:['fixture'],verifier:true,anchor_read:true,anchor_write:true};
 const transport=createRecordTransport({root,verifierSha256:'f'.repeat(64)});
 const calls=[];
 const context=vm.createContext({
  isSecureContext:true,location:{protocol:'https:'},KEY_ID:'fixture',
  identity_record:async()=>({public:{}}),chash:()=> 'f'.repeat(64),
  parse_native_json:JSON.parse,pq_file:'verifier-transport-v2.json',pq_registry:'dialogue-registry-v2',
  SAFE_ID:/^[A-Za-z0-9._-]+$/,DOMException,File,
  utf8:s=>Buffer.from(s),b64u_decode:s=>Buffer.from(s,'base64url'),b64u_encode:b=>Buffer.from(b).toString('base64url'),
  conversation_bus:async()=>{},check_endpoint_tip:async()=>{},
  fetch:async(_url,options)=>{
   const body=options.body?JSON.parse(options.body):null;calls.push(body);
   try{
    let value,status=200;
    if(!body)value=transport.capability;
    else if(body.op==='list')value=transport.list(body,scope);
    else if(body.op==='read')value={bytes_b64u:transport.read(body.key,scope).toString('base64url')};
    else{value=transport.append(body.key,Buffer.from(body.bytes_b64u,'base64url'),scope);status=value.status;}
    return {ok:true,status,text:async()=>JSON.stringify(value)};
   }catch(error){return {ok:false,status:error.code==='ENOENT'?404:error.status||400,text:async()=>JSON.stringify({error:error.message})};}
  },
 });
 const endpoint=await vm.runInContext(html.slice(start,end)+'\nopen_conversation_endpoint()',context);
 const anchors=await endpoint.dir.getDirectoryHandle('anchors');
 const proofs=await anchors.getDirectoryHandle('proofs');
 const found=[];for await(const [name,handle] of proofs.entries())found.push([name,await(await handle.getFile()).text()]);
 assert.equal(found.length,130);assert.equal(new Set(found.map(x=>x[0])).size,130);
 assert.equal(found.find(x=>x[0]===upgraded)[1],'upgraded');
 assert.equal(await(await(await proofs.getFileHandle(upgraded)).getFile()).text(),'upgraded');
 assert.equal(await(await(await proofs.getFileHandle(d(1)+'.ots')).getFile()).text(),'1');
 assert.ok(calls.filter(x=>x?.op==='list').length>=2);
 const requests=await anchors.getDirectoryHandle('requests');
 const file=await requests.getFileHandle(d(999)+'.json',{create:true}),writer=await file.createWritable();
 await writer.write('{"fixture":"exact bytes"}');await writer.close();
 assert.equal(fs.readFileSync(path.join(root,'anchors/requests',d(999)+'.json'),'utf8'),'{"fixture":"exact bytes"}');
});
