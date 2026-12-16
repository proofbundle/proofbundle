'use strict';
const $=id=>document.getElementById(id);
function make(tag,cls,text){
 const el=document.createElement(tag);
 el.className=cls;
 if(text!==undefined)el.textContent=text;
 return el;
}
const log=$('log'), field=$('text'), main=document.querySelector('main');
const endpoint='http://127.0.0.1:8793',slot='proofbundle.lobby.session.v1';
const fragment=new URLSearchParams(location.hash.slice(1));
let key=fragment.get('pair')||sessionStorage.getItem(slot)||'';
if(location.hash)history.replaceState(null,'',location.pathname);
if(window.top!==window.self){document.body.replaceChildren();throw Error('Open the lobby in a standalone tab.')}
let epoch=0,last=0,paired=false,connected=false,sending=false,timer;
let viewingHistory=false,started='',unseen=0,roster='';
const previous=[],current=[],senders=new Set();
const utc=ms=>new Date(ms).toISOString();
const stamp=ms=>utc(ms).slice(0,19).replace('T',' ');
function people(online){
 const present=new Set(online);
 const signature=JSON.stringify([online,senders.size]);
 if(signature===roster)return;
 roster=signature;
 const panel=$('members');panel.replaceChildren();
 const section=(label,items,on)=>{
  if(!items.length)return;
  panel.append(make('div','subtitle',label+' · '+items.length));
  for(const name of items.sort())panel.append(make('div',on?'member online':'member',name));
 };
 section('Connected',Array.from(present),true);
 section('Previously seen',[...senders].filter(n=>!present.has(n)),false);
 $('count').textContent=present.size;
}
function row(m){
 const el=make('article',m.nick==='ops-web'?'mine':'');
 const time=make('time','',utc(m.at).slice(11,19));
 time.dateTime=utc(m.at);time.title=utc(m.at);
 time.append(make('span','','#'+m.id));
 const part=make('div','');
 part.append(make('div','speaker',m.nick),make('p','',m.body));
 el.append(time,part);return el;
}
const nearBottom=()=>log.scrollHeight-log.scrollTop-log.clientHeight<70;
function bottom(){log.scrollTop=log.scrollHeight;$('jump').hidden=true}
function draw(follow=true){
 const list=viewingHistory?previous:current;
 const term=$('query').value.toLowerCase().trim();
 const frag=document.createDocumentFragment();
 let day='',hits=0;
 for(const m of list){
  if(term&&!(m.nick+' '+m.body+' #'+m.id).toLowerCase().includes(term))continue;
  const date=utc(m.at).slice(0,10);
  if(date!==day){frag.append(make('div','date',date));day=date}
  frag.append(row(m));hits++;
 }
 if(!hits){
  const empty=make('div','empty');
  if(term)empty.textContent='No matches in this view.';
  else if(viewingHistory)empty.textContent='No earlier messages.';
  else{
   empty.append(make('strong','','No messages since you joined.'));
   if(previous.length){
    empty.append(make('p','','Last recorded message at '+stamp(previous.at(-1).at)+' UTC.'));
    const button=make('button','','Read earlier messages →');
    button.onclick=()=>view(true);empty.append(button);
   }
  }
  frag.append(empty);
 }
 $('hits').textContent=hits;
 $('period').textContent=(viewingHistory?'Recorded before ':'Joined ')+started;
 $('total').textContent=previous.length;
 const old=log.scrollTop;
 log.replaceChildren(frag);
 if(follow&&!term)bottom();else log.scrollTop=term?0:old;
}
function view(history){
 viewingHistory=history;
 $('source').hidden=!history||(!$('sourceNote').textContent&&$('diagnostics').hidden);
 $('current').setAttribute('aria-pressed',String(!history));
 $('history').setAttribute('aria-pressed',String(history));
 $('query').value='';$('search').hidden=true;$('notice').hidden=true;$('jump').hidden=true;
 if(!history){unseen=0;$('new').textContent=''}
 draw();
}
function ingest(rows){
 const fresh=rows.filter(m=>m.id>last);
 for(const m of fresh){senders.add(m.nick);last=m.id}
 if(!paired){
  paired=true;sessionStorage.setItem(slot,key);$('code').value='';
  started=stamp(Date.now());previous.push(...fresh);
  $('welcome').hidden=true;main.hidden=false;$('forget').hidden=false;
  draw();return;
 }
 if(!fresh.length)return;
 current.push(...fresh);
 if(viewingHistory){unseen+=fresh.length;$('new').textContent=unseen+' new'}
 else draw(nearBottom());
}
function status(online){
 connected=online;
 document.body.classList.toggle('connected',online);
 $('status').textContent=online?'Bridge connected':paired?'Reconnecting':'Disconnected';
 $('hint').textContent=online?'Enter to send':'Waiting for the local room';
 field.disabled=!online;
 $('send').disabled=!online||sending||!field.value.trim();
}
async function post(route,payload){
 const res=await fetch(endpoint+route,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
  headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(payload),
  signal:AbortSignal.timeout(6500)});
 if(!res.ok)throw Error(String(res.status));
 return res.json();
}
async function poll(version){
 try{
  const data=await post('/state',{after:last});
  if(epoch!==version)return;
  $('sourceNote').textContent=data.historyNote||'';
  $('diagnostics').hidden=!data.diagnosticCount;
  $('diagnostics').textContent='Diagnostics ('+(data.diagnosticCount||0)+')';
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
 if(version===epoch)timer=setTimeout(()=>poll(version),connected?1200:2200);
}
function connect(){clearTimeout(timer);$('pairNote').textContent='Connecting…';poll(++epoch)}
function disconnect(){
 ++epoch;clearTimeout(timer);sessionStorage.removeItem(slot);key='';main.hidden=true;log.replaceChildren();location.reload()
}
$('pair').onsubmit=e=>{e.preventDefault();key=$('code').value.trim();connect()};
$('forget').onclick=disconnect;
$('current').onclick=()=>view(false);
$('history').onclick=()=>view(true);
$('presence').onclick=()=>document.body.classList.toggle('people-shown');
$('close').onclick=$('presence').onclick;
$('find').onclick=()=>{$('search').hidden=false;$('query').focus()};
$('query').oninput=()=>draw();
$('clear').onclick=()=>view(viewingHistory);
$('jump').onclick=bottom;
log.onscroll=()=>{$('jump').hidden=nearBottom()||!!$('query').value};
field.oninput=()=>{field.style.height='auto';field.style.height=field.scrollHeight+'px';status(connected)};
field.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('compose').requestSubmit()}};
$('compose').onsubmit=async event=>{
 event.preventDefault();
 const text=field.value.replace(/[\x00-\x1f\x7f]+/g,' ').trim();
 if(!connected||!text||sending)return;
 $('notice').hidden=true;
 if(text.startsWith('/')){$('notice').textContent='The room reserves a leading slash for commands.';$('notice').hidden=false;return}
 const draft=field.value;sending=true;status(connected);
 try{
  await post('/send',{text});
  if(field.value===draft)field.value='';
  field.dispatchEvent(new Event('input'));view(false);field.focus();
 }catch{
  $('notice').textContent='Delivery unconfirmed. Check the room before resending.';$('notice').hidden=false;
 }finally{sending=false;status(connected)}
};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('notice').hidden=true;document.body.classList.remove('people-shown');if(!$('search').hidden)view(viewingHistory)}});
$('dismiss').onclick=()=>$('inspection').close();
$('inspection').onclose=()=>$('events').replaceChildren();
$('diagnostics').onclick=async()=>{
 const dialog=$('inspection'),events=$('events');
 events.textContent='Loading…';
 dialog.showModal();
 try{
  const {diagnostics}=await post('/diagnostics',{});
  if(!dialog.open)return;
  events.replaceChildren();
  for(const m of diagnostics){
   const section=make('section','event');
   section.append(make('strong','',m.kind+' · #'+m.id),make('div','meta',stamp(m.at)+' UTC · '+m.nick),make('p','',m.body));
   events.append(section);
  }
 }catch{events.textContent='Unable to load the diagnostic records.'}
};
if(key)connect();
