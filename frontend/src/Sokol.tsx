import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { api } from "./api";
import { errorText, useDetel } from "./ctx";
import type { FileInfo } from "./draw/sheet";
import { Icon } from "./icons";
import { when } from "./logic";
import { Viewer } from "./Viewer";

/** One file SOKOL knows. f, p: its folder in SOKOL and the path in it; can: DETEL's server has that folder too, so it can be opened here. */
export interface Found { f: string; p: string; share: string; size: number; at: string; can: boolean }
interface Answer { found: number; listing: boolean; many: boolean; items: Found[] }
const KINDS = ["", "dwg", "dxf", "pdf"] as const;
/** What stays while somebody looks at a machine in between: the words, the kind, what was found, the opened file. */
export interface SokolUi { q: string; kind: (typeof KINDS)[number]; r: Answer | null; bad: string; at: Found | null }
export const SOKOL: SokolUi = { q: "", kind: "", r: null, bad: "", at: null };

const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1), dirOf = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf("/"))), same = (a: Found | null, b: Found) => a?.f === b.f && a.p === b.p;
const place = (x: Found, many: boolean) => [many || !x.p.includes("/") ? x.f : "", ...dirOf(x.p).split("/")].filter(Boolean).join(" / ");
const sizeText = (n: number) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1048576).toFixed(1).replace(".", ",")} MB`);
const HOLD = 500;

/** The left side: search over the whole file server. A file is opened from the window that a long press, a right click or a tap brings. */
export function SokolList({ ui, set, opened }: { ui: SokolUi; set: (u: Partial<SokolUi>) => void; opened: () => void }) {
  const { t, open, close } = useDetel(), [wake, setWake] = useState(0), held = useRef({ h: 0, x: 0, y: 0, done: false });
  useEffect(() => { const f = () => { if (!document.hidden) setWake((n) => n + 1); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, []);
  useEffect(() => {
    let off = false;
    const h = setTimeout(() => { api<Answer>("POST", "/sokol/search", { q: ui.q, kind: ui.kind }).then((r) => { if (!off) set({ r, bad: "" }); }).catch((e: unknown) => { if (!off) set({ r: null, bad: errorText(e) }); }); }, ui.q ? 250 : 0);
    return () => { off = true; clearTimeout(h); };
  }, [ui.q, ui.kind, wake]);   // eslint-disable-line
  useEffect(() => () => clearTimeout(held.current.h), []);

  const menu = (x: Found) => open(
    <><h2>{nameOf(x.p)}</h2><p className="path">{x.share ? `${x.share}\\${dirOf(x.p).replaceAll("/", "\\")}` : place(x, true)}</p><p className="sm">{when(x.at)} · {sizeText(x.size)}</p>
      {!x.can && <p>{t("sokolCannot")}</p>}
      <button className="btn main" disabled={!x.can} onClick={() => { close(); set({ at: x }); opened(); }}><Icon n="draw" />{t("openIt")}</button><button className="btn" onClick={close}>{t("cancel")}</button></>);
  const press = (x: Found) => ({
    onPointerDown: (e: PointerEvent) => { const c = held.current; clearTimeout(c.h); c.done = false; c.x = e.clientX; c.y = e.clientY; if (e.button === 0) c.h = window.setTimeout(() => { c.done = true; menu(x); }, HOLD); },
    onPointerMove: (e: PointerEvent) => { const c = held.current; if (Math.hypot(e.clientX - c.x, e.clientY - c.y) > 12) clearTimeout(c.h); },   // the list is being moved
    onPointerUp: () => clearTimeout(held.current.h), onPointerCancel: () => clearTimeout(held.current.h), onPointerLeave: () => clearTimeout(held.current.h),
    // a right click; on Android also what a long press makes, about when the clock above does
    onContextMenu: (e: MouseEvent) => { e.preventDefault(); const c = held.current; clearTimeout(c.h); if (!c.done) { c.done = true; menu(x); } },
    onClick: () => { const c = held.current; clearTimeout(c.h); if (c.done) { c.done = false; return; } menu(x); },
  });
  const r = ui.r;
  return (
    <>
      <div className="srch"><Icon n="find" /><input type="search" enterKeyHint="search" autoComplete="off" aria-label={t("search")} placeholder={t("ph.sokol")} maxLength={300} value={ui.q} onChange={(e) => set({ q: e.target.value })} />{ui.q && <button aria-label={t("clearSearch")} onClick={() => set({ q: "" })}><Icon n="x" /></button>}</div>
      <div className="seg" role="group" aria-label={t("fileKind")}>{KINDS.map((k) => <button key={k} aria-pressed={ui.kind === k} onClick={() => set({ kind: k })}>{k ? k.toUpperCase() : t("allKinds")}</button>)}</div>
      {ui.bad && <p className="empty">{ui.bad}</p>}
      {!ui.bad && !r && <p className="empty">{t("searching")}</p>}
      {r && <>
        {r.items.length > 0 && <p className="job">{t(ui.q.trim() ? "foundN" : "newestFiles", { n: r.found })}{r.found > r.items.length && ui.q.trim() && <span>{t("shownN", { n: r.items.length })}</span>}</p>}
        {r.listing && <p className="sm">{t("sokolListing")}</p>}
        {r.items.map((x) => <button key={`${x.f}/${x.p}`} className={`dr fil${x.can ? "" : " far"}`} aria-haspopup="dialog" aria-current={same(ui.at, x)} {...press(x)}><b>{nameOf(x.p)}</b><span>{place(x, r.many)}<br />{when(x.at)}</span><em className="pill">{nameOf(x.p).split(".").pop()!.toUpperCase()}</em></button>)}
        {!r.items.length && <p className="empty">{t("noMatch")}</p>}
      </>}
    </>
  );
}

/** The found file in the same canvas, with the same tools, as the drawings at the press brake. It belongs to no job: nothing can be confirmed here, and its measures are not saved. */
export function SokolView({ ui, set, menu, busy }: { ui: SokolUi; set: (u: Partial<SokolUi>) => void; menu: ReactNode; busy: boolean }) {
  const { t } = useDetel(), x = ui.at, list = (ui.r?.items ?? []).filter((y) => y.can), i = x ? list.findIndex((y) => same(x, y)) : -1;
  if (!x) return <><header id="head">{menu}<div className="t"><h2>SOKOL</h2></div></header><section id="stage"><div id="no3"><h2>{t("sokolFind")}</h2><p>{t("sokolHow")}</p></div></section></>;
  const step = (k: 1 | -1) => { const n = list[i + k]; if (i >= 0 && n) set({ at: n }); }, name = nameOf(x.p);
  const info: FileInfo = { name: x.p, kind: /\.pdf$/i.test(name) ? "pdf" : "cad", size: x.size, at: x.at, marks: 0 };
  return (
    <>
      <header id="head">{menu}
        <button className="btn sq" aria-label={t("prevDrawing")} disabled={i <= 0} onClick={() => step(-1)}><Icon n="back" /></button>
        <div className="t"><h2>{name}</h2><p className="sm">{[place(x, !!ui.r?.many), when(x.at)].join(" · ")}</p></div>
        {i >= 0 && list.length > 1 && <span className="sm">{i + 1} / {list.length}</span>}
        <button className="btn sq" data-a="next" aria-label={t("nextDrawing")} disabled={i < 0 || i >= list.length - 1} onClick={() => step(1)}><Icon n="go" /></button>
        <span className="gap" />
      </header>
      <Viewer key={`${x.f}/${x.p}`} ord={x.f} files={[info]} name={x.p} setName={() => {}} busy={busy} swipe={step} />
    </>
  );
}
