import { createContext, useContext, type ReactNode } from "react";
import { ApiError, type State, type User } from "./api";
import { isKey, t, type T } from "./i18n";
import type { Index } from "./logic";

export interface Choice { t: string; run: () => void; icon?: string; off?: boolean; cls?: string }
export interface Ctx {
  t: T; theme: string; setTheme: (v: string) => void;
  s: State; ix: Index; me: User; can: boolean;
  /** one act of an operator; done: what the line below says, with a button to take it back */
  act: (name: string, params: Record<string, unknown>, done: string) => Promise<boolean>;
  reload: () => Promise<void>;
  /** a window with big buttons */
  ask: (title: string, text: string, choices: Choice[]) => void;
  open: (n: ReactNode) => void; close: () => void;
  say: (text: string) => void; fail: (e: unknown) => void;
  /** only the drawing, model or sheet, with what is needed floating over it; tools: they are unfolded there */
  full: boolean; setFull: (v: boolean) => void; tools: boolean; setTools: (v: boolean) => void;
}
export const C = createContext<Ctx>(null!);
export const useDetel = () => useContext(C);
export const errorText = (e: unknown) => {
  if (!(e instanceof ApiError)) { console.error(e); return t("e.other", { status: "?" }); }
  const k = `e.${e.code}`;
  return t(isKey(k) ? k : "e.other", e.args);
};
