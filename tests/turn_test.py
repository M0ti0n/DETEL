"""Turning a laser program by 90, 180 and 270 degrees. A wrong one is scrap, or a crash of the head, so every point of every cut is compared: the turned
program has to be the old one, turned as a whole, and nothing else in the file may change. The reader is nctool.py, not DETEL's."""
import cmath, math
from playwright.sync_api import sync_playwright
from lib import *
import nctool
print(f"(SEED={SEED})"); z = Shop(kos=False, drawings=False); op, L = z.op, z.L; os.chmod(z.laser, 0o777)
def faults(old, new, deg, tw=0, th=0):
    """what is wrong with new as old turned by deg"""
    W, H, A = nctool.read(old); w, h, B = nctool.read(new); A = [c for c in A if c.kind != "rest"]; bad = []
    if any(c.kind == "rest" for c in B): bad.append("the remnant cut is still there")
    B = [c for c in B if c.kind != "rest"]
    if len(A) != len(B): return [f"{len(B)} cuts, not {len(A)}"]
    want = ((W, H) if deg == 180 else (H, W)); want = (min(want[0], tw or 1e9), min(want[1], th or 1e9))
    if (w, h) != want: bad.append(f"the sheet is {w} x {h}, not {want}")
    e = cmath.exp(1j * math.radians(deg)); a, b = nctool.box(A), nctool.box(B); T_ = [[p * e for p in c.pts] for c in A]; x0, y0 = min(p.real for l in T_ for p in l), min(p.imag for l in T_ for p in l); corner, d = complex(a[0] - x0, a[1] - y0), B[0].pts[0] - T_[0][0]
    if abs(corner - d) > .1: bad.append(f"the lower left corner of the nest moved by {abs(corner - d):.3f} mm")   # some hundredths, the same for all parts: how finely an arc is looked at
    far = [(abs(q - (p + d)), i) for i, (l, c) in enumerate(zip(T_, B)) for p, q in zip(l, c.pts)]; m = max(far)
    if m[0] > .004: bad.append(f"cut {m[1] + 1} is {m[0]:.3f} mm away from where it has to be")
    if any(x.kind != y.kind or x.name != y.name or x.block != y.block for x, y in zip(A, B)): bad.append("the order, the kind or the part of a cut changed")
    if b[0] < min(0, a[0]) - .06 or b[1] < min(0, a[1]) - .06 or b[2] > w + .06 or b[3] > h + .06: bad.append(f"it cuts beside the sheet: {b} on {w} x {h}")
    # nothing else in the file
    x, y = old.split("\n"), new.split("\n")
    if len(x) != len(y): return [*bad, "lines are missing or added"]
    for i, (p, q) in enumerate(zip(x, y)):
        if p != q and not (re.search(r"G980", p) or re.match(r"#70[89]=", p)): bad.append(f"line {i + 1} changed: {p!r} -> {q!r}")
        if p != q and "G980" in p and re.sub(r"[XYR][-\d.]+", "", p) != re.sub(r"[XYR][-\d.]+", "", q) and "REMNANT" not in q: bad.append(f"line {i + 1}: more than X, Y and R changed: {p!r} -> {q!r}")
        if re.search(r"[XYR]-0\b(?!\.)|\d\.\d{4}|[eE][-+]?\d{2,}", q) and "G980" in q: bad.append(f"line {i + 1}: a number the control may not take: {q!r}")
    return bad
def made(seed):
    r = random.Random(seed); big = r.random() < .3
    return nctool.laser("70_1", r, W=r.choice([3000, 2000, 1500]), H=r.choice([1500, 1000]), most=r.randint(1, 9), rest=r.choice([None, 1200]), angles=r.choice([(0,), (0, 90, 180, 270), (0, 45, 200.5)]), margin=r.choice([10, 0, 37.5]), fill=1.0 if big else r.uniform(.35, .7), eol=r.choice(["\r\n", "\r\n", "\n"]))[0]
