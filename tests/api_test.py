"""The server, step by step. On an EMPTY database. DETEL_URL, KOS_URL (fake_kos.py, key kos_test), GNEZDO_URL (fake_gnezdo.py), DATA: an empty folder DETEL can read, for the samples."""
import json, os, threading, time, http.cookiejar, urllib.error, urllib.parse, urllib.request
from pathlib import Path
import sample
B = os.environ.get("DETEL_URL", "http://127.0.0.1:8097"); KOS = os.environ.get("KOS_URL", "http://127.0.0.1:8099"); GZ = os.environ.get("GNEZDO_URL", "http://127.0.0.1:8098"); DATA = os.environ.get("DATA", "/tmp/detel-test"); n = 0
def ok(s): global n; n += 1; print("ok ", s)
new = lambda: urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(m, p, d=None, want=200, who=None):
    r = urllib.request.Request(B + "/api" + p, method=m, data=None if d is None else json.dumps(d).encode(), headers={"Content-Type": "application/json"})
    try: x = (who or admin).open(r, timeout=60); code, body = x.status, x.read()
    except urllib.error.HTTPError as e: code, body = e.code, e.read()
    assert code == want or (want == 200 and code == 204), (m, p, d, code, body[:400]); return json.loads(body) if body[:1] in b"{[" and body else body
