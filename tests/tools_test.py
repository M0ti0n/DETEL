"""The measuring tools on a drawing whose sizes are known, as DXF and as PDF: each tool with the mouse, a finger and a pen, close and far, each snap on and
off; what is drawn, moved, saved, taken back, deleted; keys; what a finger must not do. Expected values are calculated here, from the drawing."""
import math
from pathlib import Path
import ezdxf
from playwright.sync_api import sync_playwright
from lib import *
import sample_drawings
print(f"(SEED={SEED})")
# ---- the drawing: an A3 sheet, two views side by side, 1:5 and 1:2, drawn in real millimeters in the model ----
K1, K2, O1, O2 = 5, 2, (40, 60), (290, 80)     # scale and the corner of each view on the sheet
VIEW1 = [("l", 0, 0, 900, 0), ("l", 900, 0, 900, 400), ("l", 900, 400, 600, 600), ("l", 600, 600, 0, 600), ("l", 0, 600, 0, 0), ("c", 200, 200, 40), ("c", 700, 200, 40), ("a", 450, 400, 100, 0, 180), ("l", 350, 400, 550, 400), ("a", 0, 0, 150, 0, 90)]
VIEW2 = [("l", 0, 0, 160, 0), ("l", 160, 0, 160, 100), ("l", 160, 100, 0, 100), ("l", 0, 100, 0, 0), ("c", 80, 50, 20)]
def dxf(path):
    doc = ezdxf.new("R2018", setup=True); doc.units = 4; lay = doc.layout("Layout1"); lay.page_setup(size=(420, 297), margins=(0, 0, 0, 0), units="mm")
    for v in list(lay.query("VIEWPORT")): lay.delete_entity(v)
    msp = doc.modelspace()
    for ents, k, (ox, oy), dx in ((VIEW1, K1, O1, 0), (VIEW2, K2, O2, 5000)):
        for e in ents: msp.add_line((e[1] + dx, e[2]), (e[3] + dx, e[4])) if e[0] == "l" else msp.add_circle((e[1] + dx, e[2]), e[3]) if e[0] == "c" else msp.add_arc((e[1] + dx, e[2]), *e[3:])
        w, h = (900, 600) if k == K1 else (160, 100); lay.add_viewport(center=(ox + w / 2 / k, oy + h / 2 / k), size=(w / k + 8, h / k + 8), view_center_point=(dx + w / 2, h / 2), view_height=h + 8 * k)
    # a dimension as programs draw it: two lines out, a line between, filled arrows; a frame; words
    y = O1[1] - 14; x0, x1 = O1[0], O1[0] + 900 / K1; [lay.add_line((x, O1[1] - 2), (x, y - 2)) for x in (x0, x1)]; lay.add_line((x0, y), (x1, y)); [lay.add_hatch().paths.add_polyline_path([(x, y), (x + 3 * s, y + .5), (x + 3 * s, y - .5)]) for x, s in ((x0, 1), (x1, -1))]; lay.add_text("900", height=4).set_placement(((x0 + x1) / 2, y + 1)); lay.add_lwpolyline([(8, 8), (412, 8), (412, 289), (8, 289)], close=True); lay.add_text("1606-10-02", height=6).set_placement((300, 20)); lay.add_text("M 1:5", height=5).set_placement((60, 200)); doc.saveas(path)
def pdf(path):
    o = ["0.25 w"]
    for ents, k, (ox, oy) in ((VIEW1, K1, O1), (VIEW2, K2, O2)):
        P = lambda x, y: f"{ox + x / k:.4f} {oy + y / k:.4f}"
        for e in ents:
            if e[0] == "l": o.append(f"{P(e[1], e[2])} m {P(e[3], e[4])} l S"); continue
            x, y, r = e[1:4]; a0, a1 = (0, 360) if e[0] == "c" else e[4:]; n = round((a1 - a0) / 90); at = lambda t: (x + r * math.cos(math.radians(t)), y + r * math.sin(math.radians(t))); c = r * .5522847; o.append(f"{P(*at(a0))} m")
            for i in range(n): t, u = a0 + 90 * i, a0 + 90 * (i + 1); p, q = at(t), at(u); o.append(f"{P(p[0] - c * math.sin(math.radians(t)), p[1] + c * math.cos(math.radians(t)))} {P(q[0] + c * math.sin(math.radians(u)), q[1] - c * math.cos(math.radians(u)))} {P(*q)} c")
            o.append("S")
    sample_drawings.pdf(path, ("q %f 0 0 %f 0 0 cm " % (72 / 25.4, 72 / 25.4) + " ".join(o) + " Q").encode())
