import { useDetel } from "./ctx";
import { num, steel } from "./logic";
import type { Ui } from "./main";

/** What a sheet or a plate is made of. "" is "all", so a material nobody wrote down is "?" here. S355JR is among S355, as at the press brake. */
interface Made { mat: string; t: number }
const matOf = (x: Made) => steel(x.mat) || "?", thickOf = (x: Made) => String(x.t || 0);
export const thickText = (t: number) => (t > 0 ? `${num(t)} mm` : "? mm");
export const madeKey = (x: Made) => `${matOf(x)}|${thickOf(x)}`;
export const byMade = (a: Made, b: Made) => (matOf(a) < matOf(b) ? -1 : matOf(a) > matOf(b) ? 1 : a.t - b.t);

/** Those of the chosen material and thickness. When there are none left the choice stays: a sheet of another material must not open in place of the last one. */
export const picked = <X extends Made>(l: X[], ui: Pick<Ui, "mat" | "thick">) => l.filter((x) => (!ui.mat || matOf(x) === ui.mat) && (!ui.thick || thickOf(x) === ui.thick));
export const pickText = (ui: Pick<Ui, "mat" | "thick">) => [ui.mat, ui.thick && thickText(+ui.thick)].filter(Boolean).join(", ");

/** Two menus side by side: the material, and the thickness there is of it. */
export function MatPick({ l, ui, set }: { l: Made[]; ui: Ui; set: (u: Partial<Ui>) => void }) {
  const { t } = useDetel(), { mat, thick } = ui, of = (m: string) => (m ? l.filter((x) => matOf(x) === m) : l);
  // the chosen one is always there to see, also when the list has none of it
  const count = (k: (x: Made) => string, l: Made[], on: string) => { const m = new Map<string, number>(on ? [[on, 0]] : []); for (const x of l) m.set(k(x), (m.get(k(x)) ?? 0) + 1); return [...m]; };
  const choose = (m: string) => set({ mat: m, thick: of(m).some((x) => thickOf(x) === thick) ? thick : "", sel: [] });
  return (
    <div className="mats">
      <select aria-label={t("sort.mat")} value={mat} onChange={(e) => choose(e.target.value)}><option value="">{t("everyMat")}</option>{count(matOf, l, mat).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}</select>
      <select aria-label={t("sort.t")} value={thick} onChange={(e) => set({ thick: e.target.value, sel: [] })}><option value="">{t("everyT")}</option>{count(thickOf, of(mat), thick).sort((a, b) => +a[0] - +b[0]).map(([k, n]) => <option key={k} value={k}>{thickText(+k)} ({n})</option>)}</select>
    </div>
  );
}

/** In place of the list when it has none of the chosen material, but has others. */
export function NoneOf({ ui, set }: { ui: Ui; set: (u: Partial<Ui>) => void }) {
  const { t } = useDetel();
  return <><p className="empty">{t("noneOf", { m: pickText(ui) })}</p><button className="btn chk" onClick={() => set({ mat: "", thick: "", sel: [] })}>{t("everyMade")}</button></>;
}
