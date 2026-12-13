import fs from 'node:fs';
import {EventEmitter} from 'node:events';
import {inspectRegisteredRecord} from './record-verifier.mjs';
import {busCanonical} from './crypto.mjs';
import {sha256hex} from '../../crypto/sha256.mjs';
const digest=b=>sha256hex(b);
export function createRailIndex({ledger,offset,firstSequence,previousHash,registry}){
 let source=Buffer.alloc(0),records=[],issues=[],tip=firstSequence-1,previous=previousHash;
 const admittedBySequence=new Map();
 let sourceError=null;
 const events=new EventEmitter();
 function refreshSource(){
  const fd=fs.openSync(ledger,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);let bytes;
  try{const st=fs.fstatSync(fd);if(!st.isFile()||st.size<offset||st.size-offset>64*1024*1024)throw Error('Rail source bounds changed');bytes=Buffer.alloc(st.size-offset);let n=0;while(n<bytes.length){const used=fs.readSync(fd,bytes,n,bytes.length-n,offset+n);if(!used)throw Error('Rail read incomplete');n+=used;}}finally{fs.closeSync(fd);}
  const end=bytes.lastIndexOf(10)+1;bytes=bytes.subarray(0,end);
  if(bytes.length<source.length||!bytes.subarray(0,source.length).equals(source))throw Error('Previously read rail bytes changed');
  if(bytes.length===source.length)return;
  const added=[],newIssues=[];let next=tip,prev=previous;
  for(const line of bytes.subarray(source.length).toString('utf8').trimEnd().split('\n')){
   const r=JSON.parse(line);
   if(r.seq!==next+1||r.prev_hash!==prev||digest(Buffer.from(r.body??''))!==r.body_sha256||digest(Buffer.from(busCanonical(Object.fromEntries(Object.entries(r).filter(([k])=>k!=='hash')))))!==r.hash)throw Error('Rail chain or digest rejected at '+r.seq);
   const admission=inspectRegisteredRecord(r,registry);
   if(admission.ok)added.push(r);
   else newIssues.push({seq:r.seq,hash:r.hash,code:admission.code,reason:admission.reason});
   next=r.seq;prev=r.hash;
  }
  source=bytes;records.push(...added);for(const record of added)admittedBySequence.set(record.seq,record);issues.push(...newIssues);tip=next;previous=prev;events.emit('available');
 }
 function refresh(){try{refreshSource();sourceError=null;}catch(error){sourceError=error;throw error;}}
 function list({after=-1,before=null,limit=100}={}){
  if(!Number.isSafeInteger(after)||after< -1||!Number.isSafeInteger(limit)||limit<1||limit>200||before!==null&&(!Number.isSafeInteger(before)||before<1))throw Error('Invalid rail listing bounds');
  refresh();let selected=records.filter(r=>r.seq>after&&(before===null||r.seq<before));
  selected=after<0?selected.slice(-limit):selected.slice(0,limit);
  const cursor=selected.at(-1)?.seq??after;
  return {records:selected,cursor,tip,first_sequence:firstSequence,has_more:records.some(r=>r.seq>cursor),issues};
 }
 refresh();
 return {events,refresh,list,registry,getAdmitted:seq=>{if(sourceError)throw Error('Rail source refresh failed: '+sourceError.message);return admittedBySequence.get(seq);},get tip(){return tip;}};
}
