"""A year of work, so that DETEL is not only quick with five sheets: 500 programs, 40 orders with 1,600 drawings, a program with 60,000 lines. Measured with nothing beside it.
The limits are what a person at a machine still accepts, on an ordinary computer; on a very slow one they can fail without a bug."""
from playwright.sync_api import sync_playwright
from lib import *
import nctool
k = Kos().samples(); R = random.Random(1); id = 1000
for o in range(3, 43):
    lines = []
    for n in range(40):
        id += 1; no = f"{1700 + o}-{n // 10 + 1}0-{n % 10 + 1:02d}"; k.art(id, no, R.choice(["STENA", "OKVIR", "NOSILEC", "POKROV"]), [plate(i + 1, R.choice(["PL 3", "PL 5", "PL 8", "PL 10"]), R.randint(1, 4), 100 * R.randint(1, 9), 50 * R.randint(1, 9)) for i in range(R.randint(1, 4))]); lines.append(k.line(id, R.randint(1, 3), f"Sklop {n // 10 + 1}"))
    k.order(o, f"N26-{o:04d}", f"STROJ {o}", lines, [f"Sklop {i}" for i in range(1, 5)])
z = Shop(kos=k); op = z.op; nos = [a["drawing_no"] for a in k.articles.values()]
for i in range(500): t = nctool.laser("x", random.Random(i), most=10)[0]; t = re.sub(r"\(17\d\d-\d0-\d\d", lambda m: "(" + R.choice(nos), t); (z.laser / f"{2000 + i // 4}_{i % 4 + 1}.CNC").write_text(t)
big = nctool.laser("9000_1", random.Random(3), most=6)[0]; i = big.rindex("G65P8041H#513"); z.put("9000_1.CNC", big[:i] + "\r\n".join(f"G1 X{300 + n % 7 * .1:.3f} Y{200 + n * .001:.3f}" for n in range(60000)) + "\r\n" + big[i:])
t0 = time.time(); z.look(); note(f"reading 500 new programs: {time.time() - t0:.1f} s")
for x in op.st["sheets"][:200]: op.do("sheet.cut", machine=x["m"], file=x["file"], done=0)
def took(what, f, limit, n=5):
    l = []
    for _ in range(n): t = time.time(); f(); l.append(time.time() - t)
    l.sort(); return check(f"{what}: under {limit} s", l[len(l) // 2] < limit, f"{l[len(l) // 2]:.2f} s") and note(f"{what}: {l[len(l) // 2]:.2f} s")
with section("the server"):
    took("the state of everything", lambda: op("GET", "/api/state"), .7); took("the orders", lambda: op("GET", "/api/orders"), .7); took("what is to be bent", lambda: op("GET", "/api/bend"), 1); took("the history", lambda: op("GET", "/api/history"), .3); took("looking into the folders again", z.look, 1.5); s = [x for x in op.st["sheets"] if x["state"] == "wait"]; took("a confirmation", lambda: op.do("sheet.cut", machine=s[0]["m"], file=s.pop(0)["file"], done=0), .5); took("a program with 60,000 lines", lambda: op.raw("GET", f"/api/program?machine={z.L}&file=9000_1.CNC"), 1)
    U = [User("Operater 1", "abc") for _ in range(10)]; t = time.time(); T_ = [threading.Thread(target=lambda u: [u("GET", "/api/state") for _ in range(5)], args=(u,)) for u in U]; [x.start() for x in T_]; [x.join() for x in T_]; t = (time.time() - t) / 5; check("ten tablets ask at once: under 3 s for all", t < 3, f"{t:.1f} s")
with sync_playwright() as p, section("the pages", lambda: d.g):
    b = browser(p); d = Tablet(b, "tablet", signin=False); g = d.g; t = time.time(); d.signin("Operater 1", "abc"); g.locator("#list .jr").first.wait_for(); check("signed in and all is there: under 4 s", time.time() - t < 4, f"{time.time() - t:.1f} s")
    def ms(what, f, wait, limit): t = time.time(); f(); until(wait, 20, .02); t = time.time() - t; check(f"{what}: under {limit} s", t < limit, f"{t:.2f} s"); note(f"{what}: {t:.2f} s")
    e = g.locator("#list .jr").nth(20); n = e.locator("b").inner_text(); ms("another sheet", e.tap, lambda: g.locator("#head h2").inner_text().startswith(n) and g.locator("#strip input").count(), 1.5); s = g.get_by_role("searchbox"); ms("a search over all", lambda: s.fill("2101_3"), lambda: g.locator("#list .jr").count() == 1, 1); d.press(d.btn("clearSearch")); ms("a part in all sheets", lambda: (d.press(d.btn("by.part")), s.fill("170")), lambda: g.locator("#list .job").count() > 3, 2); d.press(d.btn("clearSearch")); d.press(d.btn("by.job")); s.fill("9000"); ms("the program with 60,000 lines", g.locator("#list .jr").first.tap, lambda: g.locator("#strip input").count(), 10); d.press(d.btn("code")); d.settle(300); t = time.time(); [d.press(d.btn("partNext")) for _ in range(4)]; check("and its slider still follows: 4 presses under 4 s", time.time() - t < 4, f"{time.time() - t:.1f} s")
    ms("the press brake", lambda: d.rail("Krivljenje"), lambda: g.locator("#list .dr").count() > 0, 2.5); ms("by thickness over all orders", lambda: (d.press(d.btn("sort.t")), d.press(d.btn("bt.all"))), lambda: g.locator("#list .br").count() > 50, 2.5); ms("a search there", lambda: s.fill("1710-10"), lambda: 0 < g.locator("#list .br").count() < 60, 1.5); d.shot("much"); check("no error in the browser", not d.errors, d.errors[:3]); d.close(); b.close()
finish()
