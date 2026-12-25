"""The server, step by step. On an EMPTY database. DETEL_URL, KOS_URL (fake_kos.py, key kos_test), DATA: an empty folder DETEL can read, for the samples."""
import json, os, threading, time, http.cookiejar, urllib.error, urllib.parse, urllib.request
from pathlib import Path
import sample
B = os.environ.get("DETEL_URL", "http://127.0.0.1:8097"); KOS = os.environ.get("KOS_URL", "http://127.0.0.1:8099"); DATA = os.environ.get("DATA", "/tmp/detel-test"); n = 0
def ok(s): global n; n += 1; print("ok ", s)
new = lambda: urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(m, p, d=None, want=200, who=None):
    r = urllib.request.Request(B + "/api" + p, method=m, data=None if d is None else json.dumps(d).encode(), headers={"Content-Type": "application/json"})
    try: x = (who or admin).open(r, timeout=60); code, body = x.status, x.read()
    except urllib.error.HTTPError as e: code, body = e.code, e.read()
    assert code == want or (want == 200 and code == 204), (m, p, d, code, body[:400]); return json.loads(body) if body[:1] in b"{[" and body else body
def until(f, what, s=40):
    for _ in range(s * 4):
        r = f()
        if r: return r
        time.sleep(.25)
    raise AssertionError("never happened: " + what)
q = urllib.parse.quote; admin, op, view = new(), new(), new()
main = os.path.dirname(os.path.abspath(__file__)); sample.main(DATA); before = {f: f.read_bytes() for f in Path(DATA).rglob("*") if f.is_file()}

# ---- sign-in and rights
st = call("GET", "/auth/state"); assert st["fresh"] and st["user"] is None; call("GET", "/state", want=401)
call("POST", "/auth/signin", {"name": "Admin", "password": "x"}); call("POST", "/auth/signin", {"name": "Nihče", "password": ""}, 401); assert not call("GET", "/auth/state")["fresh"]
for name, role, w in (("Operater 1", "operator", op), ("Zaslon", "viewer", view)): call("POST", "/users", {"name": name, "role": role, "password": "geslo"}); call("POST", "/auth/signin", {"name": name, "password": "geslo"}, who=w)
call("POST", "/users", {"name": "operater 1", "role": "viewer"}, 400); call("POST", "/users", {"name": "X", "role": "sova"}, 400)
for w in (op, view):
    for m, p, d in (("GET", "/users", None), ("GET", "/machines", None), ("POST", "/machines", {}), ("PUT", "/machines/1", {}), ("DELETE", "/machines/1", None), ("GET", "/folders?path=/", None), ("GET", "/settings/kos", None), ("PUT", "/settings/kos", {}), ("GET", "/settings/drawings", None), ("PUT", "/settings/drawings", {}), ("GET", "/admin/backups", None), ("POST", "/admin/backups", None)):
        assert call(m, p, d, 403, w)["code"] == "adminOnly"
assert call("POST", "/do", {"act": "sheet.run", "machine": 1, "file": "x"}, 403, view)["code"] == "viewOnly"; assert call("POST", "/undo", {"event": 1}, 403, view)["code"] == "viewOnly"
ok("sign-in; only an admin changes settings, a viewer changes nothing")

