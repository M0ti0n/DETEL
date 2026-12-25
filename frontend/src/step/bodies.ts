// The STEP reader of GNEZDO's 3D Extractor (frontend/src/import/step), for DETEL's 3D view, plus where the parts
// of an assembly stand: the Extractor lists the parts of an assembly one by one and does not need that.
import { add3, cross3, dot3, mul3, normalAt, parseStep, readStep, sub3, unit3, type Face, type V3 } from "./step";
import { cylStrips } from "./cylStrips";
import { fillPiece, newZView, traceSeen } from "./zbuf";
import { unfold } from "./unfold";

export { fillPiece, newZView, traceSeen };
/** a place: three axes (columns) and an origin */
export interface Mat { x: V3; y: V3; z: V3; o: V3 }
export const ID: Mat = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], o: [0, 0, 0] };
export const dirOf = (m: Mat, v: V3): V3 => add3(add3(mul3(m.x, v[0]), mul3(m.y, v[1])), mul3(m.z, v[2]));
export const at = (m: Mat, p: V3): V3 => add3(dirOf(m, p), m.o);
export const mul = (a: Mat, b: Mat): Mat => ({ x: dirOf(a, b.x), y: dirOf(a, b.y), z: dirOf(a, b.z), o: at(a, b.o) });
const inv = (m: Mat): Mat => {
  const r = { x: [m.x[0], m.y[0], m.z[0]], y: [m.x[1], m.y[1], m.z[1]], z: [m.x[2], m.y[2], m.z[2]], o: [0, 0, 0] } as Mat;
  return { ...r, o: mul3(dirOf(r, m.o), -1) };
};

/** Where every body of the file stands: body id -> its places (a part used four times has four). */
function placesOf(text: string): Map<number, Mat[]> {
  const E = parseStep(text) as Map<number, any>;
  const ref = (v: any) => (v && typeof v === "object" && "ref" in v ? (v.ref as number) : null);
  const ent = (v: any) => E.get(ref(v) ?? -1);
  const part = (e: any, t: string) => (e?.type === t ? e : e?.parts?.find((p: any) => p.type === t));
  let unit = 1;
  for (const e of E.values()) {
    if (!part(e, "LENGTH_UNIT")) continue;
    const si = part(e, "SI_UNIT"), conv = part(e, "CONVERSION_BASED_UNIT");
    if (si) { const p = si.args[0]?.enum; unit = p === "MILLI" ? 1 : p === "CENTI" ? 10 : !si.args[0] ? 1000 : 1; } else if (conv && /INCH/i.test(String(conv.args[0]))) unit = 25.4;
    break;
  }
  const xyz = (v: any): V3 => { const c = ent(v).args[1]; return [c[0], c[1], c[2] ?? 0]; };
  const frame = (v: any): Mat => {
    const e = ent(v), z = ref(e.args[2]) ? unit3(xyz(e.args[2])) : ([0, 0, 1] as V3);
    let x = ref(e.args[3]) ? xyz(e.args[3]) : Math.abs(z[0]) < 0.9 ? ([1, 0, 0] as V3) : ([0, 1, 0] as V3);
    x = unit3(sub3(x, mul3(z, dot3(x, z))));
    return { x, y: cross3(z, x), z, o: mul3(xyz(e.args[1]), unit) };
  };
  // a part's definition <-> its shape
  const pdRep = new Map<number, Set<number>>(), repPD = new Map<number, number>(), links = new Map<number, number[]>(), itemRep = new Map<number, number>();
  for (const e of E.values()) if (e.type === "SHAPE_DEFINITION_REPRESENTATION") {
    const pd = ref(ent(e.args[0])?.args[2]), r = ref(e.args[1]);
    if (pd !== null && r !== null && /^PRODUCT_DEFINITION/.test(E.get(pd)?.type ?? "") && E.get(pd)!.type !== "PRODUCT_DEFINITION_SHAPE") { repPD.set(r, pd); pdRep.set(pd, (pdRep.get(pd) ?? new Set()).add(r)); }
  }
  const link = (a: number, b: number) => { links.set(a, [...(links.get(a) ?? []), b]); links.set(b, [...(links.get(b) ?? []), a]); };
  for (const [id, e] of E) {
    if (e.type === "SHAPE_REPRESENTATION_RELATIONSHIP") { const a = ref(e.args[2]), b = ref(e.args[3]); if (a !== null && b !== null) link(a, b); }
    if (String(e.type).endsWith("REPRESENTATION") && Array.isArray(e.args[1])) for (const v of e.args[1]) { const r = ref(v); if (r !== null) itemRep.set(r, id); }
  }
  const pdOfRep = (r0: number) => { const seen = new Set([r0]), q = [r0]; while (q.length) { const r = q.shift()!; if (repPD.has(r)) return repPD.get(r)!; for (const n of links.get(r) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); } } return null; };
  // each use of a part in an assembly, with its placement
  const move = new Map<number, Mat>();
  for (const e of E.values()) if (e.type === "CONTEXT_DEPENDENT_SHAPE_REPRESENTATION") {
    try {
      const rel = ent(e.args[0]), nauo = ref(ent(e.args[1]).args[2]);
      const rr = part(rel, "REPRESENTATION_RELATIONSHIP"), tr = part(rel, "REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION");
      const t = ent(tr.args[tr.args.length - 1]), child = ref(E.get(nauo!)!.args[4])!;
      let [a, b] = [frame(t.args[2]), frame(t.args[3])];
      const r1 = rr && ref(rr.args[2]);
      if (r1 !== null && r1 !== undefined && pdOfRep(r1) !== child) [a, b] = [b, a];
      move.set(nauo!, mul(b, inv(a)));
    } catch { /* this use stays where it is */ }
  }
  const uses = new Map<number, { parent: number; id: number }[]>();
  for (const [id, e] of E) if (e.type === "NEXT_ASSEMBLY_USAGE_OCCURRENCE") { const p = ref(e.args[3]), c = ref(e.args[4]); if (p !== null && c !== null) uses.set(c, [...(uses.get(c) ?? []), { parent: p, id }]); }
  const memo = new Map<number, Mat[]>();
  const all = (pd: number, depth = 0): Mat[] => {
    if (memo.has(pd)) return memo.get(pd)!;
    const u = uses.get(pd), r = !u || depth > 50 ? [ID] : u.flatMap((x) => all(x.parent, depth + 1).map((m) => mul(m, move.get(x.id) ?? ID)));
    memo.set(pd, r); return r;
  };
  const out = new Map<number, Mat[]>();
  for (const [b, r] of itemRep) { const pd = pdOfRep(r); if (pd !== null) out.set(b, all(pd)); }
  return out;
}

