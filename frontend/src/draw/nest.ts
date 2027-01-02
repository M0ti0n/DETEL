// What lies on a sheet: from GNEZDO's layout when a job file knows it, otherwise the parts found in the program itself.
import type { Layout, NcFormat, Program } from "../api";
import { areaOf, readNc, type Nc, type NcPart, type P2 } from "./nc";

/** d: the outline with its holes as an SVG path in the part's own frame; at: the matrix that puts it on the sheet (Y down). */
export interface Placed { name: string; order: string | null; d: string; at: [number, number, number, number, number, number]; box: [number, number, number, number]; w: number; h: number; area: number; path: Path2D; nc?: NcPart }
/** same: every part of the layout is in the program, and nothing else; null: no layout to compare with */
export interface Table { nc: Nc; placed: Placed[]; w: number; h: number; same: boolean | null; found: number }

const pathOf = (loops: P2[][], x: number, y: number) => loops.map((l) => "M" + l.map(([a, b]) => `${+(a - x).toFixed(2)} ${+(b - y).toFixed(2)}`).join("L") + "Z").join("");
const put = (d: string, at: Placed["at"]) => { const p = new Path2D(); p.addPath(new Path2D(d), new DOMMatrix(at)); return p; };

/** points along an outline, enough for its box however it is turned */
function pointsOf(d: string): P2[] {
  const e = document.createElementNS("http://www.w3.org/2000/svg", "path");
  // only the outer loop counts, and it comes first
  e.setAttribute("d", /^[^Zz]*[Zz]?/.exec(d)![0]);
  const n = e.getTotalLength(), out: P2[] = [];
  for (let i = 0; i < 400; i++) { const p = e.getPointAtLength((n * i) / 400); out.push([p.x, p.y]); }
  // the corners themselves: the ends of the straight lines
  let c: P2 = [0, 0];
  for (const m of e.getAttribute("d")!.matchAll(/([MLA])([^MLAZ]*)/g)) { const v = m[2].trim().split(/[\s,]+/).map(Number); for (let i = m[1] === "A" ? 5 : 0; i + 1 < v.length; i += m[1] === "A" ? 7 : 2) if (Number.isFinite(v[i]) && Number.isFinite(v[i + 1])) { c = [v[i], v[i + 1]]; out.push(c); } }
  return out;
}

function fromLayout(l: Layout): Placed[] {
  const pts = new Map(Object.entries(l.parts).map(([id, p]) => [id, pointsOf(p.path)]));
  return l.at.flatMap((q) => {
    const p = l.parts[q.id];
    if (!p) return [];
    // the same steps as GNEZDO: mirrored, turned, moved
    const c = Math.cos((q.a * Math.PI) / 180), s = Math.sin((q.a * Math.PI) / 180), f = q.m ? -1 : 1, at: Placed["at"] = [f * c, f * s, -s, c, q.x, q.y];
    let a = Infinity, b = Infinity, x = -Infinity, y = -Infinity;
    for (const [u, v] of pts.get(q.id)!) { const X = at[0] * u + at[2] * v + at[4], Y = at[1] * u + at[3] * v + at[5]; a = Math.min(a, X); b = Math.min(b, Y); x = Math.max(x, X); y = Math.max(y, Y); }
    return [{ name: p.name, order: p.order || null, d: p.path, at, box: [a, b, x, y] as Placed["box"], w: p.w, h: p.h, area: p.area, path: put(p.path, at) }];
  });
}

const fromNc = (p: NcPart): Placed => {
  const [x, y, X, Y] = p.box, d = pathOf([p.out, ...p.holes], x, y), at: Placed["at"] = [1, 0, 0, 1, x, y];
  return { name: p.name, order: null, d, at, box: p.box, w: X - x, h: Y - y, area: areaOf(p.out) - p.holes.reduce((s, q) => s + areaOf(q), 0), path: put(d, at), nc: p };
};

/** Longer programs [characters] are read beside the page; the usual ones at once, which is quicker. */
const LONG = 300_000;
/** stop: called when another sheet was chosen meanwhile */
export function ncOf(text: string, f: NcFormat, size?: { w: number; h: number }): { nc: Promise<Nc>; stop: () => void } {
  if (text.length < LONG) return { nc: Promise.resolve().then(() => readNc(text, size, f)), stop: () => {} };
  const w = new Worker(new URL("./ncworker.ts", import.meta.url), { type: "module" });
  return { nc: new Promise<Nc>((ok, no) => { w.onmessage = (e: MessageEvent<Nc>) => { w.terminate(); ok(e.data); }; w.onerror = (e) => { w.terminate(); no(new Error(e.message)); }; w.postMessage({ text, f, size: size && { w: size.w, h: size.h } }); }), stop: () => w.terminate() };
}

const plain = (x: string) => x.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** half: one of the two programs of a sheet; the layout is that of the whole sheet, and only what this one cuts is shown */
export function tableOf(p: Program, nc: Nc, half = false): Table {
  const l = p.nest;
  if (!l?.at.length) return { nc, placed: nc.parts.map(fromNc), w: nc.w, h: nc.h, same: null, found: nc.parts.length };
  const placed = fromLayout(l), free = new Set(nc.parts);
  for (const q of placed) {
    const tol = 3 + 0.01 * Math.max(q.box[2] - q.box[0], q.box[3] - q.box[1]);
    for (const n of free) if (n.box.every((v, i) => Math.abs(v - q.box[i]) < tol)) { q.nc = n; n.name = q.name; free.delete(n); break; }
  }
  if (half) {
    // a part can have some of its cuts here and the rest in the other program: then it is not found as a whole
    const of = (q: Placed, n: NcPart) => plain(q.name).startsWith(plain(n.name)) && n.box[0] > q.box[0] - 3 && n.box[1] > q.box[1] - 3 && n.box[2] < q.box[2] + 3 && n.box[3] < q.box[3] + 3;
    const rest = [...free], here = placed.filter((q) => q.nc || rest.some((n) => of(q, n)));
    return { nc, placed: here, w: l.w || nc.w, h: l.h || nc.h, same: rest.every((n) => here.some((q) => of(q, n))), found: nc.parts.length };
  }
  return { nc, placed, w: l.w || nc.w, h: l.h || nc.h, same: free.size === 0 && placed.every((q) => q.nc), found: nc.parts.length };
}
