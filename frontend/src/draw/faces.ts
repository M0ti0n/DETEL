// The parts of a sheet as areas closed in by cuts, by the method of GNEZDO's NC View (tools/ncview/ncfaces.c; change both). A part's outline
// can come from several programs (common cut: one cuts the lines many parts share, others their holes), or in pieces with micro joints between them,
// so the areas are worked out from all lines of the sheet together: cut at every crossing and touching point, joined where they meet, and walked round.
// How many separate groups of lines enclose an area says what it is: 1 a part, 2 a hole in it, 3 a part in that hole.
import type { P2 } from "./nc";

const EPS = 0.05;
/** micro joints between the pieces of one outline */
const GAP = 2;
/** a gap left in one contour (a break cut, a micro joint): at most this, and a tenth of its size */
const CLOSE = 15;

export interface Line { pts: P2[]; tag: number; place: unknown }
/** out: its outline without leads; odd depth: material, even: a hole; tags: the cuts along it; at: a point in it */
export interface Face { out: P2[]; depth: number; tags: number[]; area: number; box: [number, number, number, number]; at: P2 }

const far = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const inside = (x: number, y: number, q: P2[]) => { let r = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) r = !r; return r; };

/** Where a contour that stops short of its start is to be closed: its two ends, the leads left out. Null: it is closed, or it is no contour. */
function bridge(p: P2[]): [P2, P2] | null {
  const n = p.length;
  if (n < 4) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, best = Infinity, at: [number, number] = [0, 0];
  for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  // it meets itself, whatever its leads look like: nothing to close
  for (let a = 0; a < Math.min(n - 3, 40); a++) for (let b = n - 1; b > Math.max(a + 2, n - 60); b--) if (far(p[a], p[b]) <= EPS) return null;
  for (const a of [1, 0]) for (const b of [n - 2, n - 1]) { const d = far(p[a], p[b]); if (d < best) { best = d; at = [a, b]; } }
  if (best > Math.max(GAP, Math.min(CLOSE, Math.hypot(x1 - x0, y1 - y0) / 10))) return null;
  let len = 0;
  for (let k = at[0]; k < at[1]; k++) len += far(p[k], p[k + 1]);
  return len >= 20 * best ? [p[at[1]], p[at[0]]] : null;   // only one that goes round, not a corner
}

