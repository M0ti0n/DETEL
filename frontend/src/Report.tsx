import { useEffect, useRef, useState } from "react";
import type { Sheet } from "./api";
import { useDetel } from "./ctx";
import { lengthOf, type P2 } from "./draw/nc";
import type { Placed, Table } from "./draw/nest";
import { label, num, partName } from "./logic";

const colorNo = (n: number) => { const h = (n * 137.508) % 360; return { f: `hsl(${h.toFixed(1)} ${[62, 58, 70][n % 3]}% ${[68, 56, 76][n % 3]}%)`, s: `hsl(${h.toFixed(1)} 55% 28%)` }; };
const kg = (v: number) => num(v, v >= 100 ? 0 : 1);

/** The nest report of a sheet, laid out as GNEZDO prints it. The numbers come from the program and the layout; times are not in them, so they are not guessed. */
export function Report({ s, T, see }: { s: Sheet; T: Table; see: (no: string) => void }) {
  const { t, s: st, ix } = useDetel(), box = useRef<HTMLDivElement>(null), page = useRef<HTMLElement>(null), [z, setZ] = useState(1);
  const fit = () => Math.min(1.25, ((box.current?.clientWidth ?? 820) - 26) / 794);
  useEffect(() => { const b = box.current!, r = new ResizeObserver(() => setZ(fit())); r.observe(b); return () => r.disconnect(); }, []);
  useEffect(() => { box.current!.scrollTop = 0; }, [s.file]);
  // two fingers make it bigger
  useEffect(() => {
    const b = box.current!; let d = 0;
    const two = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const start = (e: TouchEvent) => { d = e.touches.length === 2 ? two(e) : 0; }, move = (e: TouchEvent) => { if (!d || e.touches.length !== 2) return; e.preventDefault(); const n = two(e), f = n / d; d = n; setZ((o) => Math.max(fit() * 0.6, Math.min(o * f, 5))); };
    b.addEventListener("touchstart", start, { passive: true }); b.addEventListener("touchmove", move, { passive: false });
    return () => { b.removeEventListener("touchstart", start); b.removeEventListener("touchmove", move); };
  }, []);

  const m = st.machines.find((x) => x.id === s.m)!, sib = st.sheets.filter((x) => x.m === s.m && x.job === s.job).sort((a, b) => a.no - b.no), names = [...new Set(sib.flatMap((x) => x.parts.map((p) => p.name)))];
  const { w, h, nc } = T, A = w * h, rho = /\bAL/i.test(s.mat) ? 2.7 : /INOX|\bSS\b|STAINLESS/i.test(s.mat) ? 7.9 : 7.85, mass = (a: number) => (s.t ? kg((a * s.t * rho) / 1e6) : "—");
  const by = new Map<string, Placed[]>();
  for (const p of T.placed) by.set(p.name, [...(by.get(p.name) ?? []), p]);
  const G = [...by].map(([name, l]) => ({ name, l, no: name ? names.indexOf(name) + 1 : 0 })).sort((a, b) => a.no - b.no);
  const cx = Math.min(w, Math.max(0, ...T.placed.map((p) => p.box[2]))), top = T.placed.length ? Math.max(0, Math.min(...T.placed.map((p) => p.box[1]))) : h, cy = h - top, used = T.placed.reduce((a, p) => a + p.area, 0);
  const sx = w - cx >= 50 ? (w - cx) * h : 0, sy = h - cy >= 50 ? cx * (h - cy) : 0, rem = T.placed.length ? sx + sy : 0;
  let fast = 0, at: P2 = [0, nc.h];
  for (const c of nc.cuts) { fast += Math.hypot(c.pts[0][0] - at[0], c.pts[0][1] - at[1]); at = c.pts[c.pts.length - 1]; }
  const cuts = nc.cuts.filter((c) => c.kind !== "mark"), k = Math.min(688 / w, 400 / h), W = w * k, H = h * k, step = [50, 100, 200, 250, 500, 1000].find((d) => d * k >= 40) ?? 1000, ticks = (n: number) => Array.from({ length: Math.floor(n / step) + 1 }, (_, i) => i * step);
  const box_ = (l: string, v: string | number, c = "") => <div key={l} className={c}><span className="k">{l}</span><b>{v}</b></div>;
  return (
    <div id="rep" ref={box} tabIndex={0} aria-label={t("src.rep")}>
      <article className="rp" ref={page} style={{ zoom: z }}>
        <header className="rp-h">{box_(t("rp.machine"), m.name)}{box_(t("rp.job"), label(s.file), "b")}{box_(t("rp.sheet"), `${s.no} / ${Math.max(new Set(sib.filter((x) => !x.one).map((x) => x.no)).size, s.no)}`, "b p")}{box_(t("rp.at"), new Date(s.at).toLocaleString("sl-SI", { dateStyle: "medium", timeStyle: "short" }))}{box_(t("rp.times"), s.times)}{box_(t("rp.program"), s.file)}</header>
        <div className="rp-g">{[box_(t("rp.mat"), s.mat || "—"), box_(t("rp.size"), `${num(w, 0)} × ${num(h, 0)}`), box_(t("rp.pcs"), T.placed.length || "—"), box_(t("rp.t"), s.t ? `${num(s.t)} mm` : "—"), box_(t("rp.used"), T.placed.length ? `${Math.round(cx)} × ${Math.round(cy)}` : "—"), box_(t("rp.pierces"), cuts.length),
          box_(t("rp.len"), `${num(cuts.reduce((a, c) => a + lengthOf(c.pts), 0) / 1000)} m`), box_(t("rp.fast"), `${num(fast / 1000)} m`), box_(t("rp.marks"), nc.cuts.length - cuts.length),
          box_(t("rp.kgSheet"), mass(A)), box_(t("rp.kgParts"), mass(used)), box_(t("rp.kgWaste"), mass(Math.max(0, A - rem - used))), box_(t("rp.kgRest"), mass(rem)), box_(t("rp.rest"), `${num((100 * rem) / A, 0)} %`), box_(t("rp.yield"), `${num((100 * used) / Math.max(1, A - rem), 0)} %`)]}</div>
        <svg className="sh" viewBox={`-36 -6 ${Math.max(726, W + 42)} ${H + 34}`} role="img" aria-label={label(s.file)}><g transform={`translate(${(688 - W) / 2})`}>
          <rect width={W} height={H} fill="#eef3f2" stroke="#6b7d83" />
          <g transform={`scale(${k})`}>{G.map((g) => { const c = colorNo(g.no); return g.l.map((p, i) => <path key={g.name + i} transform={`matrix(${p.at.join(" ")})`} d={p.d} fill={c.f} stroke={c.s} strokeWidth={0.9 / k} fillRule="evenodd" />); })}
            {!G.length && nc.cuts.map((c, i) => <polyline key={i} points={c.pts.map((p) => p.join()).join(" ")} fill="none" stroke="#1b2a30" strokeWidth={0.9 / k} />)}
            {nc.cuts.filter((c) => c.kind === "rest").map((c, i) => <polyline key={i} points={c.pts.map((p) => p.join()).join(" ")} fill="none" stroke="#c2412d" strokeWidth={1.6 / k} strokeDasharray={`${8 / k} ${5 / k}`} />)}</g>
          {G.filter((g) => g.no).flatMap((g) => g.l.map((p, i) => { const a = Math.min(p.box[2] - p.box[0], p.box[3] - p.box[1]) * k; return a < 7 ? null : <text key={g.name + i} className="no" style={{ fontSize: Math.min(17, a * 0.8) }} x={((p.box[0] + p.box[2]) / 2) * k} y={((p.box[1] + p.box[3]) / 2) * k + Math.min(17, a * 0.8) * 0.35}>{g.no}</text>; }))}
          <g className="ru"><line y1={H + 6} x2={W} y2={H + 6} />{ticks(w).map((d) => <g key={d}><line x1={d * k} y1={H + 3} x2={d * k} y2={H + 10} /><text x={d * k} y={H + 21}>{d}</text></g>)}<line x1={-6} x2={-6} y2={H} />{ticks(h).map((d) => <g key={d}><line x1={-10} x2={-3} y1={H - d * k} y2={H - d * k} /><text x={-12} y={H - d * k + 3} style={{ textAnchor: "end" }}>{d}</text></g>)}</g></g></svg>
        <table><thead><tr><th>ID</th><th>{t("rp.part")}</th><th className="n">{t("rp.n")}</th><th className="n">{t("rp.kg")}</th><th /></tr></thead><tbody>{G.map((g) => {
          const c = colorNo(g.no), q = g.l[0], x = ix.find(g.name, q.order), o = ix.number(q.order) ?? x?.order.number, text = <><b>{[o, g.name || t("rp.noName")].filter(Boolean).join(" / ")}</b><span>{[x?.d.name, `${num(q.w)} × ${num(q.h)}`].filter(Boolean).join(" · ")}</span></>;
          return <tr key={g.name}><td className="id"><i style={{ background: c.f, borderColor: c.s }} />{g.no || "?"}</td><td>{x ? <button onClick={() => see(partName(g.name).no)}>{text}</button> : <div className="nb">{text}</div>}</td><td className="n"><b>{g.l.length}</b></td><td className="n">{s.t ? num((q.area * s.t * rho) / 1e6, 2) : "—"}</td>
            <td><svg viewBox={`${-q.w * 0.03} ${-q.h * 0.03} ${q.w * 1.06} ${q.h * 1.06}`}><path d={q.d} fillRule="evenodd" vectorEffect="non-scaling-stroke" /></svg></td></tr>; })}</tbody></table>
        {!T.placed.length && s.parts.length > 0 && <p>{t("rp.unread")} {s.parts.map((p) => `${p.name} (${p.n})`).join(", ")}</p>}
      </article>
    </div>
  );
}
