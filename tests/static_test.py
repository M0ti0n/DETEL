"""Reads the source: texts, icons, error codes, and what must not be in a public repository. Nothing is started."""
import glob, os, re, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); bad = 0
def same(what, got, want):
    global bad
    if got == want: print("ok ", what)
    else: bad += 1; print("BAD", what, "\n    ", got)
def read(p): return "\n".join(open(f, encoding="utf-8").read() for f in sorted(glob.glob(os.path.join(ROOT, p), recursive=True)))
cs, i18n, css, icons = read("backend/src/Detel.Api/*.cs"), read("frontend/src/i18n.ts"), read("frontend/src/styles.css"), read("frontend/src/icons.tsx")
ts = "\n".join(open(f, encoding="utf-8").read() for f in glob.glob(os.path.join(ROOT, "frontend/src/**/*.ts*"), recursive=True) if not f.endswith("i18n.ts"))

pairs = re.findall(r'^  (?:"([\w.]+)"|(\w+)): "((?:[^"\\]|\\.)*)",$', i18n, re.M); T = {a or b: v for a, b, v in pairs}; same("the texts are read", len(T) > 400, True); same("no text is there twice", len(pairs), len(T))
used = set(re.findall(r'\bt\(\s*"([\w.]+)"', ts)); same("every text the pages ask for exists", sorted(k for k in used if k not in T), [])
dyn = tuple(set(re.findall(r'`([\w.]+\.)\$\{', ts))); same("no text is left over", sorted(k for k in T if k not in used and not k.startswith(dyn) and not re.search(rf'["`]{re.escape(k)}["`]', ts)), [])
same("no text is empty or has spaces around it", [k for k, v in T.items() if not v.strip() or v != v.strip()], [])
params = {k: set(re.findall(r"\{(\w+)\}", v)) for k, v in T.items()}; miss = []
for k, a in re.findall(r'\bt\("([\w.]+)",\s*\{([^{}]*)\}\)', ts):
    if params.get(k) and not params[k] <= set(re.findall(r'(?:^|,)\s*(\w+)\s*(?=[:,]|$)', a)): miss.append(k)
same("every text gets the values it has places for", miss, [])
same("no English is left on the screen", [k for k, v in T.items() if re.search(r"\b(the|and|with|drawing|order|sheet|error|please|cannot|save|delete|loading)\b", re.sub(r"\{\w+\}|Delete", "", v), re.I)], [])
same("DETEL is declined, and no other app's name was left behind", [k for k, v in T.items() if re.search(r"DETELA|DETELU" + ("" if k.startswith("key") else r"|SOV[AEIO]\b"), v)], [])
codes = set(re.findall(r'new Refused\(\s*"(\w+)"', cs)); same("every error of the server has a text", sorted(c for c in codes if f"e.{c}" not in T), [])
acts = set(re.findall(r'case "([a-z]+\.[a-z]+)":', cs)) | {"scrap.close", "scrap.delete", "job.order", "bend.set", "bend.flat"}; same("every action has a text for the history", sorted(a for a in {*acts, "undo"} if f"ev.{a}" not in T), []); sent = set(re.findall(r'act\("([a-z.]+)"', ts)); same("the pages and the server know the same actions", (sorted(sent - acts), sorted(acts - sent)), ([], []))
same("every icon exists", sorted(set(re.findall(r'<Icon n="(\w+)"|icon: "(\w+)"', ts)) and {a or b for a, b in re.findall(r'<Icon n="(\w+)"|icon: "(\w+)"', ts)} - set(re.findall(r'^  (\w+): "[Mm]', icons, re.M))), [])
same("every color and size used is set", sorted(set(re.findall(r"var\((--[\w-]+)", css + ts)) - set(re.findall(r"(--[\w-]+)\"?\s*:", css + ts))), [])

files = [f for f in subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True).stdout.split("\n") if f and os.path.isfile(os.path.join(ROOT, f))]; txt = {f: open(os.path.join(ROOT, f), encoding="utf-8", errors="replace").read() for f in files}; txt.pop("tests/static_test.py", None)
same("no address of a real server", [f for f, t in txt.items() if any(x not in ("192.168.1.10", "192.168.1.11", "192.168.1.20") for x in re.findall(r"\b192\.168\.\d+\.\d+\b|\b10\.\d+\.\d+\.\d+\b", t)) and not f.endswith(("lock.json", ".woff2"))], [])
same("no key in it", [f for f, t in txt.items() if re.search(r"\b(?:kos|gz|gzcut|detel|sova)_[A-Za-z0-9_-]{30,}|\bgh[pous]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9]{30,}", t)], [])
v = {re.search(p, txt[f]).group(1) for f, p in (("backend/src/Detel.Api/Detel.Api.csproj", r"<Version>(.*?)<"), ("frontend/package.json", r'"version": "(.*?)"'), ("README.md", r"Newest build: (\d+\.\d+\.\d+)"))}; same("one version number everywhere", len(v), 1)
print("\nall in order" if not bad else f"\n{bad} to fix"); sys.exit(bool(bad))
