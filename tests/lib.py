"""Shared by the suites: checks that go on after a failure, a client for DETEL, a KOS and a GNEZDO that can be told to misbehave, a cable that can be
pulled out, and the tablets. A suite prints one line for each check, "ok  what" or "FAIL what | why"; all.py collects them."""
import unicodedata, contextlib, http.cookiejar, json, os, random, re, select, socket, subprocess, sys, threading, time, traceback, urllib.error, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = os.environ.get("DETEL_URL", "http://127.0.0.1:8097"); DSN = os.environ.get("DETEL_DB", ""); LONG = bool(os.environ.get("LONG")); SEED = int(os.environ.get("SEED") or 7)
DATA = os.environ.get("DATA", "/tmp/detel-test"); SHOTS = os.environ.get("SHOTS") or os.path.join(ROOT, "tests", "report", "shots"); os.makedirs(SHOTS, exist_ok=True)
q_ = urllib.parse.quote

# ---- checks ----------------------------------------------------------------------------------------------------------
_n = {"ok": 0, "bad": 0}
def check(what, good, why=""):
    if good: _n["ok"] += 1; print("ok  " + what, flush=True)
    else: _n["bad"] += 1; print("FAIL " + what + " | " + (why if isinstance(why, str) else json.dumps(why, ensure_ascii=False, default=str)).replace("\n", " ")[:1500], flush=True)
    return bool(good)
def same(what, got, want): return check(what, got == want, f"got {json.dumps(got, ensure_ascii=False, default=str)[:500]}, expected {json.dumps(want, ensure_ascii=False, default=str)[:500]}")
def near(what, got, want, tol): return check(what, got is not None and abs(got - want) <= tol, f"got {got}, expected {want} ± {tol}")
def note(what): print("note " + what.replace("\n", " "), flush=True)   # shown in the report, neither good nor bad
_shot = []
def section(name, page=None):
    """with section("..."): an error in it is one failed check with a picture; the suite goes on"""
    class S:
        def __enter__(s): print(f"## {name}", flush=True)
        def __exit__(s, t, e, tb):
            if e is None or isinstance(e, (KeyboardInterrupt, SystemExit)): return False
            at = traceback.extract_tb(tb); at = next((f for f in reversed(at) if "/tests/" in f.filename and not f.filename.endswith("lib.py")), at[-1]); pic = ""
            with contextlib.suppress(Exception):
                g = page() if callable(page) else page
                if g: _shot.append(1); pic = f"failed-{len(_shot)}"; g.screenshot(path=f"{SHOTS}/{pic}.png"); pic = f" [picture {pic}]"; [g.keyboard.press("Escape") for _ in range(2) if g.locator("dialog[open]").count()]     # the next section starts without the window that was left open
            check(f"{name}: runs to its end", False, f"{t.__name__}: {str(e)[:900]} (line {at.lineno}: {at.line[:200]}){pic}"); return True
    return S()
def finish(): print(f"== {_n['ok']} ok, {_n['bad']} failed", flush=True); sys.exit(1 if _n["bad"] else 0)
def until(f, seconds=30, every=.15):
    """the first true answer of f, or its last one"""
    end = time.time() + seconds
    while True:
        r = f()
        if r or time.time() > end: return r
        time.sleep(every)

# ---- DETEL -----------------------------------------------------------------------------------------------------------
class User:
    def __init__(s, name=None, pw="", url=None):
        s.name, s.url = name, url or URL; s.jar = http.cookiejar.CookieJar(); s.op = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPCookieProcessor(s.jar))
        if name: r = s("POST", "/api/auth/signin", name=name, password=pw); assert r[0] in (200, 204), f"{name} cannot sign in: {r}"
    def raw(s, m, p, body=None, headers=None, timeout=60):
        r = urllib.request.Request(s.url + p, method=m, data=body, headers={"Content-Type": "application/json", **(headers or {})})
        try:
            with s.op.open(r, timeout=timeout) as a: return a.status, a.read()
        except urllib.error.HTTPError as e: return e.code, e.read()
        except urllib.error.URLError as e:   # the server hangs up in the middle of something far too big
            if isinstance(e.reason, (BrokenPipeError, ConnectionResetError)): return 413, b""
            raise
    def __call__(s, m, p, _body=None, **d):
        c, t = s.raw(m, p, json.dumps(d if _body is None else _body).encode() if m in ("POST", "PUT") else None)
        try: return c, json.loads(t) if t else None
        except ValueError: return c, t.decode("utf-8", "replace")
    def do(s, act, **d): return s("POST", "/api/do", act=act, **d)
    def must(s, act, **d): r = s.do(act, **d); assert r[0] == 200, f"{act} {d}: {r}"; return r[1]["id"]
    def undo(s, ev): return s("POST", "/api/undo", event=ev)
    @property
    def st(s): r = s("GET", "/api/state"); assert r[0] < 300, r; return r[1]
    def sheet(s, file, m=None): return next((x for x in s.st["sheets"] if x["file"] == file and m in (None, x["m"])), None)
