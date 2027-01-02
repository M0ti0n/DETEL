export type Kind = "laser" | "plasma" | "cnc" | "bend";
/** error: the machine's folder cannot be read now, or none is set */
/** see: this person has its button; the others are here only because what is cut on them counts elsewhere */
/** How the programs of a machine are written (nc-format.json, NcFormat.cs): the codes the page needs to draw them. */
export interface NcFormat {
  name: string; size?: { x?: string | null; y?: string | null } | null; place?: { code: string; program: string; turn: string } | null; on?: { from: number; to: number; marking?: number[] | null } | null; off?: number | null;
  beam?: { on?: number[] | null; off?: number[] | null } | null; markingSpeed?: string | null; restart?: string | null; rest?: string[] | null;
}
export interface Machine { id: number; name: string; kind: Kind; see: boolean; error: string | null; nc: NcFormat | null; can: ("turn" | "one")[] }
export interface MachineSet { id: number; name: string; kind: Kind; dir: string; jobDir: string; ext: string; days: number; auto: boolean; tableW: number; tableH: number; everyone: boolean; people: number[]; reads: { name: string; can: string[]; from: "built" | "other" | "file" } | null }
export interface Piece { name: string; n: number; order: string | null }
export type SheetState = "wait" | "run" | "hold" | "cut";
/** The same program turned, a file beside it; ok: made from the program as it is now */
export interface Turned { deg: number; file: string; at: string; ok: boolean }
/** One NC program, that is one sheet; gone: cut, and the program was taken out of the folder since. */
export interface Sheet {
  m: number; file: string; job: string; no: number; at: string; mat: string; t: number; w: number; h: number; times: number; nest: boolean; parts: Piece[]; turns: Turned[];
  /** only one part of this program, made to cut it again; recut: how many bad parts it replaced */
  one: string | null; recut: number;
  /** the sheet is cut with two programs, 21_1A and then 21_1B: this is the other one */
  half: string | null;
  state: SheetState; done: number; step: number | null; steps: number | null; why: string | null; by: string | null; when: string | null; gone: boolean;
  /** being cut since; seconds cut before a stop; how long the machine needs for the sheet, when GNEZDO said it */
  runAt: string | null; runS: number; needs: number | null;
}
export interface Scrap { id: number; m: number; file: string; name: string; n: number; why: string; by: string; at: string }
/** One plate of a drawing in one order: pieces needed, good ones cut, bent; ready: cut and still to be bent; flat: never bent. */
export interface Plate {
  key: string; order: string; ord: number | null; no: string; name: string; sklop: string; pos: string; position: string; t: number; mat: string; l: number; w: number;
  all: number; cut: number; bent: number; ready: number; flat: boolean; by: string | null; at: string | null; sheets: string[];
}
export interface State { machines: Machine[]; sheets: Sheet[]; queue: { m: number; job: string; sort: number }[]; scrap: Scrap[]; orders: string; now: string; kos: boolean; drawings: boolean; sokol: boolean }
export interface Drawing { no: string; name: string; qty: number; parent: string; sheet: boolean }
/** sklopi null: not read from KOS yet */
/** offer: the number it had while it was an offer, or nothing */
export interface Order { id: number; number: string; offer: string; name: string; customer: string; url: string; sklopi: { name: string; drawings: Drawing[] }[] | null }
export interface Layout { w: number; h: number; parts: Record<string, { name: string; order: string; w: number; h: number; area: number; path: string }>; at: { id: string; x: number; y: number; a: number; m: boolean }[] }
export interface Program { text: string; nest: Layout | null }
export interface Ev { id: number; at: string; by: string; act: string; machine: string | null; args: Record<string, unknown>; undone: boolean; undoable: boolean }
export type Role = "admin" | "operator" | "viewer";
export interface User { id: number; name: string; role: Role; hasPassword: boolean; lastSignInAt: string | null; createdAt: string }

export class ApiError extends Error {
  constructor(public status: number, public code: string, public args?: Record<string, unknown>) { super(code); }
}

export async function api<R = void>(method: string, path: string, body?: unknown): Promise<R> {
  let r: Response;
  const file = body instanceof Blob;
  try {
    r = await fetch("/api" + path, { method, headers: body === undefined ? {} : { "Content-Type": file ? "application/octet-stream" : "application/json" }, body: body === undefined ? undefined : file ? body : JSON.stringify(body) });
  } catch { throw new ApiError(0, "network"); }
  if (r.status === 204) return undefined as R;
  const j = await r.json().catch(() => null) as unknown;
  if (r.ok) return j as R;
  const e = j as { code?: string; args?: Record<string, unknown> } | null;
  throw new ApiError(r.status, e?.code ?? "other", { ...e?.args, status: r.status });
}
