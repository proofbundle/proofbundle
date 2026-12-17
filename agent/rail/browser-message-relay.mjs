// Browser-native message-port relay. Credentials remain in the loopback frame.
export function installLocalRelay({env = globalThis, parentOrigin, localOrigin, nonce, token}) {
  function route(raw, origin, streaming) {
    try {
      const u=new URL(raw,origin);
      if(u.origin!==origin||u.hash||u.username||u.password)return null;
      const routes={
        '/api/conversations/transport':[], '/api/conversations/events':[],
        '/api/rail/registry':[], '/api/rail/messages':['after','before','limit'], '/api/rail/events':[], '/api/rail/readable':['seq'],
        '/api/conformance/algorithms':[], '/api/conformance/roundtrips':[],
        '/api/conformance/registry':['mode','source','q','kind','family','status','offset','limit','id'],
        '/api/activity/agents':[], '/api/activity':['agent','after','before','limit'],
        '/api/file-activity/sessions':[], '/api/file-activity':['session','after','before','limit'], '/api/file-activity/event':['id']
      };
      const execution=/^\/api\/conformance\/runs(?:\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/cancel)?)$/.test(u.pathname)||u.pathname==='/api/conformance/runs';
      const keys=execution?[]:routes[u.pathname];if(!keys)return null;
      if(streaming!==['/api/conversations/events','/api/rail/events'].includes(u.pathname))throw Error('Route operation rejected');
      const seen=new Set();for(const [k,v] of u.searchParams){
        if(!keys.includes(k)||seen.has(k))throw Error('Route query rejected');seen.add(k);
        if(['after','before','limit','seq'].includes(k)){
          if(!/^-?\d+$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)<(k==='after'?-1:(k==='limit'||k==='seq')?1:0)||k==='limit'&&Number(v)>1000)throw Error('Route range rejected');
        }else if(!v||v.length>512||/[\x00-\x1f\x7f]/.test(v))throw Error('Route identifier rejected');
      }
      if(u.pathname==='/api/rail/readable'&&!seen.has('seq'))throw Error('Route sequence required');
      if(u.pathname==='/api/file-activity/event'&&!seen.has('id'))throw Error('Event id required');
      return u.pathname+u.search;
    }catch(e){if(e.message?.startsWith('Route')||e.message==='Event id required')throw e;return null;}
  }

  if (env.location.origin !== localOrigin || !/^http:\/\/127\.0\.0\.1:\d+$/.test(localOrigin) ||
      !/^https:\/\//.test(parentOrigin) || !/^[a-f0-9]{64}$/.test(nonce) || !/^[A-Za-z0-9_-]{43,128}$/.test(token)) throw Error('Relay configuration rejected');
  let port, stopped = false;
  const controllers = new Map();
  const state = {connected:false, requests:0, responses:0, streams:0, failures:0};
  const valid = () => !stopped && env.location.origin === localOrigin;
  const send = value => { if (!stopped) port?.postMessage(value); };
  async function bounded(response, limit) {
    const reader=response.body.getReader(), parts=[];let size=0;
    try { for (;;) { const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('Response bound exceeded');parts.push(value); } }
    catch(e){await reader.cancel();throw e;}
    const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}return new TextDecoder().decode(bytes);
  }
  async function handle(message) {
    const m=message.data;
    if(!valid() || !m || !Number.isSafeInteger(m.id) || m.id<1)return;
    if(m.op==='shutdown'){stop();return;}
    if(m.op==='close'){controllers.get(m.id)?.abort();controllers.delete(m.id);return;}
    if(controllers.has(m.id))return;
    const controller=new AbortController();controllers.set(m.id,controller);
    try {
      if(m.op!=='request'&&m.op!=='subscribe')throw Error('Operation rejected');
      if(m.op==='request' && (!['GET','POST'].includes(m.method) ||
          m.method==='POST'&&(typeof m.body!=='string'||new TextEncoder().encode(m.body).length>6*1024*1024)))throw Error('Request rejected');
      const streaming=m.op==='subscribe';
      const path=route(m.path|| (streaming?'/api/conversations/events':'/api/conversations/transport'),localOrigin,streaming);
      if(!path||!streaming&&m.method!=='GET'&&path!=='/api/conversations/transport'&&path!=='/api/conformance/runs'&&path!=='/api/conformance/roundtrips'&&!path.endsWith('/cancel'))throw Error('Route method rejected');
      if(path.startsWith('/api/conformance/runs')){const write=path==='/api/conformance/runs'||path.endsWith('/cancel');if(m.method!==(write?'POST':'GET'))throw Error('Route method rejected');if(write){const body=JSON.parse(m.body);if(!body||Array.isArray(body)||Object.keys(body).length!==(path.endsWith('/cancel')?0:1)||!path.endsWith('/cancel')&&body.suite!=='archive')throw Error('Route body rejected');}}if(path==='/api/conformance/algorithms'&&m.method!=='GET'||path==='/api/conformance/roundtrips'&&m.method!=='POST')throw Error('Route method rejected');if(path==='/api/conformance/roundtrips'){const body=JSON.parse(m.body);if(!body||Array.isArray(body)||Object.keys(body).length!==1||typeof body.algorithm!=='string'||body.algorithm.length>128)throw Error('Route body rejected');}state.requests++;
      const response=await env.fetch(localOrigin+path,{
        method:streaming?'GET':m.method, headers:{Authorization:'Bearer '+token,...(!streaming&&m.method==='POST'?{'Content-Type':'application/json'}:{})},
        body:!streaming&&m.method==='POST'?m.body:undefined,redirect:'error',cache:'no-store',credentials:'omit',signal:controller.signal});
      const type=response.headers.get('content-type')||'';
      if(!streaming){if(!type.startsWith('application/json'))throw Error('Response type rejected');const body=await bounded(response,8*1024*1024);state.responses++;send({id:m.id,op:'response',status:response.status,body});return;}
      if(response.status!==200||!type.startsWith('text/event-stream'))throw Error('Event stream rejected');
      state.streams++;send({id:m.id,op:'open'});
      const reader=response.body.getReader(), decoder=new TextDecoder();let buffer='';
      for(;;){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true}).replace(/\r\n/g,'\n');if(buffer.length>65536)throw Error('Event bound exceeded');let at;
        while((at=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,at);buffer=buffer.slice(at+2);let event='message',data=[];
          for(const line of block.split('\n')){if(line.startsWith('event:'))event=line.slice(6).trim();if(line.startsWith('data:'))data.push(line.slice(5).replace(/^ /,''));}
          if(path==='/api/rail/events'&&!['record-available','activity-available','file-activity-available','ready'].includes(event))continue;
          if(data.length)send({id:m.id,op:'event',event,data:data.join('\n')});
        }
      }
      send({id:m.id,op:'error',error:'Event stream ended'});
    }catch(e){if(!stopped&&!controller.signal.aborted){state.failures++;send({id:m.id,op:'error',error:'Scoped relay request failed'});}}
    finally {controllers.delete(m.id);}
  }
  function handshake(event){
    if(!valid()||port||event.origin!==parentOrigin||event.source!==env.parent||event.data?.kind!=='PB-SCOPED-RELAY-1'||event.data.nonce!==nonce||event.ports?.length!==1)return;
    port=event.ports[0];port.onmessage=handle;port.start();state.connected=true;send({op:'ready'});env.removeEventListener('message',handshake);
  }
  function stop(){if(stopped)return;stopped=true;for(const c of controllers.values())c.abort();controllers.clear();port?.close();token='';env.removeEventListener('message',handshake);env.removeEventListener('pagehide',stop);state.connected=false;}
  env.addEventListener('message',handshake);env.addEventListener('pagehide',stop);
  return {stop,status:()=>({...state,stopped,pending:controllers.size})};
}

