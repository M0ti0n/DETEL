import { StrictMode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { api, ApiError, type Order, type Plate, type State, type User } from "./api";
import { C, errorText, useDetel, type Choice, type Ctx } from "./ctx";
import { BendButton, BendList, plateOf, shownPlates, usePlates, type BendTab } from "./Bend";
import { Cut, type Src } from "./Cut";
import { device, keep, read, setDevice, inApp } from "./device";
import { drawingOf, DrawingView, useFiles } from "./Drawing";
import { t } from "./i18n";
import { Bird, Icon, KIND_ICON } from "./icons";
import { OrderList, Search, SheetList, shownDrawings, useSheets } from "./List";
import { Index, num, partName, pcs, queue, serverTime, type Mode } from "./logic";
import { ScrapDialog } from "./Scrap";
import { Settings, type SetTab } from "./Settings";
import { SOKOL, SokolList, SokolView, type SokolUi } from "./Sokol";
import { unsaved } from "./Viewer";
import "./styles.css";

setDevice({});
interface AuthState { user: User | null; fresh: boolean; version: string }

/** What a machine's button shows, kept for each machine while the page is open. */
export interface Ui {
  q: string; mode: Mode; tab: "wait" | "done" | "bad"; file: string; src: Src;
  /** the chosen drawing number on the sheet; glow: the chosen order; see: the drawing opened from the sheet */
  pick: string | null; glow: string | null; see: string | null;
  /** press brake: the order, the drawing, only those with plates, which sklopi are open; flat: the drawing, not the 3D model */
  ord: number | null; no: string; plate: boolean; open: Record<string, boolean>; flat: boolean;
  /** press brake over all orders: by order, by thickness or by material; which of them, one group only, the ticked plates, the opened plate */
  sort: "order" | "t" | "mat"; bt: BendTab; mat: string; thick: string; sel: string[]; key: string;
}
const START: Ui = { q: "", mode: "job", tab: "wait", file: "", src: "nc", pick: null, glow: null, see: null, ord: null, no: "", plate: false, open: {}, flat: true, sort: "order", bt: "ready", mat: "", thick: "", sel: [], key: "" };

function Root() {
  const [auth, setAuth] = useState<AuthState | null>(null), [lost, setLost] = useState(false);
  const [theme, setTh] = useState(() => read("detel.theme", "auto"));
  const load = useCallback(async () => { try { setAuth(await api<AuthState>("GET", "/auth/state")); setLost(false); } catch { setLost(true); } }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!lost || auth) return; const h = setTimeout(() => void load(), 3000); return () => clearTimeout(h); });   // the server is starting
  useEffect(() => { if (theme === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme; keep("detel.theme", theme); }, [theme]);
  if (!auth) return lost ? <p className="band">{t("offline")}</p> : null;
  if (!auth.user) return <SignIn fresh={auth.fresh} done={load} />;
  return <App key={auth.user.id} me={auth.user} version={auth.version} theme={theme} setTheme={setTh} reloadUser={load} />;
}

function SignIn({ fresh, done }: { fresh: boolean; done: () => Promise<void> }) {
  const [name, setName] = useState(fresh ? "Admin" : read("detel.name", "")), [password, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { await api("POST", "/auth/signin", { name, password }); keep("detel.name", name); await done(); } catch (x) { setErr(errorText(x)); setBusy(false); }
  };
  return (
    <main className="signin"><form onSubmit={(e) => void go(e)}>
      <Bird size={84} /><h1>DETEL</h1>
      {fresh && <p>{t("signInFresh")}</p>}
      <label>{t("name")}<input value={name} autoComplete="username" autoFocus={!name} required onChange={(e) => setName(e.target.value)} /></label>
      <label>{t("password")}<input type="password" value={password} autoComplete="current-password" autoFocus={!!name} onChange={(e) => setPw(e.target.value)} /></label>
      {err && <p className="bad" role="alert">{err}</p>}
      <button className="btn main" disabled={busy}>{t("signIn")}</button>
    </form></main>
  );
}