# ---- machines and their folders
S = lambda w=None: call("GET", "/state", who=w)
s = S(); assert [(m["name"], m["kind"], m["error"]) for m in s["machines"]] == [("Laser", "laser", "noFolder"), ("Plazma", "plasma", "noFolder"), ("Krivljenje", "bend", None)], s["machines"]
L, P, K = (m["id"] for m in s["machines"])
for bad, code in ((r"\\streznik\laser", "folderPath"), ("laser", "folderPath"), ("/ni/te/mape", "folderBad")): assert call("PUT", f"/machines/{L}", {"dir": bad}, 400)["code"] == code
for d, code in (({"name": " "}, "machineName"), ({"name": "x" * 31}, "machineName"), ({"kind": "saw"}, "badRequest"), ({"ext": "nc;rm -rf"}, "badExt")): assert call("PUT", f"/machines/{L}", d, 400)["code"] == code, d
assert call("PUT", f"/machines/{L}", {"dir": DATA + "/laser/"}) == {"id": L, "programs": 3, "jobs": 1}; assert call("PUT", f"/machines/{P}", {"dir": DATA + "/plazma"})["programs"] == 2
f = call("GET", "/folders?path=" + q(DATA)); assert {"laser", "plazma", "narocila"} <= set(f["dirs"]) and f["up"], f; assert call("GET", "/folders?path=")["path"] == "/"
until(lambda: len(S()["sheets"]) == 5, "five programs are listed"); s = S(op); X = {x["file"]: x for x in s["sheets"]}
a, b, c = X["21_1.CNC"], X["21_2.CNC"], X["22_1.CNC"]
assert (a["job"], a["no"], a["mat"], a["t"], a["w"], a["h"], a["times"], a["nest"], a["state"]) == ("21", 1, "S235", 5, 3000, 1500, 1, True, "wait"), a
assert {(p["name"], p["n"], p["order"]) for p in a["parts"]} == {("1606-10-01_P1_2kos", 2, "N26-0668"), ("1606-10-01_P2_4kos", 2, "N26-0668"), ("1606-10-02_P1_2kos", 1, "N26-0668")}, a["parts"]
assert b["times"] == 3 and not c["nest"] and {(p["name"], p["n"], p["order"]) for p in c["parts"]} == {("1605-10-01_P1_12kos", 2, None), ("1606-20-01_P1_1kos", 1, None)}, c
z, y = X["0148P1.NCP"], X["0149P1.NCP"]; assert (z["job"], z["no"], z["mat"], z["t"]) == ("0148", 1, "S355", 12) and sum(p["n"] for p in z["parts"]) == 3 and y["parts"] == [], (z, y)
r = call("GET", f"/program?machine={L}&file=21_1.CNC", who=view); assert r["text"].startswith("%") and len(r["nest"]["at"]) == 5 and r["nest"]["w"] == 3000, r["nest"]; assert call("GET", f"/program?machine={L}&file=22_1.CNC")["nest"] is None
for bad in ("../narocila/x", "/etc/passwd", "navodila.txt", "", "21 (5).gnezdo-job.json"): assert call("GET", f"/program?machine={L}&file={q(bad)}", want=404)["code"] == "programGone"
ok("the machines' folders are read: job, sheet, material, repeats, parts and orders; no other file can be opened")

# ---- the operator's work
do = lambda act, want=200, who=op, **d: call("POST", "/do", {"act": act, **d}, want, who); get = lambda file: next(x for x in S()["sheets"] if x["file"] == file)
A, B2 = {"machine": L, "file": "21_1.CNC"}, {"machine": L, "file": "21_2.CNC"}
do("sheet.run", **A); assert get("21_1.CNC")["state"] == "run"; do("sheet.run", **B2); assert get("21_1.CNC")["state"] == "wait" and get("21_2.CNC")["state"] == "run"
do("sheet.hold", why="Ni pločevine", **A); x = get("21_1.CNC"); assert (x["state"], x["why"], x["by"]) == ("hold", "Ni pločevine", "Operater 1"); do("sheet.wait", **A); assert get("21_1.CNC")["why"] is None
do("sheet.part", step=7, steps=20, **A); assert (get("21_1.CNC")["step"], get("21_1.CNC")["steps"]) == (7, 20); do("sheet.part", step=21, steps=20, want=400, **A)
e = do("sheet.cut", done=0, **A)["id"]; x = get("21_1.CNC"); assert (x["state"], x["done"], x["step"]) == ("cut", 1, None); assert do("sheet.cut", done=0, want=400, **A)["code"] == "isCut"; assert do("sheet.run", want=400, **A)["code"] == "isCut"
call("POST", "/undo", {"event": e}, who=op); x = get("21_1.CNC"); assert (x["state"], x["done"], x["step"]) == ("wait", 0, 7), x; assert call("POST", "/undo", {"event": e}, 400, op)["code"] == "nothingToUndo"
e1 = do("sheet.cut", done=0, **B2)["id"]; x = get("21_2.CNC"); assert (x["state"], x["done"]) == ("run", 1); assert do("sheet.cut", done=0, want=400, **B2)["code"] == "isCut"
do("sheet.cut", done=1, **B2); assert call("POST", "/undo", {"event": e1}, 400, op)["code"] == "undoLater"; do("sheet.cut", done=2, **B2); assert get("21_2.CNC")["state"] == "cut"; do("sheet.uncut", **B2); x = get("21_2.CNC"); assert (x["state"], x["done"]) == ("wait", 2)
ok("on the machine, on hold, stopped half way, cut, cut three times, taken back; one sheet is never counted twice")
res = []
def press():
    r = urllib.request.Request(B + "/api/do", method="POST", data=json.dumps({"act": "sheet.cut", "done": 2, **B2}).encode(), headers={"Content-Type": "application/json"})
    try: res.append(op.open(r).status)
    except urllib.error.HTTPError as e: res.append(e.code)