def until(f, what, s=45):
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
do("sheet.run", **A); assert get("21_1.CNC")["state"] == "run"; assert get("21_1.CNC")["runAt"] and do("sheet.run", want=400, **A)["code"] == "isRunning"
x = do("sheet.run", want=400, **B2); assert x["code"] == "otherRuns" and x["args"]["sheet"] == "21_1", x; do("sheet.run", want=400, other="hold", **B2); do("sheet.run", other="hold", why="Okvara stroja", **B2); x = get("21_1.CNC"); assert (x["state"], x["why"], x["runAt"]) == ("hold", "Okvara stroja", None) and get("21_2.CNC")["state"] == "run"
e = do("sheet.run", other="cut", **A)["id"]; x = get("21_2.CNC"); assert (x["state"], x["done"], x["runAt"]) == ("wait", 1, None) and get("21_1.CNC")["state"] == "run", x; assert call("GET", "/history")[0]["args"] == {"sheet": "21_1", "cut": "21_2"}; call("POST", "/undo", {"event": e}, who=op); assert get("21_2.CNC")["state"] == "run" and get("21_2.CNC")["done"] == 0; do("sheet.wait", **B2)
do("sheet.hold", why="Ni pločevine", **A); x = get("21_1.CNC"); assert (x["state"], x["why"], x["by"]) == ("hold", "Ni pločevine", "Operater 1"); do("sheet.wait", **A); assert get("21_1.CNC")["why"] is None
do("sheet.part", step=7, steps=20, **A); assert (get("21_1.CNC")["step"], get("21_1.CNC")["steps"]) == (7, 20); do("sheet.part", step=21, steps=20, want=400, **A)
e = do("sheet.cut", done=0, **A)["id"]; x = get("21_1.CNC"); assert (x["state"], x["done"], x["step"]) == ("cut", 1, None); assert do("sheet.cut", done=0, want=400, **A)["code"] == "isCut"; assert do("sheet.run", want=400, **A)["code"] == "isCut"
call("POST", "/undo", {"event": e}, who=op); x = get("21_1.CNC"); assert (x["state"], x["done"], x["step"]) == ("wait", 0, 7), x; do("sheet.hold", why="x", **A); do("sheet.wait", **A); assert get("21_1.CNC")["step"] is None; assert call("POST", "/undo", {"event": e}, 400, op)["code"] == "nothingToUndo"
e1 = do("sheet.cut", done=0, **B2)["id"]; x = get("21_2.CNC"); assert (x["state"], x["done"]) == ("wait", 1); assert do("sheet.cut", done=0, want=400, **B2)["code"] == "isCut"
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
do("sheet.run", **A); (fl / "21_1.CNC").write_bytes(old); call("POST", "/look"); assert get("21_1.CNC")["state"] == "run"; do("sheet.part", step=2, steps=9, **A); assert get("21_1.CNC")["state"] == "run" and get("21_1.CNC")["step"] == 2
# the program of a sheet on the machine is taken away: the sheet stays on every tablet, or no other one could be begun
(fl / "21_1.CNC").rename(fl / "odvzeto.txt"); call("POST", "/look"); x = get("21_1.CNC"); assert x["gone"] and x["state"] == "run", x; assert do("sheet.run", want=400, **B2)["code"] == "isCut"; C_ = {"machine": L, "file": "22_1.CNC"}; assert do("sheet.run", want=400, **C_)["code"] == "otherRuns"
do("sheet.run", other="hold", why="Okvara stroja", **C_); assert get("21_1.CNC")["state"] == "hold"; do("sheet.wait", **C_); do("sheet.wait", **A); assert not any(x["file"] == "21_1.CNC" for x in S()["sheets"]); (fl / "odvzeto.txt").rename(fl / "21_1.CNC"); os.utime(fl / "21_1.CNC"); call("POST", "/look"); assert get("21_1.CNC")["state"] == "wait"
ok("a cut sheet, or one on the machine, stays in the list when its program is taken away; another program under the same name starts again, but not under a sheet that is being cut")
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
urllib.request.urlopen(urllib.request.Request(KOS + "/test-gone", data=b'["N26-0661"]')); call("PUT", "/settings/kos", {"url": KOS, "key": "kos_test"}); until(lambda: [x["number"] for x in call("GET", "/orders")] == ["N26-0668"], "an order deleted in KOS goes"); urllib.request.urlopen(urllib.request.Request(KOS + "/test-gone", data=b"[]")); call("PUT", "/settings/kos", {"url": KOS, "key": "kos_test"}); until(lambda: len(call("GET", "/orders")) == 2, "and comes back")
g = call("GET", "/settings/kos"); assert g["hasKey"] and "key" not in g and g["problem"] is None and g["read"] == 2; ok("orders, sklopi and drawings come from KOS and follow its changes; the key is never given out")
assert call("GET", f"/orders/{o['id']}/files", want=400)["code"] == "drawingsNotSet"; assert call("PUT", "/settings/drawings", {"path": DATA + "/narocila"})["folders"] == 2; f = call("GET", f"/orders/{o['id']}/files", who=view)
assert f["of"]["1606-10-01"] == ["1606-10-01 Plosca.dxf", "1606-10-01.pdf"] or f["of"]["1606-10-01"] == ["1606-10-01.pdf", "1606-10-01 Plosca.dxf"], f["of"]; assert f["of3"] == {"1606-10-01": ["1606-10-01.stp"]} and "Sestav zalogovnika.step" in f["other"], f
r = call("GET", f"/orders/{o['id']}/sheets?name={q('1606-10-01 Plosca.dxf')}", who=view); assert [v[4] for v in r["sheets"][0]["views"]] == [.2, .5] and r["sheets"][0]["svg"]; assert call("GET", f"/orders/{o['id']}/file?name=1606-10-01.stp").startswith(b"ISO-10303-21")
for name in ("Inventor.dxf", "Inventor AutoCAD.dxf"):
    r = call("GET", f"/orders/{o['id']}/sheets?name={q(name)}")["sheets"][0]; assert sorted(e[3] for e in r["ents"] if e[0] == "c") == [2, 3, 4, 8] and len([e for e in r["ents"] if e[0] == "l"]) == 29, r["ents"]; assert len(r["tips"]) == 6 and [20, 130, 22.5, 130] in r["tips"], r["tips"]   # each window shows only its own view
    assert len(r["areas"]) == 4 and sorted((round(v[4], 3), *v[5:]) for v in r["views"]) == [(.1, 3), (.1, 3), (.2,), (.4,)] and {"Ø", "□10 n"} <= {t[0] for t in r["texts"]}, (r["areas"], r["views"], r["texts"])   # 3: a piece is left out
