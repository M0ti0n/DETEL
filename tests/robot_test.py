"""A robot that presses at random, on a phone, tablets and a PC, as an operator, an admin and a viewer, and looks at the screen as a person would: errors, broken text,
something over something, no way on. The seed is printed: SEED=... repeats the same presses. Odd names are in the data on purpose."""
from playwright.sync_api import sync_playwright, Error
from lib import *
import nctool, screens
STEPS = 900 if LONG else 180; print(f"(SEED={SEED}, {STEPS} presses on each device)")
k = Kos().samples(); k.art(900, "X-<b>1</b>", "<img src=x onerror=window.HACKED=1>", [plate(1, "<script>window.HACKED=1</script>"), plate(2, "x" * 200)]); k.art(901, "D" * 60, "ŽELEZNA ŠČITNA PLOŠČA " * 6, [plate(1)]); k.order(3, "N26-0003", "<img src=x onerror=window.HACKED=1>", [k.line(900, 1, "<i>Sklop</i>"), k.line(901, 100000)], ["<i>Sklop</i>"], "{0}")
z = Shop(kos=k); os.chmod(z.laser, 0o777); z.gz.seconds = 3600; op = z.op
for i in range(6): z.put(f"5{i}_1.CNC", nctool.laser("x", random.Random(i + 20), most=4)[0])
z.put("<b>x_1.CNC", nctool.laser("x", random.Random(1), most=2)[0]); z.look()
def users():
    """the three people of this test: a press at random may have changed or removed them"""
    for n, r, pw in (("Admin", "admin", ""), ("Operater 1", "operator", "abc"), ("Zaslon", "viewer", "abc")): sql(f"UPDATE app_user SET role = '{r}' WHERE name = '{n}'")