T = [threading.Thread(target=press) for _ in range(8)]; [t.start() for t in T]; [t.join() for t in T]; assert sorted(res) == [200] + [400] * 7 and get("21_2.CNC")["done"] == 3, res; ok("eight presses at once count as one")
r = do("scrap.add", part="1606-10-01_P1_2kos", n=1, why="Zvito od toplote", **A); s = S(); assert [(x["name"], x["n"], x["by"]) for x in s["scrap"]] == [("1606-10-01_P1_2kos", 1, "Operater 1")]; i = s["scrap"][0]["id"]
do("scrap.close", id=i); assert S()["scrap"] == []; do("scrap.close", id=i, want=404); do("scrap.add", part="x", n=2, why="Drugo", **A); do("scrap.delete", id=S()["scrap"][0]["id"]); assert S()["scrap"] == []
do("job.order", machine=L, job="22", jobs=["22", "21"]); assert [(x["job"], x["sort"]) for x in S()["queue"]] == [("22", 1), ("21", 2)]; do("job.order", machine=L, job="21", jobs=["21", "22"]); assert [x["job"] for x in S()["queue"]] == ["21", "22"]
for d in ({"act": "sheet.run"}, {"act": "nope", **A}, {"act": "sheet.run", "machine": K, "file": "21_1.CNC"}, {"act": "scrap.add", "part": "x", "n": 0, "why": "y", **A}, {"act": "scrap.add", "part": "x" * 400, "n": 1, "why": "y", **A}, [], {"act": "job.order", "machine": L, "job": "21", "jobs": "21"}): call("POST", "/do", d, 400, op)
do("sheet.run", machine=L, file="ni.CNC", want=404); do("sheet.run", machine=999, file="21_1.CNC", want=404); ok("unusable parts, the order of the jobs; nonsense is refused")
h = call("GET", "/history", who=view); assert h[0]["act"] == "job.order" and h[0]["by"] == "Operater 1" and any(x["undone"] for x in h) and {"undo", "sheet.cut", "scrap.add"} <= {x["act"] for x in h}; assert all(x["id"] < h[5]["id"] for x in call("GET", f"/history?before={h[5]['id']}")); ok("the history says who did what")

