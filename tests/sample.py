"""Neutral sample data for the tests and for trying DETEL out:  python3 sample.py <folder>
  <folder>/narocila   the orders with their drawings and STEP models
  <folder>/laser      programs of a laser (parts as subprograms with names) and GNEZDO's job file of one job
  <folder>/plazma     programs of a plasma (one path, no names) with a job file
Sizes and names are made up; they fit the orders of fake_kos.py."""
import json, math, sys
from pathlib import Path
import sample_drawings

# ---- parts: name -> (width, height, holes (x, y, diameter)); corner at 0,0, Y up
PARTS = {
    "1606-10-01_P1_2kos": (850, 400, [(60, 60, 22), (790, 60, 22), (790, 340, 22), (60, 340, 22)]),
    "1606-10-01_P2_4kos": (120, 120, [(60, 60, 18)]),
    "1606-10-02_P1_2kos": (900, 420, [(100, 100, 30)]),
    "1605-10-01_P1_12kos": (445, 445, [(222.5, 222.5, 300), (222.5, 30, 22), (222.5, 415, 22)]),
    "1606-20-01_P1_1kos": (500, 300, [(50, 50, 14), (450, 250, 14)]),
}
F = lambda v: f"{round(v, 3) + 0:g}"

def laser(name, mat, t, w, h, placed, rest=None):
    """placed: (part, x, y, turned by 90)"""
    subs, out = {}, []
    for p, *_ in placed: subs.setdefault(p, 101 + len(subs))
    o = ["%", f":0100({name})", "G0 G40", "M98P8080", f"(MAT = {mat} * {t} MM)", f"#708={w}(X)", f"#709={h}(Y)", f"#710={t}(THICKNESS)", "M98P8010"]
    for i, (p, x, y, r) in enumerate(placed): o.append(f"N{101 + i} G980 S{subs[p]} X{F(x + (PARTS[p][1] if r else 0))} Y{F(y)} R{90 if r else 0} T1 D2")
    if rest: o.append(f"N{101 + len(placed)} G980 S199 X0 Y0 R0 T1 D2")
    o += ["N9100 M98P8047", "M30"]
    for p, n in subs.items():
        pw, ph, holes = PARTS[p]; k = 0
        o += [f":{n:04}({p})", "#513=30", "G65P8060", "GOTO[#529*10]"]
        for x, y, d in holes:
            k += 10; r = d / 2; a = (x + r, y); s = (x + r - min(5, r), y)
            o += [f"N{k} G0 G40 X{F(s[0])} Y{F(s[1])}", "M98P8036", f"G1 X{F(a[0])} Y{F(a[1])} E002", f"N{k + 5} G3 X{F(a[0])} Y{F(a[1])} I{F(-r)} J0", f"N{k + 9} G65P8041H#513"]
        k += 10
        o += [f"N{k} G0 G40 X{F(pw + 4)} Y-4", "M98P8036", f"G1 X{F(pw)} Y0 E001", f"N{k + 5} G1 X{F(pw)} Y{F(ph)}", f"G1 X0 Y{F(ph)}", "G1 X0 Y0", f"G1 X{F(pw)} Y0", f"G1 X{F(pw + 3)} Y-3", f"N{k + 9} G65P8041H#513", "M98P8045", "N9999 M99"]
    if rest: o += [":0199(REMNANT)", "N10 G0 G40 X%s Y%s" % (F(rest), F(h)), "M98P8036", f"G1 X{F(rest)} Y0 E001", "N19 G65P8041H#513", "N9999 M99"]
    return "\r\n".join(o + ["%"]) + "\r\n"

def plasma(name, placed):
    o, x, y, n = [f'%1 "{name}"'], 0.0, 0.0, 0; first = True
    def N(t):
        nonlocal n; n += 2; o.append(f"N{n} {t}")
    for p, px, py, _ in placed:
        pw, ph, holes = PARTS[p]
        rings = [((px + a + d / 2 - 6, py + b), [(px + a + d / 2, py + b), (px + a + d / 2, py + b, -d / 2, 0)]) for a, b, d in holes]
        rings.append(((px + pw + 8, py - 8), [(px + pw, py), (px + pw, py + ph), (px, py + ph), (px, py), (px + pw, py), (px + pw + 6, py - 6)]))
        for s, path in rings:
            N(f"G00 G40 G90 X{s[0]:.3f} Y{s[1]:.3f}" if first else f"G00 G40 X{s[0] - x:.3f} Y{s[1] - y:.3f}"); x, y = s
            for i, q in enumerate(path):
                g = f"G03 X{q[0] - x:.3f} Y{q[1] - y:.3f} I{q[2]:.3f} J{q[3]:.3f}" if len(q) > 2 else f"G01 X{q[0] - x:.3f} Y{q[1] - y:.3f}"
                N(("G91 " if first else "") + ("G41 D01 " + g + " M07" if i == 0 else g)); first = False; x, y = q[0], q[1]
            N("M09")
    N(f"G00 G40 X{-x:.3f} Y{-y:.3f}"); N("M30")
    return "\r\n".join(o + ["*"]) + "\r\n"

