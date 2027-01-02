"""The NC view. What the pages find in a program (frontend/src/draw, run in Node) is compared with an independent reader (nctool.py); then the same on the
screen: the numbers, the colors, the line of the code, where to go on after a stop, the report. Needs frontend/node_modules (npm ci)."""
import math, tempfile
from playwright.sync_api import sync_playwright
from lib import *
import nctool, sample
print(f"(SEED={SEED})"); JS = """import { readNc, areaOf, lengthOf } from "%s/frontend/src/draw/nc"; import { readFileSync } from "node:fs";
const F = (k) => JSON.parse(readFileSync("%s/backend/src/Detel.Api/Formats/" + k + ".json", "utf8")), laser = F("laser"), plasma = F("plasma");
console.log(JSON.stringify(JSON.parse(readFileSync(0, "utf8")).map(({ text, size }) => { const r = readNc(text, size, /G980/.test(text) ? laser : plasma); return { w: r.w, h: r.h, starts: r.starts, cuts: r.cuts.map((c) => ({ kind: c.kind, n: c.pts.length, a: c.pts[0], b: c.pts.at(-1), len: lengthOf(c.pts), line: c.line, block: c.block, place: c.place?.no ?? 0, what: c.what })), parts: r.parts.map((p) => ({ name: p.name, box: p.box, holes: p.holes.length, area: areaOf(p.out) - p.holes.reduce((a, q) => a + areaOf(q), 0), last: p.last })) }; })));""" % (ROOT, ROOT)
def pages(l):
    with tempfile.TemporaryDirectory() as d:
        open(f"{d}/x.ts", "w").write(JS); e = subprocess.run([os.path.join(ROOT, "frontend/node_modules/.bin/esbuild"), f"{d}/x.ts", "--bundle", "--platform=node", "--log-level=error", f"--outfile={d}/x.cjs", "--format=cjs"], capture_output=True, text=True); assert e.returncode == 0, e.stderr
        r = subprocess.run(["node", "--max-old-space-size=4000", f"{d}/x.cjs"], input=json.dumps(l), capture_output=True, text=True); assert r.returncode == 0, r.stderr[-900:]; return json.loads(r.stdout)
def compare(what, text, r, placed=None, size=None):
    w, h, cuts = nctool.read(text); bad = []
    if size: w, h = size
    if (r["w"], r["h"]) != (w, h): bad.append(f"sheet {r['w']} x {r['h']}, not {w} x {h}")
    if len(cuts) != len(r["cuts"]): return [f"{what}: {len(r['cuts'])} cuts, not {len(cuts)}"]
    for i, (c, x) in enumerate(zip(cuts, r["cuts"])):
        for n, got, want, tol in (("begins at X", x["a"][0], c.pts[0].real, .01), ("begins at Y", h - x["a"][1], c.pts[0].imag, .01), ("ends at X", x["b"][0], c.pts[-1].real, .01), ("ends at Y", h - x["b"][1], c.pts[-1].imag, .01), ("length", x["len"], c.length, .006 * c.length + .02)):
            if abs(got - want) > tol: bad.append(f"cut {i + 1} {n} {got:.3f}, not {want:.3f}")
        if x["kind"] != c.kind: bad.append(f"cut {i + 1} is '{x['kind']}', not '{c.kind}'")
        if x["place"] != c.place or x.get("block") != c.block: bad.append(f"cut {i + 1}: go on at part {x['place']} block {x.get('block')}, not {c.place} {c.block}")
    if placed is not None:
        if len(r["parts"]) != len(placed): bad.append(f"{len(r['parts'])} parts, not {len(placed)}")
        free = list(r["parts"])
        for q in placed:
            name, holes, (wx, wy, X, Y) = q[0], q[1][3], nctool.lies(q); hit = next((p for p in free if abs((p["box"][0] + p["box"][2]) / 2 - (wx + X) / 2) < 1 and abs(h - (p["box"][1] + p["box"][3]) / 2 - (wy + Y) / 2) < 1), None)
            if not hit: bad.append(f"no part {name} at {wx:.0f}, {wy:.0f}"); continue
            free.remove(hit)
            if hit["name"] != name: bad.append(f"part {name} is called {hit['name']!r}")
            if hit["holes"] != len(holes): bad.append(f"{name}: {hit['holes']} holes, not {len(holes)}")
            if max(abs(hit["box"][2] - hit["box"][0] - (X - wx)), abs(hit["box"][3] - hit["box"][1] - (Y - wy))) > .5: bad.append(f"{name}: size {hit['box']}, not {X - wx:.1f} x {Y - wy:.1f}")
        # one step for each placed part, and each step begins with its first cut
        starts = [i for i, c in enumerate(cuts) if not i or c.place != cuts[i - 1].place]
        if r["starts"] != starts: bad.append(f"the steps begin at {r['starts'][:9]}, not {starts[:9]}")
    return [f"{what}: {x}" for x in bad]