# ---- the folder changes
fl = Path(DATA, "laser"); do("sheet.cut", done=0, **A); (fl / "21_1.CNC").rename(fl / "odvzeto.txt"); call("POST", "/look"); x = get("21_1.CNC"); assert x["gone"] and x["state"] == "cut" and x["parts"], x; assert call("GET", f"/program?machine={L}&file=21_1.CNC", want=404)
(fl / "odvzeto.txt").rename(fl / "21_1.CNC"); os.utime(fl / "21_1.CNC"); call("POST", "/look"); x = get("21_1.CNC"); assert x["state"] == "cut" and not x["gone"]
old = (fl / "21_1.CNC").read_bytes(); (fl / "21_1.CNC").write_bytes(old.replace(b"X850", b"X840")); call("POST", "/look"); x = get("21_1.CNC"); assert (x["state"], x["done"]) == ("wait", 0), x
do("sheet.run", **A); assert get("21_1.CNC")["state"] == "run"; (fl / "21_1.CNC").write_bytes(old); call("POST", "/look"); assert get("21_1.CNC")["state"] == "wait"
ok("a cut sheet stays in the list when its program is taken away; another program under the same name starts again")
(fl / "23_1.CNC").write_bytes(old); until(lambda: any(x["file"] == "23_1.CNC" for x in S()["sheets"]), "a new program shows by itself"); os.utime(fl / "23_1.CNC", (1e9, 1e9)); call("POST", "/look"); assert not any(x["file"] == "23_1.CNC" for x in S()["sheets"]); (fl / "23_1.CNC").unlink()
(fl / "24.CNC").write_bytes(b"\xff\xfe\x00 not a program \x00" * 50); (fl / "25_1.CNC").write_bytes(b""); (fl / "26 (1).gnezdo-job.json").write_text('{"name": "26", "nest": 5, "parts": [1, {"part": null}]}'); (fl / "27 (1).gnezdo-job.json").write_text("{"); call("POST", "/look"); x = get("24.CNC"); assert x["job"] == "24" and x["parts"] == [], x
call("GET", f"/program?machine={L}&file=24.CNC"); [f.unlink() for f in (fl / "24.CNC", fl / "25_1.CNC", fl / "26 (1).gnezdo-job.json", fl / "27 (1).gnezdo-job.json")]
fl.rename(fl.with_name("proc")); call("POST", "/look"); s = S(); assert s["machines"][0]["error"] == "folderAway" and any(x["m"] == L for x in s["sheets"]); fl.with_name("proc").rename(fl); call("POST", "/look"); assert S()["machines"][0]["error"] is None
ok("new programs show by themselves, very old ones do not; broken files do no harm; a folder that is away keeps the list")

# ---- KOS and the drawings
assert call("GET", "/orders") == []; assert call("PUT", "/settings/kos", {"url": KOS, "key": "x"}, 400)["code"] == "kosKey"; assert call("PUT", "/settings/kos", {"url": "http://127.0.0.1:9", "key": "x"}, 400)["code"] == "kosUnreachable"
assert call("PUT", "/settings/kos", {"url": KOS, "key": "kos_test"})["orders"] == 2; O = until(lambda: (lambda l: l if len(l) == 2 and all(o["sklopi"] for o in l) else None)(call("GET", "/orders", who=view)), "the orders are read")
o = next(x for x in O if x["number"] == "N26-0668"); assert [(k["name"], [d["no"] for d in k["drawings"]]) for k in o["sklopi"]] == [("Hopper body", ["1606-10-01", "1606-10-02", "1606-10-03", "1606-10-04"]), ("Slide gate", ["1606-20-01", "1606-20-02"])], o["sklopi"]
D = {d["no"]: d for k in o["sklopi"] for d in k["drawings"]}; assert D["1606-10-01"]["sheet"] and not D["1606-10-03"]["sheet"] and D["1606-10-04"]["parent"] == "1606-10-03" and D["1606-10-04"]["qty"] == 2 and D["1606-10-02"]["qty"] == 2, D
urllib.request.urlopen(urllib.request.Request(KOS + "/test-change", data=b"{}")); call("POST", f"/orders/{o['id']}/open?now=true", who=view); o2 = next(x for x in call("GET", "/orders") if x["id"] == o["id"]); assert "1605-10-01" in [d["no"] for k in o2["sklopi"] for d in k["drawings"]]; call("POST", "/orders/999/open", want=404)
g = call("GET", "/settings/kos"); assert g["hasKey"] and "key" not in g and g["problem"] is None and g["read"] == 2; ok("orders, sklopi and drawings come from KOS and follow its changes; the key is never given out")
assert call("GET", f"/orders/{o['id']}/files", want=400)["code"] == "drawingsNotSet"; assert call("PUT", "/settings/drawings", {"path": DATA + "/narocila"})["folders"] == 2; f = call("GET", f"/orders/{o['id']}/files", who=view)
assert f["of"]["1606-10-01"] == ["1606-10-01 Plosca.dxf", "1606-10-01.pdf"] or f["of"]["1606-10-01"] == ["1606-10-01.pdf", "1606-10-01 Plosca.dxf"], f["of"]; assert f["of3"] == {"1606-10-01": ["1606-10-01.stp"]} and "Sestav zalogovnika.step" in f["other"], f
r = call("GET", f"/orders/{o['id']}/sheets?name={q('1606-10-01 Plosca.dxf')}", who=view); assert [v[4] for v in r["sheets"][0]["views"]] == [.2, .5] and r["sheets"][0]["svg"]; assert call("GET", f"/orders/{o['id']}/file?name=1606-10-01.stp").startswith(b"ISO-10303-21")
for bad in ("../../../../etc/passwd", "/etc/passwd", "zapiski.txt", ""): assert call("GET", f"/orders/{o['id']}/file?name={q(bad)}", want=404)["code"] == "fileGone"
m = {"file": "1606-10-01.pdf", "page": 0, "marks": [{"t": "aid", "a": {"x": 1, "y": 1}, "b": {"x": 2, "y": 2}}]}; call("POST", f"/orders/{o['id']}/marks", m, 403, view); call("POST", f"/orders/{o['id']}/marks", m, who=op); k = call("GET", f"/orders/{o['id']}/marks?name=1606-10-01.pdf", who=view); assert k[0]["by"] == "Operater 1"; call("DELETE", f"/marks/{k[0]['id']}", want=403, who=view); call("DELETE", f"/marks/{k[0]['id']}", who=op)
ok("drawings and 3D models are found by number, the scale of each view is read, marks are kept")

