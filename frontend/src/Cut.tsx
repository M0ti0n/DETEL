import { useCallback, useEffect, useRef, useState } from "react";
import { api, type NcFormat, type Piece, type Program, type Sheet, type Turned } from "./api";
import { errorText, useDetel, type Choice } from "./ctx";
import { device, inApp, setDevice } from "./device";
import { ncOf, tableOf, type Placed, type Table } from "./draw/nest";
import type { Cut as NcCut } from "./draw/nc";
import { pickText } from "./Mat";
import { Icon } from "./icons";
import { clockOf, colorOf, count, firstHalf, keyOf, label, matText, num, otherHalf, partName, pcs, queue, scrapOf, span, when } from "./logic";
import { Report } from "./Report";
import { ScrapDialog } from "./Scrap";
import { Stage, useColor, type At } from "./Stage";
import { OneDialog, placeOf } from "./One";
import { TurnDialog } from "./Turn";
import type { Ui } from "./main";

export type Src = "nest" | "nc" | "rep";
const HOLDS = ["noPlate", "badPlate", "fault", "more"] as const;

// ---- the program of a sheet: read once, kept for the last few ----
const cache = new Map<string, Table>();
function useTable(s: Sheet | undefined, turned: Turned | undefined, f: NcFormat | null | undefined): { table: Table | null; bad: string } {
  const [r, setR] = useState<{ k: string; table: Table | null; bad: string }>({ k: "", table: null, bad: "" }), k = s ? `${keyOf(s)}|${turned ? `${turned.deg}|${turned.at}` : `${s.at}|${s.nest}`}|${JSON.stringify(f)}` : "";
  useEffect(() => {
    if (!s || !f) return;
    const had = cache.get(k);
    if (had) { setR({ k, table: had, bad: "" }); return; }
    let off = false, stop = () => {};
    setR({ k, table: null, bad: "" });
    api<Program>("GET", `/program?machine=${s.m}&file=${encodeURIComponent(s.file)}${turned ? `&deg=${turned.deg}` : ""}`).then(async (p) => {
      if (off) return;
      const r = ncOf(p.text, f, p.nest ?? undefined); stop = r.stop;
      const table = tableOf(p, await r.nc, !!s.half);
      cache.set(k, table); if (cache.size > 12) cache.delete(cache.keys().next().value!);
      if (!off) setR({ k, table, bad: "" });
    }).catch((e: unknown) => { if (!off) setR({ k, table: null, bad: errorText(e) }); });
    return () => { off = true; stop(); };
  }, [k]);   // eslint-disable-line
  return r.k === k ? r : { table: null, bad: "" };
}

export const StatePill = ({ s }: { s: Sheet }) => {
  const { t } = useDetel();
  return <>{s.step !== null && s.state !== "cut" && <span className="pill run">{t("partly", { a: s.step, b: s.steps })}</span>} {s.state === "run" ? <span className="pill run">{t("st.run")}{(clockOf(s).left ?? 0) > 0 && `, ${t("leftShort", { t: span(clockOf(s).left!) })}`}</span> : s.state === "cut" ? <span className="pill cut">{t("st.cut")}</span> : s.state === "hold" ? <span className="pill hold">{s.why}</span> : <span className="pill">{t("st.wait")}</span>}</>;
};

/** the parts of a sheet by drawing */
const byDrawing = (l: Piece[]) => { const m = new Map<string, Piece[]>(); for (const p of l) { const k = partName(p.name).no; m.set(k, [...(m.get(k) ?? []), p]); } return [...m]; };

