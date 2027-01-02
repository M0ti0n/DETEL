import type { Drawing, Order, Piece, Scrap, Sheet, State } from "./api";
import { t } from "./i18n";

export const fold = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
/** for searching: letters and digits only, so that 1606-10-02 is found as 16061002 too */
export const norm = (x: string) => fold(x).replace(/[^a-z0-9]/g, "");
const two = (n: number) => String(n).padStart(2, "0");
export const when = (iso: string) => {
  const d = new Date(iso), h = `${d.getHours()}:${two(d.getMinutes())}`;
  return d.toDateString() === new Date().toDateString() ? t("today", { h }) : `${d.getDate()}. ${d.getMonth() + 1}. ${h}`;
};
/** what the server's clock says now: that of a tablet may be wrong */
let ahead = 0;
export const serverTime = (iso: string) => { ahead = Date.parse(iso) - Date.now(); };
/** seconds a sheet was cut until now, and how many are left when it is known how long it takes */
export const clockOf = (s: Sheet) => { const done = s.runS + (s.runAt ? Math.max(0, (Date.now() + ahead - Date.parse(s.runAt)) / 1000) : 0); return { done, left: s.needs ? Math.max(0, s.needs - done) : null }; };
/** 2 h 05 min */
export const span = (sec: number) => { const m = Math.max(1, Math.round(sec / 60)), h = Math.floor(m / 60); return h ? `${h} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`; };
export const num = (v: number, d = 1) => v.toFixed(d).replace(/\.0+$/, "").replace(".", ",");
/** a number with the right Slovenian form: 1 kos, 2 kosa, 3 kosi, 5 kosov */
const form = (n: number, f: [string, string, string, string]) => { const r = Math.abs(n) % 100; return `${n} ${f[r === 1 ? 0 : r === 2 ? 1 : r === 3 || r === 4 ? 2 : 3]}`; };
/** File names for tabs: without what all of them begin with (mostly the drawing number); "1606-10-01.pdf" beside "1606-10-01 Plate.dxf" is "PDF". */
export function shortNames(names: string[]): string[] {
  let n = names.length > 1 ? Math.min(...names.map((x) => x.length)) : 0;
  while (n && names.some((x) => x.slice(0, n) !== names[0].slice(0, n))) n--;
  // never through the middle of a word or a number
  const word = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  while (n && names.some((x) => word(x[n - 1]) && word(x[n]))) n--;
  return names.map((x) => { const r = x.slice(n).replace(/^[\s_-]+/, ""); return n < 4 || !r ? x : r.startsWith(".") ? r.slice(1).toUpperCase() : r; });
}
export const pcs = (n: number) => form(n, t("f.pcs").split("|") as [string, string, string, string]);
export const bendsN = (n: number) => form(n, t("f.bends").split("|") as [string, string, string, string]);
export const label = (file: string) => file.replace(/\.[^.]*$/, "");
export const keyOf = (s: { m: number; file: string }) => `${s.m}|${s.file}`;