z = Shop(gnezdo=False); R_ = z.orders / "N26-0668 HOPPER" / "RISBE"; dxf(R_ / "1606-20-02 mere.dxf"); pdf(R_ / "1606-20-02 vektor.pdf"); num = lambda v: f"{v:.2f}".rstrip("0").rstrip(".").replace(".", ",")
def on(view, x, y): k, o = (K1, O1) if view == 1 else (K2, O2); return o[0] + x / k, o[1] + y / k     # real millimeters of a view -> millimeters on the sheet
ENDS = {1: sorted({(e[1], e[2]) for e in VIEW1 if e[0] == "l"} | {(350, 400), (550, 400)}), 2: sorted({(e[1], e[2]) for e in VIEW2 if e[0] == "l"})}
class Sheet:
    """the open drawing: where a place on the sheet is on the screen, a tap there by mouse, finger or pen, what was measured"""
    def __init__(s, d, hand): s.d, s.g, s.hand, s.V = d, d.g, hand, d.g.locator(".view"); s.F, s.P = Fingers(d.g), Pen(d.g)
    def whole(s): s.V.get_by_role("button", name=T["fit"], exact=True).click(); s.d.settle(250); r = s.V.locator(".sheet").bounding_box(); k = min((r["width"] - 16) / 420, (r["height"] - 16) / 297); s.k, s.x, s.y = k, r["x"] + (r["width"] - 420 * k) / 2, r["y"] + (r["height"] + 297 * k) / 2; return s
    def at(s, x, y): return s.x + x * s.k, s.y - y * s.k
    def zoom(s, x, y, f): cx, cy = s.at(x, y); s.g.mouse.move(cx, cy); s.g.mouse.wheel(0, -math.log(f) / .0015); s.k *= f; s.x, s.y = cx - x * s.k, cy + y * s.k; s.d.settle(300)
    def tap(s, x, y, dx=0, dy=0):
        a, b = s.at(x, y); a += dx; b += dy
        s.g.mouse.click(a, b) if s.hand == "mouse" else s.F.hold(a, b) if s.hand == "finger" else s.P.tap(a, b); s.d.settle(60)
    def tool(s, k):
        n = s.V.locator("nav")
        if not n.get_by_role("button", name=T["t.hand"], exact=True).count(): n.get_by_role("button").first.click()
        n.get_by_role("button", name=T[k], exact=True).click()
    @property
    def got(s): return s.V.locator(".mk span").all_inner_texts()
    @property
    def set(s): return s.V.locator(".now circle").count() + s.V.locator(".mk.own").count()     # points and marks this person has set
    @property
    def says(s): return s.V.locator("footer p").inner_text()
    def b(s, k): return s.V.locator("footer").get_by_role("button", name=re.compile("^" + re.escape(T[k])))
    def clear(s):
        for _ in range(60):
            if s.b("undo").is_disabled(): break
            s.b("undo").click()
def val(t): return float(re.sub(r"[^\d,.]", "", t).replace(",", ".")) if re.search(r"\d", t) else None
def open_(d, file):
    d.rail("Krivljenje"); d.settle(300)
    if d.g.locator("#list").is_hidden(): d.press(d.btn("list"))
    d.g.locator("#list select").first.select_option(label="N26-0668 HOPPER WITH GATE"); d.g.locator("#list .dr", has_text="1606-20-02").first.click(); d.g.get_by_label(T["file"], exact=True).select_option(file); d.g.locator(".view .over").wait_for(); d.settle(700)
