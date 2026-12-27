// A long program is read beside the page, so that buttons work meanwhile.
import { readNc } from "./nc";
onmessage = (e: MessageEvent<{ text: string; size?: { w: number; h: number } }>) => postMessage(readNc(e.data.text, e.data.size));
