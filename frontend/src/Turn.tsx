import { useEffect, useRef, useState } from "react";
import { api, ApiError, type Sheet } from "./api";
import { errorText, useDetel } from "./ctx";
import type { Nc } from "./draw/nc";
import { ncOf } from "./draw/nest";
import { Icon } from "./icons";
import { label, num } from "./logic";
import { useColor } from "./Stage";

/** The program turned by 90 degrees, looked at before it is saved beside the original. The server calculates it; the tablet only shows it. */
export function TurnDialog({ s, rest, done }: { s: Sheet; rest: boolean; done: (deg: number) => void }) {
  const { t, close, ask, say, fail, reload, s: all } = useDetel(), nc_ = all.machines.find((m) => m.id === s.m)!.nc!, [deg, setDeg] = useState(90), [r, setR] = useState<{ deg: number; nc?: Nc; bad?: string } | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    let off = false, stop = () => {};
    api<{ text: string }>("GET", `/turn?machine=${s.m}&file=${encodeURIComponent(s.file)}&deg=${deg}`).then(async (x) => { if (off) return; const r = ncOf(x.text, nc_); stop = r.stop; const nc = await r.nc; if (!off) setR({ deg, nc }); }).catch((e: unknown) => { if (!off) setR({ deg, bad: errorText(e) }); });
    return () => { off = true; stop(); };
  }, [deg, s.m, s.file, s.at]);
  const save = (replace: boolean) => {
    setBusy(true);
    api<{ file: string }>("POST", "/turn", { machine: s.m, file: s.file, deg, replace }).then(async (x) => { await reload(); close(); done(deg); say(t("turnSaved", { f: x.file })); })
      .catch((e: unknown) => {
        setBusy(false);
        if (e instanceof ApiError && e.code === "turnThere") ask(t("turnThereQ", { f: String(e.args?.file) }), t("turnThereT"), [{ t: t("turnReplace"), icon: "rot", run: () => save(true) }]);
        else fail(e);
      });
  };
  const now = r?.deg === deg ? r : null, nc = now?.nc, far = nc ? nc.parts.reduce((m, p) => [Math.max(m[0], p.box[2]), Math.max(m[1], nc.h - p.box[1])], [0, 0]) : null;
  return (
    <div id="turn">
      <h2>{t("turnTitle", { s: label(s.file) })}</h2>
      <div className="seg" role="group" aria-label={t("turnBy")}>{[90, 180, 270].map((x) => <button key={x} aria-pressed={deg === x} onClick={() => setDeg(x)}>{x}°</button>)}</div>
      <div className="pv">{nc ? <Preview nc={nc} /> : <p className="empty">{now?.bad ?? t("readingProgram")}</p>}</div>
      {nc && <p>{t("turnNeeds", { w: num(far![0], 0), h: num(far![1], 0) })} {rest && t("turnRest")}</p>}
      <p className="sm">{t("turnFirst")}</p>
      <button className="btn main" disabled={!nc || busy} onClick={() => save(false)}><Icon n="rot" />{t("turnSave", { f: s.file.replace(/(\.[^.]*)?$/, (e) => `_R${deg}${e}`) })}</button>
      <button className="btn" onClick={close}>{t("cancel")}</button>
    </div>
  );
}

export function Preview({ nc }: { nc: Nc }) {
  const cv = useRef<HTMLCanvasElement>(null), col = useColor(), { t } = useDetel();
  useEffect(() => {
    const c = cv.current!, W = c.clientWidth, H = c.clientHeight, k = Math.min(2, window.devicePixelRatio || 1), g = c.getContext("2d")!, s = Math.min((W - 20) / nc.w, (H - 20) / nc.h), u = 1 / s;
    c.width = W * k; c.height = H * k;
    g.setTransform(k, 0, 0, k, 0, 0); g.translate((W - nc.w * s) / 2, (H - nc.h * s) / 2); g.scale(s, s);
    g.fillStyle = col("steel"); g.fillRect(0, 0, nc.w, nc.h); g.strokeStyle = col("ink2"); g.lineWidth = u * 1.5; g.strokeRect(0, 0, nc.w, nc.h);
    g.fillStyle = "#f4f7f7";
    for (const p of nc.parts) { g.beginPath(); for (const q of [p.out, ...p.holes]) { q.forEach((a, i) => (i ? g.lineTo(...a) : g.moveTo(...a))); g.closePath(); } g.fill("evenodd"); }
    g.strokeStyle = "#3b4a51"; g.lineWidth = u * 1.2;
    for (const x of nc.cuts) { g.beginPath(); x.pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); }
    // where the machine's 0,0 is
    g.beginPath(); g.moveTo(-u * 9, nc.h); g.lineTo(u * 9, nc.h); g.moveTo(0, nc.h - u * 9); g.lineTo(0, nc.h + u * 9); g.strokeStyle = "#d8412f"; g.lineWidth = u * 3; g.stroke();
  }, [nc, col]);
  return <canvas ref={cv} role="img" aria-label={t("turnPreview")} />;
}