def path(p):
    """the outline as GNEZDO keeps it: Y down, the top left corner at 0,0"""
    w, h, holes = PARTS[p]
    return f"M0 0 L{w} 0 L{w} {h} L0 {h} Z" + "".join(f" M{x - d / 2} {h - y} A{d / 2} {d / 2} 0 1 0 {x + d / 2} {h - y} A{d / 2} {d / 2} 0 1 0 {x - d / 2} {h - y} Z" for x, y, d in holes)
ORDER = {"1605": "N26-0661"}
def job(name, sheets, folder):
    """sheets: (material, thickness, width, height, times, placed)"""
    ids = {p: str(700 + i) for i, p in enumerate(dict.fromkeys(q[0] for s in sheets for q in s[5]))}
    def at(p, x, y, r, H):   # from the lower left corner, Y up, to GNEZDO's: Y down, the part's top left corner, turned around it
        w, h, _ = PARTS[p]
        return {"partId": ids[p], "x": x + h if r else x, "y": H - y - w if r else H - y - h, "angle": 90 if r else 0, "mirror": False}
    doc = {"format": "gnezdo-job", "version": 1, "id": "5", "name": name, "machine": "m", "status": "nested",
           "parts": [{"no": i + 1, "qty": 1, "part": {"id": k, "name": p, "project": ORDER.get(p[:4], "N26-0668"), "widthMm": PARTS[p][0], "heightMm": PARTS[p][1], "areaMm2": PARTS[p][0] * PARTS[p][1] - sum(math.pi * d * d / 4 for *_, d in PARTS[p][2]), "outlinePath": path(p)}} for i, (p, k) in enumerate(ids.items())],
           "nest": {"solutions": [{"id": "a", "result": {"sheets": []}}, {"id": "b", "result": {"sheets": [
               {"sheetId": f"s{i}", "lengthMm": w, "widthMm": h, "material": m, "thicknessMm": t, "cutNumber": n, "parts": [at(*q, h) for q in placed]} for i, (m, t, w, h, n, placed) in enumerate(sheets)]}}], "selected": "b"}}
    Path(folder, f"{name} (5).gnezdo-job.json").write_text(json.dumps(doc), encoding="utf-8")

