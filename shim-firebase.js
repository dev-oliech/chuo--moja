/* Chuo Moja browser connector for Firebase (free Spark plan).
   Gives the app the same db / user / room calls as the earlier versions, using
   Firebase Authentication (Google sign-in) and the Realtime Database. */
(function(){
  'use strict';
  window.__SELFHOST=true;window.__FIREBASE=true;
  const cfg=window.CHUO_FIREBASE;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /* ---------- overlay ---------- */
  const css=`#login[hidden]{display:none}#login{position:fixed;inset:0;z-index:100;background:var(--bg,#F2F5F0);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:max(24px,env(safe-area-inset-top)) 16px 24px}
  #login .box{width:100%;max-width:440px;background:var(--surface,#fff);border:1px solid var(--line,#D2DCD2);border-radius:20px;padding:24px;margin-top:6vh;color:var(--ink,#0E1B14)}
  #login h1{font-family:var(--f-display,inherit);font-size:28px;margin:12px 0 6px;line-height:1.15}#login p{color:var(--ink2,#425448);font-size:14.5px;margin:0 0 14px}
  #login label{display:block;font-weight:700;font-size:13.5px;margin:12px 0 4px}#login input{width:100%;border:1px solid var(--line,#D2DCD2);background:var(--surface,#fff);color:var(--ink,#0E1B14);border-radius:12px;padding:12px;font:inherit;font-size:16px}
  #login .btn{margin-top:16px;width:100%}#login .err{color:var(--live,#D9263F);font-size:13.5px;min-height:20px;margin-top:10px}#login .fine{font-size:12.5px;color:var(--ink2,#425448);margin-top:14px}
  #login .lnk{background:none;border:0;color:var(--accent,#0A6B47);font:inherit;font-weight:700;cursor:pointer;padding:6px 0;margin-top:6px}#login code{background:rgba(0,0,0,.06);padding:1px 5px;border-radius:5px;word-break:break-all}`;
  let loginEl=null;
  function showBox(inner){
    if(!loginEl){const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);loginEl=document.createElement('div');loginEl.id='login';loginEl.setAttribute('role','dialog');loginEl.setAttribute('aria-modal','true');loginEl.setAttribute('aria-label','Sign in');document.body.appendChild(loginEl)}
    loginEl.hidden=false;
    loginEl.innerHTML=`<div class="box"><svg width="40" height="40" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="10" fill="#0F2A1E"/><path d="M6 15Q17 3 28 15" fill="none" stroke="#EAF6EE" stroke-width="2.4" stroke-linecap="round"/><circle cx="10" cy="23" r="3" fill="#3DCB8E"/><circle cx="17" cy="23" r="3" fill="#F2B84B"/><circle cx="24" cy="23" r="3" fill="#7FB0FF"/></svg>${inner}</div>`;
  }
  const hideBox=()=>{if(loginEl)loginEl.hidden=true};
  const onReady=f=>document.body?f():document.addEventListener('DOMContentLoaded',f);

  if(!cfg||!cfg.apiKey||/PASTE/i.test(cfg.apiKey)||typeof firebase==='undefined'){
    window.claude={use:()=>new Promise(()=>{})};
    onReady(()=>showBox(`<h1>Almost there</h1><p>This site is not connected to Firebase yet.</p><p class="fine">Open <code>firebase-config.js</code> in the site's files, paste in the settings from your Firebase project, and save. The step-by-step guide is in <b>FIREBASE-SETUP.md</b>.</p>`));
    return;
  }
  firebase.initializeApp(cfg);
  const auth=firebase.auth(),rdb=firebase.database(),TS=firebase.database.ServerValue.TIMESTAMP;
  let ME=null,PEER='',offset=0;
  let readyRes;const ready=new Promise(r=>readyRes=r);
  rdb.ref('.info/serverTimeOffset').on('value',s=>{offset=s.val()||0});
  const serverNow=()=>Date.now()+offset;
  const mkErr=e=>{const x=new Error(e&&e.message||'error');x.code=(e&&e.code==='PERMISSION_DENIED')?'invalid_argument':'unavailable';return x};

  /* ---------- sign-in screens ---------- */
  function stepSignIn(msg){
    showBox(`<h1>Welcome to Chuo Moja</h1><p>One campus across Kenya. Sign in with the Google account that uses your <b>university email</b> (it ends in <b>.ac.ke</b>).</p>
      <button class="btn" id="gbtn" type="button">Continue with Google</button><div class="err" role="alert" id="lerr">${esc(msg||'')}</div>
      <p class="fine">Your university email is not a Google account? On the Google screen choose <b>Create account</b>, then <b>Use your existing email</b>, and confirm the code Google sends to it.</p>
      <p class="fine">Your email is only used to confirm you study or work at a Kenyan university. Other people never see it. <a href="privacy.html" target="_blank" rel="noopener">How we handle your data</a>.</p>`);
    loginEl.querySelector('#gbtn').onclick=async()=>{
      const b=loginEl.querySelector('#gbtn');b.disabled=true;b.textContent='Opening Google…';
      try{const p=new firebase.auth.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});await auth.signInWithPopup(p)}
      catch(e){const m=e&&e.code==='auth/popup-blocked'?'Your browser blocked the Google window. Allow pop-ups for this site and try again.':e&&e.code==='auth/popup-closed-by-user'?'':e&&e.code==='auth/unauthorized-domain'?'This web address is not authorised in Firebase yet. See step "Authorised domains" in FIREBASE-SETUP.md.':'Could not sign in. '+(e&&e.message||'');
        stepSignIn(m)}
    };
  }
  function stepDenied(email){
    showBox(`<h1>This account cannot join</h1><p><b>${esc(email)}</b> is not a university email we accept. Sign in with the Google account that uses your <b>.ac.ke</b> address.</p><button class="btn" id="so" type="button">Use a different account</button>`);
    loginEl.querySelector('#so').onclick=()=>auth.signOut();
  }
  function stepName(u,dom){
    showBox(`<h1>One last thing</h1><p>${dom?`We recognise your university: <b>${esc(dom.uni)}</b>. `:''}What name should others see?</p>
      <form id="nf"><label for="ln">Your name</label><input id="ln" autocomplete="name" maxlength="60" required value="${esc(u.displayName||'')}"><button class="btn" type="submit">Join Chuo Moja</button><div class="err" role="alert" id="lerr"></div></form>`);
    loginEl.querySelector('#ln').focus();
    loginEl.querySelector('#nf').onsubmit=async e=>{e.preventDefault();const name=loginEl.querySelector('#ln').value.replace(/\s+/g,' ').trim();
      if(name.length<2){loginEl.querySelector('#lerr').textContent='Please add your name (at least 2 letters)';return}
      try{await createProfile(u,name,dom);await finish(u)}catch(x){loginEl.querySelector('#lerr').textContent=(x&&x.code==='PERMISSION_DENIED')?'This email is not allowed here.':'Could not save. Try again.'}};
  }

  /* ---------- profile ---------- */
  const STUDENT_RE=/@(students?|stud|std|stu|learners?)\./;
  async function domainFor(email){
    const d=email.split('@')[1].toLowerCase();let best=null;
    try{const s=await rdb.ref('domains').once('value');s.forEach(c=>{const v=c.val();if(v&&v.dom&&(d===v.dom||d.endsWith('.'+v.dom))&&(!best||v.dom.length>best.dom.length))best={key:c.key,dom:v.dom,uni:v.uni}})}catch(e){}
    return best;
  }
  async function createProfile(u,name,dom){
    const email=(u.email||'').toLowerCase(),student=STUDENT_RE.test(email);
    const p={name};if(dom){p.uni=dom.uni;p.dom=dom.dom;p.domkey=dom.key}if(student&&dom)p.student=true;
    await rdb.ref('users/'+u.uid).set(p);
    if(student&&dom){try{await rdb.ref('docs/verified/'+u.uid).set({role:'student',uni:dom.uni,ts:TS,by:u.uid,auto:'student-email'})}catch(e){}}
  }
  async function finish(u){
    const prof=(await rdb.ref('users/'+u.uid).once('value')).val();
    let admin=false;try{admin=(await rdb.ref('admins/'+u.uid).once('value')).val()===true}catch(e){}
    ME={id:u.uid,name:prof.name,uni:prof.uni||'',admin};
    PEER=u.uid+'_'+Math.random().toString(36).slice(2,8);
    hideBox();startRealtime();readyRes();
  }
  auth.onAuthStateChanged(async u=>{
    if(!u){ME=null;onReady(()=>stepSignIn());return}
    onReady(async()=>{
      let prof;
      try{prof=(await rdb.ref('users/'+u.uid).once('value')).val()}
      catch(e){if(e&&e.code==='PERMISSION_DENIED'){stepDenied(u.email||'');return}stepSignIn('Could not reach the database. Check your connection.');return}
      if(!prof){const dom=await domainFor(u.email||'');stepName(u,dom);return}
      await finish(u);
    });
  });

  /* ---------- db ---------- */
  const dref=(col,id)=>rdb.ref('docs/'+col+(id?'/'+id:''));
  const snap=docs=>{const d=docs.map(x=>({id:x.id,data:()=>x.data}));return{docs:d,size:d.length}};
  const clean=o=>JSON.parse(JSON.stringify(o));
  const dbNs={collection(col){
    let lim=100;
    const c={orderBy(){return c},limit(n){lim=n;return c},
      onSnapshot(next,err){
        const q=dref(col).orderByChild('ts').limitToLast(lim);
        const h=q.on('value',s=>{const arr=[];s.forEach(ch=>{arr.push({id:ch.key,data:ch.val()})});arr.sort((a,b)=>(b.data.ts||0)-(a.data.ts||0));next(snap(arr))},e=>{if(err)err(mkErr(e))});
        return()=>q.off('value',h)},
      async add(data){const r=dref(col).push();try{await r.set({...clean(data),by:ME.id,ts:TS})}catch(e){throw mkErr(e)}return{id:r.key}},
      doc(id){const r=dref(col,id);
        return{async set(data){try{await r.set({...clean(data),by:ME.id,ts:TS})}catch(e){throw mkErr(e)}},
          async update(p){try{await r.update(clean(p))}catch(e){throw mkErr(e)}},
          async delete(){try{await r.remove()}catch(e){throw mkErr(e)}},
          async get(){try{const s=await r.once('value');return{id,exists:s.exists(),data:()=>s.val()}}catch(e){return{id,exists:false,data:()=>undefined}}},
          onSnapshot(next,err){const h=r.on('value',s=>next({id,exists:s.exists(),data:()=>s.val()}),e=>{if(err)err(mkErr(e))});return()=>r.off('value',h)}}}};
    return c}};

  /* ---------- user ---------- */
  const nameCache={};
  const userNs={async me(){return{id:ME.id,name:ME.name,avatarUrl:'',uniShort:ME.uni||''}},async id(){return ME.id},async can(){return true},async canEdit(){return !!ME.admin},async isOwner(){return !!ME.admin},
    async profiles(ids){const out={};await Promise.all(ids.map(async id=>{if(!(id in nameCache)){try{const s=await rdb.ref('users/'+id+'/name').once('value');nameCache[id]=s.val()}catch(e){nameCache[id]=null}}if(nameCache[id])out[id]={id,name:nameCache[id]}}));return out}};

  /* ---------- realtime: rooms, chat, signals, counts ---------- */
  const rooms={},connH=new Set();let connected=false,started=false;
  function startRealtime(){
    if(started)return;started=true;
    rdb.ref('.info/connected').on('value',s=>{connected=!!s.val();connH.forEach(h=>h(connected))});
    // signals addressed to this tab
    const sref=rdb.ref('signals/'+PEER);
    sref.on('child_added',s=>{const m=s.val();s.ref.remove().catch(()=>{});if(m&&rooms[m.room])rooms[m.room]._sig(m)});
    sref.onDisconnect().remove();
    // live counts for Spaces
    rdb.ref('presence').orderByKey().startAt('space-').endAt('space-').on('value',s=>{
      const counts={};s.forEach(r=>{const set=new Set();r.forEach(p=>{const v=p.val();if(v&&v.by)set.add(v.by)});if(set.size)counts[r.key]=set.size});
      window.__counts=counts;window.dispatchEvent(new CustomEvent('chuo:counts'))},()=>{});
  }
  const slug=n=>String(n).toLowerCase().replace(/[^a-z0-9_-]/g,'-').slice(0,48);
  function makeRoom(rawName){
    const name=slug(rawName);
    let mine={},others=[];const hs={},ph=new Set(),sg=new Set(),offs=[];
    const pref=rdb.ref('presence/'+name),mref=pref.child(PEER),cref=rdb.ref('chat/'+name);
    const room={name,_dead:false,
      peers(){return[{peer:PEER,by:ME.id,isMe:true,sameTab:true,kind:'viewer',guest:false,presence:{...mine},updatedAt:Date.now()},...others]},
      _notify(){const p=room.peers();ph.forEach(h=>{try{h({peers:p,joined:[],left:[],updated:[]})}catch(e){}})},
      _evt(m){(hs[m.topic]||[]).forEach(h=>{try{h(m)}catch(e){}})},
      _sig(m){sg.forEach(h=>{try{h({from:m.from,by:m.by,data:m.data})}catch(e){}})},
      onSignal(h){sg.add(h);return()=>sg.delete(h)},
      async signal(to,data){await rdb.ref('signals/'+to).push({from:PEER,room:name,by:ME.id,data:clean(data),ts:TS})},
      async emit(topic,data){try{await cref.push({peer:PEER,by:ME.id,topic,data:clean(data),ts:TS})}catch(e){const x=new Error(e.message);x.code='not_permitted';throw x}},
      on(topic,h){(hs[topic]=hs[topic]||[]).push(h);return()=>{hs[topic]=(hs[topic]||[]).filter(x=>x!==h)}},
      async presence(p){Object.entries(p).forEach(([k,v])=>{if(v===null)delete mine[k];else mine[k]=v});room._notify();
        try{await mref.update({by:ME.id,presence:Object.keys(mine).length?clean(mine):null,ts:TS})}catch(e){throw mkErr(e)}},
      onPeers(h){ph.add(h);setTimeout(()=>{try{h({peers:room.peers(),joined:room.peers(),left:[],updated:[]})}catch(e){}},0);return()=>ph.delete(h)},
      connected:()=>connected,onConnection(h){connH.add(h);setTimeout(()=>h(connected),0);return()=>connH.delete(h)},
      async leave(){room._dead=true;if(rooms[name]===room)delete rooms[name];offs.forEach(f=>{try{f()}catch(e){}});try{await mref.remove()}catch(e){}}};
    room._join=async()=>{
      await mref.set({by:ME.id,presence:null,ts:TS});mref.onDisconnect().remove();
      const ph2=pref.on('value',s=>{const arr=[],now=Date.now();s.forEach(c=>{if(c.key===PEER)return;const v=c.val();if(!v)return;arr.push({peer:c.key,by:v.by,isMe:false,sameTab:false,kind:'viewer',guest:false,presence:v.presence||{},updatedAt:(v.ts||serverNow())-offset})});others=arr;room._notify()},()=>{});
      offs.push(()=>pref.off('value',ph2));
      const since=serverNow()-1000;
      const q=cref.orderByChild('ts').startAt(since),ph3=q.on('child_added',s=>{const m=s.val();if(!m)return;room._evt({topic:m.topic,data:m.data,peer:m.peer,by:m.by,isMe:m.peer===PEER,sameTab:m.peer===PEER,kind:'viewer',guest:false})},()=>{});
      offs.push(()=>q.off('child_added',ph3));
      // tidy old chat (older than an hour) so the free database stays small
      cref.orderByChild('ts').endAt(serverNow()-3600000).limitToFirst(30).once('value').then(s=>s.forEach(c=>{c.ref.remove().catch(()=>{})})).catch(()=>{});
    };
    return room;
  }
  async function joinRoom(name){
    const key=slug(name);if(rooms[key])rooms[key]._dead=true;
    const r=makeRoom(name);rooms[key]=r;await r._join();return r;
  }
  let lobbyP=null;
  const roomNs=async()=>{if(!lobbyP)lobbyP=joinRoom('lobby').then(l=>{l.join=joinRoom;return l});return lobbyP};

  /* ---------- account ---------- */
  const COLS=['posts','lines','lectures','research','slots','endorse','resp','qa','mentor','projects','verified','claims'];
  async function mine(){
    const out=[];
    await Promise.all(COLS.map(async col=>{try{const s=await dref(col).orderByChild('by').equalTo(ME.id).once('value');s.forEach(c=>{out.push({collection:col,id:c.key,data:c.val(),ref:c.ref})})}catch(e){}}));
    return out;
  }
  window.chuoAccount={
    async logout(){try{await auth.signOut()}catch(e){}location.reload()},
    async exportData(){
      const items=await mine(),prof=(await rdb.ref('users/'+ME.id).once('value')).val();
      const blob=new Blob([JSON.stringify({account:{id:ME.id,name:prof&&prof.name,university:prof&&prof.uni,email:auth.currentUser&&auth.currentUser.email},items:items.map(i=>({collection:i.collection,id:i.id,data:i.data}))},null,2)],{type:'application/json'});
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='chuo-moja-my-data.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)},
    async remove(){
      const items=await mine();
      for(const i of items){try{await i.ref.remove()}catch(e){}}
      try{await dref('verified',ME.id).remove()}catch(e){}try{await dref('claims',ME.id).remove()}catch(e){}
      try{await rdb.ref('users/'+ME.id).remove()}catch(e){}
      const u=auth.currentUser;
      try{await u.delete()}catch(e){if(e&&e.code==='auth/requires-recent-login'){try{await u.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider());await u.delete()}catch(x){await auth.signOut()}}else await auth.signOut()}
      location.reload()}};

  window.claude={use:async name=>{await ready;
    if(name==='user')return userNs;if(name==='db')return dbNs;if(name==='room')return roomNs();return null}};
})();