for bad in ("../../../../etc/passwd", "/etc/passwd", "zapiski.txt", ""): assert call("GET", f"/orders/{o['id']}/file?name={q(bad)}", want=404)["code"] == "fileGone"
m = {"file": "1606-10-01.pdf", "page": 0, "marks": [{"t": "aid", "a": {"x": 1, "y": 1}, "b": {"x": 2, "y": 2}}]}; call("POST", f"/orders/{o['id']}/marks", m, 403, view); call("POST", f"/orders/{o['id']}/marks", m, who=op); k = call("GET", f"/orders/{o['id']}/marks?name=1606-10-01.pdf", who=view); assert k[0]["by"] == "Operater 1"; call("DELETE", f"/marks/{k[0]['id']}", want=403, who=view); call("DELETE", f"/marks/{k[0]['id']}", who=op)
ok("an Inventor drawing: its views, that lie on top of each other in the file, are separate, also after AutoCAD; its symbols are symbols; a view with a piece left out is known, by a dimension and by its break marks")
ok("drawings and 3D models are found by number, the scale of each view is read, marks are kept")

# ---- the press brake: by thickness and material over all orders
X = lambda: {x["key"].split("/", 1)[1]: x for x in call("GET", "/bend", who=view)}; bend = lambda want=200, act="bend.set", **d: do(act, want, machine=K, **d); V = X(); r = V["16061001/1"]
do("sheet.cut", done=0, **A) if get("21_1.CNC")["done"] == 0 else None; V = X(); r = V["16061001/1"]
assert (r["order"], r["sklop"], r["pos"], r["t"], r["mat"], r["all"], r["cut"], r["bent"], r["ready"], r["l"], r["w"]) == ("N26-0668", "Hopper body", "1", 5, "S235", 2, 2, 0, 2, 850, 400) and "21_1" in r["sheets"], r
assert (V["16061004/1"]["all"], V["16061004/1"]["cut"], V["16061004/1"]["t"]) == (2, 0, 15) and (V["16061002/2"]["all"], V["16061002/2"]["t"]) == (8, 3) and "16061001/3" not in V, V.keys()
k1, k2 = r["key"], V["16061001/2"]["key"]; assert (V["16061001/2"]["cut"], V["16061001/2"]["all"], V["16061001/2"]["ready"], V["16061001/2"]["t"]) == (5, 4, 4, 5)   # KOS says 8 mm, but it was cut from 5
for d, code in (([], "badRequest"), ([{"key": "ni/tega/1", "seen": 0, "n": 1}], "notFound"), ([{"key": k1, "seen": 0, "n": 3}], "badRequest"), ([{"key": k1, "seen": 0, "n": 0}], "badRequest"), ([{"key": k1, "seen": 0, "n": 1}] * 2, "badRequest"), ([{"key": k1, "seen": 1, "n": 2}], "isBent")): assert call("POST", "/do", {"act": "bend.set", "machine": K, "items": d}, 404 if code == "notFound" else 400, op)["code"] == code, d
assert do("bend.set", 400, machine=L, items=[{"key": k1, "seen": 0, "n": 1}])["code"] == "badRequest"; assert do("bend.set", 403, view, machine=K, items=[])["code"] == "viewOnly"
e = bend(items=[{"key": k1, "seen": 0, "n": 2}, {"key": k2, "seen": 0, "n": 1}])["id"]; V = X(); assert (V["16061001/1"]["bent"], V["16061001/1"]["ready"], V["16061001/1"]["by"]) == (2, 0, "Operater 1") and V["16061001/2"]["ready"] == 3
assert bend(400, items=[{"key": k1, "seen": 0, "n": 2}])["code"] == "isBent"; h = call("GET", "/history")[0]; assert h["args"] == {"part": "1606-10-01 P1", "more": 1, "n": 3, "back": False}, h
call("POST", "/undo", {"event": e}, who=op); assert X()["16061001/1"]["bent"] == 0 and X()["16061001/2"]["bent"] == 0
bend(items=[{"key": k1, "seen": 0, "n": 1}]); bend(items=[{"key": k1, "seen": 1, "n": 2}]); bend(items=[{"key": k1, "seen": 2, "n": 1}]); assert X()["16061001/1"]["bent"] == 1; bend(items=[{"key": k1, "seen": 1, "n": 2}])
f2 = [x for x in call("GET", "/bend") if x["no"] == "1605-10-01"]; assert len(f2) == 2 and {x["order"] for x in f2} == {"N26-0661", "N26-0668"}, f2
e = bend(act="bend.flat", flat=True, items=[{"key": f2[0]["key"]}])["id"]; assert all(x["flat"] and x["ready"] == 0 for x in X().values() if x["no"] == "1605-10-01"); call("POST", "/undo", {"event": e}, who=op); assert not any(x["flat"] for x in X().values())
# a bent part that came out unusable: the new one is bent again
e = do("scrap.add", part="1606-10-01_P1_2kos", n=1, why="Napačno upognjeno", **A)["id"]; v = X()["16061001/1"]; assert (v["cut"], v["bent"], v["ready"]) == (1, 1, 0), v; do("scrap.close", id=S()["scrap"][0]["id"]); v = X()["16061001/1"]; assert (v["cut"], v["bent"], v["ready"]) == (2, 1, 1), v
ok("plates over all orders with thickness and material; several bent at once, never counted twice, taken back; never bent; a bad one is bent again")

