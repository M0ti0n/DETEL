import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError } from "./api";
import { errorText, useDetel } from "./ctx";
import { kindOf, ui } from "./device";
import { fileUrl, type FileInfo } from "./draw/sheet";
import { useHold, useOwnDrag } from "./hold";
import { Icon } from "./icons";
import { bendsN, num, partName, pcs } from "./logic";
import { at as place, dirOf, HOME, type B3, type E3, type F3, type Mat } from "./step/bodies";
import { delta, refPoint, relate, type MPick, type Val } from "./step/measure3d";
import type { V3 } from "./step/step";
import { fillPiece, newZView, seenAt, traceSeen, type ZView } from "./step/zbuf";
import { ZoomButtons } from "./Stage";

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], len = (a: V3) => Math.hypot(...a);
type P = [number, number];
const far = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
interface Item { b: B3; m: Mat; g: number; lo: V3; hi: V3; c: V3; faces: { f: F3; pieces: { loops: V3[][]; n: V3 }[] }[]; edges: { e: E3; pts: V3[] }[] }
interface Scene { items: Item[]; whole: boolean; c: V3; size: number }
interface Cam { yaw: number; pitch: number; zoom: number; ox: number; oy: number }
/** what was tapped with the measuring tool */
interface Pick3 { q: number; id: string; fi?: number; m: MPick; pts?: V3[][] }
const TINT = [[176, 200, 214], [190, 208, 178], [214, 200, 170], [200, 188, 214], [176, 210, 204], [216, 188, 186], [186, 190, 200], [206, 212, 176]];
const VIEWS = [["iso", -0.7, 0.5], ["front", 0, 0], ["rear", Math.PI, 0], ["left", Math.PI / 2, 0], ["right", -Math.PI / 2, 0], ["top", 0, 1.55], ["bottom", 0, -1.55]] as const;
const ISO: Cam = { yaw: -0.7, pitch: 0.5, zoom: 1, ox: 0, oy: 0 };

// ---- reading a file, beside the page ----
interface Model { bodies: B3[]; /** faces that could not be read */ failed: string[] }
const seen = new Map<string, Model>();
/** key: with the size and the time of the file, so that a file changed on the server is read again */
async function modelOf(key: string, read: () => Promise<ArrayBuffer>): Promise<Model> {
  const had = seen.get(key);
  if (had) return had;
  const src = await read(), w = new Worker(new URL("./step/worker.ts", import.meta.url), { type: "module" });
  try {
    const b = await new Promise<Model>((ok, no) => { w.onmessage = (e: MessageEvent<Partial<Model> & { error?: string }>) => (e.data.bodies?.length ? ok(e.data as Model) : no(new ApiError(0, "badStep"))); w.onerror = () => no(new ApiError(0, "badStep")); w.postMessage(src, [src]); });
    seen.set(key, b); if (seen.size > 6) seen.delete(seen.keys().next().value!);
    return b;
  } finally { w.terminate(); }
}
const orderFile = async (ord: number, name: string) => { const r = await fetch(fileUrl(ord, name)).catch(() => { throw new ApiError(0, "network"); }); if (!r.ok) throw new ApiError(r.status, "fileGone"); return r.arrayBuffer(); };

function sceneOf(bodies: B3[], only: number | null): Scene {
  const pieces = bodies.reduce((n, b) => n + b.places.length, 0), whole = only === null && pieces > 1;
  const items = bodies.flatMap((b, g): Item[] => (only !== null && only !== g ? [] : (whole ? b.places : [HOME]).map((m) => {
    const edges = b.edges.map((e) => ({ e, pts: e.pts.map((a) => place(m, a)) })), lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
    const faces = b.faces.map((f) => ({ f, pieces: f.cells.map((p) => ({ loops: p.loops.map((l) => l.map((a) => place(m, a))), n: dirOf(m, p.n) })) }));
    const grow = (q: V3) => { for (let i = 0; i < 3; i++) { if (q[i] < lo[i]) lo[i] = q[i]; if (q[i] > hi[i]) hi[i] = q[i]; } };
    for (const e of edges) e.pts.forEach(grow);
    for (const f of faces) for (const p of f.pieces) for (const l of p.loops) l.forEach(grow);   // a ball has hardly any edges
    return { b, m, g, lo, hi, c: mul(add(lo, hi), 0.5), edges, faces };
  })));
  const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
  for (const q of items) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q.lo[i]); hi[i] = Math.max(hi[i], q.hi[i]); }
  return { items, whole, c: mul(add(lo, hi), 0.5), size: Math.max(1, len(sub(hi, lo))) };
}