with section("random laser programs, read twice"):
    N = 1500 if LONG else 250; l = []
    for i in range(N): r = random.Random(SEED * 10000 + i); l.append(nctool.laser(f"n{i}", r, W=r.choice([3000, 2000, 4000]), H=r.choice([1500, 1000, 2000]), most=r.randint(1, 14), rest=r.choice([None, None, 1900]), angles=r.choice([(0,), (0, 90, 180, 270), (0, 90, 37.5, 200)]), eol=r.choice(["\r\n", "\n"])))
    out = pages([{"text": t} for t, _ in l]); bad = [x for i, ((t, p), r) in enumerate(zip(l, out)) for x in compare(f"program {i}", t, r, p)]; check(f"{N} programs: every cut, part, name, hole, step and the place to go on", not bad, bad[:5])
    from orders import DRAWINGS   # noqa: the sample's names are real drawings of the made-up orders
with section("plasma: one path, no names"):
    names = list(sample.PARTS); l = []; R = random.Random(SEED)
    for i in range(40):
        placed, x = [], 10
        for _ in range(R.randint(1, 5)):
            p = R.choice(names); w, h, _ = sample.PARTS[p]
            if x + w + 20 < 6000: placed.append((p, x, R.randint(1, 50) * 10, 0)); x += w + 40
        l.append((sample.plasma(f"p{i}", placed), placed))
    out = pages([{"text": t, "size": {"w": 6000, "h": 1500}} for t, _ in l]); bad = [x for i, ((t, p), r) in enumerate(zip(l, out)) for x in compare(f"program {i}", t, r, size=(6000, 1500))]; bad += [f"program {i}: {len(r['parts'])} parts, not {len(p)}" for i, ((_, p), r) in enumerate(zip(l, out)) if len(r["parts"]) != len(p)]; bad += [f"program {i}: holes" for i, ((_, p), r) in enumerate(zip(l, out)) if sum(x["holes"] for x in r["parts"]) != sum(len(sample.PARTS[q][2]) for q, *_ in p)]; check("40 programs: every cut, part and hole", not bad, bad[:5])

# ---- on the screen -----------------------------------------------------------------------------------------------------
z = Shop(); r = random.Random(SEED + 1); SHOW = {}
for i, (most, rest, ang) in enumerate(((5, None, (0, 90)), (12, 2300, (0, 90, 180, 270)), (3, None, (0,)))): t, p = nctool.laser(f"4{i}_1", r, most=most, rest=rest, angles=ang, fill=.75); SHOW[f"4{i}_1"] = (t, p); z.put(f"4{i}_1.CNC", t)
z.look()
PLATE = """() => { const c = document.querySelector('#stage>canvas'), r = c.getBoundingClientRect(), k = c.width / r.width, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let X = 1e9, Y = 1e9, x = -1, y = -1;
  const row = (j) => { let n = 0; for (let i = 0; i < c.width; i += 3) if (d[(j * c.width + i) * 4 + 3] > 200) n++; return n * 3; }, col = (i) => { let n = 0; for (let j = 0; j < c.height; j += 3) if (d[(j * c.width + i) * 4 + 3] > 200) n++; return n * 3; };
  let mr = 0, mc = 0; for (let j = 0; j < c.height; j++) mr = Math.max(mr, row(j)); for (let i = 0; i < c.width; i++) mc = Math.max(mc, col(i));
  for (let j = 0; j < c.height; j++) if (row(j) > mr * .7) { Y = Math.min(Y, j); y = Math.max(y, j); } for (let i = 0; i < c.width; i++) if (col(i) > mc * .7) { X = Math.min(X, i); x = Math.max(x, i); }
  return [r.left + X / k, r.top + Y / k, (x - X) / k, (y - Y) / k]; }"""