STOP = re.compile("|".join(map(re.escape, (T["signOut"], T["print"], T["backupNow"], T["changePassword"], T["setPassword"], T["save"] + "X", T["remove"], T["rename"], T["clearPassword"]))))
DEV = [("tablet", "Operater 1", "light", {}), ("phone", "Operater 1", "dark", {}), ("screen24", "Operater 1", "light", {"tabs": "1"}), ("tablet-upright", "Operater 1", "light", {"size": "large"}), ("pc", "Admin", "dark", {}), ("tablet", "Zaslon", "light", {"full": "1"})]
with sync_playwright() as p:
    b = browser(p)
    for i, (dev, who, theme, keep) in enumerate(DEV):
        W = f"{dev}, {who}, {theme}{', ' + ', '.join(keep) if keep else ''}"
        with section(f"{W}: pressing at random", lambda: d.g):
            R = random.Random(SEED * 100 + i); pw = "" if who == "Admin" else "abc"; d = Tablet(b, dev, who, pw, theme=theme, keep=keep); g = d.g; path, found, F = [], {x: {} for x in screens.WHAT}, Fingers(g) if d.d["touch"] else None; e0 = 0
            for n in range(STEPS):
                if g.locator(".signin").count(): users(); d.signin(who, pw); path.append("(signed in again)")
                try:
                    if R.random() < .12:   # a finger on the drawing, the sheet or the model
                        c = g.locator("#stage canvas, .view .sheet").first
                        if c.count() and c.is_visible() and not g.locator("dialog[open]").count():
                            r = c.bounding_box()
                            if not r: continue   # it went away between two looks
                            x, y = r["x"] + r["width"] * R.random(), r["y"] + r["height"] * R.random(); what = R.choice(["tap", "drag", "hold", "pinch"] if F else ["tap", "drag"]); path.append(f"{what} on the picture")
                            if what == "tap": (g.touchscreen.tap if F else g.mouse.click)(x, y)
                            elif what == "hold": F.hold(x, y)
                            elif what == "pinch": F.pinch(x, y, R.randint(20, 120), R.randint(20, 120), 4)
                            elif F: F.drag((x, y), (r["x"] + r["width"] * R.random(), r["y"] + r["height"] * R.random()), 4, 3)
                            else: g.mouse.move(x, y); g.mouse.down(); g.mouse.move(r["x"] + r["width"] * R.random(), y, steps=3); g.mouse.up()
                            continue
                    if g.locator("#veil").is_visible(): g.wait_for_timeout(250)   # it slides in
                    box = "dialog[open]" if g.locator("dialog[open]").count() else "#list" if g.locator("#veil").is_visible() else "body"   # under a window, or the list that slid in, nothing can be pressed
                    l = g.locator(f"{box} button:visible, {box} select:visible, {box} input:visible, {box} [role=checkbox]:visible").element_handles()
                    if not l: check(f"{W}: after {n} presses there is something to press", False, " > ".join(path[-8:])); g.reload(); continue
                    e = R.choice(l); name = (e.get_attribute("aria-label") or e.inner_text() or e.get_attribute("placeholder") or "").strip()[:50].replace("\n", " "); tag = e.evaluate("x => x.tagName + ':' + (x.type || '') + (x.disabled ? ':off' : '')")
                    if tag.endswith(":off") or STOP.search(name) or "file" in tag: continue
                    path.append(f"{tag.split(':')[0].lower()} {name}")
                    if tag.startswith("SELECT"): e.select_option(R.choice(e.evaluate("x => [...x.options].map(o => o.value)")))
                    elif tag.startswith("INPUT:range"): e.evaluate("(x, v) => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(x, v); x.dispatchEvent(new Event('input', {bubbles: true})); }", str(R.randint(0, int(e.get_attribute("max") or 9))))
                    elif tag.startswith("INPUT") and not re.search("checkbox|radio", tag): e.fill(R.choice(["", "šč 12", "9" * 30, "<b>x</b>", "-5", "1606", "21"]) if "number" not in tag else R.choice(["", "3", "-1", "99999"]))
                    elif d.d["touch"]: e.tap(timeout=1500)
                    else: e.click(timeout=1500)
                    if R.random() < .1: g.keyboard.press(R.choice(["Escape", "Tab", "Enter", "ArrowDown", "Control+z", "Delete"])); path.append("a key")
                    if R.random() < .02: g.reload(); g.locator("#rail, .signin").first.wait_for(); path.append("(loaded again)")
                except Error as x:
                    if ("covered" in str(x) or "intercepts" in str(x)) and "<dialog open" not in str(x) and 'id="veil"' not in str(x): found["covered"].setdefault(f"{path[-1]}: {re.search(r'<[^>]*> ?[^ ]* ?(from [^ ]+ )?', str(x)[str(x).find('- <'):])[0][:120] if '- <' in str(x) else ''}", " > ".join(path[-3:]))
                    g.keyboard.press("Escape")
                if len(d.errors) > e0: d.errors[e0] += f" [after: {' > '.join(path[-6:])}]"; e0 = len(d.errors)
                if n % 6 == 0:
                    g.wait_for_timeout(200)
                    if not g.locator("#rail, .signin").count(): check(f"{W}: the page is alive after {n} presses", False, "last: " + " > ".join(path[-8:])); g.screenshot(path=f"{SHOTS}/{dev}-{i}-dead.png"); g.goto(URL); continue
                    if g.locator("#rail").count():
                        r = screens.look(d, 0)
                        for x in screens.WHAT:
                            for y in r[x]:
                                if y not in found[x]: found[x][y] = " > ".join(path[-3:]); len(found[x]) < 4 and x in ("over", "covered", "outside", "textOnText") and g.screenshot(path=f"{SHOTS}/{dev}-{i}-{x}-{len(found[x])}.png")
            check(f"{W}: alive after {STEPS} presses", g.locator("#rail, .signin").count() > 0, " > ".join(path[-8:])); check(f"{W}: names with HTML in them are only text", not g.evaluate("window.HACKED")); check(f"{W}: no error in the browser and none of the server", not d.errors, d.errors[:4])
            for x, y in screens.WHAT.items():
                if x in ("small", "ids"): continue
                check(f"{W}: {y}", not found[x], "; ".join(f"{q} (after {s})" for q, s in list(found[x].items())[:8]) + (f" … {len(found[x])} in all" if len(found[x]) > 8 else ""))
        d.close()
    b.close()
with section("what was pressed left no nonsense behind"):
    users(); op = User("Operater 1", "abc")   # an admin who changes somebody's rights signs him out
    s = op.st; check("never two sheets on one machine, never more cut than wanted", all(sum(x["state"] == "run" for x in s["sheets"] if x["m"] == m) <= 1 for m in (z.L, z.P)) and all(0 <= x["done"] <= x["times"] for x in s["sheets"])); same("the original programs are untouched", [f.name for f in z.laser.glob("5?_1.CNC") if f.read_bytes().decode() != nctool.laser("x", random.Random(int(f.name[1]) + 20), most=4)[0]], [])
finish()