/** 3D models of an order, or one opened from the device: turned with one finger, measured, taken apart. */
export function View3d({ ord, files, own, close, hasDrawing, openDrawing, children }: { ord: number; files: FileInfo[]; own: File | null; close: () => void; hasDrawing: (no: string) => boolean; openDrawing: (no: string) => void; children: ReactNode }) {
  const { t, ask, ix, full, tools, setTools } = useDetel(), [name, setName] = useState(files[0]?.name ?? ""), info = files.find((f) => f.name === name), [model, setModel] = useState<Model | null>(null), bodies = model?.bodies ?? null, [bad, setBad] = useState("");
  const [only, setOnly] = useState<number | null>(null), [sel, setSel] = useState<number | null>(null), [apart, setApart] = useState(false), [tool, setTool] = useState<"spin" | "meas">("spin"), [picks, setPicks] = useState<Pick3[]>([]);
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [cam, setCam] = useState<Cam>(ISO), fitNow = useRef(true), [quick, setQuick] = useState(false), rest = useRef(0);
  const down = useRef(new Map<number, P>()), ges = useRef<{ g: "tap" | "turn" | "two"; at: P; d?: number; pan?: boolean } | null>(null), zv = useRef<ZView | null>(null), ids = useRef<[number, number][]>([]), img = useRef(document.createElement("canvas"));
  useEffect(() => { if (files.length && !info) setName(files[0].name); }, [files, info]);
  useEffect(() => {
    let off = false;
    setModel(null); setBad(""); setOnly(null); setSel(null); setApart(false); setPicks([]); setTool("spin");
    if (!own && !info) return;
    const key = own ? `own|${own.name}|${own.size}|${own.lastModified}` : `${ord}|${name}|${info!.size}|${info!.at}`;
    modelOf(key, () => (own ? own.arrayBuffer() : orderFile(ord, name))).then((b) => { if (!off) { fitNow.current = true; setCam(ISO); setModel(b); } }).catch((e: unknown) => { if (!off) setBad(errorText(e)); });
    return () => { off = true; };
  }, [ord, name, own, info?.size, info?.at]);   // eslint-disable-line
  useEffect(() => { fitNow.current = true; setCam((c) => ({ ...c })); }, [full, tools]);
  const sc = useMemo(() => (bodies ? sceneOf(bodies, only) : null), [bodies, only]);
  useEffect(() => { const b = box.current!, r = new ResizeObserver(() => { setSize({ w: b.clientWidth, h: b.clientHeight }); fitNow.current = true; }); r.observe(b); return () => r.disconnect(); }, []);

  // ---- the picture ----
  const W = size.w, H = size.h, side = full && tools && W > 620 ? 22 * ui.u + 92 * ui.t : 62 * ui.u, over = full ? (files.length > 1 || only !== null || own ? 80 * ui.u + 52 * ui.t : 76 * ui.u) : 72 * ui.u, low = full ? 90 * ui.u : 28, midY = H / 2 + (over - low) / 2;   // what floats over the picture
  const off = useCallback((q: Item): V3 => (apart && sc?.whole ? mul(sub(q.c, sc.c), 0.7) : [0, 0, 0]), [apart, sc]);
  const view = useMemo(() => {
    if (!sc || !W || !H) return null;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), base = (Math.min(W - side, H - 50) * 0.92) / sc.size, s = base * cam.zoom, X = (W - side) / 2 + cam.ox, Y = midY + cam.oy, C = sc.c;
    return { cy, sy, cp, sp, s, base, pr: (p: V3, o: V3): V3 => { const x = p[0] + o[0] - C[0], y = p[1] + o[1] - C[1], z = p[2] + o[2] - C[2], y1 = sy * x + cy * y; return [X + (cy * x - sy * y) * s, Y - (sp * y1 + cp * z) * s, cp * y1 - sp * z]; } };
  }, [sc, cam, W, H, side, midY]);
  useEffect(() => {
    if (!sc || !view || !fitNow.current) return;
    fitNow.current = false;
    let a = 1e9, b = -1e9, e = 1e9, f = -1e9;
    for (const q of sc.items) { const o = off(q); for (let i = 0; i < 8; i++) { const p = [0, 1, 2].map((k) => (i >> k & 1 ? q.hi[k] : q.lo[k]) + o[k] - sc.c[k]) as V3, u = view.cy * p[0] - view.sy * p[1], v = -(view.sp * (view.sy * p[0] + view.cy * p[1]) + view.cp * p[2]); a = Math.min(a, u); b = Math.max(b, u); e = Math.min(e, v); f = Math.max(f, v); } }
    const s = Math.min((W - side - 50) / (b - a || 1), (H - over - low) / (f - e || 1));
    setCam((c) => ({ ...c, zoom: s / view.base, ox: (-(a + b) / 2) * s, oy: (-(e + f) / 2) * s }));
  });
  useEffect(() => {
    const c = cv.current!, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    if (!sc || !view || fitNow.current) return;
    const { cy, sy, cp, sp, pr } = view, z = (zv.current = newZView(W, H, quick ? Math.min(1, dpr * 0.6) : Math.max(1.5, dpr), zv.current)), eps = Math.max(0.02, sc.size * 2e-4), l: [number, number][] = [];
    sc.items.forEach((q, qi) => {
      const o = off(q), chosen = sc.whole && sel !== null, dim = chosen && sc.items[sel].g !== q.g, base = chosen && !dim ? [242, 190, 48] : dim ? [205, 212, 214] : q.b.color ?? (sc.whole ? TINT[q.g % TINT.length] : [190, 203, 209]);
      q.faces.forEach((f, fi) => {
        const col = picks.some((p) => p.q === qi && p.fi === fi) ? [226, 120, 190] : base;
        for (const p of f.pieces) {
          const n = p.n, x = cy * n[0] - sy * n[1], y = sy * n[0] + cy * n[1];
          if (quick && q.b.solid && cp * y - sp * n[2] > 0.05) continue;   // looks away: never seen
          const k = 0.42 + 0.58 * Math.abs(x * -0.29 + (cp * y - sp * n[2]) * -0.83 + (sp * y + cp * n[2]) * 0.48);
          fillPiece(z, p.loops.map((a) => a.map((v) => pr(v, o))), l.length, [col[0] * k, col[1] * k, col[2] * k]); l.push([qi, fi]);
        }
      });
    });
    ids.current = l;
    const im = img.current;
    if (im.width !== z.w || im.height !== z.h) { im.width = z.w; im.height = z.h; }
    im.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(z.rgba), z.w, z.h), 0, 0); g.drawImage(im, 0, 0, W, H);
    const A = new Path2D();
    for (const q of sc.items) { const o = off(q); for (const e of q.edges) traceSeen(z, e.pts.map((v) => pr(v, o)), eps, A, null); }
    g.lineJoin = g.lineCap = "round"; g.strokeStyle = "#2b3a40"; g.lineWidth = 1.1; g.stroke(A); g.strokeStyle = "#c2188f";
    for (const p of picks) if (p.m.kind === "point") { const a = pr(p.m.p, off(sc.items[p.q])); g.beginPath(); g.arc(a[0], a[1], 8, 0, 7); g.fillStyle = "#c2188f"; g.fill(); g.lineWidth = 2.5; g.strokeStyle = "#fff"; g.stroke(); g.strokeStyle = "#c2188f"; } else if (p.pts) { const o = off(sc.items[p.q]); g.lineWidth = 5; g.beginPath(); for (const l of p.pts) l.forEach((v, i) => { const a = pr(v, o); if (i) g.lineTo(a[0], a[1]); else g.moveTo(a[0], a[1]); }); g.stroke(); }
    if (picks.length === 2) { const [a, b] = picks.map((p) => pr(refPoint(p.m), off(sc.items[p.q]))); g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]); }
  }, [sc, view, sel, picks, off, quick, W, H]);
  // coarse while it moves, sharp when it rests
  const moving = () => { setQuick(true); clearTimeout(rest.current); rest.current = window.setTimeout(() => setQuick(false), 170); };
  const zoom = (q: P, f: number, to = q) => { moving(); setCam((c) => { const X = (W - side) / 2, Y = midY, z = Math.max(0.2, Math.min(c.zoom * f, 80)), k = z / c.zoom; return { ...c, zoom: z, ox: to[0] - X - (q[0] - X - c.ox) * k, oy: to[1] - Y - (q[1] - Y - c.oy) * k }; }); };

  // ---- fingers, pen, mouse ----
  const here = (e: { clientX: number; clientY: number }): P => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  /** what is under a point; when measuring, an edge near it comes first */
  const under = (q: P, reach: number): Pick3 | null => {
    const z = zv.current;
    if (!z || !sc || !view) return null;
    const deep = (x: number, y: number) => { const c = Math.floor(x * z.k), r = Math.floor(y * z.k); return c < 0 || r < 0 || c >= z.w || r >= z.h ? Infinity : z.z[r * z.w + c]; };
    if (tool === "meas") {
      let hole: { r: number; q: number; e: number; z: number } | null = null;
      // seen straight on, the front and the back edge of a plate lie on the same spot: of those as near to the finger, the one in front
      const near: { q: number; e: number; d: number; z: number }[] = [];
      const eps = Math.max(sc.size * 2e-5, 0.02, 0.3 / view.s), under0 = deep(q[0], q[1]);
      const circle = (qi: number, ei: number): Pick3 => { const it = sc.items[qi], e = it.edges[ei].e, a = e.arc!, l = e.ring ?? [ei]; return { q: qi, id: `e${l[0]}`, m: { kind: "circle", c: place(it.m, a.c), z: dirOf(it.m, a.z), r: a.r, full: !!e.ring }, pts: l.map((i) => it.edges[i].pts) }; };
      sc.items.forEach((it, qi) => { const o = off(it); it.edges.forEach((e, ei) => {
        let a: V3 | null = null, bd = reach, bz = 0, hit = false;
        // an edge that runs straight away from the eye is only a point: its corners belong to the edges beside it
        const ends = [e.pts[0], e.pts[e.pts.length - 1]].map((v) => view.pr(v, o)), deepOnly = !e.e.arc && far([ends[0][0], ends[0][1]], [ends[1][0], ends[1][1]]) < 3;
        if (!deepOnly) for (const v of e.pts) {
          const b = view.pr(v, o);
          if (a) {
            const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))), x = a[0] + dx * u, y = a[1] + dy * u, d = far(q, [x, y]);
            const zu = a[2] + (b[2] - a[2]) * u;
            if (d < bd && zu <= Math.max(...[[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].map(([i, j]) => deep(x + i, y + j))) + sc.size * 0.004) { bd = d; bz = zu; hit = true; }
          }
          a = b;
        }
        if (hit) near.push({ q: qi, e: ei, d: bd, z: bz });
        // inside of a whole circle, looking through it: the hole
        const ring = e.e.ring, arc = e.e.arc;
        if (!ring || !arc || ring[0] !== ei) return;
        const c = view.pr(place(it.m, arc.c), o);
        if (hole && (hole.r < arc.r - 1e-6 || (hole.r <= arc.r + 1e-6 && hole.z <= c[2]))) return;   // the smallest, and of its two ends the one in front
        const z0 = dirOf(it.m, arc.z), nx = view.cy * z0[0] - view.sy * z0[1], y1 = view.sy * z0[0] + view.cy * z0[1], ny = -(view.sp * y1 + view.cp * z0[2]), nz = view.cp * y1 - view.sp * z0[2];
        if (far(q, [c[0], c[1]]) > arc.r * view.s || Math.abs(nz) < 0.05) return;
        let odd = false;
        for (const j of ring) { const l = it.edges[j].pts.map((v) => view.pr(v, o)); for (let k = 1; k < l.length; k++) { const [xi, yi] = l[k], [xj, yj] = l[k - 1]; if (yi > q[1] !== yj > q[1] && q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi) odd = !odd; } }
        if (!odd) return;
        const plane = c[2] - ((q[0] - c[0]) * nx + (q[1] - c[1]) * ny) / view.s / nz;
        if (under0 > plane + Math.max(eps * 2, arc.r * 0.02) && e.pts.some((v) => { const p = view.pr(v, o); return seenAt(z, p[0], p[1], p[2], eps); })) hole = { r: arc.r, q: qi, e: ei, z: c[2] };
      }); });
      const least = Math.min(...near.map((x) => x.d)), best = near.filter((x) => x.d <= least + 1.5).sort((a, b) => a.z - b.z || a.d - b.d)[0];
      if (best) { const { q: qi, e: ei } = best, it = sc.items[qi], e = it.edges[ei];
        const A = e.pts[0], B = e.pts[e.pts.length - 1], o = off(it), arc = e.e.arc;
        // near an end of the edge: the corner itself; on a short edge only right at it
        if (!e.e.ring && len(sub(A, B)) > 1e-6) {
          const pa = view.pr(A, o), pb = view.pr(B, o), da = far(q, [pa[0], pa[1]]), db = far(q, [pb[0], pb[1]]);
          if (Math.min(da, db) < Math.min(reach * 0.75, far([pa[0], pa[1]], [pb[0], pb[1]]) * 0.25)) { const p = da < db ? A : B; return { q: qi, id: `p${p.map((v) => v.toFixed(3)).join()}`, m: { kind: "point", p } }; }
        }
        if (arc) return circle(qi, ei);
        if (e.e.line || e.pts.length === 2) return { q: qi, id: `e${ei}`, m: { kind: "line", a: A, b: B }, pts: [e.pts] };
      }
      if (hole) { const h = hole as { q: number; e: number }; return circle(h.q, h.e); }
    }
    const c = Math.floor(q[0] * z.k), r = Math.floor(q[1] * z.k);
    if (c < 0 || r < 0 || c >= z.w || r >= z.h || z.id[r * z.w + c] < 0) return null;
    const [qi, fi] = ids.current[z.id[r * z.w + c]], it = sc.items[qi], f = it.faces[fi];
    if (f.f.kind === "other") return tool === "meas" ? null : { q: qi, id: "", fi, m: { kind: "point", p: it.c } };   // a cone, a ball: nothing to measure, but the part can be chosen
    const o = place(it.m, f.f.o!), n = dirOf(it.m, f.f.n!);
    return { q: qi, id: `f${fi}`, fi, m: f.f.kind === "cyl" ? { kind: "cyl", c: o, d: n, r: f.f.r! } : { kind: "plane", o, n } };
  };
  const up = (e: React.PointerEvent) => {
    if (!down.current.delete(e.pointerId)) return;
    const g = ges.current;
    ges.current = g?.g === "two" && down.current.size ? { g: "turn", at: here(e) } : null;
    if (g?.g !== "tap" || e.type === "pointercancel") return;
    const k = kindOf(e.nativeEvent), p = under(g.at, k === "touch" ? 20 : k === "pen" ? 12 : 9);
    if (tool === "meas") { if (p) setPicks((l) => { const i = l.findIndex((o) => o.q === p.q && o.id === p.id); return i >= 0 ? l.filter((_, n) => n !== i) : l.length === 2 ? [p] : [...l, p]; }); }
    else if (sc?.whole) setSel(p && sel !== p.q ? p.q : null);
  };
  useOwnDrag(cv);
  useEffect(() => { const b = cv.current!, wheel = (e: WheelEvent) => { e.preventDefault(); zoom(here(e), Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015))); }; b.addEventListener("wheel", wheel, { passive: false }); return () => b.removeEventListener("wheel", wheel); });

  // ---- what was measured ----
  const f2 = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");
  const measured = (): ReactNode => {
    const [a, b] = picks.map((p) => p.m);
    const one = (m: MPick) => m.kind === "line" ? t("3.edge", { v: f2(len(sub(m.a, m.b))) }) : m.kind === "circle" ? (m.full ? t("3.circle", { v: f2(m.r * 2) }) : t("3.arc", { v: f2(m.r) })) : m.kind === "cyl" ? t("3.cyl", { v: f2(m.r), d: f2(m.r * 2) }) : m.kind === "point" ? t("3.corner") : t("3.plane");
    if (!a) return t("3.hint");
    if (!b) return `${one(a)} ${t("3.second")}`;
    const [first, ...rest] = relate(a, b), say = (x: Val) => (x.v === undefined ? t(x.k) : `${t(x.k)} ${f2(x.v)}${x.deg ? "°" : " mm"}`), d = delta(a, b);
    return <><b className="big">{say(first)}</b><small>{[...rest.map(say), ...(d ? [`ΔX ${f2(d[0])}  ΔY ${f2(d[1])}  ΔZ ${f2(d[2])}`] : [])].join(" · ")}</small></>;
  };
  const chosen = sc?.whole && sel !== null ? sc.items[sel] : null, one = sc && !sc.whole ? sc.items[0]?.b : null, isThin = one?.t;
  const groups = sc?.whole ? [...new Map(sc.items.map((q, i) => [q.g, i] as const).reverse())].reverse().map(([g, i]) => ({ g, i, b: sc.items[i].b, n: sc.items.filter((q) => q.g === g).length })) : [];
  const no = (b: B3) => partName(b.name).no, can = !!chosen && hasDrawing(no(chosen.b));
  const alone = (g: number) => { fitNow.current = true; setTool("spin"); setPicks([]); setOnly(g); setSel(null); setApart(false); };
  type Part = (typeof groups)[number];
  const about = ({ b, n }: Part) => [pcs(n), ix.find(b.name, null)?.d.name, b.t ? `${num(b.t)} mm` : "", b.bends?.length ? bendsN(b.bends.length) : ""].filter(Boolean).join(" · ");
  const part = useHold<Part>((x) => ask(x.b.name, about(x), [{ t: t("3.only"), icon: "cube", cls: "main", run: () => alone(x.g) }, ...(hasDrawing(no(x.b)) ? [{ t: t("openDrawing"), icon: "draw", run: () => openDrawing(no(x.b)) }] : [])]),
    (x) => { setTool("spin"); setPicks([]); setSel(chosen?.g === x.g ? null : x.i); });
  return (
    <>
      <nav id="tools" aria-label={t("tools")}>{full && !tools ? <button onClick={() => setTools(true)}><Icon n={tool === "meas" ? "dim" : "tool"} />{t(tool === "meas" ? "t.dim" : "tools")}</button> : <>{children}{sc && <><button aria-pressed={tool === "spin"} onClick={() => { setTool("spin"); setPicks([]); }}><Icon n="spin" />{t("3.turn")}</button><button aria-pressed={tool === "meas"} onClick={() => setTool("meas")}><Icon n="dim" />{t("t.dim")}</button>
        <button onClick={() => ask(t("3.view"), "", VIEWS.map(([k, yaw, pitch]) => ({ t: t(`v.${k}`), icon: "eye", run: () => { fitNow.current = true; setCam({ ...ISO, yaw, pitch }); } })))}><Icon n="eye" />{t("3.view")}</button>
        {sc.whole && <button aria-pressed={apart} onClick={() => { fitNow.current = true; setApart(!apart); setCam((c) => ({ ...c })); }}><Icon n="burst" />{t("3.apart")}</button>}</>}{full && <><hr /><button onClick={() => setTools(false)}><Icon n="go" />{t("fold")}</button></>}</>}</nav>
      <section id="stage" ref={box}>
        <canvas ref={cv} aria-hidden="true" onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => { const q = here(e); cv.current!.setPointerCapture(e.pointerId); down.current.set(e.pointerId, q); if (down.current.size === 2) { const [a, b] = [...down.current.values()]; ges.current = { g: "two", d: Math.max(20, far(a, b)), at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; } else if (down.current.size === 1) ges.current = { g: "tap", at: q, pan: e.button > 0 || e.shiftKey }; }}
          onPointerMove={(e) => {
            const o = down.current.get(e.pointerId), g = ges.current;
            if (!o || !g) return;
            const q = here(e); down.current.set(e.pointerId, q);
            if (g.g === "two") { const [a, b] = [...down.current.values()], d = Math.max(20, far(a, b)), m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; zoom(g.at, d / g.d!, m); ges.current = { ...g, d, at: m }; return; }
            if (g.g === "tap") { if (far(q, g.at) <= (kindOf(e.nativeEvent) === "mouse" ? 4 : 9)) return; ges.current = { ...g, g: "turn" }; }
            const dx = q[0] - o[0], dy = q[1] - o[1], pan = g.pan;
            moving(); setCam((c) => (pan ? { ...c, ox: c.ox + dx, oy: c.oy + dy } : { ...c, yaw: c.yaw + dx * 0.009, pitch: Math.max(-1.55, Math.min(1.55, c.pitch + dy * 0.009)) }));
          }} onPointerUp={up} onPointerCancel={up} />
        <ZoomButtons t={t} zoom={(f) => { if (f) zoom([(W - side) / 2, H / 2], f); else { fitNow.current = true; setCam((c) => ({ ...c })); } }} />
        <div id="src" className="in">{own && <button className="btn" onClick={close}><Icon n="x" />{t("closeFile")}</button>}{!own && files.length > 1 && <select aria-label={t("file")} value={name} onChange={(e) => setName(e.target.value)}>{files.map((f) => <option key={f.name}>{f.name}</option>)}</select>}
          {only !== null && bodies && <button className="btn" onClick={() => { fitNow.current = true; setOnly(null); setPicks([]); setSel(null); }}><Icon n="back" />{t("3.back")}</button>}</div>
        {(bad || !sc) && <p className="empty over">{bad || t("reading3d")}</p>}
      </section>
      {sc && <div id="strip">{sc.whole ? groups.map((x) => <button key={x.g} className="pc r hold" aria-pressed={chosen?.g === x.g} {...part(x)}><b>{x.b.name}</b><span>{about(x)}</span></button>)
        : one && <><div className="pc r"><b>{isThin ? t("3.thick", { v: num(one.t!) }) : one.name}</b><span>{isThin ? (one.bends ? (one.bends.length ? bendsN(one.bends.length) : t("3.noBends")) : t("3.bendsUnread")) : t("3.notSheet")}</span></div>{one.bends?.map((x, i) => <div key={i} className="pc r"><b>{i + 1}. {num(x.a)}° {t(x.up ? "3.up" : "3.down")}</b><span>{t("3.bend", { r: num(x.r), l: num(x.l, 0) })}</span></div>)}</>}</div>}
      <footer id="foot" className={tool !== "meas" && !chosen ? "idle" : undefined}>{tool === "meas" ? <><p role="status">{measured()}</p>{picks.length > 0 && <button className="btn" onClick={() => setPicks([])}>{t("clear")}</button>}</>
        : chosen ? <><p><b>{chosen.b.name}</b> {ix.find(chosen.b.name, null)?.d.name}</p><button className="btn" onClick={() => alone(chosen.g)}><Icon n="cube" />{t("3.only")}</button>{can && <button className="btn main" onClick={() => openDrawing(no(chosen.b))}><Icon n="draw" />{t("openDrawing")}</button>}</>
          : <p className="sm">{t("3.move")} {sc?.whole && t("3.tap")}{!!model?.failed.length && ` ${t("3.failed", { n: model.failed.length })}`}</p>}</footer>
    </>
  );
}
