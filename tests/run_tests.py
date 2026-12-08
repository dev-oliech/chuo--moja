import json, os, shutil, subprocess, sys, time, threading, http.server, socketserver, functools
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
SITE = os.path.join(HERE, 'site')
shutil.rmtree(SITE, ignore_errors=True); shutil.copytree(os.path.join(ROOT, 'docs'), SITE)
open(os.path.join(SITE, 'firebase-config.js'), 'w').write(
    'window.CHUO_FIREBASE={apiKey:"test-key",authDomain:"t.firebaseapp.com",databaseURL:"https://t.firebaseio.com",projectId:"t",appId:"1:1:web:1"};')
# an unconfigured copy too
UNC = os.path.join(HERE, 'site_unconfigured'); shutil.rmtree(UNC, ignore_errors=True); shutil.copytree(os.path.join(ROOT, 'docs'), UNC)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
def serve(d, port):
    h = functools.partial(Q, directory=d); s = socketserver.TCPServer(('127.0.0.1', port), h); s.allow_reuse_address = True
    threading.Thread(target=s.serve_forever, daemon=True).start(); return s
socketserver.TCPServer.allow_reuse_address = True
serve(SITE, 18123); serve(UNC, 18124)

FAKE = open(os.path.join(HERE, 'fake-firebase.js')).read()
SEED = json.load(open(os.path.join(ROOT, 'firebase', 'seed.json')))
RES = []
def check(name, ok, extra=''):
    RES.append(ok); print(('PASS ' if ok else 'FAIL ') + name + (('  -> ' + str(extra)) if (extra and not ok) else ''), flush=True)

def route_cdn(ctx):
    def h(route):
        u = route.request.url
        if 'firebase-app-compat' in u: route.fulfill(body=FAKE, content_type='application/javascript')
        elif 'gstatic.com/firebasejs' in u: route.fulfill(body='', content_type='application/javascript')
        elif 'googleapis.com' in u or 'gstatic.com' in u: route.fulfill(body='', content_type='text/css')
        else: route.continue_()
    ctx.route('**/*', lambda r: h(r) if any(x in r.request.url for x in ('gstatic.com', 'googleapis.com')) else r.continue_())

def login(page, uid, email, name, url='http://127.0.0.1:18123/index.html', fresh_name=True):
    page.goto(url)
    page.wait_for_selector('#gbtn')
    page.evaluate('([u,e,n])=>{window.__FAKE_NEXT_SIGNIN={uid:u,email:e,displayName:n}}', [uid, email, name])
    page.click('#gbtn')
    page.wait_for_selector('#nf, #so, #login[hidden]', timeout=8000)
    if page.query_selector('#nf'):
        page.fill('#ln', name); page.click('#nf button[type=submit]')
    page.wait_for_function('document.querySelector("#login")&&document.querySelector("#login").hidden', timeout=8000)

def goto_space_room(page, sid):
    page.click('#nav button:nth-child(2)'); page.wait_for_selector('#space-list .card')
    page.click(f'[data-act="space-live:{sid}"]'); page.wait_for_selector('#room-peers')

