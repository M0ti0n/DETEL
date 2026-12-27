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
export const device = { input: one(INPUTS, read("detel.input", "auto")), size: one(SIZES, read("detel.size", "normal")), home: +read("detel.home", "0") || 0, lock: read("detel.lock", "") === "1", names: read("detel.names", "1") === "1", tabs: read("detel.tabs", "") === "1", full: read("detel.full", "") === "1", screen: +read("detel.screen", "0") || 0, zoom: Math.max(60, Math.min(160, +read("detel.zoom", "100") || 100)) };

/** screens to choose from [inches]; 0: by itself */
export const SCREENS = [0, 8, 10, 12, 14, 15.6, 17, 19, 22, 24, 27, 32];
/** What sizes are multiplied with on this screen: u buttons, t text. */
export const ui = { u: 1, t: 1, /** nothing gets bigger any more: there would be no room for the drawing */ most: false };
/**
 * A browser knows how many pixels a screen has, not how big it is. styles.css fits a 10.1" tablet of 1280 x 800 (a pixel is 0.17 mm); on 24" with 1920 x 1080 it is
 * 0.28 mm, so everything would be 1.6 times as big. Bigger screens are used from farther away, so sizes follow only in part. By itself: a screen
 * 1600 or more pixels wide is taken for a desk or wall screen, as tablets and phones report fewer.
 */
function measure() {
  const w = window.screen.width, h = window.screen.height, base = Math.hypot(1280, 800) / 10.1, per = device.screen ? Math.hypot(w, h) / device.screen : Math.max(w, h) >= 1600 ? Math.hypot(1920, 1080) / 24 : base;
  const r = per / base, near = Math.abs(r - 1) < 0.06, k = device.zoom / 100, in_ = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const u = near ? 1 : in_(r ** 0.75, 0.6, 1.5), most = Math.max(1, h / 600 / u), by = Math.min(k, most);
  ui.most = k >= most; ui.u = u * by; ui.t = (near ? 1 : in_(r ** 0.42, 0.75, 1.3)) * by;
  const s = document.documentElement.style;
  s.setProperty("--u", `${+ui.u.toFixed(3)}px`); s.setProperty("--t", `${+ui.t.toFixed(3)}px`);
}

export function setDevice(d: Partial<typeof device>) {
  Object.assign(device, d);
  keep("detel.input", device.input); keep("detel.size", device.size); keep("detel.home", String(device.home)); keep("detel.lock", device.lock ? "1" : ""); keep("detel.names", device.names ? "1" : "");
  keep("detel.tabs", device.tabs ? "1" : ""); keep("detel.full", device.full ? "1" : ""); keep("detel.screen", String(device.screen)); keep("detel.zoom", String(device.zoom));
  measure();
  const e = document.documentElement.dataset;
  e.input = device.input; e.size = device.size;
}

/** What made this event, as DETEL treats it: with an own choice in the settings, that; otherwise what the browser says. */
export function kindOf(e: PointerEvent): "mouse" | "touch" | "pen" {
  const real = e.pointerType === "pen" ? "pen" : e.pointerType === "touch" ? "touch" : "mouse";
  if (real === "mouse") return "mouse";
  return device.input === "mouse" ? "mouse" : device.input === "touch" ? "touch" : real;
}

// the window was moved to another screen, or the tablet turned
window.addEventListener("resize", measure);
