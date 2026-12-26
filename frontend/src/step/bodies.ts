// A STEP file for the 3D view: every body with its faces as flat pieces, its edges, and all the places where it stands in the assembly.
// The reader is that of GNEZDO's 3D Extractor; the Extractor lists the parts one by one and does not need the places. As in SOVA, plus the thickness and the
// bends of sheet metal.
import { add3, cross3, dot3, len3, mul3, normalAt, parseStep, readStep, sub3, unit3, unitsOf, isRef, type Entity, type Face, type Solid, type V3, type Val } from "./step";
import { cells, type Cell } from "./surf";
import { unfold } from "./unfold";

/** a place: three axes (columns) and an origin */
export interface Mat { x: V3; y: V3; z: V3; o: V3 }
export const HOME: Mat = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], o: [0, 0, 0] };
export const dirOf = (m: Mat, v: V3): V3 => [m.x[0] * v[0] + m.y[0] * v[1] + m.z[0] * v[2], m.x[1] * v[0] + m.y[1] * v[1] + m.z[1] * v[2], m.x[2] * v[0] + m.y[2] * v[1] + m.z[2] * v[2]];
export const at = (m: Mat, p: V3): V3 => add3(dirOf(m, p), m.o);
export const mul = (a: Mat, b: Mat): Mat => ({ x: dirOf(a, b.x), y: dirOf(a, b.y), z: dirOf(a, b.z), o: at(a, b.o) });
const inv = (m: Mat): Mat => { const r: Mat = { x: [m.x[0], m.y[0], m.z[0]], y: [m.x[1], m.y[1], m.z[1]], z: [m.x[2], m.y[2], m.z[2]], o: [0, 0, 0] }; return { ...r, o: mul3(dirOf(r, m.o), -1) }; };

/** more places than this of one part are not drawn */
const MANY = 5000;

/** Where every body of the file stands: body id -> its places (a part used four times has four). An assembly says it in one of two ways: each use
 *  of a part with its placement (CONTEXT_DEPENDENT_SHAPE_REPRESENTATION), or shapes taken into another shape (MAPPED_ITEM). */
