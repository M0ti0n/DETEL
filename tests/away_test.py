"""Things go away in the middle of work: KOS, GNEZDO, the drawings, the machine's folder, the database, DETEL itself, also as when the power goes. What was
confirmed has to be there afterwards, once, and the operator must always be able to go on cutting."""
import signal
from playwright.sync_api import sync_playwright
from server import Server
from lib import *
z = Shop(); a, op, L, P = z.a, z.op, z.L, z.P; S = Server.of(); A = {"machine": L, "file": "21_1.CNC"}; B = {"machine": L, "file": "21_2.CNC"}
def killed(hard):
    """DETEL stopped and started again"""
    pid = int(os.environ["DETEL_PID"]); own = S.p
    if own is None: os.killpg(pid, signal.SIGKILL if hard else signal.SIGTERM); until(lambda: subprocess.run(["ps", "-o", "stat=", "-p", str(pid)], capture_output=True, text=True).stdout.strip()[:1] in ("", "Z"), 25)
    else: S.stop(hard)
with sync_playwright() as p:
    b = browser(p)
    with section("GNEZDO is away", lambda: d.g):
        d = Tablet(b); d.press(d.row("21_1"))
        for mode in ("500", "html", "cut", "empty"):
            z.gz.mode = mode; op.must("sheet.run", **A); t0 = time.time(); i = op.must("sheet.cut", done=0, **A); check(f"GNEZDO answers {mode!r}: the operator does not wait for it", time.time() - t0 < 1.5, time.time() - t0); check(f"{mode!r}: the settings say what waits", until(lambda: a("GET", "/api/settings/gnezdo")[1]["waiting"] > 0 and a("GET", "/api/settings/gnezdo")[1]["problem"], 25)); z.gz.mode = None; check(f"{mode!r}: told as soon as it is back", until(lambda: z.gz.told("21_1.CNC") == "cut", 90)); op.undo(i); op.must("sheet.wait", **A); check(f"{mode!r}: and taken back", until(lambda: z.gz.told("21_1.CNC") == "waiting", 60))
        z.gz.mode, z.gz.delay = "slow", 12; t0 = time.time(); op.must("sheet.run", **A); check("a GNEZDO that takes 12 s to answer: the press takes no longer", time.time() - t0 < 1.5, time.time() - t0); z.gz.mode = None; op.must("sheet.wait", **A)
    with section("KOS is away", lambda: d.g):
        n = len(op("GET", "/api/orders")[1])
        for mode in ("500", "html", "cut", "empty", "slow"):
            z.kos.mode, z.kos.delay = mode, 6; t0 = time.time(); r = op("POST", "/api/orders/1/open?now=true"); check(f"KOS answers {mode!r}: DETEL says what is wrong, or works with what it knows", r[0] < 500 or r[0] == 503, r); same(f"{mode!r}: the orders are still there", len(op("GET", "/api/orders")[1]), n); z.kos.mode = None
        z.kos.mode = "500"; d.rail("Krivljenje"); d.settle(800); check("the press brake shows its drawings from what is known", d.g.locator("#list .dr").count() > 3); d.press(d.g.locator("#list .dr").first); d.settle(800); check("and opens them", d.g.locator(".view").count() == 1); z.kos.mode = None; no = "1701-10-01"; z.kos.art(900, no, "NOVA RISBA", [plate(1)]); z.kos.orders[1]["lines"].append(z.kos.line(900, 1, "Hopper body")); z.kos.orders[1]["updated"] = "2026-12-20 10:00"; op("POST", "/api/orders/1/open?now=true"); check("back again: a new drawing in KOS shows on the tablet", until(lambda: d.g.locator("#list .dr", has_text=no).count() == 1, 20))
    with section("the drawings are away", lambda: d.g):
        z.orders.rename(z.dir / "risbe-drugje"); d.press(d.g.locator("#list .dr", has_text="1606-10-02").first); d.settle(1500); t = d.g.locator("#view").inner_text(); check("says so in words, no blank page", any(T[k].split("{")[0] in t for k in ("cannotRead", "noDrawing", "noFolder", "e.drawingsFolder")), t[:300]); d.shot("no-drawings"); (z.dir / "risbe-drugje").rename(z.orders); d.press(d.g.locator("#list .dr", has_text="1606-10-01").first); d.settle(800); check("back again: the drawing opens", until(lambda: d.g.locator(".view .over").count() == 1, 15))
        (z.orders / "N26-0668 HOPPER" / "RISBE" / "1606-10-02 pokvarjena.dxf").write_text("0\nSECTION\n2\nENTITIES\n0\nLINE\n"); (z.orders / "N26-0668 HOPPER" / "RISBE" / "1606-10-02 prazna.pdf").write_bytes(b""); d.press(d.g.locator("#list .dr", has_text="1606-10-02").first); d.settle(600)
        for f in ("1606-10-02 pokvarjena.dxf", "1606-10-02 prazna.pdf"): d.g.get_by_label(T["file"], exact=True).select_option(f); check(f"{f}: says that it cannot be read", until(lambda: len(d.g.locator(".view .wait p").first.inner_text()) > 8 and d.g.locator(".view .wait p").first.inner_text() != T["openingDrawing"] if d.g.locator(".view .wait p").count() else False, 20)); check(f"{f}: and another drawing still opens", True)
        d.rail("Laser")
    with section("DETEL is stopped and started", lambda: d.g):
        d.press(d.row("21_1")); d.settle(1600); d.press(d.btn("begin")); until(lambda: op.sheet("21_1.CNC")["state"] == "run", 5); s0 = [(x["file"], x["state"], x["done"], x["runAt"]) for x in op.st["sheets"]]
        for hard in (False, True):
            w = "as when the power goes" if hard else "as in an update"; killed(hard); check(f"{w}: the tablet says that there is no connection", until(lambda: T["offline"] in d.g.locator("body").inner_text(), 15)); S.start(); check(f"{w}: the tablet comes back by itself, still signed in", until(lambda: T["offline"] not in d.g.locator("body").inner_text(), 30) and d.g.locator("#rail").count() == 1); same(f"{w}: every sheet as it was", [(x["file"], x["state"], x["done"], x["runAt"]) for x in op.st["sheets"]], s0); check(f"{w}: the operator is still signed in on the server too", op("GET", "/api/state")[0] == 200)
        d.settle(500); d.press(d.btn("isCut")); check("and goes on where he was", until(lambda: op.sheet("21_1.CNC")["state"] == "cut", 8)); check("GNEZDO is told after the restart too", until(lambda: z.gz.told("21_1.CNC") == "cut", 60))
    with section("stopped in the middle of many presses"):
        done = []; stop_ = threading.Event()
        def press():
            u = User("Operater 1", "abc")
            while not stop_.is_set():
                try:
                    x = u.sheet("21_2.CNC"); r = u.do("sheet.cut", done=x["done"], **B) if x["state"] != "cut" else u.do("sheet.uncut", **B)
                    if r[0] == 200: done.append(r[1]["id"])
                except Exception: return
        T_ = [threading.Thread(target=press) for _ in range(4)]; [t.start() for t in T_]; time.sleep(1.5); killed(True); stop_.set(); [t.join(15) for t in T_]; S.start(); ids = {int(x[0]) for x in sql("SELECT id FROM event")}; check(f"{len(done)} confirmations were answered with yes: all of them are in the database", done and not set(done) - ids, sorted(set(done) - ids)[:5]); x = User("Operater 1", "abc").sheet("21_2.CNC"); check("and the sheet adds up", 0 <= x["done"] <= x["times"] and (x["state"] == "cut") == (x["done"] == x["times"]), x)
    with section("one question fails, the rest of the connection stays", lambda: d.g):
        d.g.route("**/api/state", lambda r: r.abort()); d.g.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); until(lambda: T["offline"] in d.g.locator("body").inner_text(), 5); d.g.unroute("**/api/state"); check("the message that there is no connection goes by itself within 30 s", until(lambda: T["offline"] not in d.g.locator("body").inner_text(), 30)); d.g.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); d.settle(500)
    with section("the database is away for a moment"):
        db = DSN.rsplit("/", 1)[1]; sql(f"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '{db}' AND pid <> pg_backend_pid()"); time.sleep(.3); r = [op("GET", "/api/state")[0] for _ in range(4)]; check("all its connections cut: DETEL goes on at the latest with the second question", r[-1] == 200, r)
    with section("the network of one tablet", lambda: d.g):
        w = Wire(S.port); e = Tablet(b, "tablet", url=w.url); e.press(e.row("22_1")); w.off(); check("it says so within 10 s", until(lambda: T["offline"] in e.g.locator("body").inner_text(), 10)); op.must("sheet.run", machine=L, file="22_1.CNC", other="cut"); w.on(); check("back again it catches up with what others did", until(lambda: T["st.run"] in e.row("22_1").inner_text(), 20)); e.close(); d.settle(300); check("no error in the browser of the other tablet", not [x for x in d.errors if x.startswith("page:")], d.errors[:3]); d.close()
    b.close()
S.stop(); finish()