# ---- STEP: plain blocks -------------------------------------------------------------------------------------------
def step(file, blocks):
    """blocks: (name, x, y, z, dx, dy, dz)"""
    L = []
    def E(t): L.append(t); return f"#{len(L)}"
    ctx = E("(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNIT_ASSIGNED_CONTEXT((#2,#3,#4))REPRESENTATION_CONTEXT('',''))")
    E("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))"); E("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))"); E("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())")
    ac = E("APPLICATION_CONTEXT('automotive design')"); pc = E(f"PRODUCT_CONTEXT('',{ac},'mechanical')"); dc = E(f"PRODUCT_DEFINITION_CONTEXT('part definition',{ac},'design')")
    for name, x, y, z, dx, dy, dz in blocks:
        P = [(x + a * dx, y + b * dy, z + c * dz) for c in (0, 1) for b in (0, 1) for a in (0, 1)]
        pt = lambda v: E(f"CARTESIAN_POINT('',({','.join(f'{float(q)!r}' for q in v)}))"); di = lambda v: E(f"DIRECTION('',({','.join(f'{float(q)!r}' for q in v)}))")
        V = [E(f"VERTEX_POINT('',{pt(p)})") for p in P]; ed = {}
        def edge(a, b):
            if (b, a) in ed: return ed[(b, a)], ".F."
            if (a, b) not in ed:
                d = [q - p for p, q in zip(P[a], P[b])]; n = math.hypot(*d)
                ed[(a, b)] = E(f"EDGE_CURVE('',{V[a]},{V[b]},{E(f"LINE('',{pt(P[a])},{E(f"VECTOR('',{di([q / n for q in d])},1.0)")})")},.T.)")
            return ed[(a, b)], ".T."
        fs = []
        for loop, n, r in (((0, 2, 3, 1), (0, 0, -1), (1, 0, 0)), ((4, 5, 7, 6), (0, 0, 1), (1, 0, 0)), ((0, 1, 5, 4), (0, -1, 0), (1, 0, 0)), ((2, 6, 7, 3), (0, 1, 0), (1, 0, 0)), ((0, 4, 6, 2), (-1, 0, 0), (0, 1, 0)), ((1, 3, 7, 5), (1, 0, 0), (0, 1, 0))):
            o = [E("ORIENTED_EDGE('',*,*,%s,%s)" % edge(a, b)) for a, b in zip(loop, loop[1:] + loop[:1])]
            fs.append(E(f"ADVANCED_FACE('',({E(f"FACE_OUTER_BOUND('',{E(f"EDGE_LOOP('',({','.join(o)}))")},.T.)")}),{E(f"PLANE('',{E(f"AXIS2_PLACEMENT_3D('',{pt(P[loop[0]])},{di(n)},{di(r)})")})")},.T.)"))
        body = E(f"MANIFOLD_SOLID_BREP('{name}',{E(f"CLOSED_SHELL('',({','.join(fs)}))")})")
        rep = E(f"ADVANCED_BREP_SHAPE_REPRESENTATION('{name}',({body}),{ctx})")
        pd = E(f"PRODUCT_DEFINITION('design','',{E(f"PRODUCT_DEFINITION_FORMATION('','',{E(f"PRODUCT('{name}','{name}','',({pc}))")})")},{dc})")
        E(f"SHAPE_DEFINITION_REPRESENTATION({E(f"PRODUCT_DEFINITION_SHAPE('','',{pd})")},{rep})")
    Path(file).write_text("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('','',(''),(''),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\n" + "".join(f"#{i + 1}={t};\n" for i, t in enumerate(L)) + "ENDSEC;\nEND-ISO-10303-21;\n", encoding="utf-8")

A, B, C2, D, E_ = PARTS
S21 = [("S235", 5, 3000, 1500, 1, [(A, 10, 1090, 0), (A, 10, 680, 0), (B, 870, 1370, 0), (B, 1000, 1370, 0), (C2, 1200, 100, 0)]), ("S235", 5, 3000, 1500, 3, [(C2, 10, 1070, 0), (C2, 940, 560, 1), (B, 10, 900, 0)])]
def programs(root):
    l, p = Path(root, "laser"), Path(root, "plazma"); l.mkdir(parents=True, exist_ok=True); p.mkdir(parents=True, exist_ok=True)
    for i, (m, t, w, h, _, placed) in enumerate(S21): (l / f"21_{i + 1}.CNC").write_bytes(laser(f"21_{i + 1}", m, t, w, h, placed, 2200 if i == 0 else None).encode())
    job("21", S21, l)
    (l / "22_1.CNC").write_bytes(laser("22_1", "S235", 10, 2000, 1000, [(D, 10, 540, 0), (D, 470, 540, 0), (E_, 10, 200, 0)]).encode())   # no job file: only what the program says
    (l / "navodila.txt").write_text("not a program")
    s = [("S355", 12, 3000, 1500, 1, [(D, 10, 1000, 0), (D, 480, 1000, 0), (E_, 950, 1100, 0)])]
    (p / "0148P1.NCP").write_bytes(plasma("0148P1", s[0][5]).encode()); job("0148", s, p)
    (p / "0149P1.NCP").write_bytes(plasma("0149P1", [(E_, 10, 1100, 0)]).encode())
def main(root):
    n = Path(root, "narocila"); n.mkdir(parents=True, exist_ok=True); sample_drawings.main(str(n)); programs(root)
    d = n / "N26-0668 HOPPER" / "RISBE"
    step(d / "1606-10-01.stp", [("1606-10-01", 0, 0, 0, 850, 5, 400)])
    step(d / "Sestav zalogovnika.step", [("1606-10-01", 0, 0, 0, 850, 5, 400), ("1606-10-01", 0, 600, 0, 850, 5, 400), ("1606-10-02", 0, 5, 0, 5, 595, 400)])
if __name__ == "__main__": main(sys.argv[1])