function placesOf(E: Map<number, Entity>): Map<number, Mat[]> {
  const ref = (v: Val | undefined) => (isRef(v) ? v.ref : null), ent = (v: Val | undefined) => E.get(ref(v) ?? -1), units = unitsOf(E);
  const part = (e: Entity | undefined, t: string) => (e?.type === t ? e : e?.parts?.find((p) => p.type === t));
  const xyz = (v: Val | undefined): V3 => { const c = ent(v)!.args[1] as number[]; return [c[0], c[1], c[2] ?? 0]; };
  const frame = (v: Val | undefined, mm: number): Mat => {
    const e = ent(v)!, z = ref(e.args[2]) !== null ? unit3(xyz(e.args[2])) : ([0, 0, 1] as V3);
    if (e.type !== "AXIS2_PLACEMENT_3D") throw new Error(e.type);
    let x = ref(e.args[3]) !== null ? xyz(e.args[3]) : Math.abs(z[0]) < 0.9 ? ([1, 0, 0] as V3) : ([0, 1, 0] as V3);
    x = unit3(sub3(x, mul3(z, dot3(x, z))));
    return { x, y: cross3(z, x), z, o: mul3(xyz(e.args[1]), mm) };
  };
  const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };

  // shapes that are the same thing (a part's shape and its solid), and the part they belong to
  const links = new Map<number, number[]>(), owner = new Map<number, number>(), itemRep = new Map<number, number>(), reps: number[] = [];
  for (const [id, e] of E) {
    if (e.type === "SHAPE_DEFINITION_REPRESENTATION") { const pd = ref(ent(e.args[0])?.args[2]), r = ref(e.args[1]); if (pd !== null && r !== null && /^PRODUCT_DEFINITION(_WITH_ASSOCIATED_DOCUMENTS)?$/.test(E.get(pd)?.type ?? "")) owner.set(r, pd); }
    if (e.type === "SHAPE_REPRESENTATION_RELATIONSHIP") { const a = ref(e.args[2]), b = ref(e.args[3]); if (a !== null && b !== null) { push(links, a, b); push(links, b, a); } }
    if (e.type.endsWith("REPRESENTATION") && Array.isArray(e.args[1])) { reps.push(id); for (const v of e.args[1]) { const r = ref(v); if (r !== null) itemRep.set(r, id); } }
  }
  const group = new Map<number, number>(), pdOf = new Map<number, number>(), repsOf = new Map<number, number[]>();
  for (const r0 of new Set([...reps, ...links.keys()])) {
    if (group.has(r0)) continue;
    const q = [r0]; group.set(r0, r0);
    for (let r = q.pop(); r !== undefined; r = q.pop()) { push(repsOf, r0, r); const pd = owner.get(r); if (pd !== undefined && !pdOf.has(r0)) pdOf.set(r0, pd); for (const n of links.get(r) ?? []) if (!group.has(n)) { group.set(n, r0); q.push(n); } }
  }
  const groupsOf = new Map<number, number[]>();
  for (const [g, pd] of pdOf) push(groupsOf, pd, g);

  // each use of a part in an assembly, with its placement
  const move = new Map<number, Mat>();
  for (const e of E.values()) if (e.type === "CONTEXT_DEPENDENT_SHAPE_REPRESENTATION") {
    try {
      const rel = ent(e.args[0]), nauo = ref(ent(e.args[1])!.args[2])!, tr = part(rel, "REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION")!, rr = part(rel, "REPRESENTATION_RELATIONSHIP");
      const t = ent(tr.args[tr.args.length - 1])!, child = ref(E.get(nauo)!.args[4]), r1 = ref(rr?.args[2]), r2 = ref(rr?.args[3]);
      let [a, b] = [frame(t.args[2], units.of(r1 ?? undefined).mm), frame(t.args[3], units.of(r2 ?? undefined).mm)];
      if (r1 !== null && pdOf.get(group.get(r1) ?? r1) !== child) [a, b] = [b, a];
      move.set(nauo, mul(b, inv(a)));
    } catch { /* this use stays where it is */ }
  }
  const uses = new Map<number, { parent: number; id: number }[]>(), maps = new Map<number, { into: number; m: Mat }[]>();
  for (const [id, e] of E) {
    if (e.type === "NEXT_ASSEMBLY_USAGE_OCCURRENCE") { const p = ref(e.args[3]), c = ref(e.args[4]); if (p !== null && c !== null) push(uses, c, { parent: p, id }); }
    if (e.type === "MAPPED_ITEM") {
      const map = ent(e.args[1]), from = ref(map?.args[1]), to = itemRep.get(id);
      if (from === null || to === undefined) continue;
      let m = HOME;
      try { m = mul(frame(e.args[2], units.of(to).mm), inv(frame(map!.args[0], units.of(from).mm))); } catch { /* where it was drawn */ }
      push(maps, group.get(from) ?? from, { into: group.get(to) ?? to, m });
    }
  }
  const memo = new Map<number, Mat[]>();
  /** the places of a shape; of the part it belongs to */
  const all = (g: number, depth = 0): Mat[] => {
    const had = memo.get(g);
    if (had) return had;
    const pd = pdOf.get(g), u = pd === undefined ? [] : uses.get(pd) ?? [], mapped = maps.get(g) ?? [];
    let r: Mat[];
    if (depth > 60) r = [HOME];
    else if (mapped.length && !u.some((x) => move.has(x.id))) r = mapped.flatMap((x) => all(x.into, depth + 1).map((m) => mul(m, x.m)));
    else if (u.length) r = u.flatMap((x) => above(x.parent, depth + 1).map((m) => mul(m, move.get(x.id) ?? HOME)));
    else r = [HOME];
    r = r.slice(0, MANY);
    memo.set(g, r); return r;
  };
  const loose = new Map<number, Mat[]>();   // an assembly without a shape of its own
  const above = (pd: number, depth: number): Mat[] => {
    const g = groupsOf.get(pd)?.[0];
    if (g !== undefined) return all(g, depth);
    const had = loose.get(pd), u = uses.get(pd);
    if (had) return had;
    const r = !u || depth > 60 ? [HOME] : u.flatMap((x) => above(x.parent, depth + 1).map((m) => mul(m, move.get(x.id) ?? HOME))).slice(0, MANY);
    loose.set(pd, r); return r;
  };
  const out = new Map<number, Mat[]>();
  for (const [b, r] of itemRep) if (/BREP|SURFACE_MODEL/.test(E.get(b)?.type ?? "")) out.set(b, all(group.get(r) ?? r));
  return out;
}

