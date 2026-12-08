/* ---------- Phase 5: live Spaces, voice and video, call invites ----------
   Every Space has a live room. In any room people can join voice (and turn on a camera).
   Audio and video go straight between browsers (WebRTC). The database only carries the
   small "handshake" messages. Up to 6 people on voice per room. */
const VOICE_MAX=6;
const ICE_SERVERS=(window.CHUO_ICE&&window.CHUO_ICE.length?window.CHUO_ICE:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}]);
const V={on:false,starting:false,stream:null,muted:false,camTrack:null,camStream:null,pcs:{},R:{},tiles:{},ac:null,an:{},speaking:{},unsig:null,room:null,timer:null,notes:''};
const spaceKey=id=>('space-'+id).toLowerCase().replace(/[^a-z0-9_-]/g,'-').slice(0,48);
function h36(s){let a=2166136261,b=5381;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,16777619)>>>0;b=(Math.imul(b,33)^c)>>>0}return a.toString(36)+b.toString(36)}
function pairRoomName(a,b){return 'pair-'+h36([a,b].sort().join('|'))}
function callRoomName(a,b){return 'call-'+h36([a,b].sort().join('|'))}

/* ----- live counts on Space cards ----- */
function liveBtn(id,big){
  const n=(window.__counts||{})[spaceKey(id)]||0;
  return `<button class="btn btn--sm ${big?'':'btn--ghost'}" data-act="space-live:${esc(id)}">Live room<span class="live-n" data-sn="${esc(spaceKey(id))}">${n?` · ${n} here`:''}</span></button>`;
}
window.addEventListener('chuo:counts',()=>{
  const c=window.__counts||{};
  document.querySelectorAll('.live-n[data-sn]').forEach(el=>{const n=c[el.dataset.sn]||0;el.textContent=n?` · ${n} here`:''});
});

/* ----- rows in "Who is here" ----- */
function peerExtra(p){
  const pr=p.presence||{},isMe=!!p.isMe;
  const on=isMe?V.on:!!pr.voice;
  const st=V.pcs[p.peer]&&V.pcs[p.peer].pc.connectionState;
  let h='';
  if(on)h+=`<span class="badge badge--voice">${(isMe?V.muted:pr.vmuted)?'Voice · muted':(!isMe&&st&&st!=='connected'?'Connecting…':'On voice')}</span>`;
  if(!isMe&&S.room&&S.room.kind!=='pair'&&p.by&&p.by!==meInfo.id)h+=`<button class="btn btn--sm btn--ghost" data-act="call:${esc(p.peer)}" aria-label="Call ${esc(peerName(p))}">Call</button>`;
  return h;
}
function voiceBox(){return `<div class="voice" id="voice-box">${voiceBoxInner()}</div>`}
function voiceBoxInner(){
  if(!V.on){
    if(V.starting)return `<div class="row"><div class="pulse"></div><div><b>Opening your microphone…</b><div class="muted" style="font-size:13px">Allow the microphone when your browser asks.</div></div></div>`;
    const n=voiceCount();
    return `<div class="row row--wrap"><div class="grow"><b>Talk live</b><div class="muted" style="font-size:13px">${n?`${n} ${n===1?'person is':'people are'} on voice in this room.`:'Nobody is on voice yet.'} Up to ${VOICE_MAX} can talk at once. Use earphones to avoid echo.</div>${V.notes?`<div class="muted" style="font-size:13px;color:var(--live)" role="alert">${esc(V.notes)}</div>`:''}</div><button class="btn" data-act="vjoin">Join voice</button></div>`;
  }
  const conn=Object.values(V.pcs).filter(x=>x.pc.connectionState==='connected').length,tot=Object.keys(V.pcs).length;
  return `<div class="row row--wrap"><div class="grow"><b>You are on voice</b><div class="muted" style="font-size:13px">${tot?`${conn} of ${tot} connected.${conn<tot?' If you cannot hear each other, one of your networks may be blocking calls. Try Wi-Fi or ask them to.':''}`:'Waiting for others to join voice.'}</div></div>
   <div class="row row--wrap"><button class="btn btn--sm ${V.muted?'on':''}" data-act="vmute" aria-pressed="${V.muted}">${V.muted?'Unmute':'Mute'}</button><button class="btn btn--sm ${V.camTrack?'on':'btn--ghost'}" data-act="vcam" aria-pressed="${!!V.camTrack}">${V.camTrack?'Camera off':'Camera on'}</button><button class="btn btn--sm btn--ghost" data-act="vleave">Leave voice</button></div></div><div class="vgrid" id="vgrid"></div>`;
}
function voiceCount(){return roomPeers.filter(p=>!p.isMe&&p.presence&&p.presence.voice).length}
function renderVoice(){
  const b=$('#voice-box');if(b){b.innerHTML=voiceBoxInner();mountTiles()}
  const pe=$('#room-peers');if(pe&&ROOM)refreshRoomBase();
}
function roomView(){return roomViewBase()}
function refreshRoom(){
  refreshRoomBase();
  Object.entries(V.speaking).forEach(([id,on])=>{if(!on)return;const pid=id==='me'?(ROOM&&ROOM.peers().find(p=>p.isMe)||{}).peer:id;const row=pid&&document.querySelector(`#room-peers .row[data-peer="${CSS.escape(pid)}"]`);if(row)row.classList.add('speaking')});
  if(V.on&&ROOM===V.room)voiceSync();
  const b=$('#voice-box');if(b&&!V.on&&!V.starting)b.innerHTML=voiceBoxInner();
}
function leaveRoomQuiet(){voiceStop(true);leaveRoomQuietBase()}
async function openRoom(spec){
  await openRoomBase(spec);
  if(spec.autoVoice&&ROOM&&S.room===spec)voiceStart();
}

