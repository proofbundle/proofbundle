// Existing host integration. The host supplies its existing authenticated identity
// and encrypted rail capabilities. This module never creates or exports keys.
import {createTransportHandler} from '../conversation-transport.mjs';
import {packConversationRecord,unpackConversationRecord} from './conversation-codec.mjs';
import {createConversationRailAdapter} from './conversation-adapter.mjs';
import {verifyVerifier} from '../conversation-wire.mjs';

const endpoint='/api/conversations/transport';
const refuse=(message,status=403)=>{throw Object.assign(Error(message),{status});};
export function createConversationHostIntegration({transport,verifierDocument,verifierPin,origin,
  receiverLane,scopeByLane,authenticate,publishAuthenticated,readAuthenticatedDelivery}){
  verifyVerifier(verifierDocument,verifierPin);
  if(transport?.capability?.verifier_sha256!==verifierPin)throw Error('Transport verifier pin differs');
  const parsedOrigin=new URL(origin);
  if(parsedOrigin.origin!==origin||!['http:','https:'].includes(parsedOrigin.protocol))throw Error('Exact application origin required');
  if(!(scopeByLane instanceof Map)||typeof authenticate!=='function'||typeof publishAuthenticated!=='function'||typeof readAuthenticatedDelivery!=='function')throw Error('Existing authenticated host and rail capabilities required');
  const scopes=new Map([...scopeByLane].map(([lane,s])=>[lane,Object.freeze({actors:Object.freeze([...s.actors]),verifier:s.verifier===true,write_outbox:s.write_outbox===true,anchor_read:s.anchor_read===true,anchor_write:s.anchor_write===true})]));
  async function authorize(req){
    if(req.headers.host!==parsedOrigin.host)refuse('Host rejected');
    if(req.headers.origin!==undefined&&req.headers.origin!==origin)refuse('Origin rejected');
    if(req.headers['sec-fetch-site']==='cross-site')refuse('Cross-site request rejected');
    const lane=await authenticate(req);
    if(typeof lane!=='string'||!scopes.has(lane))refuse('Authenticated lane required');
    return {lane,scope:scopes.get(lane)};
  }
  const readHandler=createTransportHandler({transport:{...transport,append(){refuse('Append requires encrypted rail');}},authorize:async req=>(await authorize(req)).scope});
  return async function handle(req,res){
    const pathname=new URL(req.url,origin).pathname;
    if(pathname!==endpoint||req.method!=='POST')return readHandler(req,res);
    const respond=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
    try{
      const {lane,scope}=await authorize(req);
      if(!String(req.headers['content-type']??'').startsWith('application/json'))refuse('JSON content type required',415);
      const chunks=[];let size=0;
      for await(const c of req){size+=c.length;if(size>6*1024*1024)refuse('Request too large',413);chunks.push(c);}
      const request=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(request.op==='read'){respond(200,{bytes_b64u:transport.read(request.key,scope).toString('base64url')});return true;}
      if(request.op==='list'){respond(200,transport.list(request,scope));return true;}
      if(request.op!=='append'||Object.keys(request).sort().join(',')!=='bytes_b64u,key,op'||typeof request.bytes_b64u!=='string')refuse('Invalid append request',400);
      const bytes=Buffer.from(request.bytes_b64u,'base64url');
      if(bytes.toString('base64url')!==request.bytes_b64u)refuse('Noncanonical bytes',400);
      if(!scope.verifier&&(request.key?.kind!=='outbox'||!scope.write_outbox))refuse('Sender cannot publish this record');
      const payload=packConversationRecord(request.key,bytes);
      // Identity is obtained from host authentication, never request JSON.
      const receipt=await publishAuthenticated({sender:lane,recipient:receiverLane,payload});
      const adapter=createConversationRailAdapter({receiverLane,scopeByLane:scopes,transport,
        readAuthenticatedDelivery:async sequence=>{
          const delivery=await readAuthenticatedDelivery(sequence);
          if(delivery?.record?.src!==lane)refuse('Published sender differs');
          const opened=unpackConversationRecord(delivery.payload);
          if(JSON.stringify(opened.key)!==JSON.stringify(request.key)||!opened.bytes.equals(bytes))refuse('Published record differs');
          return delivery;
        }});
      const accepted=await adapter.accept(receipt.seq);
      respond(accepted.status,{...accepted,existing:accepted.existing});
    }catch(error){respond(error.code==='ENOENT'?404:(error.status??400),{error:error.code==='ENOENT'?'Record not found':error.message});}
    return true;
  };
}