function App(p: { me: User; version: string; theme: string; setTheme: (v: string) => void; reloadUser: () => Promise<void> }) {
  const { me, reloadUser } = p, can = me.role !== "viewer";
  const [s, setS] = useState<State | null>(null), [orders, setOrders] = useState<Order[]>([]), [lost, setLost] = useState(false);
  const [toast, setToast] = useState<{ text: string; ev?: number } | null>(null), th = useRef(0), seq = useRef(0), [dlg, setDlg] = useState<ReactNode>(null), dref = useRef<HTMLDialogElement>(null), began = useRef<EventTarget | null>(null);
  const say = useCallback((text: string, ev?: number) => { setToast({ text, ev }); clearTimeout(th.current); th.current = window.setTimeout(() => setToast(null), ev ? 8000 : 5000); }, []);
  const fail = useCallback((e: unknown) => { if (e instanceof ApiError && e.status === 401) void reloadUser(); else say(errorText(e)); }, [say, reloadUser]);
  // who waits for it waits for the newest answer, also when somebody else asked again in the meantime
  const asked = useRef<Promise<void>>(Promise.resolve());
  const reload = useCallback(async () => {
    const n = ++seq.current;
    asked.current = (async () => {
      try { const x = await api<State>("GET", "/state"); if (n === seq.current) { serverTime(x.now); setS(x); setLost(false); } }
      catch (e) { if (e instanceof ApiError && e.status === 401) await reloadUser(); else setLost(true); }
    })();
    for (let p = asked.current; ; p = asked.current) { await p; if (p === asked.current) return; }
  }, [reloadUser]);
  // the server was updated under an open page: what the page has not loaded yet (the PDF reader, 3D) is gone there
  const [newer, setNewer] = useState(false);
  // live: the server says when something changed; after a lost connection everything is read again
  useEffect(() => {
    let es: EventSource, h = 0, v = "", off = false, was = false;
    const start = () => {
      es = new EventSource("/api/live");
      es.onmessage = (m: MessageEvent<string>) => { if (m.data !== v) { v = m.data; void reload(); } };
      es.onerror = () => { v = ""; was = true; setLost(true); if (es.readyState === EventSource.CLOSED && !off) { void reload(); h = window.setTimeout(start, 3000); } };
      es.onopen = () => { setLost(false); if (was) { was = false; api<AuthState>("GET", "/auth/state").then((x) => setNewer(x.version !== p.version)).catch(() => { was = true; }); } };
    };
    start();
    return () => { off = true; es.close(); clearTimeout(h); };
  }, [reload, p.version]);
  // a tablet that was asleep
  useEffect(() => { const f = () => { if (!document.hidden) void reload(); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, [reload]);
  const ov = s?.orders;
  useEffect(() => { if (ov) api<Order[]>("GET", "/orders").then(setOrders).catch(fail); }, [ov, fail]);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (unsaved()) e.preventDefault(); }; window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f); }, []);
  const ix = useMemo(() => new Index(orders), [orders]);

  const close = useCallback(() => setDlg(null), []), open = useCallback((n: ReactNode) => setDlg(n), []);
  useEffect(() => { const d = dref.current; if (dlg && d && !d.open) { began.current = null; d.showModal(); } if (!dlg && d?.open) d.close(); }, [dlg]);
  const ask = useCallback((title: string, text: string, l: Choice[]) => setDlg(<><h2>{title}</h2>{text && <p>{text}</p>}{l.map((c, i) => <button key={i} className={`btn ${c.cls ?? "l"}`} disabled={c.off} onClick={() => { setDlg(null); c.run(); }}>{c.icon && <Icon n={c.icon} />}{c.t}</button>)}<button className="btn" onClick={() => setDlg(null)}>{t("cancel")}</button></>), []);
  const act = useCallback(async (name: string, params: Record<string, unknown>, done: string) => {
    try { const r = await api<{ id: number }>("POST", "/do", { act: name, ...params }); say(done, r.id); await reload(); return true; } catch (e) { fail(e); await reload(); return false; }
  }, [reload, fail, say]);
  const undo = async () => { const ev = toast?.ev; setToast(null); if (ev) try { await api("POST", "/undo", { event: ev }); say(t("undoneToast")); await reload(); } catch (e) { fail(e); } };

  // ---- the whole screen for the drawing ----
  const [full, setFull0] = useState(device.full), [tools, setTools] = useState(false);
  const setFull = useCallback((v: boolean) => {
    setDevice({ full: v }); setFull0(v); setTools(false);
    // the bars of the browser too; it allows that only right after a tap. The app has none
    if (inApp || !document.fullscreenEnabled) return;
    if (v) document.documentElement.requestFullscreen().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);
  useEffect(() => { let on = !!document.fullscreenElement; const f = () => { const now = !!document.fullscreenElement; if (on && !now && device.full) setFull(false); on = now; }; document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); }, [setFull]);

  if (!s) return lost ? <p className="band">{t("offline")}</p> : null;
  const ctx: Ctx = { t, theme: p.theme, setTheme: p.setTheme, s, ix, me, can, act, reload, ask, open, close, say, fail, full, setFull, tools, setTools };
  return (
    <C.Provider value={ctx}>
      <Work orders={orders} version={p.version} reloadUser={reloadUser} lost={lost} busy={!!dlg} />
      {newer && !lost && <p className="band new">{t("newer")}<button className="btn" onClick={() => location.reload()}>{t("newerLoad")}</button></p>}
      <dialog ref={dref} onClose={() => { if (!dref.current?.open) close(); }} onPointerDownCapture={(e) => { began.current = e.target; }}
        // a finger that was already down when the window came (a long press) is lifted over it: that is no press of anything in it
        onClickCapture={(e) => { if (e.detail > 0 && !began.current) { e.preventDefault(); e.stopPropagation(); } }} onClick={(e) => { if (e.target === dref.current && began.current === dref.current) close(); }}>{dlg}</dialog>
      {toast && <div id="toast" role="status"><span>{toast.text}</span>{toast.ev && <button onClick={() => void undo()}>{t("undo")}</button>}</div>}
    </C.Provider>
  );
}