export function installParentRelay({env = globalThis, frame, localOrigin, parentOrigin, nonce}) {
  if(env.location.origin!==parentOrigin||!frame?.contentWindow||!/^http:\/\/127\.0\.0\.1:\d+$/.test(localOrigin)||!/^https:\/\//.test(parentOrigin)||!/^[a-f0-9]{64}$/.test(nonce))throw Error('Parent configuration rejected');
  function route(raw, origin, streaming) {
    try {
      const u=new URL(raw,origin);
      if(u.origin!==origin||u.hash||u.username||u.password)return null;
      const routes={
        '/api/conversations/transport':[], '/api/conversations/events':[],
        '/api/rail/registry':[], '/api/rail/messages':['after','before','limit'], '/api/rail/events':[], '/api/rail/readable':['seq'],
        '/api/conformance/algorithms':[], '/api/conformance/roundtrips':[],
        '/api/conformance/registry':['mode','source','q','kind','family','status','offset','limit','id'],
        '/api/activity/agents':[], '/api/activity':['agent','after','before','limit'],
        '/api/file-activity/sessions':[], '/api/file-activity':['session','after','before','limit'], '/api/file-activity/event':['id']
      };
      const execution=/^\/api\/conformance\/runs(?:\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/cancel)?)$/.test(u.pathname)||u.pathname==='/api/conformance/runs';
      const keys=execution?[]:routes[u.pathname];if(!keys)return null;
      if(streaming!==['/api/conversations/events','/api/rail/events'].includes(u.pathname))throw Error('Route operation rejected');
      const seen=new Set();for(const [k,v] of u.searchParams){
        if(!keys.includes(k)||seen.has(k))throw Error('Route query rejected');seen.add(k);
        if(['after','before','limit','seq'].includes(k)){
          if(!/^-?\d+$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)<(k==='after'?-1:(k==='limit'||k==='seq')?1:0)||k==='limit'&&Number(v)>1000)throw Error('Route range rejected');
        }else if(!v||v.length>512||/[\x00-\x1f\x7f]/.test(v))throw Error('Route identifier rejected');
      }
      if(u.pathname==='/api/rail/readable'&&!seen.has('seq'))throw Error('Route sequence required');
      if(u.pathname==='/api/file-activity/event'&&!seen.has('id'))throw Error('Event id required');
      return u.pathname+u.search;
    }catch(e){if(e.message?.startsWith('Route')||e.message==='Event id required')throw e;return null;}
  }
  const originalFetch=env.fetch, OriginalEventSource=env.EventSource, timers=typeof env.setInterval==='function'?env:globalThis;
  const pending=new Map(), streams=new Map(), offered=[];let next=0,stopped=false,ready=false,link=null,retry=null;
  const state={requests:0,responses:0,events:0};
  let resolveReady,readyPromise;const armReady=()=>{readyPromise=new Promise(r=>resolveReady=r);};armReady();
  function active(){if(stopped||env.location.origin!==parentOrigin||!frame.isConnected)throw Error('Relay lifecycle ended');}
  const post=m=>{if(link)link.postMessage(m);};
  function onLink(event){const m=event.data;if(stopped||!m)return;
    const p=pending.get(m.id);if(p&&(m.op==='response'||m.op==='error')){pending.delete(m.id);p.cleanup();if(m.op==='error')p.reject(Error(m.error));else{state.responses++;p.resolve(new Response(m.body,{status:m.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}));}return;}
    const s=streams.get(m.id);if(s){if(m.op==='open'){s.readyState=1;s.retryDelay=500;s.emit('open');}else if(m.op==='event'){state.events++;s.emit(m.event,m.data);}else if(m.op==='error'){s.readyState=0;s.emit('error');s.reconnect();}}
  }
  // Handshake: offer a fresh port on every attempt (a transferred port cannot be sent twice) and adopt the first port the loopback frame answers 'ready' on.
  function adopt(candidate){link=candidate;candidate.onmessage=onLink;for(const o of offered.splice(0))if(o!==candidate)o.close();clearInterval.call(timers,retry);retry=null;ready=true;resolveReady();}
  function offer(){if(stopped||link)return;const c=new env.MessageChannel(),candidate=c.port1;
    candidate.onmessage=event=>{if(!stopped&&!link&&event.data?.op==='ready')adopt(candidate);};candidate.start();offered.push(candidate);while(offered.length>8)offered.shift().close();
    try{frame.contentWindow.postMessage({kind:'PB-SCOPED-RELAY-1',nonce},localOrigin,[c.port2]);}catch{}}
  function handshake(){if(stopped||link)return;offer();if(!retry)retry=setInterval.call(timers,offer,250);}
  // A load of the loopback frame after the link exists means the frame navigated or reloaded and its relay ended: reset and handshake again instead of stopping.
  function onFrameLoad(){if(stopped)return;if(link){link.close();link=null;ready=false;for(const p of pending.values()){p.cleanup();p.reject(Error('Relay restarted'));}pending.clear();armReady();
      for(const s of streams.values()){s.readyState=0;s.emit('error');readyPromise.then(()=>{if(!stopped&&streams.has(s.id))post({id:s.id,op:'subscribe',path:s.path});});}}
    handshake();}
  async function scopedFetch(input,options={}){
    const path=route(typeof input==='string'||input instanceof URL?input:input.url,parentOrigin,false);
    if(!path)return originalFetch.call(env,input,options);
    active();await readyPromise;active();const method=(options.method||input?.method||'GET').toUpperCase();
    if(!['GET','POST'].includes(method)||method!=='GET'&&path!=='/api/conversations/transport'&&path!=='/api/conformance/runs'&&path!=='/api/conformance/roundtrips'&&!path.endsWith('/cancel'))throw Error('Relay method rejected');
    if(path.startsWith('/api/conformance/runs')&&method!==((path==='/api/conformance/runs'||path.endsWith('/cancel'))?'POST':'GET'))throw Error('Relay method rejected');
    const body=method==='POST'?(options.body!==undefined?options.body:await input.clone().text()):undefined;
    if(method==='POST'&&(typeof body!=='string'||new TextEncoder().encode(body).length>6*1024*1024))throw Error('Relay body rejected');
    const id=++next,signal=options.signal||input?.signal;if(signal?.aborted)throw signal.reason||Error('Aborted');if(path==='/api/conformance/algorithms'&&method!=='GET'||path==='/api/conformance/roundtrips'&&method!=='POST')throw Error('Route method rejected');if(path==='/api/conformance/roundtrips'){const value=JSON.parse(body);if(!value||Array.isArray(value)||Object.keys(value).length!==1||typeof value.algorithm!=='string'||value.algorithm.length>128)throw Error('Route body rejected');}state.requests++;
    return new Promise((resolve,reject)=>{const abort=()=>{pending.delete(id);post({id,op:'close'});reject(signal.reason||Error('Aborted'));};
      pending.set(id,{resolve,reject,cleanup:()=>signal?.removeEventListener('abort',abort)});signal?.addEventListener('abort',abort,{once:true});post({id,op:'request',path,method,body});});
  }
  class ScopedEventSource extends EventTarget {
    constructor(url,options){super();const path=route(url,parentOrigin,true);if(!path)return new OriginalEventSource(url,options);active();this.url=new URL(url,parentOrigin).href;this.readyState=0;this.withCredentials=false;this.path=path;this.retryDelay=500;this.retryTimer=null;this.id=++next;streams.set(this.id,this);readyPromise.then(()=>{if(!stopped&&streams.has(this.id))post({id:this.id,op:'subscribe',path});});}
    emit(type,data){const event=data===undefined?new Event(type):new MessageEvent(type,{data,origin:parentOrigin});this.dispatchEvent(event);this['on'+type]?.call(this,event);}
    reconnect(){if(stopped||!streams.has(this.id)||this.retryTimer)return;this.retryTimer=setTimeout(()=>{this.retryTimer=null;if(stopped||!streams.has(this.id))return;try{active();post({id:this.id,op:'subscribe',path:this.path});}catch{this.close();}},this.retryDelay);this.retryDelay=Math.min(this.retryDelay*2,30000);}
    close(){clearTimeout(this.retryTimer);this.retryTimer=null;if(this.readyState!==2)this.readyState=2;streams.delete(this.id);post({id:this.id,op:'close'});}
  }
  Object.assign(ScopedEventSource,{CONNECTING:0,OPEN:1,CLOSED:2});
  function stop(){if(stopped)return;stopped=true;resolveReady();for(const p of pending.values()){p.cleanup();p.reject(Error('Relay lifecycle ended'));}pending.clear();for(const s of streams.values())s.close();post({id:++next,op:'shutdown'});clearInterval.call(timers,retry);retry=null;for(const o of offered.splice(0))o.close();link?.close();link=null;if(env.fetch===scopedFetch)env.fetch=originalFetch;if(env.EventSource===ScopedEventSource)env.EventSource=OriginalEventSource;env.removeEventListener('pagehide',stop);frame.removeEventListener('load',onFrameLoad);}
  env.fetch=scopedFetch;env.EventSource=ScopedEventSource;env.addEventListener('pagehide',stop);frame.addEventListener('load',onFrameLoad);
  handshake();
  return {stop,get ready(){return readyPromise;},status:()=>({...state,ready,stopped,pending:pending.size,streams:streams.size})};
}
