"""Every call of the server: who may use it, and that nonsense never makes the server fail. A new call has to be added to CALLS, or the first check fails."""
import glob
from lib import *
NOBODY, VIEWER, OPERATOR, ADMIN = 0, 1, 2, 3
CALLS = [   # method, path, the least right, a harmless body
    ("GET", "/api/health", NOBODY, None), ("GET", "/api/auth/state", NOBODY, None), ("POST", "/api/auth/signin", NOBODY, {"name": "x"}), ("POST", "/api/auth/signout", NOBODY, {}), ("POST", "/api/auth/password", VIEWER, {"current": "wrong", "password": "y"}),
    ("GET", "/api/state", VIEWER, None), ("GET", "/api/live", VIEWER, None), ("GET", "/api/history", VIEWER, None), ("GET", "/api/program?machine=1&file=x", VIEWER, None), ("GET", "/api/turn?machine=1&file=x&deg=90", VIEWER, None), ("GET", "/api/one?machine=1&file=x&no=1&deg=0", VIEWER, None), ("GET", "/api/bend", VIEWER, None), ("GET", "/api/orders", VIEWER, None), ("POST", "/api/orders/{id:long}/open", VIEWER, {}),
    ("GET", "/api/orders/{id:long}/files", VIEWER, None), ("GET", "/api/orders/{id:long}/file", VIEWER, None), ("GET", "/api/orders/{id:long}/sheets", VIEWER, None), ("GET", "/api/orders/{id:long}/marks", VIEWER, None), ("POST", "/api/look", VIEWER, {}),
    ("POST", "/api/do", OPERATOR, {"act": "x"}), ("POST", "/api/undo", OPERATOR, {"event": -1}), ("POST", "/api/turn", OPERATOR, {"machine": 1, "file": "x", "deg": 90, "replace": False}), ("POST", "/api/one", OPERATOR, {"machine": 1, "file": "x", "no": 1, "deg": 0, "replace": False}), ("POST", "/api/orders/{id:long}/marks", OPERATOR, {"file": "x", "page": 0, "marks": [{}]}), ("DELETE", "/api/marks/{id:long}", OPERATOR, None),
    ("GET", "/api/users", ADMIN, None), ("POST", "/api/users", ADMIN, {"name": ""}), ("PUT", "/api/users/{id:int}", ADMIN, {"name": "x"}), ("DELETE", "/api/users/{id:int}", ADMIN, None),
    ("GET", "/api/machines", ADMIN, None), ("POST", "/api/machines", ADMIN, {"name": ""}), ("PUT", "/api/machines/{id:long}", ADMIN, {"name": "x"}), ("PUT", "/api/machines/order", ADMIN, {"ids": [-1]}), ("POST", "/api/machines/format", ADMIN, {"format": "x"}), ("DELETE", "/api/machines/{id:long}", ADMIN, None), ("GET", "/api/folders?path=/tmp", ADMIN, None),
    ("GET", "/api/settings/kos", ADMIN, None), ("PUT", "/api/settings/kos", ADMIN, {"url": "ftp://x"}), ("GET", "/api/settings/gnezdo", ADMIN, None), ("PUT", "/api/settings/gnezdo", ADMIN, {"url": "ftp://x"}), ("GET", "/api/settings/sokol", ADMIN, None), ("PUT", "/api/settings/sokol", ADMIN, {"url": "ftp://x"}), ("POST", "/api/sokol/search", VIEWER, {"q": "x", "kind": ""}), ("GET", "/api/sokol/file", VIEWER, None), ("GET", "/api/sokol/sheets", VIEWER, None), ("GET", "/api/settings/drawings", ADMIN, None), ("PUT", "/api/settings/drawings", ADMIN, {"path": "x"}),
    ("GET", "/api/settings/keys", ADMIN, None), ("POST", "/api/settings/keys", ADMIN, {"name": ""}), ("DELETE", "/api/settings/keys/{id:long}", ADMIN, None), ("GET", "/api/admin/backups", ADMIN, None), ("POST", "/api/admin/backups", ADMIN, {}), ("GET", "/api/admin/backups/{name}", ADMIN, None),
    ("GET", "/api/v1", NOBODY, None), ("GET", "/api/v1/bad-parts", NOBODY, None), ("GET", "/api/v1/bending", NOBODY, None), ("GET", "/api/v1/orders/{number}", NOBODY, None), ("POST", "/mcp", NOBODY, {}),
]
KEYED = lambda p: p == "/mcp" or p.startswith("/api/v1")
real = lambda p, id=-1: re.sub(r"\{\w+(:\w+)?\}", str(id), p)
z = Shop(); a = z.a; who = {NOBODY: User(), VIEWER: z.view, OPERATOR: z.op, ADMIN: a}; NAME = {NOBODY: "nobody", VIEWER: "a viewer", OPERATOR: "an operator", ADMIN: "an admin"}
A = {"machine": z.L, "file": "21_1.CNC"}; B = {"machine": z.L, "file": "21_2.CNC"}
def send(u, m, p, body):
    if p == "/api/live":
        try:
            with u.op.open(URL + p, timeout=5) as r: r.readline(); return r.status, b""
        except urllib.error.HTTPError as e: return e.code, e.read()
    return u.raw(m, p, None if body is None else json.dumps(body).encode())
