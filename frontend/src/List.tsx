import { useMemo, useState } from "react";
import type { Machine, Order, Plate } from "./api";
import { bentOf } from "./Bend";
import { useDetel } from "./ctx";
import { Icon, KIND_ICON } from "./icons";
import { cutOnes, groups, label, norm, num, partName, pcs, pieces, queue, steel, when, type Mode } from "./logic";
import { StatePill } from "./Cut";
import { madeKey, MatPick, NoneOf, picked } from "./Mat";
import type { Ui } from "./main";
import { drawingOf, type OrderFiles } from "./Drawing";

/** The left side: the search every machine has, and below it the sheets, or the drawings by order and sklop. Only text, no pictures. */
const SORTS = ["order", "t", "mat"] as const;
export function Search({ m, ui, set }: { m: Machine; ui: Ui; set: (u: Partial<Ui>) => void }) {
  const { t } = useDetel(), bend = m.kind === "bend", modes: Mode[] = bend ? ["all", "part", "order"] : ["job", "part", "order", "mat"];
  return (
    <>
      <div className="srch"><Icon n="find" /><input type="search" enterKeyHint="search" autoComplete="off" aria-label={t("search")} placeholder={t(bend && ui.sort !== "order" ? "ph.b.t" : bend ? `ph.b.${ui.mode as "all"}` : `ph.${ui.mode as "job"}`)} value={ui.q} onChange={(e) => set({ q: e.target.value, pick: null, glow: null, see: null })} />{ui.q && <button aria-label={t("clearSearch")} onClick={() => set({ q: "", pick: null, glow: null })}><Icon n="x" /></button>}</div>
      {bend && <div className="seg" role="group" aria-label={t("sortBy")}>{SORTS.map((k) => <button key={k} aria-pressed={ui.sort === k} onClick={() => set({ sort: k, sel: [], key: "" })}>{t(`sort.${k}`)}</button>)}</div>}
      {(!bend || ui.sort === "order") && <div className="seg" role="group" aria-label={t("searchBy")}>{modes.map((k) => <button key={k} aria-pressed={ui.mode === k} onClick={() => set({ mode: k, pick: null, glow: null, see: null })}>{t(bend && k === "part" ? "by.drawing" : `by.${k}`)}</button>)}</div>}
    </>
  );
}

const useShown = (m: Machine, ui: Ui) => {
  const { s, ix } = useDetel();
  return useMemo(() => {
    const wait = queue(s, m.id).flatMap((j) => j.sheets), done = cutOnes(s, m.id);
    // a search looks through those that wait and those that are cut
    const all = ui.tab === "bad" && !ui.q ? [] : groups({ s, ix, m: m.id, mode: ui.mode, q: ui.q, list: norm(ui.q) ? [...wait, ...done] : ui.tab === "done" ? done : wait });
    if (ui.mode !== "mat") return { wait, done, groups: all, made: [] };
    const made = all.flatMap((g) => g.rows.map((r) => r.s)), on = new Set(picked(made, ui).map(madeKey));
    return { wait, done, groups: all.filter((g) => on.has(g.key)), made };
  }, [s, ix, m, ui.mode, ui.q, ui.tab, ui.mat, ui.thick]);
};
export const useSheets = useShown;