/* ----- tiles (video) ----- */
function tile(id,label,track,mine){
  let t=V.tiles[id];
  if(!t){
    const d=document.createElement('div');d.className='vtile';d.hidden=true;
    const v=document.createElement('video');v.autoplay=true;v.playsInline=true;v.muted=true;
    const c=document.createElement('span');c.className='vcap';c.textContent=label;
    d.append(v,c);t=V.tiles[id]={d,v,c,mine};
  }
  t.c.textContent=label;t.v.srcObject=new MediaStream([track]);
  const show=()=>{t.d.hidden=false;mountTiles()},hide=()=>{t.d.hidden=true};
  if(mine||!track.muted)show();else hide();
  track.onunmute=show;track.onmute=hide;track.onended=()=>{hide()};
  t.v.play&&t.v.play().catch(()=>{});
  mountTiles();
}
function dropTile(id){const t=V.tiles[id];if(t){t.v.srcObject=null;t.d.remove();delete V.tiles[id]}}
function mountTiles(){
  const g=$('#vgrid');if(!g)return;
  Object.values(V.tiles).forEach(t=>{if(t.d.parentNode!==g)g.appendChild(t.d)});
}

/* ----- speaking indicator ----- */
function watchLevel(id,stream){
  try{
    if(!V.ac)return;unwatchLevel(id);
    const src=V.ac.createMediaStreamSource(stream),an=V.ac.createAnalyser();an.fftSize=512;src.connect(an);
    V.an[id]={an,src,buf:new Uint8Array(an.fftSize)};
  }catch(e){}
}
function unwatchLevel(id){const a=V.an[id];if(a){try{a.src.disconnect()}catch(e){}delete V.an[id]}delete V.speaking[id]}
function levelTick(){
  Object.entries(V.an).forEach(([id,a])=>{
    a.an.getByteTimeDomainData(a.buf);let s=0;for(let i=0;i<a.buf.length;i++){const x=(a.buf[i]-128)/128;s+=x*x}
    const on=Math.sqrt(s/a.buf.length)>0.04&&!(id==='me'&&V.muted);
    if(V.speaking[id]!==on){V.speaking[id]=on;
      const row=document.querySelector(`#room-peers .row[data-peer="${CSS.escape(id==='me'?(ROOM?ROOM.peers().find(p=>p.isMe).peer:''):id)}"]`);
      if(row)row.classList.toggle('speaking',on)}
  });
}