def is_code(r, status, code=None): return r[0] == status and (code is None or isinstance(r[1], dict) and r[1].get("code") == code)
def sql(q):
    """rows as lists of text, straight from the database of this suite"""
    r = subprocess.run(["psql", DSN, "-qtAX", "-F", "\x1f", "-v", "ON_ERROR_STOP=1", "-c", q], capture_output=True, text=True); assert r.returncode == 0, r.stderr
    return [l.split("\x1f") for l in r.stdout.splitlines()]
def one(q): r = sql(q); return r[0][0] if r else None
def tool(key, name, url=None, **args):
    """a call of an AI agent"""
    c, t = User(url=url).raw("POST", "/mcp", json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}}).encode(), {"Authorization": f"Bearer {key}", "Accept": "application/json, text/event-stream"})
    assert c == 200, (c, t[:200]); j = json.loads(t)["result"]; x = j["content"][0]["text"]
    return ("error", x) if j.get("isError") else json.loads(x)

# ---- KOS and GNEZDO, made up ------------------------------------------------------------------------------------------
class _Http:
    """mode: None as it should be; "500", "html", "cut" (stops in the middle), "slow" (delay seconds first), "empty"; or a function of the call"""
    def __init__(s): s.mode, s.delay, s.calls = None, 8, []
    def serve(s, answer):
        me = s
        class H(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            def log_message(self, *a): pass
            def send(self, code, b, ctype="application/json"):
                try: self.send_response(code); self.send_header("Content-Type", ctype); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
                except OSError: pass
            def any(self):
                n = int(self.headers.get("Content-Length") or 0); raw = self.rfile.read(n) if n else b""; body = json.loads(raw) if raw else {}
                mode = me.mode(self.path, body) if callable(me.mode) else me.mode
                if mode == "slow": time.sleep(me.delay)
                if mode == "500": return self.send(500, b"oops")
                if mode == "html": return self.send(200, b"<html>login</html>", "text/html")
                if mode == "empty": return self.send(200, b"")
                if mode == "cut":
                    with contextlib.suppress(OSError): self.send_response(200); self.send_header("Content-Length", "9999"); self.end_headers(); self.wfile.write(b'{"jsonrpc"'); self.wfile.flush(); self.connection.shutdown(socket.SHUT_RDWR)
                    self.close_connection = True; return
                r = answer(self.command, self.path, self.headers, body); self.send(r[0], json.dumps(r[1]).encode())
            do_GET = do_POST = do_PUT = any
        s.srv = ThreadingHTTPServer(("127.0.0.1", 0), H); s.srv.daemon_threads = True; s.port = s.srv.server_port; s.url = f"http://127.0.0.1:{s.port}"; threading.Thread(target=s.srv.serve_forever, daemon=True).start()
    def away(s): s.srv.shutdown(); s.srv.server_close()

class Kos(_Http):
    """KOS as its MCP connector answers. orders: id -> dict, articles: id -> dict"""
    def __init__(s, key="kos_test"):
        super().__init__(); s.orders, s.articles, s.key = {}, {}, key; s.serve(s.answer)
    def answer(s, m, path, h, b):
        if path != "/mcp": return 404, {}
        if h.get("Authorization") != f"Bearer {s.key}": return 401, {}
        t, a = b["params"]["name"], b["params"]["arguments"]; s.calls.append((t, a))
        if t == "get_order": r = s.orders.get(a["id"])
        elif t == "get_artikel": r = s.articles.get(a["id"])
        else:
            l = [o for o in s.orders.values() if o["number"] and all(w in f"{o['number']} {o['name']} {o['customer']}".lower() for w in a.get("query", "").lower().split())]
            r = {"found": len(l), "orders": [{**{k: o[k] for k in ("id", "number", *(["offer_no"] if o["offer_no"] else []), "name", "customer", "status", "updated", "url")}, "lines": len(o["lines"])} for o in l[a.get("offset", 0):][:a.get("limit", 50)]]}
        res = {"isError": True, "content": [{"type": "text", "text": "Ni najdeno"}]} if r is None else {"content": [{"type": "text", "text": json.dumps(r)}], "isError": False}
        return 200, {"jsonrpc": "2.0", "id": b.get("id", 1), "result": res}
    def art(s, id, no, name="DEL", lines=()): s.articles[id] = {"id": id, "drawing_no": no, "name": name, "url": f"http://kos/#/artikel/{id}", "lines": list(lines)}; return id
    def order(s, id, number, name="NAROČILO", lines=(), sklopi=(), customer="KUPEC", updated="2026-12-01 08:00", offer=""):
        s.orders[id] = {"id": id, "number": number, "offer_no": offer, "name": name, "customer": customer, "status": "potrjeno", "sklopi": list(sklopi), "updated": updated, "url": f"http://kos/#/narocilo/{id}", "lines": list(lines)}; return id
    def line(s, id, qty=1, sklop=None): a = s.articles[id]; return {"pos": "1", "drawing_no": a["drawing_no"], "name": a["name"], "artikel_id": id, "qty": float(qty), **({"sklop": sklop} if sklop else {})}
    def samples(s):
        """the orders of orders.py, which the sample programs and drawings belong to"""
        from orders import DRAWINGS, ORDERS
        no = {d: i + 1 for i, d in enumerate(DRAWINGS)}
        def row(l):
            if l[1] == "sub": return sub(l[0], no[l[2]], l[2], l[3], DRAWINGS[l[2]][0])
            return {k: v for k, v in {"pos": l[0], "type": "material", "qty": float(l[3]), "name": l[2], "mat": "S235JR", "kind": l[1], "length_mm": l[4], "width_mm": l[5]}.items() if v is not None}
        for d, (name, lines) in DRAWINGS.items(): s.art(no[d], d, name, [row(l) for l in lines])
        for i, (n, (name, cust, sk, lines)) in enumerate(ORDERS.items()): s.order(i + 1, n, name, [s.line(no[d], qty, None if k is None else sk[k]) for d, qty, k in lines], sk, cust)
        return s
def plate(pos, t="PL 5", qty=1, a=100, b=50, mat="S235JR"): return {"pos": str(pos), "type": "material", "kind": "B", "name": t, "mat": mat, "qty": float(qty), "length_mm": a, "width_mm": b}
def sub(pos, id, no, qty=1, name="PODSESTAV"): return {"pos": str(pos), "type": "sub-assembly", "qty": float(qty), "drawing_no": no, "name": name, "artikel_id": id}

class Sokol(_Http):
    """SOKOL's search (its docs/SEARCH.md) as far as DETEL uses it, over real folders. roots: name -> (folder, share)"""
    ENDS = {"cad": (".dwg", ".dxf"), "pdf": (".pdf",)}
    def __init__(s, roots): super().__init__(); s.roots, s.asked, s.listing = roots, [], False; s.serve(s.answer)
    def away(s): s.mode = "cut"; super().away()   # also for those whose connection is still open
    def answer(s, m, path, h, b):
        if m != "POST": return 405, {}
        if path == "/api/state": return 200, {"change": 1, "listing": s.listing, "version": "0.3.0"}
        if path != "/api/search" or h.get("Origin"): return 403 if h.get("Origin") else 404, {}
        s.asked.append(b); bare = lambda x: "".join(ch for ch in unicodedata.normalize("NFD", x.lower()) if ch.isalnum()); plain = lambda x: "".join(ch for ch in unicodedata.normalize("NFD", x.lower()) if not unicodedata.combining(ch))
        words = [a or c for a, c in re.findall(r'"([^"]*)"|(\S+)', b.get("q", ""))]; kind, hide = b.get("kind", ""), {"." + x.lstrip(".") for x in b.get("hide", [])}; l = []; hidden = 0
        for i, (root, _) in enumerate(s.roots.values()):
            for d, ds, fs in os.walk(root):
                for n in ds + fs:
                    full = os.path.join(d, n); p = os.path.relpath(full, root).replace(os.sep, "/"); isdir = n in ds; end = os.path.splitext(n)[1].lower()
                    if (kind == "folder") != isdir and kind or kind in s.ENDS and end not in s.ENDS[kind]: continue
                    if not all(plain(w) in plain(p) or any(ch.isdigit() for ch in w) and bare(w) and bare(w) in bare(p) for w in words): continue
                    if end in hide and not isdir: hidden += 1; continue
                    st = os.stat(full); rank = 0 if words and bare("".join(words)) in (bare(n), bare(os.path.splitext(n)[0])) else 1 if all(plain(w) in plain(n) or bare(w) in bare(n) for w in words) else 2
                    l.append(((rank, not isdir, -st.st_mtime), {"f": i, "p": p, **({"d": True} if isdir else {"s": st.st_size, "t": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(st.st_mtime))})}))
        l.sort(key=lambda x: x[0]); return 200, {"found": len(l), "hidden": hidden, "files": 1, "dirs": 1, "change": 1, "listing": s.listing, "ms": 1.0, "folders": [{"name": n, "share": sh} for n, (_, sh) in s.roots.items()], "items": [x for _, x in l[:b.get("limit", 200)]]}