export interface F3 { cells: Cell[]; kind: "plane" | "cyl" | "other"; /** a point of the plane, the middle of the cylinder's axis */ o?: V3; /** its normal, the axis */ n?: V3; r?: number }
/** ring: the edges that make a whole circle with it (a hole's edge is often two arcs) */
export interface E3 { pts: V3[]; line: boolean; arc?: { c: V3; z: V3; r: number }; ring?: number[] }
export interface B3 { name: string; /** closed: its faces that look away are never seen */ solid: boolean; faces: F3[]; edges: E3[]; places: Mat[]; /** thickness of sheet metal; null: it is none */ t: number | null; /** null: they could not be read */ bends: { a: number; r: number; l: number; up: boolean }[] | null; color?: V3; material?: string }

/** twice the area inside a closed line, as a vector square to it */
const round = (l: V3[]): V3 => { let n: V3 = [0, 0, 0]; for (let i = 1; i + 1 < l.length; i++) n = add3(n, cross3(sub3(l[i], l[0]), sub3(l[i + 1], l[0]))); return n; };
/**
 * Thickness and bends of a part, when it is sheet metal. The unfolder finds a "thickness" in every solid with two flat faces, one behind the other: in a
 * pipe that is its length, in a bolt its head. In sheet metal the two sides make up the volume (area of a side x thickness = volume) and are bigger than the
 * edges round it. Edges of small holes do not count: a sheet full of holes is sheet metal too.
 */
export function sheetOf(s: Solid, faces: Face[] = s.faces): { t: number | null; bends: B3["bends"] } {
  const none = { t: null, bends: null };
  let u: ReturnType<typeof unfold>;
  try { u = unfold(s, 0.25); } catch { return none; }
  const t = u.thickness;
  if (!t) return none;
  let volume = 0, area = 0, holes = 0, big = 0, side: V3 = [0, 0, 1];
  const flat: { a: number; n: V3 }[] = [], from = faces[0].loops[0].edges[0].pts[0];
  for (const f of faces) {
    const loops = f.loops.map((l) => l.edges.flatMap((e) => e.pts.slice(0, -1))).filter((l) => l.length > 2);
    if (!loops.length) continue;
    if (f.surf.kind === "plane") {
      const n = normalAt(f, loops[0][0])!, l = loops.map((p) => ({ a: len3(round(p)) / 2, long: p.reduce((q, v, i) => q + len3(sub3(v, p[(i + 1) % p.length])), 0) })).sort((x, y) => y.a - x.a), a = l.slice(1).reduce((q, h) => q - h.a, l[0].a);
      for (const h of l.slice(1)) if (h.a < l[0].a * 0.25) holes += (h.long * t) / 2;   // each hole is in both sides
      volume += (dot3(sub3(loops[0][0], from), n) * a) / 3; area += a; flat.push({ a, n });
      if (a > big) { big = a; side = n; }
    } else {
      let c: Cell[] | null = null;
      try { c = cells(f, 0); } catch { /* as one flat piece */ }
      for (const p of c ?? [{ loops, n: null }]) { const v = p.loops.map(round).reduce(add3), a = len3(v) / 2; if (a > 0) { volume += (dot3(sub3(p.loops[0][0], from), p.n ?? unit3(v)) * a) / 3; area += a; } }
    }
  }
  const sides = (2 * Math.abs(volume)) / t;
  if (sides > area * 1.03 || area - sides - holes >= sides * 0.995) return none;
  // without a bend all of it lies in one plane: no angle iron, no beam
  if (!u.bends.length && flat.reduce((q, f) => q + (Math.abs(dot3(f.n, side)) > 0.9999 ? f.a : 0), 0) < sides * 0.85) return none;
  return { t, bends: u.stats.openEnds ? null : u.bends.map((q) => ({ a: q.angleDeg, r: q.innerR, l: q.length, up: q.up })) };
}