# ---- GNEZDO is told what is cut
gz = lambda d=None: json.loads(urllib.request.urlopen(urllib.request.Request(GZ + "/test", data=None if d is None else json.dumps(d).encode())).read()); gs = lambda url=GZ, key="gzcut_test", want=200: call("PUT", "/settings/gnezdo", {"url": url, "key": key}, want)
assert gs(key="x", want=400)["code"] == "gnezdoKey" and gs(key="gz_test", want=400)["code"] == "gnezdoReads" and gs(url="http://127.0.0.1:9", want=400)["code"] == "gnezdoAway" and gs(url=KOS, want=400)["code"] == "gnezdoNot"
for w in (op, view): assert call("GET", "/settings/gnezdo", want=403, who=w)["code"] == "adminOnly"
gs(); until(lambda: gz()["cut"] == {"21_1.CNC": "Operater 1", "21_2.CNC": "Operater 1"}, "what was cut before is told"); assert all(x["job"] == "5" for x in gz()["calls"])
e = do("sheet.uncut", **A)["id"]; until(lambda: "21_1.CNC" not in gz()["cut"], "taken back"); call("POST", "/undo", {"event": e}, who=op); until(lambda: "21_1.CNC" in gz()["cut"], "cut after all")
gz({"away": True}); e = do("sheet.cut", machine=P, file="0148P1.NCP", done=0)["id"]; until(lambda: call("GET", "/settings/gnezdo")["problem"] == "gnezdoOther", "GNEZDO is away"); g = call("GET", "/settings/gnezdo"); assert g["waiting"] == 1 and g["sent"] == 2 and "key" not in g, g
gz({"away": False}); do("sheet.cut", machine=P, file="0149P1.NCP", done=0); until(lambda: "0148P1.NCP" in gz()["cut"], "told when it is back"); g = until(lambda: (lambda g: g if g["unknown"] else None)(call("GET", "/settings/gnezdo")), "a program GNEZDO does not know"); assert g["unknown"][0]["file"] == "0149P1.NCP" and g["waiting"] == 0 and g["problem"] is None, g
call("POST", "/undo", {"event": e}, who=op); until(lambda: "0148P1.NCP" not in gz()["cut"], "an undone first act is told too"); do("sheet.uncut", machine=P, file="0149P1.NCP"); until(lambda: call("GET", "/settings/gnezdo")["waiting"] == 0, "all is told"); m_ = len(gz()["calls"]); call("PUT", "/settings/gnezdo", {"url": ""}); do("sheet.uncut", **A); do("sheet.cut", done=0, **A); time.sleep(1); assert len(gz()["calls"]) == m_, gz()["calls"][m_:]
call("PUT", "/settings/gnezdo", {"url": GZ, "key": "gzcut_test"}); until(lambda: call("GET", "/settings/gnezdo")["waiting"] == 0, "all is told again"); Z = {"machine": P, "file": "0148P1.NCP"}
gz({"seconds": 14400}); do("sheet.run", **Z); until(lambda: gz()["cutting"] == {"0148P1.NCP": "Operater 1"} and "0148P1.NCP" not in gz()["cut"], "begun: locked there, not cut"); x = until(lambda: (lambda x: x if x["needs"] else None)(get("0148P1.NCP")), "how long it takes is known"); assert x["needs"] == 14400 and x["runS"] == 0, x
time.sleep(1.2); do("sheet.hold", why="Okvara stroja", **Z); x = get("0148P1.NCP"); assert x["runS"] >= 1 and x["runAt"] is None; time.sleep(1); assert "0148P1.NCP" in gz()["cutting"], "on hold it stays locked"; do("sheet.wait", **Z); until(lambda: gz()["cutting"] == {}, "not begun after all: free again"); assert get("0148P1.NCP")["runS"] == 0
m2 = next(m for m in call("GET", "/machines") if m["id"] == P); assert m2["auto"]; call("PUT", f"/machines/{P}", {"auto": False}); gz({"seconds": 1}); do("sheet.run", **Z); time.sleep(18); assert get("0148P1.NCP")["state"] == "run", "only where it is switched on"
call("PUT", f"/machines/{P}", {"auto": True}); until(lambda: get("0148P1.NCP")["state"] == "cut", "the time is over: cut"); until(lambda: "0148P1.NCP" in gz()["cut"], "told"); h = call("GET", "/history")[0]; assert h["by"] == "DETEL" and h["args"] == {"sheet": "0148P1", "n": 1, "of": 1, "auto": True} and get("0148P1.NCP")["by"] == "Operater 1", h
# the machine is still cutting it: taken back, it goes on, stays locked and is not counted by itself again
call("POST", "/undo", {"event": h["id"]}, who=op); assert get("0148P1.NCP")["state"] == "run"; until(lambda: "0148P1.NCP" in gz()["cutting"], "locked again"); time.sleep(18); assert get("0148P1.NCP")["state"] == "run", "not cut again by itself"
do("sheet.wait", **Z); until(lambda: gz()["cutting"] == {}, "free")
call("POST", "/look"); gz({"seconds": 1}); do("sheet.run", **Z); time.sleep(16); assert get("0148P1.NCP")["state"] == "run"; do("sheet.cut", done=0, **Z); do("sheet.uncut", **Z); assert get("0148P1.NCP")["state"] == "wait", "cut by hand and taken back: it waits"
# one that GNEZDO cannot answer does not keep back the others
gz({"broken": "0148P1.NCP"}); do("sheet.cut", done=0, **Z); do("sheet.uncut", **A); until(lambda: "21_1.CNC" not in gz()["cut"], "the others are told"); assert until(lambda: call("GET", "/settings/gnezdo")["problem"], "and the problem is said") == "gnezdoOther"; do("sheet.cut", done=0, **A); do("sheet.uncut", **Z); gz({"broken": None}); until(lambda: call("GET", "/settings/gnezdo")["waiting"] == 0, "all is told")
# another program under the name of a cut sheet: GNEZDO is not told that the new one is cut, also when it was begun and that was undone
until(lambda: "21_1.CNC" in gz()["cut"], "cut"); was = (fl / "21_1.CNC").read_bytes(); (fl / "21_1.CNC").write_bytes(was + b"\r\n"); call("POST", "/look"); m_ = len(gz()["calls"]); e = do("sheet.run", **A)["id"]; until(lambda: "21_1.CNC" in gz()["cutting"], "the new one is cut"); call("POST", "/undo", {"event": e}, who=op); until(lambda: "21_1.CNC" not in gz()["cutting"], "free"); until(lambda: call("GET", "/settings/gnezdo")["waiting"] == 0, "all is told")
assert [x["state"] for x in gz()["calls"][m_:] if x["file"] == "21_1.CNC"] == ["cutting", "waiting"], gz()["calls"][m_:]; m_ = len(gz()["calls"]); call("PUT", "/settings/gnezdo", {"url": ""}); call("PUT", "/settings/gnezdo", {"url": GZ, "key": "gzcut_test"}); until(lambda: call("GET", "/settings/gnezdo")["waiting"] == 0, "told again"); assert not [x for x in gz()["calls"][m_:] if x["file"] == "21_1.CNC"]
(fl / "21_1.CNC").write_bytes(was); call("POST", "/look"); assert get("21_1.CNC")["state"] == "cut"
# the same with "not cut" instead of undo: the clock goes on where it was
do("sheet.uncut", **B2); assert get("21_2.CNC")["state"] == "wait"; do("sheet.run", **B2); r_ = get("21_2.CNC")["runAt"]; until(lambda: get("21_2.CNC")["state"] == "cut", "the time is over"); do("sheet.uncut", **B2); x = get("21_2.CNC"); assert (x["state"], x["done"], x["runAt"]) == ("run", 2, r_), x; assert call("GET", "/history")[0]["args"] == {"sheet": "21_2", "on": True}
until(lambda: "21_2.CNC" in gz()["cutting"], "locked"); time.sleep(16); assert get("21_2.CNC")["state"] == "run"; do("sheet.cut", done=2, **B2); until(lambda: "21_2.CNC" in gz()["cut"], "cut")
gz({"seconds": None}); until(lambda: gz()["cutting"] == {}, "free"); call("PUT", "/settings/gnezdo", {"url": ""})
ok("a sheet counted as cut too early goes on; one refused sheet, or a new program under an old name, does no harm")
ok("begun: locked in GNEZDO at once, cut when the operator says so or when the time GNEZDO calculated is over; the clock stands while it is stopped")
ok("GNEZDO is told which sheets are cut, taken back and undone; it waits when GNEZDO is away; a key that only reads is refused")