class Gnezdo(_Http):
    """GNEZDO's status API as far as DETEL uses it. known: the programs it sent to machines; state: what it was told last; log: all it was told"""
    def __init__(s, known=()): super().__init__(); s.known, s.state, s.log, s.seconds = set(known), {}, [], None; s.serve(s.answer)
    def answer(s, m, path, h, b):
        key = h.get("X-Api-Key") or (h.get("Authorization") or "")[7:]
        if key not in ("gzcut_test", "gz_test"): return 401, {"message": "no such key"}
        if path == "/api/v1" and m == "GET": return 200, {"app": "GNEZDO", "readOnly": key == "gz_test"}
        if path != "/api/v1/sheets/state" or m != "PUT": return 404, {}
        if key != "gzcut_test": return 403, {"message": "only reads"}
        s.log.append((time.time(), b["file"], b["state"], b.get("by")))
        if b["file"] not in s.known: return 404, {"message": "GNEZDO sent no such program"}
        s.state[b["file"]] = b["state"]; return 200, {"isCut": b["state"] == "cut", "seconds": s.seconds}
    def told(s, file): return s.state.get(file, "waiting")

class Wire:
    """A cable between a tablet and the server. up: off cuts every connection and takes no new one; lag: seconds each way;
    deaf: requests still arrive, their answers do not come back (the worst moment to lose the connection)."""
    def __init__(s, to):
        s.to, s.up, s.lag, s.deaf, s.l = to, True, 0, False, []; s.sock = socket.socket(); s.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.sock.bind(("127.0.0.1", 0)); s.sock.listen(64); s.url = f"http://127.0.0.1:{s.sock.getsockname()[1]}"; threading.Thread(target=s.run, daemon=True).start()
    def run(s):
        while True:
            a, _ = s.sock.accept()
            if not s.up: a.close(); continue
            try: b = socket.create_connection(("127.0.0.1", s.to), 5)
            except OSError: a.close(); continue
            s.l.append((a, b)); threading.Thread(target=s.pump, args=(a, b), daemon=True).start()
    def pump(s, a, b):
        with contextlib.suppress(OSError, ValueError):
            while True:
                for r in select.select([a, b], [], [], 60)[0]:
                    d = r.recv(65536)
                    if not d: raise OSError
                    if s.lag: time.sleep(s.lag)
                    if r is b and s.deaf: continue
                    (b if r is a else a).sendall(d)
        a.close(); b.close()
    def off(s):
        s.up = False
        for a, b in s.l:
            for x in (a, b):
                with contextlib.suppress(OSError): x.shutdown(socket.SHUT_RDWR)
        s.l = []
    def on(s): s.up, s.deaf, s.lag = True, False, 0

