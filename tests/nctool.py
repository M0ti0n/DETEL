"""Laser and plasma programs, made and read independently of DETEL: what DETEL shows and turns is compared with what comes out here.
Written from the description of the format, not from DETEL's code: when the two disagree, one of them is wrong, and it can be this one."""
import cmath, math, random, re
F = lambda v: f"{round(v, 3) + 0:g}" if abs(v) < 1e5 else f"{v:.3f}"

# ---- shapes: (outline, [holes], [marks]); a path is a start and steps ("l", x, y) or ("a", x, y, cx, cy, ccw) ----
def ring(x, y, r, ccw=False): return ((x + r, y), [("a", x + r, y, x, y, ccw)])
def poly(p): return (p[0], [("l", *q) for q in [*p[1:], p[0]]])
def slot(x, y, w, d): r = d / 2; return ((x + r, y), [("l", x + w - r, y), ("a", x + w - r, y + d, x + w - r, y + r, True), ("l", x + r, y + d), ("a", x + r, y, x + r, y + r, True)])
def shape(r):
    """a part a shop would cut: its width, its height, how it looks"""
    w, h, k = r.randint(12, 60) * 10, r.randint(8, 40) * 10, r.random()
    if k < .35: out = poly([(0, 0), (w, 0), (w, h), (0, h)])
    elif k < .55: a, b = w * r.uniform(.65, .8), h * r.uniform(.65, .8); out = poly([(0, 0), (w, 0), (w, b), (a, b), (a, h), (0, h)])
    elif k < .7: h = w; out = ring(w / 2, w / 2, w / 2, True)
    elif k < .85: c = min(w, h) * .2; out = ((c, 0), [("l", w - c, 0), ("a", w, c, w - c, c, True), ("l", w, h - c), ("a", w - c, h, w - c, h - c, True), ("l", c, h), ("a", 0, h - c, c, h - c, True), ("l", 0, c), ("a", c, 0, c, c, True)])
    else: out = poly([(0, 0), (w, h * .2), (w, h), (w * .15, h * .9)])
    holes = []
    for _ in range(r.choice([0, 0, 1, 2, 4])):
        d = r.choice([9, 14, 18, 22, 30]); x, y = w * r.uniform(.35, .5), h * r.uniform(.32, .45)   # inside in every shape above
        if all(math.hypot(x - a, y - b) > d + e + 3 for a, b, e, _ in holes) and min(w, h) > 90: holes.append((x, y, d, r.random() < .25 and d < 20))
    return w, h, out, [slot(x - d, y - d / 2, d * 2, d) if s else ring(x, y, d / 2) for x, y, d, s in holes], [((w * .2, h * .12), [("l", w * .2 + 12, h * .12)])] if r.random() < .2 else []

def write(path, how, n, r):
    """one cut of a subprogram: a fast move to where the beam goes on, a lead-in, the contour"""
    (sx, sy), steps = path; lead = (sx - 4, sy) if how == "hole" else (sx, sy) if how == "mark" else (sx + 3, sy - 4); o = [f"N{n} G0 G40 X{F(lead[0])} Y{F(lead[1])}", "M98P8033" if how == "mark" else "M98P8036"]
    if lead != (sx, sy): o.append(f"G1 X{F(sx)} Y{F(sy)} E00{2 if how == 'hole' else 1}")
    x, y = sx, sy
    for i, s in enumerate(steps):
        num = f"N{n + 1 + i} " if i < 8 and r.random() < .3 else ""
        if s[0] == "l": o.append(f"{num}G1 X{F(s[1])} Y{F(s[2])}")
        else:
            _, a, b, cx, cy, ccw = s; full = abs(a - x) + abs(b - y) < 1e-9; rad = math.hypot(x - cx, y - cy)
            half = abs((math.atan2(b - cy, a - cx) - math.atan2(y - cy, x - cx)) * (1 if ccw else -1) % (2 * math.pi)) < math.pi - .01
            o.append(f"{num}G{3 if ccw else 2} X{F(a)} Y{F(b)} " + (f"R{F(rad)}" if not full and half and r.random() < .4 else f"I{F(cx - x)} J{F(cy - y)}"))
        x, y = s[1], s[2]
    return o + [f"N{n + 9} G65P8041H#513"]