with section("the list is complete"):
    found = set()
    for f in glob.glob(os.path.join(ROOT, "backend/src/Detel.Api/*.cs")):
        s = open(f, encoding="utf-8").read(); g = dict(re.findall(r'(\w+) = app\.MapGroup\("(.*?)"\)', s))
        for v, m, p in re.findall(r'\b(\w+)\.Map(Get|Post|Put|Delete|Patch)\("(.*?)"', s):
            if v in g or v == "app": found.add((m.upper(), g.get(v, "") + p))
    mine = {(m, p.split("?")[0]) for m, p, _, _ in CALLS}; same("no call of the server is missing in this test", sorted(found - mine), []); same("and none is listed that is gone", sorted(mine - found), [])
with section("who may"):
    before = one("SELECT count(*) FROM event")
    for m, p, need, body in CALLS:
        if KEYED(p): c, t = send(a, m, real(p), body); check(f"{m} {p}: signing in is not enough, it takes a key", c == 401, (c, t[:200])); continue
        if p == "/api/auth/signout": continue
        for lvl, u in who.items():
            if lvl < need: c, t = send(u, m, real(p), body); check(f"{m} {p}: {NAME[lvl]} may not", c == (401 if lvl == NOBODY else 403), (c, t[:200]))
        if need > NOBODY and p not in ("/api/auth/password", "/api/admin/backups"): c, t = send(who[need], m, real(p), body); check(f"{m} {p}: {NAME[need]} gets past the door", c not in (401, 403), (c, t[:200]))
    src = open(os.path.join(ROOT, "backend/src/Detel.Api/Work.cs"), encoding="utf-8").read(); acts = sorted(set(re.findall(r'"((?:sheet|job|scrap|bend)\.[a-z]+)"', src))); check("the actions are found in the source", len(acts) >= 9, acts)
    same("a viewer can do none of them", [x for x in acts if not is_code(z.view.do(x, **A), 403, "viewOnly")], []); same("nothing happened", one("SELECT count(*) FROM event"), before)
with section("nonsense in every field"):
    odd = [None, "", " ", 0, -1, 1.5, 1e300, 2 ** 63, "x" * 5000, "\0", "a\0b", "../../etc/passwd", "'; DROP TABLE sheet; --", "<img src=x onerror=1>", "č\u202e\uffff", [], {}, [1], {"a": 1}, True, [None] * 50, "NaN"]
    ACTS = {"sheet.run": A, "sheet.hold": {**A, "why": "x"}, "sheet.wait": A, "sheet.cut": {**A, "done": 0}, "sheet.uncut": A, "sheet.part": {**A, "step": 1, "steps": 9}, "scrap.add": {**A, "part": "1606-10-01_P1_2kos", "n": 1, "why": "x"}, "scrap.close": {"id": 1}, "scrap.delete": {"id": 1}, "job.order": {"machine": z.L, "job": "21", "jobs": ["21", "22"]}, "bend.set": {"machine": z.K, "items": [{"key": "x", "seen": 0, "n": 1}]}, "bend.flat": {"machine": z.K, "flat": True, "items": [{"key": "x"}]}}
    same("every action is tried", sorted(set(acts) - set(ACTS)), [])
    for x, good in ACTS.items():
        fails = [(f, str(v)[:30], r) for f in good for v in odd for r in [z.op.do(x, **{**good, f: v})] if r[0] >= 500]; check(f"{x}: any value in any field is taken or refused, the server does not fail", not fails, fails[:3])
    for m, p, need, body in CALLS:
        if not body or p in ("/api/do", "/mcp", "/api/admin/backups", "/api/auth/signout", "/api/look"): continue
        fails = [(f, str(v)[:30], c, t[:160].decode("utf-8", "replace")) for f in [*body, "extra"] for v in odd for c, t in [send(a, m, real(p, 1) if "marks" in p else real(p), {**body, f: v})] if c >= 500]; check(f"{m} {p}: the same", not fails, fails[:3])
    for p in ("/api/program?machine={}&file={}", "/api/turn?machine={}&file={}&deg=90", "/api/orders/1/file?name={1}", "/api/orders/1/sheets?name={1}", "/api/orders/1/marks?name={1}", "/api/history?before={}", "/api/folders?path={1}", "/api/orders/{}/files"):
        fails = [(str(v)[:30], c) for v in odd if not isinstance(v, (list, dict)) for c, _ in [a.raw("GET", p.format(q_(str(v)), q_(str(v))))] if c >= 500]; check(f"GET {p.split('?')[0]}: the same", not fails, fails[:3])
    for b in (b"", b"{", b"null", b"[]", b'"x"', b"\xff\xfe", b"{" * 5000): c, t = z.op.raw("POST", "/api/do", b); check(f"a body that is no action: {b[:8]!r}", 400 <= c < 500, (c, t[:100]))
    c, _ = z.op.raw("POST", "/api/do", b"x" * (3 * 1024 * 1024)); check("a request of 3 MB is refused", c in (400, 413), c)
