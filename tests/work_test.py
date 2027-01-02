"""Random work of an operator, compared after every step with a second bookkeeping kept here; undo back to the start; many people at once; what GNEZDO
knows at the end. SEED=... repeats the same work."""
from lib import *
import nctool
print(f"(SEED={SEED})"); R = random.Random(SEED); z = Shop(); a, op = z.a, z.op; L, P, K = z.L, z.P, z.K
for i in range(6): z.put(f"{300 + i // 2}_{i % 2 + 1}.CNC", nctool.laser("x", random.Random(i), most=4)[0])
z.look(); WHY = ("Ni pločevine", "Okvara stroja")
class Book:
    """what every sheet should be, by the rules in NAVODILA.md"""
    def __init__(s): s.x = {(x["m"], x["file"]): dict(state=x["state"], done=x["done"], times=x["times"], step=x["step"], why=x["why"]) for x in op.st["sheets"]}
    def copy(s): b = Book.__new__(Book); b.x = {k: dict(v) for k, v in s.x.items()}; return b
    def running(s, m): return next((k for k, v in s.x.items() if k[0] == m and v["state"] == "run"), None)
    def cut(s, v): v["done"] += 1; v |= dict(state="cut" if v["done"] >= v["times"] else "wait", step=None, why=None)
    def do(s, act, k, **d):
        """None when it has to be refused"""
        v = s.x[k]
        if act == "sheet.run":
            o = s.running(k[0])
            if v["state"] in ("cut", "run") or (o and o != k and d.get("other") not in ("cut", "hold")): return None
            if o: s.cut(s.x[o]) if d["other"] == "cut" else s.x[o].update(state="hold", why=d["why"])
            v |= dict(state="run", why=None)
        elif act == "sheet.hold":
            if v["state"] == "cut": return None
            v |= dict(state="hold", why=d["why"])
        elif act == "sheet.wait":
            if v["state"] not in ("run", "hold"): return None
            v |= dict(state="wait", why=None, step=None)
        elif act == "sheet.cut":
            if v["state"] == "cut" or d["done"] != v["done"]: return None
            s.cut(v)
        elif act == "sheet.uncut":
            if not v["done"]: return None
            v |= dict(state="wait", done=v["done"] - 1, step=None, why=None)
        elif act == "sheet.part":
            if v["state"] == "cut" or not 0 <= d["step"] <= d["steps"]: return None
            v["step"] = d["step"] or None
        return True
now = lambda: {(x["m"], x["file"]): {k: x[k] for k in ("state", "done", "times", "step", "why")} for x in op.st["sheets"]}
B = Book(); START_ = B.copy(); acts = ["sheet.run"] * 4 + ["sheet.cut"] * 4 + ["sheet.hold", "sheet.wait", "sheet.uncut", "sheet.part"]
def step(book):
    k = R.choice(list(book.x)); v = book.x[k]; act = R.choice(acts); d = {}
    if act == "sheet.run" and R.random() < .8: d = {"other": R.choice(["cut", "hold"]), "why": R.choice(WHY)}
    if act == "sheet.cut": d = {"done": v["done"] if R.random() < .85 else R.randint(0, 4)}
    if act == "sheet.hold": d = {"why": R.choice(WHY)}
    if act == "sheet.part": d = {"step": R.randint(0, 12), "steps": R.choice([12, 12, 8])}
    return act, k, d
with section("random work, checked after every step"):
    N = 1500 if LONG else 350; bad = []; events = []; done = refused = 0
    for i in range(N):
        was = B.copy(); act, k, d = step(B); want = B.do(act, k, **d); r = op.do(act, machine=k[0], file=k[1], **d)
        if (r[0] == 200) != bool(want): bad.append((i, act, k[1], d, was.x[k], "DETEL says", r, "expected", "done" if want else "refused"))
        done += bool(want); refused += not want
        if want and r[0] == 200: events.append((r[1]["id"], was))
        n = now()
        if n != B.x and len(bad) < 5: bad.append((i, act, k[1], d, [(x[1], n[x], B.x[x]) for x in n if n[x] != B.x[x]][:2])); B.x = {k: dict(v) for k, v in n.items()}
        if want and R.random() < .2 and events:   # at once taken back
            ev, before = events.pop(); r = op.undo(ev); B = before
            if r[0] >= 300 or now() != B.x: bad.append((i, "undo of", act, k[1], r))
    check(f"{N} steps ({done} done, {refused} refused): the same as in the second bookkeeping", not bad, bad[:3])
    s = op.st; check("never two sheets on one machine", all(sum(x["state"] == "run" for x in s["sheets"] if x["m"] == m) <= 1 for m in (L, P))); check("never more cut than wanted", all(0 <= x["done"] <= x["times"] for x in s["sheets"]))
