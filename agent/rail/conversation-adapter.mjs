// Join the existing authenticated rail receiver to the existing browser store.
// readAuthenticatedDelivery is the local receiver's crypto/ledger boundary;
// it must authenticate and decrypt the selected record before returning it.
import {unpackConversationRecord} from './conversation-codec.mjs';
export function createConversationRailAdapter({receiverLane,readAuthenticatedDelivery,scopeByLane,transport}){
 if(typeof receiverLane!=='string'||typeof readAuthenticatedDelivery!=='function'||!(scopeByLane instanceof Map)||typeof transport?.append!=='function')throw Error('Explicit rail receiver, sender scopes and conversation store required');
 const scopes=new Map();
 for(const [lane,scope] of scopeByLane){
  if(typeof lane!=='string'||!Array.isArray(scope?.actors)||scope.actors.some(a=>typeof a!=='string'))throw Error('Invalid sender scope');
  scopes.set(lane,Object.freeze({actors:Object.freeze([...scope.actors]),verifier:scope.verifier===true,write_outbox:scope.write_outbox===true,anchor_read:scope.anchor_read===true,anchor_write:scope.anchor_write===true}));
 }
 return Object.freeze({async accept(sequence){
  if(!Number.isSafeInteger(sequence)||sequence<1)throw Error('Invalid rail sequence');
  const delivery=await readAuthenticatedDelivery(sequence),record=delivery?.record;
  if(record?.seq!==sequence||record.kind!=='sealed-envelope'||typeof record.hash!=='string'||!(/^[a-f0-9]{64}$/).test(record.hash)||!Array.isArray(record.to)||record.to.length!==1||record.to[0]!==receiverLane)throw Error('Authenticated delivery does not match local recipient');
  const scope=scopes.get(record.src);if(!scope)throw Error('Sending lane has no conversation permission');
  const {key,bytes}=unpackConversationRecord(delivery.payload);
  // Never substitute the receiver's/verifier's privileges for the sender's.
  const result=transport.append(key,bytes,scope);
  return {rail:{seq:record.seq,hash:record.hash,sender:record.src,recipient:receiverLane},key,...result};
 }});
}
