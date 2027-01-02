import { useEffect, useMemo, useState } from "react";
import { api, type Machine, type Plate } from "./api";
import { useDetel } from "./ctx";
import { device } from "./device";
import { Icon } from "./icons";
import { norm, num, pcs, when } from "./logic";
import { byMade, madeKey, MatPick, NoneOf, picked, thickText } from "./Mat";
import type { Ui } from "./main";

export type BendTab = "ready" | "all" | "done";
/** The plates of all orders, read again whenever something changes. The server counts them (Bend.cs). */
export function usePlates(on: boolean): Plate[] | null {
  const { s, fail } = useDetel(), [l, setL] = useState<Plate[] | null>(null);
  useEffect(() => { if (!on) return; let off = false; api<Plate[]>("GET", "/bend").then((x) => { if (!off) setL(x); }).catch(fail); return () => { off = true; }; }, [on, s, fail]);
  return l;
}
export const plateOf = (l: Plate[] | null, ord: number, no: string) => { const k = norm(no); return (l ?? []).filter((p) => p.ord === ord && norm(p.no) === k); };
const kept = new WeakMap<Plate[], Map<string, { all: number; bent: number }>>();
/** how far a drawing is: pieces to be bent and pieces bent */
export function bentOf(l: Plate[] | null, ord: number, no: string) {
  if (!l) return null;
  let m = kept.get(l);
  if (!m) { kept.set(l, m = new Map()); for (const p of l) if (!p.flat) { const k = `${p.ord}|${norm(p.no)}`, x = m.get(k) ?? { all: 0, bent: 0 }; m.set(k, { all: x.all + p.all, bent: x.bent + Math.min(p.bent, p.all) }); } }
  return m.get(`${ord}|${norm(no)}`) ?? null;
}
/** a tablet that confirms only at its own machine */
const useMay = (m: Machine) => useDetel().can && !(device.lock && device.home && device.home !== m.id);
const title = (p: Plate) => [p.no, p.position].filter(Boolean).join(" ");
/** what a confirmation sets: all that is cut, or all of it when DETEL knows of no cut piece */
const full = (p: Plate) => (p.ready > 0 ? p.bent + p.ready : Math.max(p.all, p.bent));

const IN: Record<BendTab, (p: Plate) => boolean> = { ready: (p) => p.ready > 0, all: () => true, done: (p) => p.bent > 0 };
export interface Group { key: string; title: string; list: Plate[] }
/** The plates that go with the search, whatever they are made of. */
export function foundPlates(l: Plate[], ui: Ui): Plate[] {
  const q = norm(ui.q), raw = ui.q.trim().toLowerCase().replace(".", ",").replace(/\s+/g, " ");
  return l.filter((p) => IN[ui.bt](p) && !(q && !norm(`${p.no} ${p.position} ${p.name} ${p.order} ${p.sklop}`).includes(q) && norm(p.no + p.pos) !== q && raw !== thickText(p.t) && raw.replace(" ", "") !== thickText(p.t).replace(" ", "") && norm(p.mat) !== q));
}
/** Those of the chosen material and thickness, in groups of one thickness, or of one material and thickness. */
export function shownPlates(l: Plate[], ui: Ui): Group[] {
  const G = new Map<string, Group>(), mat = ui.sort === "mat";
  for (const p of picked(foundPlates(l, ui), ui)) {
    const key = mat ? madeKey(p) : String(p.t), g = G.get(key);
    if (g) g.list.push(p); else G.set(key, { key, title: mat ? `${p.mat || "?"}, ${thickText(p.t)}` : thickText(p.t), list: [p] });
  }
  const by = (a: Plate, b: Plate) => (mat ? 0 : a.mat < b.mat ? -1 : a.mat > b.mat ? 1 : 0);   // the rest stays as in the orders
  return [...G.values()].map((g) => ({ ...g, list: g.list.sort(by) }))
    .sort((a, b) => (mat ? byMade(a.list[0], b.list[0]) : a.list[0].t - b.list[0].t));
}

