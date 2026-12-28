"""3D models (STEP). Those in tests/models come from a CAD kernel, so their sizes are known: plate.step 400 x 200 x 8 with holes of 18 at 340 x 140 and one of 12
in the middle; inch.step and feet.step 254 x 127 x 25.4; an assembly; one that is an assembly of the other kind (MAPPED_ITEM); a pipe; rolled and round ones."""
import shutil
from playwright.sync_api import sync_playwright
from lib import *
from screens import INK, picture_covered
z = Shop(gnezdo=False); R_ = z.orders / "N26-0668 HOPPER" / "RISBE"; M_ = Path(ROOT, "tests", "models")
for a, b in (("plate", "A plošča.step"), ("inch", "B palci.STEP"), ("feet", "C čevlji.stp"), ("mapped", "D preslikan.step"), ("sestav", "E sestav.step"), ("pipe", "F cev.step"), ("rolled", "G lok.step"), ("curved", "H okrogli.step")): shutil.copy(M_ / f"{a}.step", R_ / b)
P = (M_ / "plate.step").read_text(errors="replace")
BROKEN = {"X1 ni step.step": "to ni STEP", "X2 prazen.step": "ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n", "X3 pol.step": P[:len(P) // 2], "X4 bajti.step": None, "X5 nič.step": ""}
for n, t in BROKEN.items(): (R_ / n).write_bytes(bytes(range(256)) * 200) if t is None else (R_ / n).write_text(t)
class M:
    """the open model; at(): a point of a part seen from above, in mm from its lower left corner; its picture is found on the canvas, not calculated as DETEL does"""
    def __init__(s, d): s.d, s.g = d, d.g
    def open(s, no="1606-10-01"):
        d = s.d; d.rail("Krivljenje"); d.settle(300)
        if s.g.locator("#list").is_hidden(): d.press(d.btn("list"))
        s.g.locator("#list select").first.select_option(label="N26-0668 HOPPER WITH GATE"); s.g.locator("#list .dr", has_text=no).first.click(); d.settle(500); d.press(d.btn("3d")); return s
    def file(s, n): s.g.get_by_label(T["file"], exact=True).select_option(n); s.d.settle(150); until(lambda: T["reading3d"] not in s.g.locator("#stage").inner_text(), 20); s.d.settle(500)
    def view(s, k): s.d.press(s.d.btn("3.view")); s.d.press(s.d.btn(f"v.{k}", s.d.dlg)); s.d.settle(500); s.r = s.g.evaluate(INK); s.at = s.g.locator("#stage canvas").bounding_box()
    def covered(s):
        """the buttons that lie over the model when it is fitted to the screen"""
        return picture_covered(s.d)
    def tap(s, x, y, w, h):
        now = s.g.locator("#stage canvas").bounding_box()
        if now != s.at:
            s.d.settle(500); s.r, s.at = s.g.evaluate(INK), now
            for _ in range(3):
                if s.covered(): s.d.press(s.d.btn("zoomOut")); s.d.settle(500); s.r = s.g.evaluate(INK)
           # the room for the model changed, as when the line below grew
        a, b = s.r["x"] + x / w * s.r["w"], s.r["y"] + s.r["h"] - y / h * s.r["h"]; (s.g.touchscreen.tap if s.d.d["touch"] else s.g.mouse.click)(a, b); s.d.settle(120); return s.says
    @property
    def says(s): return s.g.locator("#foot").inner_text()
    @property
    def strip(s): return s.g.locator("#strip").inner_text()
    def tool(s, k): s.d.press(s.g.locator("#tools").get_by_role("button", name=T[k], exact=True))
    def clear(s): e = s.d.btn("clear", s.g.locator("#foot")); s.d.press(e) if e.count() else None
def first(t): m = re.search(r"([\d]+(?:,\d+)?) mm", t); return float(m[1].replace(",", ".")) if m else None
with sync_playwright() as p:
    b = browser(p)
    for dev in ("pc", "tablet", "phone"):
        with section(f"{dev}: a plate with holes", lambda: d.g):
            d = Tablet(b, dev); m = M(d).open(); m.file("A plošča.step"); check(f"{dev}: thickness 8 mm", d.text("3.thick", v="8") in m.strip, m.strip); check(f"{dev}: the model is there to see", .02 < d.g.evaluate(INK)["part"] < .95, d.g.evaluate(INK))
            m.view("top"); near(f"{dev}: from above it is 2 : 1", m.r["w"] / m.r["h"], 2, .04); m.tool("t.dim"); same(f"{dev}: fitted to the screen, no button lies over the model", m.covered(), [])
            for _ in range(3):
                if m.covered(): d.press(d.btn("zoomOut")); d.settle(500); m.r = d.g.evaluate(INK)
            m.tap(30, 30, 400, 200); check(f"{dev}: a tap into a hole takes the hole", "Ø 18" in m.says, m.says); m.tap(370, 30, 400, 200); near(f"{dev}: hole to hole, axis to axis", first(m.says), 340, .01); m.clear(); m.tap(30, 30, 400, 200); m.tap(370, 170, 400, 200); near(f"{dev}: across", first(m.says), (340 ** 2 + 140 ** 2) ** .5, .01); m.clear()
            m.tap(30, 170, 400, 200); m.tap(0.4, 100, 400, 200); near(f"{dev}: hole to edge, at a right angle", first(m.says), 30, .01); m.clear(); m.tap(0.4, 100, 400, 200); m.tap(399.6, 100, 400, 200); near(f"{dev}: edge to edge", first(m.says), 400, .01); m.clear(); m.tap(100, 60, 400, 200); check(f"{dev}: a face", T["3.plane"] in m.says, m.says); m.view("bottom"); m.tap(100, 60, 400, 200); near(f"{dev}: to the face on the other side: the thickness", first(m.says), 8, .01); d.shot(f"{dev}-plate"); m.clear()
            for v, (w, h) in (("front", (400, 8)), ("left", (200, 8)), ("right", (200, 8)), ("rear", (400, 8))): m.view(v); near(f"{dev}: {T['v.' + v]}: the right side is seen", m.r["w"] / max(1, m.r["h"]), w / h, w / h * .25)
            m.tool("3.turn"); m.view("iso"); i0 = d.g.locator("#stage canvas").screenshot(); r = d.g.locator("#stage canvas").bounding_box(); c = (r["x"] + r["width"] * .45, r["y"] + r["height"] * .55)
            if d.d["touch"]: Fingers(d.g).drag(c, (c[0] + 70, c[1] - 40))
            else: d.g.mouse.move(*c); d.g.mouse.down(); d.g.mouse.move(c[0] + 70, c[1] - 40, steps=6); d.g.mouse.up()
            d.settle(500); check(f"{dev}: a finger or the mouse turns it", d.g.locator("#stage canvas").screenshot() != i0); w0 = d.g.evaluate(INK)["w"]
            if d.d["touch"]: Fingers(d.g).pinch(*c, 30, 55); d.settle(500); check(f"{dev}: two fingers make it bigger", d.g.evaluate(INK)["w"] > w0 * 1.1, (w0, d.g.evaluate(INK)["w"]))
            check(f"{dev}: no error in the browser", not d.errors, d.errors[:3]); d.close()
    with section("sizes of all sorts of files", lambda: d.g):
        d = Tablet(b, "pc"); m = M(d).open()
        for f, want in (("B palci.STEP", d.text("3.thick", v="25,4")), ("C čevlji.stp", d.text("3.thick", v="25,4")), ("D preslikan.step", "2 kosa"), ("F cev.step", T["3.notSheet"]), ("G lok.step", T["3.notSheet"]), ("E sestav.step", "kos"), ("H okrogli.step", "kos")): m.file(f); check(f"{f}: {want}", want in m.strip, m.strip[:300]); check(f"{f}: there to see", d.g.evaluate(INK)["part"] > .01); d.shot(f"file-{f[0]}")
        m.file("B palci.STEP"); m.view("top"); m.tool("t.dim"); m.tap(.4, 60, 254, 127); m.tap(253.6, 60, 254, 127); near("a file in inches is measured in millimeters", first(m.says), 254, .02)
    with section("an assembly", lambda: d.g):
        m.file("E sestav.step"); n = d.g.locator("#strip .pc").count(); check("its parts are listed", n > 3, n); r0 = d.g.evaluate(INK); d.press(d.btn("3.apart")); d.settle(600); check("taken apart the parts lie apart, and all is still in sight", d.g.locator("#stage canvas").screenshot() and d.g.evaluate(INK)["w"] > 50); d.shot("apart"); e = d.g.locator("#strip .pc").first; name = e.locator("b").inner_text(); d.press(e); check("one tapped in the list is chosen", name in m.says, (name, m.says)); d.press(d.btn("3.only")); d.settle(500); check("that part alone, with a way back", d.btn("3.back").count() == 1); d.press(d.btn("3.back")); d.settle(300); same("back to all", d.g.locator("#strip .pc").count(), n)
    with section("a long press on a part in the list", lambda: d2.g):
        for dev, full in (("tablet", False), ("tablet", True), ("pc", False)):
            d2 = Tablet(b, dev); m2 = M(d2).open(); m2.file("E sestav.step"); W = f"{dev}{', the whole screen' if full else ''}"
            if full: d2.press(d2.btn("full")); d2.settle(700)
            e = d2.g.locator("#strip .pc").nth(1); name = e.locator("b").inner_text(); n = d2.g.locator("#strip .pc").count(); r = e.bounding_box(); x, y = r["x"] + 40, r["y"] + 20; F = Fingers(d2.g) if d2.d["touch"] else None
            if F: F.down((x, y)); d2.dlg.wait_for(timeout=3000); d2.settle(200); F.up(); d2.settle(300)
            else: e.click(button="right"); d2.dlg.wait_for()
            check(f"{W}: its window, which stays when the finger is lifted", d2.dlg.count() == 1 and name in d2.dlg.inner_text(), name); full or d2.shot(f"{dev}-part-menu"); d2.press(d2.btn("3.only", d2.dlg)); d2.settle(700); check(f"{W}: Izoliraj shows only that part, with a way back", d2.btn("3.back").count() == 1 and d2.g.evaluate(INK)["w"] > 50); d2.shot(f"{dev}{'-full' if full else ''}-alone")
            d2.press(d2.btn("3.back")); d2.settle(500); same(f"{W}: back to the whole assembly", d2.g.locator("#strip .pc").count(), n); d2.press(d2.g.locator("#strip .pc").nth(1)); d2.settle(200); check(f"{W}: a tap still only chooses it", d2.dlg.count() == 0 and d2.g.locator("#strip .pc[aria-pressed=true]").count() == 1); same(f"{W}: no error in the browser", d2.errors, []); d2.close()
    with section("broken files", lambda: d.g):
        for f in BROKEN: d.g.get_by_label(T["file"], exact=True).select_option(f); ok_ = until(lambda: (lambda t: t and T["reading3d"] not in t)(d.g.locator("#stage .empty").inner_text() if d.g.locator("#stage .empty").count() else ""), 20); check(f"{f}: says that it cannot be read", ok_, d.g.locator("#stage").inner_text()[:200])
        m.file("A plošča.step"); check("and a good one opens after them", d.text("3.thick", v="8") in m.strip); check("no error in the browser", not d.errors, d.errors[:3])
    with section("a file from this computer", lambda: d.g):
        d.g.locator("#list .dr", has_text="1606-20-02").first.click(); d.settle(400); d.g.set_input_files("input[type=file]", str(M_ / "plate.step")); d.settle(1500); check("it opens for a drawing without a model", d.text("3.thick", v="8") in m.strip, m.strip); d.press(d.btn("closeFile")); d.settle(300); check("closed again", d.btn("closeFile").count() == 0); d.close()
    with section("changed on the server while DETEL is open", lambda: d.g):
        d = Tablet(b, "tablet"); m = M(d).open(); m.file("A plošča.step"); shutil.copy(M_ / "inch.step", R_ / "A plošča.step"); d.press(d.btn("nextDrawing")); d.settle(500); d.press(d.btn("prevDrawing")); d.settle(700); m.file("A plošča.step"); check("the new one is shown, not the old", d.text("3.thick", v="25,4") in m.strip, m.strip); (R_ / "A plošča.step").unlink(); d.press(d.btn("nextDrawing")); d.settle(400); d.press(d.btn("prevDrawing")); check("one that was deleted is no longer offered", until(lambda: "A plošča.step" not in (d.g.locator("#src").inner_text() if d.g.locator("#src").count() else ""), 8)); d.close()
    b.close()
finish()
