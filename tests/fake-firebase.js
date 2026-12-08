/* A small stand-in for the Firebase compat SDK, used ONLY for local tests.
   Several pages of one browser share one fake database (localStorage + BroadcastChannel).
   Each page picks its signed-in person with window.__FAKE_AUTH = {users:{...}, current:'a'} (sessionStorage). */
(function(){
  const LS='fakeRTDB', bc=new BroadcastChannel('fakeRTDB');
  let tree={};try{tree=JSON.parse(localStorage.getItem(LS)||'{}')}catch(e){}
  const TS={'.sv':'timestamp'};
  const split=p=>String(p).split('/').filter(Boolean);
  const get=(p)=>{let n=tree;for(const k of split(p)){if(n==null||typeof n!=='object')return undefined;n=n[k]}return n};
  function setAt(p,v){
    const ks=split(p);if(!ks.length){tree=v==null?{}:v;return}
    let n=tree;for(let i=0;i<ks.length-1;i++){if(n[ks[i]]==null||typeof n[ks[i]]!=='object')n[ks[i]]={};n=n[ks[i]]}
    if(v==null)delete n[ks[ks.length-1]];else n[ks[ks.length-1]]=v;
    // prune empty parents
    for(let d=ks.length-1;d>0;d--){const par=split(ks.slice(0,d).join('/'));let m=tree;for(const k of par.slice(0,-1))m=m[k];const last=par[par.length-1];if(m[last]&&typeof m[last]==='object'&&!Object.keys(m[last]).length)delete m[last];else break}
  }
  const resolve=v=>{if(v&&typeof v==='object'){if(v['.sv']==='timestamp')return Date.now()+(window.__FAKE_OFFSET||0);const o=Array.isArray(v)?[]:{};for(const k in v){const r=resolve(v[k]);if(r!==undefined&&r!==null)o[k]=r}return Object.keys(o).length||Array.isArray(v)?o:null}return v};
  const listeners=[];let seq=0;
  const me=()=>window.__FAKE_USER||null;
  /* very small rule simulation: only people whose email is allowed can read users/*, docs/* ... */
  const OKMAIL=/[.@](ac[.]ke|strathmore[.]edu|aku[.]edu|cuea[.]edu)$/i;
  function allowed(path,write){
    const u=me();if(!u)return false;
    const ks=split(path);
    if(ks[0]==='domains'||ks[0]==='admins')return !write;
    if(ks[0]==='.info')return true;
    if(ks[0]==='signals'){return String(ks[1]||'').startsWith(u.uid+'_')||write&&ks.length>2}
    return OKMAIL.test(u.email||'')||(tree.allow&&tree.allow[u.uid]===true);
  }
  function applyOp(op,fromRemote){
    let touched=[];
    op.sets.forEach(([p,v])=>{setAt(p,v);touched.push(p)});
    try{localStorage.setItem(LS,JSON.stringify(tree))}catch(e){}
    if(!fromRemote)bc.postMessage(op);
    touched.forEach(notify);
  }
  bc.onmessage=e=>{applyOp(e.data,true)};
  const rel=(a,b)=>{const x=split(a),y=split(b),n=Math.min(x.length,y.length);for(let i=0;i<n;i++)if(x[i]!==y[i])return false;return true};
  function notify(p){listeners.slice().forEach(l=>{if(l.dead)return;if(rel(l.path,p))setTimeout(()=>fire(l),0)})}
  function entries(q){
    const v=get(q.path);if(v==null||typeof v!=='object')return[];
    let arr=Object.keys(v).map(k=>({key:k,val:v[k]}));
    const sv=e=>q.order==='key'?e.key:(q.order==='child'?(e.val&&typeof e.val==='object'?e.val[q.child]:undefined):e.val);
    if(q.order){arr=arr.filter(e=>q.order==='key'||sv(e)!==undefined);
      arr.sort((a,b)=>{const x=sv(a),y=sv(b);return x<y?-1:x>y?1:(a.key<b.key?-1:1)})}
    if(q.start!==undefined)arr=arr.filter(e=>sv(e)>=q.start);
    if(q.end!==undefined)arr=arr.filter(e=>sv(e)<=q.end);
    if(q.eq!==undefined)arr=arr.filter(e=>sv(e)===q.eq);
    if(q.lastN)arr=arr.slice(-q.lastN);
    if(q.firstN)arr=arr.slice(0,q.firstN);
    return arr;
  }
  function snapOf(q){
    const mk=(path,val)=>({key:split(path).pop()||null,val:()=>val===undefined?null:JSON.parse(JSON.stringify(val)),exists:()=>val!=null,ref:mkRef(path),
      child:c=>mk(path+'/'+c,val&&typeof val==='object'?val[c]:undefined),
      forEach:cb=>{if(val&&typeof val==='object'){for(const k of Object.keys(val)){if(cb(mk(path+'/'+k,val[k]))===true)return true}}return false}});
    if(!q.order&&q.start===undefined&&q.end===undefined&&q.eq===undefined&&!q.lastN&&!q.firstN){
      const v=get(q.path),s=mk(q.path,v);
      s.forEach=cb=>{if(v&&typeof v==='object'){for(const k of Object.keys(v)){if(cb(mk(q.path+'/'+k,v[k]))===true)return true}}return false};return s}
    const es=entries(q),obj={};es.forEach(e=>obj[e.key]=e.val);
    const s=mk(q.path,es.length?obj:null);
    s.forEach=cb=>{for(const e of es){if(cb(mk(q.path+'/'+e.key,e.val))===true)return true}return false};return s;
  }
  function fire(l){
    if(l.dead)return;
    if(!allowed(l.path,false)){l.err&&l.err({code:'PERMISSION_DENIED',message:'permission_denied'});l.dead=true;return}
    if(l.ev==='value'){const s=snapOf(l.q),j=JSON.stringify(entriesJson(l.q));if(j===l.last)return;l.last=j;l.cb(s)}
    else if(l.ev==='child_added'){const es=entries(l.q);es.forEach(e=>{if(!l.seen.has(e.key)){l.seen.add(e.key);const mkS=snapOf({path:l.q.path+'/'+e.key});l.cb(mkS)}});
      // forget removed keys so they can be re-added
      const keys=new Set(es.map(e=>e.key));[...l.seen].forEach(k=>{if(!keys.has(k))l.seen.delete(k)})}
  }
  const entriesJson=q=>{const e=entries(q);return !q.order&&q.start===undefined&&q.end===undefined&&q.eq===undefined&&!q.lastN&&!q.firstN?get(q.path)||null:e.map(x=>[x.key,x.val])};
  function mkRef(path,q0){
    path=split(path).join('/');
    const q=q0||{path};
    const R={key:split(path).pop()||null,path,
      child:c=>mkRef(path+'/'+c),
      get parent(){return mkRef(split(path).slice(0,-1).join('/'))},
      async set(v){if(!allowed(path,true)||(me()&&!ruleOkWrite(path,v)))throw{code:'PERMISSION_DENIED',message:'permission_denied'};applyOp({sets:[[path,resolve(v)]]})},
      async update(o){if(!allowed(path,true))throw{code:'PERMISSION_DENIED',message:'permission_denied'};const sets=[];const r=resolve(o)||{};Object.keys(o).forEach(k=>{const v=r[k];sets.push([path+'/'+k,v===undefined?null:v])});applyOp({sets})},
      async remove(){if(!allowed(path,true))throw{code:'PERMISSION_DENIED',message:'permission_denied'};applyOp({sets:[[path,null]]})},
      push(v){const k='-p'+Date.now().toString(36)+(++seq).toString(36).padStart(4,'0')+Math.random().toString(36).slice(2,4);const r=mkRef(path+'/'+k);if(v!==undefined)r.set(v).catch(()=>{});return r},
      onDisconnect(){return{remove:()=>{window.__fakeDisc=window.__fakeDisc||[];window.__fakeDisc.push(path);return Promise.resolve()}}},
      async once(ev){if(!allowed(path,false))throw{code:'PERMISSION_DENIED',message:'permission_denied'};return snapOf(q)},
      on(ev,cb,err){const l={path,ev,cb,err,q,seen:new Set(),last:undefined};listeners.push(l);setTimeout(()=>fire(l),0);R._ls=R._ls||[];return cb},
      off(ev,cb){for(const l of listeners)if(l.cb===cb&&l.q===q)l.dead=true},
      orderByChild(c){return mkRef(path,{...q,order:'child',child:c})},orderByKey(){return mkRef(path,{...q,order:'key'})},
      limitToLast(n){return mkRef(path,{...q,lastN:n})},limitToFirst(n){return mkRef(path,{...q,firstN:n})},
      startAt(v){return mkRef(path,{...q,start:v})},endAt(v){return mkRef(path,{...q,end:v})},equalTo(v){return mkRef(path,{...q,eq:v})},
      get ref(){return mkRef(path)}};
    // queries need a stable q object for off()
    if(!q0)R._q=q;
    return R;
  }
  // refs created by chain share q object per ref instance (off uses l.q===q)
  function ruleOkWrite(path,v){
    const ks=split(path),u=me();
    if(ks[0]==='users'&&ks[1]){if(ks[1]!==u.uid)return false;const r=resolve(v);if(r&&r.domkey&&!(tree.domains&&tree.domains[r.domkey]))return false}
    if(ks[0]==='docs'&&ks[1]==='verified'&&ks[2]&&ks[2]!==u.uid&&!(tree.admins&&tree.admins[u.uid]===true))return false;
    return true;
  }
  const dbObj={ref:p=>mkRef(p||'')};
  // .info
  Object.defineProperty(dbObj,'__x',{value:1});
  const origRef=dbObj.ref;
  dbObj.ref=p=>{
    if(p==='.info/connected'){return{on(ev,cb){setTimeout(()=>cb({val:()=>true}),0);return cb},off(){}}}
    if(p==='.info/serverTimeOffset'){return{on(ev,cb){setTimeout(()=>cb({val:()=>window.__FAKE_OFFSET||0}),0);return cb},off(){}}}
    return origRef(p)};
  /* ---- auth ---- */
  let cur=null;const aL=[];
  const auth={
    get currentUser(){return cur},
    onAuthStateChanged(cb){aL.push(cb);setTimeout(()=>cb(cur),0);return()=>{}},
    async signInWithPopup(){const pick=window.__FAKE_NEXT_SIGNIN;if(!pick)throw{code:'auth/popup-closed-by-user'};
      cur=mkUser(pick);window.__FAKE_USER=cur;sessionStorage.setItem('fakeUser',JSON.stringify(pick));aL.forEach(f=>f(cur))},
    async signOut(){cur=null;window.__FAKE_USER=null;sessionStorage.removeItem('fakeUser');aL.forEach(f=>f(null))}
  };
  function mkUser(u){return{uid:u.uid,email:u.email,displayName:u.displayName||'',delete:async()=>{cur=null;window.__FAKE_USER=null;sessionStorage.removeItem('fakeUser');window.__FAKE_DELETED=u.uid;aL.forEach(f=>f(null))},reauthenticateWithPopup:async()=>{}}}
  try{const s=sessionStorage.getItem('fakeUser');if(s){cur=mkUser(JSON.parse(s));window.__FAKE_USER=cur}}catch(e){}
  window.__fakeDisconnect=()=>{(window.__fakeDisc||[]).forEach(p=>{applyOp({sets:[[p,null]]})});window.__fakeDisc=[]};
  window.__fakeTree=()=>tree;
  function GoogleAuthProvider(){this.setCustomParameters=()=>{}}
  const fb={initializeApp:()=>({}),auth:Object.assign(()=>auth,{GoogleAuthProvider}),database:Object.assign(()=>dbObj,{ServerValue:{TIMESTAMP:TS}})};
  window.firebase=fb;
})();