export function SheetList({ m, ui, set, choose, goTo }: { m: Machine; ui: Ui; set: (u: Partial<Ui>) => void; choose: (file: string, u: Partial<Ui>) => void; goTo: (m: number, u: Partial<Ui>) => void }) {
  const { t, s, ix, act, ask, can } = useDetel(), { wait, done, groups: G, made } = useShown(m, ui), bad = s.scrap.filter((r) => r.m === m.id), q = norm(ui.q);
  const [most, setMost] = useState(60);
  const badOne = (id: number) => {
    const r = bad.find((x) => x.id === id)!, no = partName(r.name).no, on = s.sheets.find((x) => x.m === r.m && x.file === r.file), from = on?.one ? s.sheets.find((x) => x.m === r.m && x.file === on.one) : on;
    ask(`${no}, ${pcs(r.n)}`, `${r.why}. ${label(r.file)}. ${t("reportedBy", { n: r.by, d: when(r.at) })}`, [
      ...(on ? [{ t: t("showSheet"), icon: KIND_ICON[m.kind], run: () => choose(r.file, { pick: no, see: null }) }, ...(m.can.includes("one") && can && from && !from.gone ? [{ t: t("oneMake"), icon: "one", run: () => choose(from.file, { pick: no, see: null, src: "nc" }) }] : [])] : []), ...(ix.find(r.name, null) ? [{ t: t("openDrawing"), icon: "draw", run: () => choose(r.file, { pick: no, see: no }) }] : []),
      ...(can ? [{ t: t("recut"), icon: "ok", run: () => void act("scrap.close", { id }, t("recutDone", { p: no })) }, { t: t("withdraw"), icon: "x", run: () => void act("scrap.delete", { id }, t("withdrawn")) }] : [])]);
  };
  const other = () => (["job", "part", "order", "mat"] as Mode[]).filter((k) => k !== ui.mode).map((k) => ({ k, n: groups({ s, ix, m: m.id, mode: k, q: ui.q, list: [...wait, ...done] }).length })).filter((x) => x.n);
  const elsewhere = () => s.machines.filter((x) => x.see && x.id !== m.id && x.kind !== "bend" && groups({ s, ix, m: x.id, mode: ui.mode, q: ui.q, list: s.sheets.filter((y) => y.m === x.id) }).length);
  return (
    <>
      {!q && <div className="seg" role="group" aria-label={t("sheets")}><button aria-pressed={ui.tab === "wait"} onClick={() => set({ tab: "wait", pick: null, glow: null, see: null })}>{t("tab.wait", { n: wait.length })}</button><button aria-pressed={ui.tab === "done"} onClick={() => set({ tab: "done", pick: null, glow: null, see: null })}>{t("tab.done", { n: done.length })}</button><button aria-pressed={ui.tab === "bad"} onClick={() => set({ tab: "bad", pick: null, glow: null, see: null })}>{t("tab.bad", { n: bad.reduce((a, r) => a + r.n, 0) })}</button></div>}
      {ui.mode === "mat" && (ui.tab !== "bad" || !!q) && <MatPick l={made} ui={ui} set={set} />}
      {m.error && <p className={m.error === "folderAway" ? "note_ bad" : "note_"}>{t(m.error === "folderAway" ? "folderAway" : "noFolderSet")}</p>}
      {ui.tab === "bad" && !q ? <><h2>{t("toRecut")}</h2>{bad.map((r) => <button key={r.id} className="dr" onClick={() => badOne(r.id)}><b>{partName(r.name).no}</b><span>{r.why}, {label(r.file)}</span><em className="pill bad">{pcs(r.n)}</em></button>)}{!bad.length && <p className="empty">{t("noBad")}</p>}</>
        : <>{G.slice(0, most).map((g) => <div key={g.key}><p className="job">{g.title}<span>{g.sub}</span></p><div className="gr">{g.rows.map((r) => { const x = r.s, on = x.file === ui.file && (!r.part || ui.pick === r.part) && (!r.order || ui.glow === r.order); return (
          <button key={x.file} className="jr" aria-current={on} onClick={() => choose(x.file, { pick: r.part ?? null, glow: r.order ?? null, see: null })}><b>{label(x.file)}</b>{ui.mode === "mat" && x.mat.toUpperCase() !== steel(x.mat) && <span className="sm">{x.mat}</span>}{x.turns.length > 0 && x.state !== "cut" && !x.gone && <span className={`pill rt${x.turns.every((y) => y.ok) ? "" : " run"}`} title={t("turnHas")}><Icon n="rot" />{x.turns.map((y) => `${y.deg}°`).join(" ")}</span>}<span className="sm">{x.one && x.parts[0] && ui.mode !== "part" ? `${partName(x.parts[0].name).no} ${partName(x.parts[0].name).pos}` : r.n ? pcs(r.n) : x.times > 1 ? t("aOfB", { a: x.done, b: x.times }) : ""}</span><span>{x.state === "wait" && x.step === null && !q ? "" : x.state === "cut" && !q ? <span className="sm">{when(x.when!)}</span> : <StatePill s={x} />}</span></button>); })}</div></div>)}
          {G.length > most && <button className="btn chk" onClick={() => setMost(most + 100)}>{t("showMore", { n: G.length - most })}</button>}
          {!G.length && (made.length ? <NoneOf ui={ui} set={set} /> : q ? <><p className="empty">{t("noMatch")}</p>{other().map(({ k }) => <button key={k} className="btn chk" onClick={() => set({ mode: k })}>{t("foundBy", { k: t(`by.${k}`) })}</button>)}{elsewhere().map((x) => <button key={x.id} className="btn chk" onClick={() => goTo(x.id, { q: ui.q, mode: ui.mode, pick: null, glow: null, see: null })}><Icon n={KIND_ICON[x.kind]} />{t("foundAt", { m: x.name })}</button>)}</> : !m.error && <p className="empty">{t(ui.tab === "done" ? "noneCut" : "noneWait")}</p>)}</>}
    </>
  );
}

