/**
 * styles.css is written for a 10" tablet. On other screens (device.ts knows how big a pixel is there) buttons keep a size for fingers and text one for eyes,
 * which is not the same: on a big screen buttons shrink to two thirds, text to four fifths, and never below 12 px. So each size becomes
 * a number times --u (heights, gaps, icons) or times --t (text, and widths that hold text).
 * Not touched: hairlines, shadows, the printed report, the program's lines (Cut.tsx counts their height) and what is drawn over a drawing.
 */
const LEAVE = /\.rp\b|\.lens\b|#lens\b|\.mk\b|\.now\b|#code\b/, SKIP = /^(--|border(?!-radius)|outline|box-shadow|stroke|letter-spacing)/;
const WIDE = /^(width|min-width|max-width|flex|flex-basis|grid-template|grid-template-columns)$/, PX = /(?<![\w.#-])(-?\d*\.?\d+)px/g;
const by = (n: number, v: "u" | "t") => `calc(${n}*var(--${v}))`;
function value(prop: string, v: string): string {
  if (SKIP.test(prop)) return v;
  if (prop === "font-size" || prop === "font") return v.replace(PX, (s, n) => (+n > 12 ? `max(12px,${by(+n, "t")})` : s));
  return v.replace(PX, (s, n) => (Math.abs(+n) <= 2 ? s : by(+n, WIDE.test(prop) && +n >= 74 ? "t" : "u")));
}
export function realSize(css: string): string {
  const print = css.indexOf("@media print{");
  let end = print, depth = 0;
  if (print >= 0) do { if (css[end] === "{") depth++; else if (css[end] === "}") depth--; end++; } while (depth || css[end - 1] !== "}");
  const part = (s: string) => s.replace(/([^{}]+)\{([^{}]*)\}/g, (all, sel: string, body: string) => (LEAVE.test(sel) ? all : `${sel}{${body.split(";").map((d) => { const i = d.indexOf(":"); return i < 0 ? d : `${d.slice(0, i)}:${value(d.slice(0, i).trim(), d.slice(i + 1))}`; }).join(";")}}`));
  return print < 0 ? part(css) : part(css.slice(0, print)) + css.slice(print, end) + part(css.slice(end));
}