# ---- other apps and AI agents read, with a key
def key(path, k, d=None, want=200, head="Authorization", **h):
    r = urllib.request.Request(B + path, data=None if d is None else json.dumps(d).encode(), headers={"Content-Type": "application/json", head: ("Bearer " if head == "Authorization" else "") + k, **h})
    try: x = urllib.request.urlopen(r, timeout=60); code, body = x.status, x.read()
    except urllib.error.HTTPError as e: code, body = e.code, e.read()
    assert code == want, (path, code, body[:300]); return json.loads(body) if body[:1] == b"{" else body
for w in (op, view): call("GET", "/settings/keys", want=403, who=w); call("POST", "/settings/keys", {"name": "x"}, 403, w)
call("POST", "/settings/keys", {"name": " "}, 400); kk = call("POST", "/settings/keys", {"name": "SOVA"})["key"]; l = call("GET", "/settings/keys"); assert len(l) == 1 and l[0]["name"] == "SOVA" and l[0]["prefix"] == kk[:11] and kk not in json.dumps(l)
key("/api/v1", "detel_x", want=401); key("/mcp", "detel_x", {}, 401); call("GET", "/v1/bad-parts", want=401); assert key("/api/v1", kk, head="X-Api-Key")["readOnly"]; call("GET", "/state", want=401, who=new())
do("scrap.add", part="1606-10-02_P1_2kos", n=1, why="Zvito od toplote", **A); do("scrap.add", part="1605-10-01_P1_12kos", n=2, why="Slab rob", machine=L, file="22_1.CNC"); r = key("/api/v1/bad-parts", kk)["parts"]; assert [x["status"] for x in r] == ["open", "open", "recut", "recut"][:len(r)] and len(r) >= 3, r
x = r[1]; assert (x["order"], x["sklop"], x["drawing"], x["drawing_name"], x["position"], x["pieces"], x["reason"], x["machine"], x["job"], x["sheet"], x["material"], x["thickness_mm"], x["reported_by"]) == ("N26-0668", "Hopper body", "1606-10-02", "SLOPED WALL", "P1", 1, "Zvito od toplote", "Laser", "21", "21_1", "S235", 5, "Operater 1"), x
assert all(x["status"] == "open" for x in key("/api/v1/bad-parts?days=0", kk)["parts"]); o_ = key("/api/v1/orders/N26-668", kk); assert o_["order"] == "N26-0668" and o_["totals"]["bent"] == 1 and any(p["drawing"] == "1606-10-01" and p["bent"] == 1 for p in o_["plates"]) and len(o_["bad_parts"]) >= 2, o_["totals"]; key("/api/v1/orders/N99-1", kk, want=404)
rpc = lambda m, p=None, k=kk: key("/mcp", k, {"jsonrpc": "2.0", "id": 1, "method": m, "params": p or {}})["result"]; tool = lambda t, **a: (lambda r: (r["isError"], json.loads(r["content"][0]["text"]) if not r["isError"] else r["content"][0]["text"]))(rpc("tools/call", {"name": t, "arguments": a}))
i = rpc("initialize", {"protocolVersion": "2025-06-18"}); assert i["serverInfo"]["name"] == "detel" and i["protocolVersion"] == "2025-06-18" and i["instructions"]; T = rpc("tools/list")["tools"]; assert [t["name"] for t in T] == ["list_bad_parts", "list_sheets", "list_bending", "get_order", "get_history"] and all(t["annotations"]["readOnlyHint"] for t in T)
_, r = tool("list_bad_parts"); assert (r["reports"], r["pieces"]) == (2, 3) and r["by_reason"][0] == {"name": "Slab rob", "reports": 1, "pieces": 2} and r["parts"][1]["drawing"] == "1606-10-02", r; assert r["parts"][0]["one_of_orders"] == ["N26-0668", "N26-0661"] and "order" not in r["parts"][0]; assert tool("list_bad_parts", order="N26-0661")[1]["reports"] == 1 and tool("list_bad_parts", machine="plazma")[1]["reports"] == 0
assert tool("list_bad_parts", machine="žaga")[0] and tool("nope")[0] and tool("get_order", order="N99-1")[0] and tool("list_sheets", state="x")[0]
assert {x["sheet"] for x in tool("list_sheets", state="cut")[1]["sheets"]} == {"21_1", "21_2"}; _, r = tool("list_bending", thickness_mm=5, material="S235JR"); assert r["found"] >= 1 and all(p["ready_to_bend"] > 0 and p["thickness_mm"] == 5 for p in r["plates"]) and r["by_thickness"][0]["material"] == "S235", r
assert tool("get_order", order="N26-0668")[1]["totals"]["bent"] == 1 and tool("get_history", limit=3)[1]["history"][0]["act"] == "scrap.add"; key("/mcp", kk, {"jsonrpc": "2.0", "id": 1, "method": "ping"}, 403, Origin="http://drugje.si"); key("/mcp", kk, {"jsonrpc": "2.0", "method": "notifications/initialized"}, 202)
for x in S()["scrap"]: do("scrap.delete", id=x["id"])
call("DELETE", f"/settings/keys/{l[0]['id']}"); key("/api/v1", kk, want=401); ok("other apps and AI agents read the unusable parts, sheets and bending with a key; nothing without one, nothing can be changed")