with section("random programs by 90, 180 and 270"):
    N = 400 if LONG else 90; bad, refused, turned_ = [], 0, 0
    for i in range(N):
        tw, th = random.Random(i).choice([(0, 0), (0, 0), (3000, 1500), (2000, 0)]); z.a("PUT", f"/api/machines/{L}", tableW=tw, tableH=th); t = made(SEED * 1000 + i); z.put("70_1.CNC", t); z.look(); W, H, cuts = nctool.read(t); cuts = [c for c in cuts if c.kind != "rest"]
        for deg in (90, 180, 270):
            r = op("GET", f"/api/turn?machine={L}&file=70_1.CNC&deg={deg}")
            if not cuts: bad += [] if r[0] == 400 else [(i, deg, "an empty program was turned")]; continue
            b = nctool.box(cuts); need = (b[0] + b[2] - b[0], b[1] + b[3] - b[1]) if deg == 180 else (b[0] + b[3] - b[1], b[1] + b[2] - b[0]); sheet = (W, H) if deg == 180 else (H, W); sheet = (min(sheet[0], tw or 1e9), min(sheet[1], th or 1e9)); ok = need[0] <= sheet[0] + .001 and need[1] <= sheet[1] + .001
            if r[0] == 200: turned_ += 1; bad += [(i, deg, f) for f in faults(t, r[1]["text"], deg, tw, th)] + ([] if ok or abs(need[0] - sheet[0]) < .01 else [(i, deg, f"does not fit ({need} on {sheet}) but was turned")])
            else: refused += 1; bad += [(i, deg, "refused although it fits", r, need, sheet)] if ok and min(sheet[0] - need[0], sheet[1] - need[1]) > .01 else []
    check(f"{turned_} turned, {refused} refused because they do not fit: every point is right, and nothing else in the file changed", not bad, bad[:4]); check("enough of both were tried", turned_ > N * .6 and refused > 3, (turned_, refused))
with section("saved, read back, turned further"):
    t = nctool.laser("71_1", random.Random(5), W=2000, H=2000, most=5, fill=.6)[0]; f = z.put("71_1.CNC", t); z.look(); was = f.read_bytes(); st = f.stat().st_mtime_ns
    for deg in (90, 180, 270):
        look = op("GET", f"/api/turn?machine={L}&file=71_1.CNC&deg={deg}")[1]["text"]; r = op("POST", "/api/turn", machine=L, file="71_1.CNC", deg=deg, replace=False); same(f"{deg}: saved beside the original", r, [200, {"file": f"71_1_R{deg}.CNC"}] if isinstance(r, list) else (200, {"file": f"71_1_R{deg}.CNC"})); b = (z.laser / f"71_1_R{deg}.CNC").read_bytes().decode("latin-1"); check(f"{deg}: the file is what was shown", b == look); check(f"{deg}: right to the point", not faults(t, b, deg), faults(t, b, deg)[:3])
    check("the original is the same to the byte, and its date too", f.read_bytes() == was and f.stat().st_mtime_ns == st); a90 = (z.laser / "71_1_R90.CNC").read_text(encoding="latin-1"); z.put("72_1.CNC", a90); z.look(); b = op("GET", f"/api/turn?machine={L}&file=72_1.CNC&deg=90")[1]["text"]; c180 = (z.laser / "71_1_R180.CNC").read_text(encoding="latin-1"); far = max(abs(p - q) for x, y in zip(nctool.read(b)[2], nctool.read(c180)[2]) for p, q in zip(x.pts, y.pts)); near("twice 90 is 180 [mm]", far, 0, .003)
    z.put("72_1.CNC", b); z.look(); c = op("GET", f"/api/turn?machine={L}&file=72_1.CNC&deg=180")[1]["text"]; A, B = nctool.read(t)[2], nctool.read(c)[2]; near("and all the way round it is the original again [mm]", max(abs(p - q) for x, y in zip([x for x in A if x.kind != "rest"], B) for p, q in zip(x.pts, y.pts)), 0, .005)
    x = op.sheet("71_1.CNC"); same("the list shows one sheet with three turned programs", ([q["deg"] for q in x["turns"]], all(q["ok"] for q in x["turns"]), [s["file"] for s in op.st["sheets"] if "_R" in s["file"]]), ([90, 180, 270], True, [])); r = op("POST", "/api/turn", machine=L, file="71_1_R90.CNC", deg=90, replace=False); check("a turned one is not turned again", r[0] in (400, 404), r)
with section("the table of the machine"):
    t = nctool.laser("73_1", random.Random(3), W=3000, H=1500, most=3, fill=.4)[0]; z.put("73_1.CNC", t); z.look(); b = nctool.box(nctool.read(t)[2]); need = (b[0] + b[3] - b[1], b[1] + b[2] - b[0])
    z.a("PUT", f"/api/machines/{L}", tableW=int(need[0]) + 5, tableH=int(need[1]) + 5); r = op("GET", f"/api/turn?machine={L}&file=73_1.CNC&deg=90"); check("just fits: turned, and the sheet is no larger than the table", r[0] == 200 and not faults(t, r[1]["text"], 90, int(need[0]) + 5, int(need[1]) + 5), r if r[0] != 200 else faults(t, r[1]["text"], 90, int(need[0]) + 5, int(need[1]) + 5)); z.a("PUT", f"/api/machines/{L}", tableW=int(need[0]) - 5); r = op("POST", "/api/turn", machine=L, file="73_1.CNC", deg=90, replace=False); check("5 mm too narrow: refused with the sizes, nothing saved", is_code(r, 400, "turnNoFit") and set(r[1]["args"]) == {"w", "h", "sw", "sh"} and not (z.laser / "73_1_R90.CNC").exists(), r); z.a("PUT", f"/api/machines/{L}", tableW=0, tableH=0)