/** fewer points on a curve (the reader keeps one each 0.4 mm, for cutting): the same ones from both ends */
const thin = (p: V3[], line?: boolean) => { const m = p.length - 1; if (line || m < 9) return p; const n = Math.min(m, 40); return Array.from({ length: n + 1 }, (_, i) => p[i * 2 <= n ? Math.floor((i * m) / n) : m - Math.floor(((n - i) * m) / n)]); };

export function load(text: string): { bodies: B3[]; failed: string[] } {
  const E = parseStep(text), failed: string[] = [];
  let where = new Map<number, Mat[]>();
  try { where = placesOf(E); } catch (e) { failed.push(String(e)); }
  const bodies = readStep(E).bodies.map((b): B3 => {
    const s = b.solid, edges: E3[] = [], seen = new Set<number>(), thinned: Face[] = [];
    failed.push(...s.problems.map((p) => `${b.name}: ${p}`));
    const faces = s.faces.map((f0): F3 => {
      const f: Face = { ...f0, loops: f0.loops.map((l) => ({ ...l, edges: l.edges.map((e) => ({ ...e, pts: thin(e.pts, e.line) })) })) };
      thinned.push(f);
      for (const l of f.loops) for (const e of l.edges) if (!seen.has(e.id)) { seen.add(e.id); edges.push({ pts: e.pts, line: !!e.line, ...(e.arc ? { arc: { c: e.arc.c, z: unit3(e.arc.z), r: e.arc.r } } : {}) }); }
      const loops = f.loops.map((l) => l.edges.flatMap((e) => e.pts)).filter((l) => l.length > 1), pts = loops.flat();
      let c: Cell[] | null = null;
      if (f.surf.kind !== "plane") try { c = cells(f); } catch { /* as one flat piece */ }
      if (!c) {
        let n: V3 = [0, 0, 0]; const lp = loops[0] ?? [];
        for (let i = 0; i < lp.length; i++) { const p = lp[i], q = lp[(i + 1) % lp.length]; n = [n[0] + (p[1] - q[1]) * (p[2] + q[2]), n[1] + (p[2] - q[2]) * (p[0] + q[0]), n[2] + (p[0] - q[0]) * (p[1] + q[1])]; }
        c = pts.length ? [{ loops, n: (f.surf.kind === "plane" && normalAt(f, pts[0])) || unit3(n) }] : [];
      }
      if (f.surf.kind === "cyl" && pts.length) { const { a, d, r } = f.surf; let lo = Infinity, hi = -Infinity; for (const p of pts) { const h = dot3(sub3(p, a), d); lo = Math.min(lo, h); hi = Math.max(hi, h); } return { cells: c, kind: "cyl", o: add3(a, mul3(d, (lo + hi) / 2)), n: unit3(d), r }; }
      return f.surf.kind === "plane" && pts.length ? { cells: c, kind: "plane", o: mul3(pts.reduce(add3, [0, 0, 0] as V3), 1 / pts.length), n: c[0].n } : { cells: c, kind: "other" };
    });
    // arcs of one circle that close it
    const rings = new Map<string, number[]>(), k = (v: number) => Math.round(v * 200) + 0;
    edges.forEach((e, i) => { if (e.arc) { const z = e.arc.z, turn = z[0] + z[1] * 1e-3 + z[2] * 1e-6 < 0 ? -1 : 1, id = [...e.arc.c.map(k), k(e.arc.r), ...z.map((v) => k(v * turn))].join(); rings.set(id, [...(rings.get(id) ?? []), i]); } });
    for (const l of rings.values()) {
      const long = l.reduce((n, i) => { const p = edges[i].pts; let d = 0; for (let j = 1; j < p.length; j++) d += len3(sub3(p[j], p[j - 1])); return n + d; }, 0), r = edges[l[0]].arc!.r;
      if (Math.abs(long / (2 * Math.PI * r) - 1) < 0.03) for (const i of l) edges[i].ring = l;
    }
    const m = where.get(b.id);
    return { name: b.name, solid: b.kind === "solid", faces: faces.filter((f) => f.cells.length), edges, places: m?.length ? m : [HOME], ...(b.kind === "solid" ? sheetOf(s, thinned) : { t: null, bends: null }), ...(s.color ? { color: mul3(s.color, 255) } : {}), ...(b.material ? { material: b.material } : {}) };
  });
  return { bodies: bodies.filter((b) => b.faces.length), failed };
}
