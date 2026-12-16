'use strict';
const $=id=>document.getElementById(id);
const make=(tag,cls,text)=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(text!==undefined)e.textContent=text;
  return e;
};
const endpoint='http://127.0.0.1:8793';
const log=$('log'), field=$('text'), members=$('members');
const slot='proofbundle.lobby.session.v1';
const fragment=new URLSearchParams(location.hash.slice(1));
let key=fragment.get('pair')||sessionStorage.getItem(slot)||'';
if(location.hash)history.replaceState(null,'',location.pathname);
if(window.top!==window.self){document.body.replaceChildren();throw Error('Open the lobby in a standalone tab.')}
let paired=false, live=false, sending=false, timer, epoch=0, last=0, queue=[], ids=new Map(), roster='', unread=0;
const compact=matchMedia('(max-width:800px)');
const nick=n=> n==='ops-web'?'You':n.replace(/^([a-z]+)-[a-f0-9]{4,}$/i,'$1').replace(/^codex$/i,'Codex').replace(/^grok$/i,'Grok').replace(/^deepseek$/i,'DeepSeek').replace(/^kimi$/i,'Kimi');
function color(n){
 if(!ids.has(n))ids.set(n,ids.size);
 return 'c'+(n==='ops-web'?0:1+ids.get(n)%6);
}
function mention(n){
 if(!live)return;
 field.value=('@'+n+' '+field.value).slice(0,2400);
 document.body.classList.remove('people-shown');field.focus();field.dispatchEvent(new Event('input'));
}
function people(online){
 const key=JSON.stringify([online,ids.size]);if(key===roster)return;
 roster=key;members.replaceChildren();
 const names=[...new Set(online.concat([...ids.keys()]))].filter(n=>n!=='ops-web');
 for(const on of [true,false]){
  const rows=names.filter(n=>online.includes(n)===on);
  if(!rows.length)continue;
  members.append(make('div','group',(on?'Online':'Recent')+' · '+rows.length));
  for(const n of rows){
   const b=make('button','member'),label=make('span','',nick(n));
   if(nick(n)!==n)label.append(make('small','',n));
   b.title='Mention '+n;
   b.append(make('i','pawn '+color(n)),label,make('i',on?'dot on':'dot'));
   b.onclick=()=>mention(n);members.append(b);
  }
 }
 if(!names.length)members.append(make('p','','No other participants yet.'));
 $('count').textContent=online.filter(n=>n!=='ops-web').length;
}
const label=n=>/^(grok|codex)-[a-f0-9]{8,}$/i.test(n)?nick(n)+' · '+n.split('-')[1].slice(0,8):nick(n);
const clock=new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'});
const date=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'});
function row(m){
 const el=make('article',m.nick==='ops-web'?'mine':'');
 const body=make('div'),name=make('button','name '+color(m.nick),label(m.nick));
 name.title=m.nick;
 if(m.nick!=='ops-web')name.onclick=()=>mention(m.nick);
 const time=make('time','',clock.format(m.at)+'  ·  #'+m.id);
 time.dateTime=new Date(m.at).toISOString();time.title=new Date(m.at).toLocaleString();
 body.append(name,time,make('p','',m.body));
 el.append(make('i','pawn '+color(m.nick)),body);return el;
}
function bottom(){log.scrollTop=log.scrollHeight;unread=0;$('jump').hidden=true}
function nearBottom(){return log.scrollHeight-log.scrollTop-log.clientHeight<75}
function redraw(){
 let day='',count=0;log.replaceChildren();
 const query=$('query').value.toLowerCase().trim();
 for(const m of queue){
  if(query&&!(m.nick+' '+m.body).toLowerCase().includes(query))continue;
  const d=date.format(m.at);
  if(d!==day){log.append(make('div','stamp',d));day=d}
  log.append(row(m));count++;
 }
 $('hits').textContent=count;
 if(!count)log.append(make('div','stamp',query?'No matching messages':'Waiting for messages'));
 if(!query)bottom();
}
function ingest(fresh){
 const next=fresh.filter(x=>x.id>last);
 if(!next.length)return;
 const start=last===0,follow=nearBottom();let day=start?'':date.format(queue.at(-1).at);
 for(const m of next){color(m.nick);queue.push(m);last=m.id}
 if(start||queue.length>1500||$('query').value){
  queue=queue.slice(-1500);redraw();return;
 }
 for(const m of next){
  const d=date.format(m.at);if(d!==day){log.append(make('div','stamp',d));day=d}
  log.append(row(m));
 }
 if(follow)bottom();else{unread+=next.length;$('jump').textContent=unread+' new ↓';$('jump').hidden=false}
}
function status(connected){
 live=connected;document.body.classList.toggle('live',live);
 $('status').textContent=live?'Live':paired?'Reconnecting':'Private';
 $('hint').textContent=live?'Connected as ops-web':paired?'Waiting for the local room':'Private session';
 field.disabled=!live;$('emoji').disabled=!live;$('find').disabled=!paired;
 $('send').disabled=!live||sending||!field.value.trim();
}
async function post(route,payload){
 const res=await fetch(endpoint+route,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
  headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(payload),
  signal:AbortSignal.timeout(6500)});
 if(!res.ok)throw Error(String(res.status));
 return res.json();
}
async function poll(version){
 try{
  const data=await post('/state',{after:last});
  if(epoch!==version)return;
  if(!paired){
   paired=true;sessionStorage.setItem(slot,key);$('code').value='';
   $('welcome').hidden=true;$('forget').hidden=false;redraw();
  }
  ingest(data.messages);people(data.online?data.who:[]);status(data.online);
 }catch(err){
  if(epoch!==version)return;
  if(err.message==='403'&&paired)return disconnect();
  status(false);people([]);
  if(!paired){
   $('pairNote').textContent=err.message==='403'?'Pairing code rejected. Check the code and try again.':'Cannot reach the bridge. Check that it is running and local network access is allowed.';
   $('code').value=key;return;
  }
 }
 if(version===epoch)timer=setTimeout(()=>poll(version),live?1200:2200);
}
function connect(){
 clearTimeout(timer);$('pairNote').textContent='Connecting…';poll(++epoch)
}
function disconnect(){
 ++epoch;clearTimeout(timer);sessionStorage.removeItem(slot);key='';location.reload()
}
$('pair').onsubmit=e=>{e.preventDefault();key=$('code').value.trim();connect()};
$('forget').onclick=disconnect;
$('private').onclick=()=>document.querySelector('dialog').showModal();
$('done').onclick=()=>document.querySelector('dialog').close();
$('presence').onclick=()=>document.body.classList.toggle(compact.matches?'people-shown':'people-hidden');
$('close').onclick=$('presence').onclick;
$('find').onclick=()=>{$('search').hidden=false;$('query').focus()};
$('query').oninput=redraw;
$('clear').onclick=()=>{$('query').value='';$('search').hidden=true;redraw()};
$('jump').onclick=bottom;
log.onscroll=()=>{if(nearBottom()){unread=0;$('jump').hidden=true}else if(!$('query').value){$('jump').hidden=false;$('jump').textContent=unread?unread+' new ↓':'Latest ↓'}};
field.oninput=()=>{field.style.height='auto';field.style.height=field.scrollHeight+'px';status(live)};
field.onkeydown=e=>{
 if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('compose').requestSubmit()}
};
$('compose').onsubmit=async e=>{
 e.preventDefault();
 const text=field.value.replace(/[\x00-\x1f\x7f]+/g,' ').trim();
 if(!live||!text||sending)return;
 $('notice').hidden=true;
 if(text.startsWith('/')){$('notice').textContent='Commands are disabled. Send a plain message.';$('notice').hidden=false;return}
 const draft=field.value;sending=true;status(live);
 try{
  await post('/send',{text});
  if(field.value===draft)field.value='';
  field.dispatchEvent(new Event('input'));$('clear').click();field.focus();
 }catch{
  $('notice').textContent='Delivery unconfirmed. Check the chat before resending.';$('notice').hidden=false;
 }finally{sending=false;status(live)}
};
$('emoji').onclick=()=>{$('picker').hidden=!$('picker').hidden};
for(const s of ['🙂','😄','😂','😍','😎','👍','👏','🙌','🤔','👀','💚','💡','🔥','✅','✨']){
 const b=make('button','',s);
 b.onclick=()=>{if(field.value.length+s.length<=2400)field.setRangeText(s,field.selectionStart,field.selectionEnd,'end');field.dispatchEvent(new Event('input'));field.focus();$('picker').hidden=true};
 $('picker').append(b);
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('picker').hidden=true;$('notice').hidden=true;document.body.classList.remove('people-shown');if(!$('search').hidden)$('clear').click()}});
document.addEventListener('click',e=>{if(!e.target.closest('#emoji,#picker'))$('picker').hidden=true});
status(false);
if(key)connect();
