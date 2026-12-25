// Curves as arcs and lines only (no splines: the machines cut arcs). Each arc runs through
// three points on the true curve (both ends and the middle), so the arcs of a chain meet exactly; an
// arc is kept when it stays within `tol` (0.01 mm) of the curve.

import { atan2, cos, hypot, sin } from "./detMath";

export type P2 = [number, number];

/** A line (no m) or an arc from a through m to b. */
export interface Seg { a: P2; b: P2; m?: P2 }

export const TOL = 0.01;
const MIN_SPAN = 1e-3;

export const seg = (a: P2, b: P2, m?: P2): Seg => (m ? { a, b, m } : { a, b });
export const rev = (s: Seg): Seg => seg(s.b, s.a, s.m);
export const mapSeg = (s: Seg, f: (p: P2) => P2): Seg => seg(f(s.a), f(s.b), s.m && f(s.m));

/** Center and radius of the circle through three points (null: in a line). */
export function circleThrough(a: P2, b: P2, c: P2): { c: P2; r: number } | null {
  const [ax, ay] = a, [bx, by] = b, [cx, cy] = c;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-12) return null;
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  return { c: [ux, uy], r: hypot(ax - ux, ay - uy) };
}

const lineDev = (a: P2, b: P2, p: P2) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = hypot(dx, dy);
  return L === 0 ? hypot(p[0] - a[0], p[1] - a[1]) : Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / L;
};

/** The signed sweep (radians, + counterclockwise) of an arc from a through m to b. */
function sweepOf(s: Seg, c: P2): number {
  const ang = (p: P2) => atan2(p[1] - c[1], p[0] - c[0]);
  const a0 = ang(s.a), am = ang(s.m!), a1 = ang(s.b);
  const TAU = 2 * Math.PI, md = (x: number) => ((x % TAU) + TAU) % TAU;
  const ccw = md(a1 - a0);
  return md(am - a0) <= ccw ? ccw : -md(a0 - a1);
}

/** Points along a segment (previews, checks). */
export function sample(s: Seg, n = 16): P2[] {
  if (!s.m) return [s.a, s.b];
  const ci = circleThrough(s.a, s.m, s.b);
  if (!ci) return [s.a, s.b];
  const a0 = atan2(s.a[1] - ci.c[1], s.a[0] - ci.c[0]), sw = sweepOf(s, ci.c);
  return Array.from({ length: n + 1 }, (_, i) => [ci.c[0] + ci.r * cos(a0 + (sw * i) / n), ci.c[1] + ci.r * sin(a0 + (sw * i) / n)] as P2);
}

/** Arcs / lines along y = f(x) from x0 to x1, within tol. */
export function fit(f: (x: number) => number, x0: number, x1: number, tol = TOL, checks = 8): Seg[] {
  const out: Seg[] = [];
  const rec = (a: number, b: number, depth: number) => {
    const pa: P2 = [a, f(a)], pb: P2 = [b, f(b)];
    const m = 0.5 * (a + b), pm: P2 = [m, f(m)];
    const probes: P2[] = [];
    for (let k = 1; k <= checks; k++) { const x = a + ((b - a) * k) / (checks + 1); probes.push([x, f(x)]); }
    if (Math.max(...[...probes, pm].map((p) => lineDev(pa, pb, p))) <= tol) { out.push(seg(pa, pb)); return; }
    let ci = circleThrough(pa, pm, pb);
    if (ci && ci.r > 1000 * hypot(pb[0] - pa[0], pb[1] - pa[1])) ci = null;
    if (ci) {
      const s = seg(pa, pb, pm);
      if (Math.max(...sample(s, checks * 2).map(([x, y]) => Math.abs(y - f(x)))) <= tol) { out.push(s); return; }
    }
    if (b - a < MIN_SPAN || depth > 40) { out.push(ci ? seg(pa, pb, pm) : seg(pa, pb)); return; }
    rec(a, m, depth + 1);
    rec(m, b, depth + 1);
  };
  rec(x0, x1, 0);
  return out;
}

/** Arcs / lines through a dense chain of points on a smooth curve, within tol. */
export function fitPoints(pts: P2[], tol = TOL): Seg[] {
  const out: Seg[] = [];
  const devLine = (i: number, j: number) => { let w = 0; for (let k = i + 1; k < j; k++) w = Math.max(w, lineDev(pts[i], pts[j], pts[k])); return w; };
  const rec = (i: number, j: number) => {
    if (j - i < 2 || devLine(i, j) <= tol) { out.push(seg(pts[i], pts[j])); return; }
    const m = (i + j) >> 1;
    const ci = circleThrough(pts[i], pts[m], pts[j]);
    if (ci && ci.r < 1000 * hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1])) {
      let w = 0;
      for (let k = i + 1; k < j; k++) w = Math.max(w, Math.abs(hypot(pts[k][0] - ci.c[0], pts[k][1] - ci.c[1]) - ci.r));
      if (w <= tol) { out.push(seg(pts[i], pts[j], pts[m])); return; }
    }
    if (j - i === 2) { out.push(seg(pts[i], pts[m]), seg(pts[m], pts[j])); return; }
    rec(i, m);
    rec(m, j);
  };
  rec(0, pts.length - 1);
  return out;
}