# ---- a shop ------------------------------------------------------------------------------------------------------------
class Shop:
    """an admin, an operator and a viewer; the three machines with the sample programs; KOS, GNEZDO and the drawings, each when wanted"""
    def __init__(s, kos=True, gnezdo=True, drawings=True, samples=True, users=True):
        import sample
        s.a = User("Admin"); s.dir = Path(DATA); s.dir.mkdir(parents=True, exist_ok=True); s.L, s.P, s.K = (m["id"] for m in s.a.st["machines"]); s.laser, s.plasma, s.orders = s.dir / "laser", s.dir / "plazma", s.dir / "narocila"
        for d in (s.laser, s.plasma, s.orders): d.mkdir(exist_ok=True)
        if samples: sample.main(DATA)
        if users:
            for n, r in (("Operater 1", "operator"), ("Zaslon", "viewer")): assert s.a("POST", "/api/users", name=n, role=r, password="abc")[0] < 300
            s.op, s.view = User("Operater 1", "abc"), User("Zaslon", "abc")
        for m, d in ((s.L, s.laser), (s.P, s.plasma)): r = s.a("PUT", f"/api/machines/{m}", dir=str(d)); assert r[0] < 300, r
        s.kos = s.gz = None
        if gnezdo: s.gz = Gnezdo({f.name for d in (s.laser, s.plasma) for f in d.iterdir()}); r = s.a("PUT", "/api/settings/gnezdo", url=s.gz.url, key="gzcut_test"); assert r[0] < 300, r
        if drawings: r = s.a("PUT", "/api/settings/drawings", path=str(s.orders)); assert r[0] < 300, r
        if kos: s.kos = Kos().samples() if kos is True else kos; s.connect()
        s.look()
    def connect(s): r = s.a("PUT", "/api/settings/kos", url=s.kos.url, key=s.kos.key); assert r[0] < 300, r; assert until(lambda: (lambda l: len(l) == len(s.kos.orders) and all(o["sklopi"] is not None for o in l))(s.a("GET", "/api/orders")[1]), 60), "the orders of KOS are not read"
    def look(s): s.a("POST", "/api/look")
    def put(s, name, text, folder=None): f = (folder or s.laser) / name; f.write_bytes(text if isinstance(text, bytes) else text.encode("latin-1", "replace")); s.gz and s.gz.known.add(name); return f