with section("programs that must not be turned"):
    base = nctool.laser("74_1", random.Random(4), most=2, fill=.4)[0]; first = next(l for l in base.split("\r\n") if "G980" in l); try_ = lambda t: (z.put("74_1.CNC", t), z.look(), op("GET", f"/api/turn?machine={L}&file=74_1.CNC&deg=90"))[2]
    for what, t in (("a cut in the main program", base.replace("N9100", "G0 X5 Y5\r\nM98P8036\r\nG1 X100 Y5\r\nG65P8041H#513\r\nN9100")), ("a move in the main program", base.replace("N9100", "G0 X500 Y500\r\nN9100")), ("a placement with a variable", base.replace(first, first.replace(" X", " X#5+", 1))), ("no placements", "%\r\n:0100(x)\r\nG0 X10 Y10\r\nM98P8036\r\nG1 X100 Y10\r\nG65P8041H#513\r\nM30\r\n%"), ("no cuts", "%\r\n:0100(x)\r\nM30\r\n%")): r = try_(t); check(f"{what}: refused with a reason", r[0] == 400 and r[1]["code"].startswith("turn"), r)
    r = op("GET", f"/api/turn?machine={z.P}&file=0149P1.NCP&deg=90"); check("a plasma program", is_code(r, 400, "turnLaser"), r)
    z.put("75_1.CNC", nctool.laser("75_1", random.Random(8), W=2000, H=2000, most=3, fill=.5)[0]); z.look(); op.must("sheet.run", machine=L, file="75_1.CNC"); r = op("POST", "/api/turn", machine=L, file="75_1.CNC", deg=90, replace=False); check("one that is being cut", is_code(r, 400, "turnBegun"), r); op.must("sheet.cut", machine=L, file="75_1.CNC", done=0); r = op("POST", "/api/turn", machine=L, file="75_1.CNC", deg=90, replace=False); check("one that is cut", is_code(r, 400, "turnBegun"), r); r = z.view("POST", "/api/turn", machine=L, file="71_1.CNC", deg=90, replace=True); check("by a viewer", is_code(r, 403, "viewOnly"), r); check("none of them left a file", not list(z.laser.glob("7[45]_*_R*")) and not list(z.laser.glob(".detel*")))
with section("two people turn the same program at once"):
    res = []; [p.unlink() for p in z.laser.glob("71_1_R*")]; z.look(); T_ = [threading.Thread(target=lambda: res.append(User("Operater 1", "abc")("POST", "/api/turn", machine=L, file="71_1.CNC", deg=90, replace=False)[0])) for _ in range(6)]; [x.start() for x in T_]; [x.join() for x in T_]; check("one whole file, nobody gets an error of the server", max(res) < 500 and 200 in res and not faults(t := (z.laser / "71_1.CNC").read_bytes().decode("latin-1"), (z.laser / "71_1_R90.CNC").read_bytes().decode("latin-1"), 90) and not list(z.laser.glob(".detel*")), res)