/** A cutting machine: the chosen sheet, as its program cuts it. */
export function Cut({ s, ui, set, next, menu, see }: { s: Sheet | undefined; ui: Ui; set: (u: Partial<Ui>) => void; next: () => void; menu: React.ReactNode; see: (no: string) => void }) {
  const d = useDetel(), { t, act, ask, open, can, ix } = d, col = useColor(), src = ui.src, k = s ? keyOf(s) : "";
  // the program as it is, or turned
  const [degs, setDegs] = useState<Record<string, number>>({}), turned = src === "nc" && !s?.gone ? s?.turns.find((x) => x.deg === degs[k]) : undefined, on = d.s.machines.find((m) => m.id === s?.m), { table, bad } = useTable(s, turned, on?.nc);
  const [steps, setSteps] = useState<Record<string, number>>({}), [code, setCode] = useState(false), [play, setPlay] = useState(false), [lock, setLock] = useState(false);
  // the sheet is fitted below these buttons, however many rows they take, and beside the program
  const over = useRef<HTMLDivElement>(null), [rows, setRows] = useState(0);
  useEffect(() => { const b = over.current; if (!b) return; const r = new ResizeObserver(() => setRows(b.offsetHeight)); r.observe(b); return () => r.disconnect(); }, [!s]);
  const n = table?.nc.cuts.length ?? 0, step = Math.min(steps[k] ?? s?.step ?? 0, table ? n : Infinity), may = can && !(device.lock && device.home && s && device.home !== s.m);
  // the slider goes from part to part; from cut to cut when chosen, or when the sheet was left in the middle of a part
  const starts = table?.nc.starts ?? [], [byCut, setByCut] = useState<{ k: string; on: boolean } | null>(null), fine = byCut?.k === k ? byCut.on : step > 0 && step < n && !starts.includes(step);
  const group = step >= n ? starts.length : Math.max(0, starts.filter((x) => x <= step).length - 1), until = fine ? step + 1 : starts[group + 1] ?? n;
  const move = useCallback((f: (x: number) => number) => setSteps((x) => ({ ...x, [k]: Math.max(0, Math.min(n, f(x[k] ?? s?.step ?? 0))) })), [k, n, s?.step]);
  // the one that was tapped, when the sheet has more of the same drawing
  const [spot, setSpot] = useState<Placed | null>(null);
  const [, tick] = useState(0), [names, setNames] = useState(device.names);
  useEffect(() => { if (s?.state !== "run") return; const h = setInterval(() => tick((x) => x + 1), 20000); return () => clearInterval(h); }, [s?.state, k]);
  const forth = (x: number) => (fine ? x + 1 : starts.find((i) => i > x) ?? n), back = (x: number) => (fine ? x - 1 : starts.filter((i) => i < x).pop() ?? 0);
  useEffect(() => setPlay(false), [k, src]);
  useEffect(() => {
    if (!play) return;
    if (step >= n) { setPlay(false); return; }
    const h = setTimeout(() => move(forth), fine ? 140 : 450);
    return () => clearTimeout(h);
  }, [play, step, n, move, fine]);   // eslint-disable-line

  if (!s && ui.mode === "mat" && pickText(ui)) return <><header id="head">{menu}<div className="t"><h2>{pickText(ui)}</h2></div></header><section id="stage"><div id="no3"><h2>{t("noneLeft")}</h2><p>{t("noneLeftT")}</p><button className="btn main" onClick={() => set({ mat: "", thick: "" })}>{t("everyMade")}</button></div></section></>;
  if (!s) return <><header id="head">{menu}<div className="t"><h2>{t(ui.q ? "noMatch" : "noSheets")}</h2></div></header><section id="stage"><p className="empty">{t(ui.q ? "noMatchHint" : "noSheetsHint")}</p></section></>;

  const pair = otherHalf(d.s.sheets, s);
  const name = label(s.file), known = (p: { name: string; order: string | null }) => ix.find(p.name, p.order), numberOf = (p: { name: string; order: string | null }) => ix.number(p.order) ?? known(p)?.order.number ?? null;
  const isPick = (x: string) => ui.pick !== null && partName(x).no === ui.pick;
  const cut = async () => {
    if (lock) return;
    setLock(true); setTimeout(() => setLock(false), 1500);   // a second press on the same place must not confirm the next sheet
    const left = s.times - s.done - 1, bad = !!s.one && d.s.scrap.some((r) => r.m === s.m && (r.file === s.one || d.s.sheets.some((x) => x.m === r.m && x.file === r.file && x.one === s.one)) && r.name === s.parts[0]?.name);
    if (await act("sheet.cut", { machine: s.m, file: s.file, done: s.done }, left > 0 ? t("cutOf", { s: name, a: s.done + 1, b: s.times }) : t(bad ? "cutRecut" : "cutDone", { s: name })) && (left <= 0 || pair)) {
      // first A, then B of the same sheet; when it is cut more than once, A again
      const to = pair && (pair.done <= s.done ? pair : left > 0 ? (firstHalf(s) ? s : pair) : undefined);
      if (to) set({ file: to.file, tab: "wait", pick: null, glow: null, see: null }); else next();
    }
  };
  // from here on GNEZDO does not change the sheet any more
  const start = async (sure = false) => {
    if (lock) return;
    // its other program is first: the second one goes on where that one ended
    if (pair && !sure && pair.state !== "run" && (firstHalf(s) ? pair.done < s.done : pair.done <= s.done)) {
      const o = label(pair.file), [a, b] = firstHalf(s) ? [name, o] : [o, name];
      ask(t("halfFirst", { o }), t("halfFirstT", { a, b, o }), [{ t: t("halfOpen", { o }), icon: "go", run: () => set({ file: pair.file, tab: "wait", pick: null, glow: null, see: null }) }, { t: t("halfAnyway", { s: name }), icon: "play", run: () => void start(true) }]);
      return;
    }
    const on = d.s.sheets.find((x) => x.m === s.m && x.state === "run" && x.file !== s.file);
    const go = (more: Record<string, unknown>, done: string) => { setLock(true); setTimeout(() => setLock(false), 1500); void act("sheet.run", { machine: s.m, file: s.file, ...more }, done); };
    if (!on) { go({}, t("begun", { s: name })); return; }
    const o = label(on.file);
    ask(t("otherRuns", { s: o }), t("otherRunsT", { s: name }), [
      { t: t("otherCut"), icon: "ok", cls: "l go", run: () => go({ other: "cut" }, t("begunAfter", { s: name, o })) },
      { t: t("otherStopped"), icon: "pause", run: () => setTimeout(() => ask(t("whyHold"), o, HOLDS.map((w) => ({ t: t(`hold.${w}`), run: () => go({ other: "hold", why: t(`hold.${w}`) }, t("begun", { s: name })) })))) }]);
  };
  const report = () => {
    const l = byDrawing(s.parts), go = (no: string) => open(<ScrapDialog s={s} no={no} />);
    if (ui.pick !== null && l.some(([x]) => x === ui.pick)) go(ui.pick);
    else if (l.length === 1) go(l[0][0]);
    else ask(t("whichBad"), name, l.map(([no, p]) => ({ t: `${no} ${known(p[0])?.d.name ?? ""}`, run: () => go(no) })));
  };
  const more = () => {
    const l = queue(d.s, s.m).map((j) => j.job), i = l.indexOf(s.job), put = (by: number) => () => { const x = [...l]; [x[i], x[i + by]] = [x[i + by], x[i]]; void act("job.order", { machine: s.m, job: s.job, jobs: x }, t("jobMoved", { n: s.job })); };
    const hold: Choice = { t: t("putHold"), icon: "pause", run: () => ask(t("whyHold"), name, HOLDS.map((w) => ({ t: t(`hold.${w}`), run: () => void act("sheet.hold", { machine: s.m, file: s.file, why: t(`hold.${w}`) }, t("onHold", { s: name })) }))) };
    ask(name, t("jobSheet", { j: s.job, n: s.no }), [
      ...(s.state === "run" ? [] : [{ t: t("alreadyCut"), icon: "ok", run: () => void cut() }]),
      ...(s.state === "wait" ? [] : [{ t: t(s.state === "run" || s.runS > 0 || s.step !== null ? "notBegun" : "putWait"), icon: "back", run: () => void act("sheet.wait", { machine: s.m, file: s.file }, t("waits", { s: name })) }]),
      { t: t("jobEarlier"), icon: "up", off: i <= 0, run: put(-1) }, { t: t("jobLater"), icon: "down", off: i >= l.length - 1, run: put(1) },
      ...(s.state === "hold" ? [] : [hold]),
      ...(s.done > 0 ? [{ t: t("oneBack"), icon: "x", run: () => void act("sheet.uncut", { machine: s.m, file: s.file }, t("uncut", { s: name })) }] : []),
    ]);
  };

  const tap = ([x, y]: [number, number]) => {
    const l = table?.placed ?? [], c = document.createElement("canvas").getContext("2d")!;
    const hit = [...l].reverse().find((p) => x >= p.box[0] && x <= p.box[2] && y >= p.box[1] && y <= p.box[3] && c.isPointInPath(p.path, x, y, "evenodd"));
    const no = hit?.name ? partName(hit.name).no : null, again = no === ui.pick && (hit === spot || !spot);
    setSpot(again ? null : hit ?? null);
    set({ pick: again ? null : no });
  };
  const paint = (g: CanvasRenderingContext2D, v: At) => { if (table) (src === "nc" ? paintNc : paintNest)(g, v, table); };
  const plate = (g: CanvasRenderingContext2D, u: number, w: number, h: number) => { g.fillStyle = col("steel"); g.fillRect(0, 0, w, h); g.strokeStyle = col("ink2"); g.lineWidth = u * 1.5; g.strokeRect(0, 0, w, h); };
  const words = (g: CanvasRenderingContext2D, v: At, p: Placed, color: string) => {
    const w = p.box[2] - p.box[0], h = p.box[3] - p.box[1], no = partName(p.name).no, tall = h > w * 1.6, a = tall ? h : w, b = tall ? w : h, fs = Math.min(b * 0.24, (a / Math.max(6, no.length)) * 1.55, 60);
    if (!names || !no || fs * v.s < 6.5) return;
    g.save(); g.translate((p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2); if (tall) g.rotate(-Math.PI / 2);
    g.font = `600 ${fs}px Barlow, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    if (color === "#fff") { g.strokeStyle = "#10202a66"; g.lineWidth = fs * 0.14; g.strokeText(no, 0, 0); }
    g.fillStyle = color; g.fillText(no, 0, 0); g.restore();
  };
  function paintNest(g: CanvasRenderingContext2D, v: At, T: Table) {
    const u = 1 / v.s;
    plate(g, u, T.w, T.h);
    for (const p of T.placed) {
      const on = isPick(p.name), number = numberOf(p), faded = ui.pick !== null ? !on : ui.glow !== null && number !== ui.glow;
      g.globalAlpha = faded ? 0.3 : 1; g.fillStyle = colorOf(number); g.fill(p.path, "evenodd"); g.globalAlpha = 1;
      g.strokeStyle = on ? "#f2b705" : "#10202699"; g.lineWidth = u * (on ? 4 : 1); g.stroke(p.path);
      words(g, v, p, "#fff");
    }
    // no part found, as in a program with nothing but open cuts: then at least the cuts are shown
    if (!T.placed.length) for (const c of T.nc.cuts) { line(g, c); g.strokeStyle = col("ink"); g.lineWidth = u * 1.4; g.stroke(); }
  }
  /** as the program cuts it: every cut with its leads, in order; green is cut, orange is next */
  function paintNc(g: CanvasRenderingContext2D, v: At, T: Table) {
    const u = 1 / v.s, nc = T.nc;
    plate(g, u, nc.w, nc.h); g.lineJoin = g.lineCap = "round";
    const now = new Set(nc.cuts.slice(0, step).map((c) => c.part));
    for (const p of nc.parts) {
      const done = p.last < step;
      g.beginPath(); for (const q of [p.out, ...p.holes]) { q.forEach((a, i) => (i ? g.lineTo(...a) : g.moveTo(...a))); g.closePath(); }
      g.fillStyle = done ? "#58a03a" : now.has(p) ? "#f7d774" : "#f4f7f7"; g.fill("evenodd");
      if (p.name && isPick(p.name)) { g.strokeStyle = "#f2b705"; g.lineWidth = u * 8; g.stroke(); }
    }
    nc.cuts.forEach((c, i) => {
      const at = i >= step && i < until;
      line(g, c); g.setLineDash(c.kind === "rest" ? [u * 9, u * 6] : []);
      g.strokeStyle = at ? "#e8590c" : c.kind === "mark" ? "#1467c8" : c.kind === "rest" ? "#c2412d" : i < step ? "#235c10" : "#3b4a51"; g.lineWidth = u * (at ? 4 : 1.4); g.stroke(); g.setLineDash([]);
      if (c.kind !== "mark") { g.beginPath(); g.arc(...c.pts[0], u * (i === step ? 6 : 2.4), 0, 7); g.fillStyle = g.strokeStyle; g.fill(); }
    });
    const c = nc.cuts[step];
    if (c && step) { const a = nc.cuts[step - 1].pts; g.beginPath(); g.moveTo(...a[a.length - 1]); g.lineTo(...c.pts[0]); g.setLineDash([u * 5, u * 5]); g.strokeStyle = "#e8590c"; g.lineWidth = u * 1.6; g.stroke(); g.setLineDash([]); }
    if (ui.glow !== null) for (const p of T.placed) if (p.nc && numberOf(p) === ui.glow) { g.strokeStyle = "#f2b705"; g.lineWidth = u * 5; g.stroke(p.path); }   // the order that was looked for
    for (const p of T.placed) if (p.nc) words(g, v, p, "#10202a");
    // the step that finishes it, in the corner of each part that is large enough on the screen
    for (const p of nc.parts) {
      const w = (p.box[2] - p.box[0]) * v.s, h = (p.box[3] - p.box[1]) * v.s, r = Math.min(13, Math.min(w, h) * 0.2);
      if (r < 6) continue;
      const no = nc.starts.filter((x) => x <= p.last).length, x = p.box[0] + (r + 4) * u, y = p.box[1] + (r + 4) * u;
      g.beginPath(); g.arc(x, y, r * u, 0, 7); g.fillStyle = "#10202a"; g.fill();
      g.fillStyle = "#fff"; g.font = `700 ${r * u * (no > 99 ? 0.95 : 1.2)}px Barlow, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(no), x, y + r * u * 0.08);
    }
    // where the machine's 0,0 is
    g.beginPath(); g.moveTo(-u * 14, nc.h); g.lineTo(u * 14, nc.h); g.moveTo(0, nc.h - u * 14); g.lineTo(0, nc.h + u * 14); g.strokeStyle = "#d8412f"; g.lineWidth = u * 3; g.stroke();
  }

  // a program with the chosen part only
  const one = () => {
    const l = (table?.placed ?? []).filter((p) => p.nc && p.name && isPick(p.name)), p = l.find((x) => x === spot) ?? l[0];
    if (!p?.nc) { d.say(t("onePick")); return; }
    const no = placeOf(table!.nc, p.nc);
    if (no === null) { d.say(t("e.oneShared")); return; }
    open(<OneDialog s={s} no={no} name={p.name} done={(file) => set({ file, tab: "wait", q: "", pick: null, glow: null, see: null })} />);
  };
  const nc = table?.nc, c = nc?.cuts[step], draws = byDrawing(s.parts), picked = draws.find(([no]) => no === ui.pick)?.[1][0], kn = picked && known(picked), sib = d.s.sheets.filter((x) => x.m === s.m && x.job === s.job && !x.one), tabs = new Set(sib.map((x) => x.no)).size;
  const where = (x: NcCut) => (x.place && x.block !== undefined && x.block % 10 === 0 && on?.nc?.restart ? on.nc.restart.replace("{part}", String(x.place.no)).replace("{contour}", String(x.block / 10)) : x.block !== undefined ? t("blockN", { n: x.block }) : t("lineN", { n: x.line + 1 }));
  return (
    <>
      <header id="head">{menu}
        <div className="t"><h2>{name} {s.times > 1 && <span className="pill">{t("sheetsOf", { a: s.done, b: s.times })}</span>}<StatePill s={s} /></h2>
          <p className="sm">{[s.one ? t("oneOf", { s: label(s.one) }) : t(tabs > 1 ? "jobSheetOf" : "jobSheet", { j: s.job, n: s.no, m: tabs }) + (s.half ? `, ${t("halfOf", { a: firstHalf(s) ? 1 : 2 })}` : ""), matText(s), s.w ? `${num(s.w, 0)} × ${num(s.h, 0)}` : "", s.parts.length ? pcs(count(s.parts)) : ""].filter(Boolean).join(" · ")}</p></div>
        <span className="gap" />
        {!may && <span className="pill lk">{can ? t("lockedTo", { m: d.s.machines.find((x) => x.id === device.home)?.name ?? "?" }) : t("viewOnlyNote")}</span>}
        {can && s.parts.length > 0 && <button className="btn rep" onClick={report}><Icon n="warn" />{t("badPart")}</button>}
        {may && (s.state === "cut" ? <button className="btn" onClick={() => void act("sheet.uncut", { machine: s.m, file: s.file }, t("uncut", { s: name }))}>{t("notCut")}</button>
          : <>{s.state === "run" ? <button className="btn go" disabled={lock} onClick={() => void cut()}><Icon n="ok" />{t("isCut")}</button> : <button className="btn go start" disabled={lock} onClick={() => void start()}><Icon n="play" />{t(s.runS > 0 || s.step !== null ? "goOn" : "begin")}</button>}<button className="btn sq" aria-label={t("more")} onClick={more}><Icon n="more" /></button></>)}
      </header>
      {src === "rep" && table ? <section id="stage"><Report s={s} T={table} see={see} /></section>
        : <Stage id={k + (src === "nc" ? `n${turned?.deg ?? ""}` : "")} w={table ? (src === "nc" ? table.nc.w : table.w) : 0} h={table ? (src === "nc" ? table.nc.h : table.h) : 0} paint={paint} tap={tap} rows={rows} code={src === "nc" && code && !!nc}>
          {bad && <p className="empty over">{bad}</p>}{!table && !bad && <p className="empty over">{t("readingProgram")}</p>}
          {src === "nc" && code && nc && <Code lines={nc.lines} at={c ? c.line : nc.lines.length - 1} />}
        </Stage>}
      <div id="src" ref={over}>
        <div className="seg" role="group" aria-label={t("show")}>{(["nest", "nc", "rep"] as const).map((x) => <button key={x} aria-pressed={src === x} onClick={() => set({ src: x })}>{t(`src.${x}`)}</button>)}</div>
        {src !== "rep" && table && table.placed.some((x) => x.name) && <button className="btn" aria-pressed={names} onClick={() => { setDevice({ names: !names }); setNames(!names); }}><Icon n="tag" />{t("names")}</button>}
        {src === "nc" && nc && <button className="btn" aria-pressed={code} onClick={() => setCode(!code)}><Icon n="code" />{t("code")}</button>}
        {src === "nc" && !s.gone && s.turns.length > 0 && <div className="seg" role="group" aria-label={t("turnWhich")}>{[0, ...s.turns.map((x) => x.deg)].map((x) => <button key={x} aria-pressed={(turned?.deg ?? 0) === x} onClick={() => { setPlay(false); setDegs((o) => ({ ...o, [k]: x })); }}>{x ? `${x}°` : t("turnNone")}</button>)}</div>}
        {src === "nc" && may && !s.gone && !s.half && (s.state === "wait" || s.state === "hold") && table && on?.can.includes("turn") && <button className="btn" onClick={() => open(<TurnDialog s={s} rest={table.nc.cuts.some((x) => x.kind === "rest")} done={(x) => setDegs((o) => ({ ...o, [k]: x }))} />)}><Icon n="rot" />{t("turn")}</button>}
        {src === "nc" && may && !s.gone && !s.one && !turned && nc && on?.can.includes("one") && <button className="btn" onClick={one}><Icon n="one" />{t("one")}</button>}
        {turned && <span className={`pill ${turned.ok ? "cut" : "run"}`}>{t(turned.ok ? "turnLoad" : "turnOld", { f: turned.file })}</span>}
        {src === "rep" && table && !inApp && <button className="btn" onClick={() => window.print()}><Icon n="print" />{t("print")}</button>}
        {src === "nc" && table && table.same !== null && <span className={`pill ${table.same ? "cut" : "run"}`}>{table.same ? (s.half ? t("halfPill", { a: firstHalf(s) ? 1 : 2, o: label(s.half) }) : t("sameAsNest")) : t("checkNest", { a: table.found, b: table.placed.length })}</span>}
      </div>
      {src === "nc" && nc && <div id="strip"><div className="sl">
        <div className="seg" role="group" aria-label={t("stepBy")}>{[false, true].map((x) => <button key={String(x)} aria-pressed={fine === x} onClick={() => { setPlay(false); setByCut({ k, on: x }); if (!x && step < n) move(() => starts[group] ?? 0); }}>{t(x ? "byCut" : "byPart")}</button>)}</div>
        <button className="btn sq" aria-label={t(fine ? "cutBack" : "partBack")} onClick={() => { setPlay(false); move(back); }}><Icon n="back" /></button>
        <input type="range" min={0} max={fine ? n : starts.length} value={fine ? step : group} aria-label={t(fine ? "cutsMade" : "stepsMade")} onChange={(e) => { const x = +e.target.value; setPlay(false); move(() => (fine ? x : starts[x] ?? n)); }} />
        <button className="btn sq" aria-label={t(fine ? "cutNext" : "partNext")} onClick={() => { setPlay(false); move(forth); }}><Icon n="go" /></button>
        <button className="btn sq" aria-label={t(play ? "stop" : "play")} onClick={() => { if (!play && step >= n) move(() => 0); setPlay(!play); }}><Icon n={play ? "pause" : "play"} /></button></div></div>}
      {src === "nest" && draws.length > 0 && <div id="strip">{draws.map(([no, l]) => { const x = known(l[0]), o = numberOf(l[0]), b = scrapOf(d.s.scrap, s, no); return (
        <button key={no} className="pc" aria-pressed={ui.pick === no} onClick={() => set({ pick: ui.pick === no ? null : no })}><i style={{ background: colorOf(o) }} /><b>{no} {x?.d.name}</b><span>{[pcs(count(l)), o ?? t("noOrder"), b ? t("badN", { n: b }) : ""].filter(Boolean).join(" · ")}</span></button>); })}</div>}
      <footer id="foot">
        {src === "nc" && nc ? <><p><b>{fine ? t("cutsN", { a: step, b: n }) : t("partsN", { a: nc.parts.filter((x) => x.last < step).length, b: nc.parts.length })}</b><br /><span className="sm">{picked ? (kn ? `${kn.d.no} ${kn.d.name}, ${kn.order.number}${kn.order.offer && ` · ${kn.order.offer}`}${kn.sklop ? `, ${kn.sklop}` : ""}` : t("notInKos", { n: ui.pick })) : c ? t("nextCut", { w: [partName(c.part?.name || c.place?.name || "").no, (fine || c.kind === "rest" || !(c.part?.name || c.place?.name)) && t(c.what === "hole" ? "c.hole" : c.what === "outline" ? "c.outline" : c.kind === "mark" ? "c.mark" : c.kind === "rest" ? "c.rest" : "c.cut")].filter(Boolean).join(", "), a: where(c) }) : t("allCut")}</span></p>
          {may && s.state !== "cut" && (step > 0 && step < n && step !== s.step ? <button className="btn main" onClick={() => void act("sheet.part", { machine: s.m, file: s.file, step, steps: n }, t("partSaved", { s: name, a: step, b: n }))}>{t("savePart")}</button>
            : s.step !== null && <button className="btn" onClick={() => { void act("sheet.part", { machine: s.m, file: s.file, step: 0, steps: n || 1 }, t("partCleared", { s: name })); setSteps((x) => ({ ...x, [k]: 0 })); }}>{t("clearPart")}</button>)}</>
          : <p className="sm">{src === "rep" ? t("repHint") : picked ? (kn ? `${kn.d.no} ${kn.d.name}, ${kn.order.number}${kn.order.offer && ` · ${kn.order.offer}`}${kn.sklop ? `, ${kn.sklop}` : ""}` : t("notInKos", { n: ui.pick })) : s.state === "cut" ? t("cutBy", { n: s.by, d: when(s.when!) }) : s.state === "run" ? [t("runsSince", { n: s.by, d: when(s.runAt!), t: span(clockOf(s).done) }), (clockOf(s).left ?? 0) > 0 && t("runsLeft", { t: span(clockOf(s).left!) })].filter(Boolean).join(" ") : s.by ? t("lastBy", { n: s.by, d: when(s.when!) }) : t("tapPart")}</p>}
        {src !== "rep" && kn && <button className="btn" onClick={() => see(ui.pick!)}><Icon n="draw" />{t("openDrawing")}</button>}
      </footer>
    </>
  );
}
const line = (g: CanvasRenderingContext2D, c: NcCut) => { g.beginPath(); c.pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); };

/** The program itself; the line of the next cut is marked. Only the lines in sight are in the page: a program can have 100,000 of them. */
function Code({ lines, at }: { lines: string[]; at: number }) {
  const { t } = useDetel(), box = useRef<HTMLDivElement>(null), H = 24, [top, setTop] = useState(0), [h, setH] = useState(600);
  useEffect(() => { const b = box.current!; setH(b.clientHeight); b.scrollTop = at * H - b.clientHeight / 2; }, [at]);
  const a = Math.max(0, Math.floor(top / H) - 10), b = Math.min(lines.length, a + Math.ceil(h / H) + 20);
  return <div id="code" ref={box} tabIndex={0} role="region" aria-label={t("code")} onScroll={(e) => setTop(e.currentTarget.scrollTop)}><div style={{ height: lines.length * H, paddingTop: a * H }}>{lines.slice(a, b).map((l, i) => <div key={a + i} className={a + i === at ? "on" : undefined}>{l}</div>)}</div></div>;
}