/* ----- WebRTC ----- */
const sendSig=(to,data)=>V.room&&V.room.signal(to,data).catch(()=>{});
function ensurePc(id){
  let x=V.pcs[id];if(x)return x;
  const pc=new RTCPeerConnection({iceServers:ICE_SERVERS});
  x=V.pcs[id]={pc,polite:V.me>id,making:false,ignore:false,q:Promise.resolve(),buf:[],vs:null,born:Date.now()};
  setTimeout(()=>{if(V.on)voiceSync()},6500);
  V.stream.getTracks().forEach(t=>pc.addTrack(t,V.stream));
  if(V.camTrack)x.vs=pc.addTrack(V.camTrack,V.camStream);
  pc.onnegotiationneeded=async()=>{try{x.making=true;await pc.setLocalDescription();sendSig(id,{d:pc.localDescription.toJSON?pc.localDescription.toJSON():{type:pc.localDescription.type,sdp:pc.localDescription.sdp}})}catch(e){}finally{x.making=false}};
  pc.onicecandidate=e=>{if(e.candidate)sendSig(id,{c:e.candidate.toJSON?e.candidate.toJSON():e.candidate})};
  pc.ontrack=e=>{
    const ms=V.R[id]||(V.R[id]=new MediaStream());
    if(e.track.kind==='audio'){
      ms.addTrack(e.track);
      let a=document.getElementById('va-'+id);
      if(!a){a=document.createElement('audio');a.id='va-'+id;a.autoplay=true;a.playsInline=true;audioBox().appendChild(a)}
      a.srcObject=new MediaStream([e.track]);a.play&&a.play().catch(()=>{});
      watchLevel(id,a.srcObject);
    }else{tile(id,peerLabel(id),e.track,false)}
  };
  pc.onconnectionstatechange=()=>{
    if(pc.connectionState==='failed'){try{pc.restartIce()}catch(e){}}
    clearTimeout(V.rt);V.rt=setTimeout(()=>{const b=$('#voice-box');if(b&&V.on){b.innerHTML=voiceBoxInner();mountTiles()}const pe=$('#room-peers');if(pe)refreshRoomBase()},150);
  };
  return x;
}
const audioBox=()=>{let b=document.getElementById('voice-audio');if(!b){b=document.createElement('div');b.id='voice-audio';b.style.cssText='position:fixed;width:0;height:0;overflow:hidden';document.body.appendChild(b)}return b};
function peerLabel(id){const p=roomPeers.find(q=>q.peer===id);return p?peerName(p):'Guest'}
function closePc(id){
  const x=V.pcs[id];if(x){try{x.pc.ontrack=null;x.pc.onicecandidate=null;x.pc.onnegotiationneeded=null;x.pc.close()}catch(e){}delete V.pcs[id]}
  const a=document.getElementById('va-'+id);if(a){a.srcObject=null;a.remove()}
  delete V.R[id];unwatchLevel(id);dropTile(id);
}
async function onSig(m){
  if(!V.on||!m||!m.data||!m.from)return;
  const d=m.data,x=ensurePc(m.from);
  x.q=x.q.then(async()=>{
    const pc=x.pc;
    if(d.d){
      const collision=d.d.type==='offer'&&(x.making||pc.signalingState!=='stable');
      x.ignore=!x.polite&&collision;if(x.ignore)return;
      await pc.setRemoteDescription(d.d);
      while(x.buf.length){try{await pc.addIceCandidate(x.buf.shift())}catch(e){}}
      if(d.d.type==='offer'){await pc.setLocalDescription();sendSig(m.from,{d:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}})}
    }else if(d.c){
      if(!pc.remoteDescription){x.buf.push(d.c);return}
      try{await pc.addIceCandidate(d.c)}catch(e){if(!x.ignore)throw e}
    }
  }).catch(()=>{});
}
function voiceSync(){
  if(!V.on||!ROOM)return;
  const ps=roomPeers.filter(p=>!p.isMe&&p.kind==='viewer');
  const want=new Set(ps.filter(p=>p.presence&&p.presence.voice).map(p=>p.peer));
  want.forEach(id=>ensurePc(id));
  const inRoom=new Set(ps.map(p=>p.peer));
  Object.keys(V.pcs).forEach(id=>{const x=V.pcs[id];if(!inRoom.has(id)||(!want.has(id)&&Date.now()-x.born>6000))closePc(id)});
}
async function voiceStart(){
  if(V.on||V.starting||!ROOM)return;
  if(!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia&&window.RTCPeerConnection)){V.notes='This browser cannot do voice calls. Try the latest Chrome, Edge, Firefox or Safari.';renderVoice();return}
  if(voiceCount()>=VOICE_MAX){V.notes=`This room already has ${VOICE_MAX} people on voice. Try again when someone leaves.`;renderVoice();return}
  V.starting=true;V.notes='';renderVoice();
  const room=ROOM;
  try{
    V.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  }catch(e){
    V.starting=false;V.notes=e&&e.name==='NotAllowedError'?'Microphone blocked. Allow it in your browser settings (the lock icon near the address) and try again.':e&&e.name==='NotFoundError'?'No microphone found on this device.':'Could not open the microphone.';
    renderVoice();return;
  }
  if(ROOM!==room){V.stream.getTracks().forEach(t=>t.stop());V.stream=null;V.starting=false;return}
  V.room=room;V.me=room.peers().find(p=>p.isMe).peer;V.muted=false;V.on=true;V.starting=false;
  try{V.ac=new (window.AudioContext||window.webkitAudioContext)();V.ac.resume&&V.ac.resume()}catch(e){V.ac=null}
  watchLevel('me',V.stream);V.timer=setInterval(levelTick,250);
  V.unsig=room.onSignal(onSig);
  try{await room.presence({voice:Date.now(),vmuted:null})}catch(e){}
  renderVoice();voiceSync();
}
function voiceStop(quiet){
  const was=V.on||V.starting;
  clearInterval(V.timer);V.timer=null;
  if(V.unsig){try{V.unsig()}catch(e){}V.unsig=null}
  Object.keys(V.pcs).forEach(closePc);
  Object.keys(V.tiles).forEach(dropTile);
  if(V.stream){V.stream.getTracks().forEach(t=>t.stop());V.stream=null}
  if(V.camTrack){V.camTrack.stop();V.camTrack=null;V.camStream=null}
  Object.keys(V.an).forEach(unwatchLevel);
  if(V.ac){try{V.ac.close()}catch(e){}V.ac=null}
  const r=V.room;V.room=null;V.on=false;V.starting=false;V.muted=false;
  if(r&&!quiet){r.presence({voice:null,vmuted:null}).catch(()=>{})}
  if(was&&!quiet)renderVoice();
}
function voiceMute(){
  if(!V.on)return;V.muted=!V.muted;
  V.stream.getAudioTracks().forEach(t=>t.enabled=!V.muted);
  if(ROOM)ROOM.presence({vmuted:V.muted?true:null}).catch(()=>{});
  renderVoice();
}
async function voiceCam(){
  if(!V.on)return;
  if(V.camTrack){
    Object.values(V.pcs).forEach(x=>{try{x.vs&&x.vs.replaceTrack(null)}catch(e){}});
    V.camTrack.stop();V.camTrack=null;V.camStream=null;dropTile('me');renderVoice();return;
  }
  try{
    const cs=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:480},facingMode:'user'}});
    const tr=cs.getVideoTracks()[0];if(!V.on){tr.stop();return}
    V.camStream=cs;V.camTrack=tr;
    Object.values(V.pcs).forEach(x=>{if(x.vs)x.vs.replaceTrack(tr);else x.vs=x.pc.addTrack(tr,cs)});
    tile('me','You',tr,true);renderVoice();
  }catch(e){toast(e&&e.name==='NotAllowedError'?'Camera blocked. Allow it in your browser settings.':'Could not open the camera.')}
}

