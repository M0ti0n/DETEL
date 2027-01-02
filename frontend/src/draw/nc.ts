// The NC program, read as the machine reads it, by the same rules as GNEZDO's NC view. Its codes are in the machine's format
// (NcFormat.cs): a laser program places part subprograms, each with its pierce and its end; a plasma program is one incremental path, beam on and off.
// Each time the beam goes on is one cut, in the order they are cut. IF and GOTO are not followed.
import type { NcFormat } from "../api";
import { faces, inside, type Face } from "./faces";
export type P2 = [number, number];
export type CutKind = "cut" | "mark" | "rest";
interface Place { no: number; name: string; rest: boolean }
export interface Cut { kind: CutKind; pts: P2[]; place: Place | null; block?: number; line: number; part?: NcPart; what?: "hole" | "outline" }
/** a part found in the program: an outline that closes, with the holes in it. last: its last cut */
export interface NcPart { out: P2[]; holes: P2[][]; box: [number, number, number, number]; name: string; last: number }
/** starts: the cut with which each step of the program begins: one placed part, or, without placements (plasma), one part */
export interface Nc { lines: string[]; cuts: Cut[]; parts: NcPart[]; starts: number[]; w: number; h: number; known: boolean }

const rad = Math.PI / 180, far = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const areaOf = (q: P2[]) => Math.abs(q.reduce((s, p, i) => { const r = q[(i + 1) % q.length]; return s + p[0] * r[1] - r[0] * p[1]; }, 0) / 2);
export const lengthOf = (q: P2[]) => q.reduce((s, p, i) => (i ? s + far(p, q[i - 1]) : 0), 0);

type Word = [string, number];
function words(line: string): Word[] {
  const l = line.replace(/\([^)]*\)?/g, " ").replace(/"[^"]*"?/g, " ").replace(/;.*/, "");
  if (/\bIF\s*\[|GOTO|WHILE/i.test(l) || l.includes("=")) return [];
  return [...l.matchAll(/([A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))/gi)].map((m) => [m[1].toUpperCase(), +m[2]]);
}

/** size: the sheet, when something else knows it: a plasma program does not say it */
export function readNc(text: string, size: { w: number; h: number } | undefined, f: NcFormat): Nc {
  const word = (c?: string | null): Word | null => (c ? [c[0], +c.slice(1)] : null), place_ = word(f.place?.code), sub = f.place?.program ?? "", turn = f.place?.turn ?? "", slow = word(f.markingSpeed), on_ = f.beam?.on ?? [], off_ = f.beam?.off ?? [], marks = f.on?.marking ?? [], restOf = (n: string) => (f.rest ?? []).some((r) => n.toUpperCase().includes(r));
  const L = text.split(/\r\n|\n|\r/), progs: { no: number; name: string; from: number; to: number }[] = [], cuts: Cut[] = [], places: Place[] = [];
  L.forEach((l, i) => {
    const m = /^\s*(?::|O(?=\d))(\d+)[^(]*(?:\(([^)]*)\))?/i.exec(l);
    if (!m) return;
    if (progs.length) progs[progs.length - 1].to = i;
    progs.push({ no: +m[1], name: (m[2] || "").trim(), from: i + 1, to: L.length });
  });
  const run = (pg: { from: number; to: number }, T: { x: number; y: number; c: number; s: number }, place: Place | null, depth: number) => {
    let x = 0, y = 0, g = 0, inc = false, on = false, kind: CutKind = "cut", c: Cut | null = null, block: number | undefined, fast = false, first = true;
    const P = (a: number, b: number): P2 => [T.x + a * T.c - b * T.s, T.y + a * T.s + b * T.c];
    const begin = (i: number) => { c = { kind, pts: [P(x, y)], place, block, line: i }; cuts.push(c); };
    const end = () => { if (c && c.pts.length < 2) cuts.pop(); c = null; on = false; };
    for (let i = pg.from; i < pg.to; i++) {
      const w = words(L[i]);
      if (!w.length) continue;
      const v = (k: string) => w.find((q) => q[0] === k)?.[1], is = (k: string, n: number) => w.some((q) => q[0] === k && q[1] === n);
      if (place_ && is(...place_) && v(sub) !== undefined) {
        const s = progs.find((q) => q.no === v(sub));
        if (s && depth < 4) {
          const r = (v(turn) || 0) * rad, q: Place = { no: places.length + 1, name: s.name, rest: restOf(s.name) };
          places.push(q);
          run(s, { x: v("X") || 0, y: v("Y") || 0, c: Math.cos(r), s: Math.sin(r) }, q, depth + 1);
        }
        continue;
      }
      const p = v("P"), m98 = is("M", 98), g65 = is("G", 65);
      if (m98 && p !== undefined) {
        const s = progs.find((q) => q.no === p);
        if (s && s !== pg && depth < 4) { run(s, T, place, depth + 1); continue; }
        if (f.on && p >= f.on.from && p <= f.on.to) { end(); on = true; kind = marks.includes(p) ? "mark" : "cut"; begin(i); }
      }
      if (g65 && p !== undefined && p === f.off) { end(); continue; }
      if (on_.some((n) => is("M", n))) { end(); on = true; kind = "cut"; begin(i); }
      if (slow && is(...slow) && c) (c as Cut).kind = kind = "mark";
      if (is("G", 90)) inc = false;
      if (is("G", 91)) inc = true;
      for (const q of w) if (q[0] === "G" && q[1] < 4) g = q[1];
      let X = v("X"), Y = v("Y");
      if ((X !== undefined || Y !== undefined) && !(g65 || m98)) {
        X = X === undefined ? x : inc ? x + X : X; Y = Y === undefined ? y : inc ? y + Y : Y;
        if (g === 0) {
          if (!fast || (v("N") !== undefined && first)) block = v("N");
          first = false;
          const now = c as Cut | null;
          if (on && now && now.pts.length > 1) { const k: CutKind = kind; end(); on = true; kind = k; x = X; y = Y; begin(i); } else { x = X; y = Y; if (now) now.pts = [P(x, y)]; }
        } else if (on) {
          if (!c) begin(i);
          const now = c as unknown as Cut;
          if (g === 1) now.pts.push(P(X, Y));
          else {
            const I = v("I"), J = v("J"), R = v("R");
            let a: number | undefined, b = 0;
            if (I !== undefined || J !== undefined) { a = x + (I || 0); b = y + (J || 0); }
            else if (R !== undefined) { const dx = X - x, dy = Y - y, d = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, R * R - (d * d) / 4)), k = (g === 3) === (R > 0) ? 1 : -1; a = (x + X) / 2 - (k * h * dy) / d; b = (y + Y) / 2 + (k * h * dx) / d; }
            if (a === undefined) now.pts.push(P(X, Y));
            else {
              const r = Math.hypot(x - a, y - b), a0 = Math.atan2(y - b, x - a);
              let a1 = Math.atan2(Y - b, X - a);
              if (g === 3) while (a1 <= a0 + 1e-9) a1 += 2 * Math.PI; else while (a1 >= a0 - 1e-9) a1 -= 2 * Math.PI;
              const n = Math.max(Math.ceil(Math.abs(a1 - a0) / (Math.PI / 36)), 1) + 1;
              for (let k = 1; k <= n; k++) { const t = a0 + ((a1 - a0) * k) / n; now.pts.push(k === n ? P(X, Y) : P(a + r * Math.cos(t), b + r * Math.sin(t))); }
            }
          }
          x = X; y = Y;
        } else { x = X; y = Y; }
        fast = g === 0;
      }
      if (off_.some((n) => is("M", n))) end();
    }
    if (c && (c as Cut).pts.length < 2) cuts.pop();
  };
  run(progs[0] ?? { from: 0, to: L.length }, { x: 0, y: 0, c: 1, s: 0 }, null, 0);

  const head = (k?: string | null) => { if (!k) return 0; const l = L.find((q) => q.includes(k)); return l ? parseFloat(l.slice(l.indexOf(k) + k.length)) || 0 : 0; };
  let W = head(f.size?.x), H = head(f.size?.y);
  if (!(W > 0 && H > 0) && size && size.w > 0 && size.h > 0) { W = size.w; H = size.h; }
  const known = W > 0 && H > 0;
  if (!known) for (const c of cuts) for (const [a, b] of c.pts) { W = Math.max(W, a + 10); H = Math.max(H, b + 10); }
  for (const c of cuts) c.pts = c.pts.map(([a, b]) => [a, H - b]);   // the screen's Y goes down
  const parts = partsOf(cuts);
  return { lines: L, cuts, parts, starts: startsOf(cuts), w: W, h: H, known };
}

