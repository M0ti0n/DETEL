"""Every screen of DETEL on seven devices and in seven settings, with short and with very long names: is every text inside its button, does nothing lie on anything,
can everything be hit, is everything where it was. Where it was is written in layout.json; "all.py layout --accept" writes it anew after a wanted change."""
from playwright.sync_api import sync_playwright, Error
from lib import *
import nctool, screens, shutil
BOOK = Path(ROOT, "tests", "layout.json"); was = json.loads(BOOK.read_text(encoding="utf-8")) if BOOK.exists() else {}; now = {}
class Long(Kos):
    """the sample orders, with the longest names somebody could type into KOS"""
def shop(long):
    k = Kos().samples()
    if long:
        for o in k.orders.values(): o["name"] = "PESKALNI STROJ Z OBRAČALNO MIZO IN FILTRSKO ENOTO ZA PRAH " * 2; o["sklopi"] = [s + " Z VAROVALNIM POKROVOM IN NOSILCI VENTILATORJA" for s in o["sklopi"]]; o["customer"] = "KUPEC " * 12
        for o in k.orders.values():
            for l in o["lines"]:
                if l.get("sklop"): l["sklop"] += " Z VAROVALNIM POKROVOM IN NOSILCI VENTILATORJA"
                l["name"] = "OJAČITVENA PLOŠČA NOSILCA VENTILATORJA LEVA ZGORNJA"
        for a_ in k.articles.values():
            a_["name"] = "OJAČITVENA PLOŠČA NOSILCA VENTILATORJA LEVA ZGORNJA"
            for l in a_["lines"]:
                if l["type"] == "sub-assembly": l["name"] = a_["name"]
                elif l["name"].startswith("PL"): l["mat"] = "S355J2+N NERJAVNO 1.4301"
    return k
