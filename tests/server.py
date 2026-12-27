"""Starts and stops a DETEL for a test: a free port, a database of its own, a data folder of its own. Used by all.py, and by the suites that restart it."""
import glob, json, os, shutil, signal, socket, subprocess, sys, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)

def port():
    with socket.socket() as s: s.bind(("127.0.0.1", 0)); return s.getsockname()[1]
def pg(cmd, must=True):
    """a command as the PostgreSQL superuser of this computer"""
    pre = ["su", "postgres", "-c"] if os.geteuid() == 0 else ["sudo", "-n", "-u", "postgres", "bash", "-c"]
    r = subprocess.run([*pre, f"cd /tmp; {cmd}"], capture_output=True, text=True)
    if r.returncode and must: raise SystemExit(f"PostgreSQL does not do this: {cmd}\n{r.stderr}\nIs it running (service postgresql start), and may you use it as postgres (root, or sudo without a password)?")
    return r.stdout
def chrome(): return os.environ.get("CHROME") or next((x for x in map(shutil.which, ("google-chrome", "chromium", "chromium-browser")) if x), "")
def program(app, name):
    """the way to start a published .NET app: the program itself, or its .dll with the dotnet that is installed"""
    exe = os.path.join(app, name)
    if os.path.isfile(exe) and os.access(exe, os.X_OK): return [exe]
    if os.path.isfile(exe + ".dll"): return ["dotnet", exe + ".dll"]
    raise SystemExit(f"No {name} in {app}")
def stop(p, hard=False):
    """hard: as when the power goes"""
    if p.poll() is not None: return
    try: os.killpg(p.pid, signal.SIGKILL if hard else signal.SIGTERM); p.wait(20)
    except ProcessLookupError: pass
    except subprocess.TimeoutExpired: os.killpg(p.pid, signal.SIGKILL); p.wait(5)
def wait(url, p, seconds=90, what="DETEL"):
    for _ in range(seconds * 4):
        try:
            with urllib.request.urlopen(url, timeout=2) as r: return r.status
        except OSError:
            if p.poll() is not None: raise RuntimeError(f"{what} stopped while it was starting; see its log")
            time.sleep(.25)
    raise RuntimeError(f"{what} did not answer in {seconds} s")

class Server:
    def __init__(s, app, port, db, data, log): s.app, s.port, s.db, s.data, s.log, s.p = app, port, db, data, log, None; s.url = f"http://127.0.0.1:{port}"
    def start(s):
        env = {k: v for k, v in os.environ.items() if not k.startswith(("DETEL", "Detel"))}
        s.p = subprocess.Popen(program(s.app, "Detel.Api"), cwd=s.app, stdout=open(s.log, "a"), stderr=subprocess.STDOUT, start_new_session=True, env={**env, "ConnectionStrings__Detel": s.db, "Urls": s.url, "Detel__DataDir": s.data, "Detel__DrawingReader": os.path.join(ROOT, "risbe", "risba.py"), "Detel__Python": os.environ.get("DETEL_PYTHON") or sys.executable})
        wait(s.url + "/api/health", s.p); return s
    def stop(s, hard=False):
        if s.p: stop(s.p, hard)
    def json(s): return json.dumps({k: getattr(s, k) for k in ("app", "port", "db", "data", "log")})
    @staticmethod
    def of(): return Server(**json.loads(os.environ["DETEL_START"]))