# ---- a program turned by 90 degrees: the only file DETEL ever writes there
D = Path(DATA, "laser"); D.chmod(0o777); src = (D / "22_1.CNC").read_bytes(); (D / "40_1.CNC").write_bytes(src); X40 = lambda: next((x for x in S()["sheets"] if x["m"] == L and x["file"] == "40_1.CNC"), None); until(X40, "40_1 is listed"); turn = lambda want=200, who=None, **d: call("POST", "/turn", {"machine": L, "file": "40_1.CNC", "deg": 90, "replace": False, **d}, want, who)
for d, code in (({"deg": 45}, "badRequest"), ({"file": "21_1.CNC"}, "turnNoFit"), ({"file": "../laser/40_1.CNC"}, "programGone"), ({"machine": P, "file": "0148P1.NCP"}, "turnLaser")): assert turn(404 if code == "programGone" else 400, **d)["code"] == code, d
assert turn(403, view)["code"] == "viewOnly" and not list(D.glob("*_R*"))
t = call("GET", f"/turn?machine={L}&file=40_1.CNC&deg=90")["text"]; assert not list(D.glob("*_R*")); assert turn(who=op) == {"file": "40_1_R90.CNC"} and turn(who=op) == {"file": "40_1_R90.CNC"}; r = (D / "40_1_R90.CNC").read_bytes(); assert r.decode() == t
want = src.replace(b"#708=2000", b"#708=1000").replace(b"#709=1000", b"#709=1500")
for a_, b_ in ((b"X10 Y540 R0", b"X455 Y196 R90"), (b"X470 Y540 R0", b"X455 Y656 R90"), (b"X10 Y200 R0", b"X795 Y196 R90")): assert a_ in want; want = want.replace(a_, b_)
assert r == want, r.decode()[:900]; assert (D / "40_1.CNC").read_bytes() == src and not list(D.glob(".detel*"))
x = X40(); assert [(q_["deg"], q_["file"], q_["ok"]) for q_ in x["turns"]] == [(90, "40_1_R90.CNC", True)], x; assert not any(q_["file"] == "40_1_R90.CNC" for q_ in S()["sheets"]); assert call("GET", f"/program?machine={L}&file=40_1.CNC&deg=90")["text"] == t; call("GET", f"/program?machine={L}&file=40_1.CNC&deg=180", want=404)
call("PUT", f"/machines/{L}", {"tableH": 1100}); assert turn(400)["code"] == "turnNoFit"; call("PUT", f"/machines/{L}", {"tableH": 1500}); assert next(m for m in call("GET", "/machines") if m["id"] == L)["tableH"] == 1500
(D / "40_1.CNC").write_bytes(src.replace(b"X10 Y200", b"X20 Y200")); until(lambda: X40()["turns"][0]["ok"] is False, "the turned one is known to be old"); assert turn(400)["code"] == "turnThere"; turn(replace=True); assert X40()["turns"][0]["ok"] and b"X795 Y206 R90" in (D / "40_1_R90.CNC").read_bytes()
ok("a laser program is turned and saved beside the original; what does not fit, a plasma, a viewer: refused; an old turned one is noticed")
told = lambda: json.loads(urllib.request.urlopen(GZ + "/test").read()); g_ = call("GET", "/settings/gnezdo")["url"]
for a_ in ("sheet.run", "sheet.cut"):
    o_ = next((x for x in S()["sheets"] if x["m"] == L and x["state"] == "run"), None); do(a_, machine=L, file="40_1.CNC", **({"done": 0} if a_ == "sheet.cut" else {"other": "cut"} if o_ else {}))
    if a_ == "sheet.run": assert turn(400, replace=True)["code"] == "turnBegun"