def go(b, dev, sfx="", keep=None, theme="light", long=False, user="Operater 1", quick=False):
    """walks through all screens on one device; quick: only those where most is on the screen"""
    W = dev + sfx; found = {k: {} for k in (*screens.WHAT, "picture")}; book = now.setdefault(W, {}); d = Tablet(b, dev, user, "abc", theme=theme, keep=keep, signin=False); g = d.g; small = d.d["w"] <= 940; count = [0]
    def see(name, shot=True):
        d.settle(260); g.evaluate("document.fonts.ready"); r = screens.look(d, 5.5 if not (keep or {}).get("zoom") else 0); count[0] += 1
        for k in screens.WHAT:
            for x in r[k]: found[k].setdefault(x, name)
        if name in FITTED:
            for x in screens.picture_covered(d): found["picture"].setdefault(x, name)
        if not long and not sfx: book[name] = screens.places(d)   # all devices are compared within this run, only KEPT ones with the last time
        if shot: g.screenshot(path=f"{SHOTS}/{W}-{name}.png")
    def step(name, f, shot=True):
        try: f(); see(name, shot)
        except Error as e: check(f"{W}: {name} opens", False, str(e)[:500]); g.screenshot(path=f"{SHOTS}/{W}-{name}-failed.png"); shut()
    def shut():
        for _ in range(3):
            if g.locator("dialog[open]").count(): g.keyboard.press("Escape"); d.settle(120)
    def lst():
        if small and "open" not in (g.locator("#app").get_attribute("class") or "").split(): d.press(g.locator("#lst")); d.settle(300)
    def hide():
        """the list that slid in goes with a tap beside it"""
        if small and "open" in (g.locator("#app").get_attribute("class") or "").split(): g.touchscreen.tap(d.d["w"] - 6, d.d["h"] * .6); d.settle(300)
    sheet = lambda n: (lst(), d.press(d.row(n)), d.settle(250)); src = lambda k: d.press(d.btn(f"src.{k}", g.locator("#src")))
    def dr(no, file=None):
        lst(); g.locator("#list .dr", has_text=no).first.scroll_into_view_if_needed(); d.press(g.locator("#list .dr", has_text=no).first); d.settle(400)
        if file and g.get_by_label(T["file"], exact=True).count(): g.get_by_label(T["file"], exact=True).select_option(file)
        elif file: d.press(g.locator(".tabs").get_by_role("button", name=file, exact=True))
        g.locator(".view .over").wait_for(); d.settle(400)
    def tool(k):
        n = g.locator(".view > nav")
        if not n.get_by_role("button", name=T["t.hand"], exact=True).count(): d.press(n.get_by_role("button").first)
        d.press(n.get_by_role("button", name=T[k], exact=True))
    def home(m):
        """a fresh start, whatever the part before left open"""
        if not (keep or {}).get("full"): g.evaluate("localStorage.removeItem('detel.full')")
        g.goto(URL); g.locator("#head h2").wait_for(); d.rail(m); d.settle(400)
    if not quick and not sfx:
        see("signin"); g.get_by_label(T["name"], exact=True).fill("Kdo"); g.get_by_label(T["password"], exact=True).fill("x"); step("signin-wrong", lambda: (d.btn("signIn").click(), g.get_by_role("alert").wait_for()))
    d.signin(USER if long and user != "Zaslon" else user, "abc"); g.locator("#head h2").wait_for(); d.settle(500)
    with section(f"{W}: laser and plasma", lambda: g):
        step("nc", lambda: sheet(S1)); step("nc-code", lambda: d.press(d.btn("code"))); d.press(d.btn("code")); step("nc-cuts", lambda: (d.press(d.btn("byCut")), g.locator("#strip input").fill("4"))); d.press(d.btn("byPart")); step("nest", lambda: src("nest")); step("nest-part", lambda: d.press(g.locator("#strip .pc").first)); step("report", lambda: src("rep")); src("nc")
        if small: step("list", lst); hide()
        if user != "Zaslon":
            step("more", lambda: d.press(d.btn("more", g.locator("#head")))); step("hold-why", lambda: d.press(d.btn("putHold", d.dlg))); shut(); step("bad-which", lambda: d.press(d.btn("badPart"))); step("bad-why", lambda: d.press(d.dlg.locator("button").first) if not d.btn("reportBad", d.dlg).count() else None); shut(); step("turn", lambda: (sheet("22_1"), d.press(d.btn("turn")), d.dlg.locator("canvas").wait_for())); step("turn-180", lambda: d.press(d.dlg.get_by_role("button", name="180°", exact=True))); shut(); step("nc-turned", lambda: (sheet("40_1"), d.press(g.locator("#src").get_by_role("button", name="90°", exact=True))))
            step("other-runs", lambda: (sheet("22_1"), d.settle(300), d.press(d.btn("begin")))); shut()
        step("running", lambda: sheet("21_2")); step("on-hold", lambda: sheet("41_1")); lst(); step("list-cut", lambda: d.press(g.get_by_role("group", name=T["sheets"]).get_by_role("button").nth(1))); step("cut", lambda: (lst(), d.press(g.locator("#list .jr").first))); lst(); step("list-bad", lambda: d.press(g.get_by_role("group", name=T["sheets"]).get_by_role("button").nth(2))); step("bad-one", lambda: d.press(g.locator("#list .dr").first)); shut(); lst(); d.press(g.get_by_role("group", name=T["sheets"]).get_by_role("button").first)
        step("search", lambda: (d.press(d.btn("by.part")), g.get_by_role("searchbox").fill("1606"))); step("search-none", lambda: g.get_by_role("searchbox").fill("0148 ni")); step("search-elsewhere", lambda: (d.press(d.btn("by.job")), g.get_by_role("searchbox").fill("0148"))); d.press(d.btn("clearSearch")); step("by-material", lambda: d.press(d.btn("by.mat"))); d.press(d.btn("by.job")); hide()
        step("part-drawing", lambda: (sheet("21_2"), src("nest"), d.press(g.locator("#strip .pc").first), d.press(d.btn("openDrawing")), d.settle(700))); d.press(g.locator("[data-a=back]")); src("nc"); step("plasma", lambda: (d.rail(PL), d.settle(300), sheet("0148P1")))
    with section(f"{W}: press brake", lambda: g):
        home(KR); lst(); g.locator("#list select").first.select_option(index=g.locator("#list select").first.evaluate("(s) => [...s.options].findIndex((o) => o.text.startsWith('N26-0668'))")); step("brake-list", lambda: None); step("drawing", lambda: dr("1606-10-01", "1606-10-01 Plosca.dxf"))
        for k in ("t.dim", "t.lin", "t.round", "t.arc", "t.ang", "t.aid", "t.note", "t.scale", "t.del"): step("tool-" + k[2:], lambda: tool(k), not quick and k in ("t.dim", "t.lin"))
        tool("t.dim"); step("snaps", lambda: d.press(g.locator(".view > footer").get_by_role("button", name=re.compile(T["snap.open"])))); d.press(g.locator(".snp").get_by_role("button", name=T["snap.close"])); r = g.locator(".view .sheet").bounding_box(); P = lambda x, y: (r["x"] + r["width"] * x, r["y"] + r["height"] * y)
        tap = lambda x, y: (Fingers(g).hold(*P(x, y)) if d.d["touch"] else g.mouse.click(*P(x, y)), d.settle(150)); step("measured", lambda: (tap(.2, .3), tap(.42, .55), tap(.3, .5), tap(.5, .3))); step("note-form", lambda: (tool("t.note"), tap(.5, .5))); g.locator("form.ask").get_by_role("button", name=T["cancel"]).click(); step("scale-form", lambda: (tool("t.scale"), tap(.2, .3), tap(.45, .6))); g.locator("form.ask").get_by_role("button", name=T["cancel"]).click() if g.locator("form.ask").count() else None
        g.keyboard.press("Escape"); g.keyboard.press("Escape"); step("position", lambda: (dr("1606-10-03"), d.press(d.btn("find.open")), d.press(g.locator(".fnd button").first))); d.press(d.btn("find.open")); step("one-view", lambda: d.press(d.btn("oneView"))) if d.btn("oneView").count() else None; step("no-drawing", lambda: (lst(), d.press(g.locator("#list .dr", has_text="1606-10-04").first)))
        if user != "Zaslon": dr("1606-10-01"); step("bent", lambda: d.press(g.locator("#head").get_by_role("button", name=re.compile("^" + T["isBent"])))); shut(); step("bad-bent", lambda: d.press(d.btn("badPart"))); shut()
        step("3d", lambda: (dr("1606-10-01"), d.press(d.btn("3d")), g.locator("#strip").wait_for())); step("3d-view", lambda: d.press(d.btn("3.view"))); shut(); step("3d-measure", lambda: (d.press(g.locator("#tools").get_by_role("button", name=T["t.dim"], exact=True)), (lambda q: d.g.touchscreen.tap(*q) if d.d["touch"] else g.mouse.click(*q))((lambda r_: (r_["x"] + r_["width"] * .45, r_["y"] + r_["height"] * .55))(g.locator("#stage canvas").bounding_box())))); step("3d-assembly", lambda: (g.get_by_label(T["file"], exact=True).select_option("Sestav zalogovnika.step"), d.settle(900), d.press(d.btn("3.apart")), d.press(g.locator("#strip .pc").last))); step("3d-none", lambda: (lst(), d.press(g.locator("#list .dr", has_text="1606-20-02").first), d.settle(300)))
        d.press(g.locator("#tools").get_by_role("button", name=T["drawing"], exact=True)) if g.locator("#tools").get_by_role("button", name=T["drawing"], exact=True).count() else None; lst(); step("thickness", lambda: (d.press(d.btn("sort.t")), d.settle(300), d.press(d.btn("bt.all"))))
        if user != "Zaslon": step("thickness-chosen", lambda: d.press(g.get_by_role("button", name=re.compile("^" + re.escape(T["chooseAllOf"].split("{")[0]))).first)); step("bent-more", lambda: d.press(g.locator("#list .bar .btn").last)); shut()
        step("material", lambda: d.press(d.btn("sort.mat"))); d.press(d.btn("sort.order")); hide()
    with section(f"{W}: SOKOL", lambda: g):
        home(LA); step("sokol", lambda: (d.press(g.locator("#sokol")), g.locator("#list .fil").first.wait_for())); step("sokol-found", lambda: (g.get_by_role("searchbox").fill("1606-10-01"), d.settle(700))); step("sokol-menu", lambda: d.press(g.locator("#list .fil", has_text=".dxf").first)); step("sokol-open", lambda: (d.press(d.btn("openIt", d.dlg)), g.locator(".view .over").wait_for(), d.settle(400))); lst(); step("sokol-none", lambda: (g.get_by_role("searchbox").fill("ni take risbe"), g.locator("#list .empty").wait_for(), d.settle(500))); hide()
    if quick: pass
    else:
        with section(f"{W}: the whole screen", lambda: g):
            home(KR); step("full-drawing", lambda: (dr("1606-10-01"), d.press(d.btn("full")), d.settle(400))); step("full-tools", lambda: d.press(g.locator(".view > nav button").first)); step("full-dim", lambda: tool("t.dim")); g.keyboard.press("Escape"); step("full-tools-away", lambda: d.press(d.btn("fold")) if d.btn("fold").count() else None); step("full-3d", lambda: (d.press(g.locator(".view > nav button").first) if not d.btn("3d").count() else None, d.press(d.btn("3d")), d.settle(900))); d.press(d.btn("unfull")); d.settle(300); d.press(g.locator("#tools").get_by_role("button", name=T["drawing"], exact=True)); d.rail(LA); step("full-nc", lambda: (sheet(S1), d.press(d.btn("full")), d.settle(300))); step("full-nest", lambda: src("nest")); src("nc"); d.press(d.btn("unfull"))
        with section(f"{W}: messages", lambda: g):
            home(LA)
            if user != "Zaslon" and not long:
                step("toast", lambda: (sheet("42_1"), d.settle(1600), d.press(d.btn("more", g.locator("#head"))), d.press(d.btn("putHold", d.dlg)), d.press(d.btn("hold.noPlate", d.dlg)), g.locator("#toast").wait_for())); d.press(g.locator("#toast button")); d.settle(300)
            d.c.set_offline(True); g.evaluate("dispatchEvent(new Event('offline'))"); g.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); step("offline", lambda: g.locator(".band").wait_for()); d.c.set_offline(False); (g.evaluate("document.dispatchEvent(new Event('visibilitychange'))"), until(lambda: g.locator(".band").count() == 0, 30))
        with section(f"{W}: menus and settings", lambda: g):
            home(LA); step("who", lambda: d.press(g.locator("#who"))); shut(); step("menu", lambda: d.press(g.locator("#brand"))); d.press(d.btn("settings", d.dlg)); N = g.locator("#set nav button")
            for i in range(N.count() - 1): step(f"settings-{i + 1}", lambda: d.press(N.nth(i))); g.evaluate("document.querySelector('#set')?.querySelectorAll('*').forEach((e) => { if (e.scrollHeight > e.clientHeight + 4) e.scrollTop = 1e6; })"); step(f"settings-{i + 1}-end", lambda: None, False); g.evaluate("document.querySelector('#set')?.querySelectorAll('*').forEach((e) => { e.scrollTop = 0; })")
    print(f"## {W}: {count[0]} screens", flush=True)
    for k, y in screens.WHAT.items():
        if k == "small" and (not d.d["touch"] or (keep or {}).get("zoom")): continue
        l = list(found[k].items()); check(f"{W}: {y}", not l, "; ".join(f"{q} (on {s})" for q, s in l[:9]) + (f" … {len(l)} in all" if len(l) > 9 else ""))
    l = list(found["picture"].items()); check(f"{W}: the sheet or the model, fitted to the screen, lies free: no button over it", not l, "; ".join(f"{q!r} (on {s})" for q, s in l)); check(f"{W}: no error in the browser", not d.errors, d.errors[:4]); d.close(); return book
