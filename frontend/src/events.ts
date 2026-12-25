import { isKey, type T } from "./i18n";
/** what one act was, as a sentence for the history */
export function eventText(t: T, act: string, a: Record<string, unknown>): string {
  if (act === "undo") return t("ev.undo", { x: eventText(t, String(a.act), a.args as Record<string, unknown>) });
  const k = act === "sheet.part" && a.step === 0 ? "ev.sheet.partClear" : act === "sheet.cut" && Number(a.of) > 1 ? "ev.sheet.cutOf" : `ev.${act}`;
  return isKey(k) ? t(k, a) : act;
}
