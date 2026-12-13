import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadableRecordReader, readableRequestAllowed} from '../../agent/rail/readable-records.mjs';
import {createAsyncReadableReader, readAdmittedRailMessage} from '../../agent/rail/readable-runtime.mjs';
import {packConversationRecord} from '../../agent/rail/conversation-codec.mjs';

const source = {seq: 3, hash: 'a'.repeat(64), src: 'sender', to: ['receiver'], kind: 'receipt', body: '{"text":"existing record"}'};
const headers = {host: '127.0.0.1:40257'};
test('local readable boundary refuses cross-site and foreign origins', () => {
  assert.equal(readableRequestAllowed({headers},40257),true);
  assert.equal(readableRequestAllowed({headers:{...headers,origin:'http://127.0.0.1:40257'}},40257),true);
  for (const extra of [{origin:'https://unrelated.example'}, {origin:'null'}, {'sec-fetch-site':'cross-site'}, {origin:'http://127.0.0.1:40258'}])
    assert.equal(readableRequestAllowed({headers:{...headers,...extra}},40257),false);
});
test('readable route admits an exact signed sequence before opening it', async () => {
  let reads = 0;
  const index = {list(bounds) {assert.deepEqual(bounds,{after:2,before:4,limit:1});return {records:[source]};}};
  const reader = {read(record) {reads++;assert.equal(record,source);return {...record,content:JSON.parse(record.body)};}};
  const options = {request:{headers},port:40257,sequence:'3',index,reader,authenticate:()=> 'operator',operatorLanes:['operator']};
  assert.equal((await readAdmittedRailMessage(options)).content.text,'existing record');
  for (const sequence of ['0','-1','3.0','03','3x','9007199254740992',null])
    await assert.rejects(readAdmittedRailMessage({...options,sequence}),{status:400});
  await assert.rejects(readAdmittedRailMessage({...options,index:{list:()=>({records:[]})}}),{status:404});
  await assert.rejects(readAdmittedRailMessage({...options,request:{headers:{origin:'https://unrelated.example'}}}),{status:403});
  await assert.rejects(readAdmittedRailMessage({...options,authenticate:()=>null}),{status:401});
  await assert.rejects(readAdmittedRailMessage({...options,authenticate:()=> 'unrelated'}),{status:403});
  assert.equal(reads,1);
  await assert.rejects(readAdmittedRailMessage({...options,authenticate:()=> 'receiver'}),{status:403});
  await assert.rejects(readAdmittedRailMessage({...options,reader:{read:()=>({...source,hash:'b'.repeat(64)})}}),/differs/);
});
test('plaintext and opened transport retain original rail provenance without mutation', () => {
  const original = JSON.stringify(source);
  const reader = createReadableRecordReader({canonicalConfigurations:[]});
  assert.deepEqual(reader.read(source).content,{text:'existing record'});
  assert.equal(JSON.stringify(source),original);
  const payload = packConversationRecord({kind:'verdict',seq:4},Buffer.from('{"outcome":"VERIFIED"}'));
  const opened = createReadableRecordReader({canonicalConfigurations:[],openRecord:()=>({payload:Buffer.from(JSON.stringify(payload))})});
  const value=opened.read({...source,kind:'sealed-envelope'});
  assert.equal(value.seq,source.seq);assert.equal(value.hash,source.hash);
  assert.deepEqual(value.content,{outcome:'VERIFIED'});
  assert.deepEqual(value.transport_key,{kind:'verdict',seq:4});
  assert.throws(()=>reader.read({...source,kind:'sealed-envelope'}),/custody/);
});
test('worker keeps readable requests bounded and can close cleanly', async () => {
  const reader=createAsyncReadableReader({canonicalConfigurations:[],conversationConfigs:[]});
  try {
    const results=await Promise.all([reader.read(source),reader.read({...source,seq:4})]);
    assert.deepEqual(results.map(x=>x.seq),[3,4]);
    assert.equal(results[0].content.text,'existing record');
  } finally {reader.close();}
  await assert.rejects(reader.read(source),/closed/);
});

test('cancelling a queued request preserves neighbouring work', async () => {
  const reader=createAsyncReadableReader({canonicalConfigurations:[],conversationConfigs:[]});
  const controller=new AbortController();
  try {
    const first=reader.read(source);
    const cancelled=reader.read({...source,seq:4},{signal:controller.signal});
    const rejection=assert.rejects(cancelled,{name:'AbortError'});
    const last=reader.read({...source,seq:5});
    controller.abort();
    await rejection;
    assert.deepEqual((await Promise.all([first,last])).map(x=>x.seq),[3,5]);
  } finally {reader.close();}
});