EXACT = {"1606-20-02 mere.dxf": .006, "1606-20-02 vektor.pdf": .25}
with sync_playwright() as p:
    b = browser(p)
    for file, tol in EXACT.items():
        for hand, dev in (("mouse", "pc"), ("finger", "tablet"), ("pen", "tablet"), ("mouse", "screen24")):
            if file.endswith("pdf") and dev == "screen24": continue
            W = f"{file[-3:].upper()}, {hand}, {dev}"
            with section(f"{W}: every tool", lambda: d.g):
                d = Tablet(b, dev); open_(d, file); s = Sheet(d, hand).whole(); g = d.g
                if file.endswith("pdf"):
                    s.tool("t.dim"); check(f"{W}: a drawing without a scale asks for one before it measures", s.says == T["scaleFirst"], s.says); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); g.get_by_label(T["realSize"]).fill("900"); g.locator(".ask .btn.main").click(); d.settle(); check(f"{W}: and then takes it: 1:5", "1:5" in s.says, s.says)
                else: same(f"{W}: the scale of each view is read", s.V.locator(".sc").inner_text(), f"{T['t.scale']}: 1:5, 1:2")
                def size(what, want, tol_=tol, unit=1):
                    v = val(s.got[-1]) if s.got else None; near(f"{W}: {what}", v, want, max(tol_, want * (.001 if tol < .1 else .003)))
                s.tool("t.dim"); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); size("shortest, corner to corner", 900); s.tap(*on(1, 0, 600)); s.tap(*on(1, 900, 0)); size("shortest, slanting", math.hypot(900, 600)); s.tap(*on(1, 450, 0)); s.tap(*on(1, 450, 600), dx=1); size("line to line", 600); s.tap(*on(1, 200, 200)); s.tap(*on(1, 700, 200)); size("center to center", 500)
                s.tool("t.lin"); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 400)); s.tap(*on(1, 450, 700)); size("X/Y, shown above: along X", 900); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 400)); s.tap(*on(1, 1000, 200)); size("X/Y, shown at the side: along Y", 400); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); s.tap(*on(1, 1000, 0), dy=0); said = s.says; s.tap(*on(1, 450, -40)); size("X/Y, first where there is nothing between them, then right", 900)
                s.tool("t.round"); s.tap(*on(1, 240, 200)); size("a circle: its diameter", 80); check(f"{W}: with the sign Ø", s.got[-1].startswith("Ø"), s.got[-1:]); s.tap(*on(1, 450 + 100 * math.cos(math.radians(70)), 400 + 100 * math.sin(math.radians(70)))); size("an arc: its radius", 100); check(f"{W}: with R", s.got[-1].startswith("R"), s.got[-1:])
                s.tool("t.arc"); s.tap(*on(1, 450 + 100 * math.cos(math.radians(70)), 400 + 100 * math.sin(math.radians(70)))); size("the length of an arc", math.pi * 100, .3); n = len(s.got); s.tap(*on(1, 240, 200)); check(f"{W}: a whole circle has no arc: its circumference is said", len(s.got) == n and abs(val(re.search(r"je ([\d,]+) mm", s.says)[1]) - 2 * math.pi * 40) < .5, s.says)
                s.tool("t.ang"); s.tap(*on(1, 750, 500)); s.tap(*on(1, 300, 600)); v = val(s.got[-1]); want = math.degrees(math.atan2(200, 300)); check(f"{W}: the angle between two lines", min(abs(v - want), abs(180 - v - want)) < .2, (v, want)); s.tap(*on(1, 300, 0)); s.tap(*on(1, 300, 600)); check(f"{W}: two parallel lines say so", s.says == T["m.parallel"], s.says)
                n = len(s.got); s.tool("t.aid"); s.tap(*on(1, 200, 200)); s.tap(*on(1, 700, 200)); check(f"{W}: an aid line over the whole sheet", s.V.locator(".mk.aid line").count() == 1)
                s.tool("t.note"); s.tap(*on(1, 600, 600)); g.get_by_label(T["t.note"], exact=True).last.fill("Pozor: <b>šč</b> & \"5\""); g.locator(".ask .btn.main").click(); d.settle(); check(f"{W}: a note, its text as it was typed", s.got[-1] == "Pozor: <b>šč</b> & \"5\"", s.got[-1:])
                if not file.endswith("pdf"): s.tool("t.dim"); s.tap(*on(2, 0, 0)); s.tap(*on(2, 160, 0)); size("in the other view, its own scale", 160); s.tap(*on(1, 0, 0)); s.tap(*on(2, 0, 0)); check(f"{W}: between two views nothing is measured, and it says so", s.says == T["m.views"], s.says)
                d.shot(f"{file[-3:]}-{hand}-{dev}"); n = len(s.got); lab = g.evaluate("""() => { const l = [...document.querySelectorAll('.mk span')].map((e) => e.getBoundingClientRect()); return l.filter((r) => r.width < 5 || r.height < 5).length; }"""); same(f"{W}: every number is there to see", lab, 0); s.tool("t.note"); s.tap(*on(1, 300, 300)); s.tool("t.dim"); k = g.locator("form.ask").count(); n = len(s.got); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); check(f"{W}: another tool while a note is asked for: the question goes, the tool works", k == 0 and len(s.got) == n + 1 and val(s.got[-1]) == 900 if tol < .1 else k == 0 and len(s.got) == n + 1, (k, n, s.got)); s.tool("t.note"); s.tap(*on(1, 300, 300)); g.get_by_label(T["t.note"], exact=True).last.fill("ostane"); s.tool("t.round"); check(f"{W}: a note already typed is kept", s.got[-1] == "ostane" and not g.locator("form.ask").count(), s.got[-1:]); s.tool("t.scale"); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); s.tool("t.dim"); check(f"{W}: an open question about the scale goes too, the scale stays", not g.locator("form.ask").count() and "1:5" in s.V.locator("header").inner_text() + s.says, s.says); s.clear(); same(f"{W}: taken back one by one until nothing is left", (len(s.got), s.V.locator(".mk").count()), (0, 0)); check(f"{W}: no error in the browser", not d.errors, d.errors[:3]); d.close()
    with section("random pairs of points, close and far", lambda: d.g):
        d = Tablet(b, "pc"); open_(d, "1606-20-02 mere.dxf"); s = Sheet(d, "mouse").whole(); r = random.Random(SEED); bad = []; N = 120 if LONG else 36; s.tool("t.dim")
        for i in range(N):
            v = r.choice([1, 1, 2]); a, c = r.sample(ENDS[v], 2); s.whole()
            if i % 3: s.zoom(*on(v, *a), r.choice([1.6, 4]) if i % 3 == 1 else .7)
            s.tap(*on(v, *a), dx=r.randint(-3, 3), dy=r.randint(-3, 3)); s.whole(); s.tap(*on(v, *c), dx=r.randint(-3, 3), dy=r.randint(-3, 3)); m = val(s.got[-1]) if s.got else None; want = math.dist(a, c)
            if m is None or abs(m - want) > .006: bad.append((v, a, c, m, round(want, 3)))
            if len(s.got) > 6: s.clear()
        check(f"{N} pairs of corners, tapped up to 3 pixels beside them: exact", not bad, bad[:4]); s.clear()
    with section("snaps, one by one", lambda: d.g):
        s.whole(); s.zoom(*on(1, 450, 300), 1.4); s.tool("t.dim"); menu = lambda: d.g.get_by_role("group", name=T["snap.title"]); ALL = ("end", "mid", "center", "quadrant", "intersection", "across", "nearest", "aids", "dims"); WHERE = {"end": on(1, 0, 600), "mid": on(1, 300, 600), "center": on(1, 700, 200), "quadrant": on(1, 700, 240), "nearest": on(1, 150, 600)}
        check("dimension lines are off at the start, everything else on", [(d.g.locator("footer").get_by_role("button", name=re.compile(T["snap.open"])).click()), menu().get_by_role("button", pressed=False).count() - 1][1] == 1, menu().inner_text()); near_ = lambda k: (d.g.mouse.move(*(lambda q: (q[0] + 2, q[1] + 2))(s.at(*WHERE[k]))), d.settle(80), d.g.locator(".now text").text_content() if d.g.locator(".now text").count() else "")[2]
        def only(*on_):
            m = menu()
            if not m.count(): d.g.locator(".view footer").get_by_role("button", name=re.compile(T["snap.open"])).click()
            for k in ALL:
                e = m.get_by_role("button", name=T[f"snap.{k}"]); want = "true" if k in on_ else "false"
                if e.get_attribute("aria-pressed") != want: e.click()
            m.get_by_role("button", name=T["snap.close"]).click()
        for k in WHERE:
            only(k); same(f"only {T['snap.' + k]}: the point goes there", near_(k), T[f"sn.{k}"]); only(*[x for x in ALL if x != k and x != "dims"]); check(f"everything but {T['snap.' + k]}: it does not", near_(k) != T[f"sn.{k}"], near_(k))
        only("intersection", "end"); d.settle(); only(); same("everything off: free", [near_(k) for k in WHERE], [""] * len(WHERE)); d.g.mouse.click(*s.at(*on(1, 100, 100))); d.settle(100); d.g.mouse.move(*s.at(*on(1, 500, 101))); d.settle(80); d.g.keyboard.press("Escape")
        only("nearest"); y = O1[1] - 14; d.g.mouse.move(*s.at(80, y)); d.settle(80); same("dimension lines off: nothing to catch there", d.g.locator(".now text").count() and d.g.locator(".now text").text_content(), 0); only("nearest", "dims"); d.g.mouse.move(*s.at(80, y)); d.settle(80); same("and on: it does", d.g.locator(".now text").count() and d.g.locator(".now text").text_content(), T["sn.nearest"]); d.g.reload(); d.g.locator("#rail").wait_for(); open_(d, "1606-20-02 mere.dxf"); s.whole(); s.tool("t.dim"); check("the choice is kept on this device", d.g.locator(".view footer").get_by_role("button", name=T["snap.some"]).count() == 1); only(*ALL[:-1])
    with section("moving, taking back, deleting, saving", lambda: d.g):
        s = Sheet(d, "mouse").whole(); s.tool("t.dim"); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); s.tool("t.hand"); l = s.V.locator(".mk span").first.bounding_box(); c = (l["x"] + l["width"] / 2, l["y"] + l["height"] / 2); d.g.mouse.click(*c); d.settle(); check("a tap on a size chooses it", s.V.locator(".mk.on").count() == 1); d.g.mouse.move(*c); d.g.mouse.down(); d.g.mouse.move(c[0], c[1] + 40, steps=4); d.g.mouse.up(); d.settle(); l2 = s.V.locator(".mk span").first.bounding_box(); check("its number can be moved aside, the value stays", abs(l2["y"] - l["y"]) > 20 and val(s.got[0]) == 900, (l["y"], l2["y"], s.got))
        q = s.at(*on(1, 900, 0)); d.g.mouse.move(*q); d.g.mouse.down(); d.g.mouse.move(*s.at(*on(1, 900, 400)), steps=6); d.g.mouse.up(); d.settle(); near("its end can be pulled to another corner", val(s.got[0]), math.hypot(900, 400), .006); d.g.keyboard.press("Delete"); d.settle(); same("the Delete key deletes the chosen one", s.got, [])
        s.tool("t.dim"); s.tap(*on(1, 0, 0)); s.tap(*on(1, 0, 600)); s.tap(*on(1, 0, 0)); d.g.keyboard.press("Escape"); d.settle(); check("Esc forgets the first point, the tool stays", s.V.locator(".now circle").count() == 0 and s.V.locator("nav [aria-pressed=true]").inner_text() == T["t.dim"]); d.g.keyboard.press("Escape"); same("a second Esc lets the tool go", s.V.locator("nav [aria-pressed=true]").inner_text(), T["t.hand"]); d.g.keyboard.press("Control+z"); d.settle(); same("Ctrl+Z takes the size back", s.got, [])
        s.tool("t.dim"); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); s.tap(*on(1, 0, 600)); s.tap(*on(1, 600, 600)); s.tool("t.del"); s.tap(*on(1, 450, 300)); check("delete, tapped where nothing is: says so", s.says == T["del.none"] and len(s.got) == 2, (s.says, s.got)); l = s.V.locator(".mk span").nth(1).bounding_box(); d.g.mouse.click(l["x"] + l["width"] / 2, l["y"] + l["height"] / 2); d.settle(); check("the one that is tapped goes, the other stays", [val(x) for x in s.got] == [900], s.got); s.b("undo").click(); d.settle(); same("undo brings it back", sorted(val(x) for x in s.got), [600, 900])
        s.b("save").click(); d.settle(700); same("saved for all", s.says, T["marksSaved"]); e = Tablet(b, "laptop", "Zaslon"); open_(e, "1606-20-02 mere.dxf"); e.settle(400); S2 = Sheet(e, "mouse").whole(); same("another tablet sees them", sorted(val(x) for x in S2.got), [600, 900]); S2.tool("t.dim"); S2.tap(*on(1, 0, 0)); S2.tap(*on(1, 900, 400)); check("a viewer can measure too, but cannot save", len(S2.got) == 3 and not S2.b("save").count(), S2.got); S2.tool("t.del"); l = S2.V.locator(".mk span").first.bounding_box(); e.g.mouse.click(l["x"] + l["width"] / 2, l["y"] + l["height"] / 2); e.settle(300); check("and not delete what somebody saved", len(S2.got) == 3 and S2.says == T["del.notYours"], (S2.says, S2.got)); e.close()
        s.tool("t.del"); l = s.V.locator(".mk span").first.bounding_box(); c = (l["x"] + l["width"] / 2, l["y"] + l["height"] / 2); d.g.mouse.click(*c); d.settle(400); check("a saved one is not gone with one tap: it asks", len(s.got) == 2 and s.says == T["del.sure"], (s.says, s.got)); d.g.mouse.click(*s.at(*on(1, 450, 300))); d.settle(500); d.g.mouse.click(*c); d.settle(400); check("a tap elsewhere in between: it asks again", len(s.got) == 2, s.got); d.g.mouse.click(*c); check("twice: gone for all", until(lambda: len(s.got) == 1, 5) and int(one("SELECT count(*) FROM mark") if one("SELECT to_regclass('mark')") else 1) == 1, s.got)
    with section("kept while switching", lambda: d.g):
        s.tool("t.dim"); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 400)); n = len(s.got); d.g.get_by_label(T["file"], exact=True).select_option("1606-20-02 vektor.pdf"); d.settle(900); d.g.get_by_label(T["file"], exact=True).select_option("1606-20-02 mere.dxf"); d.settle(900); same("another file and back: what was not saved is still there", len(s.got), n); d.rail("Laser"); d.settle(300); d.rail("Krivljenje"); d.settle(900); same("another machine and back: too", len(s.got), n); d.g.close(run_before_unload=False) if False else None; d.dialogs.clear(); d.g.reload(); d.settle(900); check("loading the page again asks first, because it would be lost", len(d.dialogs) >= 1, d.dialogs); check("no error in the browser", not d.errors, d.errors[:3]); d.close()
    with section("fingers: move, zoom, swipe, never a point by accident", lambda: d.g):
        d = Tablet(b, "tablet"); open_(d, "1606-20-02 mere.dxf"); s = Sheet(d, "finger").whole(); box = lambda: d.g.evaluate("() => { const e = document.querySelector('.view .over'); return e.innerHTML.length; }"); s.tool("t.dim"); c = s.at(*on(1, 450, 300)); s.F.drag(c, (c[0] + 60, c[1] + 30), ms=4); d.settle(); same("a finger that slides moves the sheet and sets no point", s.set, 0); s.F.pinch(*c, 40, 120); d.settle(); same("two fingers zoom and set no point", s.set, 0); s.whole()
        a = s.at(*on(1, 0, 0)); s.F.down((a[0] + 14, a[1] - 10)); d.settle(400); check("a finger that rests shows the magnifier", s.V.locator(".lens").count() == 1); r = s.V.locator(".lens").bounding_box(); check("beside the finger, not under it", not (r["x"] < a[0] + 14 < r["x"] + r["width"] and r["y"] < a[1] - 10 < r["y"] + r["height"]), r); d.shot("magnifier"); s.F.up(); d.settle(); s.F.down(s.at(*on(1, 100, 100))); d.settle(350); s.F.move(s.at(*on(1, 900, 0))); d.settle(100); s.F.up(); d.settle(); near("slid to the right corner before letting go: that corner counts", val(s.got[-1]) if s.got else None, 900, .006); s.clear()
        s.tool("t.dim"); s.F.down(s.at(*on(1, 0, 0))); d.settle(350); s.F.down(s.at(*on(1, 0, 0)), s.at(*on(1, 600, 300))); d.settle(100); s.F.up(); d.settle(); same("a second finger put down while aiming: no point", s.set, 0)
        s.tool("t.hand"); s.whole(); t0 = d.g.locator("#head h2").inner_text(); c = s.at(*on(1, 450, 300)); s.F.drag((c[0] + 200, c[1]), (c[0] - 200, c[1]), ms=6); d.settle(600); t1 = d.g.locator("#head h2").inner_text(); s.F.drag((c[0] - 200, c[1]), (c[0] + 200, c[1]), ms=6); d.settle(900); same("a swipe to the left at the last drawing stays there, one to the right goes back", (t1, d.g.locator("#head h2").inner_text()[:10]), (t0, "1606-20-01"))
        d.press(d.btn("full")); d.settle(600); t2 = d.g.locator("#head h2").inner_text(); r = s.V.locator(".sheet").bounding_box(); y = r["y"] + r["height"] * .5
        for x0, x1 in ((.75, .2), (.25, .8), (.9, .02), (.1, .98)): s.F.drag((r["x"] + r["width"] * x0, y), (r["x"] + r["width"] * x1, y), ms=6); d.settle(400)
        same("on the whole screen a finger dragged to the edge never changes the drawing", d.g.locator("#head h2").inner_text(), t2); d.press(d.btn("nextDrawing")); d.settle(700); check("the arrow beside its name does, also when it is pressed right after a drag", d.g.locator("#head h2").inner_text() != t2); d.press(d.btn("unfull")); d.close()
    with section("with a pen in hand, fingers only move the sheet", lambda: d.g):
        d = Tablet(b, "tablet"); open_(d, "1606-20-02 mere.dxf"); s = Sheet(d, "pen").whole(); s.tool("t.dim"); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); near("the pen measures", val(s.got[-1]) if s.got else None, 900, .006); s.F.hold(*s.at(*on(1, 0, 600))); s.F.tap(*s.at(*on(1, 0, 600))); d.settle(); same("a palm or a finger sets nothing", s.set, 1); d.close()
    with section("a position and one view", lambda: d.g):
        d = Tablet(b, "tablet"); open_(d, "1606-20-02 mere.dxf"); s = Sheet(d, "finger").whole(); v = s.V.get_by_role("button", name=T["oneView"]); d.press(v); d.settle(400); check("one view alone, the rest dimmed", s.V.locator(".veil").count() == 1 and re.search(r"od \d", s.V.locator(".vw b").inner_text())); a = s.V.locator(".vw b").inner_text(); d.press(s.V.get_by_role("button", name=T["nextView"])); d.settle(300); check("the next view", s.V.locator(".vw b").inner_text() != a); s.whole(); check("the whole sheet: nothing is dimmed", s.V.locator(".veil").count() == 0); d.press(s.V.get_by_role("button", name=T["find.open"])); d.g.locator(".fnd input").fill("M 1:5"); d.g.locator(".fnd input").press("Enter"); d.settle(400); check("a text is found and marked", s.V.locator(".hit").count() == 1); d.g.locator(".fnd input").fill("tega ni"); d.g.locator(".fnd input").press("Enter"); d.settle(200); check("one that is not there: says so", s.says == d.text("find.none", w="tega ni"), s.says); d.close()
    with section("nonsense in the fields", lambda: d.g):
        d = Tablet(b, "pc"); open_(d, "1606-20-02 mere.dxf"); s = Sheet(d, "mouse").whole()
        for x in ("", "0", "-5", "abc", "1:5", "  ", "1e999"):
            s.tool("t.scale"); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); d.g.get_by_label(T["realSize"]).fill(x); d.g.locator(".ask .btn.main").click(); d.settle(120); check(f"scale {x!r} is not taken", d.g.locator(".ask form, form.ask").count() == 1 and "1:5" in s.V.locator(".sc").inner_text(), s.V.locator(".sc").inner_text()); d.g.locator("form.ask").get_by_role("button", name=T["cancel"]).click() if d.g.locator("form.ask").count() else None
        for x, want in (("900", "1:5"), ("1800,0", "1:10")): s.tool("t.scale"); s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); d.g.get_by_label(T["realSize"]).fill(x); d.g.locator(".ask .btn.main").click(); d.settle(200); check(f"scale {x!r}: {want}", want in s.V.locator(".sc").inner_text(), s.V.locator(".sc").inner_text())
        s.tap(*on(1, 0, 0)); s.tap(*on(1, 900, 0)); near("the new scale counts for the next size", val(s.got[-1]), 1800, .01); s.clear(); s.tool("t.note"); s.tap(*on(1, 300, 300)); d.g.locator("form.ask input").fill("   "); d.g.locator(".ask .btn.main").click(); d.settle(120); same("an empty note is not made", s.V.locator(".mk.note").count(), 0); d.g.locator("form.ask input").fill("x" * 400); d.g.locator(".ask .btn.main").click(); d.settle(200); r = s.V.locator(".mk.note span").first.bounding_box(); check("a very long one stays a note on the sheet", r and r["height"] < 260 and s.V.locator(".mk.note").count() == 1, r); d.shot("long-note"); check("no error in the browser", not d.errors, d.errors[:3]); d.close()
    b.close()
finish()