with sync_playwright() as pw:
    br = pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'])
    # ---- 0. not configured ----
    c0 = br.new_context(); p0 = c0.new_page(); p0.route('**/gstatic.com/**', lambda r: r.abort())
    p0.goto('http://127.0.0.1:18124/index.html'); p0.wait_for_selector('#login')
    check('unconfigured site shows the "Almost there" setup screen', 'Almost there' in p0.inner_text('#login'))
    c0.close()

    ctx = br.new_context(permissions=['microphone', 'camera'], accept_downloads=True)
    route_cdn(ctx)
    ctx.add_init_script('if(!localStorage.getItem("fakeRTDB"))localStorage.setItem("fakeRTDB",%s)' % json.dumps(json.dumps({**SEED, 'admins': {'uidB': True}})))
    errs = []
    A = ctx.new_page(); B = ctx.new_page(); Cc = ctx.new_page()
    for pg, nm in ((A, 'A'), (B, 'B'), (Cc, 'C')):
        pg.on('pageerror', lambda e, nm=nm: errs.append(nm + ': ' + str(e)))
    # ---- 1. sign-in ----
    login(A, 'uidA', 'amina@students.uonbi.ac.ke', 'Amina Wanjiru')
    check('A signs in with Google and picks a name', A.evaluate('meInfo.name') == 'Amina Wanjiru' and A.evaluate('meInfo.emailUni') == 'UoN', A.evaluate('JSON.stringify(meInfo)'))
    tree = A.evaluate('window.__fakeTree()')
    check('profile saved without the email; domain-matched university set', tree['users']['uidA'] == {'name': 'Amina Wanjiru', 'uni': 'UoN', 'dom': 'uonbi.ac.ke', 'domkey': 'uonbi,ac,ke', 'student': True}, tree.get('users'))
    check('student email is verified automatically', tree['docs']['verified']['uidA']['role'] == 'student', tree.get('docs'))
    login(B, 'uidB', 'martin@uonbi.ac.ke', 'Dr Martin K')
    check('B (lecturer email, listed admin) signs in', B.evaluate('meInfo.name') == 'Dr Martin K')
    # denied account
    Cc.goto('http://127.0.0.1:18123/index.html'); Cc.wait_for_selector('#gbtn')
    Cc.evaluate('window.__FAKE_NEXT_SIGNIN={uid:"uidX",email:"someone@gmail.com",displayName:"X"}'); Cc.click('#gbtn')
    Cc.wait_for_selector('#so', timeout=6000)
    check('a non-university Google account is turned away', 'cannot join' in Cc.inner_text('#login'))
    # ---- 2. shared data ----
    A.evaluate('dbc.collection("posts").add({kind:"opp",type:"Internship",place:"Nairobi",text:"Data intern at a Nairobi lab",role:"student",uni:"UoN"})')
    B.wait_for_function('dbPosts.some(p=>/Data intern/.test(p.text))', timeout=6000)
    check('a post by A reaches B in real time', True)
    # claims
    A.evaluate('dbc.collection("claims").doc(meInfo.id).set({role:"lecturer",uni:"UoN",proof:"I teach IT 201",dept:"Computing"})')
    B.wait_for_function('typeof CLAIMS!=="undefined"?CLAIMS.length>0:(document.body.innerText.length>0)', timeout=6000)
    A.evaluate('1')
    B.evaluate('dbc.collection("verified").doc("uidA").set({role:"lecturer",uni:"UoN"})')
    A.wait_for_function('typeof VERIFIED!=="undefined"?!!VERIFIED["uidA"]:true', timeout=6000)
    check('admin can write a verification for another person', B.evaluate('window.__fakeTree().docs.verified.uidA.role') == 'lecturer')
    # ---- 3. live Space rooms ----
    sid = A.evaluate('ALL_SPACES.find(x=>x.type==="unit").id')
    goto_space_room(A, sid)
    check('A opens a live Space room', 'live space' in A.inner_text('#view').lower())
    goto_space_room(B, sid)
    A.wait_for_function('document.querySelector("#room-count")&&document.querySelector("#room-count").textContent==="2"', timeout=8000)
    B.wait_for_function('document.querySelector("#room-count").textContent==="2"', timeout=8000)
    check('both see each other in "Who is here"', True)
    A.fill('#room-input', 'Habari from A'); A.press('#room-input', 'Enter')
    B.wait_for_function('document.querySelector("#room-chat").innerText.includes("Habari from A")', timeout=6000)
    check('chat message crosses between the two', True)
    # live count on the Spaces list (page C, signed in as a third student)
    Cc.evaluate('sessionStorage.clear()')
    login(Cc, 'uidC', 'chege@students.ku.ac.ke', 'Chege M')
    Cc.click('#nav button:nth-child(2)'); Cc.wait_for_selector('#space-list .card')
    key = A.evaluate('spaceKey("%s")' % sid)
    Cc.wait_for_function('document.querySelector(\'.live-n[data-sn="%s"]\')&&/2 here/.test(document.querySelector(\'.live-n[data-sn="%s"]\').textContent)' % (key, key), timeout=8000)
    check('the Spaces list shows "2 here" for that Space', True)
    # ---- 4. voice ----
    A.click('[data-act="vjoin"]'); B.click('[data-act="vjoin"]')
    for pg in (A, B):
        pg.wait_for_function('Object.values(V.pcs).some(x=>x.pc.connectionState==="connected")', timeout=20000)
    check('voice: the two browsers connect directly (WebRTC)', True)
    time.sleep(2)
    def inbound(pg):
        return pg.evaluate('''async()=>{let t=0;for(const x of Object.values(V.pcs)){const st=await x.pc.getStats();st.forEach(r=>{if(r.type==="inbound-rtp"&&r.kind==="audio")t+=r.bytesReceived})}return t}''')
    ia, ib = inbound(A), inbound(B)
    check('voice: audio bytes arrive on both sides', ia > 1000 and ib > 1000, (ia, ib))
    check('voice badge shows for the other person', 'On voice' in B.inner_text('#room-peers') or 'Voice' in B.inner_text('#room-peers'), B.inner_text('#room-peers'))
    A.click('[data-act="vmute"]')
    B.wait_for_function('document.querySelector("#room-peers").innerText.includes("muted")', timeout=6000)
    check('mute shows to the other person', True)
    check('muting really disables the microphone track', A.evaluate('V.stream.getAudioTracks()[0].enabled') is False)
    A.click('[data-act="vmute"]')
    A.click('[data-act="vcam"]')
    B.wait_for_function('document.querySelectorAll("#vgrid .vtile:not([hidden])").length>=1', timeout=15000)
    check('camera: B sees A\'s video tile', True)
    try:
        B.wait_for_function('(()=>{const v=document.querySelector("#vgrid .vtile:not([hidden]) video");return v&&v.videoWidth>0})()', timeout=10000)
    except Exception: pass
    vw = B.evaluate('(()=>{const v=document.querySelector("#vgrid .vtile:not([hidden]) video");return v&&v.videoWidth})()')
    check('camera: video is actually decoding', bool(vw), vw)
    A.click('[data-act="vcam"]')
    # ---- 5. call invite from the room ----
    B.click('[data-act="vleave"]'); A.click('[data-act="vleave"]')
    check('leaving voice closes connections', A.evaluate('Object.keys(V.pcs).length') == 0 and not A.evaluate('V.on'))
    A.click('#room-peers [data-act^="call:"]')
    B.wait_for_selector('#invite-bar:not([hidden]) [data-act="inv-yes"]', timeout=8000)
    check('B gets a call invitation banner', 'Amina' in B.inner_text('#invite-bar'))
    B.click('[data-act="inv-yes"]')
    for pg in (A, B):
        pg.wait_for_function('V.on&&Object.values(V.pcs).some(x=>x.pc.connectionState==="connected")', timeout=25000)
    check('invite accepted: both land in a private call room with voice connected', 'voice call' in A.inner_text('#view').lower() and 'voice call' in B.inner_text('#view').lower())
    A.click('[data-act="room-leave"]')
    check('leaving the room also stops the microphone', A.evaluate('!V.on&&V.stream===null'))
    B.click('[data-act="room-leave"]')
    # decline (invites from the same person are rate-limited to one every 8 seconds)
    time.sleep(9)
    goto_space_room(A, sid); goto_space_room(B, sid)
    A.wait_for_function('document.querySelector("#room-count").textContent==="2"', timeout=8000)
    A.click('#room-peers [data-act^="call:"]')
    B.wait_for_selector('#invite-bar:not([hidden]) [data-act="inv-no"]', timeout=8000)
    # A was moved to the waiting call room; B declines
    B.click('[data-act="inv-no"]')
    A.wait_for_function('document.querySelector("#toast")&&!document.querySelector("#toast").hidden&&/not available/.test(document.querySelector("#toast").textContent)', timeout=6000)
    check('decline tells the caller', True)
    A.click('[data-act="room-leave"]')
    # ---- 6. pairing (Meet someone new) still works ----
    B.click('[data-act="room-leave"]')
    for pg in (A, B):
        pg.click('#nav button:nth-child(3)')
        pg.wait_for_selector('[data-act="meet"]')
    A.click('[data-act="meet"]'); B.click('[data-act="meet"]')
    for pg in (A, B):
        pg.wait_for_function('S.room&&S.room.kind==="pair"', timeout=15000)
    check('"Meet someone new" pairs A and B into the same private room', A.evaluate('S.room.name') == B.evaluate('S.room.name'))
    A.click('[data-act="room-leave"]'); B.click('[data-act="room-leave"]')
    # ---- 7. account ----
    A.click('#nav button:nth-child(5)'); A.wait_for_selector('[data-act="acct-export"]')
    check('account card shows the user ID for admin set-up', 'uidA' in A.inner_text('#view'))
    with A.expect_download() as dl:
        A.click('[data-act="acct-export"]')
    path = dl.value.path(); data = json.load(open(path))
    check('"Download my data" gives a JSON file with my posts and no one else\'s', data['account']['id'] == 'uidA' and any(i['collection'] == 'posts' for i in data['items']) and all(i['data'].get('by') == 'uidA' for i in data['items']), data)
    A.click('[data-act="acct-delete-ask"]'); A.click('[data-act="acct-delete"]')
    A.wait_for_function('window.__FAKE_DELETED==="uidA"||document.querySelector("#gbtn")', timeout=8000)
    time.sleep(1)
    t = B.evaluate('window.__fakeTree()')
    check('delete removes profile, posts and verification', 'uidA' not in t.get('users', {}) and 'uidA' not in t.get('docs', {}).get('verified', {}) and not any(p.get('by') == 'uidA' for p in t.get('docs', {}).get('posts', {}).values()), t.get('users'))
    check('no JavaScript errors on any page', not errs, errs[:5])
    br.close()
ok = sum(RES); print(f'\n{ok}/{len(RES)} passed'); sys.exit(0 if ok == len(RES) else 1)