PIX = """(l) => { const c = document.querySelector('#stage>canvas'), r = c.getBoundingClientRect(), k = c.width / r.width, g = c.getContext('2d'); return l.map(([x, y]) => [...g.getImageData(Math.round((x - r.left) * k), Math.round((y - r.top) * k), 1, 1).data].slice(0, 3)); }"""
def color(c): return "green" if c[1] > c[0] + 40 and c[1] > c[2] + 60 else "yellow" if c[0] > 220 and c[1] > 180 and c[2] < 160 else "white" if min(c) > 225 else "other"
with sync_playwright() as p:
    b = browser(p)
    for dev in ("tablet", "screen24", "tablet-upright"):
        with section(f"{dev}: the picture is the program", lambda: d.g):
            d = Tablet(b, dev); g = d.g
            for name, (text, placed) in SHOW.items():
                if dev == "tablet-upright": d.press(d.btn("list"))
                d.press(d.row(name)); g.locator("#head h2").get_by_text(name).wait_for(); d.settle(500); W, H, cuts = nctool.read(text); steps = [i for i, c in enumerate(cuts) if not i or c.place != cuts[i - 1].place]; s = g.get_by_label(T["stepsMade"]); same(f"{name}: the slider goes over all steps", s.get_attribute("max"), str(len(steps)))
                s.fill("0"); d.settle(); x, y, w, h = g.evaluate(PLATE); near(f"{name}: the sheet is not distorted", w / h, W / H, .03); at = lambda q: (x + q.real / W * w, y + (H - q.imag) / H * h)
                spots = [[at(v) for v in nctool.material(q)] for q in placed]; most = lambda l: max(set(l), key=l.count)
                for k in sorted({0, 1, len(placed) // 2, len(steps)}):
                    s.fill(str(k)); d.settle(); c = [most([color(v) for v in g.evaluate(PIX, l_)]) for l_ in spots]; done = {cc.place for i, cc in enumerate(cuts) if i >= (steps[k] if k < len(steps) else len(cuts))}; want = ["green" if i + 1 not in done else "white" for i in range(len(placed))]
                    same(f"{name}, after {k} steps: the parts that are cut are green, the others white", c, want)
                    n = sum(i + 1 not in done for i in range(len(placed))); check(f"{name}, after {k} steps: the line below counts the same", d.text("partsN", a=n, b=len(placed)) in g.locator("#foot").inner_text(), g.locator("#foot").inner_text())
                g.locator("#src").get_by_role("button", name=T["code"]).click(); d.press(d.btn("byCut")); c_ = g.get_by_label(T["cutsMade"]); same(f"{name}: by cuts the slider goes over all cuts", c_.get_attribute("max"), str(len(cuts)))
                for k in sorted({0, 1, len(cuts) // 2, len(cuts) - 1}):
                    c_.fill(str(k)); d.settle(200); q = cuts[k]; f = g.locator("#foot").inner_text(); say = f"#530 = {q.place}, #529 = {q.block // 10}"; check(f"{name}, {k} cuts made: it says where to go on, {say}", say in f, f); on = g.evaluate("Math.round(document.querySelector('#code .on').offsetTop / document.querySelector('#code .on').offsetHeight)"); same(f"{name}, {k} cuts made: the code shows the line where that cut begins", on, q.line)
                g.locator("#src").get_by_role("button", name=T["code"]).click(); d.press(d.btn("byPart"))
            d.shot(f"{dev}-nc"); check(f"{dev}: no error in the browser", not d.errors, d.errors[:3])
        d.close()
    with section("the slider and its buttons", lambda: d.g):
        d = Tablet(b); g = d.g; d.press(d.row("41_1")); text, placed = SHOW["41_1"]; _, _, cuts = nctool.read(text); steps = [i for i, c in enumerate(cuts) if not i or c.place != cuts[i - 1].place]; s = lambda: int(g.locator("#strip input").input_value()); d.settle(400); same("it begins at 0", s(), 0)
        d.press(d.btn("partNext")); d.press(d.btn("partNext")); same("part forward, twice", s(), 2); d.press(d.btn("partBack")); same("and back", s(), 1); [d.press(d.btn("partBack")) for _ in range(3)]; same("never before the beginning", s(), 0)
        r_ = g.locator("#strip input").bounding_box(); F_ = Fingers(g); F_.drag((r_["x"] + 14, r_["y"] + r_["height"] / 2), (r_["x"] + r_["width"] * .5, r_["y"] + r_["height"] / 2)); d.settle(); near("the slider follows a finger", s() / len(steps), .5, .12)
        k = next(i for i, x_ in enumerate(steps) if (steps + [len(cuts)])[i + 1] - x_ > 1); g.locator("#strip input").fill(str(k)); k0 = k; d.press(d.btn("byCut")); near("from parts to cuts it stays where it was", s(), steps[k], 0); d.press(d.btn("cutNext")); d.press(d.btn("byPart")); check("in the middle of a part and back to parts: at the start of that part, never further", s() == k, (s(), k))
        d.press(d.btn("play")); check("play runs to the end by itself and stops", until(lambda: s() == len(steps) and d.btn("play").count(), 30)); d.press(d.btn("play")); d.settle(1200); check("play at the end begins from the start", 0 < s() < len(steps), s()); d.press(d.btn("stop")); k = s(); d.settle(900); same("stopped it stands", s(), k)
        d.press(d.btn("play")); d.press(d.row("40_1")); d.settle(300); d.press(d.row("41_1")); d.settle(600); k = s(); d.settle(900); same("another sheet stops it", s(), k)
    with section("stopped in the middle", lambda: d.g):
        d.press(d.btn("byCut")); M_ = steps[k0] + 1; g.locator("#strip input").fill(str(M_)); d.press(d.btn("savePart")); check("written down for everybody", until(lambda: z.op.sheet("41_1.CNC")["step"] == M_)); d2 = Tablet(b, "laptop", "Zaslon"); d2.row("41_1").click(); d2.settle(500); same("another tablet opens it there, cut by cut", (d2.g.locator("#strip input").input_value(), d2.btn("byCut").get_attribute("aria-pressed")), (str(M_), "true")); check("a viewer cannot write it", d2.btn("savePart").count() == 0 and d2.btn("clearPart").count() == 0); d2.close(); d.press(d.btn("clearPart")); check("and cleared", until(lambda: z.op.sheet("41_1.CNC")["step"] is None)); d.settle(); same("the slider is back at 0", g.locator("#strip input").input_value(), "0")
    with section("a tap on a part", lambda: d.g):
        for src in ("src.nc", "src.nest"):
            d.press(d.row("41_1")); d.press(d.btn(src)); d.settle(400); x, y, w, h = g.evaluate(PLATE); W, H, _ = nctool.read(text)
            for q in (placed[0], placed[-1]):
                v = nctool.material(q)[0]; no = re.sub(r"_P.*", "", q[0]); (g.touchscreen.tap)(x + v.real / W * w, y + (H - v.imag) / H * h); d.settle(); check(f"{T[src]}: says which part it is, or that KOS does not know it", no in g.locator("#foot").inner_text(), (no, g.locator("#foot").inner_text())); g.touchscreen.tap(x + v.real / W * w, y + (H - v.imag) / H * h); d.settle(150)
            check(f"{T[src]}: a second tap lets it go", no not in g.locator("#foot").inner_text() or src == "src.nc", g.locator("#foot").inner_text())
    with section("zoom", lambda: d.g):
        x, y, w, h = g.evaluate(PLATE); m = (x + w / 2, y + h / 2); F_.pinch(*m, 40, 90); d.settle(400); w2 = g.evaluate(PLATE); check("two fingers make it bigger", w2[2] > w * 1.3 or w2[3] > h * 1.3, (w, w2)); d.shot("zoomed"); d.press(d.btn("fit")) if d.btn("fit").count() else d.press(g.locator("#stage button").last); d.settle(400); near("the whole sheet again", g.evaluate(PLATE)[2], w, 2); F_.pinch(*m, 120, 6); [F_.pinch(*m, 120, 6) for _ in range(4)]; d.settle(400); check("made as small as it goes, the sheet is still there", g.evaluate(PLATE)[2] > w * .4, g.evaluate(PLATE)); d.press(d.btn("fit")) if d.btn("fit").count() else None
    with section("the report", lambda: d.g):
        for name, (text, placed) in SHOW.items():
            d.press(d.row(name)); d.press(d.btn("src.rep")); d.settle(500); W, H, cuts = nctool.read(text); v = {T_: g.locator(".rp-g div, .rp-h div", has=g.locator(".k", has_text=re.compile(f"^{re.escape(T_)}$"))).locator("b").inner_text() for T_ in (T["rp.pierces"], T["rp.len"], T["rp.marks"], T["rp.pcs"], T["rp.size"], T["rp.kgSheet"], T["rp.kgParts"], T["rp.program"])}; f = lambda s_: float(re.sub(r"[^\d,.-]", "", s_).replace(",", ".")); cut = [c for c in cuts if c.kind != "mark"]
            area = sum(nctool.area(q[1]) for q in placed)
            same(f"{name}: pierces, markings, pieces, size, program", (v[T["rp.pierces"]], v[T["rp.marks"]], v[T["rp.pcs"]], v[T["rp.size"]], v[T["rp.program"]]), (str(len(cut)), str(len(cuts) - len(cut)), str(len(placed)), f"{W:.0f} × {H:.0f}", name + ".CNC")); L_ = sum(c.length for c in cut) / 1000; near(f"{name}: meters cut", f(v[T["rp.len"]]), L_, .06 + L_ * .006); near(f"{name}: kg of the sheet", f(v[T["rp.kgSheet"]]), W * H * 5 * 7.85e-6, .6); near(f"{name}: kg of the parts", f(v[T["rp.kgParts"]]), area * 5 * 7.85e-6, .6 + area * 5 * 7.85e-8)
        d.press(d.btn("print")); check("the print button prints", g.evaluate("window.PRINTED") == 1); d.shot("report"); check("no error in the browser", not d.errors, d.errors[:3]); d.close()
    b.close()
finish()