with section("no file but the right ones"):
    (z.laser / "skrivno.txt").write_text("skrivnost"); (z.orders / "N26-0668 HOPPER" / "zunaj.pdf").write_text("skrivnost"); os.symlink("/etc/passwd", z.laser / "99_9.CNC") if not (z.laser / "99_9.CNC").is_symlink() else None; z.look()
    for f in ("skrivno.txt", "../laser/21_1.CNC", "..\\laser\\21_1.CNC", "/etc/passwd", str(z.laser / "21_1.CNC"), ".", "..", "21_1.CNC/", "21_1.CNC\0.txt"): c, t = z.op.raw("GET", f"/api/program?machine={z.L}&file={q_(f)}"); check(f"a program named {f[:30]!r} is not given", c in (400, 404), (c, t[:80]))
    for f in ("../zunaj.pdf", "../../N26-0668 HOPPER/RISBE/1606-10-01.pdf", "/etc/passwd", "RISBE/1606-10-01.pdf", "%2e%2e/zunaj.pdf", "zapiski.txt"): c, t = z.op.raw("GET", f"/api/orders/1/file?name={q_(f)}"); check(f"a drawing named {f[:30]!r} is not given", c in (400, 404) and b"skriv" not in t, (c, t[:80]))
    c, t = z.op.raw("GET", f"/api/program?machine={z.L}&file=99_9.CNC"); (z.laser / "99_9.CNC").unlink()
    if b"root:" in t: note("A symbolic link in a machine's folder is followed, also out of the folder. Only somebody with a shell on the server can make one.")
    for p in ("/../../etc/passwd", "/%2e%2e/%2e%2e/etc/passwd", "/config.json", "/appsettings.json", "/Detel.Api.dll", "/data/keys", "/keys"): c, t = User().raw("GET", p); check(f"{p} gives nothing away", b"root:" not in t and b"ConnectionStrings" not in t and not t.startswith(b"MZ"), t[:80])
with section("signing in"):
    x = User(); t0 = time.time(); r1 = x("POST", "/api/auth/signin", name="Ni Ga", password="p"); t1 = time.time() - t0; r2 = x("POST", "/api/auth/signin", name="Zaslon", password="napak"); check("a wrong name and a wrong password look the same", r1 == r2 and r1[0] == 401, (r1, r2)); check("guessing is slow", t1 > .4, t1)
    a("POST", "/api/users", name="Čas", role="operator", password="1"); u1, u2 = User("Čas", "1"), User("čas", "1"); check("big and small letters, č too, are the same name", u2("GET", "/api/state")[0] == 200)
    check("the present password is asked for", u1("POST", "/api/auth/password", current="napak", password="2")[0] in (400, 401, 403)); check("a new password", u1("POST", "/api/auth/password", current="1", password="2")[0] < 300); check("this tablet stays signed in, the other does not", u1("GET", "/api/state")[0] == 200 and u2("GET", "/api/state")[0] == 401)
    id = next(u["id"] for u in a("GET", "/api/users")[1] if u["name"] == "Čas"); u1 = User("Čas", "2"); a("PUT", f"/api/users/{id}", role="viewer"); check("rights that were taken end the old sign-in at once", u1.do("sheet.run", **A)[0] in (401, 403)); u1 = User("Čas", "2"); a("DELETE", f"/api/users/{id}"); check("a removed user is out at once", u1("GET", "/api/state")[0] == 401)
    me = next(u["id"] for u in a("GET", "/api/users")[1] if u["name"] == "Admin"); check("the last admin cannot be removed or made less", a("DELETE", f"/api/users/{me}")[0] == 400 and a("PUT", f"/api/users/{me}", role="viewer")[0] == 400)
    r = x.op.open(urllib.request.Request(URL + "/api/auth/signin", data=json.dumps({"name": "Zaslon", "password": "abc"}).encode(), headers={"Content-Type": "application/json"})); ck = r.headers.get("Set-Cookie", ""); check("the cookie is not readable by scripts and not sent by other sites", "httponly" in ck.lower() and "samesite=lax" in ck.lower(), ck)
    c, t = z.op.raw("POST", "/api/do", b'{"act":"sheet.run","machine":1,"file":"21_1.CNC"}', {"Content-Type": "text/plain"}); check("a form of another site cannot act (only JSON is taken)", c in (400, 415), (c, t[:80])); check("no password or hash is ever sent", not re.search("pbkdf2|stamp|hash", json.dumps(a("GET", "/api/users")[1])))
    h = {q.lower(): v for q, v in urllib.request.urlopen(URL + "/").headers.items()}; check("the page's safety headers", "default-src 'self'" in h.get("content-security-policy", "") and h.get("x-content-type-options") == "nosniff", h)