def same_place(W, book, what, screens_, only, tol=1):
    """buttons a person finds without looking must not jump from one screen to the next"""
    l = [(s, book[s]) for s in screens_ if s in book]; bad = []
    for (a, p), (c, q) in zip(l, l[1:]):
        for n in p:
            if n in q and re.search(only, n) and max(abs(p[n][0] - q[n][0]), abs(p[n][1] - q[n][1])) > tol: bad.append(f"{n.split('|')[1]}: {p[n][:2]} on {a}, {q[n][:2]} on {c}")
    check(f"{W}: {what}", not bad, "; ".join(bad[:6]))
KEPT = ("tablet", "tablet-upright", "screen24", "phone")
FITTED = ("nc", "nc-turned", "nest", "plasma", "3d", "full-nc", "full-nest", "full-3d")
S1, PL, KR, LA, USER = "21_1", "Plazma", "Krivljenje", "Laser", "Operater 1"
z = Shop(kos=shop(False)); os.chmod(z.laser, 0o777); op, L = z.op, z.L; z.gz.seconds = 7200
for i in range(3): z.put(f"4{i}_1.CNC", nctool.laser(f"4{i}_1", random.Random(i + 3), W=2000, H=2000, most=3, fill=.6)[0])
z.sokol = Sokol({"disk": (str(z.orders), r"\\streznik\Skupno")}); assert z.a("PUT", "/api/settings/sokol", url=z.sokol.url)[0] == 204
z.look(); assert op("POST", "/api/turn", machine=L, file="40_1.CNC", deg=90, replace=False)[0] == 200
op.must("sheet.part", machine=L, file="41_1.CNC", step=3, steps=9); op.must("sheet.hold", machine=L, file="41_1.CNC", why="Čaka na dodatne dele"); op.must("sheet.cut", machine=z.P, file="0149P1.NCP", done=0); z.put("43_1.CNC", nctool.laser("43_1", random.Random(9), most=2)[0]); z.look(); op.must("sheet.cut", machine=L, file="43_1.CNC", done=0); op.must("scrap.add", machine=L, file="21_1.CNC", part="1606-10-01_P1_2kos", n=2, why="Zvito od toplote"); op.must("sheet.run", machine=L, file="21_2.CNC"); until(lambda: op.sheet("21_2.CNC")["needs"], 20)
with sync_playwright() as p:
    b = browser(p)
    ONLY = [x for x in os.environ.get("ONLY", "").split(",") if x]     # ONLY=tablet,phone-long: just these, while a fault is looked for
    first_, go = go, lambda b_, dev, sfx="", **o: first_(b_, dev, sfx, **o) if not ONLY or dev + sfx in ONLY else {}
    for dev in DEVICES:
        k = go(b, dev); W = dev
        with section(f"{W}: things stay where they are"):
            ALL = list(k); same_place(W, k, "the top row and the machines are always in the same place", [s for s in ALL if not s.startswith(("full", "signin", "offline"))], r"^(brand|who|rail)\|"); same_place(W, k, "from sheet to sheet the button of the list, the title and the views do not move", ["nc", "nc-cuts", "nest", "report", "running", "on-hold", "nc-turned"], r"^lst\||\|title$|^src\|(Razpored|Program NC|Poročilo)"); W == "phone" or same_place(W, k, "the tools beside a drawing do not move while they are used", ["drawing", *("tool-" + x for x in ("dim", "lin", "round", "arc", "ang", "aid", "note", "scale", "del")), "measured"], r"\|(3D|Izberi|Mera|Mera X/Y|Ø in R|Lok|Kot|Pomožna črta|Opomba|Merilo|Briši|Pomanjšaj|Povečaj|Cel list|Cel zaslon)$"); W == "phone" or same_place(W, k, "the settings' menu does not move from page to page", [s for s in ALL if re.fullmatch(r"settings-\d", s)], r"^set\|", 3)
    go(b, "tablet", "-large", keep={"size": "large"}); go(b, "tablet", "-tabs", keep={"tabs": "1"}); go(b, "tablet", "-dark", theme="dark", quick=True); go(b, "tablet", "-viewer", user="Zaslon"); go(b, "screen24", "-tabs", keep={"tabs": "1"}); go(b, "screen24", "-as-10-inch", keep={"screen": "10"}, quick=True); go(b, "tablet", "-zoom125", keep={"zoom": "125"}); go(b, "tablet", "-zoom160", keep={"zoom": "160"}); go(b, "screen24", "-zoom60", keep={"zoom": "60"}, quick=True)
    if not ONLY or "admin" in ONLY:
     with section("an admin's settings", lambda: d.g):
        for dev in ("tablet", "tablet-upright", "pc", "phone"):
            d = Tablet(b, dev, "Admin", ""); g = d.g; z.a("POST", "/api/settings/keys", name="SOVA"); found = {}; N = g.locator("#set nav button"); d.press(g.locator("#brand")); d.press(d.btn("settings", d.dlg))
            def see(n):
                d.settle(250); r = screens.look(d); g.screenshot(path=f"{SHOTS}/{dev}-admin-{n}.png")
                for k_ in screens.WHAT:
                    for x in r[k_]: found.setdefault((k_, x), n)
            for i in range(N.count() - 1): d.press(N.nth(i)); see(f"{i + 1}")
            d.press(g.locator("#set nav").get_by_role("button", name=T["machines"])); d.press(d.btn(d.text("editX", n="Laser"))); see("machine"); d.press(d.btn("browse").first); d.settle(300); see("folder"); g.keyboard.press("Escape"); d.press(g.locator("#set nav").get_by_role("button", name=T["administration"])); d.press(d.btn(d.text("renameX", n="Zaslon"))); see("rename"); g.keyboard.press("Escape"); d.press(d.btn(d.text("removeX", n="Zaslon"))); see("remove"); g.keyboard.press("Escape")
            for k_, y in screens.WHAT.items(): l = [(x, s) for (q, x), s in found.items() if q == k_]; check(f"{dev}, admin: {y}", not l, "; ".join(f"{q} (on {s})" for q, s in l[:9]))
            d.close()
    with section("very long names everywhere"):
        z.kos.orders, z.kos.articles = (lambda k_: (k_.orders, k_.articles))(shop(True)); [o.update(updated="2026-12-25 10:00") for o in z.kos.orders.values()]; z.connect(); [z.op("POST", f"/api/orders/{o}/open?now=true") for o in (1, 2)]; PL, KR, LA = "Plazma hala dve pri vratih 2/B", "Krivilni stroj 320 t desno 1/A", "Laser fiber 6 kW hala 1 levo/A"; USER = "Žiga Dolgopriimek-Novakovič Zelodolgi"; [z.a("PUT", f"/api/machines/{m}", name=n) for m, n in ((z.P, PL), (z.K, KR), (z.L, LA))]; z.a("POST", "/api/users", name=USER, role="operator", password="abc"); S1 = "Naloga za ponovni razrez hala 2_12"; z.put(S1 + ".CNC", (z.laser / "21_1.CNC").read_bytes()); z.look(); time.sleep(1)
        for dev in ("tablet", "tablet-upright", "screen24", "phone"): go(b, dev, "-long", long=True)
    b.close()