# ---- more machines, a backup, signing out
r = call("POST", "/machines", {"name": "Vodni rez", "kind": "cnc", "dir": DATA + "/plazma", "days": 30}); assert r["programs"] == 2; M = call("GET", "/machines"); assert M[-1]["name"] == "Vodni rez" and M[-1]["ext"] == "nc cnc ncp" and M[-1]["days"] == 30
call("PUT", "/machines/order", {"ids": [K, L, P, M[-1]["id"]]}); assert [m["id"] for m in S()["machines"]][0] == K; call("DELETE", f"/machines/{M[-1]['id']}"); call("DELETE", f"/machines/{M[-1]['id']}", want=404); assert len(S()["machines"]) == 3; ok("machines are added, put in order and removed")
if os.environ.get("NO_BACKUP") != "1": f = call("POST", "/admin/backups"); assert call("GET", "/admin/backups/" + f["name"])[:5] == b"PGDMP"; call("GET", "/admin/backups/..%2f..%2fconfig.json", want=404); ok("a backup is made and can be downloaded")
u = next(x for x in call("GET", "/users") if x["name"] == "Zaslon"); call("PUT", f"/users/{u['id']}", {"role": "operator"}); call("GET", "/state", want=401, who=view); call("DELETE", f"/users/{u['id']}"); a_ = next(x for x in call("GET", "/users") if x["name"] == "Admin"); assert call("PUT", f"/users/{a_['id']}", {"role": "viewer"}, 400)["code"] == "lastAdmin"; ok("changed rights end a sign-in; the last admin stays")
r = urllib.request.Request(B + "/api/do", method="POST", data=b"act=sheet.run", headers={"Content-Type": "application/x-www-form-urlencoded"})
try: op.open(r); raise SystemExit("a form was taken")
except urllib.error.HTTPError as e: assert e.code == 415
now = {f: f.read_bytes() for f in Path(DATA).rglob("*") if f.is_file()}; assert {f: b for f, b in before.items()} == now, set(now) ^ set(before); ok("DETEL wrote nothing into the folders")
print(f"\n{n} steps passed")
