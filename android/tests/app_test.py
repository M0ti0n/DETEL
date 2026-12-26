"""The app on an emulator (Android 14), with a small made-up server in place of DETEL. Needs adb, openssl, Python with Pillow, and an emulator with
root (an image without the Play Store). Only for a throwaway emulator: it is restarted, and the app becomes its device owner.
  python3 app_test.py ../app/build/outputs/apk/debug/app-debug.apk"""
import http.server, io, json, os, re, ssl, subprocess, sys, tempfile, threading, time, xml.etree.ElementTree as ET
from PIL import Image, ImageStat
APK, PKG, SHOTS = sys.argv[1], "io.github.m0ti0n.detel", os.environ.get("SHOTS", "shots"); os.makedirs(SHOTS, exist_ok=True); steps = 0

# ---- the made-up server
PAGE = """<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>D</title>
<style>*{touch-action:none}body{margin:0;height:100vh;background:#fff;font:30px sans-serif}a{position:absolute;left:300px;padding:30px;background:#ddd}p{position:absolute;left:900px;top:300px}</style>
<a id=far href="http://localhost:8098/far" style="top:100px">far</a><a id=own href="/file" style="top:300px">own</a><a id=new href="http://localhost:8098/new" target=_blank style="top:500px">new</a><p>Some words to select</p><input id=box style="position:absolute;left:500px;top:560px;width:450px;font:40px sans-serif" oninput="say('typed',{v:this.value})"><select id=sel style="position:absolute;left:500px;top:100px;width:300px;font:40px sans-serif" onchange="say('chosen',{v:this.value})"><option>first<option>second<option>third</select><button id=keep style="position:absolute;left:500px;top:220px;font:40px sans-serif" onclick="keep=true;say('keep')">keep</button><script src="/app.js"></script><img src="/missing.png"><img src="http://localhost:8098/picture.png">
<script>const id=Math.random();const say=(k,d={})=>fetch('/ev',{method:'POST',body:JSON.stringify({k,id,...d})});const n=+(localStorage.n||0);localStorage.n=n+1;
say('load',{n,ua:navigator.userAgent,w:innerWidth,h:innerHeight,dark:matchMedia('(prefers-color-scheme:dark)').matches});addEventListener('resize',()=>say('size',{w:innerWidth,h:innerHeight}));
const P=new Map();let d0=0,big=0,at=0,lost=0;const far=()=>{const[a,b]=[...P.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
var keep=false;addEventListener('beforeunload',e=>{if(keep)e.preventDefault()});
addEventListener('pointerdown',e=>{P.set(e.pointerId,{x:e.clientX,y:e.clientY});if(P.size==1){at=Date.now();lost=0;big=0}if(P.size==2)d0=far();say('down',{x:e.clientX,y:e.clientY,t:e.pointerType})});
addEventListener('pointermove',e=>{if(P.has(e.pointerId)){P.set(e.pointerId,{x:e.clientX,y:e.clientY});if(P.size==2)big=Math.max(big,far()/d0)}});addEventListener('pointercancel',e=>{lost++;P.delete(e.pointerId)});
addEventListener('pointerup',e=>{P.delete(e.pointerId);if(!P.size)say('up',{ms:Date.now()-at,big,lost,chosen:getSelection().toString(),zoom:visualViewport.scale})});
fetch('http://localhost:8098/data').then(()=>say('leak'),()=>say('blocked'));</script>"""
class Server:
    def __init__(self): self.ev, self.version, self.code, self.js, self.far, self.cookies = [], "0.3.0", 200, 200, [], []
    def of(self, k): return [e for e in self.ev if e["k"] == k]
S = Server()
class H(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def out(self, code, body=b"", kind="text/html", **h):
        self.send_response(code); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body))); self.send_header("Cache-Control", "no-cache")
        for k, v in h.items(): self.send_header(k.replace("_", "-"), v)
        self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        if self.server.far: S.far.append(self.path); return self.out(200, b"far", Access_Control_Allow_Origin="*")
        if self.path == "/api/health": return self.out(200, json.dumps({"ok": True, "version": S.version}).encode(), "application/json")
        if self.path == "/": S.cookies.append(self.headers.get("Cookie", "")); return self.out(S.code, PAGE.encode() if S.code == 200 else b"<h1>Bad Gateway</h1>", **({} if "t=1" in self.headers.get("Cookie", "") else {"Set_Cookie": "t=1; Max-Age=2592000; HttpOnly; Path=/; SameSite=Lax"}))
        if self.path == "/app.js": return self.out(S.js, b"", "text/javascript")
        self.out(404, b"no")
    def do_POST(self):
        S.ev.append(json.loads(self.rfile.read(int(self.headers["Content-Length"])))); self.out(204)