/* ----- call invites (from a Space, ring one person) ----- */
const INV={seen:{},bar:null,t:null};
function invBar(){let b=document.getElementById('invite-bar');if(!b){b=document.createElement('div');b.id='invite-bar';b.setAttribute('role','alertdialog');b.setAttribute('aria-live','assertive');b.hidden=true;document.body.appendChild(b)}return b}
function showInvite(m){
  const d=m.data||{};
  if(!/^call-[a-z0-9]{6,24}$/.test(String(d.room||'')))return;
  const now=Date.now();if(INV.seen[m.by]&&now-INV.seen[m.by]<8000)return;INV.seen[m.by]=now;
  const who=String(NAMES[m.by]||d.name||'Someone').slice(0,40),uni=String(d.uni||'').slice(0,30);
  INV.cur={room:d.room,from:m.from,who,uni};
  const b=invBar();b.hidden=false;
  b.innerHTML=`<div class="inv"><div class="grow"><b>${esc(who)}</b>${uni?` <span class="muted">· ${esc(uni)}</span>`:''}<div class="muted" style="font-size:13px">is inviting you to a voice call</div></div><button class="btn btn--sm" data-act="inv-yes">Accept</button><button class="btn btn--sm btn--ghost" data-act="inv-no">Decline</button></div>`;
  clearTimeout(INV.t);INV.t=setTimeout(()=>{if(INV.cur&&INV.cur.room===d.room){invHide()}},30000);
  try{navigator.vibrate&&navigator.vibrate(120)}catch(e){}
}
function invHide(){const b=document.getElementById('invite-bar');if(b){b.hidden=true;b.innerHTML=''}INV.cur=null;clearTimeout(INV.t)}
async function callPeer(id){
  if(!roomNs){toast('Calls need you to be signed in');return}
  const p=roomPeers.find(q=>q.peer===id);if(!p||p.by===meInfo.id)return;
  const me=roomNs.peers().find(q=>q.isMe);if(!me)return;
  const name=callRoomName(me.peer,id);
  try{await roomNs.signal(id,{k:'invite',room:name,name:meInfo.name||'A member',uni:myShort()})}catch(e){toast('Could not reach them');return}
  toast(`Calling ${peerName(p)}…`);
  openRoom({kind:'pair',call:true,name,title:'Call with '+peerName(p),sub:'Waiting for them to accept',autoVoice:true,tab:S.tab==='spaces'?'spaces':'calls'});
}
function acceptInvite(){
  const c=INV.cur;if(!c)return;invHide();
  openRoom({kind:'pair',call:true,name:c.room,title:'Call with '+c.who,sub:c.uni||'',autoVoice:true});
}
function declineInvite(){
  const c=INV.cur;if(!c)return;invHide();
  if(roomNs)roomNs.signal(c.from,{k:'decline',room:c.room}).catch(()=>{});
}

/* ----- click actions for this phase ----- */
function act5(a,r,el,ev){
  switch(a){
   case 'space-live':{const sp=ALL_SPACES.find(x=>x.id===r);if(!sp)return true;
     openRoom({kind:'space',tab:'spaces',name:spaceKey(r),title:sp.name,sub:sp.desc||'',id:r});return true}
   case 'vjoin':voiceStart();return true;
   case 'vleave':voiceStop(false);return true;
   case 'vmute':voiceMute();return true;
   case 'vcam':voiceCam();return true;
   case 'call':callPeer(r);return true;
   case 'inv-yes':acceptInvite();return true;
   case 'inv-no':declineInvite();return true;
  }
  return false;
}

/* ----- start-up ----- */
async function initCaps(){
  await initCapsBase();
  if(roomNs&&roomNs.onSignal){
    roomNs.onSignal(m=>{
      const d=m.data||{};
      if(d.k==='invite')showInvite({...m,data:d});
      else if(d.k==='decline'&&S.room&&S.room.name===d.room)toast('They are not available right now');
    });
  }
  window.dispatchEvent(new CustomEvent('chuo:counts'));
}
window.addEventListener('beforeunload',()=>{try{voiceStop(true)}catch(e){}});
