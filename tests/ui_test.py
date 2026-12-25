"""A day of work, clicked through on a tablet: laser, plasma, press brake, settings. On an EMPTY database; the same variables as api_test.py,
CHROME: the browser, SHOTS: where the pictures go."""
import json, os, re, time, urllib.parse
from playwright.sync_api import sync_playwright, expect
import sample
B = os.environ.get("DETEL_URL", "http://127.0.0.1:8097"); KOS = os.environ.get("KOS_URL", "http://127.0.0.1:8099"); DATA = os.environ.get("DATA", "/tmp/detel-test")
OUT = os.environ.get("SHOTS") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots"); os.makedirs(OUT, exist_ok=True); n = 0
def ok(s): global n; n += 1; print("ok ", s)
sample.main(DATA); errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
    def page(user, pw="", w=1280, h=800, **k):
        c = b.new_context(viewport={"width": w, "height": h}, locale="sl-SI", **k); g = c.new_page(); g.set_default_timeout(10000)
        g.on("pageerror", lambda e: errors.append(str(e))); g.on("console", lambda m: errors.append(m.text) if m.type == "error" and "40" not in m.text else None)
        g.goto(B); g.get_by_label("Ime").fill(user); g.get_by_label("Geslo").fill(pw); g.get_by_role("button", name="Prijava").click(); expect(g.locator("#rail")).to_be_visible(); return g
    g = page("Admin"); shot = lambda x, name: (x.wait_for_timeout(250), x.screenshot(path=os.path.join(OUT, name + ".png")))
    btn = lambda x, name, **k: x.get_by_role("button", name=name, **k); rail = lambda x, name: x.locator("#rail").get_by_role("button", name=name); toast = lambda x, t: expect(x.locator("#toast span")).to_have_text(t); dlg = lambda x: x.locator("dialog[open]")
    shut = lambda x: expect(x.locator("dialog[open]")).to_have_count(0)

    # ---- the admin sets it up
    expect(g.locator("#list")).to_contain_text("Mapa še ni nastavljena."); btn(g, "DETEL").click(); btn(dlg(g), "Stroji in mape").click(); btn(g, "Uredi Laser").click()
    g.get_by_role("button", name="Izberi", exact=True).first.click(); expect(dlg(g).locator(".path")).to_be_visible()
    while btn(dlg(g), "Mapa višje").count(): btn(dlg(g), "Mapa višje").click(); g.wait_for_timeout(120)
    for d in DATA.strip("/").split("/") + ["laser"]: btn(dlg(g), d, exact=True).click(); g.wait_for_timeout(120)
    btn(dlg(g), "Uporabi to mapo").click(); expect(g.get_by_label("Mapa s programi NC")).to_have_value(DATA + "/laser"); btn(g, "Shrani", exact=True).click(); toast(g, "Shranjeno. Programov: 3, nalog iz GNEZDA: 1.")
    btn(g, "Uredi Plazma").click(); g.get_by_label("Mapa s programi NC").fill("ni/prava"); btn(g, "Shrani", exact=True).click(); expect(g.locator("#toast")).to_contain_text("celo pot"); g.get_by_label("Mapa s programi NC").fill(DATA + "/plazma"); btn(g, "Shrani", exact=True).click(); toast(g, "Shranjeno. Programov: 2, nalog iz GNEZDA: 1.")
    g.get_by_label("Pot na strežniku DETLA", exact=True).fill(DATA + "/narocila"); btn(g, "Preveri in shrani").click(); toast(g, "Shranjeno. Map v njej: 2."); shot(g, "1-machines")
    set_ = lambda name: g.locator("#set nav").get_by_role("button", name=name).click()
    set_("Povezava s KOS"); g.get_by_label("Naslov KOS").fill(KOS); g.get_by_label("Ključ").fill("napačen"); btn(g, "Preveri in shrani").click(); expect(g.locator("#toast")).to_contain_text("KOS ključa ne sprejme"); g.get_by_label("Ključ").fill("kos_test"); btn(g, "Preveri in shrani").click(); toast(g, "Povezano. Naročil v KOS: 2.")
    set_("Administracija"); g.get_by_label("Ime novega uporabnika").fill("Operater 1"); g.get_by_label("Geslo novega uporabnika").fill("abc"); g.get_by_label("Pravice novega uporabnika").select_option("operator"); btn(g, "Dodaj", exact=True).click(); toast(g, "Uporabnik Operater 1 je dodan.")
    g.get_by_label("Ime novega uporabnika").fill("Zaslon"); g.get_by_label("Pravice novega uporabnika").select_option("viewer"); btn(g, "Dodaj", exact=True).click(); toast(g, "Uporabnik Zaslon je dodan."); shot(g, "2-admin"); ok("folders, KOS and users are set in the settings")

    # ---- the laser operator
    o = page("Operater 1", "abc"); L = o.locator("#list"); head = o.locator("#head h2"); row = lambda s: L.locator(".jr", has=o.locator("b", has_text=re.compile(f"^{s}$")))
    expect(rail(o, "Laser")).to_contain_text("3"); expect(L.locator(".jr b")).to_have_text(["21_1", "21_2", "22_1"]); expect(L.locator("img,canvas")).to_have_count(0); expect(head).to_contain_text("21_1"); expect(o.locator("#head p")).to_have_text("Naloga 21, tabla 1 od 2 · S235 5 mm · 3000 × 1500 · 5 kosov"); expect(o.locator("#strip .pc")).to_have_count(2); shot(o, "3-laser")
    # a tap on the plate: the middle of the first part (10, 1090, 850 x 400 on 3000 x 1500)
    c = o.locator("#stage>canvas").bounding_box(); s = min((c["width"] - 82) / 3000, (c["height"] - 82) / 1500); x0, y0 = c["x"] + (c["width"] - 62 - 3000 * s) / 2, c["y"] + 62 + (c["height"] - 82 - 1500 * s) / 2; at = lambda x, y: (x0 + x * s, y0 + (1500 - y) * s)
    expect(o.locator(".empty.over")).to_have_count(0); o.wait_for_timeout(400); o.mouse.click(*at(435, 1290)); expect(o.locator("#foot")).to_contain_text("1606-10-01 SIDE WALL, N26-0668, Hopper body"); o.mouse.click(*at(2800, 200)); expect(o.locator("#foot")).to_contain_text("Dotakni se kosa"); ok("the list by job, the layout with its parts, a tap names a part")
    btn(o, "Program NC").click(); expect(o.locator("#src")).to_contain_text("Program je enak razporedu"); r = o.get_by_label("Koliko rezov je narejenih"); expect(r).to_have_attribute("max", "17"); r.fill("9"); expect(o.locator("#foot")).to_contain_text("Nadaljevanje: #530 = 2, #529 = 5"); btn(o, "Koda").click(); expect(o.locator("#code .on")).to_have_text("M98P8036"); shot(o, "4-program")
    btn(o, "Zapiši: izrezano do tu").click(); toast(o, "21_1: zapisano 9 od 17 rezov."); expect(row("21_1")).to_contain_text("delno 9 / 17"); btn(o, "Predvajaj").click(); expect(o.locator("#foot")).to_contain_text("Vse je izrezano.", timeout=8000); btn(o, "Koda").click(); ok("the program is followed cut by cut, stopping half way is written down")
    btn(o, "Poročilo").click(); expect(o.locator(".rp-h")).to_contain_text("1 / 2"); expect(o.locator(".rp tbody tr")).to_have_count(3); expect(o.locator(".rp-g")).to_contain_text("177"); shot(o, "5-report"); o.locator(".rp tbody button").first.click(); expect(head).to_have_text("1606-10-01 SIDE WALL"); btn(o, "Nazaj na tablo").click(); btn(o, "Razpored").click(); ok("the nest report, and a drawing from it")
    btn(o, "Več", exact=True).click(); btn(dlg(o), "Nadaljuj na stroju").click(); toast(o, "21_1: na stroju."); expect(row("21_1")).to_contain_text("na stroju")
    btn(o, "Več", exact=True).click(); expect(btn(dlg(o), "Nalogo reži prej")).to_be_disabled(); btn(dlg(o), "Nalogo reži kasneje").click(); expect(L.locator(".jr b")).to_have_text(["22_1", "21_1", "21_2"]); o.locator("#toast button").click(); expect(L.locator(".jr b")).to_have_text(["21_1", "21_2", "22_1"])
    row("21_2").click(); btn(o, "Več", exact=True).click(); btn(dlg(o), "Odloži tablo").click(); btn(dlg(o), "Ni pločevine").click(); expect(row("21_2")).to_contain_text("Ni pločevine"); ok("on the machine, on hold with a reason, jobs in another order, undo")
    row("21_1").click(); btn(o, "Izrezano", exact=True).click(); toast(o, "21_1: izrezano."); expect(head).to_contain_text("21_2"); expect(L.locator(".jr b")).to_have_text(["21_2", "22_1"]); expect(btn(o, "Izrezano 1")).to_be_visible(); expect(btn(o, "Izrezano", exact=True)).to_be_disabled(); expect(btn(o, "Izrezano", exact=True)).to_be_enabled()
    btn(o, "Izrezano", exact=True).click(); toast(o, "21_2: izrezano 1 od 3."); expect(head).to_contain_text("1 od 3 tabel"); o.locator("#toast button").click(); expect(head).to_contain_text("0 od 3 tabel"); expect(row("21_2")).to_contain_text("Ni pločevine"); ok("a sheet is confirmed and the next one opens; a sheet that is cut three times counts up")
    btn(o, "Slab kos").click(); btn(dlg(o), re.compile("^1606-10-02")).click(); btn(dlg(o), "Več", exact=True).click(); expect(dlg(o).locator("output")).to_have_text("2"); expect(btn(dlg(o), "Prijavi za ponovni razrez")).to_be_disabled(); btn(dlg(o), "Napačna mera").click(); shot(o, "6-bad"); btn(dlg(o), "Prijavi za ponovni razrez").click(); toast(o, "Prijavljeno: 1606-10-02, 2 kosa.")
    btn(o, "Slabi 2").click(); L.locator(".dr").click(); expect(dlg(o)).to_contain_text("Prijavil Operater 1"); btn(dlg(o), "Ponovno izrezano").click(); expect(L).to_contain_text("Ni prijavljenih slabih kosov."); btn(o, re.compile("^Čaka")).click(); ok("an unusable part is reported, found in the list and closed")
    q = o.get_by_role("searchbox"); q.fill("21"); expect(L.locator(".jr b")).to_have_text(["21_2", "21_1"]); btn(o, "Del", exact=True).click(); q.fill("16061002"); expect(L.locator(".jr")).to_have_count(2); expect(L.locator(".job").first).to_contain_text("SLOPED WALL"); btn(o, "Naročilo", exact=True).click(); q.fill("flanges"); expect(L.locator(".jr b")).to_have_text(["22_1"]); q.fill("0149"); expect(L).to_contain_text("Ni zadetkov"); btn(o, "Naloga", exact=True).click(); btn(o, "Najdeno na: Plazma").click(); expect(head).to_contain_text("0149P1"); ok("search by job, by part, by order, and on the other machine")
    btn(o, "Počisti iskanje").click(); row("0148P1").click(); expect(o.locator("#strip")).to_contain_text("1605-10-01 FLANGE DN300"); btn(o, "Program NC").click(); expect(o.locator("#src")).to_contain_text("Program je enak razporedu"); shot(o, "7-plasma"); btn(o, "Razpored").click()
    btn(o, "Skrij seznam").click(); expect(L).to_be_hidden(); btn(o, "Pokaži seznam").click(); expect(L).to_be_visible(); ok("plasma: names come from GNEZDO's job file; the side panel folds away")

    # ---- the press brake
    rail(o, "Krivljenje").click(); expect(o.locator("#ord,#list select")).to_have_value(re.compile(r"\d+")); L.locator("select").select_option(label="N26-0668 HOPPER WITH GATE"); expect(L.locator(".sk")).to_have_text([re.compile("Hopper body"), re.compile("Slide gate")]); expect(L.locator(".dr b")).to_have_text(["1606-10-01", "1606-10-02", "1606-10-03", "1606-10-04", "1606-20-01", "1606-20-02"])
    btn(o, "Samo risbe s pločevino").click(); expect(L.locator(".dr")).to_have_count(4); btn(o, "Samo risbe s pločevino").click(); expect(head).to_have_text("1606-10-01 SIDE WALL"); expect(L.locator(".dr").first).to_contain_text("3D")
    o.get_by_label("Datoteka").select_option("1606-10-01 Plosca.dxf"); V = o.locator(".view"); expect(V.locator(".sc")).to_have_text("Merilo: 1:5, 1:2"); expect(V.locator(".over")).to_be_visible(); o.wait_for_timeout(300)
    def mm(w, h):
        btn(V, "Cel list").click(); r = V.locator(".sheet").bounding_box(); s = min((r["width"] - 16) / w, (r["height"] - 16) / h); x, y = r["x"] + (r["width"] - w * s) / 2, r["y"] + (r["height"] + h * s) / 2; return lambda a, b: (x + a * s, y - b * s)
    at = mm(420, 297); tool = lambda name: V.locator("nav").get_by_role("button", name=name, exact=True).click(); want = lambda *l: expect(V.locator(".mk span")).to_have_text(list(l))
    tool("Mera"); o.mouse.click(*at(45, 160)); o.mouse.click(*at(215, 160)); want("850"); tool("Ø in R"); o.mouse.click(at(57, 172)[0] + 2.2 * (at(1, 0)[0] - at(0, 0)[0]), at(57, 172)[1]); want("850", "Ø 22"); shot(o, "8-measure")
    btn(o, "Naslednja risba").click(); expect(head).to_have_text("1606-10-02 SLOPED WALL"); btn(o, "Prejšnja risba").click(); o.get_by_label("Datoteka").select_option("1606-10-01 Plosca.dxf"); want("850", "Ø 22"); V.get_by_role("button", name=re.compile("^Shrani")).click(); expect(V.locator("footer p")).to_have_text("Shranjeno. Vidijo vsi."); ok("press brake: order, sklopi, drawings; measured in the scale of the view, kept while switching, saved")
    btn(o, "Naslednja risba").click(); expect(V.locator(".sc")).to_have_text("Merilo: 1:1"); q = o.get_by_role("searchbox"); q.fill("lifting"); expect(L.locator(".dr b")).to_have_text(["1606-10-04"]); L.locator(".dr").click(); expect(o.locator("#no3")).to_contain_text("Risbe ni v mapi"); btn(o, "Počisti iskanje").click(); L.locator(".dr").first.click()
    btn(o, "3D", exact=True).click(); expect(o.locator("#strip")).to_contain_text("Debelina 5 mm"); btn(o, "Mera", exact=True).click(); r = o.locator("#stage").bounding_box(); o.wait_for_timeout(500); o.mouse.click(r["x"] + (r["width"] - 62) / 2, r["y"] + r["height"] / 2 + 20); expect(o.locator("#foot")).to_contain_text("Ravna ploskev"); btn(o, "Počisti", exact=True).click()
    o.get_by_label("Datoteka").select_option("Sestav zalogovnika.step"); expect(o.locator("#strip .pc")).to_have_count(3); btn(o, "Razstavi").click(); o.locator("#strip .pc").last.click(); expect(o.locator("#foot")).to_contain_text("1606-10-02"); shot(o, "9-assembly"); btn(o, "Samo ta del").click(); expect(o.locator("#strip")).to_contain_text("Debelina 5 mm"); btn(o, "Nazaj na sklop").click(); o.locator("#strip .pc").last.click(); btn(o, "Odpri risbo").click(); expect(head).to_have_text("1606-10-02 SLOPED WALL"); expect(V.locator(".sc")).to_have_text("Merilo: 1:1"); ok("3D: a part, the assembly, taken apart, one part of it, from there to its drawing")

    # ---- a finger on a tablet held upright, and a phone
    t = page("Operater 1", "abc", 800, 1280, has_touch=True, device_scale_factor=1.5); T = t.locator("#list"); expect(T).to_be_hidden(); btn(t, "Seznam").tap(); expect(T).to_be_visible(); t.locator("#list .jr").first.tap(); expect(T).to_be_hidden(); expect(t.locator("#head h2")).to_contain_text("21_2"); shot(t, "10-upright"); rail(t, "Krivljenje").tap(); expect(t.locator("#head h2")).to_contain_text("1606-10-01"); t.wait_for_timeout(900)
    cdp = t.context.new_cdp_session(t); r = t.locator(".sheet").bounding_box(); y = r["y"] + r["height"] / 2; touch = lambda k, *l: cdp.send("Input.dispatchTouchEvent", {"type": k, "touchPoints": [{"x": a, "y": b, "id": i} for i, (a, b) in enumerate(l)]})
    def swipe(a, b):
        touch("touchStart", (a, y))
        for i in range(1, 6): touch("touchMove", (a + (b - a) * i / 5, y))
        touch("touchEnd")
    X = r["x"] + r["width"] / 2; swipe(X + 150, X - 150); expect(t.locator("#head h2")).to_contain_text("1606-10-02"); t.wait_for_timeout(700); swipe(X - 150, X + 150); expect(t.locator("#head h2")).to_contain_text("1606-10-01"); shot(t, "11-brake-upright")
    small = t.evaluate("[...document.querySelectorAll('button,select,input,a')].filter(e=>e.offsetParent&&e.getBoundingClientRect().height<40).map(e=>e.textContent||e.className)"); assert not small, small; ok("upright with a finger: the list slides in, a swipe goes to the next drawing, everything is large enough")
    f = page("Zaslon", "", 390, 800, has_touch=True); wide = f.evaluate("document.documentElement.scrollWidth"); assert wide <= 390, wide; expect(btn(f, "Izrezano", exact=True)).to_have_count(0); expect(btn(f, "Slab kos")).to_have_count(0); shot(f, "12-phone"); ok("a viewer on a phone sees everything and changes nothing")

    # ---- this device, history, what others see at once
    btn(o, "DETEL").click(); btn(dlg(o), "Nastavitve").click(); st = lambda name: o.locator("#set nav").get_by_role("button", name=name).click(); st("Ta naprava"); o.locator("#set").get_by_role("button", name="Plazma", exact=True).click(); btn(o, "Samo na svojem stroju").click(); btn(o, "Velika (za rokavice)").click(); btn(o, "Temen").click(); shot(o, "13-device"); expect(btn(o, "Stroji in mape")).to_have_count(0)
    o.reload(); expect(rail(o, "Plazma")).to_have_attribute("aria-pressed", "true"); expect(btn(o, "Izrezano", exact=True)).to_be_visible(); rail(o, "Laser").click(); expect(btn(o, "Izrezano", exact=True)).to_have_count(0); expect(btn(o, "Slab kos")).to_be_visible(); shot(o, "14-dark"); ok("a tablet belongs to a machine and confirms only there; large buttons, dark")
    g.locator("#rail button").first.click(); g.locator("#list .jr").first.click(); btn(g, "Izrezano", exact=True).click(); expect(o.locator("#head h2")).to_contain_text("1 od 3 tabel", timeout=8000); btn(g, "DETEL").click(); btn(dlg(g), "Zgodovina").click(); expect(g.locator("#set tbody tr").first).to_contain_text("21_2: izrezano 1 od 3"); expect(g.locator("#set")).to_contain_text("Slab kos 1606-10-02"); shot(g, "15-history"); ok("other tablets see a change at once; the history")
    btn(o, "Operater 1").click(); btn(dlg(o), "Odjava").click(); expect(btn(o, "Prijava")).to_be_visible(); b.close()
assert not errors, errors
print(f"\n{n} steps passed, no errors on the pages")