with section("everything taken back, one after another"):
    bad = []
    for ev, before in reversed(events[-60:]):
        r = op.undo(ev)
        if r[0] >= 300: bad.append((ev, r)); break
        if now() != before.x: bad.append((ev, [(k[1], now()[k], before.x[k]) for k in before.x if now()[k] != before.x[k]][:2])); break
    check(f"{len(events[-60:])} steps back: each time exactly as it was before", not bad, bad[:2]); r = op.undo(events[-1][0]); check("a second time is refused", r[0] == 400, r)
with section("GNEZDO at the end"):
    def right(): s = {x["file"]: x for x in op.st["sheets"]}; return [(f, z.gz.told(f), x["state"], x["done"], x["times"]) for f, x in s.items() if z.gz.told(f) != ("cut" if x["state"] == "cut" else "cutting" if x["state"] == "run" or x["runAt"] or x["runS"] or x["step"] or x["done"] else "waiting")]
    until(lambda: a("GET", "/api/settings/gnezdo")[1]["waiting"] == 0, 60); d = until(lambda: not [x for x in right() if x[1] == "cut" and x[2] != "cut" or x[1] != "cut" and x[2] == "cut"], 20); check("it knows as cut exactly what is cut", d, right()[:4]); run = [x["file"] for x in op.st["sheets"] if x["state"] == "run"]; check("a sheet on the machine is locked there", all(z.gz.told(f) == "cutting" for f in run), [(f, z.gz.told(f)) for f in run]); free = [x["file"] for x in op.st["sheets"] if x["state"] == "wait" and not x["done"] and not x["runS"] and not x["step"]]; check("one that nobody began is free", all(z.gz.told(f) == "waiting" for f in free), [(f, z.gz.told(f)) for f in free if z.gz.told(f) != "waiting"])
with section("many at once"):
    f = "300_1.CNC"
    while (x := op.sheet(f))["done"]: op.must("sheet.uncut", machine=L, file=f)
    res = []; U = [User("Operater 1", "abc") for _ in range(12)]; go = lambda u, act, **d: res.append(u.do(act, machine=L, file=f, **d)[0]); T_ = [threading.Thread(target=go, args=(u, "sheet.cut"), kwargs={"done": 0}) for u in U]; [t.start() for t in T_]; [t.join() for t in T_]; same("twelve tablets confirm one sheet at the same moment: it counts once", (sorted(set(res)), res.count(200), op.sheet(f)["done"]), ([200, 400], 1, 1))
    [op.do("sheet.wait", machine=L, file=x["file"]) for x in op.st["sheets"] if x["m"] == L and x["state"] in ("run", "hold")]; W = [x["file"] for x in op.st["sheets"] if x["m"] == L and x["state"] == "wait"][:6]; res = []; T_ = [threading.Thread(target=lambda u, w: res.append(u.do("sheet.run", machine=L, file=w)[0]), args=(u, w)) for u, w in zip(U, W)]; [t.start() for t in T_]; [t.join() for t in T_]; same("six sheets begun at the same moment on one machine: one lies on it", (res.count(200), sum(x["state"] == "run" for x in op.st["sheets"] if x["m"] == L)), (1, 1))
    err = []
    def crowd(u, seed):
        r = random.Random(seed)
        for _ in range(40 if LONG else 15):
            x = r.choice(u.st["sheets"]); d = {"sheet.run": {"other": "cut"}, "sheet.cut": {"done": x["done"]}, "sheet.hold": {"why": "x"}}; act = r.choice(["sheet.run", "sheet.cut", "sheet.hold", "sheet.wait", "sheet.uncut"]); q = u.do(act, machine=x["m"], file=x["file"], **d.get(act, {}))
            if q[0] >= 500: err.append(q)
            if q[0] == 200 and r.random() < .3: q = u.undo(q[1]["id"]); err.append(q) if q[0] >= 500 else None
    T_ = [threading.Thread(target=crowd, args=(u, i)) for i, u in enumerate(U)]; [t.start() for t in T_]; [t.join() for t in T_]; s = op.st; check("twelve people work at random: no error of the server", not err, err[:3]); check("and it still adds up", all(sum(x["state"] == "run" for x in s["sheets"] if x["m"] == m) <= 1 for m in (L, P)) and all(0 <= x["done"] <= x["times"] and (x["state"] == "cut") == (x["done"] >= x["times"]) for x in s["sheets"]), [(x["file"], x["state"], x["done"], x["times"]) for x in s["sheets"]])
