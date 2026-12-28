import { useEffect, useRef, type MouseEvent, type PointerEvent, type RefObject } from "react";

const HOLD = 500;
/** What a list does with a long press or a right click (menu) and with a tap. A finger that slides moves the list and does neither. */
export function useHold<X>(menu: (x: X) => void, tap: (x: X) => void) {
  const held = useRef({ h: 0, x: 0, y: 0, done: false });
  useEffect(() => () => clearTimeout(held.current.h), []);
  const stop = () => clearTimeout(held.current.h);
  return (x: X) => ({
    onPointerDown: (e: PointerEvent) => { const c = held.current; stop(); c.done = false; c.x = e.clientX; c.y = e.clientY; if (e.button === 0) c.h = window.setTimeout(() => { c.done = true; menu(x); }, HOLD); },
    onPointerMove: (e: PointerEvent) => { const c = held.current; if (Math.hypot(e.clientX - c.x, e.clientY - c.y) > 12) stop(); },
    onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    // a right click; on Android also what a long press makes, about when the clock above does
    onContextMenu: (e: MouseEvent) => { e.preventDefault(); const c = held.current; stop(); if (!c.done) { c.done = true; menu(x); } },
    onClick: (e: MouseEvent) => { const c = held.current; stop(); if (c.done && e.detail > 0) { c.done = false; return; } c.done = false; tap(x); },
  });
}

/** A picture that is moved by DETEL itself. Without this the browser takes a quick drag for scrolling, lets the page slide on, and the first tap after it only stops that: a button pressed right then does nothing. */
export function useOwnDrag(box: RefObject<HTMLElement | null>) {
  useEffect(() => { const b = box.current, f = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); }; b?.addEventListener("touchmove", f, { passive: false }); return () => b?.removeEventListener("touchmove", f); });
}