/** All orders together, so that what has the same thickness is bent without changing the tool. */
export function BendList({ m, plates, ui, set, openPlate }: { m: Machine; plates: Plate[] | null; ui: Ui; set: (u: Partial<Ui>) => void; openPlate: (p: Plate) => void }) {
  const { t, s, act, ask } = useDetel(), may = useMay(m), [most, setMost] = useState(120);
  const every = useMemo(() => (plates ? foundPlates(plates, ui) : []), [plates, ui.q, ui.bt]), G = useMemo(() => (plates ? shownPlates(plates, ui) : []), [plates, ui.q, ui.sort, ui.bt, ui.mat, ui.thick]);   // eslint-disable-line
  const n = useMemo(() => ({ ready: plates?.filter(IN.ready).length ?? 0, done: plates?.filter(IN.done).length ?? 0 }), [plates]);
  // ticked plates that another tablet confirmed meanwhile, or that the search hides, are not confirmed along
  const sel = new Set(ui.sel), chosen = G.flatMap((g) => g.list).filter((p) => sel.has(p.key)), done = ui.bt === "done", sum = chosen.reduce((a, p) => a + (done ? p.bent : full(p) - p.bent), 0);
  const tick = (l: Plate[], on: boolean) => { const x = new Set(ui.sel); for (const p of l) if (on) x.add(p.key); else x.delete(p.key); set({ sel: [...x] }); };
  const confirm = async () => {
    const items = chosen.map((p) => ({ key: p.key, seen: p.bent, n: done ? 0 : full(p) })).filter((x) => x.n !== x.seen);
    if (items.length && await act("bend.set", { machine: m.id, items }, t(done ? "bentBackToast" : "bentToast", { n: pcs(sum) }))) set({ sel: [] });
  };
  const flat = async (on: boolean) => { if (await act("bend.flat", { machine: m.id, flat: on, items: chosen.map((p) => ({ key: p.key })) }, t(on ? "flatToast" : "notFlatToast", { n: chosen.length }))) set({ sel: [] }); };
  const more = () => ask(t("chosenN", { n: chosen.length }), t("flatHint"), [
    ...(chosen.some((p) => !p.flat) ? [{ t: t("flatOn"), icon: "side", run: () => void flat(true) }] : []), ...(chosen.some((p) => p.flat) ? [{ t: t("flatOff"), icon: "bend", run: () => void flat(false) }] : []),
    { t: t("clearChosen"), icon: "x", run: () => set({ sel: [] }) }]);
  let left = most;
  if (!plates) return null;
  return (
    <>
      <div className="seg" role="group" aria-label={t("show")}>{(["ready", "all", "done"] as BendTab[]).map((k) => <button key={k} aria-pressed={ui.bt === k} onClick={() => set({ bt: k, sel: [] })}>{t(`bt.${k}`, { n: n[k as "ready"] })}</button>)}</div>
      <MatPick l={every} ui={ui} set={set} />
      {G.map((g) => { const l = g.list.slice(0, Math.max(0, left)), all = g.list.every((p) => sel.has(p.key)); left -= l.length; if (!l.length) return null; return (
        <div key={g.key}><p className="job tg">{g.title}<span>{pcs(g.list.reduce((a, p) => a + (ui.bt === "ready" ? p.ready : done ? p.bent : p.all), 0))}</span>{may && <button className="btn s" aria-label={t(all ? "chooseNoneOf" : "chooseAllOf", { g: g.title })} onClick={() => tick(g.list, !all)}>{t(all ? "chooseNone" : "chooseAll")}</button>}</p>
          {l.map((p) => { const on = sel.has(p.key); return (
            <div key={p.key} className={`br${on ? " on" : ""}`}>
              {may && <button className="ck" role="checkbox" aria-checked={on} aria-label={t("chooseX", { p: title(p), o: p.order || t("noOrder") })} onClick={() => tick([p], !on)}><i>{on && <Icon n="ok" />}</i></button>}
              <button className="dr" aria-current={ui.key === p.key} onClick={() => (p.ord === null ? may && tick([p], !on) : openPlate(p))}><b>{title(p)}</b><span>{[p.order || t("noOrder"), p.name, ui.sort === "t" && p.mat].filter(Boolean).join(", ")}</span>
                <em className={`pill${p.bent >= p.all ? " cut" : ""}`}>{p.flat ? t("st.flat") : ui.bt === "ready" ? pcs(p.ready) : p.bent > 0 ? (p.bent >= p.all ? t("st.bent") : t("bentSoFar", { a: p.bent, b: p.all })) : p.cut >= p.all ? t("st.cut") : p.cut > 0 ? `${p.cut} / ${p.all}` : t("st.notCut")}</em></button>
            </div>); })}</div>); })}
      {left <= 0 && <button className="btn chk" onClick={() => setMost(most + 200)}>{t("showAll")}</button>}
      {!G.length && every.length > 0 && <NoneOf ui={ui} set={set} />}
      {!every.length && <p className="empty">{t(ui.q ? "noMatch" : !s.kos && !plates.length ? "kosNotYet" : `noBend.${ui.bt}`)}</p>}
      {chosen.length > 0 && <div className="bar"><button className={`btn ${done ? "" : "go"}`} disabled={!sum} onClick={() => void confirm()}><Icon n={done ? "back" : "ok"} />{t(done ? "bentBack" : "bentN", { n: pcs(sum) })}</button><button className="btn sq" aria-label={t("more")} onClick={more}><Icon n="more" /></button></div>}
    </>
  );
}