export interface F3 { pieces: { loops: V3[][]; n: V3 }[]; kind: "plane" | "cyl" | "other"; o?: V3; n?: V3; c?: V3; d?: V3; r?: number }
export interface E3 { pts: V3[]; line: boolean; arc?: { c: V3; z: V3; r: number }; full?: boolean }
export interface B3 { name: string; faces: F3[]; edges: E3[]; places: Mat[]; t: number | null; bends: { a: number; r: number; l: number; up: boolean }[]; color?: number[]; material?: string }

// fewer points on a curve (the reader keeps one each 0.4 mm, for cutting): the same ones from both ends
const thin = (p: V3[], line?: boolean) => { const m = p.length - 1; if (line || m < 9) return p; const n = Math.min(m, 40); return Array.from({ length: n + 1 }, (_, i) => p[i * 2 <= n ? Math.floor((i * m) / n) : m - Math.floor(((n - i) * m) / n)]); };

export function load(text: string): B3[] {
  const model = readStep(text);
  let where = new Map<number, Mat[]>();
  try { where = placesOf(text); } catch { /* the parts where they are drawn */ }
  return model.bodies.map((b) => {
    const s = b.solid, seen = new Map<number, E3>();
    const faces = s.faces.map((f0): F3 => {
      const f: Face = { ...f0, loops: f0.loops.map((l) => ({ ...l, edges: l.edges.map((e) => ({ ...e, pts: thin(e.pts, e.line) })) })) };
      for (const l of f.loops) for (const e of l.edges) if (!seen.has(e.id)) { const a = e.pts[0], z = e.pts[e.pts.length - 1]; seen.set(e.id, { pts: e.pts, line: !!e.line, ...(e.arc ? { arc: { c: e.arc.c, z: e.arc.z, r: e.arc.r }, full: Math.hypot(...sub3(a, z)) < 1e-6 } : {}) }); }
      const loops = f.loops.map((l) => l.edges.flatMap((e) => e.pts)), pts = loops.flat();
      if (f.surf.kind === "cyl") {
        let st = null; try { st = cylStrips(f, 9); } catch { /* as a flat piece */ }
        const { a, d, r } = f.surf, ts = pts.map((p) => dot3(sub3(p, a), d)), mid = (Math.min(...ts) + Math.max(...ts)) / 2;
        if (st) return { pieces: st.filter((q) => q.loops.length).map((q) => ({ loops: q.loops, n: q.n })), kind: "cyl", c: add3(a, mul3(d, mid)), d, r };
      }
      let n: V3 = [0, 0, 0]; const lp = loops[0] ?? [];
      for (let i = 0; i < lp.length; i++) { const p = lp[i], q = lp[(i + 1) % lp.length]; n = [n[0] + (p[1] - q[1]) * (p[2] + q[2]), n[1] + (p[2] - q[2]) * (p[0] + q[0]), n[2] + (p[0] - q[0]) * (p[1] + q[1])]; }
      n = (f.surf.kind === "plane" && pts.length && normalAt(f, pts[0])) || unit3(n);
      return { pieces: [{ loops, n }], kind: f.surf.kind === "plane" ? "plane" : "other", o: lp[0], n };
    });
    let t: number | null = null, bends: B3["bends"] = [];
    try { const u = unfold(s, 0.25); t = u.thickness; if (u.stats.openEnds === 0) bends = u.bends.map((q) => ({ a: q.angleDeg, r: q.innerR, l: q.length, up: q.up })); } catch { /* not sheet metal */ }
    return { name: b.name, faces, edges: [...seen.values()], places: where.get(b.id)?.length ? where.get(b.id)! : [ID], t, bends, ...(s.color ? { color: s.color.map((c) => c * 255) } : {}), ...(b.material ? { material: b.material } : {}) };
  });
}