function startsOf(cuts: Cut[]): number[] {
  const l: number[] = [];
  let was: unknown;
  // a marking or an open cut that belongs to no part goes with the step it is in
  cuts.forEach((c, i) => { const of = c.place ?? c.part ?? was; if (!i || of !== was) l.push(i); was = of; });
  return l;
}

/** The parts: areas closed in by cuts (faces.ts), each with its holes, its name and the cut that finishes it. */
function partsOf(cuts: Cut[]): NcPart[] {
  for (const c of cuts) if (c.place?.rest) c.kind = "rest";
  const F = faces(cuts.flatMap((c, tag) => (c.kind === "cut" ? [{ pts: c.pts, tag, place: c.place }] : []))), solid = F.filter((f) => f.depth % 2), parts = new Map<Face, NcPart>();
  // a program that cuts the borders of several parts is a common cut: its name is no part's name
  const of = new Map<Place, Set<Face>>(), note = (f: Face, tags: number[]) => { for (const i of tags) { const p = cuts[i].place; if (p) { const l = of.get(p); if (l) l.add(f); else of.set(p, new Set([f])); } } };
  for (const f of solid) { parts.set(f, { out: f.out, holes: [], box: f.box, name: "", last: Math.max(...f.tags) }); note(f, f.tags); }
  for (const f of F) {
    // the smallest part around a hole
    const up = f.depth % 2 ? f : solid.filter((q) => q.depth === f.depth - 1 && f.at[0] >= q.box[0] && f.at[0] <= q.box[2] && f.at[1] >= q.box[1] && f.at[1] <= q.box[3] && inside(f.at[0], f.at[1], q.out)).sort((a, b) => a.area - b.area)[0];
    if (!up) continue;
    const part = parts.get(up)!;
    if (up !== f) { part.holes.push(f.out); part.last = Math.max(part.last, ...f.tags); note(up, f.tags); }
    for (const i of f.tags) if (!cuts[i].part || up !== f) { cuts[i].part = part; cuts[i].what = up === f ? "outline" : "hole"; }
  }
  for (const [p, l] of of) if (l.size === 1) for (const f of l) parts.get(f)!.name ||= p.name;
  return [...parts.values()];
}