export function faces(lines: Line[]): Face[] {
  // ---- 1. straight pieces, and the gaps a part keeps on purpose closed ----
  const S: number[] = [], T: number[] = [];   // ax ay bx by; the cut it belongs to
  const seg = (a: P2, b: P2, tag: number) => { if (far(a, b) > 1e-9) { S.push(a[0], a[1], b[0], b[1]); T.push(tag); } };
  const by = new Map<unknown, Line[]>();
  for (const l of lines) {
    if (l.pts.length < 2) continue;
    for (let k = 0; k + 1 < l.pts.length; k++) seg(l.pts[k], l.pts[k + 1], l.tag);
    const b = bridge(l.pts);
    if (b) seg(b[0], b[1], l.tag);
    // cuts of a program without parts can belong together too
    const g = by.get(l.place); if (g) g.push(l); else by.set(l.place, [l]);
  }
  for (const g of by.values()) {
    if (g.length > 1 && g.length < 3000) for (const l of g) for (const e of [l.pts[0], l.pts[l.pts.length - 1]]) {
      let best = GAP, to: P2 | null = null;
      for (const m of g) if (m !== l) for (const o of [m.pts[0], m.pts[m.pts.length - 1]]) { const d = Math.abs(e[0] - o[0]) > GAP ? Infinity : far(e, o); if (d > EPS && d <= best) { best = d; to = o; } }
      if (to) seg(e, to, l.tag);
    }
  }
  const ns = T.length;
  if (!ns) return [];

  // ---- 2. where pieces cross or touch: a grid of cells, each piece in the cells it passes ----
  let bx = Infinity, bY = Infinity, ex = -Infinity, ey = -Infinity;
  for (let i = 0; i < S.length; i += 2) { bx = Math.min(bx, S[i]); ex = Math.max(ex, S[i]); bY = Math.min(bY, S[i + 1]); ey = Math.max(ey, S[i + 1]); }
  const cs = Math.max(1, (Math.max(ex - bx, ey - bY) + 2 * EPS) / Math.max(8, Math.min(400, Math.floor(Math.sqrt(ns))))), nx = Math.floor((ex - bx + 2 * EPS) / cs) + 1, ny = Math.floor((ey - bY + 2 * EPS) / cs) + 1;
  // the cells a piece passes, in 1/512 of a cell: where many short pieces lie close together (a filled pattern, an engraving) a cell is divided again
  const FINE = 9, q = cs / 2 ** FINE, R = new Int32Array(4 * ns), split = Array.from({ length: ns }, (): number[] => []);   // from x, to x, from y, to y
  for (let i = 0; i < ns; i++) for (const o of [0, 1]) {
    const a = S[4 * i + o], b = S[4 * i + 2 + o], z = o ? bY : bx, most = ((o ? ny : nx) << FINE) - 1;
    R[4 * i + 2 * o] = Math.max(0, Math.floor((Math.min(a, b) - z) / q)); R[4 * i + 2 * o + 1] = Math.min(most, Math.floor((Math.max(a, b) + 2 * EPS - z) / q));
  }
  const on = (i: number, x: number, y: number) => {
    const k = 4 * i, rx = S[k + 2] - S[k], ry = S[k + 3] - S[k + 1], l = Math.hypot(rx, ry), t = ((x - S[k]) * rx + (y - S[k + 1]) * ry) / (l * l);
    if (t * l > EPS && (1 - t) * l > EPS && Math.hypot(S[k] + t * rx - x, S[k + 1] + t * ry - y) < EPS) split[i].push(t);
  };
  const pair = (i: number, j: number) => {
    const a = 4 * i, b = 4 * j;
    for (const o of [0, 1]) if (Math.max(S[a + o], S[a + 2 + o]) < Math.min(S[b + o], S[b + 2 + o]) - EPS || Math.min(S[a + o], S[a + 2 + o]) > Math.max(S[b + o], S[b + 2 + o]) + EPS) return;
    on(i, S[b], S[b + 1]); on(i, S[b + 2], S[b + 3]); on(j, S[a], S[a + 1]); on(j, S[a + 2], S[a + 3]);
    const rx = S[a + 2] - S[a], ry = S[a + 3] - S[a + 1], sx = S[b + 2] - S[b], sy = S[b + 3] - S[b + 1], lr = Math.hypot(rx, ry), ls = Math.hypot(sx, sy), den = rx * sy - ry * sx;
    if (Math.abs(den) <= 1e-12 * lr * ls) return;
    const qx = S[b] - S[a], qy = S[b + 1] - S[a + 1], t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
    if (t * lr > EPS && (1 - t) * lr > EPS && u * ls > EPS && (1 - u) * ls > EPS) { split[i].push(t); split[j].push(u); }
  };
  // two pieces that meet in several cells are compared in one only: the one where what they share begins
  const both = (i: number, j: number, cx: number, cy: number, sh: number) => {
    const a = 4 * i, b = 4 * j, x = Math.max(R[a], R[b]), y = Math.max(R[a + 2], R[b + 2]);
    if (x <= Math.min(R[a + 1], R[b + 1]) && y <= Math.min(R[a + 3], R[b + 3]) && x >> sh === cx && y >> sh === cy) pair(j, i);
  };
  const within = (l: number[], cx: number, cy: number, sh: number) => {
    const down = sh - 3;
    if (l.length > 60 && down >= 0) {
      const sub = Array.from({ length: 64 }, (): number[] => []);
      let n = 0;
      for (const i of l) {
        const k = 4 * i, x0 = Math.max(cx << 3, R[k] >> down), x1 = Math.min((cx << 3) + 7, R[k + 1] >> down), y0 = Math.max(cy << 3, R[k + 2] >> down), y1 = Math.min((cy << 3) + 7, R[k + 3] >> down);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { sub[(y & 7) * 8 + (x & 7)].push(i); n++; }
      }
      // only where it helps: long pieces beside each other are in all of them
      if (n < l.length * 24) { sub.forEach((m, k) => { if (m.length > 1) within(m, (cx << 3) + (k & 7), (cy << 3) + (k >> 3), down); }); return; }
    }
    for (let a = 1; a < l.length; a++) for (let b = 0; b < a; b++) both(l[a], l[b], cx, cy, sh);
  };
  const cells = new Map<number, number[]>();
  for (let i = 0; i < ns; i++) for (let y = R[4 * i + 2] >> FINE; y <= R[4 * i + 3] >> FINE; y++) for (let x = R[4 * i] >> FINE; x <= R[4 * i + 1] >> FINE; x++) { const c = cells.get(y * nx + x); if (c) c.push(i); else cells.set(y * nx + x, [i]); }
  for (const [c, l] of cells) if (l.length > 1) within(l, c % nx, Math.floor(c / nx), FINE);

  // ---- 3. cut at those points, the ends that meet joined into one ----
  const V: P2[] = [], near = new Map<number, number[]>(), cell = (x: number, y: number) => x * 67108864 + y;
  const vertex = (x: number, y: number) => {
    const ix = Math.floor((x - bx) / EPS) + 2, iy = Math.floor((y - bY) / EPS) + 2;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const v of near.get(cell(ix + a, iy + b)) ?? []) if (Math.hypot(V[v][0] - x, V[v][1] - y) <= EPS) return v;
    const k = cell(ix, iy), l = near.get(k);
    if (l) l.push(V.length); else near.set(k, [V.length]);
    return V.push([x, y]) - 1;
  };
  // a line cut twice counts once, for the first cut that cuts it
  const E = new Map<number, [number, number, number]>();
  const edge = (u: number, v: number, tag: number) => { if (u === v) return; const a = Math.min(u, v), b = Math.max(u, v), k = a * 67108864 + b, had = E.get(k); if (!had) E.set(k, [a, b, tag]); else if (tag < had[2]) had[2] = tag; };
  for (let i = 0; i < ns; i++) {
    const k = 4 * i;
    let at = vertex(S[k], S[k + 1]);
    for (const t of split[i].sort((a, b) => a - b)) { const v = vertex(S[k] + t * (S[k + 2] - S[k]), S[k + 1] + t * (S[k + 3] - S[k + 1])); edge(at, v, T[i]); at = v; }
    edge(at, vertex(S[k + 2], S[k + 3]), T[i]);
  }

  // ---- 4. walked round: at each point to the next line clockwise. Half h of edge e: 2e from its first point, 2e+1 back ----
  const ed = [...E.values()], nh = 2 * ed.length, from = (h: number) => ed[h >> 1][h & 1], to = (h: number) => ed[h >> 1][1 - (h & 1)];
  const outs = Array.from({ length: V.length }, (): number[] => []), ang = new Float64Array(nh), pos = new Int32Array(nh);
  for (let h = 0; h < nh; h++) { const a = V[from(h)], b = V[to(h)]; ang[h] = Math.atan2(b[1] - a[1], b[0] - a[0]); outs[from(h)].push(h); }
  for (const l of outs) { l.sort((a, b) => ang[a] - ang[b]); l.forEach((h, i) => { pos[h] = i; }); }
  const cyc = new Int32Array(nh).fill(-1), loops: number[][] = [], area: number[] = [];
  for (let h0 = 0; h0 < nh; h0++) {
    if (cyc[h0] >= 0) continue;
    const l: number[] = [];
    let a = 0;
    for (let h = h0; cyc[h] < 0;) { cyc[h] = loops.length; l.push(h); const p = V[from(h)], q = V[to(h)], o = outs[to(h)]; a += p[0] * q[1] - q[0] * p[1]; h = o[(pos[h ^ 1] - 1 + o.length) % o.length]; }
    loops.push(l); area.push(a / 2);
  }

  // ---- 5. each group of connected lines has one loop round its outside, the one that goes the other way ----
  const uf = Int32Array.from(V, (_, i) => i), root = (a: number) => { while (uf[a] !== a) a = uf[a] = uf[uf[a]]; return a; };
  for (const [a, b] of ed) uf[root(a)] = root(b);
  const outer = new Map<number, number>();
  loops.forEach((l, k) => { const r = root(from(l[0])), o = outer.get(r); if (o === undefined || area[k] < area[o]) outer.set(r, k); });
  const boxOf = (q: P2[]): Face["box"] => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of q) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
  const rings = [...outer.values()].filter((k) => area[k] <= 0).map((k) => { const q = loops[k].map((h) => V[from(h)]); return { q, b: boxOf(q) }; });

  // ---- 6. the areas ----
  const res: Face[] = [];
  loops.forEach((l, k) => {
    if (area[k] <= 1e-4) return;
    const side = l.filter((h) => cyc[h ^ 1] !== k);   // the leads have this area on both sides: they are not its border
    if (side.length < 3) return;
    const all = l.map((h) => V[from(h)]), out = side.map((h) => V[from(h)]);
    // a point just inside: beside the middle of a long side
    for (const h of [...side].sort((a, b) => far(V[from(b)], V[to(b)]) - far(V[from(a)], V[to(a)])).slice(0, 6)) {
      const a = V[from(h)], b = V[to(h)], s = far(a, b), d = Math.min(s * 0.1, 0.02), x = (a[0] + b[0]) / 2 - ((b[1] - a[1]) / s) * d, y = (a[1] + b[1]) / 2 + ((b[0] - a[0]) / s) * d;
      if (!inside(x, y, all)) continue;
      const depth = Math.max(1, rings.filter((r) => x >= r.b[0] && x <= r.b[2] && y >= r.b[1] && y <= r.b[3] && inside(x, y, r.q)).length);
      res.push({ out, depth, tags: [...new Set(side.map((e) => ed[e >> 1][2]))], area: area[k], box: boxOf(out), at: [x, y] });
      break;
    }
  });
  return res.sort((a, b) => a.depth - b.depth || b.area - a.area);
}