// ---- parts and drawings ------------------------------------------------------------------------------------------
/** A part's file is named after its drawing: number_position_pieces (1234-56-78_P2_3kos; "-" too). Without a position the whole name is the drawing. */
export function partName(name: string): { no: string; pos: string } {
  const m = /^(.+?)[\s_-]+(P\d+[A-Z]*)(?:[\s_-]+(\d+)\s*(?:kos|kom|pcs)?)?$/i.exec(name.trim());
  return m ? { no: m[1].trim(), pos: m[2].toUpperCase() } : { no: name.trim().replace(/[\s_-]+\d+\s*(?:kos|kom|pcs)$/i, ""), pos: "" };
}
export interface Known { order: Order; sklop: string; d: Drawing }
export class Index {
  private of = new Map<string, Known[]>();
  private numbers = new Map<string, Order>();
  constructor(readonly orders: Order[]) {
    for (const o of orders) {
      this.numbers.set(orderKey(o.number), o);
      for (const s of o.sklopi ?? []) for (const d of s.drawings) { const k = norm(d.no), l = this.of.get(k); if (l) l.push({ order: o, sklop: s.name, d }); else this.of.set(k, [{ order: o, sklop: s.name, d }]); }
    }
    for (const o of orders) { const k = orderKey(o.offer); if (k && !this.numbers.has(k)) this.numbers.set(k, o); }   // what was nested for the offer belongs to its order
  }
  /** by its number, by that of the offer it began as, also with a name behind it as a project in GNEZDO can have ("P-2027-01-02_1 ELEVATOR") */
  order(number: string | null) { if (!number) return undefined; const first = /^\s*(\S+)\s+\S/.exec(number)?.[1]; return this.numbers.get(orderKey(number)) ?? (first ? this.numbers.get(orderKey(first)) : undefined); }
  /** the order's own number, also for that of the offer it began as */
  number(number: string | null) { return this.order(number)?.number ?? number; }
  /** The drawing of a part: in its own order when that is known, otherwise in the newest order that has it. A mirrored part (ZR) is cut from its base drawing. */
  find(name: string, order: string | null): Known | undefined {
    const no = norm(partName(name).no), l = this.of.get(no) ?? this.of.get(no + "zr") ?? (no.endsWith("zr") ? this.of.get(no.slice(0, -2)) : undefined), o = this.order(order);
    return (o && l?.find((x) => x.order === o)) ?? (order && !o ? undefined : l?.[0]);
  }
}
/** S235JR is S235: the same rule as Bend.Material in the server. The sheet itself keeps its own name. */
export const steel = (mat: string) => { const u = mat.trim().toUpperCase(); return /^(S\d{3})(?:JR|J0|J2|K2|NL|ML|N|M|G\d|\+\w+)+$/.exec(u.replace(/ /g, ""))?.[1] ?? u; };
/** N26-834 is also N26-0834 */
export const orderKey = (s: string) => (s.toUpperCase().match(/[^\W\d_]+|\d+/g) ?? []).map((x) => (/^\d/.test(x) ? x.replace(/^0+(?=\d)/, "") : x)).join("|");
const COLORS = ["#1e8db5", "#4c9a2a", "#c98a00", "#8a4fb3", "#d0503a", "#a8683a", "#2f9e8f", "#c2497f", "#5b6fc4", "#7d8a2e"];
/** the color of an order: the same everywhere and on every tablet */
export const colorOf = (number: string | null | undefined) => { if (!number) return "#71828a"; let h = 7; for (const c of orderKey(number)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };

// ---- sheets ------------------------------------------------------------------------------------------------------
export interface Job { job: string; sheets: Sheet[] }
/** The jobs that wait at a machine, in the order they are cut: first those somebody put in order, then the others, the oldest first. */
export function queue(s: State, m: number): Job[] {
  const by = new Map<string, Sheet[]>(), at = new Map(s.queue.filter((q) => q.m === m).map((q) => [q.job, q.sort]));
  for (const x of s.sheets) if (x.m === m && x.state !== "cut") by.set(x.job, [...(by.get(x.job) ?? []), x]);
  const first = (l: Sheet[]) => l.reduce((a, x) => (x.at < a ? x.at : a), l[0].at);
  return [...by].map(([job, l]) => ({ job, sheets: l.sort((a, b) => a.no - b.no || (a.file < b.file ? -1 : 1)) }))
    .sort((a, b) => (at.get(a.job) ?? 1e9) - (at.get(b.job) ?? 1e9) || (first(a.sheets) < first(b.sheets) ? -1 : 1));
}
export const cutOnes = (s: State, m: number) => s.sheets.filter((x) => x.m === m && x.state === "cut").sort((a, b) => (a.when! < b.when! ? 1 : -1));
export const count = (l: Piece[]) => l.reduce((a, p) => a + p.n, 0);

/** Pieces of a drawing on all sheets of all machines, and the good ones that are cut. Null: on no sheet DETEL knows. */
export function pieces(s: State, no: string): { all: number; got: number } | null {
  const k = norm(no);
  let all = 0, got = 0, any = false;
  for (const x of s.sheets) for (const p of x.parts) if (norm(partName(p.name).no) === k) { any = true; if (!x.one) all += p.n * x.times; got += p.n * x.done - x.recut; }
  for (const r of s.scrap) if (norm(partName(r.name).no) === k && s.sheets.some((x) => x.m === r.m && x.file === r.file && x.done > 0)) got -= r.n;
  return any ? { all: all || got, got: Math.max(0, got) } : null;
}
export type Mode = "all" | "job" | "part" | "order" | "mat";
export interface Row { s: Sheet; part?: string; order?: string; n?: number }
export interface Group { key: string; title: string; sub: string; rows: Row[] }
/** The list of a cutting machine: its sheets grouped by job, by part, by order or by what they are made of; only what answers the search. */
export function groups(x: { s: State; ix: Index; m: number; mode: Mode; q: string; list: Sheet[] }): Group[] {
  const { ix, mode, list } = x, q = norm(x.q), G = new Map<string, Group>();
  const add = (key: string, title: string, sub: string, r: Row) => { const g = G.get(key); if (g) g.rows.push(r); else G.set(key, { key, title, sub, rows: [r] }); };
  for (const s of list) {
    if (mode === "job" || mode === "all") { if (!q || norm(s.job).includes(q) || norm(label(s.file)).startsWith(q) || fold(s.file).includes(fold(x.q.trim()))) add(s.job, t("jobN", { n: s.job }), matText(s), { s }); continue; }
    if (mode === "mat") {
      const k = `${num(s.t)}`, mat = steel(s.mat) || "?", raw = x.q.trim().toLowerCase().replace(".", ",").replace(/\s*mm$/, "");   // 1,5 is not 15
      if (!q || norm(s.mat).includes(q) || raw === k || (s.mat && norm(s.mat + k + "mm").startsWith(q) && q.length > norm(s.mat).length)) add(`${mat}|${s.t || 0}`, `${mat}, ${s.t > 0 ? `${k} mm` : "? mm"}`, "", { s });
      continue;
    }
    const seen = new Map<string, { n: number; title: string; sub: string }>();
    for (const p of s.parts) {
      const k = ix.find(p.name, p.order), number = ix.number(p.order) ?? k?.order.number ?? "", no = partName(p.name).no;
      const key = mode === "part" ? no : number;
      if (q && !norm(mode === "part" ? p.name + (k?.d.name ?? "") : number + (k?.order.name ?? ix.order(p.order)?.name ?? "") + " " + (ix.order(p.order)?.offer ?? "")).includes(q)) continue;
      const h = seen.get(key);
      if (h) h.n += p.n; else seen.set(key, { n: p.n, title: mode === "part" ? no : number || t("noOrder"), sub: mode === "part" ? k?.d.name ?? "" : [(k?.order ?? ix.order(p.order))?.offer, k?.order.name ?? ix.order(p.order)?.name].filter(Boolean).join(" · ") });
    }
    for (const [key, h] of seen) add(key, h.title, h.sub, { s, n: h.n, ...(mode === "part" ? { part: key } : { order: key }) });
  }
  if (mode === "mat") return [...G.values()].map((g) => ({ ...g, sub: t("sheetsN", { n: g.rows.length }) })).sort((a, b) => { const x = a.rows[0].s, y = b.rows[0].s, m = steel(x.mat), n = steel(y.mat); return m !== n ? (m < n ? -1 : 1) : x.t - y.t; });
  return mode === "job" || mode === "all" ? [...G.values()] : [...G.values()].sort((a, b) => (a.title < b.title ? -1 : 1));
}
/** of the two programs of a sheet: is this the first one */
export const firstHalf = (s: Sheet) => !!s.half && s.file.toLowerCase() < s.half.toLowerCase();
/** the other program of the same sheet, when it is in the folder */
export const otherHalf = (l: Sheet[], s: Sheet) => (s.half ? l.find((x) => x.m === s.m && x.file === s.half) : undefined);
export const matText = (s: Sheet) => [s.mat, s.t ? `${num(s.t)} mm` : ""].filter(Boolean).join(" ");
export const scrapOf = (l: Scrap[], s: Sheet, no?: string) => l.filter((r) => r.m === s.m && r.file === s.file && (!no || partName(r.name).no === no)).reduce((a, r) => a + r.n, 0);
export const drawingsOf = (o: Order) => (o.sklopi ?? []).flatMap((k) => k.drawings);