def serve(port, far=False, tls=None):
    s = http.server.ThreadingHTTPServer(("127.0.0.1", port), H); s.far = far
    if tls: s.socket = tls.wrap_socket(s.socket, server_side=True)
    threading.Thread(target=s.serve_forever, daemon=True).start()

# ---- the tablet
def adb(*a, want=True, raw=False, stdin=None, timeout=120):
    r = subprocess.run(["adb", *a], capture_output=True, input=stdin, timeout=timeout)
    if want and r.returncode: raise SystemExit(f"adb {a}: {r.stdout.decode()} {r.stderr.decode()}")
    return r.stdout if raw else (r.stdout + r.stderr).decode(errors="replace").strip()
def sh(c, **k): return adb("shell", c, **k)
def until(f, what, s=30):
    t = time.time() + s
    while True:
        v = f()
        if v: return v
        if time.time() > t: shot("failed"); print(sh("logcat -d -t 400 | grep -iE 'DETEL|chromium|FATAL' | grep -vE 'AppsFilter|nativeloader' | tail -30", want=False)); print("EVENTS", S.ev[-12:]); print("SCREEN", [n["t"] for n in nodes()]); raise SystemExit(f"NOT IN {s} s: {what}")
        time.sleep(0.4)
def shot(name): open(f"{SHOTS}/{name}.png", "wb").write(adb("exec-out", "screencap", "-p", raw=True))
def nodes():
    x = adb("exec-out", "uiautomator dump /dev/tty", want=False); i, j = x.find("<?xml"), x.find("</hierarchy>")
    if i < 0 or j < 0: return []
    l = [{"t": n.get("text") or "", "d": n.get("content-desc") or "", "p": n.get("package"), "c": n.get("class"), "on": n.get("enabled") == "true", "sel": n.get("selected") == "true", "b": tuple(map(int, re.findall(r"-?\d+", n.get("bounds"))))} for n in ET.fromstring(x[i:j + 12]).iter("node")]
    g = next((n for n in l if n["t"] == "Got it"), None)   # Android says once how to leave a full screen, sooner or later
    if g: sh(f"input tap {(g['b'][0] + g['b'][2]) // 2} {(g['b'][1] + g['b'][3]) // 2}"); time.sleep(1); return []
    return l
def see(s, only=False): return next((n for n in nodes() if (s == n["t"] or s == n["d"]) or not only and s in n["t"]), None)
def text(s, t=30): return until(lambda: see(s), f"»{s}« on the screen", t)
def press(s, only=True):
    n = until(lambda: see(s, only), f"»{s}« to press"); x0, y0, x1, y1 = n["b"]
    if y1 > HIGH[0] - 4: sh(f"input swipe 900 800 900 300 300"); time.sleep(1); x0, y0, x1, y1 = see(s, only)["b"]
    sh(f"input tap {(x0 + x1) // 2} {(y0 + y1) // 2}")
HIGH = [1080]
def field(): x0, y0, x1, y1 = until(lambda: next((n for n in nodes() if n["c"] == "android.widget.EditText"), None), "the field for the address")["b"]; sh(f"input tap {(x0 + x1) // 2} {(y0 + y1) // 2}"); time.sleep(1)
def ok(s): global steps; steps += 1; print("ok ", s, flush=True)
def net(on): adb(*(["reverse", "tcp:8097", "tcp:8097"] if on else ["reverse", "--remove", "tcp:8097"]), want=on)
def start(**x): sh("am start -a android.intent.action.MAIN -c android.intent.category.HOME " + " ".join(f"--ei {k} {v}" for k, v in x.items()))
def again(**x): sh(f"am force-stop {PKG}"); time.sleep(1); start(**x)
def loads(): return len(S.of("load"))
def loaded(n, what, s=40): until(lambda: loads() > n, what, s)
def front(): return PKG in sh("dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity'", want=False)
def boot():
    adb("wait-for-device", timeout=300); until(lambda: sh("getprop sys.boot_completed", want=False) == "1", "Android has started", 300)
def root():
    adb("root"); time.sleep(3); adb("wait-for-device"); until(lambda: sh("id -u", want=False) == "0", "root")