# ---- the pages ---------------------------------------------------------------------------------------------------------
def texts():
    """the texts of the web app, by their names in i18n.ts"""
    return {a or b: json.loads(f'"{v}"') for a, b, v in re.findall(r'(?:^|[\s,{])(?:"([\w.]+)"|(\w+)): "((?:[^"\\]|\\.)*)"', Path(ROOT, "frontend/src/i18n.ts").read_text(encoding="utf-8"))}
T = texts()
# w x h: what the browser reports; dpr; fingers; inches: how big it really is, to know how big a button is under a finger
DEVICES = {
    "tablet": dict(w=1280, h=800, dpr=1.5, touch=True, inch=10.1), "tablet-upright": dict(w=800, h=1280, dpr=1.5, touch=True, inch=10.1), "tablet-app": dict(w=1280, h=720, dpr=1.5, touch=True, inch=10.1),
    "screen24": dict(w=1920, h=1080, dpr=1, touch=True, inch=24), "pc": dict(w=1600, h=900, dpr=1, touch=False, inch=22), "laptop": dict(w=1366, h=768, dpr=1, touch=False, inch=15.6), "phone": dict(w=390, h=844, dpr=2, touch=True, inch=6.1)}
class Tablet:
    """One device with DETEL open on it. errors: what the browser complained about; keep: settings of the device, as detel.xxx in its storage"""
    def __init__(s, browser, dev="tablet", user="Operater 1", pw="abc", url=None, theme="light", keep=None, signin=True, **k):
        d = DEVICES[dev]; s.dev, s.d, s.errors, s.url = dev, d, [], url or URL
        s.c = browser.new_context(viewport={"width": d["w"], "height": d["h"]}, screen={"width": d["w"], "height": d["h"]}, device_scale_factor=d["dpr"], has_touch=d["touch"], locale="sl-SI", timezone_id="Europe/Ljubljana", color_scheme=theme, accept_downloads=True, **k)
        for x, v in (keep or {}).items(): s.c.add_init_script(f"if (localStorage.getItem('detel.{x}') === null) localStorage.setItem('detel.{x}', {json.dumps(str(v))})")
        s.g = g = s.c.new_page(); g.set_default_timeout(9000); g.add_init_script("window.print = () => { window.PRINTED = (window.PRINTED ?? 0) + 1; dispatchEvent(new Event('afterprint')); }")
        g.on("pageerror", lambda e: s.errors.append("page: " + str(e)[:300])); g.on("console", lambda m: s.errors.append(f"console: {m.text[:300]} {(m.location or {}).get('url', '')}") if m.type == "error" and not re.search(r"status of 4\d\d|ERR_(INTERNET|CONNECTION|INCOMPLETE|EMPTY|SOCKET|NETWORK|FAILED)", m.text) else None)
        g.on("response", lambda r: s.errors.append(f"{r.status} {r.request.method} {r.url}") if r.status >= 500 else None)
        s.dialogs = []; g.on("dialog", lambda x: (s.dialogs.append(x.message), x.accept())); g.goto(s.url)
        if signin: s.signin(user, pw)
    def signin(s, user, pw):
        s.g.get_by_label(T["name"], exact=True).fill(user); s.g.get_by_label(T["password"], exact=True).fill(pw); s.btn("signIn").click(); s.g.locator("#rail").wait_for(state="attached")
    # names are those of i18n.ts, so a changed text does not break a test; other=True: the text itself
    def text(s, k, /, **a): return re.sub(r"\{(\w+)\}", lambda m: str(a.get(m[1], m[0])), T[k])
    def btn(s, k, within=None, exact=True, /, **a): return (within or s.g).get_by_role("button", name=s.text(k, **a) if k in T else k, exact=exact)
    def rail(s, name): s.g.locator("#rail").get_by_role("button", name=re.compile("^" + re.escape(name).replace("/", r"\/"))).click()
    @property
    def dlg(s): return s.g.locator("dialog[open]")
    def row(s, name): return s.g.locator("#list .jr", has=s.g.locator("b", has_text=re.compile(f"^{re.escape(name)}$"))).first
    def toast(s): e = s.g.locator("#toast span"); return e.inner_text() if e.count() else ""
    def press(s, e):
        """a finger where there are fingers"""
        (e.tap if s.d["touch"] else e.click)()
    def settle(s, ms=250): s.g.wait_for_timeout(ms)
    def shot(s, name): s.settle(150); s.g.screenshot(path=f"{SHOTS}/{name}.png")
    def close(s): s.c.close()
