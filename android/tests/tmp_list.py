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

serve(8097); serve(8098, far=True); boot(); root(); adb("uninstall", PKG, want=False); adb("install", APK); net(True); adb("reverse", "tcp:8098", "tcp:8098")
sh("wm user-rotation lock 0"); sh(f"am start -n {PKG}/.MainActivity"); text("Naslov strežnika", 60); field(); sh("input text 127.0.0.1"); press("Naprej"); text("Izberi PIN"); pin("2580"); text("Ponovi PIN"); pin("2580"); loaded(0, "page"); time.sleep(4)
if see("Cancel"): press("Cancel")
def trial(what):
    b = see("first"); print("TRY", what, b and b["b"], state()); d = len(S.ev); sh("logcat -c")
    if b: x0, y0, x1, y1 = b["b"]; sh(f"input tap {(x0 + x1) // 2} {(y0 + y1) // 2}")
    time.sleep(3); print("NODES", [(n["t"], n["p"]) for n in nodes() if n["t"]][:14]); print("EV", S.ev[d:][:4]); print(sh("dumpsys window windows | grep -E '^  Window #' | head -12", want=False)); print(sh("logcat -d | grep -iE 'chromium|webview|BadToken|SelectPopup|AndroidRuntime' | grep -v nativeloader | tail -15", want=False)); shot("list-" + what)
    print("ALL", re.findall(r'text="(first|second|third)"[^>]*?package="([^"]*)"', adb("exec-out", "uiautomator dump --windows /dev/tty", want=False)))
    sh("input tap 1500 900"); time.sleep(1)
trial("free"); trial("free2"); print(sh(f"dpm set-device-owner {PKG}/.Admin")); until(lambda: state() == "LOCKED", "locked"); time.sleep(3); trial("locked"); trial("locked2")
