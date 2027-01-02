import { useDetel } from "./ctx";
import { num } from "./logic";
import type { Ui } from "./main";

/** What a sheet or a plate is made of. "" is "all", so a material nobody wrote down is "?" here. */
interface Made { mat: string; t: number }
const matOf = (x: Made) => x.mat || "?", thickOf = (x: Made) => String(x.t || 0);
export const thickText = (t: number) => (t > 0 ? `${num(t)} mm` : "? mm");
export const madeKey = (x: Made) => `${matOf(x)}|${thickOf(x)}`;
export const byMade = (a: Made, b: Made) => (matOf(a) < matOf(b) ? -1 : matOf(a) > matOf(b) ? 1 : a.t - b.t);

/** The chosen material and thickness, as far as the list has them: what is no longer there does not hide the rest. */
export function picked<X extends Made>(l: X[], ui: Pick<Ui, "mat" | "thick">) {
  const mat = l.some((x) => matOf(x) === ui.mat) ? ui.mat : "", of = mat ? l.filter((x) => matOf(x) === mat) : l, thick = of.some((x) => thickOf(x) === ui.thick) ? ui.thick : "";
  return { mat, thick, list: thick ? of.filter((x) => thickOf(x) === thick) : of };
}

/** Two menus side by side: the material, and the thickness there is of it. */
export function MatPick({ l, ui, set }: { l: Made[]; ui: Ui; set: (u: Partial<Ui>) => void }) {
  const { t } = useDetel(), { mat, thick } = picked(l, ui), of = mat ? l.filter((x) => matOf(x) === mat) : l;
  const count = (k: (x: Made) => string, l: Made[]) => { const m = new Map<string, number>(); for (const x of l) m.set(k(x), (m.get(k(x)) ?? 0) + 1); return [...m]; };
  return (
    <div className="mats">
      <select aria-label={t("sort.mat")} value={mat} onChange={(e) => set({ mat: e.target.value, thick, sel: [] })}><option value="">{t("everyMat")}</option>{count(matOf, l).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}</select>
      <select aria-label={t("sort.t")} value={thick} onChange={(e) => set({ thick: e.target.value, mat, sel: [] })}><option value="">{t("everyT")}</option>{count(thickOf, of).sort((a, b) => +a[0] - +b[0]).map(([k, n]) => <option key={k} value={k}>{thickText(+k)} ({n})</option>)}</select>
    </div>
  );
}
