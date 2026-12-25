import { useState } from "react";
import type { Sheet } from "./api";
import { useDetel } from "./ctx";
import { count, label, partName, pcs, scrapOf } from "./logic";

const WHY = ["bend", "heat", "size", "damaged", "notThrough", "burr", "other"] as const;
/** An unusable part: how many, and why. It waits in the list of the machine until somebody closes it. */
export function ScrapDialog({ s, no, bend }: { s: Sheet; no: string; bend?: boolean }) {
  const { t, act, close, ix, s: st } = useDetel(), l = s.parts.filter((p) => partName(p.name).no === no), most = Math.max(1, count(l) * s.times - scrapOf(st.scrap, s, no));
  const [part, setPart] = useState(l[0].name), [n, setN] = useState(1), [why, setWhy] = useState(""), known = ix.find(part, l[0].order);
  return (
    <>
      <h2>{t("badPart")}</h2><p>{no} {known?.d.name}, {label(s.file)}</p>
      {new Set(l.map((p) => p.name)).size > 1 && <div className="why">{l.filter((p, i) => l.findIndex((x) => x.name === p.name) === i).map((p) => <button key={p.name} className="btn" aria-pressed={p.name === part} onClick={() => setPart(p.name)}>{partName(p.name).pos || p.name}</button>)}</div>}
      <div className="stp"><button className="btn" aria-label={t("less")} disabled={n < 2} onClick={() => setN(n - 1)}>−</button><output>{n}</output><button className="btn" aria-label={t("moreN")} disabled={n >= most} onClick={() => setN(n + 1)}>+</button></div>
      <div className="why">{WHY.filter((w) => bend || w !== "bend").map((w) => <button key={w} className="btn" aria-pressed={why === w} onClick={() => setWhy(w)}>{t(`why.${w}`)}</button>)}</div>
      <button className="btn main" disabled={!why} onClick={() => { close(); void act("scrap.add", { machine: s.m, file: s.file, part, n, why: t(`why.${why as "heat"}`) }, t("reported", { n: pcs(n), p: no })); }}>{t("reportBad")}</button>
      <button className="btn" onClick={close}>{t("cancel")}</button>
    </>
  );
}