with section("keys of other apps and AI agents"):
    r = a("POST", "/api/settings/keys", name="SOVA"); key = r[1]["key"]; c = lambda h, p="/mcp", b=b'{"jsonrpc":"2.0","id":1,"method":"tools/list"}': User().raw("POST" if p == "/mcp" else "GET", p, b if p == "/mcp" else None, h)[0]; K = {"Authorization": f"Bearer {key}"}
    check("a key works", c(K) == 200 and c(K, "/api/v1/bad-parts") == 200); same("without one, with a wrong one: no", [c({}), c({"Authorization": "Bearer detel_x"}), c({}, "/api/v1"), c({"X-Api-Key": "x"}, "/api/v1")], [401] * 4); check("a page of another site cannot use it", c({**K, "Origin": "https://evil.example"}) in (401, 403)); check("the key does not open the web app and changes nothing", User().raw("GET", "/api/state", headers=K)[0] == 401 and User().raw("POST", "/api/do", b'{"act":"sheet.run"}', headers=K)[0] == 401)
    same("the database has only its hash", one(f"SELECT count(*) FROM api_key WHERE to_jsonb(api_key)::text LIKE '%{key}%'") if one("SELECT to_regclass('api_key')") else "0", "0"); check("the list of keys does not show it", key not in json.dumps(a("GET", "/api/settings/keys")[1]))
    names = [t["name"] for t in json.loads(User().raw("POST", "/mcp", b'{"jsonrpc":"2.0","id":1,"method":"tools/list"}', K)[1])["result"]["tools"]]; check("the tools are listed", len(names) >= 5, names)
    for t in [*names, "ni_ga"]:
        fails = []
        for args in ({}, {"order": "a\0b", "machine": "\0", "state": "\0", "query": "\0"}, {"order": 5, "limit": "x", "thickness_mm": "x", "days": "x"}, {"order": "x" * 50000}, {"limit": -5, "days": -1}, {"thickness_mm": 1e300, "limit": 1e300, "material": [1]}):
            q, b = User().raw("POST", "/mcp", json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": t, "arguments": args}}).encode(), K)
            if q >= 500: fails.append((str(args)[:80], q, b[:120]))
        check(f"{t}: nonsense does not make the server fail", not fails, fails[:3])
    for b in (b"", b"{}", b"[]", b'{"jsonrpc":"2.0","id":1,"method":"x"}', b'{"method":5}'): q, t = User().raw("POST", "/mcp", b, K); check(f"MCP: {b[:30]!r}", q < 500, (q, t[:100]))
    a("DELETE", f"/api/settings/keys/{next(k['id'] for k in a('GET', '/api/settings/keys')[1] if k['name'] == 'SOVA')}"); check("a removed key is dead at once", c(K) == 401 and c(K, "/api/v1") == 401)
with section("keys stay on the server"):
    for p in ("/api/settings/kos", "/api/settings/gnezdo"): r = a("GET", p); check(f"{p} does not show the key", r[0] == 200 and "kos_test" not in json.dumps(r[1]) and "gzcut_test" not in json.dumps(r[1]), r[1])
    log = open(os.environ["DETEL_LOG"], errors="replace").read() if os.environ.get("DETEL_LOG") else ""; check("no key and no password is in the server's log", not re.search(r"kos_test|gzcut_test|detel_[A-Za-z0-9_-]{20,}", log))
finish()