with section("against the last time"):
    if ONLY and os.environ.get("ACCEPT"): note("nothing is written: with ONLY not all devices were looked at")
    elif os.environ.get("ACCEPT") or not was: now_ = {w: now[w] for w in KEPT}; BOOK.write_text(json.dumps(now_, ensure_ascii=False, separators=(",", ":")).replace('"},"', '"},\n"').replace('},"', '},\n"') + "\n", encoding="utf-8"); note(f"layout.json is written: {sum(map(len, now_.values()))} screens")
    else:
        for W in (w for w in was if w in now):
            moved = [f"{s}, {n.split('|')[1]}: {was[W][s][n]} -> {now[W][s].get(n, 'gone')}" for s in was[W] if s in now.get(W, {}) for n in was[W][s] if n not in now[W][s] or max(abs(a_ - b_) for a_, b_ in zip(was[W][s][n], now[W][s][n])) > 4]; new = [f"{s}, {n.split('|')[1]}" for s in now.get(W, {}) if s in was[W] for n in now[W][s] if n not in was[W][s]]; check(f"{W}: every button is where it was the last time (x, y, width, height)", not moved, f"{len(moved)} moved: " + "; ".join(moved[:12])); note(f"{W}: new buttons: " + "; ".join(new[:20])) if new else None
finish()