/** What the press brake shows: the drawings of an order by sklop, or those that answer the search. */
export function shownDrawings(o: Order[], ui: Ui): { order: Order; sklop: string; list: Order["sklopi"] extends infer S ? NonNullable<S> extends { drawings: infer D }[] ? D : never : never }[] {
  const q = norm(ui.q), res = [];
  for (const x of q ? o : o.filter((y) => y.id === ui.ord)) for (const k of x.sklopi ?? []) {
    const by = ui.mode, whole = q && ((by !== "part" && norm(`${x.number}${x.name} ${x.offer}`).includes(q)) || (by === "all" && norm(k.name).includes(q)));
    const l = k.drawings.filter((d) => (!ui.plate || d.sheet) && (!q || whole || (by !== "order" && norm(d.no + d.name).includes(q))));
    if (l.length || (!q && !ui.plate)) res.push({ order: x, sklop: k.name, list: l });
  }
  return res;
}
export function OrderList({ orders, ui, set, openDrawing, chooseOrder, files, plates }: { plates: Plate[] | null; orders: Order[]; ui: Ui; set: (u: Partial<Ui>) => void; openDrawing: (o: Order, no: string) => void; chooseOrder: (id: number) => void; files: OrderFiles | null }) {
  const { t, s } = useDetel(), q = norm(ui.q), o = orders.find((x) => x.id === ui.ord), G = useMemo(() => shownDrawings(orders, ui), [orders, ui.q, ui.mode, ui.ord, ui.plate]), [most, setMost] = useState(150);   // eslint-disable-line
  if (!s.kos) return <p className="empty">{t("kosNotYet")}</p>;
  if (!orders.length) return <p className="empty">{t("readingKos")}</p>;
  if (ui.mode === "order" && !q) return <><h2>{t("chooseOrder")}</h2>{orders.map((x) => <button key={x.id} className="dr" aria-current={x.id === ui.ord} onClick={() => chooseOrder(x.id)}><b>{x.number}</b><span>{[x.offer, x.name].filter(Boolean).join(" · ")}</span></button>)}</>;
  const row = (x: Order, d: { no: string; name: string; qty: number; parent: string }, sk: string) => { const p = pieces(s, d.no), b = bentOf(plates, x.id, d.no), is3 = x === o && !!files?.of3[d.no]?.length; return (
    <button key={sk + d.no} className={`dr${d.parent ? " in" : ""}`} aria-current={ui.ord === x.id && ui.no === d.no} onClick={() => openDrawing(x, d.no)}><b>{d.no}</b><span>{d.name}{d.name && ", "}{pcs(d.qty)}{is3 && <i className="t3">3D</i>}</span>{b && b.bent > 0 ? <em className={`pill${b.bent >= b.all ? " cut" : ""}`}>{b.bent >= b.all ? t("st.bent") : t("bentSoFar", { a: b.bent, b: b.all })}</em> : p && <em className={`pill${p.got >= p.all ? " cut" : ""}`}>{p.got >= p.all ? t("st.cut") : `${num(p.got)} / ${num(p.all)}`}</em>}</button>); };
  let left = most;
  return (
    <>
      {!q && <select aria-label={t("order")} value={ui.ord ?? ""} onChange={(e) => chooseOrder(+e.target.value)}>{!o && <option value="">{t("chooseOrder")}</option>}{orders.map((x) => <option key={x.id} value={x.id}>{x.number} {x.name}{x.offer && ` · ${x.offer}`}</option>)}</select>}
      <button className="btn chk" aria-pressed={ui.plate} onClick={() => set({ plate: !ui.plate })}><Icon n="bend" />{t("onlyPlate")}</button>
      {!q && o && !o.sklopi && <p className="empty">{t("readingOrder")}</p>}
      {!q && o?.sklopi && !o.sklopi.length && <p className="empty">{t("orderEmpty")}</p>}
      {G.map((g) => { const k = `${g.order.id}|${g.sklop}`, open = !!q || (ui.open[k] ?? true), l = open ? g.list.slice(0, Math.max(0, left)) : []; left -= l.length; if (left <= 0 && !l.length && open) return null; return (
        <div key={k}>{q ? <p className="job">{g.sklop || t("noSklop")}<span>{g.order.number}{g.order.offer && ` · ${g.order.offer}`}</span></p> : <button className="sk" aria-expanded={open} onClick={() => set({ open: { ...ui.open, [k]: !open } })}><Icon n="go" /><span>{g.sklop || t("noSklop")}</span><em>{g.list.length}</em></button>}{l.map((d) => row(g.order, d, g.sklop))}</div>); })}
      {left <= 0 && <button className="btn chk" onClick={() => setMost(most + 300)}>{t("showAll")}</button>}
      {q && !G.length && <p className="empty">{t("noMatch")}</p>}
      {!q && o && ui.plate && o.sklopi && !G.length && <p className="empty">{t("noPlate")}</p>}
    </>
  );
}
export { drawingOf };