if g_: until(lambda: "40_1.CNC" in told()["cut"], "GNEZDO is told about the original")
(D / "40_1.CNC").unlink(); until(lambda: X40()["gone"], "the original is taken away"); assert not any(q_["file"].startswith("40_1_R") for q_ in S()["sheets"]); (D / "40_1_R90.CNC").unlink()
ok("cutting the turned program marks the original; what is left behind of it is no new sheet")

# ---- more machines, a backup, signing out
r = call("POST", "/machines", {"name": "Vodni rez", "kind": "cnc", "dir": DATA + "/plazma", "days": 30}); assert r["programs"] == 2; M = call("GET", "/machines"); assert M[-1]["name"] == "Vodni rez" and M[-1]["ext"] == "nc cnc ncp" and M[-1]["days"] == 30
call("PUT", "/machines/order", {"ids": [K, L, P, M[-1]["id"]]}); assert [m["id"] for m in S()["machines"]][0] == K; call("DELETE", f"/machines/{M[-1]['id']}"); call("DELETE", f"/machines/{M[-1]['id']}", want=404); assert len(S()["machines"]) == 3; ok("machines are added, put in order and removed")
if os.environ.get("NO_BACKUP") != "1": f = call("POST", "/admin/backups"); assert call("GET", "/admin/backups/" + f["name"])[:5] == b"PGDMP"; call("GET", "/admin/backups/..%2f..%2fconfig.json", want=404); ok("a backup is made and can be downloaded")
u = next(x for x in call("GET", "/users") if x["name"] == "Zaslon"); call("PUT", f"/users/{u['id']}", {"role": "operator"}); call("GET", "/state", want=401, who=view); call("DELETE", f"/users/{u['id']}"); a_ = next(x for x in call("GET", "/users") if x["name"] == "Admin"); assert call("PUT", f"/users/{a_['id']}", {"role": "viewer"}, 400)["code"] == "lastAdmin"; ok("changed rights end a sign-in; the last admin stays")
r = urllib.request.Request(B + "/api/do", method="POST", data=b"act=sheet.run", headers={"Content-Type": "application/x-www-form-urlencoded"})
try: op.open(r); raise SystemExit("a form was taken")
except urllib.error.HTTPError as e: assert e.code == 415
now = {f: f.read_bytes() for f in Path(DATA).rglob("*") if f.is_file()}; assert {f: b for f, b in before.items()} == now, set(now) ^ set(before); ok("DETEL wrote nothing else into the folders")
print(f"\n{n} steps passed")