function Work({ orders, version, reloadUser, lost, busy }: { orders: Order[]; version: string; reloadUser: () => Promise<void>; lost: boolean; busy: boolean }) {
  const { s, ix, me, can, ask, open, fail, full, setFull, tools } = useDetel(), admin = me.role === "admin";
  const [mid, setMid] = useState(() => device.home || +read("detel.machine", "0")), [uis, setUis] = useState<Record<number, Ui>>({}), [setTab, setSetTab] = useState<SetTab | null>(null), [slim, setSlim] = useState(() => read("detel.slim", "") === "1"), [drawer, setDrawer] = useState(false), [narrow, setNarrow] = useState(() => innerWidth <= 940);
  const rail = s.machines.filter((x) => x.see), m = rail.find((x) => x.id === mid) ?? rail.find((x) => x.id === +read("detel.machine", "0")) ?? rail[0], bend = m?.kind === "bend";
  const blank = (id: number): Ui => ({ ...START, ...(s.machines.find((x) => x.id === id)?.kind === "bend" ? { mode: "all", ord: +read("detel.order", "0") || null } : {}) });
  const ui = m ? uis[m.id] ?? blank(m.id) : START, setOf = (id: number, u: Partial<Ui>) => setUis((x) => ({ ...x, [id]: { ...(x[id] ?? blank(id)), ...u } })), set = (u: Partial<Ui>) => setOf(m.id, u);
  useEffect(() => { const f = () => setNarrow(innerWidth <= 940); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  // the search over the whole file server: beside the machines, once an admin has connected it
  const [sokol0, setSokol] = useState(false), sokol = sokol0 && s.sokol, [su, setSu0] = useState<SokolUi>(SOKOL), setSu = (u: Partial<SokolUi>) => setSu0((x) => ({ ...x, ...u }));
  const goTo = (id: number, u: Partial<Ui> = {}) => { setSokol(false); setMid(id); keep("detel.machine", String(id)); setOf(id, u); setSetTab(null); };

  // ---- the press brake's order: the one that was open, else the newest that has drawings ----
  const order = bend ? orders.find((o) => o.id === ui.ord) ?? orders.find((o) => o.sklopi?.length) ?? orders[0] : undefined;
  useEffect(() => { if (bend && order && order.id !== ui.ord) set({ ord: order.id }); }, [bend, order?.id]);   // eslint-disable-line
  useEffect(() => { if (order) { keep("detel.order", String(order.id)); api("POST", `/orders/${order.id}/open`).catch((e: unknown) => { if (!order.sklopi) fail(e); }); } }, [order?.id]);   // eslint-disable-line
  // a drawing opened from a sheet
  const sheets = useSheets(m ?? { id: 0, name: "", kind: "laser", error: null }, ui), rows = sheets.groups.flatMap((g) => g.rows.map((r) => r.s)), here = m && !bend ? s.sheets.find((x) => x.m === m.id && x.file === ui.file) : undefined;
  const sheet = bend ? undefined : here && (ui.see || ui.tab === "bad" && !ui.q || rows.includes(here)) ? here : rows[0];
  useEffect(() => { if (sheet && sheet.file !== ui.file) set({ file: sheet.file, pick: null, see: null }); }, [sheet?.file]);   // eslint-disable-line
  const seen = !bend && ui.see && sheet ? sheet.parts.filter((x) => partName(x.name).no === ui.see).map((x) => ix.find(x.name, x.order))[0] : undefined;
  const files = useFiles(bend ? order?.id : seen?.order.id, bend ? order : seen?.order, `${ui.no}|${ui.see}|${ui.flat}`);

  const list = useMemo(() => (bend ? shownDrawings(orders, ui).flatMap((g) => g.list.map((d) => ({ o: g.order, no: d.no }))) : []), [bend, orders, ui.q, ui.mode, ui.ord, ui.plate]);   // eslint-disable-line
  const mine = order ? list.filter((x) => x.o.id === order.id).map((x) => x.no) : [], no = bend && order ? (ui.no && drawingOf(order, ui.no)) || mine[0] : undefined;
  // over all orders, by thickness or material: the arrows go through the plates as they are listed
  const plates = usePlates(bend), over = bend && ui.sort !== "order", pl = useMemo(() => (over && plates ? shownPlates(plates, ui).flatMap((g) => g.list).filter((x) => x.ord !== null) : []), [over, plates, ui.q, ui.sort, ui.bt, ui.mat, ui.thick]);   // eslint-disable-line
  const plate = over ? plates?.find((x) => x.key === ui.key) : undefined, pi = plate ? pl.findIndex((x) => x.key === plate.key) : -1, last = useRef(0);
  if (pi >= 0) last.current = pi;   // a plate that was just confirmed leaves the list: the next one took its place
  const openPlate = (x: Plate | undefined) => { if (x) { set({ ord: x.ord, no: x.no, key: x.key }); setDrawer(false); } };
  const badBent = () => {
    if (!order || !no) return;
    const hit = s.sheets.filter((x) => x.done > 0).sort((a, b) => (a.when! < b.when! ? 1 : -1)).flatMap((x) => x.parts.filter((q) => { const k = ix.find(q.name, q.order); return k?.order === order && k.d.no === no; }).map((q) => ({ x, no: partName(q.name).no })))[0];
    if (hit) open(<ScrapDialog s={hit.x} no={hit.no} bend />); else ask(t("badPart"), t("badNotCut"), [{ t: t("ok"), run: () => {} }]);
  };
  const openDrawing = (o: Order, n: string) => { set({ ord: o.id, no: n }); setDrawer(false); };
  const next = () => { if (!sheet || ui.q) return; const l = queue(s, m.id).flatMap((j) => j.sheets), i = l.findIndex((x) => x.file === sheet.file), n = l[i + 1] ?? l[i - 1]; if (n) set({ file: n.file, pick: null, glow: null }); };

  const canvas = full && !setTab && (!!m || sokol);
  // listening from the moment it is seen, as in Viewer: otherwise a key right after opening is lost
  useLayoutEffect(() => {
    if (!canvas || busy) return;
    const f = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".view")) setFull(false); };   // in a drawing it first ends what was begun there
    window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f);
  }, [canvas, busy, setFull]);
  const menu = canvas ? <button className="btn sq" id="lst" aria-label={t("unfull")} onClick={() => setFull(false)}><Icon n="unfull" /></button> : <button className="btn sq" id="lst" aria-expanded={narrow ? drawer : !slim} aria-label={t(narrow ? "list" : slim ? "showList" : "hideList")} onClick={() => { if (narrow) setDrawer(!drawer); else { setSlim(!slim); keep("detel.slim", slim ? "" : "1"); } }}><Icon n={narrow ? "menu" : slim ? "side" : "shut"} /></button>;
  const signOut = () => { api("POST", "/auth/signout").then(reloadUser).catch(fail); };
  const who = () => ask(me.name, t(`r.${me.role}`), [{ t: t("signOut"), icon: "leave", run: signOut }, { t: t(me.hasPassword ? "changePassword" : "setPassword"), icon: "key", run: () => setSetTab("personal") }]);
  const brand = () => ask("DETEL", t("version", { v: version }), [{ t: t("settings"), icon: "gear", run: () => setSetTab("thisDevice") }, ...(admin ? [{ t: t("machines"), icon: "folder", run: () => setSetTab("machines") }, { t: t("administration"), icon: "people", run: () => setSetTab("administration") }] : []), { t: t("history"), icon: "draw", run: () => setSetTab("history") }, { t: t("lookNow"), icon: "rot", run: () => { api("POST", "/look").catch(fail); } }]);
  const scrap = () => { if (sheet && ui.see) open(<ScrapDialog s={sheet} no={ui.see} />); };
  const nos = sheet ? [...new Set(sheet.parts.filter((x) => ix.find(x.name, x.order)).map((x) => partName(x.name).no))] : [];
  return (
    <div id="app" className={`${setTab ? "setup" : ""}${slim ? " slim" : ""}${drawer ? " open" : ""}${canvas ? ` full${tools ? " tools" : ""}` : ""}`}>
      <header id="top"><button id="brand" aria-haspopup="dialog" aria-label="DETEL" onClick={brand}><Bird /><b className="nm">DETEL</b></button><span className="sp">{lost && <span className="band">{t("offline")}</span>}</span>{!can && <span className="note">{t("viewOnlyNote")}</span>}<button id="who" aria-haspopup="dialog" aria-label={me.name} title={me.name} onClick={who}><Icon n="person" /><span>{me.name}</span></button></header>
      {lost && canvas && <p className="band">{t("offline")}</p>}
      <nav id="rail" aria-label={t("machinesNav")}>{rail.map((x) => { const n = x.kind === "bend" ? 0 : queue(s, x.id).reduce((a, j) => a + j.sheets.length, 0); return <button key={x.id} title={x.name} aria-pressed={!setTab && !sokol && x.id === m?.id} onClick={() => goTo(x.id)}><Icon n={KIND_ICON[x.kind]} /><span>{x.name}</span>{n > 0 && <b aria-label={t("waitN", { n })}>{n}</b>}</button>; })}{s.sokol && <><hr /><button id="sokol" title="SOKOL" aria-pressed={!setTab && sokol} onClick={() => { setSokol(true); setSetTab(null); if (narrow && !su.at) setDrawer(true); }}><img src="/sokol.png" alt="" /><span>SOKOL</span></button></>}</nav>
      {setTab ? <Settings version={version} tab={setTab} setTab={setSetTab} reload={reloadUser} back={() => setSetTab(null)} /> : sokol ? (
        <>
          <aside id="list" aria-label={t("list")}><SokolList ui={su} set={setSu} opened={() => setDrawer(false)} /></aside>
          <div id="veil" onClick={() => setDrawer(false)} />
          <main id="view" className="dw"><SokolView ui={su} set={setSu} menu={menu} busy={busy} /></main>
        </>) : !m ? <main id="view"><section id="stage"><div id="no3"><h2>{t(s.machines.length ? "noneForYou" : "noMachines")}</h2>{s.machines.length > 0 && <p>{t("noneForYouT")}</p>}{admin && <button className="btn main" onClick={() => setSetTab("machines")}>{t("machines")}</button>}</div></section></main> : (
        <>
          <aside id="list" aria-label={t("list")}><Search m={m} ui={ui} set={set} />
            {over ? <BendList m={m} plates={plates} ui={ui} set={set} openPlate={openPlate} /> : bend ? <OrderList plates={plates} orders={orders} ui={{ ...ui, ord: order?.id ?? null, no: no ?? "" }} set={set} openDrawing={openDrawing} files={files.files} chooseOrder={(id) => set({ ord: id, no: "", mode: ui.mode === "order" ? "all" : ui.mode })} />
              : <SheetList m={m} ui={{ ...ui, file: sheet?.file ?? "" }} set={set} goTo={goTo} choose={(file, u) => { set({ file, ...u }); setDrawer(false); }} />}</aside>
          <div id="veil" onClick={() => setDrawer(false)} />
          <main id="view" className={bend || seen ? "dw" : undefined}>
            {bend ? (order && no ? <DrawingView order={order} no={no} list={mine.includes(no) ? mine : [no, ...mine]} go={(n) => set({ no: n })} flat={ui.flat} setFlat={(flat) => set({ flat })} menu={menu} busy={busy} files={files.files} bad={files.bad} scrap={badBent}
                nav={over ? { i: pi, n: pl.length, go: (k) => openPlate(pl[pi >= 0 ? pi + k : k > 0 ? Math.min(last.current, pl.length - 1) : last.current - 1]) } : undefined}
                sub={plate ? [plate.position, plate.t > 0 && `${num(plate.t)} mm`, plate.mat, pcs(plate.all), plate.order].filter(Boolean).join(" · ") : undefined}
                pos={plate && !(plate.ord !== order.id || plate.no !== no) ? plate.position || undefined : undefined}
                extra={<BendButton m={m} list={plateOf(plates, order.id, no)} no={no} order={order.number} />} />
              : <><header id="head">{menu}<div className="t"><h2>{m.name}</h2></div></header><section id="stage"><div id="no3"><h2>{t(!s.kos ? "kosNotYet" : "chooseDrawing")}</h2>{!s.kos && admin && <button className="btn main" onClick={() => setSetTab("links")}>{t("links")}</button>}{order?.sklopi === null && <p>{t("readingOrder")}</p>}</div></section></>)
              : seen && sheet ? <DrawingView order={seen.order} no={seen.d.no} list={nos.map((n) => ix.find(n, seen.order.number)?.d.no ?? n)} go={(n) => { const p = sheet.parts.find((x) => ix.find(x.name, x.order)?.d.no === n); if (p) set({ see: partName(p.name).no, pick: partName(p.name).no }); }} flat={ui.flat} setFlat={(flat) => set({ flat })} menu={menu} back={() => set({ see: null })} busy={busy} files={files.files} bad={files.bad} scrap={scrap} />
                : <Cut s={sheet} ui={ui} set={set} next={next} menu={menu} see={(n) => set({ see: n, pick: n, flat: true })} />}
          </main>
        </>)}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