with section("everybody sees it"):
    [op.do("sheet.wait", machine=L, file=x["file"]) for x in op.st["sheets"] if x["m"] == L and x["state"] in ("run", "hold")]; [op.do("sheet.uncut", machine=L, file=x["file"]) for x in op.st["sheets"] if x["m"] == L and x["state"] == "cut"]; got = []
    def listen():
        with z.view.op.open(URL + "/api/live", timeout=20) as r:
            for l in r:
                if l.startswith(b"data:"): got.append(time.time())
                if len(got) > 1: return
    t = threading.Thread(target=listen, daemon=True); t.start(); until(lambda: got, 5); time.sleep(.3); w = next(x for x in op.st["sheets"] if x["m"] == L and x["state"] == "wait"); t0 = time.time(); op.must("sheet.run", machine=L, file=w["file"]); t.join(5); check("another tablet hears of a change in less than a second", len(got) > 1 and got[1] - t0 < 1, got and got[-1] - t0)
with section("the press brake: pieces"):
    plates = lambda: {p["key"]: p for p in op("GET", "/api/bend")[1]}; [op.do("sheet.wait", machine=L, file=x["file"]) for x in op.st["sheets"] if x["state"] in ("run", "hold")]
    for x in [x for x in op.st["sheets"] if x["file"] in ("21_1.CNC", "21_2.CNC", "22_1.CNC", "0148P1.NCP")]:
        for n in range(x["done"], x["times"]): op.do("sheet.cut", machine=x["m"], file=x["file"], done=n)
    mine = {k: 0 for k in plates()}; bad = []
    for k, p in plates().items(): mine[k] = p["bent"]
    for i in range(600 if LONG else 150):
        V = plates(); ks = R.sample(list(V), R.randint(1, min(3, len(V)))); items = [{"key": k, "seen": V[k]["bent"] if R.random() < .85 else max(0, V[k]["bent"] + R.choice([1, -1])), "n": R.randint(0, max(1, V[k]["all"], V[k]["cut"]))} for k in ks]; ok = all(x["seen"] == mine[x["key"]] and x["n"] != x["seen"] for x in items) and sum(x["n"] - x["seen"] for x in items); r = op.do("bend.set", machine=K, items=items)
        if r[0] == 200 and all(x["seen"] == mine[x["key"]] for x in items): mine |= {x["key"]: x["n"] for x in items}
        elif r[0] == 200: bad.append((i, "took a number that somebody had changed", items))
        elif ok and r[0] != 200 and all(x["n"] <= max(V[x["key"]]["all"], V[x["key"]]["cut"]) for x in items): bad.append((i, "refused", r, items))
        V = plates(); wrong = [(k, V[k]["bent"], mine[k]) for k in V if V[k]["bent"] != mine[k]]
        if wrong: bad.append((i, wrong[:2])); mine = {k: p["bent"] for k, p in V.items()}
        if any(not 0 <= p["ready"] <= max(0, max(p["cut"], p["all"])) or p["ready"] and p["bent"] >= p["all"] and p["bent"] >= p["cut"] for p in V.values()): bad.append((i, "ready is wrong", [(p["key"], p["all"], p["cut"], p["bent"], p["ready"]) for p in V.values()][:3]))
        if len(bad) > 3: break
    note("One piece more here and one less there in the same window is refused (the sum is 0; the button is gray). The person has to do it in two steps, and nothing tells why.")
    check("bent pieces add up after every step", not bad, bad[:3])
with section("the history"):
    h, n = [], None
    while True:
        l = op("GET", "/api/history" + (f"?before={n}" if n else ""))[1]
        if not l: break
        h += l; n = l[-1]["id"]
        if len(h) > 20000: break
    same("page by page it is all there, once", len(h), int(one("SELECT count(*) FROM event"))); same("the newest first", [x["id"] for x in h], sorted((x["id"] for x in h), reverse=True)); check("with a name each", all(x["by"] for x in h))
finish()
