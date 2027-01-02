#!/usr/bin/env python3
"""The whole test harness of DETEL: one command, and a report.

    python3 tests/all.py --build              builds DETEL from this folder and runs everything
    python3 tests/all.py --app DIR tools nc   only these suites, on a DETEL that is already published to DIR
    python3 tests/all.py --list               what there is
    python3 tests/all.py --play               starts a DETEL full of sample data to try by hand, and says how to get in

Each suite gets a DETEL of its own on a free port, with an empty database and empty folders that are removed afterwards. It never touches the
database "detel", KOS, GNEZDO, SOVA or a machine's folder. Needs PostgreSQL on this computer, Python 3.12 with playwright and ezdxf, and Chrome.
  --app DIR        the program to test (default: /opt/detel/program, or what --build made)
  --build          builds it first (needs .NET 10 and Node 22)
  --jobs N         how many suites at once (default: half of the processors)
  --long           more random work
  --kos/--gnezdo/--sova DIR   the real apps, for the suite "apps" (tests/README.md says where to get them)
  --sokol DIR      the real SOKOL, for the suite "sokol"
  --out DIR        the report goes there; two runs at once need two folders
  --accept         "layout" writes down where everything is now, as the place where it has to stay
The report: tests/report/index.html, with pictures."""
import argparse, glob, html, os, re, secrets, shutil, subprocess, sys, tempfile, threading, time
from server import HERE, ROOT, Server, chrome, pg, port, stop
OUT = os.path.join(HERE, "report")
# name, file, what it is about, seconds allowed; those marked with a star stop at their first failure, the others go on
SUITES = [
    ("static", "static_test.py", "Texts, icons and names: nothing used that does not exist, nothing in the repository that must not be there", 120),
    ("rights", "rights_test.py", "Every call of the server: who may, and what it does with nonsense", 900),
    ("folder", "folder_test.py", "The machines' folders: odd, broken, changed, huge and missing programs and job files", 900),
    ("work", "work_test.py", "Random work of many people at once, compared with a second bookkeeping; undo; what GNEZDO is told", 1200),
    ("nc", "nc_test.py", "NC view: cuts, parts, order, where to go on, report, compared with a second reader; plasma too", 1200),
    ("turn", "turn_test.py", "Turning a program by 90, 180, 270: every point of every cut; the picture; when it is refused", 1200),
    ("tools", "tools_test.py", "Measuring tools on DXF and PDF: mouse, finger, pen; every tool, every snap; save, undo, delete", 1500),
    ("model", "model_test.py", "3D models: known sizes, inches, feet, assemblies, broken files, fingers", 900),
    ("intended", "intended_test.py", "A shift as it should go: laser, plasma, press brake, by people who know DETEL", 900),
    ("novice", "novice_test.py", "The same by people who do not: double taps, wrong buttons, lost connection, two tablets, going back", 1500),
    ("layout", "layout_test.py", "Every screen on seven devices: texts inside their buttons, nothing over anything, nothing moves", 2700),
    ("who", "who_test.py", "Who sees which machine: the setting, the buttons on the left, what the others may not do and what still counts", 300),
    ("one", "one_test.py", "One part of a program as a program of its own: every cut, what is refused, a bad part counted once, the window", 600),
    ("half", "half_test.py", "A sheet of two programs, A and B: one sheet in the list, counted once, GNEZDO told of the sheet, first A then B", 600),
    ("format", "format_test.py", "The codes of a machine as data: GNEZDO's machine file, a control with other codes, what is refused, the last look, the settings", 600),
    ("offer", "offer_test.py", "An order that began as an offer: what was nested, cut and bent under the offer's number belongs to it", 300),
    ("sokol", "sokol_test.py", "The search over the whole file server: finding, opening, what must not be given; with --sokol the real SOKOL", 600),
    ("robot", "robot_test.py", "Presses at random on a phone, a tablet and a PC, and looks for faults a person would see", 1500),
    ("away", "away_test.py", "KOS, GNEZDO, the folders, the network or DETEL itself go away in the middle of work", 1200),
    ("speed", "speed_test.py", "A year of work: 500 sheets, 40 orders, a program with 60,000 lines", 900),
    ("apps", "apps_test.py", "Together with the real KOS, GNEZDO and SOVA (only with --kos, --gnezdo, --sova)", 900),
    ("api", "api_test.py", "The server, step by step *", 600),
    ("ui", "ui_test.py", "A day of work, clicked through *", 900),
]
NOSERVER = {"static"}
class Run:
    def __init__(s, suite, a, role, pw): s.name, s.file, s.about, s.limit = suite; s.a, s.role, s.pw = a, role, pw; s.checks, s.notes, s.out, s.t, s.log, s.code, s.skip = [], [], "", 0, "", 0, ""
    def go(s):
        t0 = time.time(); db = f"detel_test_{s.name}_{secrets.token_hex(3)}"; tmp = tempfile.mkdtemp(prefix=f"detel-{s.name}-"); os.chmod(tmp, 0o755); procs = []; shots = os.path.join(OUT, s.name); os.makedirs(shots, exist_ok=True); own = None
        env = {**os.environ, "DATA": os.path.join(tmp, "shop"), "SHOTS": shots, "DETEL_LOG": os.path.join(tmp, "detel.log"), "PYTHONUNBUFFERED": "1", "LONG": "1" if s.a.long else "", "CHROME": chrome(), "ACCEPT": "1" if s.a.accept else "", "TMP_SUITE": tmp, "NO_PROXY": "127.0.0.1,localhost", "no_proxy": "127.0.0.1,localhost"}
        for k in ("kos", "gnezdo", "sova", "sokol"): env["APP_" + k.upper()] = os.path.abspath(getattr(s.a, k)) if getattr(s.a, k) else ""
        os.makedirs(env["DATA"])
        try:
            if s.name not in NOSERVER:
                pg(f"createdb -O {s.role} -E UTF8 -T template0 {db}"); own = Server(s.a.app, port(), f"Host=127.0.0.1;Database={db};Username={s.role};Password={s.pw}", os.path.join(tmp, "data"), env["DETEL_LOG"]); own.start()
                env |= {"DETEL_URL": own.url, "DETEL_DB": f"postgresql://{s.role}:{s.pw}@127.0.0.1/{db}", "DETEL_START": own.json(), "DETEL_PID": str(own.p.pid)}
            if s.name in ("api", "ui"):
                for f, k in (("fake_kos.py", "KOS_URL"), ("fake_gnezdo.py", "GNEZDO_URL")): p = port(); procs.append(subprocess.Popen([sys.executable, f, str(p)], cwd=HERE, start_new_session=True)); env[k] = f"http://127.0.0.1:{p}"
                time.sleep(1)
            r = subprocess.Popen([sys.executable, s.file], cwd=HERE, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace", start_new_session=True); procs.append(r)
            try: s.out, _ = r.communicate(timeout=s.limit * (3 if s.a.long else 1)); s.code = r.returncode
            except subprocess.TimeoutExpired: stop(r, True); s.out = r.communicate()[0] + f"\nFAIL the suite ends in time | more than {s.limit} s"; s.code = 124
        except Exception as e: s.code = 99; s.out += f"\nFAIL the suite runs | {e}"
        finally:
            for p in procs: stop(p)
            if own: own.stop(); subprocess.run(["pkill", "-f", own.url.split("//")[1]], capture_output=True) if s.name == "away" else None
            if os.path.exists(env["DETEL_LOG"]): s.log = open(env["DETEL_LOG"], errors="replace").read()
            if s.name not in NOSERVER: pg(f"dropdb --if-exists --force {db}", must=False)
            shutil.rmtree(tmp, ignore_errors=True)
        s.parse(); s.t = time.time() - t0
    def parse(s):
        part = ""
        for l in s.out.splitlines():
            if l.startswith("## "): part = l[3:]
            elif l.startswith("ok  "): s.checks.append((part, l[4:].strip(), True, ""))
            elif l.startswith("BAD "): s.checks.append((part, l[4:].strip(), False, ""))
            elif l.startswith("FAIL"): w, _, y = l[4:].partition(" | "); s.checks.append((part, w.strip(), False, y))
            elif l.startswith("note "): s.notes.append(l[5:])
            elif l.startswith("SKIP "): s.skip = l[5:]
        if s.code and not s.bad: s.checks.append((part, "the suite runs to its end", False, (s.out.strip().splitlines() or ["no output"])[-1][:900] + " <- " + " ".join(s.out.strip().splitlines()[-14:-1])[-900:]))
        # an error the server did not expect is a bug, whatever the suite says
        bad = [m for m in re.findall(r"^(?:fail|crit): .*?(?=^\w{4}: |\Z)", s.log, re.M | re.S)]
        if s.name == "away": bad = [m for m in bad if "57P01" not in m]   # it cuts the connections to the database itself
        if s.name not in NOSERVER and not s.skip: s.checks.append(("the server's log", "no unexpected error in the server's log", not bad, f"{len(bad)}: " + " ".join(bad[0].split())[:900] if bad else ""))
    @property
    def bad(s): return [c for c in s.checks if not c[2]]
def report(runs, version, commit, t):
    e = html.escape; n = sum(len(r.checks) for r in runs); bad = sum(len(r.bad) for r in runs)
    def pics(r): return "".join(f'<figure><a href="{r.name}/{e(os.path.basename(p))}"><img loading="lazy" src="{r.name}/{e(os.path.basename(p))}"></a><figcaption>{e(os.path.basename(p)[:-4])}</figcaption></figure>' for p in sorted(glob.glob(os.path.join(OUT, r.name, "*.png")))[:400])
    def rows(r):
        o, last = "", None
        for part, w, good, why in r.checks:
            if part != last: o += f'<tr><th colspan="2">{e(part)}</th></tr>' if part else ""; last = part
            o += f'<tr class="{"" if good else "bad"}"><td>{"✓" if good else "✗"}</td><td>{e(w)}{f"<pre>{e(why)}</pre>" if why else ""}</td></tr>'
        return o
    open(os.path.join(OUT, "index.html"), "w", encoding="utf-8").write(f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DETEL test report</title><style>
:root{{color-scheme:light dark}}body{{font:16px/1.5 system-ui,sans-serif;max-width:1100px;margin:auto;padding:24px}}h1 small{{font-weight:400;font-size:16px}}.sum{{font-size:20px;font-weight:600}}.g{{color:light-dark(#1d7a1d,#7fd67f)}}.b{{color:light-dark(#b3261e,#ff8a80)}}details{{border:1px solid #8885;border-radius:8px;margin:8px 0;padding:8px 14px}}summary{{cursor:pointer}}summary b{{display:inline-block;min-width:90px}}summary span{{float:right}}table{{border-collapse:collapse;width:100%}}td,th{{text-align:left;padding:3px 8px;vertical-align:top}}td:first-child{{width:22px}}.bad{{background:#f003}}pre{{white-space:pre-wrap;overflow-wrap:anywhere;margin:2px 0;font-size:13px}}figure{{display:inline-block;margin:6px;vertical-align:top}}figure img{{max-width:210px;max-height:230px;border:1px solid #8886}}figcaption{{font-size:12px;max-width:210px;overflow-wrap:anywhere}}</style>
<h1>DETEL {e(version)} <small>commit {e(commit)}, {time.strftime("%Y-%m-%d %H:%M")}, {t / 60:.0f} min</small></h1><p class="sum {"b" if bad else "g"}">{f"{bad} of {n} checks failed" if bad else f"All {n} checks passed"}</p>
{"".join(f'<details {"open" if r.bad else ""}><summary><b>{r.name}</b> {e(r.about)}<span class="{"b" if r.bad else "g"}">{"skipped" if r.skip else (f"{len(r.bad)} failed of " if r.bad else "") + str(len(r.checks))} · {r.t:.0f} s</span></summary>{f"<p>{e(r.skip)}</p>" if r.skip else ""}<table>{rows(r)}</table>{"".join(f"<p>{e(x)}</p>" for x in r.notes)}{f"<details><summary>Pictures</summary>{pics(r)}</details>" if glob.glob(os.path.join(OUT, r.name, "*.png")) else ""}{f"<details><summary>Log of the server</summary><pre>{e(r.log[-8000:])}</pre></details>" if r.bad else ""}</details>' for r in runs)}</html>""")
def play(a, role, pw):
    """a DETEL with sample data that stays on until Ctrl+C"""
    tmp = tempfile.mkdtemp(prefix="detel-play-"); os.chmod(tmp, 0o755); db = f"detel_test_play_{secrets.token_hex(3)}"; pg(f"createdb -O {role} -E UTF8 -T template0 {db}"); s = Server(a.app, a.port or port(), f"Host=127.0.0.1;Database={db};Username={role};Password={pw}", os.path.join(tmp, "data"), os.path.join(tmp, "detel.log"))
    try:
        s.start(); os.environ |= {"DETEL_URL": s.url, "DATA": os.path.join(tmp, "shop"), "DETEL_LOG": s.log}; sys.path.insert(0, HERE); import lib; z = lib.Shop(); z.gz.seconds = 7200
        print(f"""DETEL is at {s.url}
  Admin (no password), "Operater 1" (password abc), "Zaslon" (only looks, password abc)
  laser programs   {z.laser}
  plasma programs  {z.plasma}
  orders, drawings {z.orders}
  its log          {s.log}
  database         psql postgresql://{role}:{pw}@127.0.0.1/{db}
Copy programs or drawings into those folders to try your own. KOS and GNEZDO are made up; Ctrl+C ends it and deletes everything.""", flush=True)
        while s.p.poll() is None: time.sleep(1)
        print("DETEL stopped by itself; the end of its log:\n" + open(s.log, errors="replace").read()[-3000:])
    except KeyboardInterrupt: pass
    finally: s.stop(); pg(f"dropdb --if-exists --force {db}", must=False); shutil.rmtree(tmp, ignore_errors=True)
def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("suites", nargs="*"); p.add_argument("--app"); p.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 2) // 2)); p.add_argument("--out", help="where the report goes (default: tests/report)"); p.add_argument("--port", type=int, help="for --play")
    for x in ("build", "long", "list", "accept", "play"): p.add_argument("--" + x, action="store_true")
    for x in ("kos", "gnezdo", "sova", "sokol"): p.add_argument("--" + x)
    a = p.parse_args(); global OUT; OUT = os.path.abspath(a.out or OUT)
    if a.list: return print("\n".join(f"{n:9} {w}" for n, _, w, _ in SUITES))
    if bad := [x for x in a.suites if x not in [s[0] for s in SUITES]]: raise SystemExit(f"No such suite: {', '.join(bad)} (see --list)")
    if a.build:
        a.app = os.path.join(tempfile.gettempdir(), "detel-under-test"); shutil.rmtree(a.app, ignore_errors=True)
        if not os.path.isdir(os.path.join(ROOT, "frontend", "node_modules")): subprocess.run(["npm", "ci", "--no-audit", "--no-fund"], cwd=os.path.join(ROOT, "frontend"), check=True)
        subprocess.run(["npm", "run", "build"], cwd=os.path.join(ROOT, "frontend"), check=True); subprocess.run(["dotnet", "publish", "-c", "Release", "-o", a.app, *os.environ.get("DOTNET_ARGS", "").split()], cwd=os.path.join(ROOT, "backend/src/Detel.Api"), check=True)
    a.app = os.path.abspath(a.app or "/opt/detel/program")
    if not glob.glob(os.path.join(a.app, "Detel.Api*")): raise SystemExit(f"No DETEL in {a.app}: use --app or --build")
    role = f"detel_test_{secrets.token_hex(4)}"; pw = secrets.token_hex(12); t0 = time.time(); pg(f"psql -qc \"CREATE ROLE {role} LOGIN PASSWORD '{pw}'\"")
    try:
        if a.play: return play(a, role, pw)
        shutil.rmtree(OUT, ignore_errors=True) if os.path.exists(os.path.join(OUT, 'index.html')) or OUT == os.path.join(HERE, 'report') else None; os.makedirs(OUT, exist_ok=True); runs = [Run(s, a, role, pw) for s in SUITES if not a.suites or s[0] in a.suites]; todo = [r for r in runs if r.name != "speed"]; lock = threading.Lock()
        def work():
            while True:
                with lock:
                    if not todo: return
                    r = todo.pop(0)
                r.go()
                with lock:
                    print(f"{'FAILED' if r.bad else 'skip' if r.skip else 'ok':7}{r.name:9} {len(r.checks) - len(r.bad)}/{len(r.checks)} checks, {r.t:.0f} s {r.skip}", flush=True)
                    for part, w, _, y in r.bad: print(f"        ✗ {part + ': ' if part and part != w else ''}{w}\n          {y[:500]}", flush=True)
        l = [threading.Thread(target=work) for _ in range(max(1, a.jobs))]; [x.start() for x in l]; [x.join() for x in l]
        todo.extend(r for r in runs if r.name == "speed"); work()   # measured with nothing beside it
    finally: pg(f"psql -qc 'DROP ROLE IF EXISTS {role}'", must=False)
    v = re.search(r"<Version>(.*?)</Version>", open(os.path.join(ROOT, "backend/src/Detel.Api/Detel.Api.csproj")).read()).group(1); commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip(); report(runs, v, commit or "?", time.time() - t0)
    n = sum(len(r.bad) for r in runs); print(f"\n{sum(len(r.checks) for r in runs)} checks, {n} failed, {(time.time() - t0) / 60:.1f} min. Report: {os.path.join(OUT, 'index.html')}"); sys.exit(1 if n else 0)
if __name__ == "__main__": main()