# ---- on the screen --------------------------------------------------------------------------------------------------------
FILL = """(sel) => { const c = document.querySelector(sel), g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let n = 0, all = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 200) all++; if (d[i + 3] > 200 && d[i] > 225 && d[i + 1] > 235 && d[i + 2] > 235) n++; } return n / all; }"""
with sync_playwright() as p:
    b = browser(p); t = (z.laser / "71_1.CNC").read_bytes().decode("latin-1"); [x.unlink() for x in z.laser.glob("71_1_R*")]; z.look()
    for dev in ("tablet", "screen24", "phone"):
        with section(f"{dev}: the window", lambda: d.g):
            d = Tablet(b, dev); g = d.g
            if dev == "phone": d.press(d.btn("list"))
            d.press(d.row("71_1")); d.settle(500); d.press(d.btn("turn")); D = d.dlg; D.locator("canvas").wait_for()
            for deg in (90, 180, 270):
                d.press(D.get_by_role("button", name=f"{deg}°", exact=True)); d.settle(700); w, h, B = nctool.read(op("GET", f"/api/turn?machine={L}&file=71_1.CNC&deg={deg}")[1]["text"]); q = nctool.box([c for c in B])
                near(f"{deg}: says how much room it takes, as the parts reach (X)", float(re.search(r"do (\d+) × (\d+)", D.inner_text())[1]), max(c.pts[k].real for c in B for k in range(len(c.pts))), 5.5); near(f"{deg}: and Y", float(re.search(r"do (\d+) × (\d+)", D.inner_text())[2]), max(p_.imag for c in B for p_ in c.pts), 5.5); check(f"{deg}: the button says the name of the file", f"71_1_R{deg}.CNC" in D.locator(".btn.main").inner_text()); check(f"{deg}: the picture shows parts on the sheet", .02 < g.evaluate(FILL, "#turn canvas") < .9); r = g.evaluate("() => { const r = document.querySelector('#turn canvas').getBoundingClientRect(); return r.width > 100 && r.height > 80; }"); check(f"{deg}: and is large enough to see", r); d.shot(f"{dev}-{deg}")
            box = D.bounding_box(); check("the window fits on the screen", box["x"] >= 0 and box["y"] >= 0 and box["x"] + box["width"] <= d.d["w"] and box["y"] + box["height"] <= d.d["h"], box); d.press(d.btn("cancel", D)); check("canceled: nothing is saved", not list(z.laser.glob("71_1_R*")))
            d.press(d.btn("turn")); d.press(D.get_by_role("button", name="180°", exact=True)); d.settle(500); d.press(D.locator(".btn.main")); check("saved, and it says what to load at the machine", until(lambda: "71_1_R180.CNC" in d.toast(), 6), d.toast()); check("the view shows the turned one", until(lambda: g.locator("#src").get_by_role("button", name="180°", exact=True).get_attribute("aria-pressed") == "true", 5)); check("and says beside it which file that is", d.text("turnLoad", f="71_1_R180.CNC") in g.locator("#src").inner_text()); check("the list marks the sheet, and has no second row for it", until(lambda: "180°" in g.locator("#list .jr", has_text="71_1").text_content(), 6) and g.locator("#list .jr", has_text="71_1").count() == 1 and g.locator("#list .jr .rt.run").count() == 0); d.shot(f"{dev}-turned"); d.press(d.btn("turnNone")); d.settle(300); check("as it is: the original again", d.text("turnLoad", f="71_1_R180.CNC") not in g.locator("#src").inner_text())
            z.put("71_1.CNC", t.replace("#710=5", "#710=6")); check("the program changed since: the mark in the list is yellow", until(lambda: g.locator("#list .jr .rt.run").count() == 1, 20)); check("the program changed since: it says so", until(lambda: (d.settle(500), d.press(g.locator("#src").get_by_role("button", name="180°", exact=True)), d.text("turnOld", f="71_1_R180.CNC") in g.locator("#src").inner_text())[2], 20)); d.press(d.btn("turn")); d.press(D.get_by_role("button", name="180°", exact=True)); d.settle(500); d.press(D.locator(".btn.main")); check("saving again asks before it replaces the old one", until(lambda: d.btn("turnReplace").count(), 6)); old = (z.laser / "71_1_R180.CNC").read_bytes(); d.press(d.btn("cancel")); check("canceled: the old one stays", (z.laser / "71_1_R180.CNC").read_bytes() == old); d.press(d.btn("turn")); d.press(D.get_by_role("button", name="180°", exact=True)); d.settle(500); d.press(D.locator(".btn.main")); d.press(d.btn("turnReplace")); check("replaced", until(lambda: (z.laser / "71_1_R180.CNC").read_bytes() != old, 6))
            check("no error in the browser", not d.errors, d.errors[:3]); z.put("71_1.CNC", t); (z.laser / "71_1_R180.CNC").unlink(); z.look()
        d.close()
    with section("one that does not fit", lambda: d.g):
        z.a("PUT", f"/api/machines/{L}", tableW=3000, tableH=1500); z.put("76_1.CNC", nctool.laser("76_1", random.Random(2), W=3000, H=1500, most=20, fill=1)[0]); z.look(); d = Tablet(b); d.press(d.row("76_1")); d.settle(400); d.press(d.btn("turn")); d.settle(900); check("says how much room it needs and how much there is, and cannot be saved", re.search(r"potrebuje [\d,]+ × [\d,]+ mm, prostora je [\d,]+ × [\d,]+ mm", d.dlg.inner_text()) and d.dlg.locator(".btn.main").is_disabled(), d.dlg.inner_text()); d.press(d.dlg.get_by_role("button", name="180°", exact=True)); d.settle(700); check("by 180 it fits", d.dlg.locator(".btn.main").is_enabled(), d.dlg.inner_text()); d.shot("no-fit"); d.close()
    with section("where the button must not be", lambda: d.g):
        d = Tablet(b, "tablet", "Zaslon"); d.press(d.row("71_1")); d.settle(400); check("a viewer has no button to turn", d.btn("turn").count() == 0); d.close(); d = Tablet(b); d.rail("Plazma"); d.settle(400); check("nor has the plasma", d.btn("turn").count() == 0); d.rail("Laser"); d.press(d.row("71_1")); d.settle(300); d.press(d.btn("begin")); d.settle(500); check("nor a sheet that is being cut", d.btn("turn").count() == 0); d.close()
    b.close()
finish()
