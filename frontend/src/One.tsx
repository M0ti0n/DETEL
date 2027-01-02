import { useEffect, useState } from "react";
import { api, ApiError, type Sheet } from "./api";
import { errorText, useDetel } from "./ctx";
import type { Nc, NcPart } from "./draw/nc";
import { ncOf } from "./draw/nest";
import { Icon } from "./icons";
import { label, num, partName } from "./logic";
import { Preview } from "./Turn";

/** Which placement of the program cuts this part. Null: it is not cut alone (a common cut, a hole cut with those of other parts) or not by a placement at all. */
export function placeOf(nc: Nc, p: NcPart): number | null {
  const own = nc.cuts.filter((c) => c.part === p), last = own[own.length - 1]?.place;
  if (!last || own.some((c) => !c.place || c.place.name !== last.name) || nc.cuts.some((c) => c.place && c.part && c.part !== p && own.some((q) => q.place === c.place))) return null;
  return last.no;
}

/** One part of the sheet as a program of its own at 0,0, looked at before it is saved. The server calculates it; the tablet only shows it. */
export function OneDialog({ s, no, name, done }: { s: Sheet; no: number; name: string; done: (file: string) => void }) {
  const { t, close, ask, say, fail, reload, s: all } = useDetel(), nc_ = all.machines.find((m) => m.id === s.m)!.nc!, [deg, setDeg] = useState(0), [r, setR] = useState<{ deg: number; file?: string; nc?: Nc; bad?: string } | null>(null), [busy, setBusy] = useState(false), p = partName(name);
  useEffect(() => {
    let off = false, stop = () => {};
    api<{ file: string; text: string }>("GET", `/one?machine=${s.m}&file=${encodeURIComponent(s.file)}&no=${no}&deg=${deg}`).then(async (x) => { if (off) return; const r = ncOf(x.text, nc_); stop = r.stop; const nc = await r.nc; if (!off) setR({ deg, file: x.file, nc }); }).catch((e: unknown) => { if (!off) setR({ deg, bad: errorText(e) }); });
    return () => { off = true; stop(); };
  }, [deg, no, s.m, s.file, s.at]);
  const save = (replace: boolean) => {
    setBusy(true);
    api<{ file: string }>("POST", "/one", { machine: s.m, file: s.file, no, deg, replace }).then(async (x) => { await reload(); close(); done(x.file); say(t("turnSaved", { f: x.file })); })
      .catch((e: unknown) => {
        setBusy(false);
        if (e instanceof ApiError && e.code === "turnThere") ask(t("turnThereQ", { f: String(e.args?.file) }), t("turnThereT"), [{ t: t("turnReplace"), icon: "one", run: () => save(true) }]);
        else fail(e);
      });
  };
  const now = r?.deg === deg ? r : null, nc = now?.nc;
  return (
    <div id="turn">
      <h2>{t("one")}: {p.no} {p.pos}</h2>
      <div className="seg" role="group" aria-label={t("turnBy")}>{[0, 90, 180, 270].map((x) => <button key={x} aria-pressed={deg === x} onClick={() => setDeg(x)}>{x ? `${x}°` : t("turnNone")}</button>)}</div>
      <div className="pv">{nc ? <Preview nc={nc} /> : <p className="empty">{now?.bad ?? t("readingProgram")}</p>}</div>
      {nc && <p>{t("oneNeeds", { w: num(nc.w, 0), h: num(nc.h, 0) })}</p>}
      <p className="sm">{t("oneFirst", { s: label(s.file) })}</p>
      <button className="btn main" disabled={!nc || busy} onClick={() => save(false)}><Icon n="one" />{nc ? t("turnSave", { f: now!.file! }) : t("save")}</button>
      <button className="btn" onClick={close}>{t("cancel")}</button>
    </div>
  );
}