def turned(w, h, a): c = [cmath.rect(1, math.radians(a)) * complex(*p) for p in ((0, 0), (w, 0), (w, h), (0, h))]; return min(z.real for z in c), min(z.imag for z in c), max(z.real for z in c), max(z.imag for z in c)
def laser(name, r, W=3000, H=1500, most=8, angles=(0, 0, 90, 180, 270), rest=None, t=5, mat="S235", eol="\r\n", margin=10, fill=1.0):
    """a random nest: (text, the parts placed). Rows of parts that do not touch, each turned as it likes"""
    kinds = [(f"17{r.randint(10, 99)}-{r.randint(1, 9)}0-0{i + 1}_P{r.randint(1, 5)}_{r.randint(1, 9)}kos", shape(r)) for i in range(r.randint(1, 4))]; placed, x, y, row = [], margin, margin, 0
    for _ in range(most):
        i = r.randrange(len(kinds)); w, h = kinds[i][1][:2]; a = r.choice(angles); b = turned(w, h, a); bw, bh = b[2] - b[0], b[3] - b[1]
        if x + bw + 10 > W * fill: x, y, row = margin, y + row + 15, 0
        if x + bw + 10 > W * fill or y + bh + 10 > H * fill: continue
        placed.append((i, x - b[0] + .5 * r.randint(0, 3), y - b[1], a)); x += bw + 15; row = max(row, bh + 2)
    o = ["%", f":0100({name})", "G0 G40", "M98P8080", f"(MAT = {mat} * {t} MM)", f"#708={W}(X)", f"#709={H}(Y)", f"#710={t}(THICKNESS)", "M98P8010"]; n = 101
    for i, px, py, a in placed: o.append(f"N{n} G980 S{101 + i} X{F(px)} Y{F(py)} R{a} T1 D2"); n += 1
    if rest: o.append(f"N{n} G980 S199 X0 Y0 R0 T1 D2")
    o += ["N9100 M98P8047", "M30"]
    for i, (pn, (w, h, out, holes, marks)) in enumerate(kinds):
        o += [f":{101 + i:04}({pn})", "#513=30", "G65P8060", "GOTO[#529*10]"]; k = 0
        for how, paths in (("mark", marks), ("hole", holes), ("out", [out])):
            for p in paths: k += 10; o += write(p, how, k, r)
        o += ["M98P8045", "N9999 M99"]
    if rest: o += [":0199(REMNANT)", f"N10 G0 G40 X{F(rest)} Y{F(H)}", "M98P8036", f"G1 X{F(rest)} Y0 E001", "N19 G65P8041H#513", "N9999 M99"]
    return eol.join([*o, "%"]) + eol, [(*kinds[i], x, y, a) for i, x, y, a in placed]

# ---- reading ----------------------------------------------------------------------------------------------------------
class Cut:
    """pts: complex numbers, Y up, from the corner of the sheet; place: which G980 it belongs to, counted from 1; line: where the beam goes on; block: the N of its fast move"""
    def __init__(s, kind, place, name, line, block): s.kind, s.place, s.name, s.line, s.block, s.pts = kind, place, name, line, block, []
    @property
    def length(s): return sum(abs(b - a) for a, b in zip(s.pts, s.pts[1:]))
WORD = re.compile(r"([A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))")
def arc(a, b, w, ccw):
    """points on the way from a to b"""
    if "I" in w or "J" in w: c = a + complex(w.get("I", 0), w.get("J", 0))
    else:
        R, d = w["R"], b - a; h = math.sqrt(max(0, R * R - abs(d) ** 2 / 4)); side = 1 if (R > 0) == ccw else -1; c = a + d / 2 + side * 1j * d / abs(d) * h
    t = cmath.phase((b - c) / (a - c)) if abs(a - c) > 1e-9 else 0
    if ccw and t <= 1e-9: t += 2 * math.pi
    if not ccw and t >= -1e-9: t -= 2 * math.pi
    n = max(2, math.ceil(abs(t) / math.radians(2))); return [c + (a - c) * cmath.exp(1j * t * i / n) for i in range(1, n)] + [b]
