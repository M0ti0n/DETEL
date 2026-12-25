import { isKey, type T } from "./i18n";
/** what one act was, as a sentence for the history */
export function eventText(t: T, act: string, a: Record<string, unknown>): string {
  if (act === "undo") return t("ev.undo", { x: eventText(t, String(a.act), a.args as Record<string, unknown>) });
  if (act === "bend.set" || act === "bend.flat") {
    const part = `${String(a.part)}${Number(a.more) > 0 ? ` ${t("andMore", { n: a.more })}` : ""}`;
    return act === "bend.flat" ? t(a.flat ? "ev.bend.flat" : "ev.bend.notFlat", { part }) : t(a.back ? "ev.bend.back" : "ev.bend.set", { part, n: a.n });
  }
  if (act === "sheet.run" && a.cut) return t("ev.sheet.runAfter", a);
  if (act === "sheet.uncut" && a.on) return t("ev.sheet.uncutOn", a);
  if (act === "sheet.cut" && a.auto) return t("ev.sheet.auto", a);
  const k = act === "sheet.part" && a.step === 0 ? "ev.sheet.partClear" : act === "sheet.cut" && Number(a.of) > 1 ? "ev.sheet.cutOf" : `ev.${act}`;
  return isKey(k) ? t(k, a) : act;
}