/** Beside the drawing: confirms its plates, each with its own number of pieces. */
export function BendButton({ m, list, no, order }: { m: Machine; list: Plate[]; no: string; order: string }) {
  const { t, open, can, s } = useDetel(), may = useMay(m), all = list.filter((p) => !p.flat), done = list.length > 0 && all.every((p) => p.bent >= p.all);
  if (!list.length || !can) return null;
  if (!may) return <span className="pill lk">{t("lockedTo", { m: s.machines.find((x) => x.id === device.home)?.name ?? "?" })}</span>;
  return <button className={`btn${done ? "" : " go"}`} onClick={() => open(<BendDialog m={m} list={list} no={no} order={order} />)}><Icon n="ok" />{t(done ? (all.length ? "isBent" : "st.flat") : "isBent")}{!done && all.some((p) => p.bent) && ` ${all.reduce((a, p) => a + p.bent, 0)} / ${all.reduce((a, p) => a + p.all, 0)}`}</button>;
}
function BendDialog({ m, list, no, order }: { m: Machine; list: Plate[]; no: string; order: string }) {
  const { t, act, close } = useDetel(), now = list.some((p) => p.ready > 0);
  const [n, setN] = useState<Record<string, number>>(() => Object.fromEntries(list.map((p) => [p.key, p.flat || (now && !p.ready) ? p.bent : full(p)])));
  const items = list.filter((p) => n[p.key] !== p.bent).map((p) => ({ key: p.key, seen: p.bent, n: n[p.key] })), by = items.reduce((a, x) => a + x.n - x.seen, 0);
  const put = (p: Plate, v: number) => setN({ ...n, [p.key]: Math.max(0, Math.min(v, Math.max(p.all, p.cut))) });
  const flat = (p: Plate) => { close(); void act("bend.flat", { machine: m.id, flat: !p.flat, items: [{ key: p.key }] }, t(p.flat ? "notFlatOne" : "flatOne", { p: title(p) })); };
  return (
    <>
      <h2>{t("isBent")}</h2><p>{no} {list[0].name}, {order}</p>
      {list.map((p) => <div key={p.key} className="bp">
        <div><b>{p.position || p.no}</b><small>{[p.t > 0 && `${num(p.t)} mm`, p.mat, p.l > 0 && p.w > 0 && `${num(p.l)} × ${num(p.w)}`].filter(Boolean).join(", ")}</small>
          <small>{t("cutSoFar", { a: Math.min(p.cut, p.all), b: p.all })}{p.sheets.length > 0 && ` (${p.sheets.slice(0, 3).join(", ")}${p.sheets.length > 3 ? " …" : ""})`}{p.bent > 0 && p.by && `, ${t("bentBy", { n: p.by, d: when(p.at!) })}`}</small></div>
        {p.flat ? <em>{t("st.flat")}</em> : <div className="stp"><button className="btn" aria-label={t("lessOf", { p: title(p) })} disabled={!n[p.key]} onClick={() => put(p, n[p.key] - 1)}>−</button><output>{n[p.key]}<small> / {p.all}</small></output><button className="btn" aria-label={t("moreOf", { p: title(p) })} disabled={n[p.key] >= Math.max(p.all, p.cut)} onClick={() => put(p, n[p.key] + 1)}>+</button></div>}
        <button className="btn s" onClick={() => flat(p)}>{t(p.flat ? "flatOff" : "flatOn")}</button>
      </div>)}
      <button className={`btn ${by < 0 ? "" : "go"}`} disabled={!items.length || !by} onClick={() => { close(); void act("bend.set", { machine: m.id, items }, t(by < 0 ? "bentBackToast" : "bentToast", { n: pcs(Math.abs(by)) })); }}>{t(by < 0 ? "bentBack" : "bentN", { n: pcs(Math.abs(by)) })}</button>
      <button className="btn" onClick={close}>{t("cancel")}</button>
    </>
  );
}
