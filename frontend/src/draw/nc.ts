// The NC program, read as the machine reads it, by the same rules as GNEZDO's NC view: a laser program places part subprograms
// (G980, beam on with M98 P803x, off with G65 P8041), a plasma program is one incremental path (M07 on, M09 off).
// Each time the beam goes on is one cut, in the order they are cut. IF and GOTO are not followed.
export type P2 = [number, number];
export type CutKind = "cut" | "mark" | "rest";
interface Place { no: number; name: string; rest: boolean }
export interface Cut { kind: CutKind; pts: P2[]; place: Place | null; block?: number; line: number; part?: NcPart; what?: "hole" | "outline" }
/** a part found in the program: an outline that closes, with the holes in it. last: its last cut */
export interface NcPart { out: P2[]; holes: P2[][]; box: [number, number, number, number]; name: string; last: number }
export interface Nc { lines: string[]; cuts: Cut[]; parts: NcPart[]; w: number; h: number; known: boolean }

const rad = Math.PI / 180, far = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const areaOf = (q: P2[]) => Math.abs(q.reduce((s, p, i) => { const r = q[(i + 1) % q.length]; return s + p[0] * r[1] - r[0] * p[1]; }, 0) / 2);
export const lengthOf = (q: P2[]) => q.reduce((s, p, i) => (i ? s + far(p, q[i - 1]) : 0), 0);
const boxOf = (q: P2[]): [number, number, number, number] => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of q) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
const inside = (p: P2, q: P2[]) => { let r = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > p[1]) !== (q[j][1] > p[1]) && p[0] < ((q[j][0] - q[i][0]) * (p[1] - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) r = !r; return r; };

type Word = [string, number];
function words(line: string): Word[] {
  const l = line.replace(/\([^)]*\)?/g, " ").replace(/"[^"]*"?/g, " ").replace(/;.*/, "");
  if (/\bIF\s*\[|GOTO|WHILE/i.test(l) || l.includes("=")) return [];
  return [...l.matchAll(/([A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))/gi)].map((m) => [m[1].toUpperCase(), +m[2]]);
}

/** size: the sheet, when something else knows it: a plasma program does not say it */
export function readNc(text: string, size?: { w: number; h: number }): Nc {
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
      if (is("G", 980) && v("S") !== undefined) {
        const s = progs.find((q) => q.no === v("S"));
        if (s && depth < 4) {
          const r = (v("R") || 0) * rad, q: Place = { no: places.length + 1, name: s.name, rest: /REMNANT|SKELET|SCRAP|OSTANEK/i.test(s.name) };
          places.push(q);
          run(s, { x: v("X") || 0, y: v("Y") || 0, c: Math.cos(r), s: Math.sin(r) }, q, depth + 1);
        }
        continue;
      }
      const p = v("P"), m98 = is("M", 98), g65 = is("G", 65);
      if (m98 && p !== undefined) {
        const s = progs.find((q) => q.no === p);
        if (s && s !== pg && depth < 4) { run(s, T, place, depth + 1); continue; }
        if (p >= 8030 && p <= 8039) { end(); on = true; kind = p === 8033 ? "mark" : "cut"; begin(i); }
      }
      if (g65 && p === 8041) { end(); continue; }
      if (is("M", 7) || is("M", 3)) { end(); on = true; kind = "cut"; begin(i); }
      if (is("E", 4) && c) (c as Cut).kind = kind = "mark";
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
      if (is("M", 9) || is("M", 8) || is("M", 5)) end();
    }
    if (c && (c as Cut).pts.length < 2) cuts.pop();
  };
  run(progs[0] ?? { from: 0, to: L.length }, { x: 0, y: 0, c: 1, s: 0 }, null, 0);

  const head = (k: string) => { const l = L.find((q) => q.includes(k)); return l ? parseFloat(l.slice(l.indexOf(k) + k.length)) || 0 : 0; };
  let W = head("#708="), H = head("#709=");
  if (!(W > 0 && H > 0) && size && size.w > 0 && size.h > 0) { W = size.w; H = size.h; }
  const known = W > 0 && H > 0;
  if (!known) for (const c of cuts) for (const [a, b] of c.pts) { W = Math.max(W, a + 10); H = Math.max(H, b + 10); }
  for (const c of cuts) c.pts = c.pts.map(([a, b]) => [a, H - b]);   // the screen's Y goes down
  return { lines: L, cuts, parts: partsOf(cuts), w: W, h: H, known };
}

/** Closed cuts are outlines and holes: where a path meets itself, without its lead-in and lead-out. */
function partsOf(cuts: Cut[]): NcPart[] {
  interface Loop { c: Cut; i: number; q: P2[]; a: number; box: [number, number, number, number]; deep: number; part: NcPart }
  const loops: Loop[] = [], parts: NcPart[] = [];
  cuts.forEach((c, i) => {
    if (c.place?.rest) c.kind = "rest";
    if (c.kind !== "cut") return;
    const p = c.pts, n = p.length;
    let best: [number, number] | null = null, gap = 1e9, near: [number, number] | null = null;
    for (let a = 0; a < Math.min(n - 3, 40); a++) for (let b = n - 1; b > Math.max(a + 2, n - 60); b--) { const d = far(p[a], p[b]); if (d < 0.06 && (!best || b - a > best[1] - best[0])) best = [a, b]; if (d < gap) { gap = d; near = [a, b]; } }
    const b = boxOf(p);
    if (!best && gap < Math.min(15, Math.max(b[2] - b[0], b[3] - b[1]) / 10)) best = near;
    if (!best) return;
    const q = p.slice(best[0], best[1]);
    if (q.length > 2 && areaOf(q) > 1) loops.push({ c, i, q, a: areaOf(q), box: boxOf(q), deep: 0, part: null! });
  });
  loops.sort((a, b) => b.a - a.a);
  loops.forEach((l, k) => {
    let up: Loop | null = null;
    for (let i = k - 1; i >= 0 && !up; i--) { const m = loops[i]; if (l.box[0] >= m.box[0] - 0.01 && l.box[1] >= m.box[1] - 0.01 && l.box[2] <= m.box[2] + 0.01 && l.box[3] <= m.box[3] + 0.01 && inside(l.q[0], m.q)) up = m; }
    l.deep = up ? up.deep + 1 : 0;
    if (up && l.deep % 2) { l.part = up.part; l.part.holes.push(l.q); l.c.what = "hole"; }
    else { l.part = { out: l.q, holes: [], box: l.box, name: l.c.place?.name || "", last: 0 }; parts.push(l.part); l.c.what = "outline"; }
    l.c.part = l.part; l.part.last = Math.max(l.part.last, l.i);
  });
  return parts;
}
