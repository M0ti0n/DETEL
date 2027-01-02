import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type Order } from "./api";
import { errorText, useDetel } from "./ctx";
import { inApp } from "./device";
import type { FileInfo } from "./draw/sheet";
import { Icon } from "./icons";
import { drawingsOf, norm, pcs, pieces } from "./logic";
import { View3d } from "./View3d";
import { Viewer } from "./Viewer";

export interface OrderFiles { folder: boolean; files: FileInfo[]; of: Record<string, string[]>; of3: Record<string, string[]>; missing: string[]; other: string[] }
const kept = new Map<number, OrderFiles>();
/** the files of an order: what is known at once, and what the folder says now */
export function useFiles(ord: number | undefined, order?: Order, open?: string): { files: OrderFiles | null; bad: string } {
  const [r, setR] = useState<{ ord?: number; files: OrderFiles | null; bad: string }>({ files: null, bad: "" });
  // the order may be read from KOS, or changed there, while it is open: the server matches the files with its drawings
  const nos = useMemo(() => (order ? drawingsOf(order).map((d) => d.no).join("|") : ""), [order]);
  useEffect(() => {
    if (!ord) return;
    let off = false;
    setR({ ord, files: kept.get(ord) ?? null, bad: "" });
    api<OrderFiles>("GET", `/orders/${ord}/files`).then((files) => { kept.set(ord, files); if (!off) setR({ ord, files, bad: "" }); }).catch((e: unknown) => { if (!off) setR({ ord, files: null, bad: errorText(e) }); });
    return () => { off = true; };
  }, [ord, nos]);
  // looked at again with every drawing that is opened, and when the screen wakes up: a file may have been changed, added or taken away
  const [wake, setWake] = useState(0), was = useRef<number>(undefined);
  useEffect(() => { const f = () => { if (!document.hidden) setWake((n) => n + 1); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, []);
  useEffect(() => {
    if (was.current !== ord || !ord) { was.current = ord; return; }
    let off = false;
    api<OrderFiles>("GET", `/orders/${ord}/files`).then((files) => { kept.set(ord, files); if (!off) setR({ ord, files, bad: "" }); }).catch(() => { /* what is known stays; opening a file says what is wrong */ });
    return () => { off = true; };
  }, [ord, open, wake]);
  return r.ord === ord ? r : { files: null, bad: "" };
}

/** A drawing with its measuring tools, or its 3D model. list: the drawings the arrows and a swipe go through; nav: another way through them; sub: what the line below the title says. */
export function DrawingView({ order, no, list, go, flat, setFlat, menu, back, busy, files, bad, scrap, nav, sub, extra, pos }: { pos?: string; nav?: { i: number; n: number; go: (k: 1 | -1) => void }; sub?: string; extra?: ReactNode; order: Order; no: string; list: string[]; go: (no: string) => void; flat: boolean; setFlat: (v: boolean) => void; menu: ReactNode; back?: () => void; busy: boolean; files: OrderFiles | null; bad: string; scrap?: () => void }) {
  const { t, s, can } = useDetel(), [name, setName] = useState(""), [own, setOwn] = useState<File | null>(null), pick = useRef<HTMLInputElement>(null);
  const hit = (order.sklopi ?? []).flatMap((k) => k.drawings.filter((d) => d.no === no).map((d) => ({ d, sk: k.name })))[0], i = nav ? nav.i : list.indexOf(no), many = nav ? nav.n : list.length, p = pieces(s, no);
  const names = files?.of[no] ?? [], models = files ? files.of3[no] ?? [] : [], loose = files?.files.filter((f) => f.kind === "step" && files.other.includes(f.name)).map((f) => f.name) ?? [];
  // models that belong to no drawing (often the whole assembly) can be opened from every drawing of the order
  const all3 = [...models, ...loose], file = names.includes(name) ? name : names[0];
  useEffect(() => { setOwn(null); }, [no, order.id]);
  const step = (k: 1 | -1) => { if (nav) { nav.go(k); return; } const n = list[i + k]; if (n) go(n); };
  const swap = (
    <><button onClick={() => { setOwn(null); setFlat(!flat); }}><Icon n={flat ? "cube" : "draw"} />{t(flat ? "3d" : "drawing")}</button><hr /></>
  );
  const picker = <input ref={pick} type="file" hidden accept=".step,.stp" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setOwn(f); setFlat(false); } e.target.value = ""; }} />;
  return (
    <>
      <header id="head">{menu}
        {back && <button className="btn" data-a="back" aria-label={t("backToSheet")} onClick={back}><Icon n="back" /><span>{t("backToSheet")}</span></button>}
        <button className="btn sq" aria-label={t("prevDrawing")} disabled={i <= 0} onClick={() => step(-1)}><Icon n="back" /></button>
        <div className="t"><h2>{no} {hit?.d.name}</h2><p className="sm">{sub ?? [order.number, order.offer, hit?.sk, hit && pcs(hit.d.qty), p && (p.got >= p.all ? t("allCutS") : t("cutSoFar", { a: p.got, b: p.all }))].filter(Boolean).join(" · ")}</p></div>
        {many > 1 && i >= 0 && <span className="sm">{i + 1} / {many}</span>}
        <button className="btn sq" data-a="next" aria-label={t("nextDrawing")} disabled={nav ? i >= many - 1 : i < 0 || i >= many - 1} onClick={() => step(1)}><Icon n="go" /></button>
        <span className="gap" />
        {can && scrap && <button className="btn rep" onClick={scrap}><Icon n="warn" />{t("badPart")}</button>}
        {extra}
      </header>
      {picker}
      {!flat && (own || all3.length > 0) ? <View3d key={order.id + no} ord={order.id} files={all3.flatMap((n) => files?.files.find((f) => f.name === n) ?? [])} own={own} close={() => setOwn(null)} hasDrawing={(x) => drawingOf(order, x) !== undefined} openDrawing={(x) => { setFlat(true); go(drawingOf(order, x)!); }}>{swap}</View3d>
        : !flat ? <><nav id="tools">{swap}</nav><section id="stage"><div id="no3"><h2>{t("no3d")}</h2><p>{bad || t("no3dHint")}</p>{inApp ? <p>{t("stepOnPc")}</p> : <button className="btn" onClick={() => pick.current!.click()}><Icon n="open" />{t("openStep")}</button>}</div></section><footer id="foot"><p className="sm">{t("still2d")}</p></footer></>
          : file ? <Viewer key={`${order.id}|${file}`} ord={order.id} files={names.map((n) => files!.files.find((f) => f.name === n)!).filter(Boolean)} name={file} setName={setName} busy={busy} swipe={step} extra={swap} pos={pos} />
            : <><nav id="tools">{swap}</nav><section id="stage"><div id="no3"><h2>{bad ? t("cannotRead") : files ? t("noDrawing") : t("readingFiles")}</h2><p>{bad || (files ? t(files.folder ? "noFile" : "noFolder") : "")}</p></div></section><footer id="foot" /></>}
    </>
  );
}
/** the order's own drawing with this number */
export const drawingOf = (o: Order, no: string) => { const k = norm(no); for (const s of o.sklopi ?? []) for (const d of s.drawings) if (norm(d.no) === k) return d.no; return undefined; };
