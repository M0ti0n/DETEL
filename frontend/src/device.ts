// Settings of this device, not of the user: the same person works on a PC and on the tablet at a machine.
export type Input = "auto" | "mouse" | "touch" | "pen";
export type Size = "normal" | "large";
export const read = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

/** In the Android app (android/): it cannot print, take files from the tablet or save them there. */
export const inApp = /\bDETEL-Android\//.test(navigator.userAgent);

export const INPUTS: Input[] = ["auto", "mouse", "touch", "pen"];
export const SIZES: Size[] = ["normal", "large"];
const one = <V extends string>(all: V[], v: string) => all.find((x) => x === v) ?? all[0];
/** home: the machine this tablet stands at (0: none); lock: sheets can be confirmed only there */
export const device = { input: one(INPUTS, read("detel.input", "auto")), size: one(SIZES, read("detel.size", "normal")), home: +read("detel.home", "0") || 0, lock: read("detel.lock", "") === "1", names: read("detel.names", "1") === "1" };

export function setDevice(d: Partial<typeof device>) {
  Object.assign(device, d);
  keep("detel.input", device.input); keep("detel.size", device.size); keep("detel.home", String(device.home)); keep("detel.lock", device.lock ? "1" : ""); keep("detel.names", device.names ? "1" : "");
  const e = document.documentElement.dataset;
  e.input = device.input; e.size = device.size;
}

/** What made this event, as DETEL treats it: with an own choice in the settings, that; otherwise what the browser says. */
export function kindOf(e: PointerEvent): "mouse" | "touch" | "pen" {
  const real = e.pointerType === "pen" ? "pen" : e.pointerType === "touch" ? "touch" : "mouse";
  if (real === "mouse") return "mouse";
  return device.input === "mouse" ? "mouse" : device.input === "touch" ? "touch" : real;
}
