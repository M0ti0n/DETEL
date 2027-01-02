// A long program is read beside the page, so that buttons work meanwhile.
import type { NcFormat } from "../api";
import { readNc } from "./nc";
onmessage = (e: MessageEvent<{ text: string; size?: { w: number; h: number }; f: NcFormat }>) => postMessage(readNc(e.data.text, e.data.size, e.data.f));
