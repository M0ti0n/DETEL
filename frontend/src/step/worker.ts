// Reads a STEP file beside the page, so that the screen does not stand still while a big one is read.
import { load } from "./bodies";
onmessage = (e: MessageEvent<string>) => { try { postMessage({ bodies: load(e.data).filter((b) => b.faces.length) }); } catch (x) { postMessage({ error: String(x) }); } };
