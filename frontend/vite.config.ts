import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync } from "node:fs";
import { realSize } from "./real-size";

// In development the server runs on :8097 and Vite passes /api on to it. The build goes into the server's wwwroot.
export default defineConfig({
  plugins: [react(), {
    // Browsers from before 2024 do not know light-dark(), and without it there are no colors at all: they get the same ones the older way.
    // Android's web view on a tablet can be that old. The others skip it.
    name: "sizes-and-older-colors",
    enforce: "pre",
    transform(css, id) {
      if (!id.endsWith("/src/styles.css")) return;
      const all = [...css.matchAll(/(--[\w-]+):light-dark\((#\w+),(#\w+)\)/g)], of = (n: 2 | 3) => all.map((m) => `${m[1]}:${m[n]}`).join(";");
      if (all.length !== css.split("light-dark(").length - 1) throw new Error("styles.css: light-dark() only for the colors in :root, see vite.config.ts");
      return { code: `${realSize(css)}\n@supports not (color:light-dark(#000,#fff)){:root,.rp{${of(2)}}@media screen and (prefers-color-scheme:dark){:root:not([data-theme=light]){${of(3)}}}@media screen{:root[data-theme=dark]{${of(3)}}}}\n`, map: null };
    },
  }, {
    // what PDFs without their own fonts, and scans, need to be drawn
    name: "pdf-files",
    apply: "build",
    closeBundle() { for (const d of ["cmaps", "standard_fonts", "wasm", "iccs"]) cpSync(`node_modules/pdfjs-dist/${d}`, `../backend/src/Detel.Api/wwwroot/pdf/${d}`, { recursive: true }); },
  }],
  worker: { format: "es" },
  server: { port: 5176, proxy: { "/api": "http://localhost:8097" } },
  build: { outDir: "../backend/src/Detel.Api/wwwroot", emptyOutDir: true, assetsInlineLimit: 0 },
});
