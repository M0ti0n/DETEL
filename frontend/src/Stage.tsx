import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useDetel } from "./ctx";
import { kindOf, ui } from "./device";
import { useOwnDrag } from "./hold";
import { Icon } from "./icons";

/** s: pixels for 1 mm; x, y: where the sheet's corner is on the screen */
export interface At { s: number; x: number; y: number }
type P = [number, number];
const far = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** A color of the theme, for drawing on a canvas. */
export function useColor() {
  const probe = useRef<HTMLElement | null>(null);
  return useCallback((name: string) => {
    if (!probe.current?.isConnected) { probe.current = document.createElement("i"); probe.current.hidden = true; document.body.append(probe.current); }
    probe.current.style.color = `var(--${name})`;
    return getComputedStyle(probe.current).color;
  }, []);
}

/** A picture that fingers, a pen or the mouse move and zoom. id: another one starts fitted to the screen. */
export function Stage({ id, w, h, paint, tap, rows, code, children }: { /** how high the buttons over it are now [px] */ rows: number; /** the program is shown over a part of it */ code?: boolean; id: string; w: number; h: number; paint: (g: CanvasRenderingContext2D, v: At) => void; tap: (mm: P) => void; children?: ReactNode }) {
  const { t, full } = useDetel(), box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [v, setV] = useState<At | null>(null);
  const down = useRef(new Map<number, P>()), ges = useRef<{ g: "tap" | "pan" | "two"; at: P; d?: number } | null>(null);
  const under = full ? 84 * ui.u : 0, low = size.w < 600 || (size.w < 800 && size.h > size.w), beside = code && !low ? Math.min(330, size.w * 0.6) : 0, below = code && low ? (size.h - under) * 0.45 : 0, top = (full ? 28 * ui.u + 52 * ui.t : 15 * ui.u) + (rows || 49 * ui.u), room = size.h - top - under - below, small = room < 150 * ui.u, flat = room < 255 * ui.u, side = beside + (flat ? 0 : 62 * ui.u), foot = under + below + (flat && !(small && code) ? 60 * ui.u : 0);   // little height: the zoom buttons in a row below the sheet   // what floats over the picture
  const fitted = useCallback((): At | null => { if (!size.w || !w || !h) return null; const s = Math.min(Math.max(40, size.w - 20 - side) / w, Math.max(40, size.h - 20 - top - foot) / h); return { s, x: (size.w - side - w * s) / 2, y: top + (size.h - top - foot - h * s) / 2 }; }, [size, w, h, side, top, foot]);
  useEffect(() => { const b = box.current!, r = new ResizeObserver(() => setSize({ w: b.clientWidth, h: b.clientHeight })); r.observe(b); return () => r.disconnect(); }, []);
  useEffect(() => setV(fitted()), [id, fitted]);
  useEffect(() => {
    const c = cv.current!, dpr = Math.min(2, window.devicePixelRatio || 1), r = requestAnimationFrame(() => {
      if (c.width !== Math.round(size.w * dpr) || c.height !== Math.round(size.h * dpr)) { c.width = Math.round(size.w * dpr); c.height = Math.round(size.h * dpr); }
      const g = c.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, size.w, size.h);
      if (v) { g.save(); g.translate(v.x, v.y); g.scale(v.s, v.s); paint(g, v); g.restore(); }
    });
    return () => cancelAnimationFrame(r);
  });
  const zoom = (at: P, f: number, to = at) => setV((o) => { const l = fitted(); if (!o || !l) return o; const s = Math.max(l.s * 0.6, Math.min(o.s * f, l.s * 60)), k = s / o.s; return { s, x: to[0] - (at[0] - o.x) * k, y: to[1] - (at[1] - o.y) * k }; });
  const here = (e: { clientX: number; clientY: number }): P => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const mid = (): P => [(size.w - side) / 2, (size.h + top - foot) / 2];
  useOwnDrag(cv);
  useEffect(() => {
    const b = cv.current!, wheel = (e: WheelEvent) => { e.preventDefault(); zoom(here(e), Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015))); };
    b.addEventListener("wheel", wheel, { passive: false });
    return () => b.removeEventListener("wheel", wheel);
  });
  const up = (e: React.PointerEvent) => {
    if (!down.current.delete(e.pointerId)) return;
    const g = ges.current;
    ges.current = g?.g === "two" && down.current.size ? { g: "pan", at: [...down.current.values()][0] } : null;
    if (g?.g === "tap" && e.type === "pointerup" && v) tap([(g.at[0] - v.x) / v.s, (g.at[1] - v.y) / v.s]);
  };
  return (
    <section id="stage" ref={box} className={code && low ? "low" : undefined} style={{ "--code": `${beside}px`, "--low": `${below}px`, "--under": `${under}px`, "--up": `${below + (code || flat ? under : 0)}px` } as React.CSSProperties}>
      <canvas ref={cv} aria-hidden="true"
        onPointerDown={(e) => {
          const q = here(e); cv.current!.setPointerCapture(e.pointerId); down.current.set(e.pointerId, q);
          if (down.current.size === 2) { const [a, b] = [...down.current.values()]; ges.current = { g: "two", d: Math.max(20, far(a, b)), at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; } else if (down.current.size === 1) ges.current = { g: "tap", at: q };
        }}
        onPointerMove={(e) => {
          const o = down.current.get(e.pointerId), g = ges.current;
          if (!o || !g) return;
          const q = here(e); down.current.set(e.pointerId, q);
          if (g.g === "two") { const [a, b] = [...down.current.values()], d = Math.max(20, far(a, b)), m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; zoom(g.at, d / g.d!, m); ges.current = { g: "two", d, at: m }; return; }
          if (g.g === "tap") { if (far(q, g.at) <= (kindOf(e.nativeEvent) === "mouse" ? 4 : 10)) return; ges.current = { g: "pan", at: q }; setV((x) => x && { ...x, x: x.x + q[0] - g.at[0], y: x.y + q[1] - g.at[1] }); return; }
          setV((x) => x && { ...x, x: x.x + q[0] - o[0], y: x.y + q[1] - o[1] });
        }}
        onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} />
      {!(small && code) && <ZoomButtons flat={flat} zoom={(f) => (f ? zoom(mid(), f) : setV(fitted()))} t={t} />}
      {children}
    </section>
  );
}

/** in and out of the whole screen */
export function FullButton({ cls }: { cls?: string }) { const { t, full, setFull } = useDetel(); return <button className={cls} data-a="full" aria-label={t(full ? "unfull" : "full")} title={t(full ? "unfull" : "full")} onClick={() => setFull(!full)}><Icon n={full ? "unfull" : "full"} /></button>; }

export const ZoomButtons = ({ zoom, t, flat }: { flat?: boolean; zoom: (f: number) => void; t: ReturnType<typeof useDetel>["t"] }) => (
  <div id="zoom" className={flat ? "flat" : undefined}><FullButton cls="btn sq" /><button className="btn sq" aria-label={t("zoomIn")} onClick={() => zoom(1.5)}>+</button><button className="btn sq" aria-label={t("zoomOut")} onClick={() => zoom(1 / 1.5)}>−</button><button className="btn sq" aria-label={t("fit")} onClick={() => zoom(0)}><Icon n="fit" /></button></div>
);