def browser(p): return p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
class Fingers:
    """real touches, several at once: down/move/up with a list of points"""
    def __init__(s, g): s.c = g.context.new_cdp_session(g); s.g = g
    def send(s, k, pts=()): s.c.send("Input.dispatchTouchEvent", {"type": k, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(pts)]})
    def down(s, *p): s.send("touchStart", p)
    def move(s, *p): s.send("touchMove", p)
    def up(s): s.send("touchEnd")
    def tap(s, x, y): s.down((x, y)); s.up()
    def hold(s, x, y, to=None, ms=350):
        s.down((x, y)); s.g.wait_for_timeout(ms)
        if to: s.move(to); s.g.wait_for_timeout(60)
        s.up()
    def drag(s, a, b, steps=8, ms=8):
        s.down(a)
        for i in range(1, steps + 1): s.move((a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps)); s.g.wait_for_timeout(ms)
        s.up()
    def pinch(s, x, y, a, b, steps=8):
        s.down((x - a, y), (x + a, y))
        for i in range(1, steps + 1): r = a + (b - a) * i / steps; s.move((x - r, y), (x + r, y)); s.g.wait_for_timeout(8)
        s.up()
class Pen:
    """a pen: the same as a mouse, but the page sees a pen"""
    def __init__(s, g): s.c = g.context.new_cdp_session(g)
    def ev(s, t, x, y, b="none", n=0): s.c.send("Input.dispatchMouseEvent", {"type": t, "x": x, "y": y, "button": b, "buttons": 1 if b == "left" and t != "mouseReleased" else 0, "clickCount": n, "pointerType": "pen"})
    def tap(s, x, y): s.ev("mouseMoved", x, y); s.ev("mousePressed", x, y, "left", 1); s.ev("mouseReleased", x, y, "left", 1)