def finger():
    """The touch screen itself: `input` is too slow for seven taps and has one finger only. Its numbers go from 0 to 32767."""
    x = sh("getevent -p"); d = [b for b in x.split("add device ")[1:] if "virtio_input_multi_touch_1\"" in b] or [b for b in x.split("add device ")[1:] if "0035" in b]
    return re.search(r"(/dev/input/event\d+)", d[0]).group(1)
def raw(moves):
    """moves: (slot, x, y) down or moved, (slot,) up, a number: seconds."""
    d, out, w, h = finger(), [], 1920, 1080; down = set(); e = lambda t, c, v: out.append(f"sendevent {d} {t} {c} {v}")
    for m in moves:
        if isinstance(m, (int, float)): out.append(f"sleep {m}"); continue
        e(3, 47, m[0])
        if len(m) == 1: e(3, 57, -1); down.discard(m[0])
        else:
            if m[0] not in down: e(3, 57, m[0] + 100)
            down.add(m[0]); e(3, 53, m[1] * 32767 // w); e(3, 54, m[2] * 32767 // h); e(3, 58, 1024)
        e(0, 0, 0)
    adb("shell", stdin=("\n".join(out) + "\nexit\n").encode())
def corner(): raw([x for _ in range(7) for x in ((0, 30, 1050), 0.05, (0,), 0.05)])
def pin(p):
    for c in p: press(c)
    press("V redu")
def dark():
    return sum(ImageStat.Stat(Image.open(io.BytesIO(adb("exec-out", "screencap", "-p", raw=True))).convert("RGB")).mean) < 3
def lit(): return re.findall(r"(?:mScreenBrightnessOverrideFromWindowManager|BrightnessOverrideFromWindow\w*|mScreenBrightnessOverride)\s*=\s*([\w.\-]+)", sh("dumpsys power; dumpsys display", want=False))
def locked(): return bool(re.search(r"(?:isKeyguardShowing|mKeyguardShowing|KeyguardShowing)=true", sh("dumpsys activity activities; dumpsys window", want=False)))
def state(): return (re.search(r"mLockTaskModeState=(\w+)", sh("dumpsys activity activities")) or [0, "?"])[1]
def ready(): return not see("DETEL se ne odziva") and not see("Odpiram DETEL")

serve(8097); serve(8098, far=True)
boot(); root(); adb("uninstall", PKG, want=False)
for s in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"): sh(f"settings put global {s} 0")
sh("settings put system accelerometer_rotation 0; settings put system user_rotation 0"); size = re.findall(r"\d+x\d+", sh("wm size"))[-1]; assert size == "1920x1080", size
print("Android", sh("getprop ro.build.version.release"), sh("dumpsys package com.google.android.webview | grep -m1 versionName", want=False)); adb("install", APK); net(True); adb("reverse", "tcp:8098", "tcp:8098")

# ---- 1. the first start
sh(f"am start -n {PKG}/.MainActivity"); text("Naslov strežnika", 60); shot("01-address"); press("Naprej"); text("Ta naslov ni pravilen"); field(); sh("input text 127.0.0.1"); time.sleep(1); shot("02-keyboard"); press("Preizkusi povezavo"); text("Povezava dela. DETEL 0.3.0"); assert see("http://127.0.0.1:8097"); assert not loads()
press("Naprej"); text("Izberi PIN"); shot("03-pin"); pin("12"); text("PIN ima vsaj 4 številke."); pin("2580"); text("Ponovi PIN"); pin("2581"); text("PIN ni enak. Izberi ga znova."); pin("2580"); text("Ponovi PIN"); pin("2580"); loaded(0, "the page opens after the first settings")
until(lambda: any(n["p"] != PKG and "DETEL" in n["t"] for n in nodes()), "Android asks whether DETEL is the Home app"); shot("04-home"); press("DETEL"); b = until(lambda: next((n for n in nodes() if n["p"] != PKG and n["on"] and re.fullmatch(r"(?i)set as default", n["t"])), None), "its button")["b"]; sh(f"input tap {(b[0] + b[2]) // 2} {(b[1] + b[3]) // 2}")
until(lambda: PKG in sh("cmd role get-role-holders android.app.role.HOME"), "DETEL is the Home app"); until(front, "DETEL is in front again"); l = S.of("load")[0]; assert l["ua"].endswith(" DETEL-Android/0.1.0") and "Chrome/" in l["ua"], l; ok("the first start asks for the address and a PIN, opens the page, and becomes the Home app")

# ---- 2. what the page keeps
n = loads(); time.sleep(8); again(); loaded(n, "the page after a restart"); l = S.of("load")[-1]; assert l["n"] >= 1 and "t=1" in S.cookies[-1], (l, S.cookies); assert (l["w"], l["h"]) == (1920, 1080), l; ok("a cookie and a localStorage value are there after a restart; the page has the whole screen")

# ---- 3. and 4. the server is not there
net(False); n = loads(); again(); text("DETEL se ne odziva"); assert see("http://127.0.0.1:8097 · "); shot("05-wait"); time.sleep(5); assert loads() == n; net(True); loaded(n, "the page opens by itself when the server is there", 15); until(ready, "the page is not covered"); ok("no server: the page says so, and DETEL opens without a touch when it comes")
S.code = 502; n = loads(); again(); text("Strežnik javlja napako 502"); S.code = 200; loaded(n, "the page after a 502", 20); until(ready, "the page is not covered"); time.sleep(2); assert ready(); ok("a 502 counts as no server; a picture that is missing does not")

S.js = 503; again(); text("Strežnik javlja napako 503"); time.sleep(4); assert see("DETEL se ne odziva"); S.js = 200; until(ready, "the page when its script is there", 30); time.sleep(2); assert ready(); ok("a page without its script would stay empty: it is loaded again")

# ---- 5. nothing else opens
until(lambda: S.of("blocked"), "a call to another address is stopped"); n = loads()
for y in (140, 340, 540): sh(f"input tap 340 {y}"); time.sleep(1.5)
assert not S.far and not S.of("leak") and loads() == n and front(), (S.far, loads(), n); d = len(S.of("down")); sh("input tap 1200 800"); until(lambda: len(S.of("down")) > d, "the page is still there"); ok("links, pictures and calls to another address do not open")
for k in ("BACK", "BACK"): sh(f"input keyevent {k}")
time.sleep(1); assert front() and loads() == n and ready(); ok("Back does nothing")

# ---- fingers
raw([(0, 1000, 320), 2, (0,)]); u = until(lambda: next((e for e in S.of("up") if e["ms"] > 1500), None), "a finger held for two seconds"); assert not u["lost"] and not u["chosen"], u; shot("06-held")
raw([(0, 900, 700), (1, 1000, 700), *[z for i in range(12) for z in ((0, 900 - 30 * i, 700), (1, 1000 + 30 * i, 700), 0.02)], (0,), (1,)]); u = until(lambda: next((e for e in S.of("up") if e["big"] > 3), None), "two fingers"); assert not u["lost"] and u["zoom"] == 1, u; ok("a held finger and two fingers reach the page, nothing is selected or zoomed")

# ---- pasting into a field, such as a key: the menu over it is a window of its own
def menu(s):
    x = adb("exec-out", "uiautomator dump --windows /dev/tty", want=False); m = re.search(rf'text="{s}"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', x); return m and tuple(map(int, m.groups()))
def choose(s): b = until(lambda: menu(s), f"»{s}« in the menu over the field"); sh(f"input tap {(b[0] + b[2]) // 2} {(b[1] + b[3]) // 2}")
typed = lambda v: until(lambda: S.of("typed") and S.of("typed")[-1]["v"] == v, f"the field holds »{v}«")
sh("input tap 900 585"); time.sleep(2); sh("input text key4711"); typed("key4711"); raw([(0, 550, 585), 1.2, (0,)]); time.sleep(1); shot("06b-menu"); choose("Cut"); typed(""); raw([(0, 600, 585), 1.2, (0,)]); time.sleep(1); shot("06c-paste"); choose("Paste"); typed("key4711"); sh("input keyevent BACK"); time.sleep(2); assert front() and loads() == n; ok("text can be cut and pasted in a field, with a held finger")

# ---- 6. turning
sh("wm user-rotation lock 1"); until(lambda: S.of("size") and S.of("size")[-1]["w"] == 1080 and S.of("size")[-1]["h"] == 1920, "the page is upright"); shot("07-upright"); sh("wm user-rotation lock 0"); until(lambda: S.of("size")[-1]["w"] == 1920, "and lies again"); time.sleep(1); assert loads() == n; ok("turning the tablet does not load the page again")

# ---- 7. and 8. dimmed, and a new version
before = lit(); start(dimMs=5000, lookMs=2000); until(dark, "the screen is dimmed", 20); print("   brightness", before, "->", lit()); d = len(S.of("down")); sh("input tap 1200 800"); until(lambda: not dark(), "a touch wakes it"); time.sleep(1); assert len(S.of("down")) == d, "the first touch reached the page"; sh("input tap 1200 800"); until(lambda: len(S.of("down")) == d + 1, "the second one does"); ok("the first touch on a dimmed screen does not reach the page")
start(dimMs=0, lookMs=2000); n = loads(); S.version = "0.3.1"; time.sleep(8); assert loads() == n; start(dimMs=3000, lookMs=2000); loaded(n, "the new version is loaded when dimmed", 30); time.sleep(6); assert loads() == n + 1 and dark(), loads(); sh("input tap 1200 800"); start(dimMs=0); time.sleep(1); ok("a new version is loaded while dimmed, once, and never while in use")

n = loads(); S.version = "0.3.2"; start(dimMs=0, lookMs=2000, awayMs=4000); loaded(n, "the new version, when the screen is never dimmed", 30); time.sleep(5); assert loads() == n + 1; ok("never dimmed: a new version is loaded when nobody touched the tablet for a while")
start(dimMs=0, awayMs=1800000); time.sleep(1); sh("input tap 540 250"); until(lambda: S.of("keep"), "something that is not saved"); n = loads(); S.version = "0.3.3"; start(dimMs=3000, lookMs=2000); until(dark, "dimmed", 20); time.sleep(9); assert loads() == n; sh("input tap 1200 800"); until(lambda: not dark(), "awake"); start(dimMs=0); time.sleep(1); assert ready(); d = len(S.of("down")); sh("input tap 1200 800"); until(lambda: len(S.of("down")) == d + 1, "the page is still the same"); ok("what is not saved on the page stops the new version, and the page stays usable")
corner(); text("Vpiši PIN"); pin("2580"); text("Nastavitve tablice"); assert not see("Odpri DETEL, ko se tablica vklopi"); press("Znova naloži DETEL"); loaded(n, "loaded again although something was not saved"); until(ready, "the page"); ok("loading it again from the settings goes through")

# ---- 9. the PIN, and the settings behind it
d = len(S.of("down")); corner(); text("Vpiši PIN"); assert len(S.of("down")) == d + 7; shot("08-ask-pin")
for i in range(4): pin("1111"); text("PIN ni pravilen.")
pin("1111"); text("Preveč napačnih poskusov."); t = time.time(); again(dimMs=0); n = loads(); until(ready, "the page"); time.sleep(3); corner(); text("Vpiši PIN"); pin("2580"); text("Preveč napačnih poskusov."); assert time.time() - t < 55; time.sleep(max(0, 62 - (time.time() - t))); pin("2580"); text("Nastavitve tablice"); shot("09-settings"); ok("five wrong PINs: a minute of waiting, also after a restart")
assert see("Aplikacija 0.1.0 · DETEL 0.3.3 · Android 14 · WebView ") and not see("Odstrani zaklep tablice") and see("30 min")["sel"]; press("15 min"); until(lambda: see("15 min")["sel"] and not see("30 min")["sel"], "another time"); n = loads(); press("Znova naloži DETEL"); loaded(n, "loaded again"); until(ready, "the page")
def settings(): corner(); text("Vpiši PIN"); pin("2580"); text("Nastavitve tablice")
settings(); assert see("15 min")["sel"]; n = loads(); press("Izhod v Android"); until(lambda: not front(), "Android's own Home app"); shot("10-android"); sh("input keyevent HOME"); until(front, "the Home button goes back to DETEL"); settings(); press("Nastavitve Wi-Fi"); until(lambda: not front(), "the Wi-Fi settings"); sh("input keyevent BACK"); until(front, "back in DETEL"); assert loads() == n and ready(); ok("the settings: dimming, loading again, out to Android and back without loading the page")
S.ev.clear(); sh("pkill -f sandboxed_process", want=False); loaded(0, "a new web view after the old one died"); until(ready, "the page"); assert front(); ok("when the web view dies, a new one opens DETEL again")

# ---- HTTPS with the server's own CA
T = tempfile.mkdtemp(); run = lambda c: subprocess.run(c, shell=True, check=True, cwd=T, capture_output=True, text=True).stdout.strip()
run('openssl req -x509 -newkey rsa:2048 -nodes -days 30 -keyout ca.key -out ca.crt -subj "/CN=Test CA" -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign,cRLSign'); run('openssl req -newkey rsa:2048 -nodes -keyout s.key -out s.csr -subj "/CN=127.0.0.1"')
open(f"{T}/e", "w").write("subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n"); run("openssl x509 -req -in s.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 30 -extfile e -out s.crt"); c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain(f"{T}/s.crt", f"{T}/s.key"); serve(8445, tls=c); adb("reverse", "tcp:8445", "tcp:8445")
def address(a): settings(); press("Spremeni"); field(); sh("input keyevent MOVE_END; input keyevent " + " ".join(["DEL"] * 40)); sh(f"input text {a}"); time.sleep(1); press("Shrani"); text("Nastavitve tablice"); press("Nazaj v DETEL")
n = loads(); address("https://127.0.0.1"); text("Certifikat strežnika ni veljaven"); shot("11-certificate"); time.sleep(5); assert loads() == n
D = "/data/misc/user/0/cacerts-added"; name = run("openssl x509 -subject_hash_old -noout -in ca.crt") + ".0"; adb("push", f"{T}/ca.crt", f"/data/local/tmp/{name}"); sh(f"mkdir -p {D}; cp /data/local/tmp/{name} {D}/{name}; chown -R system:system {D}; chmod 755 {D}; chmod 644 {D}/{name}; restorecon -R {D}"); again(dimMs=0); loaded(n, "HTTPS with the CA installed on the tablet", 40); until(ready, "the page"); ok("HTTPS: a certificate nobody knows is refused, that of a CA installed on the tablet is accepted")
n = loads(); address("http://127.0.0.1:8097"); loaded(n, "HTTP again")

# ---- 10. device owner
print("  ", sh(f"dpm set-device-owner {PKG}/.Admin")); until(lambda: state() == "LOCKED", "locked"); sh("input keyevent HOME"); sh("am start -a android.settings.SETTINGS", want=False); time.sleep(2); assert front(); n = loads()
net(False); adb("reboot"); time.sleep(15); boot(); text("DETEL se ne odziva", 120); assert front(); shot("12-after-boot"); n = loads(); net(True); loaded(n, "DETEL after a restart, without a touch", 30); root(); net(True); adb("reverse", "tcp:8445", "tcp:8445"); assert front() and state() == "LOCKED", state(); until(lambda: not locked(), "no lock screen"); until(ready, "the page"); shot("13-page-after-boot")
p = sh("dumpsys device_policy"); assert "type: 2, windowStart: 60, windowEnd: 300" in p, re.findall(r"(?i).*update.*", p); ok("device owner: after a restart DETEL is in front and locked without a touch, also when the server comes later")
sh("input tap 640 125"); choose("second"); until(lambda: S.of("chosen") and S.of("chosen")[-1]["v"] == "second", "a choice from a list, while locked"); ok("a list to choose from opens above the locked page")
settings(); assert see("Odstrani zaklep tablice"); shot("14-settings-owner"); press("Nazaj v DETEL")
for way in ("Izhod v Android", "Nastavitve Wi-Fi") * 4:   # several times: Android does not always do it in the same order
    settings(); press(way); until(lambda: not front() and state() == "NONE", "out of the lock"); time.sleep(6); assert not front() and state() == "NONE", way
    if locked(): print("   a lock screen after", way); sh("wm dismiss-keyguard"); time.sleep(1)
    sh("input keyevent HOME"); until(lambda: front() and state() == "LOCKED", "locked again"); time.sleep(1)
ok("only the PIN leads out, and the Home button locks again")
print("   accounts may be added:", "no_modify_accounts" not in sh("dumpsys user")); print("   pm clear:", sh(f"pm clear {PKG}", want=False)[:200]); print("   uninstall as owner:", adb("uninstall", PKG, want=False)[:200]); print("   install -r:", adb("install", "-r", APK)); time.sleep(3); start(); until(lambda: front() and state() == "LOCKED", "updated and locked", 60); ok("an update with adb install -r keeps the lock and the settings")
until(ready, "the page after the update"); print("  ", sh(f"am broadcast -n {PKG}/.ForgetPin")); text("Izberi PIN"); pin("1357"); text("Ponovi PIN"); pin("1357"); until(lambda: not see("Ponovi PIN"), "the new PIN is kept"); corner(); text("Vpiši PIN"); pin("1357"); text("Nastavitve tablice"); ok("a forgotten PIN is taken away with ADB, everything else stays")
press("Odstrani zaklep tablice"); press("Res odstranim zaklep? Pritisni še enkrat"); text("Zaklep je odstranjen"); assert state() == "NONE" and "no owners" in sh("dpm list-owners").lower(), sh("dpm list-owners"); assert "Success" in adb("uninstall", PKG); ok("the lock can be taken off again, and then the app too, without a factory reset")
print(f"\n{steps} steps passed")