def read(text):
    """(width, height, cuts) of a program"""
    L = text.replace("\r\n", "\n").replace("\r", "\n").split("\n"); heads = [(i, int(m[1]), (m[2] or "").strip()) for i, l in enumerate(L) if (m := re.match(r"\s*(?::|O(?=\d))(\d+)[^(]*(?:\(([^)]*)\))?", l, re.I))]
    prog = {no: (i + 1, (heads[k + 1][0] if k + 1 < len(heads) else len(L)), name) for k, (i, no, name) in enumerate(heads)}; val = lambda k: next((float(m[1]) for l in L if (m := re.search(re.escape(k) + r"\s*([\d.]+)", l))), 0.0); cuts, places = [], [0]
    def words(l): l = re.sub(r"\([^)]*\)?|\"[^\"]*\"?|;.*", " ", l).upper(); return None if "=" in l or "GOTO" in l or re.search(r"\bIF\b|WHILE", l) else WORD.findall(l)
    def run(a, b, shift, rot, place, name):
        at, g, inc, on, c, kind, block, was0, beam = 0j, 0, False, False, None, "cut", None, False, 0
        for i in range(a, b):
            l = words(L[i])
            if not l: continue
            w = {k: float(v) for k, v in l if k not in "GM"}; G = [float(v) for k, v in l if k == "G"]; M = [float(v) for k, v in l if k == "M"]; P = int(w.get("P", -1))
            if 980 in G and "S" in w:
                places[0] += 1; p = prog.get(int(w["S"]))
                if p: run(p[0], p[1], complex(w.get("X", 0), w.get("Y", 0)), cmath.exp(1j * math.radians(w.get("R", 0))), places[0], p[2])
                continue
            if 98 in M and 8030 <= P <= 8039: on, kind, c, beam = True, "mark" if P == 8033 else "cut", None, i; continue
            if 65 in G and P == 8041: on, c = False, None; continue
            if 98 in M or 65 in G: continue
            if 90 in G: inc = False
            if 91 in G: inc = True
            for v in G:
                if v in (0, 1, 2, 3): g = int(v)
            if 7 in M or 3 in M: on, kind, c, beam = True, "cut", None, i
            if "X" in w or "Y" in w:
                to = at + complex(w.get("X", 0), w.get("Y", 0)) if inc else complex(w.get("X", at.real), w.get("Y", at.imag))
                if g == 0:
                    if not was0: block = int(w["N"]) if "N" in w else None
                    c = None
                elif on:
                    if c is None: c = Cut("rest" if re.search("REMNANT|OSTANEK", name) else kind, place, name, beam, block); c.pts = [at * rot + shift]; cuts.append(c)
                    c.pts += [z * rot + shift for z in ([to] if g == 1 else arc(at, to, w, g == 3))]
                at, was0 = to, g == 0
            if 9 in M or 5 in M: on, c = False, None
    first = heads[0] if heads else None; run(first[0] + 1 if first else 0, heads[1][0] if len(heads) > 1 else len(L), 0j, 1, 0, "")
    return val("#708="), val("#709="), cuts
def box(cuts): p = [z for c in cuts for z in c.pts]; return min(z.real for z in p), min(z.imag for z in p), max(z.real for z in p), max(z.imag for z in p)

# ---- where a placed part lies ----------------------------------------------------------------------------------------
def points(path):
    """the points of a shape's path"""
    at, l = complex(*path[0]), [complex(*path[0])]
    for s in path[1]:
        to = complex(s[1], s[2]); l += [to] if s[0] == "l" else arc(at, to, {"I": s[3] - at.real, "J": s[4] - at.imag}, s[5]); at = to
    return l
def area(shape): return abs(_area(points(shape[2]))) - sum(abs(_area(points(h))) for h in shape[3])
def _area(p): return sum((a.conjugate() * b).imag for a, b in zip(p, p[1:] + p[:1])) / 2
def _on(z, placed): return z * cmath.exp(1j * math.radians(placed[4])) + complex(placed[2], placed[3])
def lies(placed):
    """its box on the sheet"""
    p = [_on(z, placed) for z in points(placed[1][2])]; return min(z.real for z in p), min(z.imag for z in p), max(z.real for z in p), max(z.imag for z in p)
def within(z, p):
    odd = False
    for a, b in zip(p, p[1:] + p[:1]):
        if (a.imag > z.imag) != (b.imag > z.imag) and z.real < (b.real - a.real) * (z.imag - a.imag) / (b.imag - a.imag) + a.real: odd = not odd
    return odd
def material(placed, n=5):
    """places on the sheet that are surely inside the part: far from its edges and holes, not under its name and number"""
    w, h, out, holes, marks = placed[1]; O = points(out); H = [points(x) for x in holes]; edge = O + [z for x in H for z in x] + [z for m in marks for z in points(m)]; b = lies(placed); c = complex((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); W, V = b[2] - b[0], b[3] - b[1]; good = []
    dense = [a + (b_ - a) * k / 6 for l in (O, *H) for a, b_ in zip(l, l[1:]) for k in range(6)] + edge
    for i in range(1, 30):
        for j in range(1, 30):
            z = complex(w * i / 30, h * j / 30)
            if not within(z, O) or any(within(z, x) for x in H): continue
            s = _on(z, placed); dx, dy = abs(s.real - c.real), abs(s.imag - c.imag)
            if (V > W * 1.6 and dx < W * .2) or (V <= W * 1.6 and dy < V * .2) or (s.real - b[0] < W * .3 and b[3] - s.imag < V * .3): continue
            good.append((min(abs(z - e) for e in dense), s))
    good.sort(key=lambda x: -x[0]); r = []
    for _, s in good:
        if all(abs(s - q) > min(W, V) * .12 for q in r): r.append(s)
        if len(r) == n: break
    return r
